const CACHE = 'household-vault-v1';
const ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  'https://api.fontshare.com/v2/css?f[]=satoshi@300,400,500,700&display=swap',
  'https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&display=swap',
  'https://unpkg.com/lucide@latest/dist/umd/lucide.js'
];

// Install: cache core assets
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(cache => {
      // Cache local assets reliably; external fonts best-effort
      return cache.addAll(['/', '/index.html', '/manifest.json'])
        .then(() => cache.addAll(ASSETS.filter(a => a.startsWith('http'))).catch(() => {}));
    }).then(() => self.skipWaiting())
  );
});

// Activate: clear old caches
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Fetch: cache-first for local, network-first for external
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // Always network-first for navigations (so updates land immediately)
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then(res => { caches.open(CACHE).then(c => c.put(e.request, res.clone())); return res; })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Cache-first for everything else
  e.respondWith(
    caches.match(e.request).then(cached => {
      if (cached) return cached;
      return fetch(e.request).then(res => {
        if (res.ok && e.request.method === 'GET') {
          caches.open(CACHE).then(c => c.put(e.request, res.clone()));
        }
        return res;
      }).catch(() => new Response('Offline', { status: 503 }));
    })
  );
});
