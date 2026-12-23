import { handleCors, evaluateRateLimit, setRateLimitHeaders, getClientIp } from '../_security.js';
import { getAdminFirestore } from '../_firebaseAdmin.js';
import { PaylinkGateway } from '../_paylinkService.js';

export default async function handler(req: any, res: any) {
  if (!handleCors(req, res)) {
    if (res.writableEnded) return;
    return res.status(403).json({ error: 'Origin not allowed.', success: false });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed. Use POST.', success: false });
  }

  const clientIp = getClientIp(req);
  const rateLimit = await evaluateRateLimit(`paylink_invoice_${clientIp}`, 20, 10 * 60 * 1000);
  setRateLimitHeaders(res, rateLimit);
  if (!rateLimit.allowed) {
    return res.status(429).json({ error: 'Too many requests. Please wait.', success: false });
  }

  const { storeId, orderId, callBackUrl, cancelUrl } = req.body || {};

  if (!storeId || !orderId) {
    return res.status(400).json({ error: 'Missing storeId or orderId.', success: false });
  }

  try {
    const db = getAdminFirestore();
    let storeRef = db.collection('stores').doc(storeId);
    let storeSnap = await storeRef.get();

    if (!storeSnap.exists) {
      const slugQuery = await db.collection('stores').where('slug', '==', storeId).limit(1).get();
      if (!slugQuery.empty) {
        storeRef = slugQuery.docs[0].ref;
        storeSnap = slugQuery.docs[0];
      } else {
        return res.status(404).json({ error: 'المتجر غير موجود.', success: false });
      }
    }

    const storeData = storeSnap.data() || {};
    const storeSettings = storeData.settings || {};

    // Get order details
    const orderDoc = await storeRef.collection('orders').doc(orderId).get();
    if (!orderDoc.exists) {
      return res.status(404).json({ error: 'الطلب غير موجود.', success: false });
    }

    const orderData = orderDoc.data() || {};

    // Check private credentials
    const privateSnap = await storeRef.collection('private').doc('payment').get();
    const privateData = privateSnap.exists ? privateSnap.data() || {} : {};

    const configuredApiId =
      privateData.paylinkApiId?.trim() ||
      storeSettings.paylinkApiId?.trim() ||
      process.env.PAYLINK_API_ID?.trim() ||
      '';

    const configuredSecretKey =
      privateData.paylinkSecretKey?.trim() ||
      storeSettings.paylinkSecretKey?.trim() ||
      process.env.PAYLINK_SECRET_KEY?.trim() ||
      '';

    // Respect explicit Live mode (paylinkTestMode === false); never force sandbox on APP_ID_ prefix
    const explicitLiveMode = storeSettings.paylinkTestMode === false && process.env.PAYLINK_MODE !== 'test';
    const hasCustomCredentials = Boolean(configuredApiId && configuredSecretKey);

    if (explicitLiveMode && (!hasCustomCredentials || configuredApiId === PaylinkGateway.DEFAULT_SANDBOX_API_ID)) {
      return res.status(400).json({
        error: 'بوابة بايلينك مضبوطة على الوضع الحقيقي (Live) ولكن لم يتم إدخال مفاتيح الربط الحقيقية في إعدادات المتجر.',
        success: false,
      });
    }

    const apiId = configuredApiId || PaylinkGateway.DEFAULT_SANDBOX_API_ID;
    const secretKey = configuredSecretKey || PaylinkGateway.DEFAULT_SANDBOX_SECRET;
    const isTestMode = explicitLiveMode ? false : true;

    const orderGrandTotal = Number(orderData.grandTotal || 0);
    if (orderGrandTotal < 5) {
      return res.status(400).json({
        error: 'الحد الأدنى للدفع الإلكتروني عبر بوابة بايلينك هو 5 ريال سعودي.',
        success: false,
      });
    }

    const products = (orderData.items || []).map((item: any) => ({
      title: item.title || item.name || 'منتج',
      price: Number(item.price || 0),
      qty: Number(item.quantity || 1),
    }));

    const protocol = req.headers?.['x-forwarded-proto'] || 'https';
    const hostOrigin = req.headers?.origin || (req.headers?.host ? `${protocol}://${req.headers.host}` : '');
    const storeSlug = storeData.slug || storeSettings.storeSlug || storeSnap.id;
    const defaultCallbackUrl = hostOrigin
      ? `${hostOrigin}/?store=${encodeURIComponent(storeSlug)}&order=${encodeURIComponent(orderId)}&paylink_callback=1`
      : `/?store=${encodeURIComponent(storeSlug)}&order=${encodeURIComponent(orderId)}&paylink_callback=1`;
    const defaultCancelUrl = hostOrigin
      ? `${hostOrigin}/?store=${encodeURIComponent(storeSlug)}&order=${encodeURIComponent(orderId)}&paylink_cancel=1`
      : `/?store=${encodeURIComponent(storeSlug)}&order=${encodeURIComponent(orderId)}&paylink_cancel=1`;

    // Prevent Open Redirect: validate client-supplied callback/cancel URLs against allowed origins
    const allowedOrigins = new Set<string>();
    if (hostOrigin) {
      try { allowedOrigins.add(new URL(hostOrigin).origin.toLowerCase()); } catch {}
    }
    if (process.env.ALLOWED_ORIGIN) {
      process.env.ALLOWED_ORIGIN.split(',').forEach((o) => {
        const trimmed = o.trim();
        if (trimmed && trimmed !== '*') {
          try { allowedOrigins.add(new URL(trimmed).origin.toLowerCase()); } catch {}
        }
      });
    }
    if (storeSettings.customDomain) {
      const domain = String(storeSettings.customDomain).trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
      if (domain) allowedOrigins.add(`https://${domain}`.toLowerCase());
    }

    const isAllowedRedirectUrl = (candidate: unknown): candidate is string => {
      if (typeof candidate !== 'string' || !candidate.trim()) return false;
      try {
        const parsed = new URL(candidate.trim());
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
        if (allowedOrigins.size === 0) return true;
        return allowedOrigins.has(parsed.origin.toLowerCase());
      } catch {
        return false;
      }
    };

    if (callBackUrl && !isAllowedRedirectUrl(callBackUrl)) {
      return res.status(400).json({ error: 'رابط العودة (callBackUrl) غير مسموح به.', success: false });
    }
    if (cancelUrl && !isAllowedRedirectUrl(cancelUrl)) {
      return res.status(400).json({ error: 'رابط الإلغاء (cancelUrl) غير مسموح به.', success: false });
    }

    const safeCallbackUrl = callBackUrl ? String(callBackUrl).trim() : defaultCallbackUrl;
    const safeCancelUrl = cancelUrl ? String(cancelUrl).trim() : defaultCancelUrl;

    const clientName = orderData.customerName || orderData.customer?.name || 'عميل المتجر';
    const clientMobile = orderData.customerPhone || orderData.customer?.phone || '';

    const result = await PaylinkGateway.createInvoice(
      { apiId, secretKey, isTestMode },
      {
        orderNumber: orderId,
        amount: orderGrandTotal,
        callBackUrl: safeCallbackUrl,
        cancelUrl: safeCancelUrl,
        clientName,
        clientMobile,
        currency: storeSettings.currency === 'ر.س' ? 'SAR' : storeSettings.currency || 'SAR',
        products: products.length > 0 ? products : [{ title: `طلب #${orderId}`, price: orderGrandTotal, qty: 1 }],
      }
    );

    if (!result.success) {
      return res.status(400).json({ error: result.error || 'فشل إنشاء فاتورة الدفع في بايلينك.', success: false });
    }

    // Attach transaction reference to order
    await orderDoc.ref.update({
      paylinkTransactionNo: result.transactionNo,
      paylinkUrl: result.url,
      updatedAt: new Date().toISOString(),
    });

    return res.status(200).json({
      success: true,
      transactionNo: result.transactionNo,
      url: result.url,
      qrUrl: result.qrUrl,
    });
  } catch (err: any) {
    console.error('Paylink create invoice error:', err);
    return res.status(500).json({
      error: 'حدث خطأ في الخادم أثناء الاتصال ببوابة بايلينك.',
      success: false,
    });
  }
}
