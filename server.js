const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),dns=require('dns').promises,net=require('net');
const PORT=process.env.PORT||3000,DB=process.env.DB_PATH||path.join(__dirname,'data','db.json'),PUB=path.join(__dirname,'public');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex'),GENESIS='0'.repeat(64);
let db={cases:[],memory:[],ledger:[],members:[]};try{db=JSON.parse(fs.readFileSync(DB))}catch{}db.members=db.members||[];
const save=()=>{fs.mkdirSync(path.dirname(DB),{recursive:true});fs.writeFileSync(DB+'.tmp',JSON.stringify(db,null,1));fs.renameSync(DB+'.tmp',DB)};
// Tamper-evident ledger: each entry hashes the previous one.
function log(type,detail){const prev=db.ledger.length?db.ledger.at(-1).hash:GENESIS,i=db.ledger.length,ts=new Date().toISOString();
 db.ledger.push({i,ts,type,detail,prev,hash:sha(prev+i+ts+type+JSON.stringify(detail))});save()}
function verify(){let prev=GENESIS;for(const e of db.ledger){if(e.prev!==prev||e.hash!==sha(prev+e.i+e.ts+e.type+JSON.stringify(e.detail)))return{ok:false,brokenAt:e.i};prev=e.hash}return{ok:true,entries:db.ledger.length,head:prev}}
async function llm(prompt){const k=process.env.ANTHROPIC_API_KEY;if(!k)return null;
 try{const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'x-api-key':k,'anthropic-version':'2023-06-01','content-type':'application/json'},signal:AbortSignal.timeout(12000),
 body:JSON.stringify({model:process.env.ANTHROPIC_MODEL||'claude-sonnet-4-6',max_tokens:1500,messages:[{role:'user',content:prompt+'\nReply with JSON only.'}]})});
 return JSON.parse((await r.json()).content[0].text.replace(/```json|```/g,'').trim())}catch{return null}}
const RISKY=/\b(delete|erase|send|email|pay|payment|transfer|publish|deploy|production|wire|fire|terminate|shutdown|block)\b/i;
async function plan(text,mem){
 const a=await llm(`User intention: "${text}". Saved context: ${mem.map(m=>m.text).join('; ')||'none'}. Return {"objective":"","risks":[""],"unknowns":[""],"steps":[{"title":"","needsApproval":true}],"expected":"","risk":"low|medium|high","confidence":0.0}`);
 if(a&&Array.isArray(a.steps)&&['low','medium','high'].includes(a.risk))return{...a,source:'ai'};
 const risk=RISKY.test(text)?'high':text.length>120?'medium':'low';
 return{objective:text,risks:risk==='high'?['Action may be hard to reverse']:['Assumptions are unverified'],unknowns:['Success criteria not stated','Deadline not stated'],
 steps:[{title:'Clarify scope',needsApproval:false},{title:'Read the pages you approve',needsApproval:true},{title:'Report findings with verified quotes',needsApproval:false}],
 expected:'An evidence-backed report where every quote is checked against the page',risk,confidence:.55,source:'local'}}
