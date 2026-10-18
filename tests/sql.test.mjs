import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
import { fileURLToPath } from 'url'; import path from 'path';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'supabase') + '/';
const db = new PGlite();
const A='aaaaaaaa-0000-0000-0000-000000000001', B='bbbbbbbb-0000-0000-0000-000000000002', C='cccccccc-0000-0000-0000-000000000003';
let pass=0, fail=0;
function ok(name, cond){ if(cond){pass++;console.log('PASS',name);} else {fail++;console.log('FAIL',name);} }
await db.exec(`
 create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
 create schema auth;
 create table auth.users(id uuid primary key, email text);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('hos.uid', true),'')::uuid $$;
 create function auth.email() returns text language sql stable as $$ select nullif(current_setting('hos.email', true),'') $$;
 grant usage on schema public, auth to anon, authenticated, service_role;
 alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
 alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
 insert into auth.users values ('${A}','a@x.com'),('${B}','b@x.com'),('${C}','c@x.com');
`);
for (const f of ['schema.sql','rate_limit.sql','ledger_hash.sql','team_mode.sql','hardening.sql','hardening.sql']) {
  let sql = fs.readFileSync(dir+f,'utf8').replace(/create extension[^;]*;/g,'');
  if (f==='schema.sql'||f==='rate_limit.sql'||f==='ledger_hash.sql'||f==='team_mode.sql') {
    // earlier files are run once only; skip errors on repeats not needed here
  }
  try { await db.exec(sql); console.log('ran', f); } catch(e){ console.log('ERROR in', f, e.message); fail++; }
}
async function as(uid, email, fn){
  await db.exec(`set role authenticated; select set_config('hos.uid','${uid}',false), set_config('hos.email','${email}',false);`);
  try { return await fn(); } finally { await db.exec('reset role;'); }
}
async function tryq(sql, params){ try { const r = await db.query(sql, params); return {ok:true, rows:r.rows, n:r.affectedRows}; } catch(e){ return {ok:false, err:e.message}; } }

// --- team setup
let teamId;
await as(A,'a@x.com', async()=>{
  const t = await tryq(`insert into teams(name) values('Alpha') returning id`); ok('owner creates team', t.ok); teamId=t.rows[0].id;
  ok('owner adds self', (await tryq(`insert into team_members(team_id,user_id,email,role) values($1,$2,'A@x.com','owner')`,[teamId,A])).ok);
  ok('owner invites B (mixed case)', (await tryq(`insert into team_members(team_id,email,role) values($1,'B@X.com','approver')`,[teamId])).ok);
  ok('select team_members no recursion', (await tryq(`select * from team_members`)).ok);
});
let r = await db.query(`select email from team_members where team_id=$1 order by email`,[teamId]);
ok('emails lowercased', r.rows.every(x=>x.email===x.email.toLowerCase()));

// --- invitee B
await as(B,'b@x.com', async()=>{
  const sel = await tryq(`select * from team_members`); ok('invitee sees own invite, no recursion error', sel.ok && sel.rows.length>=1);
  const esc = await tryq(`update team_members set role='owner' where email='b@x.com' returning *`);
  ok('invitee CANNOT escalate role directly', esc.ok && esc.rows.length===0);
  const sneak = await tryq(`update team_members set user_id='${B}' where email='b@x.com' returning *`);
  ok('invitee cannot self-claim by direct update', sneak.ok && sneak.rows.length===0);
  const claim = await tryq(`select public.claim_team_invites() as n`); ok('claim function works', claim.ok && claim.rows[0].n===1);
  const m = await tryq(`select role, user_id from team_members where email='b@x.com'`); ok('claimed keeps approver role', m.rows[0].role==='approver' && m.rows[0].user_id===B);
  const esc2 = await tryq(`update team_members set role='owner' where user_id='${B}' returning *`);
  ok('member still cannot escalate after claim', esc2.ok && esc2.rows.length===0);
  const ins = await tryq(`insert into team_members(team_id,user_id,email,role) values($1,$2,'b@x.com','owner')`,[teamId,B]);
  ok('member cannot insert themselves as owner', !ins.ok);
  ok('member sees team', (await tryq(`select * from teams`)).rows.length===1);
});

