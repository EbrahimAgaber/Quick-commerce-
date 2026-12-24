import crypto from 'crypto';
import { waitUntil } from '@vercel/functions';
import { getAdminFirestore, getAdminMessaging, hasFirebaseAdminCredentials } from './_firebaseAdmin.js';
import { generateWebhookSignature } from './_security.js';

export type NotificationEventType =
  | 'order.created'
  | 'order.paid'
  | 'order.return_requested'
  | 'test.notification';

export type NotificationChannel = 'push' | 'email' | 'telegram' | 'webhook';

export interface ChannelDispatchOutcome {
  channel: NotificationChannel;
  status: 'sent' | 'failed' | 'skipped';
  providerMessageId?: string;
  sentCount?: number;
  failedCount?: number;
  cleanedTokens?: number;
  latencyMs: number;
  error?: string;
}

export interface NotificationDispatchSummary {
  eventKey: string;
  eventType: NotificationEventType;
  storeId: string;
  orderId: string;
  channels: Record<NotificationChannel, ChannelDispatchOutcome>;
  anySent: boolean;
  errors: string[];
}

export interface EnqueueNotificationParams {
  storeId: string;
  orderId: string;
  eventType: NotificationEventType;
  order: Record<string, any>;
  settings?: Record<string, any>;
  webhookSecret?: string;
  onlyChannels?: NotificationChannel[];
}

const INVALID_FCM_ERROR_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/mismatched-credential',
]);

