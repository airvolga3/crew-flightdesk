const prefix = 'demo707-shell:' + new URL(self.registration.scope).pathname + ':';
const name = prefix + '__CREW_BUILD_ID__';
const shell = ['./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(name).then(cache => cache.addAll(shell)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(prefix) && key !== name)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  if (request.mode === 'navigate') {
    event.respondWith(caches.open(name).then(async cache => {
      const index = await cache.match('./index.html');
      if (index) return index;
      return fetch(request);
    }));
  } else {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request)));
  }
});
