// =====================================================================
// AgriConnect — sw.js (Service Worker PWA minimal)
// Rend le site installable sur mobile (Android / iOS) avec cache léger
// des ressources statiques (stratégie réseau d'abord, repli cache).
// Les appels Supabase (API/auth/storage) ne sont jamais mis en cache.
// =====================================================================

const CACHE = 'agriconnect-v1';
const BASE_ASSETS = [
  './',
  './index.html',
  './catalogue.html',
  './connexion.html',
  './manifest.webmanifest',
  './css/charte.css',
  './css/commun.css',
  './css/catalogue.css',
  './img/logo-picto.svg',
  './img/icone-192.png',
  './img/icone-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(BASE_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(cles.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Network-first : toujours à jour en ligne, repli sur le cache si hors connexion
  e.respondWith(
    fetch(req)
      .then((rep) => {
        if (rep && rep.status === 200 && rep.type === 'basic') {
          const copie = rep.clone();
          caches.open(CACHE).then((c) => c.put(req, copie)).catch(() => {});
        }
        return rep;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
  );
});
