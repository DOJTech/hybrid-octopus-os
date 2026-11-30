'use strict';
// Investor Proof Mode and the Privacy and Security Center.
// Proof Mode is a plain, fixed list: every capability sits under exactly one of three labels,
// and each working item says how a person can check it. Nothing here is computed to look good.
// The Privacy Center reads this person's own account (sign-in type, role, ledger counts) where it can.
(function () {
  function $(id) { return document.getElementById(id); }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function openM(id) { $(id).classList.add('open'); }
  function closeM(id) { $(id).classList.remove('open'); }
  function click(id) { var b = $(id); if (b) b.click(); }

  var ITEMS = [
    { l: 'work', t: 'Understanding a goal', d: 'Restates the goal, lists what is known, unknown and assumed, asks questions and breaks it into tasks. Live model call, no canned answers.', v: 'Run any goal. The model name and a completeness check appear under the answer.' },
    { l: 'work', t: 'Choosing a model for each job, with fallback', d: 'A router picks a fast or deep model per task, tries the next model if one fails, and demotes a model that keeps failing. One model answers each request; they are not run side by side.', v: 'Each answer names the model, the reason and any fallback. The Live proof page shows measured attempts and speed per model.', href: 'proof.html', hl: 'Open Live proof' },
    { l: 'work', t: 'Decision support', d: 'A recommendation with reasoning, risks, alternatives, what is still missing and what to check before deciding, then a consequence preview and an option comparison.', v: 'Stage 3 and 4 of any run. Forecasts are labelled as estimates; nothing is promised.' },
    { l: 'work', t: 'Human approval the server enforces', d: 'An approval covers one action on one case, expires in 30 minutes, works once and can be revoked. The server refuses anything else.', v: 'Try to run an action twice, or after revoking: it is refused and recorded.', act: 'trustBtn', al: 'Open permission history' },
    { l: 'work', t: 'Tamper-evident record', d: 'Every approval and action is chained by SHA-256 to the one before it. Changing an old entry breaks the chain. It is not cryptographically signed.', v: 'Verify the chain in your browser, or download an evidence pack and verify it offline.', act: 'verify', al: 'Verify my ledger' },
    { l: 'work', t: 'Evidence you can check', d: 'Research reads only pages you supply. A quote counts as verified only when code finds it in the page text. Everything else is shown as unverified.', v: 'Run research on a page you choose and compare the quotes with the page.' },
    { l: 'work', t: 'Personal memory you control', d: 'Goals, projects, preferences, decisions, corrections and approved lessons. See why an item was used, correct it, keep the history, export or erase it. Same account only.', v: 'Open Memory and use the demonstration.', act: 'memoryBtn', al: 'Open Memory' },
    { l: 'work', t: 'Email after approval, and share links', d: 'An email sends only after a recorded approval. A shared case link shows a frozen summary, expires in 7 days and can be revoked. "Sent" means the email provider accepted it; inbox delivery is not verified.', v: 'Both appear in your permission history.' },
    { l: 'work', t: 'Two-factor sign-in', d: 'Turn on an authenticator app. After that the server refuses approvals and real actions unless the session has passed the code check. Withdrawing a share link never needs a code.', v: 'Open My data, then Two-factor sign-in. Needs a confirmed email and TOTP enabled by the operator in the auth settings.', act: 'accountBtn', al: 'Open My data' },
    { l: 'work', t: 'Two-person rule for high-risk team cases', d: 'Risk is set by code from the wording. On a team with two or more owners or approvers, a high-risk action also needs a different person\'s approval. Not tested with real separate accounts yet.', v: 'Open a team case as the second member and approve it in the case file.' },
    { l: 'work', t: 'Signed ledger checkpoints', d: 'The server signs the ledger head with its own Ed25519 key. The evidence pack checks the signature offline. It is vouched for by the operator, not by an outside witness. Works only when the operator has set a signing key.', v: 'Permission history, Sign a checkpoint, then download an evidence pack and open it.', act: 'trustBtn', al: 'Open permission history' },
    { l: 'work', t: 'Send an approved message to a company system', d: 'Only to destinations the operator connected (no typing an address). One approval, one message, signed so the receiving system can verify it. Delivery means the system accepted it. Appears only when a system is connected.', v: 'Action stage, Send one approved message. The send is in your ledger.' },
    { l: 'work', t: 'Take your context with you', d: 'Copy your approved context into any other AI tool, download an open file, or keep a backup encrypted in your browser with your passphrase. It moves a copy; it does not connect other tools live.', v: 'Memory, Take your context with you.', act: 'memoryBtn', al: 'Open Memory' },
    { l: 'work', t: 'Cost shown per answer when prices are set', d: 'Token counts come from the model provider. Money cost appears only when the operator enters their own prices; otherwise it says it is not estimated.', v: 'Line under each answer.' },
    { l: 'work', t: 'Private vault, end-to-end encrypted', d: 'Notes are locked in your browser with a key made from your passphrase, so the service and database host only hold scrambled text. A lost passphrase cannot be recovered. The AI never reads the vault unless you copy a note out.', v: 'Open the vault, save a note, then look at the saved row in the database: it is unreadable.', act: 'vaultMenuBtn', al: 'Open the vault' },
    { l: 'work', t: 'Specialist tools: read an image, review code', d: 'A vision model reads receipts, screenshots and documents; a code model reviews code, formulas and clauses. Both are switched on by the operator naming a model, are read-only, and every answer is marked not verified. With no vision model set, the tool says so and does not pretend.', v: 'Open Specialist tools: it reports plainly whether a model is switched on, and each answer names the model that gave it.', act: 'specialistMenuBtn', al: 'Open Specialist tools' },
    { l: 'demo', t: 'Security alert journey', d: 'The alert is simulated and labelled. The analysis, approval, ledger entry, checks and audit record are real.', v: 'Menu, then Security event, end to end.', href: '/?demo=security', hl: 'Run it' },
    { l: 'demo', t: 'Expense intelligence', d: 'Works on fictional sample data you can check by hand. Totals are computed by code; the AI only suggests possible reasons and is marked as unverified.', v: 'Menu, then Expense intelligence demo.', act: 'expenseMenuBtn', al: 'Open it' },
    { l: 'demo', t: 'Security action on a system', d: 'In the security demo only a sandbox record changes. For a real system, use the company-system connector above.', v: 'The run report says "sandbox".' },
    { l: 'demo', t: 'Team workspaces', d: 'Invites, roles and removal work, but this has not been tested with real separate accounts. Treat as experimental.', v: 'Open Team and try it with two accounts.' },
    { l: 'future', t: 'Specialist models proven on a live deployment', d: 'The router, the screens and the safeguards for vision and code models are built and tested against stand-ins. No vision or code model has been run through them with real keys yet.', v: 'Not done: needs the operator to name a model and run it.' },
    { l: 'future', t: 'Local and private AI', d: 'The router can use any self-hosted server that speaks the common chat format, set by configuration. It has not been tested against a real local model.', v: 'Not verified.' },
    { l: 'future', t: 'Cross-tool memory, live', d: 'You can copy or export your context into other tools, but they are not connected to your memory live, and they decide for themselves what to do with it.', v: 'Export and copy are available; a live connection is not built.' },
    { l: 'future', t: 'Independent witness for records', d: 'Records are hash-chained and can be signed by the operator, but no outside party witnesses or timestamps them.', v: 'Not available to check.' },
    { l: 'future', t: 'Native two-way integrations (CRM, ERP, finance)', d: 'The connector sends one signed message. Reading back from, or acting inside, specific business systems is not built.', v: 'Not available to check.' },
    { l: 'future', t: 'Robotics, smart glasses and specialised computing', d: 'Concept only. The permission model is designed to carry over; no hardware integration exists.', v: 'Not available to check.' },
    { l: 'future', t: 'Independent security test', d: 'The team has reviewed the system and run automated checks. An outside penetration test has not been done.', v: 'Not done.' },
  ];
  var LABEL = { work: 'Actually working and verifiable', demo: 'Demonstration only', future: 'Future development' };
  var filter = 'all';

  function renderProof() {
    var counts = { work: 0, demo: 0, future: 0 };
    ITEMS.forEach(function (i) { counts[i.l]++; });
    var tabs = '<div class="pm-tabs" role="tablist" aria-label="Filter by label">' + [['all', 'All', ITEMS.length], ['work', 'Working', counts.work], ['demo', 'Demonstration', counts.demo], ['future', 'Future', counts.future]].map(function (t) {
      return '<button type="button" role="tab" class="pm-tab" aria-selected="' + (filter === t[0]) + '" data-f="' + t[0] + '">' + t[1] + ' <span>' + t[2] + '</span></button>';
    }).join('') + '</div>';
    var list = ITEMS.filter(function (i) { return filter === 'all' || i.l === filter; }).map(function (i) {
      var action = i.href ? '<a class="btn ghost pm-act" href="' + esc(i.href) + '">' + esc(i.hl) + '</a>' : (i.act ? '<button type="button" class="btn ghost pm-act" data-act="' + esc(i.act) + '">' + esc(i.al) + '</button>' : '');
      return '<article class="pm-item pm-' + i.l + '"><span class="pm-badge">' + esc(LABEL[i.l]) + '</span><h4>' + esc(i.t) + '</h4><p>' + esc(i.d) + '</p><p class="pm-v"><b>Check it:</b> ' + esc(i.v) + '</p>' + action + '</article>';
    }).join('');
    $('pmBody').innerHTML =
      '<p class="pm-status"><b>Test status.</b> The product was built and tested against stand-in services. A check with the real keys, an outside security test and real-device testing are still to do. Anything marked "working" is working in the code and tests; confirm it live.</p>' + tabs + '<div class="pm-list">' + list + '</div>';
  }

  function dash(txt) { return '<span class="pc-live">' + txt + '</span>'; }
  async function liveFacts() {
    var f = { auth: 'Sign-in details unavailable right now.', role: 'Not on a team.', audit: 'Permission history unavailable right now.', perm: '' };
    try {
      if (typeof supa === 'undefined' || !supa) return f;
      var s = await supa.auth.getSession(); var u = s && s.data && s.data.session && s.data.session.user;
      if (u) f.auth = u.email ? 'You are signed in with a confirmed email (' + esc(u.email) + ').' : 'You are using an anonymous workspace tied to this browser. Add an email to keep access if you clear site data.';
      if (u) {
        var m = await supa.from('team_members').select('role').eq('user_id', u.id);
        if (m.data && m.data.length) f.role = 'On ' + m.data.length + ' team' + (m.data.length > 1 ? 's' : '') + ' as: ' + esc(m.data.map(function (x) { return x.role; }).join(', ')) + '.';
        var l = await supa.from('permission_ledger').select('action,stage').limit(1000);
        if (l.data) {
          var c = { granted: 0, denied: 0, revoked: 0 }; l.data.forEach(function (r) { if (c[r.action] != null) c[r.action]++; });
          f.audit = l.data.length + ' record' + (l.data.length === 1 ? '' : 's') + ' in your ledger.';
          f.perm = c.granted + ' granted, ' + c.denied + ' denied, ' + c.revoked + ' revoked or stopped.';
        }
      }
    } catch (e) {}
    return f;
  }

  async function renderPrivacy() {
    $('pcBody').innerHTML = '<p class="mf-note">Reading your account…</p>';
    var f = await liveFacts();
    var tls = location.protocol === 'https:' ? 'This page was delivered over HTTPS.' : 'This page is not on HTTPS, so it is not the production site.';
    var cards = [
      ['Permission-based access', 'Nothing important runs unless you approve that exact action. The approval is checked on the server, lasts 30 minutes, works once and is tied to one case.', f.perm || 'No approvals recorded yet.', '<button type="button" class="btn ghost pm-act" data-act="trustBtn">Open permission history</button>', 'The server decides, not the browser.'],
      ['Data minimization', 'The AI receives only the text needed for each step plus saved context you allowed. Expense rows are analysed and not stored. Network addresses are stored only as a salted hash and purged after 7 days. Model telemetry holds no prompts and no user id.', 'You can switch saved context off for a run in Memory.', '<button type="button" class="btn ghost pm-act" data-act="memoryBtn">Open Memory</button>', 'Text sent to the AI provider leaves our systems. Do not enter secrets or regulated data.'],
      ['Encryption', 'In transit: the site is served over HTTPS with HSTS, and its content policy only allows connections to this site and the database host. At rest: your data is held in the database provider\'s encrypted storage.', dash(tls), '', 'Encryption at rest is the provider\'s feature. Your Private vault and passphrase-encrypted memory backups are end-to-end encrypted: we cannot read them. Everything else you give the AI is readable by the service, because the AI has to read it to work.'],
      ['Secure authentication', 'Sign-in is handled by the database provider\'s auth service. Email confirmation is required before email, share links and teams.', dash(f.auth), '<button type="button" class="btn ghost pm-act" data-act="accountBtn">Set up two-factor</button>', 'Two-factor needs the operator to enable authenticator (TOTP) sign-in in the auth settings. Passkeys and SMS codes are not offered.'],
      ['Role-based permissions', 'On a team, roles decide who can view, approve or manage. Row-level security enforces it in the database itself, not only in the app.', dash(f.role), '', 'A high-risk team case needs a second owner or approver. Team workspaces stay experimental until tested with real separate accounts.'],
      ['Revocation of access', 'Revoke a live approval, withdraw a shared link, remove a team member, correct or erase memory, or erase the whole workspace. Revocations are recorded.', 'Each is one tap away.', '<button type="button" class="btn ghost pm-act" data-act="trustBtn">Revoke an approval</button> <button type="button" class="btn ghost pm-act" data-act="accountBtn">Links and my data</button>', 'A revoked approval is refused immediately. An email already sent cannot be recalled.'],
      ['Audit records', 'Every approval, denial, action and revocation is written by the server into a hash-chained ledger. The browser cannot write to it. You can verify it, export it, or download an evidence pack that verifies offline.', dash(f.audit), '<button type="button" class="btn ghost pm-act" data-act="verify">Verify my ledger</button>', 'Hash-chained; the operator can sign checkpoints. No outside witness.'],
    ];
    $('pcBody').innerHTML = '<p class="pm-status"><b>No absolute claims.</b> No system is immune to attack. This describes how the product is built and what it can show you about your own account. No independent penetration test has been done yet.</p><div class="pc-grid">' +
      cards.map(function (c) { return '<article class="pc-card"><h4>' + esc(c[0]) + '</h4><p>' + esc(c[1]) + '</p><p class="pc-now">' + (c[2].indexOf('<span') === 0 ? c[2] : esc(c[2])) + '</p>' + (c[3] ? '<div class="pc-acts">' + c[3] + '</div>' : '') + '<p class="pc-limit"><b>Limit:</b> ' + esc(c[4]) + '</p></article>'; }).join('') + '</div>';
  }

  function act(a) {
    closeM('proofModal'); closeM('privacyModal');
    if (a === 'verify') { click('trustBtn'); setTimeout(function () { click('verifyLedgerBtn'); }, 80); return; }
    if (a === 'accountBtn') { var d = $('accountBtn'); if (d) d.click(); return; }
    setTimeout(function () { click(a); }, 60);
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-f]'); if (t && t.classList.contains('pm-tab')) { filter = t.dataset.f; renderProof(); return; }
    var b = e.target.closest && e.target.closest('.pm-act[data-act]'); if (b) { act(b.dataset.act); return; }
    if (e.target.closest && e.target.closest('#proofModeMenuBtn')) { var dd = e.target.closest('details'); if (dd) dd.open = false; filter = 'all'; renderProof(); openM('proofModal'); }
    if (e.target.closest && e.target.closest('#privacyMenuBtn')) { var d2 = e.target.closest('details'); if (d2) d2.open = false; openM('privacyModal'); renderPrivacy(); }
    if (e.target.closest && (e.target.closest('#closeProofBtn') || e.target.closest('#closePrivacyBtn'))) { closeM('proofModal'); closeM('privacyModal'); }
  });
  window.HOS_proofItems = ITEMS;
})();
