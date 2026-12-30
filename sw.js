// Utilisation hors ligne : le réseau d'abord (pour recevoir les mises à jour), la copie locale sinon.
const CACHE = 'vfc-6';
const FICHIERS = ['./', 'index.html', 'style.css', 'manifest.json', 'vendor/chart.umd.js', 'icones/icone-180.png', 'icones/icone-512.png',
  ...['app', 'outils', 'hrv', 'readiness', 'ble', 'demo', 'db', 'echanges', 'import', 'liaison', 'mail', 'direct', 'veille', 'formulaires', 'ecran-mesure', 'ecran-tableau', 'ecran-respirer', 'ecran-historique', 'ecran-plus'].map((f) => `js/${f}.js`)];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('vfc-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const r = await fetch(e.request, { signal: AbortSignal.timeout(4000) });
      if (r.ok) c.put(e.request, r.clone());
      return r;
    } catch { return (await c.match(e.request, { ignoreSearch: true })) ?? Response.error(); }
  })());
});
