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
 create table auth.users(id uuid primary key, email text, is_anonymous boolean not null default false, created_at timestamptz not null default now(), last_sign_in_at timestamptz);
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
// --- anonymous workspaces: network cap and purge
await db.exec('set role service_role;');
const ipr=[]; for (let i=0;i<4;i++){ const q=await db.query(`select * from hos_bump_ip('hash1', current_date, 2)`); ipr.push(q.rows[0].allowed+':'+q.rows[0].used); }
ok('network cap allows 2 then blocks', ipr.join()==='true:1,true:2,false:2,false:2');
await db.exec('reset role;');
await as(A,'a@x.com', async()=>{
  ok('client cannot read ip_usage', (await tryq(`select * from ip_usage`)).rows.length===0);
  ok('client cannot call hos_bump_ip', !(await tryq(`select * from hos_bump_ip('x', current_date, 5)`)).ok);
  ok('client cannot call purge', !(await tryq(`select hos_purge_stale_anonymous(30)`)).ok);
});
const OLD='dddddddd-0000-0000-0000-000000000004', ACTIVE='eeeeeeee-0000-0000-0000-000000000005', NEWANON='ffffffff-0000-0000-0000-000000000006';
await db.exec(`
 insert into auth.users(id,email,is_anonymous,created_at) values
  ('${OLD}',null,true,now()-interval '200 days'),
  ('${ACTIVE}',null,true,now()-interval '200 days'),
  ('${NEWANON}',null,true,now());
 insert into intentions(user_id,intention) values ('${OLD}','old one');
`);
await db.exec(`update intentions set created_at = now()-interval '150 days' where user_id='${OLD}'`);
await db.exec(`insert into intentions(user_id,intention) values ('${ACTIVE}','recent')`);
await db.exec(`insert into memory_items(user_id,text) values ('${OLD}','m')`);
await db.exec('set role service_role;');
const purged = (await db.query(`select hos_purge_stale_anonymous(10) as n`)).rows[0].n;
await db.exec('reset role;');
const left = (await db.query(`select id from auth.users where is_anonymous`)).rows.map(r=>r.id);
ok('purge removed exactly the one abandoned anonymous workspace', Number(purged)===1 && !left.includes(OLD));
ok('purge kept active and brand new anonymous workspaces', left.includes(ACTIVE) && left.includes(NEWANON));
ok('purge never touched real accounts', (await db.query(`select count(*)::int n from auth.users where not is_anonymous`)).rows[0].n===3);
ok('purge removed the abandoned workspace rows', (await db.query(`select count(*)::int n from intentions where user_id='${OLD}'`)).rows[0].n===0);
// --- goals and projects (persistent context)
await as(A,'a@x.com', async()=>{
  ok('A creates a goal', (await tryq(`insert into goals(title,details,kind) values('Launch the MVP','by December','project')`)).ok);
  ok('title too long rejected', !(await tryq(`insert into goals(title) values(repeat('x',161))`)).ok);
  ok('empty title rejected', !(await tryq(`insert into goals(title) values('')`)).ok);
  ok('bad kind rejected', !(await tryq(`insert into goals(title,kind) values('x','hack')`)).ok);
  ok('A cannot create a goal for B', !(await tryq(`insert into goals(user_id,title) values('${B}','sneaky')`)).ok);
  ok('A sees own goal', (await tryq(`select * from goals`)).rows.length===1);
});
await as(B,'b@x.com', async()=>{
  ok('B cannot see A goals', (await tryq(`select * from goals`)).rows.length===0);
  const upd=await tryq(`update goals set title='hijack' returning *`); ok('B cannot update A goals', upd.ok && upd.rows.length===0);
  const del=await tryq(`delete from goals returning *`); ok('B cannot delete A goals', del.ok && del.rows.length===0);
});
await as(C,'c@x.com', async()=>{
  const fill=await tryq(`insert into goals(title) select 'g'||i from generate_series(1,100) i`); ok('100 goals allowed', fill.ok);
  ok('101st goal blocked', !(await tryq(`insert into goals(title) values('one too many')`)).ok);
});
await as(A,'a@x.com', async()=>{
  const u=await tryq(`update goals set status='done' where title='Launch the MVP' returning updated_at,status`); ok('A can mark own goal done', u.ok && u.rows[0].status==='done');
});

