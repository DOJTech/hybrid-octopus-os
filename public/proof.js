'use strict';
(function () {
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function kpi(n, label) { return '<div class="kpi"><b>' + esc(Number(n).toLocaleString()) + '</b><span>' + esc(label) + '</span></div>'; }
  var st = document.getElementById('status');
  fetch('/.netlify/functions/metrics', { referrerPolicy: 'no-referrer' }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (x) {
    if (!x.ok) { st.textContent = (x.j && x.j.message) || 'Could not load the figures.'; return; }
    var d = x.j, c = d.counts;
    st.innerHTML = 'Measured ' + esc(new Date(d.asOf).toLocaleString()) + ' · database ' + (d.database ? '<span class="badge ok">reachable</span>' : '<span class="badge bad">not reachable</span>') + (d.cached ? ' · refreshed at most once a minute' : '');
    if (!c) { document.getElementById('usage').innerHTML = '<div class="box" style="grid-column:1/-1">' + esc((d.notes || [])[0] || 'Figures are not available yet.') + '</div>'; }
    else {
      var since = c.first_activity ? ' Since ' + new Date(c.first_activity).toLocaleDateString() + '.' : '';
      document.getElementById('usage').innerHTML = kpi(c.workspaces, 'workspaces created (' + c.workspaces_anonymous + ' anonymous, ' + c.workspaces_verified + ' with confirmed email)') + kpi(c.active_7d, 'workspaces active in the last 7 days') + kpi(c.intentions, 'intentions run.' + since) + kpi(c.intentions_completed, 'taken through to a recorded outcome') + kpi(c.reasoning_calls_7d, 'AI reasoning calls in the last 7 days') + kpi(c.goals_saved + c.lessons_saved, 'goals and lessons people chose to save');
      document.getElementById('control').innerHTML = kpi(c.approvals_granted, 'human approvals recorded') + kpi(c.denials, 'actions people denied') + kpi(c.emails_sent, 'real emails sent, each behind an approval') + kpi(c.links_shared, 'case links published, each behind an approval') + kpi(c.ledger_entries, 'entries in the tamper evident ledger');
    }
    var l = d.ledger;
    document.getElementById('ledger').innerHTML = l ? ('The server re-computed the SHA-256 hash of the ' + esc(l.entriesChecked.toLocaleString()) + ' most recent ledger entries across ' + esc(l.chains) + ' workspace chains and checked every entry points at the one before it.<br><br>' + (l.intact ? '<span class="badge ok">all intact</span> No altered or missing entries found in the sample.' : '<span class="badge bad">problem found</span> ' + esc(l.hashMismatches) + ' altered and ' + esc(l.brokenLinks) + ' broken links in the sample.') + '<br><span class="meta">Each person can also verify their own full chain, and keep a receipt, inside the app.</span>') : 'Ledger check is not available yet.';
    var tb = document.querySelector('#models tbody');
    tb.innerHTML = (d.models || []).filter(function (m) { return m.configured; }).map(function (m) { var h = m.health24h; return '<tr><td>' + esc(m.label) + '</td><td>' + esc(m.tier) + '</td><td>' + esc(m.where) + '</td><td>' + (h ? esc(h.attempts - h.failures) + ' of ' + esc(h.attempts) : 'no traffic') + '</td><td>' + (h ? esc(h.avgMs) + ' ms' : '-') + '</td></tr>'; }).join('') || '<tr><td colspan="5">No model configured.</td></tr>';
  }).catch(function () { st.textContent = 'Could not load the figures. Please try again.'; });
})();
