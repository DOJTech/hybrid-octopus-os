'use strict';
// Service worker: lets the app install to a phone or desktop and open the
// shell offline. Pages and scripts are fetched network first, so a new
// deploy always shows up immediately; the cache is only the fallback.
// Server functions and Supabase are never cached.
var V = 'hos-v27';
var SHELL = ['/', '/index.html', '/app.css', '/ui.css', '/brand.css', '/app.js', '/features.js', '/v7.js', '/evidence.js', '/home.js', '/memory2.js', '/expense.js', '/trustcenter.js', '/mfa.js', '/connector.js', '/portable.js', '/hub.js', '/specialist.js', '/vault.js', '/img/octopus-wide.webp', '/img/octopus-portrait.webp', '/secops.js', '/pages.css', '/vendor/supabase.js', '/vendor/jspdf.umd.min.js', '/favicon.svg', '/manifest.webmanifest'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return Promise.all(SHELL.map(function (u) { return c.add(u).catch(function () {}); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) { return Promise.all(keys.filter(function (k) { return k !== V; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.indexOf('/.netlify/') === 0) return;
  var heavy = url.pathname.indexOf('/fonts/') === 0 || url.pathname.indexOf('/vendor/') === 0;
  if (heavy) {
    e.respondWith(caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) { if (res.ok) { var copy = res.clone(); caches.open(V).then(function (c) { c.put(req, copy); }); } return res; });
    }));
    return;
  }
  e.respondWith(fetch(req).then(function (res) {
    if (res.ok && res.type === 'basic') { var copy = res.clone(); caches.open(V).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () { return caches.match(req).then(function (hit) { return hit || caches.match('/index.html'); }); }));
});
