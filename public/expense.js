'use strict';
// Expense intelligence screen. Everything shown is returned by the server's analysis (numbers computed by code).
// The action at the end is the existing guarded share flow: approval recorded, link created, then read back.
(function () {
  function $(id) { return document.getElementById(id); }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function n(x) { return Number(x).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  var last = null, busy = false;
  function open() { $('expenseModal').classList.add('open'); }
  function close() { $('expenseModal').classList.remove('open'); }
  window.openExpenseIntelligence = open;

  function section(title, body) { return '<section class="ex-sec"><h4>' + title + '</h4>' + body + '</section>'; }

  function render(res, fictional) {
    var a = res.analysis, h = '';
    h += section('1. What you asked', '<p>"Help me understand why my business expenses have increased."</p><p class="mi-meta">Goal: explain the change in spending between ' + esc(a.periodA.label) + ' and ' + esc(a.periodB.label) + '. Task type: comparison and anomaly review.</p>');
    h += section('2. What is missing', '<ul class="du-list">' + res.groups.missing.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ul>');
    h += section('3. Documents used', '<p>' + esc(res.groups.userProvided) + (fictional ? ' <b>These rows are fictional sample data.</b>' : '') + '</p>' + (res.problems && res.problems.length ? '<p class="mi-meta">Skipped: ' + res.problems.map(esc).join(' ') + '</p>' : ''));
    h += section('4. Organised data', '<div class="tw"><table><thead><tr><th>Category</th><th>' + esc(a.periodA.label) + '</th><th>' + esc(a.periodB.label) + '</th><th>Change</th><th>%</th></tr></thead><tbody>' +
      a.byCategory.map(function (c) { return '<tr><td>' + esc(c.category) + '</td><td>' + n(c.before) + '</td><td>' + n(c.after) + '</td><td>' + (c.change > 0 ? '+' : '') + n(c.change) + '</td><td>' + (c.changePct == null ? 'new' : (c.changePct > 0 ? '+' : '') + c.changePct + '%') + '</td></tr>'; }).join('') +
      '<tr><th>Total</th><th>' + n(a.totalA) + '</th><th>' + n(a.totalB) + '</th><th>' + (a.change > 0 ? '+' : '') + n(a.change) + '</th><th>' + (a.changePct == null ? '' : (a.changePct > 0 ? '+' : '') + a.changePct + '%') + '</th></tr></tbody></table></div>');
    h += section('5. Two-period comparison', '<p>Spending went from <b>' + n(a.totalA) + '</b> to <b>' + n(a.totalB) + '</b>: <b>' + (a.change > 0 ? '+' : '') + n(a.change) + '</b>' + (a.changePct == null ? '' : ' (' + a.changePct + '%)') + '. The flagged category increases account for ' + n(a.flaggedIncreaseTotal) + ' of it.</p>' + (a.contradictions.length ? '<p class="mi-meta">' + a.contradictions.map(esc).join(' ') + '</p>' : ''));
    h += section('6 and 7. Unusual changes, with evidence', a.flags.length ? a.flags.map(function (f) {
      return '<div class="mem-conf"><b>' + esc(f.id) + ' · ' + esc(f.type.replace(/_/g, ' ')) + '</b><br>' + esc(f.why) + '<details><summary>Rows behind it</summary><div class="tw"><table><thead><tr><th>Line</th><th>Date</th><th>Vendor</th><th>Category</th><th>Amount</th></tr></thead><tbody>' + f.evidence.map(function (r) { return '<tr><td>' + r.line + '</td><td>' + esc(r.date) + '</td><td>' + esc(r.vendor) + '</td><td>' + esc(r.category) + '</td><td>' + n(r.amount) + '</td></tr>'; }).join('') + '</tbody></table></div></details></div>';
    }).join('') : '<p>Nothing met the rules for "unusual".</p>');
    var ai = res.ai;
    h += section('8. Possible reasons', ai.used && ai.reasons && ai.reasons.length ? '<p class="mi-meta"><b>' + esc(ai.label) + '</b> Model: ' + esc(ai.route && ai.route.model ? ai.route.model.label : 'AI') + '.</p><ul class="du-list">' + ai.reasons.map(function (r) { return '<li><b>' + esc(r.finding) + ':</b> ' + esc(r.hypothesis) + ' <span class="chip warn">unverified · ' + esc(r.confidence) + ' confidence</span></li>'; }).join('') + '</ul>' + (ai.questions && ai.questions.length ? '<p class="mi-meta">To confirm, answer:</p><ul class="du-list">' + ai.questions.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ul>' : '') : '<p>' + esc(ai.error || res.groups.aiInterpretations) + '</p>');
    h += section('9. Options (hypothetical estimates)', res.options.length ? res.options.map(function (o) {
      return '<div class="mem-conf"><b>' + esc(o.name) + '</b> <span class="chip warn">hypothetical</span><br>' + esc(o.estimate) + '<br><span class="mi-meta">Basis: ' + esc(o.basis) + '</span><br><span class="mi-meta">For: ' + o.pros.map(esc).join('; ') + '. Against: ' + o.cons.map(esc).join('; ') + '. Unknown: ' + o.unknowns.map(esc).join('; ') + '</span></div>';
    }).join('') : '<p>No option could be computed from this data.</p>');
    var g = res.groups;
    h += section('Evidence at a glance', '<dl class="ev-groups"><dt>Provided by you</dt><dd>' + esc(g.userProvided) + '</dd><dt>External sources</dt><dd>' + esc(g.externalSources) + '</dd><dt>Verified facts</dt><dd>' + esc(g.verifiedFacts) + '</dd><dt>AI interpretations</dt><dd>' + esc(g.aiInterpretations) + '</dd><dt>Assumptions</dt><dd>' + g.assumptions.map(esc).join(' ') + '</dd><dt>Contradictions</dt><dd>' + (g.contradictions.length ? g.contradictions.map(esc).join(' ') : 'None found.') + '</dd><dt>Missing information</dt><dd>' + g.missing.map(esc).join(' ') + '</dd><dt>Recommendations</dt><dd>' + esc(g.recommendations) + '</dd></dl>');
    h += section('10 to 13. Approval, action, verification, ledger', '<p>Nothing has been done yet. The only action offered is <b>publishing a read-only link to this analysis for 7 days</b>. It needs your recorded approval and a confirmed email. Afterwards Octopus reads the link back to check it, and the ledger records it.</p><div class="gf-row"><button class="btn primary" id="exApproveBtn" type="button">Approve and publish the link</button><button class="btn ghost" id="exSkipBtn" type="button">Do not publish</button></div><div id="exActionOut" aria-live="polite"></div>');
    $('exResult').innerHTML = h;
    $('exSkipBtn').onclick = function () { $('exActionOut').innerHTML = '<p><span class="chip warn">UNVERIFIED</span> You chose not to publish, so no action ran. The analysis is shown only on this screen.</p>'; };
    $('exApproveBtn').onclick = approve;
  }

  async function analyse(csv, A, B, fictional) {
    if (busy) return; busy = true;
    var st = $('exStatus'); st.textContent = 'Analysing…';
    if (typeof ccSet === 'function') ccSet('Planning: comparing the two periods', 'ok');
    try {
      var res = await callFn('expenses', { action: 'analyze', csv: csv, periodA: A, periodB: B, explain: $('exExplain').checked, fictional: !!fictional });
      last = { res: res, fictional: !!fictional }; st.textContent = ''; render(res, fictional);
      if (typeof ccRestore === 'function') ccRestore();
    } catch (e) { st.textContent = 'Could not analyse: ' + (e && e.message ? e.message : 'unknown error'); }
    finally { busy = false; }
  }

  async function approve() {
    if (busy || !last) return;
    var out = $('exActionOut'), btn = $('exApproveBtn');
    if (typeof hasVerifiedEmail === 'function' && !hasVerifiedEmail()) { out.innerHTML = '<p><span class="chip warn">NOT RUN</span> Publishing needs a confirmed email, so what is shared is attributable to you. Open "My data", add and confirm your email, then try again. Nothing was published.</p>'; return; }
    if (!window.confirm('Create a link that lets anyone who holds it read this analysis for 7 days? You can withdraw it any time under My data.')) return;
    busy = true; btn.disabled = true;
    var a = last.res.analysis, steps = [];
    var step = function (t) { steps.push(t); out.innerHTML = '<ol class="du-list">' + steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>'; };
    try {
      if (typeof ccSet === 'function') ccSet('Waiting for your approval: recorded', 'ok');
      var topCats = a.byCategory.filter(function (c) { return c.change > 0; }).slice(0, 2).map(function (c) { return c.category; }).join(' and ');
      var rec = { headline: 'Spending rose ' + n(a.change) + (a.changePct != null ? ' (' + a.changePct + '%)' : '') + ' between ' + a.periodA.label + ' and ' + a.periodB.label + '. The largest increases: ' + (topCats || 'none flagged') + '.', confidence: 0,
        reasoning: a.flags.slice(0, 6).map(function (f) { return f.why; }), evidence: ['Totals and flags were computed by code from ' + last.res.parsedRows + ' supplied rows.' + (last.fictional ? ' The rows are fictional sample data.' : '')], risks: last.res.groups.missing.slice(0, 4), alternatives: last.res.options.map(function (o) { return o.name + ': ' + o.estimate; }).slice(0, 4) };
      var row = await supa.from('intentions').insert({ user_id: currentUser.id, intention: 'Help me understand why my business expenses have increased.', domain: 'business', status: 'in_progress', recommendation: rec, consequence: { expected: 'Reviewing the flagged items may reduce spending. Estimates are hypothetical.', risks: 'Part of the increase may be real growth. Why each cost changed is not in the data.', riskLevel: 'low' } }).select('id').single();
      if (row.error || !row.data) throw new Error('Could not create the case.');
      step('Case created.');
      var appr = await callFn('ledger', { action: 'granted', stage: 'Approval', intentionId: row.data.id, permission: 'Approved sharing a read-only link to this case for 7 days' });
      step('Your approval was recorded in the ledger.');
      if (typeof ccSet === 'function') ccSet('Executing: publishing the link', 'ok');
      var link = await callFn('share-case', { action: 'create', intentionId: row.data.id, approvalId: appr.id });
      step('The server created the link (it expires ' + new Date(link.expiresAt).toLocaleDateString() + ').');
      if (typeof ccSet === 'function') ccSet('Verifying: reading the link back', 'ok');
      var tok = String(link.url).split('#')[1] || '';
      var rb = await fetch('/.netlify/functions/shared?t=' + encodeURIComponent(tok)).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
      var verified = !!(rb && rb.snapshot && rb.snapshot.recommendation && rb.snapshot.recommendation.headline === rec.headline.slice(0, 300));
      step(verified ? 'Verified: the link was opened without signing in and shows the same headline.' : 'The link was created but could not be read back to check it.');
      var ledger = (typeof fetchFullLedger === 'function') ? await fetchFullLedger().catch(function () { return []; }) : [];
      var lastRow = ledger.filter(function (r) { return r.hash; }).slice(-1)[0];
      out.innerHTML += '<p>' + (verified ? '<span class="chip ok">SUCCESSFUL</span> Created by the server and confirmed by reading it back.' : '<span class="chip warn">UNVERIFIED</span> The server reported success but the read-back failed.') + '</p>' +
        '<p><b>Link:</b> <input readonly value="' + esc(link.url) + '" style="width:100%" aria-label="Published link"></p>' +
        '<p class="mi-meta">Ledger: ' + (lastRow ? 'latest entry "' + esc(lastRow.permission || lastRow.action) + '", fingerprint ' + esc(String(lastRow.hash).slice(0, 12)) + '. Verify the whole chain under Trust Kernel.' : 'recorded; open Trust Kernel to inspect it.') + '</p>';
      if (typeof ccSet === 'function') ccSet('Completed', 'ok');
      if (typeof loadUserData === 'function') loadUserData();
    } catch (e) {
      out.innerHTML += '<p><span class="chip bad">FAILED</span> ' + esc(e && e.message ? e.message : 'unknown error') + ' No link was confirmed.</p>';
      if (typeof ccSet === 'function') ccSet('Failed: ' + (e && e.message ? e.message : 'request failed'), 'bad');
    } finally { busy = false; btn.disabled = false; }
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!$('expenseModal')) return;
    var m = $('expenseMenuBtn'); if (m) m.addEventListener('click', function () { var d = $('moreMenu'); if (d) d.open = false; open(); });
    $('closeExpenseBtn').addEventListener('click', close);
    $('expenseModal').addEventListener('click', function (e) { if (e.target.id === 'expenseModal') close(); });
    $('exSampleBtn').addEventListener('click', async function () {
      if (busy) return; $('exStatus').textContent = 'Loading the sample…';
      try { var s = await callFn('expenses', { action: 'sample' }); await analyse(s.csv, s.periodA, s.periodB, true); }
      catch (e) { $('exStatus').textContent = 'Could not load the sample: ' + (e && e.message ? e.message : 'unknown error'); }
    });
    $('exOwnBtn').addEventListener('click', function () {
      var csv = $('exCsv').value, A = { label: 'Earlier', from: $('exAFrom').value, to: $('exATo').value }, B = { label: 'Later', from: $('exBFrom').value, to: $('exBTo').value };
      if (!csv.trim()) { $('exStatus').textContent = 'Paste your CSV first.'; return; }
      if (!A.from || !A.to || !B.from || !B.to) { $('exStatus').textContent = 'Choose both periods.'; return; }
      analyse(csv, A, B, false);
    });
    var b = $('exBridgeBtn'); if (b) b.addEventListener('click', open);
  });
})();
