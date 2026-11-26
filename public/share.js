'use strict';
// Read-only view of a shared case. The secret is in the URL fragment, so it
// is never sent to a web server as part of a page request or a referrer.
(function () {
  var root = document.getElementById('root');
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ul(a) { return a && a.length ? '<ul>' + a.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '<p class="meta">None listed.</p>'; }
  function fail(msg) { root.innerHTML = '<h1>Link not available</h1><p class="meta">' + esc(msg) + '</p>'; }
  var m = /[#&]t=([A-Za-z0-9_-]{20,64})/.exec(location.hash || '');
  if (!m) return fail('This link is incomplete.');
  fetch('/.netlify/functions/shared?t=' + encodeURIComponent(m[1]), { referrerPolicy: 'no-referrer' })
    .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
    .then(function (x) {
      if (!x.ok) return fail(x.j && x.j.message ? x.j.message : 'This link is not available.');
      var s = x.j.snapshot || {}, r = s.recommendation, c = s.consequence, cmp = s.comparison, h = '';
      h += '<div class="meta">Hybrid Octopus OS · shared, read only</div><h1>' + esc(x.j.title) + '</h1>';
      h += '<p class="meta">Question asked: ' + esc(s.question) + '</p>';
      h += '<div class="note">This is a frozen summary written by an AI system from what its owner told it. It is an estimate, not a fact, and nothing in it is certain. It expires on ' + esc(new Date(x.j.expiresAt).toLocaleDateString()) + ' and its owner can withdraw it at any time.</div>';
      if (r) { h += '<h3>Recommendation' + (r.confidence ? ' · confidence ' + esc(r.confidence) + '%, not certainty' : ' · computed from supplied data, not a prediction') + '</h3><p>' + esc(r.headline) + '</p><h3>Reasoning</h3>' + ul(r.reasoning) + '<h3>Evidence</h3>' + ul(r.evidence) + '<h3>Risks</h3>' + ul(r.risks) + '<h3>Alternatives considered</h3>' + ul(r.alternatives); }
      if (c) { h += '<h3>Before acting' + (c.riskLevel ? ' · risk ' + esc(c.riskLevel) : '') + '</h3><p>' + esc(c.expected) + '</p><p>' + esc(c.risks) + '</p>'; }
      if (cmp && cmp.options) {
        h += '<h3>Options compared · how solid the facts are: ' + esc(cmp.certainty) + '</h3>' + (cmp.tradeoff ? '<p>Core trade off: ' + esc(cmp.tradeoff) + '</p>' : '');
        cmp.options.forEach(function (o) { h += '<h3>' + esc(o.name) + (cmp.leading === o.name ? ' · currently favoured' : '') + '</h3><p>' + esc(o.summary) + '</p><p class="meta">Only works if</p>' + ul(o.assumptions) + '<p class="meta">For</p>' + ul(o.pros) + '<p class="meta">Against</p>' + ul(o.cons) + '<p class="meta">Undo: ' + esc(o.reversibility) + ' · Effort: ' + esc(o.effort) + ' · Confidence ' + esc(o.confidence) + '%</p>'; });
      }
      root.innerHTML = h;
    })
    .catch(function () { fail('Could not load this link. Please check your connection and try again.'); });
})();
