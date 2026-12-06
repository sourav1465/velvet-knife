/* VELVET KNIFE — offline cache.
 * Bump CACHE when the shell changes: the old cache is dropped on activate.
 */
const CACHE = 'velvet-knife-v1';
const SHELL = [
  './',
  'index.html',
  'css/game.css',
  'js/core.js',
  'js/engine.js',
  'js/theme.js',
  'js/save.js',
  'js/audio.js',
  'js/input.js',
  'js/sight.js',
  'js/levels.js',
  'js/entities.js',
  'js/ai.js',
  'js/ui.js',
  'js/game.js',
  'manifest.webmanifest',
  'favicon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'assets/fonts/playfair-display-700.woff2',
  'assets/fonts/playfair-display-400-italic.woff2',
  'assets/fonts/ibm-plex-sans.woff2',
  'assets/fonts/ibm-plex-mono-500.woff2'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (!response || response.status !== 200 || response.type !== 'basic') return response;
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
        return response;
      });
    })
  );
});
