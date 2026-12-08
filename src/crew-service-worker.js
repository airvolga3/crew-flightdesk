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

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const client = windows.find(window => window.url.startsWith(self.registration.scope));
    if (client) {
      await client.focus();
      client.postMessage({ type: 'crew-open-notifications' });
    } else await self.clients.openWindow(new URL('./index.html?notifications=1', self.registration.scope).href);
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type !== 'crew-test-watch' || !event.source?.url.startsWith(self.registration.scope)) return;
  const ready = new Promise(resolve => setTimeout(resolve, 10000));
  event.waitUntil(ready.then(() => self.registration.showNotification('Crew Flightdesk · тест', {
    body: 'Проверка уведомлений на Apple Watch.',
    icon: './icon-192.png',
    tag: 'crew-flightdesk-watch-test',
  })));
});
