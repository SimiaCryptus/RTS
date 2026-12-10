/* Observatory Static PWA Service Worker */
const CACHE_SHELL = 'observatory-shell-v2';
const CACHE_DATA = 'observatory-data-v1';

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/catalog/observatory-catalog.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_SHELL).then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_SHELL && k !== CACHE_DATA).map((k) => caches.delete(k))
        )
      )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never intercept same-origin API reverse proxy requests or fall back to index.html for them
  if (url.origin === self.location.origin && url.pathname.startsWith('/proxy/')) {
    return;
  }

  // 1. Immutable hashed assets (/assets/*) & WASM: CacheFirst
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/assets/') || url.pathname.endsWith('.wasm'))
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_SHELL).then((c) => c.put(req, copy));
          }
          return res;
        });
      })
    );
    return;
  }

  // 2. Catalog & snapshots (/catalog/*, /snapshots/*): StaleWhileRevalidate
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/catalog/') || url.pathname.startsWith('/snapshots/'))
  ) {
    event.respondWith(
      caches.open(CACHE_DATA).then((cache) =>
        cache.match(req).then((cached) => {
          const networkPromise = fetch(req)
            .then((res) => {
              if (res.ok) cache.put(req, res.clone());
              return res;
            })
            .catch(() => cached);
          return cached || networkPromise;
        })
      )
    );
    return;
  }

  // 3. Navigation & public APIs: NetworkFirst with offline cache fallback
  if (req.mode === 'navigate' || url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_SHELL).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((c) => c || caches.match('/index.html')))
    );
  }
});
