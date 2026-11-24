/* Investor demo: a business security event, end to end.
   Event: simulated. Everything else (AI reasoning, approval, ledger, execution record,
   server verification, audit) is real and comes from the server. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return escapeHtml(String(s == null ? '' : s)); };
  var S = null; // {event, intentionId, allowed, analysis, step}
  var STEPS = ['Event', 'AI understands', 'Recommendation', 'Approval', 'Execution', 'Verification', 'Audit record'];
  var scenarios = null;

  var CAPTIONS = [
    'A security alert arrives. It is simulated. Everything that happens next is real.',
    'The AI reads the alert, rates the risk, and says what it cannot know. You can correct it.',
    'The AI may only choose from a fixed list of safe actions. Code checks that its choice is on the list. Then an authorised person decides.',
    'Nothing happens until an authorised person approves. The approval is written to the tamper-evident ledger first.',
    'The server checks the approval is real, recent, yours and unused, then applies the action.',
    'Six server-side checks confirm the action really took effect.',
    'One record ties the alert, the AI reasoning, the approval and the result together, with a fingerprint so any change shows.'
  ];
  function caption(n) { var s = $('pbStep'), c = $('pbCap'); if (s && c) { s.textContent = 'Step ' + n + ' of ' + STEPS.length + ': ' + STEPS[n - 1]; c.textContent = CAPTIONS[n - 1] || ''; } }
  function present(on) {
    var m = $('secModal'); m.classList.toggle('presenting', !!on); $('presentBar').hidden = !on;
    document.body.classList.toggle('presenting-now', !!on);
    if (!on) { try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) { /* ignore */ } }
  }
  function stepper(n) { caption(n); return '<div class="sec-steps" aria-label="Progress">' + STEPS.map(function (t, i) { return '<span class="' + (i + 1 < n ? 'done' : i + 1 === n ? 'on' : '') + '">' + (i + 1) + ' ' + t + '</span>'; }).join('') + '</div>'; }
  function body(h) { $('secBody').innerHTML = h; $('secBody').scrollTop = 0; }
  function fail(e, step) { return '<div class="sec-box"><h4>That did not work</h4><p>' + esc(e && e.message ? e.message : 'Something went wrong.') + '</p><div class="sec-row"><button class="btn" id="secRetry">Try again</button></div></div>'; }
  function actById(id) { return (S.allowed || []).filter(function (a) { return a.id === id; })[0] || { label: id, effect: '' }; }

  async function open() {
    $('secModal').classList.add('open'); S = null; await start();
  }
  async function start() {
    body(stepper(1) + '<p class="act-p">A security alert has just come in. Pick one. They are simulated, using reserved demo domains and test IP ranges, so no real company is involved.</p><div id="secScn">Loading…</div>');
    try {
      if (!scenarios) scenarios = (await callFn('secops', { action: 'scenarios' })).scenarios;
      $('secScn').className = 'sec-scn';
      $('secScn').innerHTML = scenarios.map(function (s) { return '<button data-sc="' + esc(s.id) + '"><b>' + esc(s.title) + '</b><small>Initial severity: ' + esc(s.severityHint) + '</small></button>'; }).join('');
      $('secScn').querySelectorAll('button').forEach(function (b) { b.addEventListener('click', function () { raise(b.dataset.sc); }); });
    } catch (e) { $('secScn').innerHTML = fail(e); $('secRetry').addEventListener('click', start); }
  }
  async function raise(sc) {
    body(stepper(1) + '<p class="act-p">Raising the event…</p>');
    try {
      var r = await callFn('secops', { action: 'raise', scenario: sc });
      S = { event: r.event, intentionId: r.intentionId, allowed: r.allowed, analysis: null };
      analyse('');
    } catch (e) { body(stepper(1) + fail(e)); $('secRetry').addEventListener('click', start); }
  }
  function eventCard() {
    var d = S.event.details || {};
    return '<div class="sec-box"><h4><span class="chip warn">simulated</span>' + esc(S.event.title) + '</h4><ul>' + Object.keys(d).map(function (k) {
      var v = d[k]; if (Array.isArray(v)) v = v.map(function (x) { return typeof x === 'object' ? Object.keys(x).map(function (kk) { return kk + ': ' + x[kk]; }).join(', ') : x; }).join(' | ');
      return '<li><b>' + esc(k) + ':</b> ' + esc(v) + '</li>'; }).join('') + '</ul></div>';
  }
  async function analyse(correction) {
    body(stepper(2) + eventCard() + '<p class="act-p">The AI is reading the event and deciding what it means…</p>');
    try {
      var r = await callFn('secops', { action: 'analyze', eventId: S.event.id, correction: correction || undefined, language: typeof selectedLanguage !== 'undefined' ? selectedLanguage : 'en' });
      S.analysis = r.analysis; S.allowed = r.allowed; renderAnalysis();
    } catch (e) { body(stepper(2) + eventCard() + fail(e)); $('secRetry').addEventListener('click', function () { analyse(correction); }); }
  }
  function renderAnalysis() {
    var a = S.analysis, chipCls = a.riskLevel === 'critical' || a.riskLevel === 'high' ? 'bad' : a.riskLevel === 'medium' ? 'warn' : 'ok';
    var route = typeof routeLine === 'function' ? routeLine(a.route) : '';
    body(stepper(3) + eventCard() +
      '<div class="sec-box"><h4>What the AI understands' + (a.corrected ? ' <span class="chip ok">includes your correction</span>' : '') + '</h4><p>' + esc(a.understanding) + '</p>' +
      '<h4 style="margin-top:10px;">Risk <span class="chip ' + chipCls + '">' + esc(a.riskLevel) + '</span> <span class="chip">confidence ' + a.confidence + '%</span></h4><p>' + esc(a.riskExplanation) + '</p>' +
      '<p><b>Indicators in the event</b></p><ul>' + a.indicators.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
      (a.benign.length ? '<p><b>Innocent explanations it considered</b></p><ul>' + a.benign.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
      (a.unknowns.length ? '<p><b>What it cannot know from this data</b></p><ul>' + a.unknowns.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
      '<p class="act-p" style="margin-top:8px;">' + route + '</p></div>' +
      '<div class="sec-box"><h4>Correct the AI before going on</h4><p>If it has something wrong, tell it. For example: "The admin is travelling this week." It re-reads the event with your facts.</p>' +
      '<textarea id="secCorrection" rows="2" maxlength="500" placeholder="Your correction (optional)" aria-label="Correction"></textarea><div class="sec-row"><button class="btn ghost" id="secReanalyse">Re-analyse with my correction</button></div></div>' +
      '<div class="sec-box"><h4>Recommended action</h4><p>The AI may only choose from this fixed list for this kind of event. Code checks that its choice is on the list.' + (a.validationNote ? ' <b>' + esc(a.validationNote) + '</b>' : '') + '</p>' +
      S.allowed.map(function (o) {
        var rec = o.id === a.recommendedAction; var alt = a.alternatives.filter(function (x) { return x.action === o.id; })[0];
        return '<label class="sec-opt' + (rec ? ' rec' : '') + '"><input type="radio" name="secAct" value="' + esc(o.id) + '"' + (rec ? ' checked' : '') + '><b>' + esc(o.label) + '</b>' + (rec ? ' <span class="chip ok">recommended</span>' : '') + '<small>' + esc(o.effect) + (rec ? ' Why: ' + esc(a.why) : '') + (alt ? ' Trade-off: ' + esc(alt.tradeoff) : '') + '</small></label>';
      }).join('') +
      '<p class="act-p" style="margin-top:10px;">Step 4. You are the authorised person. Nothing happens until you approve, and the approval is written to the tamper-evident ledger first.</p>' +
      '<div class="sec-row"><button class="btn primary" id="secApprove">Approve and execute</button><button class="btn ghost" id="secDeny">Deny, take no action</button></div><p id="secMsg" class="act-status" role="status"></p></div>');
    $('secReanalyse').addEventListener('click', function () { analyse($('secCorrection').value.trim()); });
    $('secApprove').addEventListener('click', approveAndRun);
    $('secDeny').addEventListener('click', deny);
  }
  function chosen() { var r = document.querySelector('input[name="secAct"]:checked'); return r ? r.value : S.analysis.recommendedAction; }
  async function deny() {
    $('secApprove').disabled = true; $('secDeny').disabled = true;
    try { await callFn('ledger', { action: 'denied', stage: 'Approval', intentionId: S.intentionId, permission: 'Denied security action: no action taken on "' + S.event.title.slice(0, 120) + '"' }); } catch (e) { /* shown below */ }
    body(stepper(4) + '<div class="sec-box"><h4>Denied</h4><p>You declined. No action was applied and the denial is recorded in the ledger. The event remains open.</p><div class="sec-row"><button class="btn" id="secAudit">View audit record</button></div></div>');
    $('secAudit').addEventListener('click', function () { audit(); });
  }
  async function approveAndRun() {
    var id = chosen(), act = actById(id), msg = $('secMsg');
    $('secApprove').disabled = true; $('secDeny').disabled = true; msg.textContent = 'Recording your approval…';
    try {
      var ap = await callFn('ledger', { action: 'granted', stage: 'Approval', intentionId: S.intentionId, permission: 'Approved security action: ' + act.label + ' [action:' + id + '] on "' + S.event.title.slice(0, 100) + '"' });
      msg.textContent = 'Approved. Applying to the sandbox…';
      var ex = await callFn('secops', { action: 'execute', eventId: S.event.id, actionId: id, approvalId: ap.id });
      S.exec = ex; showExec();
    } catch (e) { msg.textContent = e && e.message ? e.message : 'Failed.'; msg.style.color = 'var(--risk)'; $('secApprove').disabled = false; $('secDeny').disabled = false; }
  }
  async function showExec() {
    var c = S.exec.control;
    body(stepper(5) + '<div class="sec-box"><h4><span class="chip ok">applied</span>' + esc(actById(c.action).label) + '</h4><p>' + esc(c.effect) + '</p><p class="act-p">Target: ' + esc(c.target) + ' · applied ' + esc(new Date(c.appliedAt).toLocaleTimeString()) + '. This is the app\'s sandbox control plane. Real integrations are on the roadmap.</p></div><p class="act-p">Now the server checks the result against its own records…</p>');
    await verify();
  }
  async function verify() {
    try {
      var v = await callFn('secops', { action: 'verify', eventId: S.event.id }); S.verify = v;
      body(stepper(6) + '<div class="sec-box"><h4><span class="chip ' + (v.verified ? 'ok' : 'bad') + '">' + (v.verified ? 'verified' : 'not verified') + '</span>Result check</h4>' +
        v.checks.map(function (c) { return '<div class="chk ' + (c.ok ? 'ok' : 'no') + '"><b>' + (c.ok ? '✓' : '✗') + '</b><span>' + esc(c.name) + '</span></div>'; }).join('') +
        (v.evidenceHash ? '<p class="sec-hash">Evidence fingerprint (SHA-256): ' + esc(v.evidenceHash) + '</p>' : '') + '<p class="act-p">' + esc(v.note) + '</p>' +
        '<div class="sec-row"><button class="btn primary" id="secAudit">Generate the audit record</button></div></div>');
      $('secAudit').addEventListener('click', audit);
    } catch (e) { body(stepper(6) + fail(e)); $('secRetry').addEventListener('click', verify); }
  }
  var lastAudit = null;
  async function audit() {
    body(stepper(7) + '<p class="act-p">Assembling the audit record from server records…</p>');
    try {
      var a = await callFn('secops', { action: 'audit', eventId: S.event.id }); lastAudit = a;
      body(stepper(7) + '<div class="sec-box"><h4>Audit record <span class="chip warn">simulated event</span></h4>' +
        '<p><b>Event:</b> ' + esc(a.event.title) + ' (' + esc(a.event.status) + ')</p>' +
        (a.aiAssessment ? '<p><b>AI assessment:</b> risk ' + esc(a.aiAssessment.riskLevel) + ', recommended ' + esc(a.aiAssessment.recommendedAction) + ', model ' + esc(a.aiAssessment.model) + (a.aiAssessment.corrected ? ', corrected by you' : '') + '</p>' : '') +
        '<p><b>Permission ledger entries (' + a.permissions.length + '):</b></p><ul>' + a.permissions.map(function (p) { return '<li>' + esc(new Date(p.at).toLocaleTimeString()) + ' · ' + esc(p.kind) + ' · ' + esc(p.text) + '</li>'; }).join('') + '</ul>' +
        '<p><b>Control:</b> ' + (a.control ? esc(a.control.action) + ' on ' + esc(a.control.target) + ', ' + esc(a.control.state) + (a.control.verifiedAt ? ', verified' : ', not verified') : 'none applied') + '</p>' +
        '<p><b>Server events:</b> ' + a.serverEvents.length + ' recorded</p><p class="act-p">' + esc(a.limits) + '</p><p class="sec-hash">Audit fingerprint: ' + esc(a.auditHash) + '</p>' +
        '<div class="sec-row"><button class="btn primary" id="secDl">Download audit record (JSON)</button><button class="btn ghost" id="secRun">Open full run report</button><button class="btn ghost" id="secVerifyLedger">Verify the ledger chain</button></div></div>');
      $('secDl').addEventListener('click', function () { var l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([JSON.stringify(lastAudit, null, 2)], { type: 'application/json' })); l.download = 'security-audit-record.json'; document.body.appendChild(l); l.click(); l.remove(); });
      $('secRun').addEventListener('click', function () { session.intentionRowId = S.intentionId; $('secModal').classList.remove('open'); if (window.openRunReport) window.openRunReport(); });
      $('secVerifyLedger').addEventListener('click', function () { $('secModal').classList.remove('open'); var b = $('trustBtn'); if (b) b.click(); setTimeout(function () { var v = $('verifyLedgerBtn'); if (v) v.click(); }, 400); });
      if (typeof loadUserData === 'function') loadUserData();
    } catch (e) { body(stepper(7) + fail(e)); $('secRetry').addEventListener('click', audit); }
  }

  ['secDemoBtn', 'secDemoMenuBtn'].forEach(function (id) { var b = $(id); if (b) b.addEventListener('click', open); });
  $('secCloseBtn').addEventListener('click', function () { $('secModal').classList.remove('open'); present(false); });
  var pm = $('presentMenuBtn'); if (pm) pm.addEventListener('click', function () { var d = $('moreMenu'); if (d) d.open = false; present(true); open(); });
  $('pbExit').addEventListener('click', function () { present(false); });
  $('pbFull').addEventListener('click', function () { try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); } catch (e) { /* not supported */ } });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('secModal').classList.contains('presenting')) present(false); });
  $('secRestartBtn').addEventListener('click', function () { S = null; start(); });
  $('secModal').addEventListener('click', function (e) { if (e.target.id === 'secModal') $('secModal').classList.remove('open'); });
})();
// Deep link used by the Investors page: /?demo=security
(function () {
  try { if (/[?&]present=1\b/.test(location.search)) setTimeout(function () { var b = document.getElementById('presentMenuBtn'); if (b) b.click(); }, 1500); else if (/[?&]demo=security\b/.test(location.search)) setTimeout(function () { var b = document.getElementById('secDemoBtn'); if (b) b.click(); }, 1500); } catch (e) { /* ignore */ }
})();
