import crypto from 'crypto';
import { evaluateRateLimit, setRateLimitHeaders, getClientIp } from '../_security.js';
import { reconcilePaylinkPayment } from './verifyPaylinkPayment.js';
import { getAdminFirestore } from '../_firebaseAdmin.js';

function safeTimingEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Paylink Order Payment & Status Webhook Handler
 * Follows Paylink Webhook documentation:
 * - Server-to-server POST (does not enforce browser CORS Origin checks)
 * - Rate-limited per IP
 * - Verifies webhook secret token if configured on store or environment
 * - Atomic idempotency key per (transactionNo, orderStatus)
 * - Authoritatively reconciles via Paylink GET /api/getInvoice/{transactionNo}
 * - Returns HTTP 200 { "status": "success" } on acknowledgment
 */
export default async function handler(req: any, res: any) {
  // Server-to-server webhook: do not enforce browser CORS Origin checks
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed. Use POST.', success: false });
  }

  const clientIp = getClientIp(req);
  const rateLimit = await evaluateRateLimit(`paylink_webhook_${clientIp}`, 60, 10 * 60 * 1000);
  setRateLimitHeaders(res, rateLimit);
  if (!rateLimit.allowed) {
    return res.status(429).json({ error: 'Too many webhook requests.', status: 'error' });
  }

  const payload = req.body || {};
  const transactionNo = String(payload.transactionNo || '').trim();
  const merchantOrderNumber = String(payload.merchantOrderNumber || payload.orderNumber || '').trim();
  const orderStatus = String(payload.orderStatus || 'unknown').trim();

  if (!transactionNo || !merchantOrderNumber) {
    return res.status(400).json({
      error: 'Invalid Paylink webhook payload. Missing transactionNo or merchantOrderNumber.',
      success: false,
    });
  }

  try {
    const db = getAdminFirestore();

    // Find which store owns this order (tracking lookup first, then collectionGroup fallback)
    let storeId = '';
    const trackingDoc = await db.collection('tracking').doc(merchantOrderNumber).get();
    if (trackingDoc.exists) {
      storeId = trackingDoc.data()?.storeId || '';
    }

    if (!storeId) {
      const storeQuery = await db.collectionGroup('orders').where('id', '==', merchantOrderNumber).limit(1).get();
      if (!storeQuery.empty) {
        const orderDoc = storeQuery.docs[0];
        const parentStoreRef = orderDoc.ref.parent.parent;
        if (parentStoreRef) {
          storeId = parentStoreRef.id;
        }
      }
    }

    if (!storeId) {
      console.warn(`Paylink webhook: store could not be resolved for order ${merchantOrderNumber}`);
      return res.status(200).json({ status: 'success', note: 'Order not found, acknowledged' });
    }

    // Verify Paylink webhook secret/header (fail closed in ALL environments when unconfigured)
    const privatePaymentSnap = await db.collection('stores').doc(storeId).collection('private').doc('payment').get();
    const privateData = privatePaymentSnap.exists ? privatePaymentSnap.data() || {} : {};
    const expectedSecret = privateData.paylinkWebhookSecret || process.env.PAYLINK_WEBHOOK_SECRET || '';

    if (!expectedSecret) {
      console.error(`Paylink webhook failed closed: No webhook secret configured for store ${storeId}`);
      return res.status(401).json({ error: 'Paylink webhook secret is not configured. Failing closed.', status: 'error' });
    }

    const authHeader = String(req.headers?.['authorization'] || '');
    const bearerToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
    const providedSecret = String(
      req.headers?.['x-paylink-secret'] ||
        req.headers?.['x-webhook-secret'] ||
        bearerToken ||
        payload.secret_token ||
        ''
    ).trim();

    if (!providedSecret || !safeTimingEqual(providedSecret, expectedSecret)) {
      console.warn(`Paylink webhook unauthorized secret mismatch for store ${storeId}`);
      return res.status(401).json({ error: 'Invalid or missing Paylink webhook secret.', status: 'error' });
    }

    // Atomic Idempotency Check to prevent duplicate webhook processing
    const idempotencyDocId = `paylink_${transactionNo}_${orderStatus.toLowerCase()}`;
    const idempotencyRef = db.collection('webhook_idempotency_keys').doc(idempotencyDocId);
    let isReplay = false;
    try {
      await db.runTransaction(async (tx: any) => {
        const idempSnap = await tx.get(idempotencyRef);
        if (idempSnap.exists) {
          isReplay = true;
          return;
        }
        tx.create(idempotencyRef, {
          transactionNo,
          storeId,
          orderId: merchantOrderNumber,
          status: orderStatus,
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
        });
      });
    } catch (txErr: any) {
      if (txErr.code === 6 || txErr.message?.includes('already exists')) {
        isReplay = true;
      } else {
        throw txErr;
      }
    }

    if (isReplay) {
      return res.status(200).json({ status: 'success', note: 'Webhook already processed (idempotent replay)' });
    }

    // Reconcile transaction authoritatively with Paylink server
    let reconcileRes: any;
    try {
      reconcileRes = await reconcilePaylinkPayment({
        storeId,
        orderId: merchantOrderNumber,
        transactionNo,
        source: 'webhook',
      });
    } catch (reconcileErr) {
      // Roll back idempotency key on transient/unexpected failure so Paylink retry is not poisoned
      await idempotencyRef.delete().catch(() => {});
      throw reconcileErr;
    }

    if (reconcileRes && !reconcileRes.success && (reconcileRes.statusCode || 500) >= 500) {
      await idempotencyRef.delete().catch(() => {});
      return res.status(reconcileRes.statusCode || 502).json({
        error: reconcileRes.error || 'Paylink reconciliation failed transiently.',
        status: 'error',
      });
    }

    return res.status(200).json({ status: 'success' });
  } catch (err: any) {
    console.error('Paylink webhook execution error:', err);
    // Paylink retries up to 10 times if 200 is not returned
    return res.status(500).json({ error: 'Internal webhook error', status: 'error' });
  }
}