export function buildNotificationEventKey(
  eventType: NotificationEventType,
  orderId: string
): string {
  const safeEvent = eventType.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeOrder = String(orderId || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${safeEvent}_${safeOrder}`.slice(0, 120);
}

export function hashDeviceToken(token: string): string {
  return crypto.createHash('sha256').update(token.trim()).digest('hex').slice(0, 40);
}

/**
 * Atomically writes a durable notification outbox job inside an existing Firestore transaction.
 * Safe no-op when called under minimal unit-test mocks.
 */
export function enqueueNotificationJobInTransaction(
  transaction: any,
  storeRef: any,
  params: Omit<EnqueueNotificationParams, 'onlyChannels'>
): string {
  const eventKey = buildNotificationEventKey(params.eventType, params.orderId);
  try {
    if (!transaction || typeof transaction.set !== 'function' || typeof storeRef?.collection !== 'function') {
      return eventKey;
    }
    const nowIso = new Date().toISOString();
    const jobRef = storeRef.collection('notificationJobs').doc(eventKey);
    transaction.set(
      jobRef,
      {
        eventKey,
        storeId: params.storeId,
        orderId: params.orderId,
        eventType: params.eventType,
        status: 'pending',
        attempts: 0,
        deliveredChannels: {},
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('[NotificationEngine] Transaction outbox enqueue skipped:', err);
  }
  return eventKey;
}

/**
 * Enqueues a durable notification job outside a transaction (e.g. return request).
 */
export async function enqueueNotificationJob(
  params: Omit<EnqueueNotificationParams, 'onlyChannels'>
): Promise<string> {
  const eventKey = buildNotificationEventKey(params.eventType, params.orderId);
  if (!hasFirebaseAdminCredentials()) return eventKey;
  try {
    const db = getAdminFirestore();
    if (!db || typeof db.collection !== 'function') return eventKey;
    const nowIso = new Date().toISOString();
    await db
      .collection('stores')
      .doc(params.storeId)
      .collection('notificationJobs')
      .doc(eventKey)
      .set(
        {
          eventKey,
          storeId: params.storeId,
          orderId: params.orderId,
          eventType: params.eventType,
          status: 'pending',
          attempts: 0,
          deliveredChannels: {},
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );
  } catch (err) {
    console.warn('[NotificationEngine] Outbox enqueue warning:', err);
  }
  return eventKey;
}

/**
 * Ensures notification dispatch completes reliably on Vercel Serverless (`waitUntil`)
 * while bounding request latency (up to `maxAwaitMs`).
 */
export async function scheduleNotificationDispatch(
  task: () => Promise<any>,
  maxAwaitMs: number = 3500
): Promise<void> {
  const promise = Promise.resolve()
    .then(task)
    .catch((err) => {
      console.warn('[NotificationEngine] Dispatch error:', err?.message || err);
    });

  let scheduledWithWaitUntil = false;
  try {
    if (typeof waitUntil === 'function') {
      waitUntil(promise);
      scheduledWithWaitUntil = true;
    }
  } catch {
    // Non-Vercel runtime; bounded await below still guarantees completion
  }

  // On Vercel, waitUntil keeps the lambda alive after responding so we only await briefly inline.
  const effectiveAwaitMs = scheduledWithWaitUntil ? Math.min(maxAwaitMs, 1500) : maxAwaitMs;
  await Promise.race([
    promise,
    new Promise<void>((resolve) => setTimeout(resolve, effectiveAwaitMs)),
  ]);
}

function getPublicDashboardOrderUrl(orderId: string, storeId?: string): string {
  const base = (
    process.env.VITE_PUBLIC_WEB_URL ||
    process.env.PUBLIC_WEB_URL ||
    'https://quick-ecommerce-saas-app.web.app'
  ).replace(/\/+$/, '');
  const query = new URLSearchParams({ view: 'dashboard' });
  if (orderId) query.set('orderId', orderId);
  if (storeId) query.set('storeId', storeId);
  return `${base}/?${query.toString()}`;
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildNotificationCopy(
  eventType: NotificationEventType,
  order: Record<string, any>,
  settings: Record<string, any>
): { title: string; body: string; subject: string } {
  const currency = settings.currency || 'ر.س';
  const total = Number(order.grandTotal || 0).toLocaleString('en-US');
  const storeName = settings.storeName || order.storeId || 'متجرك';
  const customerName = order.customerName || 'عميل جديد';
  const city = order.city || '';
  const hasReceipt = Boolean(order.bankTransferReceiptUrl);

  if (eventType === 'order.paid') {
    return {
      title: `✅ تم دفع الطلب #${order.id} (${total} ${currency})`,
      body: `تم تأكيد الدفع الإلكتروني للعميل ${customerName}${city ? ` • ${city}` : ''}. جاهز للتجهيز!`,
      subject: `✅ تم الدفع — طلب #${order.id} (${total} ${currency}) | ${storeName}`,
    };
  }

  if (eventType === 'order.return_requested') {
    return {
      title: `↩️ طلب استرجاع جديد #${order.id}`,
      body: `قدّم العميل ${customerName} طلب استرجاع${order.returnReason ? `: ${order.returnReason}` : ''}. يرجى المراجعة.`,
      subject: `↩️ طلب استرجاع #${order.id} | ${storeName}`,
    };
  }

  if (eventType === 'test.notification') {
    return {
      title: `🔔 إشعار تجريبي ناجح — ${storeName}`,
      body: `إشعارات الطلبات خارج المنصة تعمل بنجاح! ستصلك تنبيهات فورية لكل طلب جديد.`,
      subject: `🔔 إشعار تجريبي ناجح | ${storeName}`,
    };
  }

  return {
    title: `🛍️ طلب جديد #${order.id} (${total} ${currency})`,
    body: `العميل: ${customerName}${city ? ` • ${city}` : ''}${
      hasReceipt ? ' • مرفق إيصال تحويل بنكي 🧾' : ''
    }`,
    subject: `🛍️ طلب جديد #${order.id} (${total} ${currency}) | ${storeName}`,
  };
}