const STALE='99999999-0000-0000-0000-000000000009';
await db.exec(`insert into auth.users(id,email,is_anonymous,created_at) values ('${STALE}',null,true,now()-interval '300 days')`);
await db.exec(`insert into goals(user_id,title) values ('${STALE}','abandoned goal')`);
await db.exec('set role service_role;'); const purged2=(await db.query(`select hos_purge_stale_anonymous(30) as n`)).rows[0].n; await db.exec('reset role;');
ok('purge also removes goals of abandoned workspaces', Number(purged2)>=1 && (await db.query(`select count(*)::int n from goals where user_id='${STALE}'`)).rows[0].n===0);

// --- model health and shared case links (section 9)
const I1='dddddddd-0000-0000-0000-0000000000d1';
await db.exec(`insert into intentions(id,user_id,intention) values ('${I1}','${A}','x')`);
await db.exec(`insert into model_stats(model_id,task,ok,failure,ms) values ('m1','t',true,null,200),('m1','t',false,'timeout',0),('m2','t',true,null,100),('m1','t',true,null,400)`);
await db.exec(`insert into model_stats(model_id,task,ok,ms,created_at) values ('old','t',true,1,now()-interval '3 hours')`);
await as(A,'a@x.com', async()=>{
  ok('clients cannot read model_stats', !(await tryq(`select * from model_stats`)).ok || (await tryq(`select * from model_stats`)).rows.length===0);
  ok('clients cannot write model_stats', !(await tryq(`insert into model_stats(model_id,task,ok) values('x','t',true)`)).ok);
  ok('clients cannot call hos_model_health', !(await tryq(`select * from hos_model_health(30)`)).ok);
  ok('clients cannot call hos_share_view', !(await tryq(`select * from hos_share_view('x')`)).ok);
});
await db.exec('set role service_role;');
const h = (await db.query(`select * from hos_model_health(30) order by model_id`)).rows;
ok('health: aggregates attempts, failures and average ms of successes', h.length===2 && h[0].model_id==='m1' && h[0].attempts===3 && h[0].failures===1 && h[0].avg_ms===300 && h[1].attempts===1);
ok('health: window excludes older rows', !(h.some(x=>x.model_id==='old')));
const h2 = (await db.query(`select * from hos_model_health(1000000)`)).rows; ok('health: window is capped, still works', h2.length>=2);
await db.exec('reset role;');
await as(A,'a@x.com', async()=>{
  ok('A cannot insert a share directly', !(await tryq(`insert into case_shares(user_id,intention_id,approval_id,token_hash,title,snapshot,expires_at) values('${A}','${I1}',gen_random_uuid(),'h1','t','{}',now()+interval '1 day')`)).ok);
});
await db.exec(`insert into case_shares(user_id,intention_id,approval_id,token_hash,title,snapshot,expires_at) values ('${A}','${I1}','eeeeeeee-0000-0000-0000-000000000001','tokhash','Title','{"a":1}',now()+interval '1 day')`);
await as(A,'a@x.com', async()=>{ ok('owner sees own shares', (await tryq(`select * from case_shares`)).rows.length>=1); });
await as(B,'b@x.com', async()=>{ ok('B cannot see A shares', (await tryq(`select * from case_shares`)).rows.length===0);
  const u=await tryq(`update case_shares set revoked_at=now() returning *`); ok('B cannot revoke A share', u.ok && u.rows.length===0);
  const d=await tryq(`delete from case_shares returning *`); ok('B cannot delete A share', d.ok && d.rows.length===0); });
await db.exec('set role service_role;');
const v1=(await db.query(`select * from hos_share_view('tokhash')`)).rows; ok('view returns the frozen snapshot and counts the view', v1.length===1 && v1[0].title==='Title' && (await db.query(`select views from case_shares where token_hash='tokhash'`)).rows[0].views===1);
ok('wrong token returns nothing', (await db.query(`select * from hos_share_view('nope')`)).rows.length===0);
await db.exec(`update case_shares set expires_at=now()-interval '1 second' where token_hash='tokhash'`);
ok('expired link returns nothing', (await db.query(`select * from hos_share_view('tokhash')`)).rows.length===0);
await db.exec(`update case_shares set expires_at=now()+interval '1 day', revoked_at=now() where token_hash='tokhash'`);
ok('revoked link returns nothing', (await db.query(`select * from hos_share_view('tokhash')`)).rows.length===0);
const dupShare=await tryq(`insert into case_shares(user_id,intention_id,approval_id,token_hash,title,snapshot,expires_at) values('${A}','${I1}','eeeeeeee-0000-0000-0000-000000000001','other','t','{}',now()+interval '1 day')`);
ok('one approval cannot create two links (unique approval_id)', !dupShare.ok);
await db.exec('reset role;');
const STALE2='88888888-0000-0000-0000-000000000008';
await db.exec(`insert into auth.users(id,email,is_anonymous,created_at) values ('${STALE2}',null,true,now()-interval '300 days')`);
await db.exec(`insert into case_shares(user_id,intention_id,approval_id,token_hash,title,snapshot,expires_at) values ('${STALE2}','${I1}',gen_random_uuid(),'stalehash','t','{}',now()+interval '1 day')`);
await db.exec('set role service_role;'); await db.query(`select hos_purge_stale_anonymous(30)`); await db.exec('reset role;');
ok('purge removes shares of abandoned workspaces', (await db.query(`select count(*)::int n from case_shares where user_id='${STALE2}'`)).rows[0].n===0);


