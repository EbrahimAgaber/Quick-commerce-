/* eslint-disable no-restricted-globals */
/**
 * Quick E-Commerce — FCM Web Push Background Service Worker
 *
 * Handles background push notifications (FCM / Web Push standard payloads)
 * and deep-links directly to `/?view=dashboard&orderId=<orderId>` on click.
 */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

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
    icon: notification.icon || '/og-image.jpg',
    badge: '/og-image.jpg',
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
