import { getAdminFirestore } from '../_firebaseAdmin.js';
import { handleCors } from '../_security.js';
import { releaseOrderStock } from '../_stockManager.js';

export default async function handler(req: any, res: any) {
  if (!handleCors(req, res, { allowServerToServer: true })) {
    if (res.writableEnded || res.headersSent || (res as any)._corsPreflightHandled) return;
    return res.status(403).json({ error: 'Origin not allowed.', success: false });
  }

  // Allow GET or POST for flexible cron trigger
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed.', success: false });
  }

  // 1. Authenticate cron trigger using CRON_SECRET header or query
  const configuredCronSecret = process.env.CRON_SECRET || '';
  const incomingCronSecret =
    req.headers?.['x-cron-secret'] ||
    (req.headers?.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice('Bearer '.length).trim()
      : '');

  if (!configuredCronSecret || incomingCronSecret !== configuredCronSecret) {
    return res.status(401).json({ error: 'Unauthorized cron invocation.', success: false });
  }

  const expiryMinutes = Number(process.env.ORDER_EXPIRY_MINUTES) || 30;
  const expiryCutoffTime = new Date(Date.now() - expiryMinutes * 60 * 1000).toISOString();

  const db = getAdminFirestore();
  const maxBatchSize = Math.min(500, Math.max(10, Number(process.env.EXPIRED_ORDERS_BATCH_LIMIT) || 200));

  try {
    // Indexed collectionGroup query: scans ONLY unpaid 'Pending Payment' orders older than cutoff
    // Requires COLLECTION_GROUP composite index on orders (status ASC, timestamp ASC) in firestore.indexes.json
    const pendingOrdersSnap = await db
      .collectionGroup('orders')
      .where('status', '==', 'Pending Payment')
      .where('timestamp', '<=', expiryCutoffTime)
      .limit(maxBatchSize)
      .get();

    const expiredOrdersSummary: { storeId: string; orderId: string; status: string }[] = [];

    for (const orderDoc of pendingOrdersSnap.docs) {
      const orderData = orderDoc.data() || {};
      const parentStoreRef = orderDoc.ref.parent.parent;
      const storeId = orderData.storeId || parentStoreRef?.id || '';
      if (!storeId) continue;

      const isOnlinePayment = ['card', 'apple_pay', 'stc_pay'].includes(orderData.paymentMethod);
      const isNotPaid = orderData.status !== 'Paid' && orderData.paymentStatus !== 'paid';

      if (isOnlinePayment && isNotPaid && !orderData.stockReleased) {
        const orderId = orderDoc.id;
        const nowIso = new Date().toISOString();

        // Mark expired and release stock idempotently
        await releaseOrderStock(storeId, orderId, 'order_expired_unpaid');

        await orderDoc.ref.update({
          status: 'Expired',
          paymentStatus: 'expired',
          trackingNotes: `تم إلغاء الطلب تلقائياً لانتهاء مهلة الدفع الإلكتروني (${expiryMinutes} دقيقة).`,
          updatedAt: nowIso,
        });

        // Sync tracking projection
        const trackingRef = db.collection('tracking').doc(orderId);
        await trackingRef.set(
          {
            status: 'Expired',
            paymentStatus: 'Expired',
            trackingNotes: `تم إلغاء الطلب تلقائياً لانتهاء مهلة الدفع الإلكتروني (${expiryMinutes} دقيقة).`,
            updatedAt: nowIso,
          },
          { merge: true }
        );

        expiredOrdersSummary.push({ storeId, orderId, status: 'Expired' });
      }
    }

    return res.status(200).json({
      success: true,
      expiryMinutes,
      scannedCount: pendingOrdersSnap.docs.length,
      expiredOrdersCount: expiredOrdersSummary.length,
      expiredOrders: expiredOrdersSummary,
    });
  } catch (err: any) {
    console.error('releaseExpiredOrders cron error:', err);
    return res.status(500).json({
      error: err?.message || 'Failed to release expired orders.',
      success: false,
    });
  }
}
