'use strict';
// The octopus hub: eight arms, one per stage of the workflow. It is a live indicator, not decoration:
// the arm for the stage you are on lights up and carries a pulse, finished stages stay lit.
// It also adds a gentle pointer tilt to a few cards. Both respect "reduce motion".
(function () {
  var NS = 'http://www.w3.org/2000/svg';
  var NAMES = ['Intention', 'Understanding', 'Orchestration', 'Decision', 'Approval', 'Action', 'Verification', 'Learning'];
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var host = document.getElementById('octoHub');
  if (!host) return;
  var W = 800, H = 250, cx = 400, cy = 58;
  function el(n, a, kids) { var e = document.createElementNS(NS, n); Object.keys(a || {}).forEach(function (k) { e.setAttribute(k, a[k]); }); (kids || []).forEach(function (c) { e.appendChild(c); }); return e; }
  var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, 'class': 'hub-svg', focusable: 'false' });
  var defs = el('defs', {}, [
    el('radialGradient', { id: 'hubCore' }, [el('stop', { offset: '0', 'stop-color': '#7CF0D8' }), el('stop', { offset: '1', 'stop-color': '#12806C' })]),
    el('filter', { id: 'hubGlow', x: '-60%', y: '-60%', width: '220%', height: '220%' }, [el('feGaussianBlur', { stdDeviation: '4' })]),
  ]);
  svg.appendChild(defs);
  var arms = [], nodes = [], pulses = [];
  for (var i = 0; i < 8; i++) {
    var x = 60 + i * (680 / 7);
    var y = 178 + Math.abs(i - 3.5) * 5;
    var bend = (i - 3.5) * 46;
    var d = 'M' + cx + ',' + (cy + 20) + ' C' + (cx + bend * 0.6) + ',' + (cy + 105) + ' ' + (x - bend * 0.35) + ',' + (y - 70) + ' ' + x + ',' + (y - 12);
    var arm = el('path', { d: d, 'class': 'hub-arm', id: 'hubArm' + i, fill: 'none' });
    svg.appendChild(arm); arms.push(arm);
    var g = el('g', { 'class': 'hub-node', transform: 'translate(' + x + ',' + y + ')' });
    g.appendChild(el('circle', { r: 14, 'class': 'hub-ring' }));
    var num = el('text', { 'class': 'hub-num', 'text-anchor': 'middle', y: 4.5 }); num.textContent = String(i + 1); g.appendChild(num);
    var lab = el('text', { 'class': 'hub-lab', 'text-anchor': 'middle', y: 34 }); lab.textContent = NAMES[i]; g.appendChild(lab);
    svg.appendChild(g); nodes.push(g);
    if (!reduce) {
      var p = el('circle', { r: 3.2, 'class': 'hub-pulse' });
      var am = el('animateMotion', { dur: (3.2 + (i % 3) * 0.5) + 's', repeatCount: 'indefinite', begin: (i * 0.35) + 's' });
      am.appendChild(el('mpath', { href: '#hubArm' + i }));
      p.appendChild(am); svg.appendChild(p); pulses.push(p);
    }
  }
  svg.appendChild(el('circle', { cx: cx, cy: cy, r: 34, fill: '#2CCFB0', opacity: '.28', filter: 'url(#hubGlow)' }));
  svg.appendChild(el('circle', { cx: cx, cy: cy, r: 24, fill: 'url(#hubCore)', 'class': 'hub-core' }));
  svg.appendChild(el('circle', { cx: cx, cy: cy, r: 24, fill: 'none', stroke: 'rgba(255,255,255,.35)', 'stroke-width': 1 }));
  host.appendChild(svg);

  var lis = document.querySelectorAll('.flow8 li');
  function paint(n) {
    nodes.forEach(function (g, i) { g.setAttribute('class', 'hub-node' + (i < n ? ' done' : i === n ? ' active' : '')); arms[i].setAttribute('class', 'hub-arm' + (i < n ? ' done' : i === n ? ' active' : '')); if (pulses[i]) pulses[i].setAttribute('class', 'hub-pulse' + (i <= n ? ' on' : '')); });
    lis.forEach(function (li, i) { li.classList.toggle('done', i < n); li.classList.toggle('active', i === n); });
    host.setAttribute('data-stage', String(n));
  }
  function current() { var v = document.querySelector('.stage.visible'); var n = v ? Number(v.getAttribute('data-stage')) : 0; return n > 7 ? 7 : (n || 0); }
  paint(current());
  var mo = new MutationObserver(function () { paint(current()); });
  document.querySelectorAll('.stage').forEach(function (s) { mo.observe(s, { attributes: true, attributeFilter: ['class'] }); });

  if (!reduce && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.addEventListener('pointermove', function (e) {
      var c = e.target.closest && e.target.closest('.path-card,.pillar,.pm-item,.pc-card');
      if (!c) return;
      var r = c.getBoundingClientRect(); var px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
      c.style.transform = 'perspective(900px) rotateX(' + (-py * 5).toFixed(2) + 'deg) rotateY(' + (px * 6).toFixed(2) + 'deg) translateZ(0)';
      c.style.setProperty('--lx', ((px + 0.5) * 100).toFixed(0) + '%'); c.style.setProperty('--ly', ((py + 0.5) * 100).toFixed(0) + '%');
    }, { passive: true });
    document.addEventListener('pointerout', function (e) { var c = e.target.closest && e.target.closest('.path-card,.pillar,.pm-item,.pc-card'); if (c && !c.contains(e.relatedTarget)) c.style.transform = ''; }, { passive: true });
  }
})();
