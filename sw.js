// Menajer: eski sürümün önbelleğini temizler ve kendini kaldırır. Oyun artık v2/ adresinde.
// 'menajer-kayit' ve 'menajer-kayit-yedek' v2'nin kayıt yedekleridir: silinmez.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('menajer-') && !k.startsWith('menajer-kayit')).map(k => caches.delete(k))))
    .then(() => self.registration.unregister())
    .then(() => self.clients.matchAll({ type: 'window' }))
    .then(cs => cs.forEach(c => { if (!new URL(c.url).pathname.includes('/v2/')) c.navigate(c.url); })));
});