// --- public metrics (section 10)
await as(A,'a@x.com', async()=>{ ok('clients cannot call hos_public_metrics', !(await tryq(`select hos_public_metrics()`)).ok); });
await db.exec('set role service_role;');
const pm=(await db.query(`select hos_public_metrics() m`)).rows[0].m;
ok('metrics: returns counts, numbers only', typeof pm.workspaces==='number' && pm.workspaces>=1 && typeof pm.intentions==='number' && typeof pm.ledger_entries==='number');
ok('metrics: contains no ids, emails or text', !/@|[0-9a-f]{8}-[0-9a-f]{4}-/.test(JSON.stringify(Object.assign({},pm,{first_activity:null}))));
await db.exec('reset role;');

// --- v7 (section 11): events, tool runs, memory kinds
await db.exec('reset role;');
await as(A,'a@x.com', async()=>{
  ok('v7: new memory kinds accepted', (await tryq(`insert into goals(title,kind,source) values('Prefers short emails','preference','told Octopus')`)).ok && (await tryq(`insert into goals(title,kind) values('Chose Supabase','decision')`)).ok);
  ok('v7: unknown kind still rejected', !(await tryq(`insert into goals(title,kind) values('x','secret')`)).ok);
  ok('v7: clients cannot write server events', !(await tryq(`insert into intention_events(user_id,kind) values('${A}','forged')`)).ok);
  ok('v7: clients cannot write tool runs', !(await tryq(`insert into tool_runs(user_id,approval_id,tool) values('${A}','11111111-1111-4111-8111-111111111111','research')`)).ok);
});
await db.exec(`insert into intention_events(user_id,intention_id,kind,detail) values ('${A}','${I1}','research','{"step":"read"}')`);
await db.exec(`insert into tool_runs(user_id,intention_id,approval_id,tool) values ('${A}','${I1}','22222222-2222-4222-8222-222222222222','research')`);
ok('v7: one approval cannot run the same tool twice', !(await tryq(`insert into tool_runs(user_id,intention_id,approval_id,tool) values ('${A}','${I1}','22222222-2222-4222-8222-222222222222','research')`)).ok);
await as(A,'a@x.com', async()=>{ ok('v7: owner reads own events', (await tryq(`select * from intention_events`)).rows.length===1); });
await as(B,'b@x.com', async()=>{ ok('v7: others cannot read events or tool runs', (await tryq(`select * from intention_events`)).rows.length===0 && (await tryq(`select * from tool_runs`)).rows.length===0); });
const STALE3='88888888-0000-0000-0000-000000000009';
await db.exec(`insert into auth.users(id,email,is_anonymous,created_at) values ('${STALE3}',null,true,now()-interval '300 days')`);
await db.exec(`insert into intention_events(user_id,kind) values ('${STALE3}','x')`);
await db.exec(`insert into tool_runs(user_id,approval_id,tool) values ('${STALE3}','${STALE3}','research')`);
await db.exec('set role service_role;'); await db.query(`select hos_purge_stale_anonymous(30)`); await db.exec('reset role;');
ok('v7: purge removes events and tool runs of abandoned workspaces', (await db.query(`select (select count(*) from intention_events where user_id='${STALE3}')+(select count(*) from tool_runs where user_id='${STALE3}') n`)).rows[0].n==0);

