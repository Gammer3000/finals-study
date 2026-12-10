// Finals Study service worker: precache app shell, offline-first for app files.
const CACHE = 'fs-2.2.0-0e56592ff7';
const FILES = ["./","./aphg/q101.webp","./aphg/q103.webp","./aphg/q105.webp","./aphg/q107.webp","./aphg/q11.webp","./aphg/q111.webp","./aphg/q118.webp","./aphg/q120.webp","./aphg/q121.webp","./aphg/q122.webp","./aphg/q123.webp","./aphg/q128.webp","./aphg/q129.webp","./aphg/q13.webp","./aphg/q130.webp","./aphg/q134.webp","./aphg/q135.webp","./aphg/q136.webp","./aphg/q16.webp","./aphg/q18.webp","./aphg/q20.webp","./aphg/q21.webp","./aphg/q23.webp","./aphg/q3.webp","./aphg/q35.webp","./aphg/q37.webp","./aphg/q40.webp","./aphg/q43.webp","./aphg/q44.webp","./aphg/q45.webp","./aphg/q47.webp","./aphg/q48.webp","./aphg/q55.webp","./aphg/q57.webp","./aphg/q6.webp","./aphg/q60.webp","./aphg/q62.webp","./aphg/q66.webp","./aphg/q71.webp","./aphg/q78.webp","./aphg/q81.webp","./aphg/q82.webp","./aphg/q87.webp","./aphg/q89.webp","./aphg/q91.webp","./aphg/q93.webp","./aphg/q94.webp","./aphg/q95.webp","./aphg/q96.webp","./aphg/q97.webp","./aphg/q98.webp","./assets/chunk-4BOBZ47E.js","./assets/chunk-DY6CHWYP.js","./assets/fraunces-latin-opsz-normal-5YJQ66G4.woff2","./assets/fraunces-latin-wght-italic-BKRU3QEO.woff2","./assets/inter-latin-wght-normal-NRMW37G5.woff2","./assets/main-BEENYBHV.css","./assets/main-ILNPCTET.js","./icons/apple-touch-icon.png","./icons/favicon-32.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable-512.png","./manifest.webmanifest","./pdf.worker.min.mjs","./index.html"];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('fs-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    // Network first for the page so updates arrive; fall back to cached shell offline.
    e.respondWith(fetch(req).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put('./index.html', copy)); return r; }).catch(() => caches.match('./index.html').then((r) => r || caches.match('./'))));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return r;
  })));
});
