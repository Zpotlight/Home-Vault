const CACHE='hv-v5';
const SHELL=['/index.html','/manifest.json','/icon-192.png','/icon-512.png','/vault-hero.png'];

self.addEventListener('install',e=>{
  e.waitUntil(
    caches.open(CACHE)
      .then(c=>c.addAll(SHELL))
      .then(()=>self.skipWaiting())
  );
});

self.addEventListener('activate',e=>{
  e.waitUntil(
    caches.keys()
      .then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k))))
      .then(()=>self.clients.claim())
  );
});

self.addEventListener('fetch',e=>{
  // Never intercept API calls - let them go straight to server
  if(e.request.url.includes('/api/')) return;

  // For navigation (page load) - cache-first with network fallback
  // This prevents hanging when network is slow
  if(e.request.mode==='navigate'){
    e.respondWith(
      caches.match('/index.html')
        .then(cached=>{
          // Return cache immediately, update in background
          const networkFetch=fetch(e.request)
            .then(r=>{
              if(r.ok) caches.open(CACHE).then(c=>c.put('/index.html',r.clone()));
              return r;
            }).catch(()=>cached);
          return cached||networkFetch;
        })
    );
    return;
  }

  // For static assets - cache-first
  e.respondWith(
    caches.match(e.request)
      .then(hit=>{
        if(hit) return hit;
        return fetch(e.request).then(r=>{
          if(r.ok&&e.request.method==='GET'){
            caches.open(CACHE).then(c=>c.put(e.request,r.clone()));
          }
          return r;
        });
      })
  );
});
