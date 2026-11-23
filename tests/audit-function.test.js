const test = require('node:test'), assert = require('node:assert'); const { scan } = require('../scripts/audit-function.js'); const fs = require('fs'), path = require('path');
const ids = (s, n = 'x.js') => scan(s, n).map(f => f.rule);
test('flags a vulnerable function', () => {
  const r = ids("const {createClient}=require('@supabase/supabase-js');exports.handler=async(event)=>{const b=JSON.parse(event.body);eval(b.code);console.log(process.env.GROQ_API_KEY);const x=await fetch(b.url);const c=createClient(u,process.env.SUPABASE_SERVICE_ROLE_KEY);await c.from('t').select('*');return {headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({error:e.message})}}");
  for (const k of ['no-auth', 'eval', 'secret-log', 'fetch-user-url', 'service-role-unscoped', 'wildcard-cors', 'unbounded-body']) assert.ok(r.includes(k), k);
});
test('flags unsigned webhook', () => assert.ok(ids("exports.handler=async()=>{/* didit webhook */}").includes('webhook-unsigned')));
test('safe wrapped function has no high findings', () => {
  const r = scan("const {api}=require('./_common');exports.handler=api(async({sb,user,body})=>{const {data}=await sb.from('t').select('*').eq('user_id',user.id);return {ok:1}},{method:'POST',maxBody:1000});", 'ok.js');
  assert.deepEqual(r.filter(x => ['HIGH', 'CRITICAL'].includes(x.severity)), []);
});
test('scanner finds nothing critical in our own functions', () => {
  const d = path.join(__dirname, '..', 'netlify', 'functions');
  for (const f of fs.readdirSync(d).filter(f => f.endsWith('.js'))) assert.deepEqual(scan(fs.readFileSync(path.join(d, f), 'utf8'), f).filter(x => x.severity === 'CRITICAL'), [], f);
});
