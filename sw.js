const CACHE_NAME = 'nhat-tung-thien-tap-v1';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg'
];

self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      return cache.addAll(APP_SHELL);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.filter(function(k) { return k !== CACHE_NAME; })
            .map(function(k) { return caches.delete(k); })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', function(event) {
  const req = event.request;
  if (req.method !== 'GET') return;

  // Không cache trực tiếp Google Apps Script API ở tầng Service Worker (đã có localStorage)
  if (req.url.indexOf('script.google.com') !== -1 || req.url.indexOf('googleusercontent.com') !== -1) {
    return;
  }

  event.respondWith(
    caches.match(req).then(function(cached) {
      const fetchPromise = fetch(req).then(function(networkRes) {
        if (networkRes && networkRes.status === 200) {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then(function(cache) { cache.put(req, clone); });
        }
        return networkRes;
      }).catch(function() {
        return cached;
      });
      return cached || fetchPromise;
    })
  );
});
