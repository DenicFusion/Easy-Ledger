const CACHE = 'easy-ledger-v3';
const CORE = ['/', '/index.html', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];

const notify = () => self.clients.matchAll({ type: 'window' }).then(cs => cs.forEach(c => c.postMessage({ type: 'update-ready' })));

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    const old = keys.filter(k => k !== CACHE);
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
    if (old.length) notify();   // a new service worker replaced an older one
  })());
});

// Open the saved copy first (fast, works offline), then check the network in the background.
// If the page itself changed on the server, save the new copy and tell the open app.
async function refresh(cache, req, hit, isPage) {
  const res = await fetch(req);
  if (res && (res.ok || res.type === 'opaque')) {
    if (isPage && hit && res.ok) {
      const [a, b] = await Promise.all([hit.clone().text(), res.clone().text()]);
      if (a !== b) { await cache.put(req, res.clone()); notify(); }
    } else {
      await cache.put(req, res.clone());
    }
  }
  return res;
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const isPage = url.origin === location.origin &&
    (e.request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html');
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request);
    const net = refresh(cache, e.request, hit, isPage);
    e.waitUntil(net.catch(() => {}));
    if (hit) return hit;
    try { return await net; }
    catch (err) { return (e.request.mode === 'navigate' && await cache.match('/index.html')) || Response.error(); }
  })());
});
