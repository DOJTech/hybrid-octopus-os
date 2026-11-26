/* v7 additions: the sharper Understanding screen, evidence research, memory hygiene,
   permission list and revoke, run report, and the grouped menu.
   Uses the same globals as app.js (session, callFn, supa, escapeHtml). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return escapeHtml(String(s == null ? '' : s)); };
  var lis = function (a) { return (a || []).map(function (x) { return '<li>' + esc(typeof x === 'string' ? x : x.text) + '</li>'; }).join('') || '<li style="opacity:.6">Nothing here.</li>'; };

  // ---------- Understanding engine sections
  window.renderUnderstandingExtras = function (u) {
    $('f-understood').innerHTML = lis(u.understood);
    $('f-available').innerHTML = (u.available && u.available.length)
      ? u.available.map(function (a) { return '<li>' + esc(a.text) + ' <span class="chip">' + esc(a.type) + ' ' + esc(a.ref) + '</span><br><small style="opacity:.65">' + esc(a.reason) + '</small></li>'; }).join('')
      : '<li style="opacity:.75">Nothing saved in your memory relates to this yet' + (u.memoryConsidered ? ' (' + (u.memoryConsidered.goals + u.memoryConsidered.lessons) + ' saved items checked).' : '.') + '</li>';
    $('f-unknown').innerHTML = lis(u.unknown && u.unknown.length ? u.unknown : (u.missing ? [u.missing] : []));
    $('f-missing').style.display = 'none';
    $('f-questions').innerHTML = lis(u.questions);
    $('f-assumptions').innerHTML = lis(u.assumptions);
    $('f-tasks').innerHTML = lis(u.tasks);
    $('f-nextsteps').innerHTML = lis(u.nextSteps);
  };

  // ---------- Research with approval
  function setStatus(t, bad) { var e = $('researchStatus'); e.textContent = t; e.style.color = bad ? 'var(--risk)' : 'var(--ink-faint)'; }
  // The result is laid out in the eight groups of the evidence model, so a reader always knows what kind of statement
  // they are looking at: what they supplied, where it came from, what code verified, what the AI interpreted,
  // what was assumed, where sources disagree, what is missing, and what is suggested.
  function renderResearch(r) {
    var box = $('researchResult'); box.style.display = '';
    function sec(title, chip, body) { return '<div class="rep-sec"><h4>' + title + (chip ? ' ' + chip : '') + '</h4>' + body + '</div>'; }
    var ul = function (a) { return (a && a.length) ? '<ul>' + lis(a) + '</ul>' : '<p class="ev un">None reported.</p>'; };
    var h = sec('1. What you provided', '<span class="chip">your words</span>', '<p style="color:var(--ink-dim);font-size:.86rem">Question: ' + esc(r.question || '') + '</p>');
    h += sec('2. External sources', '<span class="chip">' + esc(r.retrievedAt || '') + '</span>', '<ul>' + r.sources.map(function (s) { return '<li>' + (s.status === 'read' ? '<span class="chip ok">read</span>' + esc(s.url) + '<br><small style="font-family:ui-monospace,Menlo,monospace">SHA-256 ' + esc(s.sha256) + ' · ' + esc(s.bytes) + ' bytes</small>' : '<span class="chip warn">refused</span>' + esc(s.url) + ' (' + esc(s.reason || 'refused') + ')') + '</li>'; }).join('') + '</ul>');
    h += sec('3. Verified facts', '<span class="chip ok">' + r.findings.length + ' of ' + (r.findings.length + r.unverified.length) + ' quotes found on the page</span>',
      (r.findings.map(function (f) { return '<div class="ev"><b>' + esc(f.claim) + '</b><q>“' + esc(f.quote) + '”</q><small>' + esc(f.source) + '</small></div>'; }).join('') || '<div class="ev un">No quote could be confirmed on the pages.</div>') +
      (r.unverified.length ? '<p><span class="chip warn">Not verified, treat with care</span></p>' + r.unverified.map(function (f) { return '<div class="ev un"><b>' + esc(f.claim) + '</b><small>The quoted line was not found in the page text.</small></div>'; }).join('') : ''));
    h += sec('4. AI interpretation', '<span class="chip warn">written by the AI, not checked by code</span>', '<p style="color:var(--ink-dim);font-size:.86rem;line-height:1.6">' + esc(r.summary) + '</p>');
    h += sec('5. Assumptions', '', ul(r.assumptions));
    h += sec('6. Contradictions', '', ul(r.contradictions));
    h += sec('7. Missing information', '<span class="chip">what these pages do not establish</span>', ul(r.unknowns));
    h += sec('8. Suggestions and risks', '', '<p><b>Suggestions</b></p>' + ul(r.recommendations) + '<p><b>Risks</b></p>' + ul(r.risks));
    h += '<p class="act-p">The final decision is yours. Nothing here has been acted on.</p>';
    box.innerHTML = h;
  }
  $('runResearchBtn').addEventListener('click', async function () {
    if (!session || !session.intentionRowId) { setStatus('Start an intention first so this read is recorded against a case.', true); return; }
    var urls = $('researchUrls').value.split(/\s+/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 3);
    var q = $('researchQuestion').value.trim() || (session.intention || '');
    if (!urls.length) { setStatus('Paste at least one https:// address.', true); return; }
    if (urls.some(function (u) { return !/^https:\/\//i.test(u); })) { setStatus('Only https:// addresses can be read.', true); return; }
    var btn = $('runResearchBtn'); btn.disabled = true; setStatus('Recording your approval…');
    try {
      var appr = await callFn('ledger', { action: 'granted', stage: 'Approval', intentionId: session.intentionRowId, permission: 'Approved research on supplied sources (' + urls.length + ' page' + (urls.length > 1 ? 's' : '') + ')' });
      setStatus('Approved. Reading the pages and checking quotes…');
      if (typeof ccSet === 'function') ccSet('Gathering permitted information: reading the pages you supplied', 'ok');
      var r = await callFn('research', { intentionId: session.intentionRowId, approvalId: appr.id, urls: urls, question: q, language: selectedLanguage });
      session.research = r; renderResearch(r); setStatus('Done. ' + r.findings.length + ' verified finding(s).');
      if (typeof loadUserData === 'function') loadUserData();
    } catch (e) { setStatus(e && e.message ? e.message : 'Research failed.', true); }
    finally { btn.disabled = false; }
  });

  // ---------- Memory hygiene and export
  $('memCheckBtn').addEventListener('click', async function () {
    var box = $('memCheckResult'); box.innerHTML = '<p class="act-p">Checking…</p>';
    try {
      var r = await callFn('memory-check', {});
      if (!r.flags.length) { box.innerHTML = '<p class="act-p"><span class="chip ok">clear</span>Checked ' + r.checked + ' saved items. Nothing looks outdated, duplicated or contradictory.</p>'; return; }
      box.innerHTML = '<p class="act-p">' + r.flags.length + ' item(s) worth a look. Nothing was changed, and nothing is treated as settled until you decide.</p>' +
        r.flags.map(function (f) { return '<div class="flag ' + esc(f.type) + '"><span class="chip ' + (f.type === 'conflict' ? 'bad' : 'warn') + '">' + esc(f.type) + '</span>' + esc(f.why) + '<br>' + f.items.map(function (i) { return '<small>“' + esc(i.label) + '”</small>'; }).join(' · ') + '</div>'; }).join('');
    } catch (e) { box.innerHTML = '<p class="act-p" style="color:var(--risk)">' + esc(e && e.message || 'Could not check.') + '</p>'; }
  });
  $('memExportBtn').addEventListener('click', function () {
    var data = { exportedAt: new Date().toISOString(), note: 'Human context, independent of any AI model.', goalsAndNotes: goalItems || [], lessons: memoryItems || [] };
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'octopus-memory.json'; document.body.appendChild(a); a.click(); a.remove();
  });

  // ---------- Active approvals (Trust Kernel)
  async function loadApprovals() {
    var box = $('activeApprovals');
    if (!session || !session.intentionRowId) { box.style.display = 'none'; return; }
    box.style.display = ''; box.innerHTML = '<div class="act-h">Approvals on your current case</div><p class="act-p">Loading…</p>';
    try {
      var r = await callFn('permissions', { action: 'list', intentionId: session.intentionRowId });
      var rows = r.approvals.map(function (a) {
        var cls = a.status === 'active' ? 'ok' : a.status === 'revoked' ? 'bad' : 'warn';
        return '<div class="appr-row"><span><span class="chip ' + cls + '">' + esc(a.status) + '</span>' + esc(a.label) + ' · ' + esc(a.text) + '</span>' +
          (a.status === 'active' ? '<button class="btn ghost" data-revoke="' + esc(a.id) + '">Revoke</button>' : '') + '</div>';
      }).join('') || '<p class="act-p">No approvals on this case yet.</p>';
      box.innerHTML = '<div class="act-h">Approvals on your current case</div><p class="act-p">An approval lasts 30 minutes and works once. Revoking writes to the ledger and the server refuses it from then on.</p>' + rows;
      box.querySelectorAll('[data-revoke]').forEach(function (b) {
        b.addEventListener('click', async function () {
          b.disabled = true;
          try { await callFn('permissions', { action: 'revoke', intentionId: session.intentionRowId, approvalId: b.dataset.revoke }); if (typeof loadUserData === 'function') await loadUserData(); } catch (e) { b.textContent = 'Failed'; return; }
          loadApprovals();
        });
      });
    } catch (e) { box.innerHTML = '<div class="act-h">Approvals on your current case</div><p class="act-p">' + esc(e && e.message || 'Could not load.') + '</p>'; }
  }
  $('trustBtn').addEventListener('click', loadApprovals);

  // ---------- Run report
  var lastReport = null;
  function section(t, inner) { return '<div class="rep-sec"><h4>' + esc(t) + '</h4>' + inner + '</div>'; }
  async function openReport() {
    var m = $('reportModal'); m.classList.add('open'); var body = $('reportBody');
    if (!session || !session.intentionRowId) { body.textContent = 'Run an intention first. The report is built from the server records of one case.'; return; }
    body.textContent = 'Loading…';
    try {
      var r = await callFn('report', { intentionId: session.intentionRowId }); lastReport = r;
      var models = Object.keys(r.toolsAndModels.modelsUsed).map(function (k) { return k + ' × ' + r.toolsAndModels.modelsUsed[k]; });
      body.innerHTML =
        section('What was requested', '<p style="color:var(--ink-dim);font-size:.86rem">' + esc(r.requested.text) + '</p>') +
        section('Permissions granted (' + r.permissions.granted.length + ')', '<ul>' + (r.permissions.granted.map(function (g) { return '<li>' + esc(g.text) + ' <small>#' + esc((g.ledgerHash || '').slice(0, 10)) + '</small></li>'; }).join('') || '<li>None.</li>') + '</ul>' + '<p class="act-p">Denied: ' + r.permissions.denied + ' · Revoked: ' + r.permissions.revoked.length + '</p>') +
        section('Models and tools used', '<ul>' + lis(models.concat(r.toolsAndModels.toolRuns.map(function (t) { return 'tool: ' + t.tool + ' (' + t.status + ')'; })).concat(['real emails sent: ' + r.toolsAndModels.emailsSent])) + '</ul>') +
        (r.dataUsed ? section('Data used in this case', '<ul>' + lis(['Your objective text', 'Saved memory: ' + r.dataUsed.memoryItemsUsed + ' of ' + r.dataUsed.memoryItemsOffered + ' items matched and used', 'Web pages read: ' + (r.dataUsed.webPagesRead.length ? r.dataUsed.webPagesRead.join(', ') : 'none'), 'Emails sent to: ' + (r.dataUsed.emailsSentTo.length ? r.dataUsed.emailsSentTo.join(', ') : 'nobody'), 'AI models that received it: ' + (r.dataUsed.sentToModelProviders.length ? r.dataUsed.sentToModelProviders.join(', ') : 'none yet')]) + '</ul>') : '') +
        section('Actions performed (' + r.actionsPerformed.length + ')', '<ul>' + lis(r.actionsPerformed.map(function (a) { return a.text; })) + '</ul>') +
        section('Succeeded / failed', '<p class="act-p"><span class="chip ok">' + r.succeeded + ' succeeded</span><span class="chip ' + (r.failed.length ? 'bad' : '') + '">' + r.failed.length + ' failed</span></p>' + (r.failed.length ? '<ul>' + lis(r.failed.map(function (f) { return f.kind + ' ' + JSON.stringify(f.detail); })) + '</ul>' : '')) +
        section('Incomplete', '<ul>' + lis(r.incomplete.length ? r.incomplete : ['Nothing is outstanding.']) + '</ul>') +
        (r.evidence ? section('Evidence', '<p class="act-p">' + r.evidence.verifiedQuotes + ' of ' + r.evidence.quotesChecked + ' quotes confirmed on the page by code.</p><ul>' + lis(r.evidence.sources.map(function (s) { return s.url + ' [' + s.status + '] ' + (s.sha256 ? 'sha256 ' + s.sha256.slice(0, 16) + '…' : ''); })) + '</ul>') : '') +
        section('Timeline of server events', '<ul>' + lis(r.timeline.map(function (t) { return new Date(t.at).toLocaleTimeString() + ' · ' + t.kind + ' · ' + (t.ok ? 'ok' : 'failed'); })) + '</ul>') +
        '<p class="act-p" style="font-family:ui-monospace,Menlo,monospace">Report fingerprint ' + esc(r.reportHash) + '</p>';
    } catch (e) { body.textContent = e && e.message ? e.message : 'Could not build the report.'; }
  }
  $('runReportBtn').addEventListener('click', openReport);
  $('reportCloseBtn').addEventListener('click', function () { $('reportModal').classList.remove('open'); });
  $('reportModal').addEventListener('click', function (e) { if (e.target.id === 'reportModal') $('reportModal').classList.remove('open'); });
  $('reportDownloadBtn').addEventListener('click', function () {
    if (!lastReport) return; var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(lastReport, null, 2)], { type: 'application/json' }));
    a.download = 'octopus-run-report.json'; document.body.appendChild(a); a.click(); a.remove();
  });
  window.openRunReport = openReport;

  // ---------- grouped menu: close after a choice or outside click
  var mm = $('moreMenu');
  if (mm) {
    mm.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.mm-item')) mm.removeAttribute('open'); });
    document.addEventListener('click', function (e) { if (!mm.contains(e.target)) mm.removeAttribute('open'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') mm.removeAttribute('open'); });
  }
})();
