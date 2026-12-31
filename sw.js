const CACHE_VERSION = 'zona-speed-v11';
const APP_CACHE = `${CACHE_VERSION}-app`;
const IMAGE_CACHE = `${CACHE_VERSION}-images`;
const EXTERNAL_CACHE = `${CACHE_VERSION}-external`;
const APP_FILES = [
  './',
  './index.html',
  './manifest.json',
  './assets/logo.png',
  './assets/logo-header.png',
  './assets/splash-runner.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/velocidad/velocidad-01.png',
  './assets/salto/salto-01.png',
  './assets/fondo/fondo-01.png',
  './assets/lanzamiento/lanzamiento-01.png',
  './assets/jabalinas/jabalinas-01.png',
  './assets/cronometros/cronometros-01.png',
  './assets/balas/balas-01.png'
];
const MAX_CACHED_IMAGES = 80;
const TAILWIND_CDN = 'https://cdn.tailwindcss.com/';

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(APP_CACHE)
      .then(cache => cache.addAll(APP_FILES))
      .then(() => caches.open(EXTERNAL_CACHE))
      .then(cache => fetch(new Request(TAILWIND_CDN, { mode: 'no-cors' }))
        .then(response => {
          if (response.ok || response.type === 'opaque') {
            return cache.put(TAILWIND_CDN, response);
          }
        })
        .catch(error => {
          console.warn('Tailwind CDN no disponible para caché offline durante la instalación.', error);
        }))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key.startsWith('zona-speed-') && ![
            APP_CACHE,
            IMAGE_CACHE,
            EXTERNAL_CACHE
          ].includes(key))
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

async function cacheImage(request) {
  const cache = await caches.open(IMAGE_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
    const keys = await cache.keys();
    if (keys.length > MAX_CACHED_IMAGES) {
      await cache.delete(keys[0]);
    }
  }
  return response;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    if (url.hostname === 'cdn.tailwindcss.com') {
      event.respondWith(
        fetch(request)
          .then(async response => {
            if (response.ok || response.type === 'opaque') {
              const cache = await caches.open(EXTERNAL_CACHE);
              await cache.put(TAILWIND_CDN, response.clone());
            }
            return response;
          })
          .catch(async error => {
            const cached = await caches.open(EXTERNAL_CACHE);
            const response = await cached.match(TAILWIND_CDN);
            if (response) return response;
            throw error;
          })
      );
    }
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            event.waitUntil(caches.open(APP_CACHE).then(cache => cache.put('./index.html', copy)));
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(APP_CACHE);
          return (await cache.match(request)) || cache.match('./index.html');
        })
    );
    return;
  }

  if (url.pathname.startsWith('/assets/') && request.destination === 'image') {
    event.respondWith(
      cacheImage(request).catch(async error => {
        const cached = await caches.match(request);
        if (cached) return cached;
        throw error;
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request))
  );
});
