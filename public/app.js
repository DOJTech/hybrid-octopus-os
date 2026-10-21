'use strict';

// ---- Fill these in with your own Supabase project's values ----
// Project Settings → API in your Supabase dashboard.
// The anon key is safe to expose client-side — it can only do what your
// Row Level Security policies in supabase/schema.sql allow, which is
// "a user can only touch their own rows."
const SUPABASE_URL = 'https://uuywhribxowroxmkqmro.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_1CzzHwGsN1Wl69iRbeYhYA_CpOb66yU';
// -----------------------------------------------------------------

let supa = null;
let currentUser = null;
let currentSession = null;
let selectedLanguage = 'en';
try {
  const savedLang = window.localStorage.getItem('hos_language');
  if (savedLang) selectedLanguage = savedLang;
} catch (e) {}

function authedHeaders() {
  return {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer ' + (currentSession ? currentSession.access_token : ''),
  };
}

async function callFn(name, payload, retried) {
  const ctrl = new AbortController();
  const timer = setTimeout(function(){ ctrl.abort(); }, 30000);
  let resp;
  try {
    resp = await fetch('/.netlify/functions/' + name, {
      method: 'POST',
      headers: authedHeaders(),
      body: JSON.stringify(payload || {}),
      signal: ctrl.signal,
    });
  } catch (e) {
    throw new Error(e && e.name === 'AbortError'
      ? 'The request took too long. Please try again.'
      : (navigator.onLine === false ? 'You appear to be offline. Check your connection and try again.' : 'Could not reach the server. Please try again.'));
  } finally { clearTimeout(timer); }
  const data = await resp.json().catch(function () { return {}; });
  if (!resp.ok) {
    if (resp.status === 401) {
      if (!retried && supa) {
        try {
          var rr = await supa.auth.refreshSession();
          if (rr && rr.data && rr.data.session) { currentSession = rr.data.session; currentUser = rr.data.session.user; return callFn(name, payload, true); }
        } catch (e) {}
      }
      throw new Error('Your session ended. Please reload the page to continue.');
    }
    throw new Error((data && data.message) || ('Something went wrong (' + resp.status + '). Please try again.'));
  }
  return data;
}

// No sign-in screen. Every visitor silently gets their own private workspace:
// a Supabase anonymous session. It is still a real, separate identity, so the
// database rules (each person sees only their own rows), the ledger, the rate
// limits and the email approval gate all keep working exactly as before.
// People can optionally attach an email later (My data) to secure the workspace.
function hasVerifiedEmail() {
  return !!(currentUser && currentUser.email && !currentUser.is_anonymous);
}

function notice(text) {
  var el = document.getElementById('noticeBar');
  if (!el) {
    el = document.createElement('div');
    el.id = 'noticeBar'; el.setAttribute('role', 'status');
    el.style.cssText = 'position:fixed;left:50%;bottom:64px;transform:translateX(-50%);z-index:300;max-width:90vw;background:var(--panel,#0b1220);border:1px solid var(--line,#1f2a44);color:var(--ink,#e6edf7);padding:10px 16px;border-radius:10px;font-size:0.84rem;line-height:1.5;box-shadow:0 8px 30px rgba(0,0,0,.45);';
    document.body.appendChild(el);
  }
  el.textContent = text; el.style.display = 'block';
  clearTimeout(notice._t); notice._t = setTimeout(function () { el.style.display = 'none'; }, 9000);
}

function bootFail(text) {
  document.getElementById('bootMsg').style.display = 'none';
  document.getElementById('bootErrorText').textContent = text;
  document.getElementById('bootError').style.display = 'block';
  document.getElementById('bootGate').style.display = 'flex';
}
function bootOk() { document.getElementById('bootGate').style.display = 'none'; }

function sessionErrorText(e) {
  var m = String(e && e.message || e || '');
  if (/anonymous/i.test(m) && /disabled|not enabled|not allowed/i.test(m)) {
    console.error('Anonymous sign-ins are switched off in Supabase: Authentication, Sign In / Providers, Allow anonymous sign-ins.');
    return 'This workspace is not fully switched on yet. Please try again shortly.';
  }
  if (/rate|too many|429/i.test(m)) return 'Too many new workspaces were started from your network just now. Wait a minute and try again.';
  if (navigator.onLine === false || /fetch|network|failed to/i.test(m)) return 'Could not reach the service. Check your connection and try again.';
  return 'We could not start your workspace. Please try again.';
}

var __hosLoadedFor = null;
var __hosStarting = false;

function applySession(s) {
  currentSession = s;
  currentUser = s ? s.user : null;
  if (!currentUser) return;
  bootOk();
  if (__hosLoadedFor !== currentUser.id) { __hosLoadedFor = currentUser.id; loadUserData(); }
}

async function startSession() {
  if (__hosStarting) return;
  __hosStarting = true;
  document.getElementById('bootError').style.display = 'none';
  document.getElementById('bootMsg').style.display = 'block';
  try {
    var res = await supa.auth.getSession();
    var s = res && res.data && res.data.session;
    if (!s) {
      var an = await supa.auth.signInAnonymously();
      if (an.error) throw an.error;
      s = an.data && an.data.session;
    }
    if (!s) throw new Error('no session');
    applySession(s);
  } catch (e) {
    console.error('session start failed', e);
    bootFail(sessionErrorText(e));
  } finally { __hosStarting = false; }
}