// --- v8 (section 12): security-response tables
await db.exec('reset role;');
const EV='99999999-0000-4000-8000-000000000001';
await db.exec(`insert into security_events(id,user_id,intention_id,scenario,title) values ('${EV}','${A}','${I1}','impossible_travel','Test event')`);
await db.exec(`insert into sandbox_controls(user_id,event_id,approval_id,action,target) values ('${A}','${EV}','${EV}','force_signout','idp')`);
ok('v8: one approval cannot create two controls', !(await tryq(`insert into sandbox_controls(user_id,event_id,approval_id,action,target) values ('${A}','${EV}','${EV}','monitor_only','w')`)).ok);
await as(A,'a@x.com', async()=>{
  ok('v8: owner reads own event and control', (await tryq(`select * from security_events`)).rows.length===1 && (await tryq(`select * from sandbox_controls`)).rows.length===1);
  ok('v8: clients cannot forge events', !(await tryq(`insert into security_events(user_id,scenario,title) values ('${A}','x','forged')`)).ok);
  ok('v8: clients cannot edit controls', !(await tryq(`update sandbox_controls set state='reverted'`)).ok || (await db.query(`select state from sandbox_controls`)).rows[0].state==='applied');
});
await as(B,'b@x.com', async()=>{ ok('v8: others cannot see events or controls', (await tryq(`select * from security_events`)).rows.length===0 && (await tryq(`select * from sandbox_controls`)).rows.length===0); });
ok('v8: unknown event status rejected', !(await tryq(`update security_events set status='hacked'`)).ok);

// --- v9.3: approval ids are uuids (a bigint column made research and the demo fail on production)
await db.exec('reset role;');
const AP='abcdefab-0000-4000-8000-00000000abcd';
ok('v9.3: tool run accepts a real approval uuid', (await tryq(`insert into tool_runs(user_id,intention_id,approval_id,tool,target,status) values ('${A}','${I1}','${AP}','secops','force_signout','started')`)).ok);
const dupe = await tryq(`insert into tool_runs(user_id,intention_id,approval_id,tool,target,status) values ('${A}','${I1}','${AP}','secops','x','started')`);
ok('v9.3: the same approval cannot run the same tool twice (23505)', !dupe.ok && /duplicate|unique/i.test(dupe.err||''));
// an install made from the old file had approval_id bigint: running the file again must repair it
await db.exec('drop table tool_runs; create table tool_runs(id uuid primary key default gen_random_uuid(), user_id uuid not null, intention_id uuid, approval_id bigint not null, tool text not null, target text, status text not null default \'started\', content_hash text, created_at timestamptz not null default now(), unique(approval_id, tool));');
await db.exec(fs.readFileSync(dir+'hardening.sql','utf8'));
ok('v9.3: re-running hardening.sql repairs a bigint tool_runs table', (await db.query(`select data_type from information_schema.columns where table_name='tool_runs' and column_name='approval_id'`)).rows[0].data_type==='uuid');
ok('v9.3: repaired table accepts a uuid approval', (await tryq(`insert into tool_runs(user_id,intention_id,approval_id,tool,status) values ('${A}','${I1}','${AP}','research','started')`)).ok);
const chk = await db.query(`select required_table, ok from (select t.name as required_table, (to_regclass('public.' || t.name) is not null) as ok from (values ('tool_runs'),('security_events'),('sandbox_controls'),('intention_events')) as t(name)) q`);
ok('v9.3: install check finds the new tables', chk.rows.every(r=>r.ok===true));

// --- v9.6: memory engine columns
await db.exec('reset role;');
await db.exec(fs.readFileSync(dir+'hardening.sql','utf8')); // idempotent second run
const mrow = (await db.query(`insert into memory_items(user_id,text) values ('${A}','I prefer concise reports.') returning *`)).rows[0];
ok('v9.6: a new memory gets source, status, empty history and not_for by default', mrow.source==='approved learning' && mrow.status==='approved' && Array.isArray(mrow.history) && mrow.history.length===0 && Array.isArray(mrow.not_for) && mrow.not_for.length===0 && mrow.scope===null && mrow.updated_at);
ok('v9.6: unknown memory status is refused', !(await tryq(`update memory_items set status='maybe'`)).ok);
ok('v9.6: oversize scope is refused', !(await tryq(`insert into memory_items(user_id,text,scope) values ('${A}','x','${'y'.repeat(130)}')`)).ok);
ok('v9.6: a scope, not_for and history can be stored', (await tryq(`update memory_items set scope='investor reports', not_for=array['investor reports'], history='[{"change":"edited"}]'::jsonb where id='${mrow.id}'`)).ok);
await as(B,'b@x.com', async()=>{ ok('v9.6: another account cannot see these memories', (await tryq(`select * from memory_items`)).rows.length===0); });
const chk2 = await db.query(`select (select count(*) = 4 from information_schema.columns where table_schema='public' and table_name='memory_items' and column_name in ('scope','not_for','status','history')) as ok`);
ok('v9.6: install check sees the memory columns', chk2.rows[0].ok===true);

