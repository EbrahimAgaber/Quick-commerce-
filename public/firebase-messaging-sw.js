/* eslint-disable no-restricted-globals */
/**
 * Quick E-Commerce — Unified PWA & FCM Web Push Service Worker
 *
 * 1. PWA App-Shell Caching & Offline Fallback (enables native Android/Desktop Install + fast mobile startup)
 * 2. Background FCM / Web Push Notifications with deep-link to `/?view=dashboard&orderId=<orderId>`
 */

const CACHE_PREFIX = 'quick-ecommerce-pwa';
const CACHE_NAME = `${CACHE_PREFIX}-v1`;

const PRECACHE_URLS = [
  '/',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/icons/badge-72.png',
];

const BYPASS_PATH_PREFIXES = ['/api/', '/__/', '/version.json'];

function buildOfflineHtmlResponse() {
  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <meta name="theme-color" content="#0B253F" />
  <title>غير متصل بالإنترنت | Quick E-Commerce</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #F8FAFC; color: #0F172A; font-family: system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif; padding: 24px; box-sizing: border-box; }
    .card { max-width: 380px; width: 100%; background: #fff; border: 1px solid #E2E8F0; border-radius: 20px; padding: 28px 24px; text-align: center; box-shadow: 0 12px 30px rgba(15,23,42,0.06); }
    .icon { width: 64px; height: 64px; border-radius: 16px; margin: 0 auto 16px; display: block; }
    h1 { font-size: 1.15rem; margin: 0 0 8px; }
    p { font-size: 0.9rem; color: #475569; margin: 0 0 20px; line-height: 1.6; }
    button { width: 100%; padding: 12px 16px; border: 0; border-radius: 12px; background: #0B253F; color: #fff; font-size: 0.95rem; font-weight: 700; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <img class="icon" src="/icons/icon-192.png" alt="Quick E-Commerce" />
    <h1>لا يوجد اتصال بالإنترنت حالياً</h1>
    <p>تحقق من اتصالك بالشبكة ثم أعد المحاولة لمتابعة التصفح وإدارة متجرك.</p>
    <button type="button" onclick="window.location.reload()">إعادة المحاولة</button>
  </div>
</body>
</html>`;

  return new Response(html, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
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

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Only handle same-origin requests; let Firebase, Maps, Payments, Analytics bypass SW completely
  if (url.origin !== self.location.origin) return;

  // Never intercept API calls, Firebase auth handlers, or version.json polling
  if (BYPASS_PATH_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    return;
  }

  // Never intercept service worker script updates themselves
  if (url.pathname === '/firebase-messaging-sw.js') {
    return;
  }

  // 1. Page navigations: Network-first for always-fresh deployments, cache fallback when offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(async () => {
          const cachedShell = await caches.match('/');
          return cachedShell || buildOfflineHtmlResponse();
        })
    );
    return;
  }

  // 2. Static assets (/assets/*, /icons/*, /manifest.json, images/css/js): Stale-while-revalidate
  const isStaticAsset =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.json' ||
    /\.(?:js|css|png|jpg|jpeg|webp|svg|woff2?)$/i.test(url.pathname);

  if (isStaticAsset) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              cache.put(request, response.clone()).catch(() => undefined);
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkPromise;
      })
    );
  }
});

// ============================================================
// FCM / Web Push Background Notification Handlers
// ============================================================

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    try {
      payload = { notification: { title: 'طلب جديد', body: event.data?.text() || '' } };
    } catch {
      payload = {};
    }
  }

  const notification = payload.notification || {};
  const data = payload.data || {};
  const orderId = data.orderId || '';
  const storeId = data.storeId || '';
  const title = notification.title || data.title || '🛍️ طلب جديد وارد الآن';
  const body =
    notification.body ||
    data.body ||
    (orderId ? `وصل طلب جديد برقم #${orderId}` : 'وصل طلب جديد إلى متجرك.');

  const targetUrl = orderId
    ? `/?view=dashboard&orderId=${encodeURIComponent(orderId)}${storeId ? `&storeId=${encodeURIComponent(storeId)}` : ''}`
    : '/?view=dashboard';

  const options = {
    body,
    icon: notification.icon || '/icons/icon-192.png',
    badge: '/icons/badge-72.png',
    dir: 'rtl',
    lang: 'ar',
    tag: orderId ? `order-${orderId}` : 'quick-order-alert',
    renotify: true,
    requireInteraction: true,
    vibrate: [200, 100, 200, 100, 300],
    data: {
      url: data.url || targetUrl,
      orderId,
      storeId,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl =
    data.url ||
    (data.orderId
      ? `/?view=dashboard&orderId=${encodeURIComponent(data.orderId)}`
      : '/?view=dashboard');

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({
            type: 'QUICK_ECOMMERCE_OPEN_ORDER',
            orderId: data.orderId || '',
            storeId: data.storeId || '',
            url: targetUrl,
          });
          if ('navigate' in client && typeof client.navigate === 'function') {
            return client.navigate(targetUrl).then(() => client.focus()).catch(() => client.focus());
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