function initAuth() {
  if (!window.supabase || SUPABASE_URL.indexOf('YOUR-PROJECT') !== -1) {
    bootFail('The app could not load fully. Please refresh the page.');
    return;
  }
  supa = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  // A confirmation link that was used twice or has expired puts #error=... in the
  // address bar. Tell the person in plain words, then clean the address.
  (function linkNotice() {
    var h = window.location.hash || '';
    if (!/error_code=|error=/.test(h)) return;
    var p = new URLSearchParams(h.replace(/^#/, ''));
    var msg = p.get('error_code') === 'otp_expired'
      ? 'That confirmation link has expired or was already used. Open My data and request a new one.'
      : 'That link did not work. Open My data and request a new one.';
    try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) {}
    setTimeout(function () { notice(msg); }, 600);
  })();

  supa.auth.onAuthStateChange(function (event, s) {
    // Never await other Supabase calls inside this callback (it can deadlock): defer.
    setTimeout(function () {
      if (s) { applySession(s); if (event === 'USER_UPDATED') refreshAccountBox(); }
      else if (event === 'SIGNED_OUT') { currentSession = null; currentUser = null; __hosLoadedFor = null; startSession(); }
    }, 0);
  });

  document.getElementById('bootRetryBtn').addEventListener('click', startSession);
  startSession();
}

const STAGE_NAMES = ['Intention','Understanding','Orchestration','Recommendation','Consequence','Approval','Action','Outcome','Learning'];
let currentStage = 0;
let session = {
  intention: '',
  understanding: null,
  domain: null,
  capabilities: [],
  recommendation: null,
  consequence: null,
  execLog: [],
  outcome: null,
  learning: null,
};
let continuityLog = [];
let memoryEnabled = true;
let memoryItems = [];
let permissionLedger = [];
let storageAvailable = false;

function escapeHtml(s){
  return String(s==null?'':s).replace(/[&<>"'`]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','`':'&#96;'}[c]; });
}

// Loads this signed-in user's real rows from Postgres. Row Level Security
// (see supabase/schema.sql) means this query can only ever return rows
// where user_id = this user's own auth.uid() — a second user signed in on
// another device physically cannot see these rows, enforced by the database.
async function loadUserData(){
  try{
    const [ledgerRes, memRes, intRes] = await Promise.all([
      supa.from('permission_ledger').select('*').order('created_at', { ascending: false }).limit(100),
      supa.from('memory_items').select('*').order('created_at', { ascending: false }).limit(100),
      supa.from('intentions').select('*').order('created_at', { ascending: false }).limit(50),
    ]);
    permissionLedger = (ledgerRes.data || []).map(function(r){ return { id:r.id, time:r.created_at, stage:r.stage, action:r.action, intention:'', domain:'', permission:r.permission }; });
    memoryItems = (memRes.data || []).map(function(r){ return { id:r.id, text:r.text, why:r.why }; });
    continuityLog = (intRes.data || []).map(function(r){ return { id:r.id, goal:r.intention, domain:r.domain, status:r.status, time:new Date(r.created_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) }; });
    storageAvailable = true;
    document.getElementById('tkStorageBadge').textContent = 'real database, connected';
    document.getElementById('tkStorageBadge').style.color = 'var(--signal)';
  } catch(err){
    storageAvailable = false;
    document.getElementById('tkStorageBadge').textContent = 'database unavailable: ' + (err && err.message ? err.message : 'unknown error');
    console.error(err);
  }
  renderTrustLedger();
  renderMemoryList();
  renderContinuity();
  claimPendingInvite().then(loadTeamData);
}

let activeTeamId = null;
let myTeam = null; // { id, name, ownerId, isOwner, members: [...] }

// If this user's email has a pending team_members row with no user_id yet
// (an invite sent before they ever signed in), link it to their account now
// that we know who they are.
async function claimPendingInvite(){
  if(!supa || !currentUser || !currentUser.email) return;
  try{
    await supa.rpc('claim_team_invites');
  } catch(err){ console.error('claim invite failed', err); }
}

async function loadTeamData(){
  if(!supa || !currentUser) return;
  try{
    const { data: memberships } = await supa.from('team_members').select('team_id, role').eq('user_id', currentUser.id);
    if(!memberships || !memberships.length){ myTeam = null; renderTeamModal(); return; }
    const teamId = memberships[0].team_id;
    const myRole = memberships[0].role;
    const { data: teamRow } = await supa.from('teams').select('*').eq('id', teamId).maybeSingle();
    const { data: members } = await supa.from('team_members').select('*').eq('team_id', teamId);
    myTeam = {
      id: teamId,
      name: teamRow ? teamRow.name : 'Team',
      isOwner: teamRow ? teamRow.owner_id === currentUser.id : myRole === 'owner',
      myRole: myRole,
      members: members || [],
    };
  } catch(err){ console.error('load team failed', err); myTeam = null; }
  renderTeamModal();
}

function renderTeamModal(){
  const noTeam = document.getElementById('teamNoTeam');
  const hasTeam = document.getElementById('teamHasTeam');
  const needEmail = document.getElementById('teamNeedEmail');
  if(!hasVerifiedEmail() && !myTeam){
    needEmail.style.display = 'block'; noTeam.style.display = 'none'; hasTeam.style.display = 'none';
    return;
  }
  needEmail.style.display = 'none';
  if(!myTeam){
    noTeam.style.display = 'block';
    hasTeam.style.display = 'none';
    return;
  }
  noTeam.style.display = 'none';
  hasTeam.style.display = 'block';
  document.getElementById('teamNameDisplay').textContent = myTeam.name + (myTeam.isOwner ? ' (you own this team)' : ' (' + myTeam.myRole + ')');
  document.getElementById('teamMemberList').innerHTML = myTeam.members.map(function(m){
    return '<div style="font-size:0.82rem;color:var(--ink-dim);padding:4px 0;">' + escapeHtml(m.email) + ' — ' + escapeHtml(m.role) + (m.user_id ? '' : ' (invited, not yet joined)') + '</div>';
  }).join('');
  document.getElementById('teamInviteRow').style.display = myTeam.isOwner ? 'block' : 'none';
}

async function tkLogPermission(action, permissionText){
  const entry = {
    time: new Date().toISOString(),
    stage: STAGE_NAMES[currentStage] || ('Stage ' + currentStage),
    action: action,
    intention: session.intention || '',
    domain: session.domain || '',
    permission: permissionText || '',
  };
  permissionLedger.unshift(entry);
  renderTrustLedger();
  if(!storageAvailable || !supa || !currentUser) return entry;
  try{
    const res = await callFn('ledger', {
      intentionId: session.intentionRowId || null,
      action: action,
      stage: entry.stage,
      permission: permissionText || '',
    });
    entry.hash = res && res.hash ? res.hash.slice(0, 10) : '';
    entry.ledgerId = res && res.id ? res.id : null;
    renderTrustLedger();
  } catch(err){ console.error('permission ledger write failed', err); }
  return entry;
}

function renderTrustLedger(){
  const el = document.getElementById('trustLedgerList');
  if(!el) return;
  if(!permissionLedger.length){ el.innerHTML = '<div class="drawer-empty" style="margin-top:20px;">{no permission events logged yet, approve or reject something to see a real entry here}</div>'; return; }
  const actionColor = { granted: 'var(--signal)', denied: 'var(--ink-faint)', revoked: 'var(--ink-dim)' };
  el.innerHTML = permissionLedger.map(function(e){
    return '<div class="mem-item"><div>' +
      '<div class="mi-text"><span style="color:'+(actionColor[e.action]||'var(--ink)')+';font-family:\'IBM Plex Mono\',monospace;font-size:0.68rem;text-transform:uppercase;letter-spacing:0.06em;">'+escapeHtml(e.action)+'</span> · '+escapeHtml(e.stage)+'</div>' +
      '<div class="mi-why">'+escapeHtml(e.permission || e.intention)+'</div>' +
      '<div class="mi-why" style="opacity:0.6;">'+new Date(e.time).toLocaleString()+(e.hash ? ' · #'+escapeHtml(e.hash) : '')+'</div>' +
      '</div></div>';
  }).join('');
}
function sleep(ms){ return new Promise(r=>setTimeout(r,ms)); }
async function typewriterReveal(el, text, speedMs){
  el.textContent = '';
  for(let i=0;i<text.length;i++){
    el.textContent += text[i];
    if(i % 2 === 0) await sleep(speedMs || 12);
  }
}

function renderStageRail(){
  const rail = document.getElementById('stageRail');
  rail.innerHTML = STAGE_NAMES.map((name,i)=>{
    let cls = 'stage-dot';
    if(i < currentStage) cls += ' done';
    else if(i === currentStage) cls += ' active';
    const mark = i < currentStage ? '✓' : (i+1);
    return '<div class="'+cls+'"><span class="num">'+mark+'</span>'+name+'</div>';
  }).join('');
}

function goToStage(n){
  currentStage = n;
  document.querySelectorAll('.stage').forEach(function(s){
    s.classList.toggle('visible', Number(s.dataset.stage) === n);
  });
  renderStageRail();
  window.scrollTo({top:0, behavior:'smooth'});
}

// DOMAINS templated content removed — Understanding, Recommendation, Consequence,
// Execution, Outcome, and Learning are now all live calls to /netlify/functions/*.
const CAPABILITY_META = {
  reasoning:{label:'Reasoning', log:'Reasoning through the intention'},
  research:{label:'Research', log:'Researching relevant context'},
  webIntelligence:{label:'Web intelligence', log:'Gathering public signal'},
  analysis:{label:'Analysis', log:'Analyzing the available information'},
  creation:{label:'Creation', log:'Drafting the concrete plan'},
  automation:{label:'Automation', log:'Preparing next steps for execution'},
  planning:{label:'Planning', log:'Structuring the plan'},
  verification:{label:'Verification', log:'Verifying the recommendation holds together'},
};



const intentionInput = document.getElementById('intentionInput');
const beginBtn = document.getElementById('beginBtn');
const charHint = document.getElementById('charHint');

intentionInput.addEventListener('input', function(){
  const len = intentionInput.value.length;
  charHint.textContent = len + ' / 220';
  beginBtn.disabled = intentionInput.value.trim().length < 8;
});
document.querySelectorAll('.example-chip').forEach(function(chip){
  chip.addEventListener('click', function(){
    intentionInput.value = chip.dataset.ex;
    intentionInput.dispatchEvent(new Event('input'));
    intentionInput.focus();
  });
});

beginBtn.addEventListener('click', function(){
  session = { intention: intentionInput.value.trim(), intentionRowId:null, understanding:null, domain:null, capabilities:[], recommendation:null, consequence:null, execSteps:[], execLog:[], outcome:null, learning:null };
  goToStage(1);
  runUnderstanding();
});
document.getElementById('retryUnderstandingBtn').addEventListener('click', runUnderstanding);

async function runUnderstanding(){
  renderUnderstandingLoading();
  document.getElementById('confirmUnderstandingBtn').style.display = 'none';
  document.getElementById('retryUnderstandingBtn').style.display = 'none';
  document.getElementById('liveBadge').textContent = 'live reasoning call — reasoning now…';
  document.getElementById('liveBadge').style.color = 'var(--ink-dim)';

  try{
    const parsed = await callFn('understand', { intention: session.intention, language: selectedLanguage });
    session.understanding = parsed;
    session.domain = parsed.domain;
    document.getElementById('liveBadge').textContent = 'live reasoning call — reasoned live';
    document.getElementById('liveBadge').style.color = 'var(--signal)';
    document.getElementById('confirmUnderstandingBtn').style.display = '';
    renderUnderstanding();

    if(supa && currentUser){
      try{
        if(session.intentionRowId){
          await supa.from('intentions').update({ understanding: parsed, domain: session.domain, updated_at: new Date().toISOString() }).eq('id', session.intentionRowId);
        } else {
          const { data } = await supa.from('intentions').insert({
            user_id: currentUser.id, intention: session.intention, domain: session.domain,
            understanding: parsed, status: 'in_progress', team_id: activeTeamId || null,
          }).select('id').single();
          if(data) session.intentionRowId = data.id;
        }
        loadUserData();
      } catch(err){ console.error('failed to save intention row', err); }
    }
  } catch(err){
    document.getElementById('liveBadge').textContent = 'live call failed: ' + (err && err.message ? err.message : 'unknown error');
    document.getElementById('liveBadge').style.color = 'var(--risk)';
    ['f-objective','f-context','f-outcome','f-timeline','f-resources'].forEach(function(id){
      document.getElementById(id).value = 'Nothing to show — the live call failed, nothing here is templated as a fallback.';
    });
    document.getElementById('f-constraints').innerHTML = '';
    document.getElementById('f-risks').innerHTML = '';
    document.getElementById('f-missing').textContent = 'Press Retry. If it keeps failing, sign out and back in, or try again in a minute.';
    document.getElementById('f-capabilities').innerHTML = '';
    document.getElementById('retryUnderstandingBtn').style.display = '';
  }
}

function renderUnderstandingLoading(){
  ['f-objective','f-context','f-outcome','f-timeline','f-resources'].forEach(function(id){
    document.getElementById(id).value = 'Reasoning live about your intention…';
  });
  document.getElementById('f-constraints').innerHTML = '<li>Waiting on the model…</li>';
  document.getElementById('f-risks').innerHTML = '<li>Waiting on the model…</li>';
  document.getElementById('f-missing').textContent = '…';
  document.getElementById('f-capabilities').innerHTML = '';
}

function renderUnderstanding(){
  const u = session.understanding;
  document.getElementById('f-objective').value = u.objective;
  document.getElementById('f-context').value = u.context;
  document.getElementById('f-outcome').value = u.outcome;
  document.getElementById('f-timeline').value = u.timeline;
  document.getElementById('f-resources').value = u.resources;
  document.getElementById('f-constraints').innerHTML = u.constraints.map(function(c){return '<li>'+escapeHtml(c)+'</li>';}).join('');
  document.getElementById('f-risks').innerHTML = u.risks.map(function(r){return '<li>'+escapeHtml(r)+'</li>';}).join('');
  document.getElementById('f-missing').textContent = u.missing;
  document.getElementById('f-capabilities').innerHTML = u.capabilities.map(function(c){return '<span class="cap-tag">'+CAPABILITY_META[c].label+'</span>';}).join('');
}

document.getElementById('backToIntentionBtn').addEventListener('click', function(){ goToStage(0); });
document.getElementById('confirmUnderstandingBtn').addEventListener('click', function(){
  session.understanding.objective = document.getElementById('f-objective').value;
  session.understanding.context = document.getElementById('f-context').value;
  session.understanding.outcome = document.getElementById('f-outcome').value;
  session.understanding.timeline = document.getElementById('f-timeline').value;
  session.understanding.resources = document.getElementById('f-resources').value;
  session.capabilities = session.understanding.capabilities.slice();
  runOrchestration();
  goToStage(2);
});

function layoutConstellation(){
  const wrap = document.getElementById('constellation');
  wrap.querySelectorAll('.const-node, .const-line').forEach(function(n){ n.remove(); });
  const caps = session.capabilities;
  const n = caps.length;
  const R = 168;
  const centerX = wrap.clientWidth/2 || 260, centerY = 210;
  caps.forEach(function(cap,i){
    const angle = (Math.PI*2 * i / n) - Math.PI/2;
    const x = centerX + R*Math.cos(angle);
    const y = centerY + R*Math.sin(angle);
    const line = document.createElement('div');
    line.className = 'const-line';
    line.id = 'line-'+cap;
    const dx = x-centerX, dy = y-centerY;
    const len = Math.sqrt(dx*dx+dy*dy);
    const ang = Math.atan2(dy,dx)*180/Math.PI;
    line.style.width = len+'px';
    line.style.transform = 'rotate('+ang+'deg)';
    wrap.appendChild(line);

    const node = document.createElement('div');
    node.className = 'const-node';
    node.id = 'node-'+cap;
    node.style.left = (x-48)+'px';
    node.style.top = (y-22)+'px';
    node.innerHTML = '<div class="node-dot">'+CAPABILITY_META[cap].label.slice(0,2).toUpperCase()+'</div><div class="node-label">'+CAPABILITY_META[cap].label+'</div>';
    wrap.appendChild(node);
  });
  document.getElementById('constIntentionLabel').textContent = session.intention.length > 40 ? session.intention.slice(0,40)+'…' : session.intention;
}

async function runOrchestration(){
  layoutConstellation();
  const log = document.getElementById('orchLog');
  log.innerHTML = '';
  document.getElementById('orchContinueRow').style.display = 'none';
  await sleep(300);
  // These nodes visualize the capabilities Understanding genuinely selected
  // live — nothing here is a fixed per-domain list anymore.
  for(let i=0;i<session.capabilities.length;i++){
    const cap = session.capabilities[i];
    const node = document.getElementById('node-'+cap);
    const line = document.getElementById('line-'+cap);
    node.classList.add('active'); line.classList.add('active');
    const row = document.createElement('div');
    row.className = 'line';
    row.innerHTML = '<span class="chk">▸</span>'+CAPABILITY_META[cap].log+'…';
    log.appendChild(row);
    await sleep(500);
    node.classList.remove('active'); node.classList.add('done');
    row.classList.add('done');
    row.innerHTML = '<span class="chk">✓</span>'+CAPABILITY_META[cap].log+', done.';
  }
  const statusRow = document.createElement('div');
  statusRow.className = 'line';
  statusRow.id = 'orchReasoningRow';
  log.appendChild(statusRow);

  const thinkingPhases = [
    'Weighing what you actually asked for…',
    'Checking what has worked for you before…',
    'Drafting the strongest single recommendation…',
    'Stress-testing it for what could go wrong…',
  ];
  let phaseIdx = 0;
  statusRow.innerHTML = '<span class="chk">▸</span>' + thinkingPhases[0];
  const phaseTimer = setInterval(function(){
    phaseIdx = (phaseIdx + 1) % thinkingPhases.length;
    statusRow.innerHTML = '<span class="chk">▸</span>' + thinkingPhases[phaseIdx];
  }, 1100);

  try{
    session.recommendation = await callFn('recommend', { intention: session.intention, understanding: session.understanding, language: selectedLanguage });
    session.consequence = await callFn('consequence', { intention: session.intention, recommendation: session.recommendation, language: selectedLanguage });
    clearInterval(phaseTimer);
    statusRow.innerHTML = '<span class="chk">✓</span>Live recommendation ready.';
    document.getElementById('orchContinueRow').style.display = 'flex';
  } catch(err){
    clearInterval(phaseTimer);
    statusRow.innerHTML = '<span class="chk">✕</span>Live call failed: '+escapeHtml(err && err.message ? err.message : 'unknown error');
    const retryRow = document.createElement('div');
    retryRow.className = 'btn-row';
    retryRow.style.marginTop = '14px';
    const retryBtn = document.createElement('button');
    retryBtn.className = 'btn ghost';
    retryBtn.textContent = '↻ Retry';
    retryBtn.addEventListener('click', function(){ retryRow.remove(); statusRow.remove(); runOrchestration(); });
    retryRow.appendChild(retryBtn);
    log.appendChild(retryRow);
  }
}
document.getElementById('toRecommendationBtn').addEventListener('click', function(){ renderRecommendation(); goToStage(3); });
window.addEventListener('resize', function(){ if(currentStage===2) layoutConstellation(); });

function renderRecommendation(){
  const r = session.recommendation;
  typewriterReveal(document.getElementById('recoHeadline'), '"' + r.headline + '"', 10);
  document.getElementById('confidenceFill').style.width = r.confidence + '%';
  document.getElementById('confidenceValue').textContent = r.confidence + '%, not certainty';
  document.getElementById('recoReasoning').innerHTML = r.reasoning.map(function(x){return '<li>'+escapeHtml(x)+'</li>';}).join('');
  document.getElementById('recoEvidence').innerHTML = r.evidence.map(function(x){return '<li>'+escapeHtml(x)+'</li>';}).join('');
  document.getElementById('recoRisks').innerHTML = r.risks.map(function(x){return '<li>'+escapeHtml(x)+'</li>';}).join('');
  document.getElementById('recoAlternatives').innerHTML = r.alternatives.map(function(x){return '<li>'+escapeHtml(x)+'</li>';}).join('');
  const memNote = document.getElementById('recoMemoryNote');
  if(r.memoryApplied && r.memoryApplied.length){
    memNote.innerHTML = '◈ Informed by something learned from you before: ' + r.memoryApplied.map(escapeHtml).join('; ');
  } else if(r.memoryConsidered){
    memNote.textContent = '◈ Checked ' + r.memoryConsidered + ' past lesson' + (r.memoryConsidered===1?'':'s') + ', none applied directly here.';
  } else {
    memNote.textContent = '';
  }
}
document.getElementById('toConsequenceBtn').addEventListener('click', function(){ renderConsequence(); goToStage(4); });

function renderConsequence(){
  const c = session.consequence;
  document.getElementById('cp-expected').textContent = c.expected;
  document.getElementById('cp-risks').textContent = c.risks;
  document.getElementById('cp-alternatives').textContent = c.alternatives;
  document.getElementById('cp-unknowns').textContent = c.unknowns;
  document.getElementById('cp-permission').textContent = c.permission;
  const badge = document.getElementById('cp-risk-badge');
  const riskStyle = {
    low: 'color:var(--ink-faint);font-weight:400;',
    medium: 'color:var(--ink-dim);font-weight:600;',
    high: 'color:var(--risk);font-weight:700;',
  };
  const level = c.riskLevel || 'medium';
  badge.innerHTML = '<span style="'+(riskStyle[level]||riskStyle.medium)+'">● Risk level: '+escapeHtml(level)+'</span>' +
    (c.requiresExtraConfirm ? ' <span style="color:var(--ink-faint);font-weight:400;">— extra confirmation required before approval</span>' : '');
}
document.getElementById('toApprovalBtn').addEventListener('click', function(){
  document.getElementById('authorizeLine').textContent = '"I am authorizing Octopus to proceed: ' + session.recommendation.headline + '"';
  document.getElementById('whyDetail').classList.remove('open');
  document.getElementById('evidenceDetail').classList.remove('open');
  document.getElementById('altDetail').classList.remove('open');
  const needsExtra = !!(session.consequence && session.consequence.requiresExtraConfirm);
  const row = document.getElementById('extraConfirmRow');
  const check = document.getElementById('extraConfirmCheck');
  const approveBtn = document.getElementById('approveBtn');
  row.style.display = needsExtra ? 'block' : 'none';
  check.checked = false;
  approveBtn.disabled = needsExtra;
  approveBtn.style.opacity = needsExtra ? '0.5' : '1';
  goToStage(5);
});
document.getElementById('extraConfirmCheck').addEventListener('change', function(e){
  document.getElementById('approveBtn').disabled = !e.target.checked;
  document.getElementById('approveBtn').style.opacity = e.target.checked ? '1' : '0.5';
});

document.getElementById('askWhyBtn').addEventListener('click', function(){
  const el = document.getElementById('whyDetail');
  el.innerHTML = '<b>Why this recommendation:</b><br>' + session.recommendation.reasoning.map(escapeHtml).join('<br>');
  el.classList.toggle('open');
});
document.getElementById('viewEvidenceBtn').addEventListener('click', function(){
  const el = document.getElementById('evidenceDetail');
  el.innerHTML = '<b>Evidence:</b><br>' + session.recommendation.evidence.map(escapeHtml).join('<br>');
  el.classList.toggle('open');
});
document.getElementById('viewAltBtn').addEventListener('click', function(){
  const el = document.getElementById('altDetail');
  el.innerHTML = '<b>Alternatives considered:</b><br>' + session.recommendation.alternatives.map(escapeHtml).join('<br>');
  el.classList.toggle('open');
});
document.getElementById('modifyBtn').addEventListener('click', function(){
  goToStage(1);
});
document.getElementById('rejectBtn').addEventListener('click', async function(){
  tkLogPermission('denied', session.consequence ? session.consequence.permission : '');
  addContinuityEntry('rejected');
  await runOutcomeAndLearning({ rejected: true });
  goToStage(8);
});
document.getElementById('approveBtn').addEventListener('click', async function(){
  const btn = document.getElementById('approveBtn');
  if(btn.disabled) return;
  const needsExtra = !!(session.consequence && session.consequence.requiresExtraConfirm);
  if(needsExtra && !document.getElementById('extraConfirmCheck').checked) return;
  btn.disabled = true; // stops double-click from approving twice
  try{
    // Wait for the server to record the approval: its ledger id is what
    // unlocks the one real action (sending an email) on the server side.
    const entry = await tkLogPermission('granted', session.consequence ? session.consequence.permission : '');
    session.approvalLedgerId = entry && entry.ledgerId ? entry.ledgerId : null;
    goToStage(6);
    runExecution();
  } finally { btn.disabled = false; }
});

let execPaused = false, execStopped = false;
async function runExecution(){
  execPaused = false; execStopped = false;
  const stepsEl = document.getElementById('execSteps');
  stepsEl.innerHTML = '<div class="drawer-empty">Generating a live, specific action plan…</div>';
  document.getElementById('execProgressFill').style.width = '0%';
  document.getElementById('pauseExecBtn').textContent = 'Pause';
  session.execLog = [];

  const emailPanel = document.getElementById('realEmailPanel');
  const isEmailAction = !!(session.understanding && session.understanding.actionType === 'email');
  emailPanel.style.display = isEmailAction ? 'block' : 'none';
  document.getElementById('realEmailStatus').textContent = '';
  if (isEmailAction) {
    document.getElementById('realEmailSubject').value = session.recommendation ? session.recommendation.headline : '';
    document.getElementById('realEmailBody').value = 'Regarding: ' + session.intention + '\n\n' + (session.recommendation ? session.recommendation.headline : '');
  }

  let steps;
  try{
    const res = await callFn('execute', { intention: session.intention, recommendation: session.recommendation, language: selectedLanguage });
    steps = res.steps;
  } catch(err){
    stepsEl.innerHTML = '<div class="drawer-empty">Live plan generation failed: '+escapeHtml(err && err.message ? err.message : 'unknown error')+'. <button class="btn ghost" id="retryExecBtn" style="margin-left:8px;">↻ Retry</button></div>';
    document.getElementById('retryExecBtn').addEventListener('click', runExecution);
    return;
  }
  session.execSteps = steps;
  stepsEl.innerHTML = steps.map(function(s,i){ return '<div class="exec-step" id="exec-'+i+'"><span class="es-mark"></span>'+escapeHtml(s)+'</div>'; }).join('');

  for(let i=0;i<steps.length;i++){
    if(execStopped) return;
    while(execPaused){ await sleep(200); if(execStopped) return; }
    const row = document.getElementById('exec-'+i);
    row.classList.add('active');
    await sleep(750);
    if(execStopped) return;
    row.classList.remove('active'); row.classList.add('done');
    row.querySelector('.es-mark').textContent = '✓';
    session.execLog.push('Walked through (planned step, no outside system touched): ' + steps[i]);
    document.getElementById('execProgressFill').style.width = (((i+1)/steps.length)*100)+'%';
  }
  await runOutcomeAndLearning({});
  goToStage(7);
}
document.getElementById('pauseExecBtn').addEventListener('click', function(){
  execPaused = !execPaused;
  document.getElementById('pauseExecBtn').textContent = execPaused ? 'Resume' : 'Pause';
});
document.getElementById('sendRealEmailBtn').addEventListener('click', async function(){
  const statusEl = document.getElementById('realEmailStatus');
  const to = document.getElementById('realEmailTo').value.trim();
  const subject = document.getElementById('realEmailSubject').value.trim();
  const text = document.getElementById('realEmailBody').value.trim();
  if(!to || !subject || !text){ statusEl.textContent = 'Fill in recipient, subject, and body first.'; return; }
  if(!hasVerifiedEmail()){
    statusEl.textContent = 'Sending a real email needs a confirmed email on your workspace, so the recipient knows who it is from. Open "My data", add your email, confirm it, then try again.';
    return;
  }
  if(!session.approvalLedgerId || !session.intentionRowId){
    statusEl.textContent = 'No recorded approval found for this action, so nothing can be sent. Go back and approve it again (and make sure the page has finished loading).';
    return;
  }
  const sendBtn = document.getElementById('sendRealEmailBtn');
  sendBtn.disabled = true;
  statusEl.textContent = 'Sending…';
  try{
    const res = await callFn('send-email', { to: to, subject: subject, text: text, approvalId: session.approvalLedgerId, intentionId: session.intentionRowId });
    statusEl.textContent = 'Sent. Recorded in your ledger. Message id: ' + (res.id || 'unknown');
    session.approvalLedgerId = null; // one approval, one send
    loadUserData();
    session.execLog.push('Real email sent to ' + to + ' (id: ' + (res.id || 'unknown') + ').');
  } catch(err){
    statusEl.textContent = 'Failed: ' + (err && err.message ? err.message : 'unknown error');
    session.execLog.push('Real email send failed: ' + (err && err.message ? err.message : 'unknown error'));
  } finally { document.getElementById('sendRealEmailBtn').disabled = false; }
});
document.getElementById('stopExecBtn').addEventListener('click', async function(){
  execStopped = true;
  tkLogPermission('revoked', 'stopped an in-progress execution before it finished');
  addContinuityEntry('stopped mid-execution');
  await runOutcomeAndLearning({ stoppedEarly: true });
  goToStage(8);
});

// Calls the real outcome and learning functions back-to-back, grounded only
// in the actual execLog for this run (or its absence, if rejected/stopped).
async function runOutcomeAndLearning(flags){
  try{
    session.outcome = await callFn('outcome', {
      intention: session.intention,
      recommendation: session.recommendation,
      execLog: session.execLog,
      userNote: session.outcome ? session.outcome.userNote : null,
      stoppedEarly: !!flags.stoppedEarly,
      rejected: !!flags.rejected,
      language: selectedLanguage,
    });
  } catch(err){
    session.outcome = { expected: session.consequence ? session.consequence.expected : '', actual: 'Live outcome call failed: ' + (err && err.message ? err.message : 'unknown error'), succeeded: '', failed: '' };
  }
  renderOutcome();
  try{
    session.learning = await callFn('learn', { intention: session.intention, outcome: session.outcome, language: selectedLanguage });
  } catch(err){
    session.learning = { pattern: 'Live learning call failed: ' + (err && err.message ? err.message : 'unknown error'), proposal: 'Nothing to propose — retry from the Trust Kernel button once the connection is fixed.' };
  }
  session.learning.domain = session.domain;
  renderLearning();
  if(session.intentionRowId && supa){
    supa.from('intentions').update({ exec_steps: session.execSteps, exec_log: session.execLog, outcome: session.outcome, updated_at: new Date().toISOString() }).eq('id', session.intentionRowId).then(function(){}, function(){});
  }
}

function renderOutcome(){
  const o = session.outcome;
  document.getElementById('oc-expected').textContent = o.expected;
  document.getElementById('oc-actual').textContent = o.actual;
  document.getElementById('oc-succeeded').textContent = o.succeeded;
  document.getElementById('oc-failed').textContent = o.failed;
  document.getElementById('outcomeUserNote').value = '';
}
document.getElementById('toLearningBtn').addEventListener('click', function(){
  const note = document.getElementById('outcomeUserNote').value.trim();
  if(note) session.outcome.userNote = note;
  addContinuityEntry('completed');
  goToStage(8);
});

function renderLearning(){
  const l = session.learning;
  const chain = document.getElementById('learnChain');
  chain.innerHTML =
    '<div class="learn-step"><span class="ls-num">01</span><div class="ls-body"><h4>Outcome captured</h4><p>'+escapeHtml(session.outcome.actual)+'</p></div></div>' +
    '<div class="learn-step"><span class="ls-num">02</span><div class="ls-body"><h4>Pattern identified</h4><p>'+escapeHtml(l.pattern)+'</p></div></div>' +
    '<div class="learn-step"><span class="ls-num">03</span><div class="ls-body"><h4>Learning proposed</h4><p>'+escapeHtml(l.proposal)+'</p></div></div>' +
    '<div class="learn-step"><span class="ls-num">04</span><div class="ls-body"><h4>Your approval</h4><p>Nothing is remembered from this until you approve it below.</p></div></div>';
  document.getElementById('learnApprovalText').innerHTML = 'Required permission: <b>remember this pattern and use it to shape future recommendations for similar intentions.</b>';
  document.getElementById('newIntentionRow').style.display = 'none';
  document.getElementById('approveLearningBtn').style.display = '';
  document.getElementById('skipLearningBtn').style.display = '';
}
document.getElementById('approveLearningBtn').addEventListener('click', async function(){
  if(memoryEnabled){
    const item = {
      text: session.learning.proposal,
      why: 'From an intention in ' + session.learning.domain + ', approved ' + new Date().toLocaleDateString(),
    };
    memoryItems.unshift(item);
    renderMemoryList();
    if(storageAvailable && supa && currentUser){
      try{
        await supa.from('memory_items').insert({ user_id: currentUser.id, text: item.text, why: item.why, domain: session.learning.domain });
      } catch(err){ console.error('memory write failed', err); }
    }
  }
  tkLogPermission('granted', 'remember this pattern and use it to shape future recommendations for similar intentions');
  if(session.intentionRowId && supa) supa.from('intentions').update({ status:'completed', learning: session.learning, updated_at: new Date().toISOString() }).eq('id', session.intentionRowId).then(function(){}, function(){});
  finishLearning('Learning approved and remembered.');
});
document.getElementById('skipLearningBtn').addEventListener('click', function(){
  tkLogPermission('denied', 'remember this pattern and use it to shape future recommendations for similar intentions');
  if(session.intentionRowId && supa) supa.from('intentions').update({ status:'completed', learning: session.learning, updated_at: new Date().toISOString() }).eq('id', session.intentionRowId).then(function(){}, function(){});
  finishLearning('Nothing remembered from this run, by your choice.');
});
function finishLearning(msg){
  document.getElementById('learnApprovalText').innerHTML = msg;
  document.getElementById('approveLearningBtn').style.display = 'none';
  document.getElementById('skipLearningBtn').style.display = 'none';
  document.getElementById('newIntentionRow').style.display = 'flex';
}
document.getElementById('newIntentionBtn').addEventListener('click', function(){
  intentionInput.value = '';
  charHint.textContent = '0 / 220';
  beginBtn.disabled = true;
  goToStage(0);
});

function addContinuityEntry(status){
  continuityLog.unshift({
    goal: session.intention,
    domain: session.domain,
    status: status,
    time: new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}),
  });
  renderContinuity();
  if(session.intentionRowId && supa){
    supa.from('intentions').update({ status: status, updated_at: new Date().toISOString() }).eq('id', session.intentionRowId).then(function(){}, function(){});
  }
}
function renderContinuity(){
  const body = document.getElementById('drawerBody');
  if(!continuityLog.length){ body.innerHTML = '<div class="drawer-empty">{no intentions run yet this session}</div>'; return; }
  body.innerHTML = continuityLog.map(function(entry){
    const chain = ['Goal','Project','Decision','Action','Outcome','Learning'];
    return '<div class="timeline-entry">' +
      '<div class="te-goal">"'+escapeHtml(entry.goal)+'"</div>' +
      '<div class="timeline-chain">'+chain.map(function(c){return '<span>'+c+'</span>';}).join('')+'</div>' +
      '<div class="te-meta">'+escapeHtml(entry.status)+' · '+entry.time+'</div>' +
    '</div>';
  }).join('');
}
document.getElementById('continuityTab').addEventListener('click', function(){ document.getElementById('drawer').classList.add('open'); });
document.getElementById('drawerClose').addEventListener('click', function(){ document.getElementById('drawer').classList.remove('open'); });

document.getElementById('memoryBtn').addEventListener('click', function(){ document.getElementById('memoryModal').classList.add('open'); });
document.getElementById('closeMemoryBtn').addEventListener('click', function(){ document.getElementById('memoryModal').classList.remove('open'); });
document.getElementById('memoryModal').addEventListener('click', function(e){ if(e.target.id==='memoryModal') e.currentTarget.classList.remove('open'); });
document.getElementById('memoryEnabledToggle').addEventListener('change', function(e){ memoryEnabled = e.target.checked; });

document.getElementById('trustBtn').addEventListener('click', function(){ document.getElementById('trustModal').classList.add('open'); });
document.getElementById('teamBtn').addEventListener('click', function(){ document.getElementById('teamModal').classList.add('open'); loadTeamData(); });
document.getElementById('closeTeamBtn').addEventListener('click', function(){ document.getElementById('teamModal').classList.remove('open'); });
document.getElementById('teamModal').addEventListener('click', function(e){ if(e.target.id==='teamModal') e.currentTarget.classList.remove('open'); });
document.getElementById('createTeamBtn').addEventListener('click', async function(){
  const name = document.getElementById('newTeamName').value.trim();
  if(!name || !supa || !hasVerifiedEmail()) return;
  try{
    const { data: team, error } = await supa.from('teams').insert({ name: name, owner_id: currentUser.id }).select('id').single();
    if(error) throw error;
    await supa.from('team_members').insert({ team_id: team.id, user_id: currentUser.id, email: currentUser.email, role: 'owner' });
    await loadTeamData();
  } catch(err){ alert('Could not create team: ' + (err && err.message ? err.message : 'unknown error')); }
});
document.getElementById('inviteMemberBtn').addEventListener('click', async function(){
  const email = document.getElementById('inviteEmail').value.trim();
  const role = document.getElementById('inviteRole').value;
  if(!email || !myTeam) return;
  try{
    const { error } = await supa.from('team_members').insert({ team_id: myTeam.id, email: email, role: role });
    if(error) throw error;
    document.getElementById('inviteEmail').value = '';
    await loadTeamData();
  } catch(err){ alert('Could not invite: ' + (err && err.message ? err.message : 'unknown error')); }
});
document.getElementById('runAsTeamToggle').addEventListener('change', function(e){
  activeTeamId = (e.target.checked && myTeam) ? myTeam.id : null;
});
document.getElementById('languageSelect').value = selectedLanguage;
document.getElementById('languageSelect').addEventListener('change', async function(e){
  selectedLanguage = e.target.value;
  try { window.localStorage.setItem('hos_language', selectedLanguage); } catch (err) {}
  await regenerateCurrentStageLanguage();
});

// Changing language mid flow re-runs the live call for whatever is on
// screen right now, so it does not take a fresh intention to see it work.
// Past Approval (stage 5), the recommendation is locked deliberately: this
// app's whole point is that nothing you are about to approve changes
// silently once you are looking at it, so language changes apply from your
// next intention onward instead of rewriting what is already on screen.
async function regenerateCurrentStageLanguage(){
  const sel = document.getElementById('languageSelect');
  if(!session.intention || currentStage < 1 || currentStage > 4){
    if(session.intention && currentStage >= 5){
      sel.title = 'This step is locked in its original language to protect what you are approving. Your next intention will use the new language.';
      sel.style.outline = '2px solid var(--risk)';
      setTimeout(function(){ sel.style.outline = ''; }, 1800);
    }
    return;
  }
  sel.disabled = true;
  try{
    if(currentStage === 1){
      await runUnderstanding();
    } else {
      await runOrchestration();
      if(currentStage === 3) renderRecommendation();
      if(currentStage === 4) renderConsequence();
    }
  } finally {
    sel.disabled = false;
  }
}
document.getElementById('closeTrustBtn').addEventListener('click', function(){ document.getElementById('trustModal').classList.remove('open'); });
document.getElementById('trustModal').addEventListener('click', function(e){ if(e.target.id==='trustModal') e.currentTarget.classList.remove('open'); });
document.getElementById('clearLedgerBtn').addEventListener('click', async function(){
  if(!window.confirm('Erase your entire permission ledger? This removes the audit trail and cannot be undone. Download the CSV or PDF first if you need a copy.')) return;
  permissionLedger = [];
  renderTrustLedger();
  document.getElementById('tkVerifyResult').textContent = '';
  if(storageAvailable && supa && currentUser){
    try{ await supa.from('permission_ledger').delete().eq('user_id', currentUser.id); }
    catch(err){ console.error('ledger clear failed', err); }
  }
});

// A spreadsheet treats a cell starting with = + - @ (or tab/CR) as a formula,
// which lets AI or user text run code when opened in Excel. Neutralise it.
function csvCell(v){
  let t = String(v == null ? '' : v);
  if(/^[=+\-@\t\r]/.test(t)) t = "'" + t;
  return '"' + t.replace(/"/g,'""') + '"';
}
// jsPDF's built in fonts cannot draw non-Latin scripts (for example Hindi);
// they would print as garbage. Replace those characters and say so in the report.
function pdfSafe(v){
  return String(v == null ? '' : v).replace(/[^\u0020-\u007E\u00A0-\u017F\u2013\u2014\u2018\u2019\u201C\u201D\u2026]/g, '?');
}
async function sha256Hex(str){
  const enc = new TextEncoder().encode(str);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf)).map(function(b){ return b.toString(16).padStart(2,'0'); }).join('');
}