// --- C outsider
await as(C,'c@x.com', async()=>{
  ok('outsider sees no teams', (await tryq(`select * from teams`)).rows.length===0);
  ok('outsider sees no members', (await tryq(`select * from team_members`)).rows.length===0);
  const claim = await tryq(`select public.claim_team_invites() as n`); ok('outsider claims nothing', claim.rows[0].n===0);
  const tag = await tryq(`insert into intentions(intention,team_id) values('sneak into team',$1)`,[teamId]);
  ok('outsider CANNOT tag intention with others team_id', !tag.ok);
  ok('outsider can insert personal intention', (await tryq(`insert into intentions(intention) values('personal c')`)).ok);
});
// --- A and B intentions in team
await as(A,'a@x.com', async()=>{
  ok('owner team intention ok', (await tryq(`insert into intentions(intention,team_id) values('team goal',$1)`,[teamId])).ok);
  ok('owner personal intention ok', (await tryq(`insert into intentions(intention) values('private a')`)).ok);
});
await as(B,'b@x.com', async()=>{
  const rows = (await tryq(`select intention from intentions`)).rows.map(x=>x.intention);
  ok('member sees team intention', rows.includes('team goal'));
  ok('member does NOT see owner private intention', !rows.includes('private a'));
  ok('member does NOT see outsider intention', !rows.includes('personal c'));
  const mv = await tryq(`update intentions set team_id=null where intention='team goal' returning *`);
  ok('member cannot modify others intention', mv.ok && mv.rows.length===0);
});
// --- rate limit
await as(A,'a@x.com', async()=>{
  ok('client cannot insert api_usage', !(await tryq(`insert into api_usage(user_id,day,count) values('${A}',current_date,0)`)).ok);
  const up = await tryq(`update api_usage set count=0 returning *`); ok('client cannot reset usage', up.ok ? up.rows.length===0 : true);
  ok('client cannot call bump', !(await tryq(`select * from hos_bump_usage('${A}', current_date, 40)`)).ok);
});
await db.exec('set role service_role;');
let last; const results=[];
for (let i=0;i<5;i++){ const x=await db.query(`select * from hos_bump_usage('${A}', current_date, 3)`); results.push(x.rows[0].allowed+':'+x.rows[0].used); }
ok('limit allows 3 then blocks, count capped', results.join()==='true:1,true:2,true:3,false:3,false:3');
await db.exec('reset role;');
// --- email_dispatches
await as(A,'a@x.com', async()=>{
  ok('client cannot insert email_dispatches', !(await tryq(`insert into email_dispatches(approval_id,user_id,recipient,subject) values(gen_random_uuid(),'${A}','x@y.com','s')`)).ok);
});
await db.exec('set role service_role;');
const ap = (await db.query(`select gen_random_uuid() as id`)).rows[0].id;
ok('service inserts dispatch', (await tryq(`insert into email_dispatches(approval_id,user_id,recipient,subject) values($1,'${A}','x@y.com','s')`,[ap])).ok);
const dup = await tryq(`insert into email_dispatches(approval_id,user_id,recipient,subject) values($1,'${A}','x@y.com','s')`,[ap]);
ok('approval single-use enforced (unique)', !dup.ok && /unique|duplicate/i.test(dup.err));
// ledger chain fork prevented
await db.exec(`insert into permission_ledger(user_id,action,stage,permission,hash,prev_hash) values('${A}','granted','Approval','p','h1','genesis')`);
const fork = await tryq(`insert into permission_ledger(user_id,action,stage,permission,hash,prev_hash) values('${A}','granted','Approval','p2','h2','genesis')`);
ok('ledger fork rejected by unique index', !fork.ok);
await db.exec('reset role;');
await as(A,'a@x.com', async()=>{
  ok('client cannot insert ledger rows', !(await tryq(`insert into permission_ledger(user_id,action,stage,permission) values('${A}','granted','Approval','x')`)).ok);
  ok('client can still read own ledger', (await tryq(`select * from permission_ledger`)).rows.length===1);
});
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
