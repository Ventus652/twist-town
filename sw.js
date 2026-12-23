/* L'appli s'ouvre tout de suite et garde les affiches, même quand le PC dort. */
const COQUE = 'coque-1', IMAGES = 'affiches-1';
const FICHIERS = ['./', 'style.css', 'app.js', 'baloo.woff2', 'app.webmanifest', 'icone-192.png'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(COQUE).then((c) => c.addAll(FICHIERS))) });
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n !== COQUE && n !== IMAGES) await caches.delete(n);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.pathname.startsWith('/m/affiche/')) {
    const nom = 'https://affiches.local' + u.pathname;
    e.respondWith((async () => {
      const c = await caches.open(IMAGES), deja = await c.match(nom);
      if (deja) return deja;
      const r = await fetch(u.href, { mode: 'cors', credentials: 'omit' });
      if (r.ok) c.put(nom, r.clone());
      return r;
    })());
  } else if (u.origin === location.origin && !u.pathname.startsWith('/api/') && !u.pathname.startsWith('/m/')) {
    e.respondWith((async () => {
      const c = await caches.open(COQUE);
      try {
        const r = await fetch(e.request, { signal: AbortSignal.timeout(3500) });
        if (r.ok) c.put(e.request.mode === 'navigate' ? './' : e.request, r.clone());
        return r;
      } catch { return (await c.match(e.request.mode === 'navigate' ? './' : e.request)) ?? Response.error() }
    })());
  }
});