document.getElementById('verifyLedgerBtn').addEventListener('click', async function(){
  const out = document.getElementById('tkVerifyResult');
  if(!supa || !currentUser){ out.textContent = 'Your workspace is still loading. Try again in a moment.'; return; }
  out.textContent = 'Recomputing every hash from scratch…';
  try{
    const { data, error } = await supa.from('permission_ledger').select('*').eq('user_id', currentUser.id).order('created_at', { ascending: true });
    if(error) throw error;
    if(!data.length){ out.textContent = 'Nothing to verify yet.'; return; }
    let prevHash = 'genesis';
    let legacy = 0;
    for(const row of data){
      if(!row.hash){ legacy++; continue; } // written before hash chaining existed
      const payload = JSON.stringify({ user_id: row.user_id, intention_id: row.intention_id, action: row.action, stage: row.stage, permission: row.permission, created_at: new Date(row.created_at).toISOString(), prev_hash: row.prev_hash });
      const computed = await sha256Hex(payload);
      if(row.prev_hash !== prevHash){ out.innerHTML = '<span style="color:var(--risk);">Chain broken before the entry at '+new Date(row.created_at).toLocaleString()+'. This record does not match what should have come before it.</span>'; return; }
      if(computed !== row.hash){ out.innerHTML = '<span style="color:var(--risk);">Entry at '+new Date(row.created_at).toLocaleString()+' does not match its stored hash. It was changed after being written.</span>'; return; }
      prevHash = row.hash;
    }
    out.innerHTML = '<span style="color:var(--signal);">Verified: all '+(data.length-legacy)+' chained entries form an unbroken chain, nothing has been altered.'+(legacy?(' ('+legacy+' older entries predate chaining and cannot be checked.)'):'')+'</span>';
  } catch(err){ out.textContent = 'Could not verify: ' + (err && err.message ? err.message : 'unknown error'); }
});

