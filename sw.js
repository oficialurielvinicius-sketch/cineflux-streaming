/**
 * CINEFLUX Mobile PWA Service Worker
 * Enables native "Add to Home Screen / Install App" on Android & iOS
 * while keeping API sync and catalog always fresh (network-first).
 */
const CACHE_NAME = 'cineflux-app-v2026-08-uploadguard';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Never cache live SSE streams, sync API calls, or video streams
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/')) return;
  if (event.request.method !== 'GET') return;

  const isCodeOrDoc =
    event.request.mode === 'navigate' ||
    /\.(html|js|css)(\?|$)/i.test(url.pathname) ||
    url.pathname === '/' ||
    url.pathname === '/app' ||
    url.pathname === '/instalar';

  event.respondWith(
    fetch(event.request, isCodeOrDoc ? { cache: 'no-store' } : undefined)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
