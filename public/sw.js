const C='octo-v1';
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(['/','/app.js'])).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(clients.claim()));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/s/')||u.pathname.endsWith('/pdf'))return;
 e.respondWith(fetch(e.request).then(r=>{if(r.ok&&['/','/app.js','/api/state','/api/ledger'].includes(u.pathname))caches.open(C).then(c=>c.put(e.request,r.clone()));return r}).catch(()=>caches.match(e.request).then(r=>r||new Response('{"error":"Offline and not cached yet."}',{status:503,headers:{'content-type':'application/json'}}))))});
