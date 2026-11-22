(function(){
  function e(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  var N={
    human:{t:'You',s:'the authority',row:0,status:'built',what:'You state an intention, correct the AI, approve or deny actions, and can revoke any approval. Nothing consequential happens without you.',in:'Results, evidence, questions',out:'Intention text, corrections, approvals',file:'Browser'},
    app:{t:'Web app',s:'experience',row:1,status:'built',what:'Command Center, Case files, Memory, Trust Kernel, run report, security-response demo. Installable, reads cached data offline.',in:'Your actions',out:'Authenticated calls to server functions',file:'public/app.js, features.js, v7.js, secops.js'},
    intent:{t:'Intention + Understanding',s:'what do you mean?',row:2,status:'built',what:'Splits the goal into tasks, says what it understood, what it already knows from your memory, what it does not know, what it assumes, and asks questions. You can correct it before anything proceeds.',in:'Intention, your answers, saved context',out:'Structured understanding',file:'netlify/functions/understand.js'},
    memory:{t:'Living Memory',s:'your context',row:2,status:'built',what:'Goals, projects, notes, preferences, decisions, lessons. Retrieval explains why each item was used; conflicts and outdated items are flagged. Stored apart from any model so it stays when a model changes.',in:'Items you saved',out:'Relevant context with reasons',file:'_memory.js, memory-check.js'},
    router:{t:'Model router',s:'which AI, and why',row:3,status:'built',what:'Chooses a fast or deep model per task, falls back when one fails, demotes models that keep failing, and records which model answered and why. Prompts are not stored.',in:'Prompt + task type',out:'Validated JSON answer + route record',file:'_models.js'},
    models:{t:'AI models',s:'Groq open-weight',row:3,status:'built',what:'GPT OSS 120B and 20B, Llama 3.3 70B and 3.1 8B today. Adding a provider is one registry entry. Voice, vision and coding specialists are roadmap.',in:'Prompts (your text leaves our systems for the provider)',out:'Model output',file:'External service'},
    reason:{t:'Reasoning',s:'recommend, consequence, compare',row:4,status:'built',what:'Recommendation with evidence and alternatives, consequence preview with risk level, side-by-side comparison. Confidence is capped and unknowns are stated.',in:'Understanding + memory',out:'Recommendation, risk, alternatives',file:'recommend.js, consequence.js, compare.js'},
    trust:{t:'Trust Kernel',s:'permission + approval',row:5,status:'built',what:'One server-side verifier decides every real action: the approval must exist, be yours, match this case and this kind of action, be under 30 minutes old, unrevoked and unused. The browser cannot grant itself anything.',in:'Approval id + requested action',out:'Allow or refuse',file:'_permissions.js, permissions.js'},
    tools:{t:'Execution tools',s:'permitted actions only',row:6,status:'built',what:'Research reader (pages you supply, SSRF-safe), email send, share link, security-response sandbox. Each claims its approval before running so it cannot run twice.',in:'Verified approval',out:'Action result',file:'research.js, send-email.js, share-case.js, secops.js, _fetch.js'},
    verify:{t:'Verification',s:'prove it',row:7,status:'built',what:'Quotes checked against page text by code, pages fingerprinted, security actions re-checked by the server against its own records, run report built only from server-written events.',in:'Tool results',out:'Evidence, checks, report',file:'research.js, secops.js, report.js'},
    ledger:{t:'Ledger + database',s:'tamper-evident record',row:8,status:'built',what:'SHA-256 hash-chained ledger written only by the server; Postgres row-level security on every table; users can export or erase everything.',in:'Events from every stage',out:'Receipts, audit records, proof page figures',file:'_ledger.js, supabase/hardening.sql'},
    ind:{t:'Industry modules',s:'Healthcare, Education, Robotics, Hybrid Verse',row:9,status:'roadmap',what:'Domain vocabulary and checks that would sit on the same core. Not built. Business is the only domain exercised end to end.',in:'-',out:'-',file:'Roadmap'},
    ext:{t:'Outside world',s:'web pages, email, real systems',row:9,status:'roadmap',what:'Today: only pages you supply and email under approval. Real connectors (identity provider, firewall, payments) are roadmap; the security demo uses a sandbox.',in:'Approved calls',out:'Responses',file:'Roadmap'}
  };
  var ROWS=[['human'],['app'],['intent','memory'],['router','models'],['reason'],['trust'],['tools'],['verify'],['ledger'],['ind','ext']];
  var PATH=[['human','You type an intention'],['app','The app sends it with your sign-in token'],['intent','Understanding splits it and finds gaps'],['memory','Your saved context is retrieved, with reasons'],['router','The router picks a model for this task'],['models','The model answers; code validates the JSON'],['reason','A recommendation and risk preview are produced'],['human','You review, correct and approve'],['trust','The Trust Kernel verifies your approval'],['tools','The permitted tool runs, once'],['verify','Evidence is checked and fingerprinted'],['ledger','Everything is written to the ledger, and you get a report']];
  var d=document.getElementById('diagram'); if(!d) return;
  var html='';
  ROWS.forEach(function(r,i){
    html+='<div class="drow">'+r.map(function(k){var n=N[k];return '<button class="dnode'+(n.status==='roadmap'?' rm':'')+'" data-k="'+k+'" aria-label="'+e(n.t)+', '+e(n.status)+'"><b>'+e(n.t)+'</b><small>'+e(n.s)+(n.status==='roadmap'?' · roadmap':'')+'</small></button>';}).join('')+'</div>';
    if(i<ROWS.length-1) html+='<div class="darrow" data-r="'+i+'">↓</div>';
  });
  d.innerHTML=html;
  var info=document.getElementById('nodeInfo');
  function show(k){
    var n=N[k]; info.innerHTML='<b>'+e(n.t)+'</b> <span class="tag '+(n.status==='built'?'functional':'roadmap')+'">'+(n.status==='built'?'built':'roadmap')+'</span><p>'+e(n.what)+'</p><p><b>Receives:</b> '+e(n.in)+'<br><b>Sends:</b> '+e(n.out)+'<br><b>Implemented in:</b> '+e(n.file)+'</p>';
    d.querySelectorAll('.dnode').forEach(function(b){b.classList.toggle('sel',b.dataset.k===k);});
  }
  d.addEventListener('click',function(ev){var b=ev.target.closest('.dnode'); if(b) show(b.dataset.k);});
  var timer=null,msg=document.getElementById('flowMsg');
  function clear(){d.querySelectorAll('.lit').forEach(function(x){x.classList.remove('lit');});}
  function stop(){if(timer){clearTimeout(timer);timer=null;} clear();}
  function play(){
    stop(); var i=0, reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    (function step(){
      clear(); if(i>=PATH.length){msg.textContent='Done. Every step above is something the system really does; the security demo shows it live.'; return;}
      var p=PATH[i], node=d.querySelector('.dnode[data-k="'+p[0]+'"]'); node.classList.add('lit'); show(p[0]);
      var row=node.closest('.drow'); var nx=row.nextElementSibling; if(nx&&nx.classList.contains('darrow')) nx.classList.add('lit');
      msg.textContent=(i+1)+' of '+PATH.length+': '+p[1]; i++; timer=setTimeout(step,reduce?2200:1500);
    })();
  }
  document.getElementById('playBtn').addEventListener('click',play);
  document.getElementById('stopBtn').addEventListener('click',function(){stop();msg.textContent='';});
  show('trust');
})();
(function(){
  function e(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  var rows=[['Business','functional','Business research workflow and the security-response journey work end to end.'],['Healthcare','roadmap','Not built. Needs clinical safety review and privacy compliance first.'],['Education','roadmap','Not built.'],['Robotics','roadmap','Not built. No hardware integration exists.'],['Hybrid Verse','roadmap','Concept only.']];
  var t=document.getElementById('ind'); if(t) t.innerHTML=rows.map(function(r){return '<tr><td>'+e(r[0])+'</td><td><span class="tag '+r[1]+'">'+(r[1]==='functional'?'working':'roadmap')+'</span></td><td>'+e(r[2])+'</td></tr>';}).join('');
})();
