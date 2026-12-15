// Menajer — uygulama kabuğu önbelleği. Kod ve veri her zaman önce ağdan denenir; çevrimdışıyken önbellekten açılır.
const CACHE = 'mj2-v1';
const SHELL = ['./', './index.html', './manifest.json', './css/app.css', './icons/icon-192.png',
  './js/engine.js', './js/colors.js', './js/db.js', './js/worldgen.js', './js/game.js', './js/world.js', './js/transfer.js', './js/staff.js', './js/training.js', './js/indtrain.js', './js/press.js', './js/stadium.js', './js/crowd.js', './js/ui.js', './js/ui-select.js', './js/ui-squad.js', './js/ptalk.js', './js/ui-train.js', './js/ui-tactics.js', './js/ui-world.js', './js/ui-search.js', './js/ui-staff.js', './js/ui-match.js', './js/ui-start.js', './js/ui-press.js', './js/ui-deal.js', './js/ui-news.js', './js/ui-compare.js', './js/contract.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('mj2-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(new Request(e.request, { cache: 'no-cache' })).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request).then(m => m || caches.match('./index.html'))));
});
