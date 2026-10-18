'use strict';
// Animated network background: drifting nodes joined by faint lines, with
// a soft pulse. Pure decoration. It pauses when the tab is hidden, scales
// down on phones, and is skipped entirely for people who ask their device
// for reduced motion.
(function () {
  var c = document.getElementById('bgCanvas');
  if (!c || !c.getContext) return;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var ctx = c.getContext('2d');
  var w = 0, h = 0, dpr = Math.min(window.devicePixelRatio || 1, 1.5), nodes = [], raf = 0;
  function size() {
    w = window.innerWidth; h = window.innerHeight;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var n = Math.max(24, Math.min(70, Math.round(w * h / 22000)));
    nodes = [];
    for (var i = 0; i < n; i++) {
      nodes.push({ x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - 0.5) * 0.28, vy: (Math.random() - 0.5) * 0.28, r: 1 + Math.random() * 1.6, p: Math.random() * 6.28 });
    }
  }
  var LINK = 150;
  function frame(t) {
    ctx.clearRect(0, 0, w, h);
    var i, j, a, b, dx, dy, d, al;
    for (i = 0; i < nodes.length; i++) {
      a = nodes[i];
      if (!reduce) { a.x += a.vx; a.y += a.vy; if (a.x < -10) a.x = w + 10; if (a.x > w + 10) a.x = -10; if (a.y < -10) a.y = h + 10; if (a.y > h + 10) a.y = -10; }
      for (j = i + 1; j < nodes.length; j++) {
        b = nodes[j]; dx = a.x - b.x; dy = a.y - b.y; d = dx * dx + dy * dy;
        if (d < LINK * LINK) {
          al = (1 - Math.sqrt(d) / LINK) * 0.35;
          ctx.strokeStyle = 'rgba(34,211,238,' + al.toFixed(3) + ')';
          ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
    }
    for (i = 0; i < nodes.length; i++) {
      a = nodes[i];
      var pulse = 0.55 + 0.45 * Math.sin(t / 900 + a.p);
      ctx.fillStyle = (i % 7 === 0 ? 'rgba(139,92,246,' : 'rgba(34,211,238,') + (0.35 + 0.5 * pulse).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(a.x, a.y, a.r + pulse * 0.6, 0, 6.283); ctx.fill();
    }
    if (!reduce) raf = requestAnimationFrame(frame);
  }
  function start() { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); }
  size(); start();
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { size(); start(); }, 150); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) cancelAnimationFrame(raf); else start(); });
})();