async function fetchFullLedger(){
  const { data, error } = await supa.from('permission_ledger').select('*').eq('user_id', currentUser.id).order('created_at', { ascending: true });
  if(error) throw error;
  return data || [];
}

document.getElementById('exportCsvBtn').addEventListener('click', async function(){
  if(!supa || !currentUser) return;
  try{
    const rows = await fetchFullLedger();
    const header = ['time','stage','action','permission','intention_id','hash','prev_hash'];
    const csvLines = [header.join(',')];
    rows.forEach(function(r){
      const line = [r.created_at, r.stage, r.action, r.permission, r.intention_id||'', r.hash||'', r.prev_hash||'']
        .map(csvCell).join(',');
      csvLines.push(line);
    });
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'hybrid-octopus-permission-ledger.csv';
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  } catch(err){ alert('Export failed: ' + (err && err.message ? err.message : 'unknown error')); }
});

let jsPdfLoadPromise = null;
function ensureJsPdfLoaded(){
  if(window.jspdf) return Promise.resolve();
  if(jsPdfLoadPromise) return jsPdfLoadPromise;
  jsPdfLoadPromise = new Promise(function(resolve, reject){
    const s = document.createElement('script');
    s.src = 'vendor/jspdf.umd.min.js';
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
  return jsPdfLoadPromise;
}

document.getElementById('exportPdfBtn').addEventListener('click', async function(){
  if(!supa || !currentUser) return;
  try{
    await ensureJsPdfLoaded();
    const rows = await fetchFullLedger();
    let prevHash = 'genesis', broken = null;
    for(const row of rows){
      if(!row.hash) continue;
      const payload = JSON.stringify({ user_id: row.user_id, intention_id: row.intention_id, action: row.action, stage: row.stage, permission: row.permission, created_at: new Date(row.created_at).toISOString(), prev_hash: row.prev_hash });
      const computed = await sha256Hex(payload);
      if(row.prev_hash !== prevHash || computed !== row.hash){ broken = row.created_at; break; }
      prevHash = row.hash;
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    doc.setFontSize(14); doc.text('Hybrid Octopus OS, Permission Audit Report', 14, 18);
    doc.setFontSize(9);
    doc.text('Workspace: ' + (currentUser.email||'private (no email)'), 14, 26);
    doc.text('Generated: ' + new Date().toLocaleString(), 14, 31);
    doc.text('Entries: ' + rows.length + '   (text in scripts the PDF font cannot draw is shown as ?; use the CSV for the full text)', 14, 36);
    doc.text('Integrity: ' + (broken ? ('BROKEN at ' + new Date(broken).toLocaleString()) : 'Verified, unbroken chain'), 14, 41);
    let y = 50;
    doc.setFontSize(8);
    rows.forEach(function(r, i){
      if(y > 280){ doc.addPage(); y = 20; }
      const line = pdfSafe((i+1) + '. ' + new Date(r.created_at).toLocaleString() + ' | ' + r.stage + ' | ' + r.action + ' | ' + (r.permission||'').slice(0,70) + ' | #' + (r.hash||'').slice(0,10));
      doc.text(line, 14, y);
      y += 6;
    });
    doc.save('hybrid-octopus-audit-report.pdf');
  } catch(err){ alert('Export failed: ' + (err && err.message ? err.message : 'unknown error')); }
});

function renderMemoryList(){
  const el = document.getElementById('memoryList');
  if(!memoryItems.length){ el.innerHTML = '<div class="drawer-empty" style="margin-top:20px;">{nothing remembered yet, approve a learning to see it here}</div>'; return; }
  el.innerHTML = memoryItems.map(function(m,i){
    return '<div class="mem-item"><div><div class="mi-text">'+escapeHtml(m.text)+'</div><div class="mi-why">'+escapeHtml(m.why)+'</div></div><div class="mi-actions"><button data-i="'+i+'" class="del-mem">Forget</button></div></div>';
  }).join('');
  el.querySelectorAll('.del-mem').forEach(function(b){
    b.addEventListener('click', async function(){
      const removed = memoryItems.splice(Number(b.dataset.i),1)[0];
      renderMemoryList();
      if(removed && removed.id && storageAvailable && supa){
        try{ await supa.from('memory_items').delete().eq('id', removed.id); }
        catch(err){ console.error('memory delete failed', err); }
      }
      if(removed) tkLogPermission('revoked', 'forgot a previously remembered pattern: ' + removed.text);
    });
  });
}

function refreshAccountBox(){
  var line = document.getElementById('accountEmailLine'), box = document.getElementById('keepBox');
  if(!line || !box) return;
  if(hasVerifiedEmail()){
    line.textContent = 'Workspace secured with ' + currentUser.email + '.';
    box.style.display = 'none';
  } else {
    var pending = currentUser && currentUser.new_email;
    line.textContent = pending
      ? 'Waiting for you to confirm ' + pending + '. Open the link we emailed.'
      : 'Private workspace, kept in this browser. No account needed.';
    box.style.display = 'block';
  }
  renderTeamModal();
}

// ---- Your data and account ----
(function(){
  const modal = document.getElementById('accountModal');
  const status = document.getElementById('accountStatus');
  const input = document.getElementById('deleteConfirmInput');
  const delBtn = document.getElementById('deleteAccountBtn');
  document.getElementById('accountBtn').addEventListener('click', function(){
    refreshAccountBox();
    status.textContent = ''; input.value = ''; delBtn.disabled = true;
    modal.classList.add('open');
  });
  document.getElementById('closeAccountBtn').addEventListener('click', function(){ modal.classList.remove('open'); });
  modal.addEventListener('click', function(e){ if(e.target.id === 'accountModal') modal.classList.remove('open'); });
  input.addEventListener('input', function(){ delBtn.disabled = input.value.trim() !== 'DELETE'; });
  document.getElementById('exportDataBtn').addEventListener('click', async function(){
    status.textContent = 'Preparing your data…';
    try{
      const data = await callFn('account', { action: 'export' });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'hybrid-octopus-my-data.json';
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      status.textContent = 'Downloaded.';
    } catch(err){ status.textContent = 'Could not export: ' + (err && err.message ? err.message : 'unknown error'); }
  });
  var keepBtn = document.getElementById('keepEmailBtn');
  keepBtn.addEventListener('click', async function(){
    var email = document.getElementById('keepEmail').value.trim();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)){ status.textContent = 'Enter a valid email address.'; return; }
    keepBtn.disabled = true; status.textContent = 'Sending…';
    try{
      var r = await supa.auth.updateUser({ email: email }, { emailRedirectTo: window.location.origin });
      if(r.error){
        status.textContent = /already|registered|exists/i.test(r.error.message)
          ? 'That email already has a workspace. Use a different one.'
          : 'Could not send the confirmation: ' + r.error.message;
      } else {
        status.textContent = 'Check your inbox and open the confirmation link once. Your workspace will then be secured to ' + email + '.';
        refreshAccountBox();
      }
    } catch(e){ status.textContent = 'Could not reach the service. Try again.'; }
    setTimeout(function(){ keepBtn.disabled = false; }, 30000);
  });
  delBtn.addEventListener('click', async function(){
    if(input.value.trim() !== 'DELETE') return;
    delBtn.disabled = true;
    status.textContent = 'Erasing everything…';
    try{
      await callFn('account', { action: 'delete', confirm: 'DELETE' });
      try{ await supa.auth.signOut(); } catch(e){}
      try{ window.localStorage.clear(); } catch(e){}
      status.textContent = 'Your workspace and data are erased. Starting a fresh one…';
      setTimeout(function(){ window.location.reload(); }, 1500);
    } catch(err){ status.textContent = 'Could not delete: ' + (err && err.message ? err.message : 'unknown error'); delBtn.disabled = false; }
  });
  document.addEventListener('keydown', function(e){
    if(e.key === 'Escape') document.querySelectorAll('.modal-overlay.open').forEach(function(m){ m.classList.remove('open'); });
  });
})();

renderStageRail();
initAuth();
