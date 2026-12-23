import { getAdminAuth, getAdminFirestore } from '../../_firebaseAdmin.js';
import { handleCors, evaluateRateLimit, setRateLimitHeaders, getClientIp } from '../../_security.js';
import { processNotificationJob, NotificationChannel } from '../../_notificationEngine.js';

const VALID_CHANNELS: NotificationChannel[] = ['push', 'email', 'telegram', 'webhook'];

export default async function handler(req: any, res: any) {
  if (!handleCors(req, res)) {
    if (res.writableEnded || res.headersSent || (res as any)._corsPreflightHandled) return;
    return res.status(403).json({ error: 'Origin not allowed.', success: false });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed. Use POST.', success: false });
  }

  const clientIp = getClientIp(req);
  const rateLimit = await evaluateRateLimit(`notif_test_${clientIp}`, 10, 10 * 60 * 1000);
  setRateLimitHeaders(res, rateLimit);
  if (!rateLimit.allowed) {
    return res.status(429).json({ error: 'لقد تجاوزت الحد المسموح للإشعارات التجريبية. يرجى الانتظار قليلاً.', success: false });
  }

  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Merchant authentication required.', success: false });
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  let uid = '';
  try {
    const decoded = await getAdminAuth().verifyIdToken(idToken);
    uid = decoded.uid;
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token.', success: false });
  }

  const { storeId, channels } = req.body || {};
  const cleanStoreId = String(storeId || '').trim();
  if (!cleanStoreId) {
    return res.status(400).json({ error: 'storeId is required.', success: false });
  }

  const onlyChannels = Array.isArray(channels)
    ? (channels.filter((c: any) => VALID_CHANNELS.includes(c)) as NotificationChannel[])
    : undefined;

  try {
    const db = getAdminFirestore();
    const storeSnap = await db.collection('stores').doc(cleanStoreId).get();
    if (!storeSnap.exists) {
      return res.status(404).json({ error: 'Store not found.', success: false });
    }
    const storeData = storeSnap.data() || {};
    if (storeData.ownerId !== uid) {
      return res.status(403).json({ error: 'Forbidden: you do not own this store.', success: false });
    }

    const testOrderId = `TEST-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const summary = await processNotificationJob({
      storeId: cleanStoreId,
      orderId: testOrderId,
      eventType: 'test.notification',
      order: {
        id: testOrderId,
        storeId: cleanStoreId,
        timestamp: new Date().toISOString(),
        customerName: 'فهد الناصر (طلب تجريبي)',
        customerPhone: '966501234567',
        city: storeData.settings?.city || 'الرياض',
        deliveryAddress: 'حي الصحافة — إشعار تجريبي',
        paymentMethod: 'cod',
        itemsSummary: '1x منتج تجريبي للاختبار',
        items: [{ productId: 'prod_test', name: 'منتج تجريبي للاختبار', price: 150, quantity: 1 }],
        subtotal: 150,
        shippingFee: 0,
        grandTotal: 150,
        status: 'Received',
      },
      settings: storeData.settings || {},
      onlyChannels: onlyChannels && onlyChannels.length > 0 ? onlyChannels : undefined,
    });

    return res.status(200).json({
      success: summary.anySent,
      ok: summary.anySent,
      results: summary.channels,
      errors: summary.errors,
    });
  } catch (err: any) {
    console.error('[notifications/test] Error:', err);
    return res.status(500).json({
      ok: false,
      success: false,
      error: err?.message || 'Failed to dispatch test notification.',
    });
  }
}
