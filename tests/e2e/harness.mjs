// Shared browser-test harness: serves public/ locally, replaces the Supabase
// library with an in-page fake database, and fakes the serverless functions.
// Nothing here touches a live service.
import http from 'http'; import fs from 'fs'; import path from 'path'; import { chromium, firefox, webkit } from 'playwright';
import { fileURLToPath } from 'url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/json', '.woff2': 'font/woff2', '.txt': 'text/plain' };
export function serve(extraHeaders) {
  const srv = http.createServer((q, r) => {
    let p = decodeURIComponent(q.url.split('?')[0].split('#')[0]); if (p === '/') p = '/index.html';
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end('nf'); }
    r.writeHead(200, Object.assign({ 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }, extraHeaders || {})); fs.createReadStream(f).pipe(r);
  });
  return new Promise(res => srv.listen(0, '127.0.0.1', () => res({ srv, base: 'http://127.0.0.1:' + srv.address().port })));
}
export const STUB = `window.__db=window.__db||{goals:[],memory_items:[],permission_ledger:[],intentions:[],case_shares:[]};window.__net=window.__net!==false;let __id=0;
window.supabase={createClient:()=>{
 const sess={access_token:'t',user:{id:'u-1',email:'',is_anonymous:true}};
 const mk=(t)=>{const st={op:'select',row:null,flt:[]};
  const o={select:()=>o,insert:(r)=>{st.op='insert';st.row=r;return o;},update:(r)=>{st.op='update';st.row=r;return o;},delete:()=>{st.op='delete';return o;},
   eq:(k,v)=>{st.flt.push([k,v]);return o;},is:()=>o,neq:()=>o,order:()=>o,limit:()=>o,
   single:()=>run(true),maybeSingle:()=>run(true),then:(a,b)=>run(false).then(a,b)};
  function run(one){ if(!window.__net) return Promise.resolve({data:null,error:{message:'Failed to fetch'}});
   const tab=window.__db[t]||(window.__db[t]=[]);
   if(st.op==='insert'){const r=Object.assign({id:'r'+(++__id),created_at:new Date().toISOString(),updated_at:new Date().toISOString(),status:'active',uses:0},st.row);tab.unshift(r);return Promise.resolve({data:one?r:[r],error:null});}
   if(st.op==='update'){tab.forEach(r=>{if(st.flt.every(f=>r[f[0]]===f[1]))Object.assign(r,st.row);});return Promise.resolve({data:[],error:null});}
   if(st.op==='delete'){window.__db[t]=tab.filter(r=>!st.flt.every(f=>r[f[0]]===f[1]));return Promise.resolve({data:[],error:null});}
   const rows=tab.filter(r=>st.flt.every(f=>r[f[0]]===f[1]));
   return Promise.resolve({data:one?(rows[0]||null):rows.slice(),count:rows.length,error:null});}
  return o;};
 return {auth:{onAuthStateChange:(cb)=>{window.__cb=cb;},getSession:()=>Promise.resolve({data:{session:window.__sess||null}}),
  signInAnonymously:()=>{if(!window.__net)return Promise.reject(new Error('Failed to fetch'));window.__sess=sess;return Promise.resolve({data:{session:sess},error:null});},
  signInWithOtp:()=>Promise.resolve({}),updateUser:()=>Promise.resolve({data:{},error:null}),refreshSession:()=>Promise.resolve({data:{session:null}}),signOut:()=>Promise.resolve({}),mfa:{listFactors:()=>Promise.resolve({data:{totp:(window.__mfa=window.__mfa||[]).slice()},error:null}),enroll:()=>{const f={id:'f'+((window.__mfa=window.__mfa||[]).length+1),status:'unverified'};window.__mfa.push(f);return Promise.resolve({data:{id:f.id,totp:{qr_code:'data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2210%22 height=%2210%22/>',secret:'JBSWY3DPEHPK3PXP'}},error:null});},challenge:()=>Promise.resolve({data:{id:'c1'},error:null}),verify:(a)=>{if(a.code!=='123456')return Promise.resolve({data:null,error:{message:'bad'}});window.__mfa.forEach(f=>{if(f.id===a.factorId)f.status='verified';});return Promise.resolve({data:{},error:null});},unenroll:(a)=>{window.__mfa=(window.__mfa||[]).filter(f=>f.id!==a.factorId);return Promise.resolve({data:{},error:null});}}},
  from:mk,rpc:()=>Promise.resolve({data:0})};}};`;
export const ROUTE = { task: 'recommend', need: 'deep', why: 'Weighing options needs the strongest model.', model: { id: 'gpt-oss-120b', label: 'GPT OSS 120B', tier: 'deep', where: 'cloud' }, fallbackUsed: false, attempts: [], ms: 1800 };
// PW_BROWSER=chromium|firefox|webkit picks the engine (the CI matrix uses all three).
export async function launch() {
  const which = process.env.PW_BROWSER || 'chromium';
  if (which === 'firefox') return firefox.launch();
  if (which === 'webkit') return webkit.launch();
  const local = process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium';
  return chromium.launch(fs.existsSync(local) ? { executablePath: local, args: ['--no-sandbox'] } : { args: ['--no-sandbox'] });
}
// fns: { name: object | (postData, url) => object | {__status, ...} }
export async function newPage(browser, base, fns, opts) {
  const o = Object.assign({ width: 1280, height: 800, verified: false }, opts || {});
  const ctx = await browser.newContext({ viewport: { width: o.width, height: o.height }, acceptDownloads: true });
  const page = await ctx.newPage(); const errs = []; const calls = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  page.on('dialog', d => d.accept());
  if (o.verified) await page.addInitScript(() => { window.__sess = { access_token: 't', user: { id: 'u-1', email: 'me@x.com', is_anonymous: false } }; });
  await page.route('**/vendor/supabase.js', r => r.fulfill({ contentType: 'text/javascript', body: STUB }));
  await page.route('**/.netlify/functions/*', r => {
    const n = r.request().url().split('/').pop().split('?')[0]; const body = r.request().postData();
    let b = {}; try { b = JSON.parse(body || '{}'); } catch (e) {}
    calls.push({ name: n, body: b });
    let v = fns && fns[n]; if (typeof v === 'function') v = v(b, r.request().url());
    if (!v) v = {};
    const st = v.__status || 200; const out = Object.assign({}, v); delete out.__status;
    r.fulfill({ status: st, contentType: 'application/json', body: JSON.stringify(out) });
  });
  return { ctx, page, errs, calls };
}
export function reporter() {
  let pass = 0, fail = 0;
  return { ok(name, cond) { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name); } }, done() { console.log(`\n${pass} passed, ${fail} failed`); return fail; } };
}