function buildOrderEmailHtml(
  eventType: NotificationEventType,
  order: Record<string, any>,
  settings: Record<string, any>,
  dashboardUrl: string
): string {
  const currency = escapeHtml(settings.currency || 'ر.س');
  const storeName = escapeHtml(settings.storeName || order.storeId || 'متجرك');
  const copy = buildNotificationCopy(eventType, order, settings);
  const items = Array.isArray(order.items) ? order.items : [];

  const itemsRows =
    items.length > 0
      ? items
          .map(
            (i: any) => `
          <tr>
            <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;">
              ${escapeHtml(i.name)}${i.variant ? ` <span style="color:#64748b;font-weight:400;">(${escapeHtml(i.variant)})</span>` : ''}
            </td>
            <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:center;color:#334155;">${escapeHtml(i.quantity)}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:left;font-family:monospace;color:#0f172a;">
              ${escapeHtml(Number((i.price || 0) * (i.quantity || 1)).toLocaleString('en-US'))} ${currency}
            </td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="3" style="padding:12px;color:#475569;">${escapeHtml(order.itemsSummary || 'تفاصيل الطلب متوفرة في لوحة التحكم')}</td></tr>`;

  const receiptBadge = order.bankTransferReceiptUrl
    ? `<div style="margin:14px 0;padding:12px 14px;background:#fef3c7;border:1px solid #f59e0b;border-radius:10px;color:#92400e;font-size:13px;font-weight:700;">
         🧾 تم إرفاق إيصال تحويل بنكي مع هذا الطلب — يرجى مراجعته واعتماد الدفع من لوحة التحكم.
       </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head><meta charset="UTF-8" /></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:'Cairo',Tahoma,Arial,sans-serif;direction:rtl;text-align:right;color:#0f172a;">
  <div style="max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;box-shadow:0 4px 20px rgba(15,23,42,0.06);">
    <div style="background:#0B253F;color:#ffffff;padding:20px 24px;">
      <div style="font-size:12px;opacity:0.85;">${storeName} • إشعار فوري للطلبات</div>
      <h1 style="margin:6px 0 0;font-size:20px;line-height:1.4;">${escapeHtml(copy.title)}</h1>
    </div>
    <div style="padding:22px 24px;">
      <p style="margin:0 0 16px;color:#334155;font-size:14px;line-height:1.7;">${escapeHtml(copy.body)}</p>
      ${receiptBadge}
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin-bottom:18px;font-size:13px;line-height:1.8;">
        <div><strong>رقم الطلب:</strong> <span style="font-family:monospace;">#${escapeHtml(order.id)}</span></div>
        <div><strong>العميل:</strong> ${escapeHtml(order.customerName || '—')}</div>
        <div><strong>الجوال:</strong> <span dir="ltr" style="font-family:monospace;">${escapeHtml(order.customerPhone || '—')}</span></div>
        <div><strong>المدينة / العنوان:</strong> ${escapeHtml(order.city || '')}${order.deliveryAddress ? ` — ${escapeHtml(order.deliveryAddress)}` : ''}</div>
        <div><strong>طريقة الدفع:</strong> ${escapeHtml(order.paymentMethod || '—')}</div>
        <div><strong>الإجمالي النهائي:</strong> <strong style="color:#059669;font-size:15px;">${escapeHtml(Number(order.grandTotal || 0).toLocaleString('en-US'))} ${currency}</strong></div>
      </div>

      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:20px;">
        <thead>
          <tr style="background:#f1f5f9;color:#475569;">
            <th style="padding:9px 12px;text-align:right;">المنتج</th>
            <th style="padding:9px 12px;text-align:center;">الكمية</th>
            <th style="padding:9px 12px;text-align:left;">المجموع</th>
          </tr>
        </thead>
        <tbody>${itemsRows}</tbody>
      </table>

      <div style="text-align:center;margin:24px 0 8px;">
        <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 28px;border-radius:12px;">
          عرض وإدارة الطلب الآن ←
        </a>
      </div>
    </div>
    <div style="background:#f8fafc;padding:14px 24px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;text-align:center;">
      تم إرسال هذا التنبيه تلقائياً عبر منصة Quick E-Commerce.
    </div>
  </div>
</body>
</html>`;
}

function buildTelegramText(
  eventType: NotificationEventType,
  order: Record<string, any>,
  settings: Record<string, any>,
  dashboardUrl: string
): string {
  const currency = settings.currency || 'ر.س';
  const grandTotal = Number(order.grandTotal || 0).toLocaleString('en-US');
  const copy = buildNotificationCopy(eventType, order, settings);
  const itemsText = Array.isArray(order.items) && order.items.length > 0
    ? order.items
        .map(
          (i: any) =>
            `• *${i.quantity}x* ${i.name}${i.variant ? ` (${i.variant})` : ''} — ${Number((i.price || 0) * (i.quantity || 1)).toLocaleString('en-US')} ${currency}`
        )
        .join('\n')
    : order.itemsSummary || '—';

  return `${copy.title}
🏬 *المتجر:* ${settings.storeName || order.storeId}
👤 *العميل:* ${order.customerName || '—'}
📱 *الهاتف:* \`${order.customerPhone || '—'}\`
📍 *العنوان:* ${order.city || ''}${order.deliveryAddress ? ` - ${order.deliveryAddress}` : ''}
💳 *الدفع:* ${order.paymentMethod || '—'}

📋 *المنتجات:*
${itemsText}

💰 *الإجمالي:* *${grandTotal} ${currency}*
🔗 [فتح الطلب في لوحة التحكم](${dashboardUrl})`;
}

async function resolveStoreNotificationContext(
  storeId: string,
  initialSettings?: Record<string, any>,
  initialWebhookSecret?: string
): Promise<{
  settings: Record<string, any>;
  webhookSecret: string;
  recipientEmail: string;
  deviceTokens: { docId: string; fcmToken: string; platform: string }[];
}> {
  let settings = { ...(initialSettings || {}) };
  let webhookSecret = initialWebhookSecret || '';
  let recipientEmail = String(settings.orderNotificationEmail || '').trim();
  const deviceTokens: { docId: string; fcmToken: string; platform: string }[] = [];

  if (!storeId || !hasFirebaseAdminCredentials()) {
    return { settings, webhookSecret, recipientEmail, deviceTokens };
  }

  try {
    const db = getAdminFirestore();
    if (!db || typeof db.collection !== 'function') {
      return { settings, webhookSecret, recipientEmail, deviceTokens };
    }

    const storeRef = db.collection('stores').doc(storeId);
    const [storeSnap, privNotifSnap, privConfigSnap, tokensSnap] = await Promise.all([
      storeRef.get(),
      storeRef.collection('private').doc('notifications').get(),
      storeRef.collection('private').doc('config').get(),
      storeRef.collection('deviceTokens').get(),
    ]);

    const storeData = storeSnap.exists ? storeSnap.data() || {} : {};
    const storeSettings = storeData.settings || {};
    const notifData = privNotifSnap.exists ? privNotifSnap.data() || {} : {};
    const configData = privConfigSnap.exists ? privConfigSnap.data() || {} : {};

    settings = {
      ...storeSettings,
      ...settings,
      telegramBotToken:
        settings.telegramBotToken || notifData.telegramBotToken || configData.telegramBotToken || '',
      telegramChatId:
        settings.telegramChatId || notifData.telegramChatId || configData.telegramChatId || '',
      notificationWebhookUrl:
        settings.notificationWebhookUrl ||
        notifData.notificationWebhookUrl ||
        configData.notificationWebhookUrl ||
        '',
      orderNotificationEmail:
        settings.orderNotificationEmail ||
        notifData.orderNotificationEmail ||
        configData.orderNotificationEmail ||
        '',
    };

    webhookSecret = webhookSecret || configData.webhookSecret || notifData.webhookSecret || '';
    recipientEmail = String(settings.orderNotificationEmail || '').trim();

    // Fallback to merchant Firebase Auth / profile email if orderNotificationEmail is unset
    if (!recipientEmail && storeData.ownerId) {
      try {
        const merchantSnap = await db.collection('merchants').doc(storeData.ownerId).get();
        if (merchantSnap.exists) {
          recipientEmail = String(merchantSnap.data()?.email || '').trim();
        }
      } catch {
        // Ignore merchant fallback errors
      }
    }

    tokensSnap.forEach((docSnap: any) => {
      const d = docSnap.data() || {};
      if (d.enabled !== false && typeof d.fcmToken === 'string' && d.fcmToken.trim()) {
        deviceTokens.push({
          docId: docSnap.id,
          fcmToken: d.fcmToken.trim(),
          platform: String(d.platform || 'web'),
        });
      }
    });
  } catch (err) {
    console.warn('[NotificationEngine] Context resolution warning:', err);
  }

  return { settings, webhookSecret, recipientEmail, deviceTokens };
}

async function writeNotificationLog(
  storeId: string,
  orderId: string,
  eventType: NotificationEventType,
  outcome: ChannelDispatchOutcome
): Promise<void> {
  if (!storeId || !hasFirebaseAdminCredentials()) return;
  try {
    const db = getAdminFirestore();
    if (!db || typeof db.collection !== 'function') return;
    await db
      .collection('stores')
      .doc(storeId)
      .collection('notificationLogs')
      .add({
        orderId,
        eventType,
        channel: outcome.channel,
        status: outcome.status,
        providerMessageId: outcome.providerMessageId || null,
        sentCount: outcome.sentCount ?? null,
        failedCount: outcome.failedCount ?? null,
        latencyMs: outcome.latencyMs,
        error: outcome.error || null,
        timestamp: new Date().toISOString(),
      });
  } catch {
    // Non-fatal logging failure
  }
}

/**
 * Processes a notification event across all configured off-platform channels:
 * 1. FCM Push Multicast (Web PWA + Capacitor Android/iOS) with invalid token cleanup
 * 2. Transactional RTL Email via Resend
 * 3. Telegram Bot API
 * 4. Signed HMAC-SHA256 Outbound Webhook
 *
 * Updates the durable `notificationJobs/{eventKey}` record and writes per-channel `notificationLogs`.
 */
export async function processNotificationJob(
  params: EnqueueNotificationParams
): Promise<NotificationDispatchSummary> {
  const { storeId, orderId, eventType, order, onlyChannels } = params;
  const eventKey = buildNotificationEventKey(eventType, orderId);
  const shouldRun = (ch: NotificationChannel) => !onlyChannels || onlyChannels.includes(ch);

  const ctx = await resolveStoreNotificationContext(storeId, params.settings, params.webhookSecret);
  const dashboardUrl = getPublicDashboardOrderUrl(orderId, storeId);
  const copy = buildNotificationCopy(eventType, order, ctx.settings);

  // Check existing deliveredChannels on the job doc to preserve idempotency on retries
  let deliveredChannels: Record<string, boolean> = {};
  let jobRef: any = null;
  if (storeId && hasFirebaseAdminCredentials() && eventType !== 'test.notification') {
    try {
      const db = getAdminFirestore();
      if (db && typeof db.collection === 'function') {
        jobRef = db.collection('stores').doc(storeId).collection('notificationJobs').doc(eventKey);
        const jobSnap = await jobRef.get();
        if (jobSnap.exists) {
          deliveredChannels = { ...(jobSnap.data()?.deliveredChannels || {}) };
        }
      }
    } catch {
      jobRef = null;
    }
  }

  const outcomes: Record<NotificationChannel, ChannelDispatchOutcome> = {
    push: { channel: 'push', status: 'skipped', latencyMs: 0 },
    email: { channel: 'email', status: 'skipped', latencyMs: 0 },
    telegram: { channel: 'telegram', status: 'skipped', latencyMs: 0 },
    webhook: { channel: 'webhook', status: 'skipped', latencyMs: 0 },
  };
  const errors: string[] = [];

  // 1. FCM Push Multicast (Web PWA + Capacitor Android/iOS)
  const pushTask = async () => {
    if (!shouldRun('push') || deliveredChannels.push) return;
    const startedAt = Date.now();
    if (!hasFirebaseAdminCredentials()) {
      outcomes.push = {
        channel: 'push',
        status: 'skipped',
        latencyMs: Date.now() - startedAt,
        error: 'Firebase Admin credentials not configured.',
      };
      return;
    }
    if (ctx.deviceTokens.length === 0) {
      outcomes.push = {
        channel: 'push',
        status: 'skipped',
        latencyMs: Date.now() - startedAt,
        error: 'No registered merchant push devices.',
      };
      return;
    }

    try {
      const messaging = getAdminMessaging();
      const tokens = ctx.deviceTokens.map((t) => t.fcmToken);
      const response = await messaging.sendEachForMulticast({
        tokens,
        notification: {
          title: copy.title,
          body: copy.body,
        },
        data: {
          eventType,
          orderId: String(orderId || ''),
          storeId: String(storeId || ''),
          url: dashboardUrl,
          title: copy.title,
          body: copy.body,
        },
        android: {
          priority: 'high',
          notification: {
            channelId: 'new_orders_high',
            sound: 'order_chime',
            priority: 'max',
            visibility: 'public',
            tag: `order-${orderId}`,
          },
        },
        apns: {
          headers: { 'apns-priority': '10' },
          payload: {
            aps: {
              sound: 'default',
              badge: 1,
            },
          },
        },
        webpush: {
          headers: { Urgency: 'high' },
          notification: {
            title: copy.title,
            body: copy.body,
            icon: '/icons/icon-192.png',
            badge: '/icons/badge-72.png',
            dir: 'rtl',
            lang: 'ar',
            tag: `order-${orderId}`,
            requireInteraction: true,
          },
          fcmOptions: {
            link: dashboardUrl,
          },
        },
      });

      // Automatically prune invalid/unregistered FCM tokens
      let cleanedTokens = 0;
      const staleDocIds: string[] = [];
      response.responses.forEach((resp, idx) => {
        if (!resp.success && resp.error?.code && INVALID_FCM_ERROR_CODES.has(resp.error.code)) {
          const item = ctx.deviceTokens[idx];
          if (item?.docId) staleDocIds.push(item.docId);
        }
      });

      if (staleDocIds.length > 0) {
        try {
          const db = getAdminFirestore();
          const batch = db.batch();
          const storeRef = db.collection('stores').doc(storeId);
          staleDocIds.forEach((docId) => {
            batch.delete(storeRef.collection('deviceTokens').doc(docId));
          });
          await batch.commit();
          cleanedTokens = staleDocIds.length;
        } catch (cleanupErr) {
          console.warn('[NotificationEngine] Stale FCM token cleanup warning:', cleanupErr);
        }
      }

      const ok = response.successCount > 0;
      if (ok) deliveredChannels.push = true;
      outcomes.push = {
        channel: 'push',
        status: ok ? 'sent' : 'failed',
        sentCount: response.successCount,
        failedCount: response.failureCount,
        cleanedTokens,
        latencyMs: Date.now() - startedAt,
        error: ok
          ? undefined
          : response.responses.find((r) => !r.success)?.error?.message || 'FCM multicast failed',
      };
      if (!ok && outcomes.push.error) errors.push(`Push: ${outcomes.push.error}`);
    } catch (err: any) {
      const msg = err?.message || String(err);
      outcomes.push = {
        channel: 'push',
        status: 'failed',
        latencyMs: Date.now() - startedAt,
        error: msg,
      };
      errors.push(`Push: ${msg}`);
    }
  };

  // 2. Transactional Email via Resend
  const emailTask = async () => {
    if (!shouldRun('email') || deliveredChannels.email) return;
    const startedAt = Date.now();
    const resendApiKey = process.env.RESEND_API_KEY?.trim();
    const emailFrom = process.env.EMAIL_FROM?.trim() || 'Quick E-Commerce <orders@quickecommerce.sa>';

    if (ctx.settings.enableEmailNotifications === false) {
      outcomes.email = { channel: 'email', status: 'skipped', latencyMs: Date.now() - startedAt, error: 'Email notifications disabled by merchant.' };
      return;
    }
    if (!ctx.recipientEmail) {
      outcomes.email = { channel: 'email', status: 'skipped', latencyMs: Date.now() - startedAt, error: 'No merchant notification email configured.' };
      return;
    }
    if (!resendApiKey) {
      outcomes.email = { channel: 'email', status: 'skipped', latencyMs: Date.now() - startedAt, error: 'RESEND_API_KEY is not configured.' };
      return;
    }

    try {
      const html = buildOrderEmailHtml(eventType, order, ctx.settings, dashboardUrl);
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: emailFrom,
          to: [ctx.recipientEmail],
          subject: copy.subject,
          html,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        deliveredChannels.email = true;
        outcomes.email = {
          channel: 'email',
          status: 'sent',
          providerMessageId: data?.id,
          latencyMs: Date.now() - startedAt,
        };
      } else {
        const errMsg = data?.message || `Resend HTTP ${res.status}`;
        outcomes.email = {
          channel: 'email',
          status: 'failed',
          latencyMs: Date.now() - startedAt,
          error: errMsg,
        };
        errors.push(`Email: ${errMsg}`);
      }
    } catch (err: any) {
      const msg = err?.message || String(err);
      outcomes.email = {
        channel: 'email',
        status: 'failed',
        latencyMs: Date.now() - startedAt,
        error: msg,
      };
      errors.push(`Email: ${msg}`);
    }
  };

  // 3. Telegram Bot
  const telegramTask = async () => {
    if (!shouldRun('telegram') || deliveredChannels.telegram) return;
    const startedAt = Date.now();
    const botToken = String(ctx.settings.telegramBotToken || '').trim();
    const chatId = String(ctx.settings.telegramChatId || '').trim();
    if (!botToken || !chatId) return;

    try {
      const text = buildTelegramText(eventType, order, ctx.settings, dashboardUrl);
      const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: 'Markdown',
          disable_web_page_preview: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok !== false) {
        deliveredChannels.telegram = true;
        outcomes.telegram = {
          channel: 'telegram',
          status: 'sent',
          providerMessageId: data?.result?.message_id ? String(data.result.message_id) : undefined,
          latencyMs: Date.now() - startedAt,
        };
      } else {
        const errMsg = data?.description || `Telegram HTTP ${res.status}`;
        outcomes.telegram = {
          channel: 'telegram',
          status: 'failed',
          latencyMs: Date.now() - startedAt,
          error: errMsg,
        };
        errors.push(`Telegram: ${errMsg}`);
      }
    } catch (err: any) {
      const msg = err?.message || String(err);
      outcomes.telegram = {
        channel: 'telegram',
        status: 'failed',
        latencyMs: Date.now() - startedAt,
        error: msg,
      };
      errors.push(`Telegram: ${msg}`);
    }
  };

  // 4. Signed Outbound Merchant Webhook (HMAC-SHA256)
  const webhookTask = async () => {
    if (!shouldRun('webhook') || deliveredChannels.webhook) return;
    const startedAt = Date.now();
    const webhookUrl = String(ctx.settings.notificationWebhookUrl || '').trim();
    if (!webhookUrl) return;

    const secret = ctx.webhookSecret || process.env.WEBHOOK_SIGNING_SECRET || '';
    if (!secret) {
      outcomes.webhook = {
        channel: 'webhook',
        status: 'skipped',
        latencyMs: Date.now() - startedAt,
        error: 'WEBHOOK_SIGNING_SECRET is not configured.',
      };
      return;
    }

    try {
      const payload = JSON.stringify({
        event: eventType,
        timestamp: new Date().toISOString(),
        storeId,
        orderId,
        order,
      });
      const { header, timestamp } = generateWebhookSignature(secret, payload);
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Quick-eCommerce-Webhook/2.0',
          'X-Quick-Signature': header,
          'X-Quick-Timestamp': timestamp.toString(),
          'X-Quick-Event': eventType,
        },
        body: payload,
      });

      if (res.ok) {
        deliveredChannels.webhook = true;
        outcomes.webhook = {
          channel: 'webhook',
          status: 'sent',
          latencyMs: Date.now() - startedAt,
        };
      } else {
        const errMsg = `Webhook HTTP ${res.status}`;
        outcomes.webhook = {
          channel: 'webhook',
          status: 'failed',
          latencyMs: Date.now() - startedAt,
          error: errMsg,
        };
        errors.push(`Webhook: ${errMsg}`);
      }
    } catch (err: any) {
      const msg = err?.message || String(err);
      outcomes.webhook = {
        channel: 'webhook',
        status: 'failed',
        latencyMs: Date.now() - startedAt,
        error: msg,
      };
      errors.push(`Webhook: ${msg}`);
    }
  };

  await Promise.race([
    Promise.all([pushTask(), emailTask(), telegramTask(), webhookTask()]),
    new Promise<void>((resolve) => setTimeout(resolve, 6000)),
  ]);

  const anySent = Object.values(outcomes).some((o) => o.status === 'sent');
  const anyFailed = Object.values(outcomes).some((o) => o.status === 'failed');

  // Persist per-channel audit logs (for attempted channels)
  const logPromises = Object.values(outcomes)
    .filter((o) => o.status !== 'skipped')
    .map((o) => writeNotificationLog(storeId, orderId, eventType, o));
  await Promise.all(logPromises);

  // Update outbox job status
  if (jobRef) {
    try {
      const nowIso = new Date().toISOString();
      const nextStatus = anySent && !anyFailed ? 'sent' : anySent && anyFailed ? 'partial' : anyFailed ? 'failed' : 'sent';
      await jobRef.set(
        {
          status: nextStatus,
          deliveredChannels,
          lastAttemptAt: nowIso,
          updatedAt: nowIso,
          errors: errors.slice(0, 10),
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('[NotificationEngine] Outbox job update warning:', err);
    }
  }

  return {
    eventKey,
    eventType,
    storeId,
    orderId,
    channels: outcomes,
    anySent,
    errors,
  };
}
