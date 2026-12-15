// Service worker: offline shell. Cache prefix mj2-. Bump VERSION when files change.
const VERSION = 'mj2-ui-1';
const CORE = ['./', './index.html', './manifest.json', './src/ui/app.js', './src/ui/ds/tokens.css', './src/ui/css/base.css', './src/ui/css/ds.css', './src/ui/css/shell.css', './src/ui/css/screens.css', './src/ui/css/scenes.css',
  './assets/brand/mark.svg', './assets/brand/favicon.svg', './assets/brand/fonts/archivo-latin-wdth-normal.woff2', './assets/brand/fonts/archivo-latin-ext-wdth-normal.woff2'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('mj2-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// Network first for code (so updates land), cache fallback offline; cache first for heavy assets.
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const heavy = /\/assets\/|\.woff2$|\.webp$|\.png$|\.mp3$/.test(u.pathname);
  e.respondWith(heavy
    ? caches.match(e.request).then((r) => r || fetch(e.request).then((res) => { const cp = res.clone(); if (res.ok) caches.open(VERSION).then((c) => c.put(e.request, cp)); return res; }))
    : fetch(e.request).then((res) => { const cp = res.clone(); if (res.ok) caches.open(VERSION).then((c) => c.put(e.request, cp)); return res; }).catch(() => caches.match(e.request)));
});
