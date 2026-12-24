// Red primero; la copia guardada solo se usa si no hay conexión.
const CACHE = 'cabras-25';
const FILES = ['/', '/app.js', '/game.js', '/qr.js', '/grito.mp3', '/style.css', '/icon-192.png', '/fonts/lilita-one-latin-400-normal.woff2', '/fonts/figtree-latin-wght-normal.woff2'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); });
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || Response.error())));
});