const PRIVATE=/^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|::1|f[cd])/i,norm=s=>String(s).replace(/\s+/g,' ').trim();
async function pageText(u,hops=0){const url=new URL(u);if(url.protocol!=='https:')throw Error('Only https addresses are allowed');
 for(const{address}of await dns.lookup(url.hostname,{all:true}))if(PRIVATE.test(address))throw Error('Private network addresses are blocked');
 const r=await fetch(u,{redirect:'manual',signal:AbortSignal.timeout(8000)});
 if(r.status>=300&&r.status<400&&r.headers.get('location')){if(hops>=3)throw Error('Too many redirects');return pageText(new URL(r.headers.get('location'),u).href,hops+1)}
 const buf=Buffer.from(await r.arrayBuffer()).subarray(0,1e6);
 return{hash:sha(buf),text:norm(buf.toString('utf8').replace(/<(script|style)[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' '))}}
const readPages=(c,urls)=>Promise.all(urls.slice(0,3).map(async u=>{try{const{text,hash}=await pageText(u);
 let list=(await llm(`Goal: "${c.text}". From this page text return {"findings":[{"claim":"","quote":""}]} (max 3) with quotes copied EXACTLY.\n${text.slice(0,12000)}`))?.findings;
 if(!Array.isArray(list)){const kw=c.text.toLowerCase().split(/\W+/).filter(w=>w.length>3);
  list=(text.match(/[^.!?]{40,240}[.!?]/g)||[]).map(s=>({s:s.trim(),n:kw.filter(w=>s.toLowerCase().includes(w)).length})).sort((a,b)=>b.n-a.n).slice(0,3).map(x=>({claim:'Most relevant passage',quote:x.s}))}
 return{url:u,sha256:hash,findings:list.map(f=>({...f,verified:norm(text).includes(norm(f.quote))}))}}catch(e){return{url:u,error:e.message}}}));
const E=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function pdf(lines){const L=[];for(const l of lines)for(let i=0;i<Math.max(1,l.length);i+=95)L.push(l.slice(i,i+95));
 const pages=[];for(let i=0;i<L.length;i+=52)pages.push(L.slice(i,i+52));
 const esc=s=>s.replace(/[\\()]/g,'\\$&').replace(/[^\x20-\x7e\u00a0-\u00ff]/g,'?'),o=[],kids=[];
 o[1]='<</Type/Catalog/Pages 2 0 R>>';o[3]='<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>';
 pages.forEach((pg,i)=>{const pn=4+i*2,cn=pn+1,st='BT /F1 10 Tf 50 750 Td 14 TL '+pg.map(l=>'('+esc(l)+') Tj T*').join(' ')+' ET';kids.push(pn+' 0 R');
  o[pn]=`<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 3 0 R>>>>/Contents ${cn} 0 R>>`;o[cn]=`<</Length ${Buffer.byteLength(st,'latin1')}>>\nstream\n${st}\nendstream`});
 o[2]=`<</Type/Pages/Kids[${kids.join(' ')}]/Count ${kids.length}>>`;
 let out='%PDF-1.4\n';const off=[];for(let n=1;n<o.length;n++){off[n]=Buffer.byteLength(out,'latin1');out+=`${n} 0 obj\n${o[n]}\nendobj\n`}
 const x=Buffer.byteLength(out,'latin1');out+=`xref\n0 ${o.length}\n0000000000 65535 f \n`+off.slice(1).map(v=>String(v).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<</Size ${o.length}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
 return Buffer.from(out,'latin1')}
const send=(res,code,o)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(o))};
const body=req=>new Promise(r=>{let d='';req.on('data',c=>{d+=c;if(d.length>1e5)req.destroy()});req.on('end',()=>{try{r(JSON.parse(d||'{}'))}catch{r({})}})});
http.createServer(async(req,res)=>{try{
 const p=new URL(req.url,'http://x').pathname,m=req.method;let x;
 if(x=p.match(/^\/s\/([a-f0-9]{32})$/)){const c=db.cases.find(k=>k.share&&k.share.token===x[1]&&new Date(k.share.expires)>new Date());
  if(!c){res.writeHead(404,{'content-type':'text/plain'});return res.end('This link has expired or does not exist.')}
  res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Shared case</title><body style="font:16px/1.6 Georgia,serif;max-width:720px;margin:2rem auto;padding:0 1rem"><h1>${E(c.text)}</h1><p>Status: ${E(c.status)} · Risk: ${E(c.plan.risk)} · Read-only · Expires ${E(c.share.expires)}</p><p>${E(c.plan.expected)}</p><ul>${c.plan.steps.map(s=>`<li>${E(s.title)}</li>`).join('')}</ul>${(c.evidence||[]).map(e=>`<h3>${E(e.url)}</h3>${(e.findings||[]).map(f=>`<blockquote>${E(f.quote)} <small>${f.verified?'verified on page':'UNVERIFIED'}</small></blockquote>`).join('')}`).join('')}`)}
 if(!p.startsWith('/api/')){const f=path.join(PUB,p==='/'?'index.html':p);
  if(!f.startsWith(PUB)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end('Not found')}
  res.writeHead(200,{'content-type':({'.html':'text/html; charset=utf-8','.js':'text/javascript','.json':'application/manifest+json'})[path.extname(f)]||'text/plain'});return fs.createReadStream(f).pipe(res)}
 const b=m==='POST'?await body(req):{};
 const key=req.headers['x-key'],me=db.members.find(k=>key&&k.hash===sha(String(key)));
 if(p==='/api/team'&&m==='GET')return send(res,200,{open:!db.members.length,me:me&&{id:me.id,name:me.name,role:me.role},members:me?db.members.map(k=>({id:k.id,name:k.name,role:k.role})):[]});
 if(p==='/api/team/setup'&&m==='POST'){if(db.members.length)return send(res,409,{error:'A team already exists.'});const n=String(b.name||'').trim().slice(0,40);if(!n)return send(res,400,{error:'Enter your name.'});
  const k=crypto.randomBytes(24).toString('hex');db.members.push({id:crypto.randomUUID(),name:n,role:'owner',hash:sha(k)});log('team_setup',{by:me&&me.name,name:n});return send(res,200,{key:k})}
 if(db.members.length&&!me)return send(res,401,{error:'Enter your access key to continue.'});
 if(p==='/api/team/invite'&&m==='POST'){if(!me||me.role!=='owner')return send(res,403,{error:'Only the owner can invite people.'});const n=String(b.name||'').trim().slice(0,40);if(!n)return send(res,400,{error:'Enter a name.'});
  const k=crypto.randomBytes(24).toString('hex');db.members.push({id:crypto.randomUUID(),name:n,role:'member',hash:sha(k)});log('team_invite',{by:me&&me.name,member:n});return send(res,200,{key:k})}
 if(m==='GET'&&(x=p.match(/^\/api\/cases\/([\w-]+)\/pdf$/))){const c=db.cases.find(k=>k.id===x[1]);if(!c)return send(res,404,{error:'No such case'});
  const L=[c.text,'Status: '+c.status+'   Risk: '+c.plan.risk,'Created: '+c.created,'','Expected: '+c.plan.expected,'','Steps:',...c.plan.steps.map(s=>'- '+s.title),'','Risks: '+(c.plan.risks||[]).join('; '),'Unknowns: '+(c.plan.unknowns||[]).join('; '),'','Approvals:',...(c.approvals||[]).map(a=>`- ${a.name}: ${a.decision} (${a.ts})`)];
  for(const e of c.evidence||[]){L.push('','Source: '+e.url,e.sha256?'sha256 '+e.sha256:'Error: '+e.error);for(const f of e.findings||[])L.push('  ['+(f.verified?'verified':'UNVERIFIED')+'] '+f.quote)}
  if(c.outcome)L.push('','Outcome: '+c.outcome);L.push('','Ledger head: '+(db.ledger.at(-1)||{}).hash);
  res.writeHead(200,{'content-type':'application/pdf','content-disposition':'attachment; filename="case.pdf"'});return res.end(pdf(L))}
 if(m==='GET'&&p==='/api/state')return send(res,200,{cases:db.cases,memory:db.memory,ai:!!process.env.ANTHROPIC_API_KEY});
 if(m==='GET'&&p==='/api/ledger')return send(res,200,db.ledger);
 if(m==='POST'&&p==='/api/erase'){if(me&&me.role!=='owner')return send(res,403,{error:'Only the owner can erase data.'});if(b.confirm!=='ERASE')return send(res,400,{error:'Type ERASE to confirm.'});db={cases:[],memory:[],ledger:[],members:[]};log('erase',{by:me&&me.name,});return send(res,200,{ok:true})}
 if(m==='GET'&&p==='/api/verify')return send(res,200,verify());
 if(m==='GET'&&p==='/api/export')return send(res,200,{...db,members:db.members.map(k=>({id:k.id,name:k.name,role:k.role}))});
 if(m==='POST'&&p==='/api/intent'){const t=String(b.text||'').trim();if(t.length<5||t.length>220)return send(res,400,{error:'Describe your goal in 5 to 220 characters.'});
  const c={id:crypto.randomUUID(),text:t,created:new Date().toISOString(),status:'planned',plan:await plan(t,b.useMemory===false?[]:db.memory)};
  db.cases.unshift(c);log('intent',{by:me&&me.name,case:c.id,risk:c.plan.risk,source:c.plan.source});return send(res,200,c)}
 if(x=p.match(/^\/api\/cases\/([\w-]+)\/(decide|execute|outcome|share|email)$/)){const c=db.cases.find(k=>k.id===x[1]);if(!c||m!=='POST')return send(res,404,{error:'No such case'});
  if(x[2]==='email'){if(!['approved','executed','closed'].includes(c.status))return send(res,403,{error:'Approve the case before sending email.'});
   const to=(Array.isArray(b.to)?b.to:String(b.to||'').split(/[,\s]+/)).filter(Boolean).slice(0,5);
   if(!to.length||!to.every(a=>/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(a)))return send(res,400,{error:'Enter 1 to 5 valid email addresses.'});
   if(!process.env.RESEND_API_KEY)return send(res,501,{error:'Email is not set up. Set RESEND_API_KEY and MAIL_FROM, then restart.'});
   const subject=String(b.subject||c.text).slice(0,150),text=String(b.body||'').slice(0,5000);if(!text)return send(res,400,{error:'Write the message first.'});
   const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{authorization:'Bearer '+process.env.RESEND_API_KEY,'content-type':'application/json'},signal:AbortSignal.timeout(15000),body:JSON.stringify({from:process.env.MAIL_FROM||'onboarding@resend.dev',to,subject,text})});
   const j=await r.json().catch(()=>({}));if(!r.ok)return send(res,502,{error:'The email provider refused it: '+(j.message||r.status)});
   c.emails=(c.emails||[]).concat({to,subject,id:j.id,ts:new Date().toISOString()});log('email_sent',{case:c.id,to,subject,id:j.id});return send(res,200,c)}
  if(x[2]==='share'){c.share={token:crypto.randomBytes(16).toString('hex'),expires:new Date(Date.now()+864e5).toISOString()};log('share',{by:me&&me.name,case:c.id,expires:c.share.expires});return send(res,200,c)}
  if(x[2]==='decide'){if(c.status!=='planned')return send(res,409,{error:'This case already has a decision.'});
   if(!['approve','reject'].includes(b.decision))return send(res,400,{error:'Decision must be approve or reject.'});
   if(b.decision==='approve'&&c.plan.risk==='high'&&b.ack!==true)return send(res,400,{error:'High-risk plans need your explicit acknowledgement.'});
   const who=me?me.id:'local';c.approvals=c.approvals||[];if(c.approvals.some(a=>a.by===who))return send(res,409,{error:'You have already decided on this case.'});
   c.approvals.push({by:who,name:me?me.name:'local',decision:b.decision,ts:new Date().toISOString()});
   const need=c.plan.risk==='high'&&db.members.length>1?2:1,yes=c.approvals.filter(a=>a.decision==='approve').length;
   c.status=b.decision==='reject'?'rejected':yes>=need?'approved':'planned';c.need=need;
   log('decision',{by:me&&me.name,case:c.id,decision:b.decision,ack:!!b.ack,yes,need});return send(res,200,c)}
  if(x[2]==='execute'){if(c.status!=='approved')return send(res,403,{error:'No recorded approval for this case.'});
   const urls=(Array.isArray(b.urls)?b.urls:[]).filter(s=>typeof s==='string'&&s);if(!urls.length)return send(res,400,{error:'Add 1 to 3 https addresses.'});
   c.evidence=await readPages(c,urls);c.status='executed';log('execute',{by:me&&me.name,case:c.id,pages:c.evidence.map(e=>({url:e.url,sha256:e.sha256||null}))});return send(res,200,c)}
  if(!['approved','executed'].includes(c.status))return send(res,409,{error:'Approve the case before recording an outcome.'});
  c.outcome=String(b.reported||'').slice(0,500);c.status='closed';log('outcome',{by:me&&me.name,case:c.id});return send(res,200,c)}
 if(m==='POST'&&p==='/api/memory'){const t=String(b.text||'').trim().slice(0,300);if(!t)return send(res,400,{error:'Memory text is empty.'});
  const it={id:crypto.randomUUID(),text:t,created:new Date().toISOString()};db.memory.push(it);log('memory_add',{by:me&&me.name,id:it.id});return send(res,200,it)}
 if(m==='DELETE'&&(x=p.match(/^\/api\/memory\/([\w-]+)$/))){db.memory=db.memory.filter(k=>k.id!==x[1]);log('memory_delete',{by:me&&me.name,id:x[1]});return send(res,200,{ok:true})}
 send(res,404,{error:'Not found'})}catch(e){send(res,500,{error:e.message})}}).listen(PORT,()=>console.log('Hybrid Octopus OS running at http://localhost:'+PORT));