// --- v9.7: case rename column, member removal and leaving
ok('v9.7: intentions has a title column', (await db.query(`select 1 from information_schema.columns where table_name='intentions' and column_name='title'`)).rows.length===1);
await as(A,'a@x.com', async()=>{
  ok('v9.7: owner can name a case', (await tryq(`update intentions set title='Q3 spending review' where intention='team goal' returning *`)).rows.length===1);
  ok('v9.7: an over-long case name is refused', !(await tryq(`update intentions set title='${'n'.repeat(130)}' where intention='team goal'`)).ok);
});
await as(C,'c@x.com', async()=>{
  ok('v9.7: an outsider cannot rename someone else\'s case', (await tryq(`update intentions set title='hijack' where intention='team goal' returning *`)).rows.length===0);
  ok('v9.7: an outsider cannot remove a team member', (await tryq(`delete from team_members returning *`)).rows.length===0);
});
await as(B,'b@x.com', async()=>{
  const others = await tryq(`delete from team_members where user_id <> '${B}' returning *`);
  ok('v9.7: a member cannot remove other members', others.ok && others.rows.length===0);
});
await as(A,'a@x.com', async()=>{
  await tryq(`insert into team_members(team_id,email,role) values ('${teamId}','pending@x.com','approver')`);
  const rm = await tryq(`delete from team_members where email='pending@x.com' returning *`);
  ok('v9.7: owner can cancel an invite', rm.ok && rm.rows.length===1);
});
await as(B,'b@x.com', async()=>{
  const leave = await tryq(`delete from team_members where user_id='${B}' returning *`);
  ok('v9.7: a member can leave the team', leave.ok && leave.rows.length===1);
  ok('v9.7: after leaving, the team is no longer visible', (await tryq(`select * from teams`)).rows.length===0);
});


// --- v10: private vault (ciphertext only; strict isolation)
await as(A,'a@x.com', async()=>{
  ok('vault: owner creates meta', (await tryq(`insert into vault_meta(user_id,salt,iterations,check_iv,check_ct) values($1,'AAAAAAAAAAAAAAAAAAAAAA==',310000,'BBBBBBBBBBBB','CCCCCCCCCCCCCCCCCCCCCCCC')`,[A])).ok);
  ok('vault: cannot create meta for someone else', !(await tryq(`insert into vault_meta(user_id,salt,iterations,check_iv,check_ct) values($1,'AAAAAAAAAAAAAAAAAAAAAA==',310000,'BBBBBBBBBBBB','CCCCCCCCCCCCCCCCCCCCCCCC')`,[B])).ok);
  ok('vault: weak iteration count refused', !(await tryq(`insert into vault_meta(user_id,salt,iterations,check_iv,check_ct) values($1,'AAAAAAAAAAAAAAAAAAAAAA==',10,'BBBBBBBBBBBB','CCCCCCCCCCCCCCCCCCCCCCCC')`,['dddddddd-0000-0000-0000-000000000004'])).ok);
  ok('vault: owner adds an item', (await tryq(`insert into vault_items(user_id,iv,ct) values($1,'IIIIIIIIIIII','XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX')`,[A])).ok);
  ok('vault: cannot add an item for someone else', !(await tryq(`insert into vault_items(user_id,iv,ct) values($1,'IIIIIIIIIIII','XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX')`,[B])).ok);
  ok('vault: oversize ciphertext refused', !(await tryq(`insert into vault_items(user_id,iv,ct) values($1,'IIIIIIIIIIII',repeat('X',24001))`,[A])).ok);
  ok('vault: items cannot be edited in place', !(await tryq(`update vault_items set ct='YYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY' where user_id=$1`,[A])).ok || (await tryq(`select ct from vault_items where user_id=$1`,[A])).rows[0].ct.startsWith('X'));
  ok('vault: meta cannot be re-keyed', !(await tryq(`update vault_meta set salt='ZZZZZZZZZZZZZZZZZZZZZZ==' where user_id=$1`,[A])).ok);
});
await as(B,'b@x.com', async()=>{
  ok('vault: another user sees nothing', (await tryq(`select * from vault_items`)).rows.length===0 && (await tryq(`select * from vault_meta`)).rows.length===0);
  ok('vault: another user cannot delete it', ((await tryq(`delete from vault_items`)).n||0)===0);
});
await as(A,'a@x.com', async()=>{
  for (let i=0;i<199;i++) await tryq(`insert into vault_items(user_id,iv,ct) values($1,'IIIIIIIIIIII','XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX')`,[A]);
  ok('vault: capped at 200 notes', !(await tryq(`insert into vault_items(user_id,iv,ct) values($1,'IIIIIIIIIIII','XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX')`,[A])).ok);
  ok('vault: owner can delete a note', ((await tryq(`delete from vault_items where id=(select id from vault_items limit 1)`)).n||0)===1);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
