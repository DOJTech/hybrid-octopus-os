'use strict';
// Homepage path A: take the visitor straight to the working prototype input.
document.addEventListener('DOMContentLoaded', function () {
  var a = document.getElementById('pathProto');
  if (!a) return;
  a.addEventListener('click', function (e) {
    e.preventDefault();
    var t = document.getElementById('intentionInput');
    if (!t) return;
    t.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    t.focus({ preventScroll: true });
  });
});
