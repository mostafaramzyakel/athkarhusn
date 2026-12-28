const CACHE_NAME = 'hisn-athkar-v4';
// Quran text and the recitation checker: kept across app updates, never cleaned up here
const QURAN_CACHE = 'hisn-quran-v1';
const keep = (name) => name === CACHE_NAME || name === QURAN_CACHE || name.startsWith('tilawa-models');
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/icon.svg',
  '/badge.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache API endpoints
  if (url.pathname.startsWith('/api/')) return;

  // Quran files are versioned, so the saved copy always wins. The large models are saved by the checker itself.
  if (url.pathname.startsWith('/quran/')) {
    if (url.pathname.endsWith('.onnx')) return;
    event.respondWith(
      caches.open(QURAN_CACHE).then((cache) => cache.match(url.pathname).then((hit) => hit || fetch(request).then((res) => {
        if (res.status === 200 && !(res.headers.get('content-type') || '').includes('text/html')) cache.put(url.pathname, res.clone());
        return res;
      })))
    );
    return;
  }

  // Network-first for HTML so updates show up quickly, but a slow network never leaves a blank screen:
  // after 2.5 seconds the saved copy opens and the new one is stored for the next time
  if (request.mode === 'navigate' || request.headers.get('accept')?.includes('text/html')) {
    const fresh = fetch(request).then((res) => {
      if (res.status === 200) {
        const clone = res.clone();
        return caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', clone)).catch(() => {}).then(() => res);
      }
      return res;
    });
    const saved = () => caches.match('/index.html');
    const slow = new Promise((resolve) => setTimeout(resolve, 2500)).then(saved);
    event.waitUntil(fresh.catch(() => {}));
    event.respondWith(Promise.race([fresh.catch(saved), slow.then((hit) => hit || fresh)]).then((res) => res || Response.error()));
    return;
  }

  // Stale-while-revalidate for static assets
  event.respondWith(
    caches.match(request).then((cached) => {
      const fetchPromise = fetch(request)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});

self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      data = { body: event.data.text() };
    }
  }

  const title = data.title || 'بكرة وأصيلا';
  const options = {
    body: data.body || 'وقت الأذكار — دقائق من السكينة والطمأنينة',
    icon: '/icon-192.png',
    badge: '/badge.png',
    tag: data.tag || 'athkar-reminder',
    renotify: true,
    dir: data.dir || 'rtl',
    lang: data.lang || 'ar',
    data: { url: data.url || '/' }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

/* The browser sometimes replaces a subscription on its own; tell the server so reminders keep coming */
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    const oldEndpoint = event.oldSubscription?.endpoint;
    let sub = event.newSubscription || await self.registration.pushManager.getSubscription();
    if (!sub) {
      const key = event.oldSubscription?.options?.applicationServerKey;
      if (!key) return; // the app itself re-subscribes the next time it is opened
      sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    }
    if (!oldEndpoint || sub.endpoint === oldEndpoint) return;
    await fetch('/api/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: sub, replaces: oldEndpoint })
    });
  })().catch(() => {}));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if ('focus' in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
