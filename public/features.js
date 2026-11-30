'use strict';
// Hybrid Octopus OS v3 features: live integrity badge, Command Center,
// Case files, command palette, voice input, offline banner,
// modal focus handling, installable app.
// Founder - Anurag Yadav. Partner and Builder - Dolapo Oyatomi.
//
// Loaded after app.js and shares its globals (supa, currentUser, callFn,
// escapeHtml, fetchFullLedger, sha256Hex, ensureJsPdfLoaded, pdfSafe, csvCell).

(function () {
  var $ = function (id) { return document.getElementById(id); };
  var DAILY_LIMIT = 40; // keep in step with DAILY_LIMIT in netlify/functions/_common.js

  function signedIn() { return !!(typeof supa !== 'undefined' && supa && typeof currentUser !== 'undefined' && currentUser); }
  function esc(v) { return escapeHtml(v); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function downloadBlob(name, blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function openModal(id) { $(id).classList.add('open'); }
  function closeModal(id) { $(id).classList.remove('open'); }

  // ---------------------------------------------------------------- chain verification
  // Recomputes every hash in the browser. Same canonical form as the server
  // (netlify/functions/_ledger.js); Postgres timestamps are normalised first.
  async function verifyChain(rows) {
    var prev = 'genesis', legacy = 0, n = 0;
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (!row.hash) { legacy++; continue; }
      var payload = JSON.stringify({
        user_id: row.user_id, intention_id: row.intention_id, action: row.action, stage: row.stage,
        permission: row.permission, created_at: new Date(row.created_at).toISOString(), prev_hash: row.prev_hash,
      });
      if (row.prev_hash !== prev) return { ok: false, count: n, legacy: legacy, brokenAt: row.created_at, reason: 'chain' };
      var computed = await sha256Hex(payload);
      if (computed !== row.hash) return { ok: false, count: n, legacy: legacy, brokenAt: row.created_at, reason: 'hash' };
      prev = row.hash; n++;
    }
    return { ok: true, count: n, legacy: legacy };
  }
  window.hosVerifyChain = verifyChain;

  // ---------------------------------------------------------------- always-on integrity badge
  var integrityTimer = null;
  function setBadge(state, text, title) {
    var b = $('integrityBadge'); if (!b) return;
    b.className = 'icon-btn integrity ' + state;
    $('integrityText').textContent = text;
    if (title) b.title = title;
  }
  var integrityTries = 0;
  async function refreshIntegrity() {
    if (!signedIn()) return;
    if (typeof storageAvailable === 'undefined' || !storageAvailable) {
      // user data is still loading; try again shortly (up to ~10 seconds)
      if (integrityTries++ < 20) { clearTimeout(integrityTimer); integrityTimer = setTimeout(refreshIntegrity, 500); }
      return;
    }
    integrityTries = 0;
    try {
      var res = await verifyChain(await fetchFullLedger());
      if (res.ok) setBadge(res.count ? 'ok' : 'wait', res.count ? 'Chain verified (' + res.count + ')' : 'Ledger empty', 'Every entry re-checked in your browser just now.');
      else setBadge('bad', 'Chain broken', 'An entry no longer matches its hash. Open the ledger for details.');
    } catch (e) { setBadge('wait', 'Ledger', 'Could not check the ledger right now.'); }
  }
  function scheduleIntegrity() { clearTimeout(integrityTimer); integrityTimer = setTimeout(refreshIntegrity, 1200); }
  (function hook() {
    var orig = window.renderTrustLedger;
    if (typeof orig !== 'function') return;
    window.renderTrustLedger = function () { var r = orig.apply(this, arguments); scheduleIntegrity(); return r; };
  })();
  setTimeout(scheduleIntegrity, 300);
  function openLedger() { openModal('trustModal'); }
  $('integrityBadge').addEventListener('click', openLedger);
  $('integrityBadge').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLedger(); } });

  // ---------------------------------------------------------------- Command Center
  function dayKey(d) { var x = new Date(d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); }
  function barRows(items, cls) {
    var max = Math.max.apply(null, items.map(function (i) { return i.v; }).concat([1]));
    return items.map(function (i) {
      return '<div class="bar-row"><span class="lbl">' + esc(i.k) + '</span><span class="trk"><span class="fill ' + (i.cls || cls || '') + '" style="width:' + Math.round(i.v / max * 100) + '%;display:block;"></span></span><span>' + num(i.v) + '</span></div>';
    }).join('');
  }
  function activityChart(counts, labels) {
    var max = Math.max.apply(null, counts.concat([1])), w = 560, h = 120, bw = w / counts.length;
    var bars = counts.map(function (c, i) {
      var bh = Math.round(c / max * (h - 24));
      return '<rect x="' + (i * bw + 4) + '" y="' + (h - 18 - bh) + '" width="' + (bw - 8) + '" height="' + Math.max(bh, c ? 2 : 1) + '" rx="3" fill="' + (c ? '#22d3ee' : '#173a52') + '"><title>' + esc(labels[i]) + ': ' + c + '</title></rect>';
    }).join('');
    var ticks = [0, Math.floor(counts.length / 2), counts.length - 1].map(function (i) {
      return '<text x="' + (i * bw + bw / 2) + '" y="' + (h - 3) + '" fill="#8ea6bf" font-size="10" text-anchor="middle">' + esc(labels[i].slice(5)) + '</text>';
    }).join('');
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" role="img" aria-label="Permission events per day, last 14 days">' + bars + ticks + '</svg>';
  }

  function capsCard(c) {
    if (!c) return '';
    var models = c.models.map(function (m) {
      return '<div class="cap-row"><b>' + esc(m.label) + '</b><span>' + esc(m.tier) + ' · ' + esc(m.where) + ' · ' + (m.available ? 'available' : 'not configured') + (m.health ? ' · last 24h: ' + (m.health.attempts - m.health.failures) + ' of ' + m.health.attempts + ' answered, avg ' + m.health.avgMs + ' ms' + (m.health.struggling ? ' · <b>currently struggling, tried last</b>' : '') : ' · no recent traffic') + '</span></div>';
    }).join('');
    var tasks = c.tasks.map(function (t) {
      return '<div class="cap-row"><b>' + esc(t.task) + '</b><span>' + (t.order.length ? esc(t.order.join(' then ')) : 'no model available') + '</span></div>';
    }).join('');
    var acts = c.actions.map(function (a) {
      return '<div class="cap-row"><b>' + esc(a.label) + '</b><span>' + esc(a.guard) + ' Limit: ' + esc(a.limits) + '.</span></div>';
    }).join('');
    var li = function (a) { return a.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join(''); };
    return '<div class="cc-card" style="margin-top:12px;"><h4>How this workspace thinks and acts</h4>' +
      '<div class="cap-grid"><div><h5>Models</h5>' + models + '</div><div><h5>Which model for which job (in order)</h5>' + tasks + '</div>' +
      '<div><h5>Actions that need your approval</h5>' + acts + '</div>' +
      '<div><h5>Works offline</h5><ul>' + li(c.offline.works) + '</ul><h5>Needs a connection</h5><ul>' + li(c.offline.needs) + '</ul></div></div></div>';
  }

  // Active work, pending approvals, failures and integration status, all from real records.
  function liveCard(ledger, evRows, ints, caps, memCount) {
    var now = Date.now(), WINDOW = 30 * 60 * 1000;
    var revokedTxt = ledger.filter(function (r) { return r.action === 'revoked'; }).map(function (r) { return String(r.permission || ''); }).join('\n');
    var live = ledger.filter(function (r) { return r.stage === 'Approval' && r.action === 'granted' && now - new Date(r.created_at).getTime() < WINDOW && revokedTxt.indexOf('[approval:' + r.id + ']') === -1; });
    var active = ints.filter(function (i) { return i.status === 'in_progress'; }).length;
    var failed = evRows ? evRows.filter(function (e) { return !e.ok; }) : [];
    var modelsOk = caps && caps.models ? caps.models.filter(function (m) { return m.available; }).length : null;
    var struggling = caps && caps.models ? caps.models.filter(function (m) { return m.health && m.health.struggling; }).length : 0;
    var ind = caps && caps.industries ? caps.industries : [];
    var recent = evRows === null ? '<div class="cc-empty">Run the database update (hardening.sql section 11) to see server activity.</div>'
      : evRows.length ? evRows.map(function (e) { return '<div class="cap-row"><b>' + esc(e.kind) + (e.ok ? '' : ' (failed)') + '</b><span>' + esc(new Date(e.created_at).toLocaleString()) + (e.detail && e.detail.model ? ' · ' + esc(e.detail.model) : '') + '</span></div>'; }).join('')
      : '<div class="cc-empty">No server activity yet.</div>';
    return '<div class="cc-kpis" style="margin-top:14px;">' +
      '<div class="kpi' + (live.length ? ' warn' : '') + '"><b>' + live.length + '</b><span>Approvals live now (30 min, single use)</span></div>' +
      '<div class="kpi"><b>' + active + '</b><span>Cases in progress</span></div>' +
      '<div class="kpi' + (failed.length ? ' bad' : ' good') + '"><b>' + failed.length + '</b><span>Failed steps in the last 12 events</span></div>' +
      '<div class="kpi' + (modelsOk === 0 ? ' bad' : '') + '"><b>' + (modelsOk === null ? 'n/a' : modelsOk) + '</b><span>AI models available' + (struggling ? ' (' + struggling + ' struggling)' : '') + '</span></div>' +
      '<div class="kpi"><b>' + memCount + '</b><span>Lessons in memory</span></div></div>' +
      '<div class="cc-grid"><div class="cc-card"><h4>Recent server activity</h4>' + recent + '</div>' +
      '<div class="cc-card"><h4>Industry modules</h4>' + (ind.length ? ind.map(function (m) { return '<div class="cap-row"><b>' + esc(m.label) + '</b><span>' + esc(m.status === 'functional' ? 'working' : m.status) + ' · ' + esc(m.note) + '</span></div>'; }).join('') : '<div class="cc-empty">Not reported.</div>') + '</div></div>';
  }

  async function loadCommandCenter() {
    var body = $('ccBody');
    if (!signedIn()) { body.textContent = 'Your workspace is still loading. Try again in a moment.'; return; }
    if (typeof offlineMode !== 'undefined' && offlineMode) { body.textContent = 'You are offline. The Command Center needs a connection. Your goals, lessons, cases and ledger can still be read from their own screens.'; return; }
    body.textContent = 'Loading…';
    try {
      var today = new Date().toISOString().slice(0, 10);
      var all = await Promise.all([
        fetchFullLedger(),
        supa.from('intentions').select('id,domain,status,created_at,recommendation,consequence').order('created_at', { ascending: false }).limit(300),
        supa.from('api_usage').select('count').eq('day', today).maybeSingle(),
        supa.from('email_dispatches').select('id', { count: 'exact', head: true }).eq('status', 'sent'),
        supa.from('memory_items').select('id', { count: 'exact', head: true }),
        supa.from('intention_events').select('kind,ok,detail,created_at').order('created_at', { ascending: false }).limit(12),
      ]);
      var ledger = all[0], ints = (all[1] && all[1].data) || [], used = all[2] && all[2].data ? num(all[2].data.count) : 0;
      var emails = all[3] && !all[3].error ? num(all[3].count) : null, mem = all[4] && !all[4].error ? num(all[4].count) : 0;
      var evRows = all[5] && !all[5].error ? (all[5].data || []) : null;
      var chain = await verifyChain(ledger);
      var caps = null;
      try { caps = await callFn('capabilities', null, false, 'GET'); } catch (e2) { caps = null; }

      var granted = ledger.filter(function (r) { return r.stage === 'Approval' && r.action === 'granted'; }).length;
      var denied = ledger.filter(function (r) { return r.stage === 'Approval' && r.action === 'denied'; }).length;
      var revoked = ledger.filter(function (r) { return r.action === 'revoked'; }).length;
      var decided = granted + denied;
      var risk = { low: 0, medium: 0, high: 0 }, domains = {}, conf = [], completed = 0;
      ints.forEach(function (i) {
        var lvl = i.consequence && i.consequence.riskLevel; if (risk[lvl] !== undefined) risk[lvl]++;
        if (i.domain) domains[i.domain] = (domains[i.domain] || 0) + 1;
        if (i.recommendation && typeof i.recommendation.confidence === 'number') conf.push(i.recommendation.confidence);
        if (i.status === 'completed') completed++;
      });
      var avgConf = conf.length ? Math.round(conf.reduce(function (a, b) { return a + b; }, 0) / conf.length) : null;
      var days = [], labels = [];
      for (var d = 13; d >= 0; d--) { var dt = new Date(Date.now() - d * 86400000); labels.push(dayKey(dt)); days.push(0); }
      ledger.forEach(function (r) { var k = labels.indexOf(dayKey(r.created_at)); if (k !== -1) days[k]++; });
      var left = Math.max(0, DAILY_LIMIT - used);

      var chainTile = chain.ok
        ? '<div class="kpi good"><b>' + (chain.count ? 'Verified' : 'Empty') + '</b><span>Ledger chain (' + chain.count + ' entries)</span></div>'
        : '<div class="kpi bad"><b>Broken</b><span>Ledger chain: entry at ' + esc(new Date(chain.brokenAt).toLocaleString()) + '</span></div>';
      var domainItems = Object.keys(domains).sort(function (a, b) { return domains[b] - domains[a]; }).slice(0, 6).map(function (k) { return { k: k, v: domains[k] }; });

      body.innerHTML =
        '<div class="cc-kpis">' +
          chainTile +
          '<div class="kpi"><b>' + ints.length + '</b><span>Intentions run</span></div>' +
          '<div class="kpi"><b>' + granted + '</b><span>Approved</span></div>' +
          '<div class="kpi"><b>' + denied + '</b><span>Rejected</span></div>' +
          '<div class="kpi' + (revoked ? ' warn' : '') + '"><b>' + revoked + '</b><span>Revoked or stopped</span></div>' +
          '<div class="kpi"><b>' + (decided ? Math.round(granted / decided * 100) + '%' : 'n/a') + '</b><span>Approval rate</span></div>' +
          '<div class="kpi"><b>' + (avgConf === null ? 'n/a' : avgConf + '%') + '</b><span>Avg AI confidence</span></div>' +
          '<div class="kpi' + (left < 8 ? ' warn' : '') + '"><b>' + left + '</b><span>AI calls left today (of ' + DAILY_LIMIT + ')</span></div>' +
          (emails === null ? '' : '<div class="kpi"><b>' + emails + '</b><span>Real emails sent</span></div>') +
          '<div class="kpi"><b>' + mem + '</b><span>Lessons remembered</span></div>' +
        '</div>' +
        '<div class="cc-grid">' +
          '<div class="cc-card"><h4>Permission activity, last 14 days</h4>' + activityChart(days, labels) + '</div>' +
          '<div class="cc-card"><h4>Risk of intentions you ran</h4>' +
            (ints.length ? barRows([{ k: 'Low', v: risk.low }, { k: 'Medium', v: risk.medium, cls: 'gold' }, { k: 'High', v: risk.high, cls: 'risk' }]) : '<div class="cc-empty">No intentions yet.</div>') +
            '<h4 style="margin-top:14px;">What you work on</h4>' +
            (domainItems.length ? barRows(domainItems) : '<div class="cc-empty">Nothing yet.</div>') +
          '</div>' +
        '</div>' +
        liveCard(ledger, evRows, ints, caps, mem) +
        capsCard(caps) +
        '<p class="cc-empty" style="margin-top:12px;">' + completed + ' of ' + ints.length + ' intentions completed. Counts cover your account only' + (ints.length >= 300 ? ' (latest 300 intentions)' : '') + '.</p>';
    } catch (e) { body.textContent = 'Could not load: ' + (e && e.message ? e.message : 'unknown error'); }
  }
  $('ccBtn').addEventListener('click', function () { openModal('ccModal'); loadCommandCenter(); });
  $('ccCloseBtn').addEventListener('click', function () { closeModal('ccModal'); });
  $('ccRefreshBtn').addEventListener('click', loadCommandCenter);
  $('ccModal').addEventListener('click', function (e) { if (e.target.id === 'ccModal') closeModal('ccModal'); });

  // ---------------------------------------------------------------- Case files
  var currentCase = null;
  function list(items) { return '<ul>' + (items || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; }
  function sec(title, inner) { return '<div class="cf-sec"><h4>' + esc(title) + '</h4>' + inner + '</div>'; }
  function p(label, v) { return v ? '<p><b>' + esc(label) + ':</b> ' + esc(v) + '</p>' : ''; }

  var caseRows = [], renameAvailable = true;
  async function loadCases() {
    var box = $('cfList');
    $('cfDetail').style.display = 'none'; box.style.display = '';
    ['cfBackBtn', 'cfJsonBtn', 'cfPdfBtn'].forEach(function (id) { $(id).style.display = 'none'; });
    if (!signedIn()) { box.textContent = 'Your workspace is still loading. Try again in a moment.'; return; }
    box.textContent = 'Loading…';
    var res = await supa.from('intentions').select('id,title,intention,domain,status,created_at').order('created_at', { ascending: false }).limit(100);
    if (res.error && /title/i.test(res.error.message || '')) {
      // The "title" column comes from hardening.sql. Until it has been run, cases still list, but cannot be renamed.
      res = await supa.from('intentions').select('id,intention,domain,status,created_at').order('created_at', { ascending: false }).limit(100);
      renameAvailable = false;
    } else renameAvailable = true;
    if (res.error) { box.textContent = 'Could not load case files.'; return; }
    caseRows = res.data || [];
    if (!caseRows.length) { box.innerHTML = '<div class="cc-empty">Nothing here yet. Run an intention and it will appear as a case file.</div>'; return; }
    box.innerHTML = '<label class="mf-l" for="cfSearch">Search your cases</label><input id="cfSearch" type="search" maxlength="80" placeholder="Search by name, goal, domain or status" autocomplete="off"><div id="cfRows" aria-live="polite"></div>';
    paintCases('');
    $('cfSearch').addEventListener('input', function () { paintCases($('cfSearch').value); });
  }
  function caseName(r) { return String(r.title || r.intention || '').slice(0, 110); }
  function paintCases(q) {
    var term = String(q || '').trim().toLowerCase();
    var rows = caseRows.filter(function (r) { return !term || [r.title, r.intention, r.domain, r.status].join(' ').toLowerCase().indexOf(term) >= 0; });
    var host = $('cfRows');
    if (!rows.length) { host.innerHTML = '<div class="cc-empty">No case matches "' + esc(q) + '".</div>'; return; }
    host.innerHTML = rows.map(function (r) {
      return '<button class="cf-item" data-id="' + esc(r.id) + '"><div class="t">' + esc(caseName(r)) + '</div><div class="m">' + esc(r.domain || 'general') + ' &middot; ' + esc(r.status || '') + ' &middot; ' + esc(new Date(r.created_at).toLocaleString()) + '</div></button>';
    }).join('');
    host.querySelectorAll('.cf-item').forEach(function (b) { b.addEventListener('click', function () { openCase(b.getAttribute('data-id')); }); });
  }

  async function openCase(id) {
    var det = $('cfDetail'); $('cfList').style.display = 'none'; det.style.display = ''; det.textContent = 'Loading…';
    ['cfBackBtn', 'cfJsonBtn', 'cfPdfBtn'].forEach(function (x) { $(x).style.display = ''; });
    var r1 = await supa.from('intentions').select('*').eq('id', id).maybeSingle();
    var r2 = await supa.from('permission_ledger').select('*').eq('intention_id', id).order('created_at', { ascending: true });
    var c = r1.data;
    if (!c) { det.textContent = 'This case file could not be loaded.'; return; }
    var chainEntries = r2.data || [];
    currentCase = { intention: c, ledger: chainEntries };
    var manage = '<div class="rep-sec" id="cfManage"><h4>Manage this case</h4>' +
      (renameAvailable ? '<label class="mf-l" for="cfName">Case name</label><div class="gf-row"><input id="cfName" maxlength="120" value="' + esc(c.title || '') + '" placeholder="' + esc(String(c.intention || '').slice(0, 60)) + '"><button class="btn ghost" id="cfRenameBtn" type="button">Save name</button></div><span class="gf-status" id="cfManageMsg" role="status"></span>' : '<p class="mf-note">Renaming needs the latest hardening.sql to be run once in Supabase.</p><span class="gf-status" id="cfManageMsg" role="status"></span>') +
      '<div class="gf-row" style="margin-top:10px"><button class="btn ghost" id="cfDeleteBtn" type="button">Delete this case</button></div></div>';
    var u = c.understanding || {}, rec = c.recommendation || {}, con = c.consequence || {}, out = c.outcome || {}, lr = c.learning || {};
    var second = '';
    if (c.team_id && c.user_id !== currentUser.id) {
      second = '<div class="rep-sec" id="cfSecond"><h4>Second approval</h4><p style="color:var(--ink-dim);font-size:0.84rem;line-height:1.55;">This case belongs to a team. If it is high risk and the team has two owners or approvers, a second person must approve before a real action runs. Your approval is recorded in the ledger under your name, lasts 30 minutes and can be revoked.</p>' +
        '<div class="gf-row"><select id="cfSecondKind" aria-label="What are you approving"><option value="email">Sending the email</option><option value="connector">Sending to a company system</option><option value="share">Sharing a read-only link</option><option value="research">Reading the supplied sources</option><option value="secops">Applying the security action</option></select>' +
        '<button class="btn primary" id="cfSecondBtn" type="button">I also approve this action</button></div><p id="cfSecondMsg" role="status" class="mf-note"></p></div>';
    }
    det.innerHTML = second + manage +
      sec('Intention', '<p>' + esc(c.intention) + '</p><p class="m" style="color:var(--ink-faint);font-size:0.75rem;">' + esc(c.domain || 'general') + ' &middot; ' + esc(c.status || '') + ' &middot; ' + esc(new Date(c.created_at).toLocaleString()) + '</p>') +
      sec('Understanding', p('Objective', u.objective) + p('Context', u.context) + p('Success looks like', u.outcome) + p('Timeline', u.timeline) + (u.risks && u.risks.length ? '<p><b>Risks:</b></p>' + list(u.risks) : '')) +
      sec('Recommendation', p('Recommendation', rec.headline) + p('Confidence', typeof rec.confidence === 'number' ? rec.confidence + '%' : '') + (rec.reasoning && rec.reasoning.length ? '<p><b>Reasoning:</b></p>' + list(rec.reasoning) : '')) +
      sec('Consequence and permission', p('Expected', con.expected) + p('Sharpest risk', con.risks) + p('Risk level', con.riskLevel) + p('Permission requested', con.permission)) +
      sec('What was done', (c.exec_log && c.exec_log.length) ? list(c.exec_log) : '<p>No execution recorded (rejected, stopped, or still in progress).</p>') +
      sec('Outcome', p('What happened', out.actual) + p('Succeeded', out.succeeded) + p('Unverified or failed', out.failed)) +
      sec('Learning', p('Pattern', lr.pattern) + p('Proposal', lr.proposal)) +
      sec('Approvals tied to this case (' + chainEntries.length + ')', chainEntries.length
        ? chainEntries.map(function (e) { return '<p>' + esc(new Date(e.created_at).toLocaleString()) + ' &middot; <b>' + esc(e.action) + '</b> at ' + esc(e.stage) + ' &middot; #' + esc(String(e.hash || '').slice(0, 10)) + '<br><span style="color:var(--ink-faint)">' + esc(e.permission || '') + '</span></p>'; }).join('')
        : '<p>No ledger entries found for this case.</p>');
  }
  $('casesBtn').addEventListener('click', function () { openModal('casesModal'); loadCases(); });
  $('cfCloseBtn').addEventListener('click', function () { closeModal('casesModal'); });
  $('cfBackBtn').addEventListener('click', loadCases);
  // Rename, and a two-step delete. A case that has approval records is part of the tamper-evident ledger,
  // and deleting it would change those records and break the chain, so it is refused with the reason.
  document.addEventListener('click', async function (e) {
    var id = e.target && e.target.id; if (!currentCase || !currentCase.intention) return;
    var msg = $('cfManageMsg'), cid = currentCase.intention.id;
    if (id === 'cfSecondBtn') {
      var W = { email: 'Approved sending the email (second approver)', connector: 'Approved sending to a company system: second approver', share: 'Approved sharing a read-only link to this case (second approver)', research: 'Approved research on supplied sources (second approver)', secops: 'Approved security action (second approver)' };
      var sm = $('cfSecondMsg'); e.target.disabled = true;
      try { await callFn('ledger', { action: 'granted', stage: 'Approval', intentionId: cid, permission: W[$('cfSecondKind').value] || W.email }); sm.textContent = 'Recorded. Your approval is valid for 30 minutes.'; }
      catch (err) { sm.textContent = 'Not recorded: ' + (err && err.message ? err.message : 'unknown error'); }
      e.target.disabled = false; return;
    }
    if (id === 'cfRenameBtn') {
      var name = $('cfName').value.trim().slice(0, 120);
      var r = await supa.from('intentions').update({ title: name || null }).eq('id', cid);
      msg.textContent = r.error ? 'Could not save the name. ' + (r.error.message || '') : 'Name saved.';
      if (!r.error) currentCase.intention.title = name || null;
    } else if (id === 'cfDeleteBtn') {
      var n = (currentCase.ledger || []).length;
      if (n) { msg.textContent = 'This case has ' + n + ' approval record(s). They are part of your tamper-evident ledger, and deleting the case would break the chain. To remove everything, use Erase my workspace in the Trust Kernel.'; return; }
      e.target.id = 'cfDeleteConfirmBtn'; e.target.textContent = 'Yes, delete this case for good';
    } else if (id === 'cfDeleteConfirmBtn') {
      var d = await supa.from('intentions').delete().eq('id', cid);
      if (d.error) { msg.textContent = 'Could not delete: ' + (d.error.message || 'unknown error'); e.target.id = 'cfDeleteBtn'; e.target.textContent = 'Delete this case'; return; }
      currentCase = null; loadCases();
    }
  });
  $('casesModal').addEventListener('click', function (e) { if (e.target.id === 'casesModal') closeModal('casesModal'); });
  $('cfJsonBtn').addEventListener('click', function () {
    if (!currentCase) return;
    downloadBlob('hybrid-octopus-case-' + String(currentCase.intention.id).slice(0, 8) + '.json', new Blob([JSON.stringify(currentCase, null, 2)], { type: 'application/json' }));
  });
  $('cfPdfBtn').addEventListener('click', async function () {
    if (!currentCase) return;
    try {
      await ensureJsPdfLoaded();
      var c = currentCase.intention, doc = new window.jspdf.jsPDF(), y = 18, W = 180;
      function line(txt, size, bold) {
        doc.setFontSize(size || 10); doc.setFont('helvetica', bold ? 'bold' : 'normal');
        doc.splitTextToSize(pdfSafe(txt), W).forEach(function (l) { if (y > 280) { doc.addPage(); y = 18; } doc.text(l, 14, y); y += (size || 10) * 0.5 + 2; });
      }
      line('Hybrid Octopus OS, Case File', 15, true); y += 2;
      line('Workspace: ' + (currentUser.email || 'private (no email)') + '   Generated: ' + new Date().toLocaleString(), 8);
      line('Text in scripts the PDF font cannot draw is shown as ?. Use the JSON export for the full text.', 8); y += 3;
      line('Intention', 11, true); line(c.intention); line((c.domain || 'general') + ' | ' + c.status + ' | ' + new Date(c.created_at).toLocaleString(), 8); y += 3;
      var u = c.understanding || {}, rec = c.recommendation || {}, con = c.consequence || {}, out = c.outcome || {}, lr = c.learning || {};
      line('Understanding', 11, true); ['objective', 'context', 'outcome', 'timeline'].forEach(function (k) { if (u[k]) line(k + ': ' + u[k]); }); y += 3;
      line('Recommendation', 11, true); line(rec.headline || ''); if (typeof rec.confidence === 'number') line('Confidence: ' + rec.confidence + '%'); (rec.reasoning || []).forEach(function (x) { line('- ' + x); }); y += 3;
      line('Consequence and permission', 11, true); ['expected', 'risks', 'riskLevel', 'permission'].forEach(function (k) { if (con[k]) line(k + ': ' + con[k]); }); y += 3;
      line('What was done', 11, true); (c.exec_log || []).forEach(function (x) { line('- ' + x); }); y += 3;
      line('Outcome', 11, true); ['actual', 'succeeded', 'failed'].forEach(function (k) { if (out[k]) line(k + ': ' + out[k]); }); y += 3;
      line('Learning', 11, true); if (lr.pattern) line(lr.pattern); if (lr.proposal) line(lr.proposal); y += 3;
      line('Approvals tied to this case', 11, true);
      currentCase.ledger.forEach(function (e) { line(new Date(e.created_at).toLocaleString() + ' | ' + e.action + ' at ' + e.stage + ' | #' + String(e.hash || '').slice(0, 12) + ' | ' + (e.permission || '')); });
      doc.save('hybrid-octopus-case-' + String(c.id).slice(0, 8) + '.pdf');
    } catch (e) { alert('Export failed: ' + (e && e.message ? e.message : 'unknown error')); }
  });

  // ---------------------------------------------------------------- command palette
  var voiceToggle = function () {};
  function clickId(id) { var el = $(id); if (el) el.click(); }
  function setLanguage(code) { var sel = $('languageSelect'); sel.value = code; sel.dispatchEvent(new Event('change', { bubbles: true })); }
  var COMMANDS = [
    { label: 'New intention', hint: 'start over', run: function () {
        if (typeof currentStage !== 'undefined' && currentStage > 0 && currentStage < 8 && !window.confirm('Leave the current intention? Anything not yet approved will not be saved to memory.')) return;
        var inp = $('intentionInput'); inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); goToStage(0); inp.focus(); } },
    { label: 'Open Command Center', hint: 'live stats', run: function () { clickId('ccBtn'); } },
    { label: 'Open Case files', hint: 'history and replay', run: function () { clickId('casesBtn'); } },
    { label: 'Open permission ledger', hint: 'Trust Kernel', run: function () { clickId('trustBtn'); } },
    { label: 'Verify ledger integrity', hint: 'recompute every hash', run: function () { clickId('trustBtn'); setTimeout(function () { clickId('verifyLedgerBtn'); }, 50); } },
    { label: 'Export ledger as CSV', hint: 'download', run: function () { clickId('exportCsvBtn'); } },
    { label: 'Export ledger as PDF report', hint: 'download', run: function () { clickId('exportPdfBtn'); } },
    { label: 'Private vault', hint: 'end-to-end encrypted notes', run: function () { clickId('vaultMenuBtn'); } },
    { label: 'Specialist tools', hint: 'read an image, review code', run: function () { clickId('specialistMenuBtn'); } },
    { label: 'Investor Proof Mode', hint: 'working, demo, future', run: function () { clickId('proofModeMenuBtn'); } },
    { label: 'Privacy and Security Center', hint: 'seven controls', run: function () { clickId('privacyMenuBtn'); } },
    { label: 'Open Memory', hint: 'what Octopus remembers', run: function () { clickId('memoryBtn'); } },
    { label: 'Open Team', hint: 'invite and roles', run: function () { clickId('teamBtn'); } },
    { label: 'My data and account', hint: 'export or delete', run: function () { clickId('accountBtn'); } },
    { label: 'Language: English', hint: 'en', run: function () { setLanguage('en'); } },
    { label: 'Language: French', hint: 'fr', run: function () { setLanguage('fr'); } },
    { label: 'Language: Spanish', hint: 'es', run: function () { setLanguage('es'); } },
    { label: 'Language: Portuguese', hint: 'pt', run: function () { setLanguage('pt'); } },
    { label: 'Language: Hindi', hint: 'hi', run: function () { setLanguage('hi'); } },
    { label: 'Dictate an intention (voice)', hint: 'microphone', run: function () { voiceToggle(); } },
  ];
  var palSel = 0, palItems = COMMANDS.slice();
  function renderPalette() {
    var q = $('paletteInput').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    palItems = COMMANDS.filter(function (c) { var t = (c.label + ' ' + c.hint).toLowerCase(); return q.every(function (w) { return t.indexOf(w) !== -1; }); });
    if (palSel >= palItems.length) palSel = Math.max(0, palItems.length - 1);
    $('paletteList').innerHTML = palItems.length ? palItems.map(function (c, i) {
      return '<div class="pal-item' + (i === palSel ? ' sel' : '') + '" role="option" data-i="' + i + '"><span>' + esc(c.label) + '</span><small>' + esc(c.hint) + '</small></div>';
    }).join('') : '<div class="cc-empty" style="padding:12px;">No matching command.</div>';
    $('paletteList').querySelectorAll('.pal-item').forEach(function (el) {
      el.addEventListener('click', function () { runPalette(Number(el.getAttribute('data-i'))); });
    });
  }
  function runPalette(i) { var c = palItems[i]; if (!c) return; closeModal('paletteModal'); setTimeout(function () { c.run(); }, 30); }
  function openPalette() {
    if (!signedIn()) return;
    palSel = 0; $('paletteInput').value = ''; renderPalette(); openModal('paletteModal'); setTimeout(function () { $('paletteInput').focus(); }, 20);
  }
  $('paletteBtn').addEventListener('click', openPalette);
  $('paletteModal').addEventListener('click', function (e) { if (e.target.id === 'paletteModal') closeModal('paletteModal'); });
  $('paletteInput').addEventListener('input', function () { palSel = 0; renderPalette(); });
  $('paletteInput').addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); palSel = Math.min(palItems.length - 1, palSel + 1); renderPalette(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); palSel = Math.max(0, palSel - 1); renderPalette(); }
    else if (e.key === 'Enter') { e.preventDefault(); runPalette(palSel); }
  });
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); if ($('paletteModal').classList.contains('open')) closeModal('paletteModal'); else openPalette(); }
  });

  // ---------------------------------------------------------------- voice input
  (function voice() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var input = $('intentionInput'), begin = $('beginBtn');
    if (!SR || !input || !begin) return;
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'mic-btn'; btn.id = 'micBtn'; btn.textContent = 'Speak';
    btn.title = 'Dictate your intention. Your browser sends the audio to its own speech service.';
    btn.setAttribute('aria-label', 'Dictate your intention by voice');
    begin.parentNode.insertBefore(btn, begin);
    var rec = null, live = false;
    var LANGS = { en: 'en-US', fr: 'fr-FR', es: 'es-ES', pt: 'pt-BR', hi: 'hi-IN' };
    function stop() { live = false; btn.classList.remove('live'); btn.textContent = 'Speak'; try { if (rec) rec.stop(); } catch (e) {} }
    voiceToggle = function () {
      if (live) { stop(); return; }
      rec = new SR(); rec.lang = LANGS[selectedLanguage] || 'en-US'; rec.interimResults = false; rec.maxAlternatives = 1;
      rec.onresult = function (ev) {
        var t = ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : '';
        if (t) { input.value = (input.value ? input.value + ' ' : '') + t.trim(); input.value = input.value.slice(0, input.maxLength > 0 ? input.maxLength : 220); input.dispatchEvent(new Event('input', { bubbles: true })); }
      };
      rec.onend = stop; rec.onerror = stop;
      try { rec.start(); live = true; btn.classList.add('live'); btn.textContent = 'Listening… (tap to stop)'; } catch (e) { stop(); }
    };
    btn.addEventListener('click', voiceToggle);
  })();

  // ---------------------------------------------------------------- offline banner
  function netState() { $('netBanner').style.display = navigator.onLine === false ? 'block' : 'none'; }
  window.addEventListener('online', netState); window.addEventListener('offline', netState); netState();

  // ---------------------------------------------------------------- modal focus handling
  (function modals() {
    var FOCUSABLE = 'button:not([disabled]),[href],input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';
    var lastFocus = null;
    document.querySelectorAll('.modal-overlay').forEach(function (m) {
      m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
      new MutationObserver(function () {
        if (m.classList.contains('open')) {
          lastFocus = document.activeElement;
          var f = m.querySelector('input,' + FOCUSABLE); if (f && !m.contains(document.activeElement)) setTimeout(function () { f.focus(); }, 30);
        } else if (lastFocus && document.body.contains(lastFocus) && !document.querySelector('.modal-overlay.open')) {
          try { lastFocus.focus(); } catch (e) {} lastFocus = null;
        }
      }).observe(m, { attributes: true, attributeFilter: ['class'] });
      m.addEventListener('keydown', function (e) {
        if (e.key !== 'Tab') return;
        var items = Array.prototype.filter.call(m.querySelectorAll(FOCUSABLE), function (el) { return el.offsetParent !== null; });
        if (!items.length) return;
        var first = items[0], lastEl = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastEl.focus(); }
        else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); first.focus(); }
      });
    });
  })();

  // ---------------------------------------------------------------- installable app
  if ('serviceWorker' in navigator && !navigator.webdriver && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); });
  }
})();
