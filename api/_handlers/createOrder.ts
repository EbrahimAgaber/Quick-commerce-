import { getAdminFirestore } from '../_firebaseAdmin.js';
import {
  handleCors,
  evaluateRateLimit,
  setRateLimitHeaders,
  getClientIp,
  verifyTurnstileToken,
} from '../_security.js';
import {
  enqueueNotificationJobInTransaction,
  processNotificationJob,
  scheduleNotificationDispatch,
} from '../_notificationEngine.js';
import { evaluateDeliveryZoneEligibility } from '../../src/utils/cityUtils.js';

interface OrderItemInput {
  productId: string;
  variant?: string;
  qty: number;
}

interface CustomerInput {
  name: string;
  phone: string;
  city: string;
  address: string;
  landmark?: string;
  googleMapsUrl?: string;
  deliveryType?: 'delivery' | 'pickup';
}

export type PaymentMethodType = 'cod' | 'bank_transfer' | 'card' | 'apple_pay' | 'stc_pay';

interface CreateOrderRequest {
  storeId: string;
  items: OrderItemInput[];
  customer: CustomerInput;
  paymentMethod: PaymentMethodType;
  promoCode?: string;
  utm?: Record<string, string>;
  bankTransferReceiptUrl?: string;
  bankTransferReceiptFileName?: string;
  bankTransferSenderName?: string;
  hp?: string; // Honeypot field
  turnstileToken?: string;
  idempotencyKey?: string;
}

function normalizePhone(p: string): string {
  const arabicIndicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  let norm = p.trim();
  for (let i = 0; i < 10; i++) {
    norm = norm.replaceAll(arabicIndicDigits[i], i.toString());
  }
  return norm.replace(/[^\d+]/g, '');
}

export default async function handler(req: any, res: any) {
  if (!handleCors(req, res)) {
    if (res.writableEnded) return;
    return res.status(403).json({ error: 'Origin not allowed.', success: false });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed. Use POST.', success: false });
  }

  const clientIp = getClientIp(req);

  // 1. Distributed/Sliding-Window IP Rate Limiting (max 10 orders per 10 minutes per IP)
  const ipRateLimit = await evaluateRateLimit(`order_ip_${clientIp}`, 10, 10 * 60 * 1000);
  setRateLimitHeaders(res, ipRateLimit);

  if (!ipRateLimit.allowed) {
    return res.status(429).json({
      error: 'لقد تجاوزت الحد المسموح به من الطلبات. يرجى الانتظار قليلاً.',
      success: false,
    });
  }

  const body = req.body as CreateOrderRequest;
  if (!body || typeof body !== 'object') {
    return res.status(400).json({ error: 'بيانات الطلب غير صالحة.', success: false });
  }

  // 2. Honeypot check
  if (body.hp) {
    return res.status(400).json({ error: 'تم رفض الطلب.', success: false });
  }

  // 3. Cloudflare Turnstile Bot Token Verification
  // When TURNSTILE_SECRET_KEY is configured, tokens are mandatory and validated.
  // Only fail closed when Turnstile is explicitly required via REQUIRE_TURNSTILE=true.
  const isTurnstileConfigured = Boolean(process.env.TURNSTILE_SECRET_KEY?.trim());
  const requireTurnstile = process.env.REQUIRE_TURNSTILE === 'true';
  const turnstileToken = body.turnstileToken || req.headers?.['x-turnstile-token'];

  if (requireTurnstile && !isTurnstileConfigured) {
    return res.status(503).json({
      error: 'خدمة الحماية ضد الروبوتات غير مهيأة حالياً في بيئة الإنتاج.',
      code: 'TURNSTILE_NOT_CONFIGURED',
      success: false,
    });
  }

  if (isTurnstileConfigured) {
    if (!turnstileToken) {
      return res.status(400).json({
        error: 'رمز التحقق من الروبوت (Turnstile) مطلوب لإتمام الطلب.',
        code: 'TURNSTILE_TOKEN_REQUIRED',
        success: false,
      });
    }
    const turnstileCheck = await verifyTurnstileToken(turnstileToken, clientIp);
    if (!turnstileCheck.success) {
      return res.status(400).json({ error: turnstileCheck.error || 'فشل التحقق الأمني من الروبوت.', success: false });
    }
  } else if (turnstileToken && turnstileToken !== 'dev-bypass-token') {
    const turnstileCheck = await verifyTurnstileToken(turnstileToken, clientIp);
    if (!turnstileCheck.success) {
      return res.status(400).json({ error: turnstileCheck.error || 'فشل التحقق الأمني.', success: false });
    }
  }

  const {
    storeId,
    items,
    customer,
    paymentMethod,
    promoCode,
    utm,
    bankTransferReceiptUrl,
    idempotencyKey,
    bankTransferReceiptFileName,
    bankTransferSenderName,
  } = body;

  if (!storeId || typeof storeId !== 'string' || storeId.length > 128) {
    return res.status(400).json({ error: 'معرف المتجر غير صالح.', success: false });
  }

  if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
    return res.status(400).json({ error: 'يرجى اختيار منتج واحد على الأقل (بحد أقصى 100).', success: false });
  }

  if (
    !customer ||
    typeof customer !== 'object' ||
    !customer.name?.trim() ||
    customer.name.length > 120 ||
    !customer.phone?.trim() ||
    !customer.city?.trim() ||
    customer.city.length > 100 ||
    !customer.address?.trim() ||
    customer.address.length > 400
  ) {
    return res.status(400).json({ error: 'يرجى إكمال بيانات العميل المطلوبة بشكل صحيح.', success: false });
  }

  const cleanPhone = normalizePhone(customer.phone);
  if (cleanPhone.length < 8 || cleanPhone.length > 25) {
    return res.status(400).json({ error: 'رقم هاتف العميل غير صحيح.', success: false });
  }

  // 4. Phone Rate Limiting (max 5 orders per 10 minutes per phone)
  const phoneRateLimit = await evaluateRateLimit(`order_phone_${cleanPhone}`, 5, 10 * 60 * 1000);
  if (!phoneRateLimit.allowed) {
    return res.status(429).json({
      error: 'تم تقديم عدة طلبات بهذا الرقم مؤخراً. يرجى الانتظار بضع دقائق.',
      success: false,
    });
  }

  const validPaymentMethods: PaymentMethodType[] = ['cod', 'bank_transfer', 'card', 'apple_pay', 'stc_pay'];
  if (!validPaymentMethods.includes(paymentMethod)) {
    return res.status(400).json({ error: 'طريقة الدفع المختارة غير صالحة.', success: false });
  }

  if (paymentMethod === 'bank_transfer' && !bankTransferReceiptUrl?.trim()) {
    return res.status(400).json({
      error: 'يرجى إرفاق إيصال التحويل البنكي لإتمام الطلب.',
      success: false,
    });
  }

  const db = getAdminFirestore();

  try {
    const result = await db.runTransaction(async (transaction: any) => {
      // 1. Read Store Document
      const storeRef = db.collection('stores').doc(storeId);
      const storeSnap = await transaction.get(storeRef);
      if (!storeSnap.exists) {
        throw new Error('المتجر المطلوب غير موجود.');
      }
      const storeData = storeSnap.data() || {};
      const settings = storeData.settings || {};

      // 1.0 Store Closed Guard: reject new orders when merchant has paused the store
      if (settings.isStoreClosed === true) {
        const closedErr: any = new Error('المتجر مغلق حالياً ولا يستقبل طلبات جديدة');
        closedErr.statusCode = 403;
        throw closedErr;
      }

      // 1a. Delivery Zone Evaluation (Radius & City safeguard)
      const zoneCheck = evaluateDeliveryZoneEligibility({
        deliveryType: customer.deliveryType,
        storeSettings: settings,
        customer: {
          city: customer.city,
          address: customer.address,
          googleMapsUrl: customer.googleMapsUrl,
        },
      });

      if (!zoneCheck.allowed) {
        throw new Error(zoneCheck.message || 'عذراً، موقع التوصيل المحدد خارج نطاق التوصيل المتاح لهذا المتجر.');
      }

      // 2. Read Private Store Config (promo codes, private keys)
      const privateConfigRef = storeRef.collection('private').doc('config');
      const privateSnap = await transaction.get(privateConfigRef);
      const privateData = privateSnap.exists ? privateSnap.data() || {} : {};

      // 1b. Idempotency Check: if key provided, check if order was already created
      const cleanIdempotencyKey = idempotencyKey ? String(idempotencyKey).trim() : '';
      if (cleanIdempotencyKey) {
        const idempDocRef = storeRef.collection('idempotency').doc(cleanIdempotencyKey);
        const idempSnap = await transaction.get(idempDocRef);
        if (idempSnap.exists) {
          const existingOrderId = idempSnap.data()?.orderId;
          if (existingOrderId) {
            const existingOrderRef = storeRef.collection('orders').doc(existingOrderId);
            const existingOrderSnap = await transaction.get(existingOrderRef);
            if (existingOrderSnap.exists) {
              const existingOrder = existingOrderSnap.data();
              return {
                isExisting: true,
                orderId: existingOrder.id,
                subtotal: existingOrder.subtotal,
                discountAmount: existingOrder.discountAmount,
                shippingFee: existingOrder.shippingFee,
                grandTotal: existingOrder.grandTotal,
                amountHalalas: Math.round(existingOrder.grandTotal * 100),
                status: existingOrder.status,
                order: existingOrder,
                settings,
                webhookSecret: privateData.webhookSecret,
              };
            }
          }
        }
      }

      // Combine private promos and public fallback promos
      const promoList = Array.isArray(privateData.promoCodes)
        ? privateData.promoCodes
        : Array.isArray(settings.promoCodes)
        ? settings.promoCodes
        : [];

      // 3. Fetch products from subcollection or fallback to store.products array
      const productSubcollection = storeRef.collection('products');
      const uniqueProductIds = Array.from(new Set(items.map((i) => i.productId)));
      const productSnaps = await Promise.all(
        uniqueProductIds.map((pid) => transaction.get(productSubcollection.doc(pid)))
      );

      const productMap = new Map<string, any>();
      productSnaps.forEach((snap, idx) => {
        if (snap.exists) {
          productMap.set(snap.id, snap.data());
        }
      });

      // Fallback to legacy array if subcollection docs not populated yet
      if (Array.isArray(storeData.products)) {
        storeData.products.forEach((p: any) => {
          if (!productMap.has(p.id)) {
            productMap.set(p.id, p);
          }
        });
      }

      // 4. Validate Stock and Compute Server Prices
      let subtotal = 0;
      const verifiedOrderItems: any[] = [];
      const stockUpdatesToApply: { ref?: any; prodId: string; newStock?: number; inStock: boolean }[] = [];
      let legacyProductsModified = false;
      const legacyProductsCopy = Array.isArray(storeData.products) ? [...storeData.products] : [];

      for (const item of items) {
        const rawQty = Number(item.qty);
        if (typeof rawQty !== 'number' || isNaN(rawQty) || rawQty <= 0 || !Number.isFinite(rawQty)) {
          throw new Error('الكمية المحددة لبعض المنتجات غير صالحة.');
        }
        // Clean quantity rounded to max 3 decimals (e.g., grams or fractional meters)
        const cleanQty = Math.round(rawQty * 1000) / 1000;

        const prod = productMap.get(item.productId);
        if (!prod) {
          throw new Error(`المنتج (${item.productId}) لم يعد متوفراً في المتجر.`);
        }

        if (prod.inStock === false) {
          throw new Error(`عذراً، المنتج "${prod.name}" نفد من المخزون حالياً.`);
        }

        // Check stock quantity if tracked
        if (typeof prod.stockQuantity === 'number') {
          if (prod.stockQuantity < cleanQty) {
            throw new Error(
              `الكمية المطلوبة من "${prod.name}" (${cleanQty}) غير متوفرة. المتبقي: ${prod.stockQuantity}`
            );
          }
          const remainingStock = Math.round((prod.stockQuantity - cleanQty) * 1000) / 1000;
          const stillInStock = remainingStock > 0;
          prod.stockQuantity = remainingStock;
          prod.inStock = stillInStock;

          const docSnap = productSnaps.find((s) => s.id === item.productId);
          if (docSnap && docSnap.exists) {
            stockUpdatesToApply.push({
              ref: productSubcollection.doc(item.productId),
              prodId: item.productId,
              newStock: remainingStock,
              inStock: stillInStock,
            });
          } else {
            const legacyIdx = legacyProductsCopy.findIndex((p: any) => p.id === item.productId);
            if (legacyIdx >= 0) {
              legacyProductsCopy[legacyIdx] = {
                ...legacyProductsCopy[legacyIdx],
                stockQuantity: remainingStock,
                inStock: stillInStock,
              };
              legacyProductsModified = true;
            }
          }
        }

        // Determine authentic server-side price (applying sale rules)
        const hasSale =
          typeof prod.salePrice === 'number' &&
          prod.salePrice > 0 &&
          prod.salePrice < prod.price;
        const unitPrice = hasSale ? prod.salePrice : prod.price;

        const lineTotal = Math.round(unitPrice * cleanQty * 100) / 100;
        subtotal = Math.round((subtotal + lineTotal) * 100) / 100;

        verifiedOrderItems.push({
          productId: prod.id,
          name: prod.name,
          variant: item.variant || '',
          price: unitPrice,
          quantity: cleanQty,
          imageUrl: prod.imageUrl || '',
          ...(prod.unit ? { unit: prod.unit } : {}),
        });
      }

      // 5. Server-side Promo Code Validation
      let discountAmount = 0;
      let appliedPromoCode: string | undefined;

      if (promoCode && typeof promoCode === 'string') {
        const cleanCode = promoCode.trim().toUpperCase();
        const promo = promoList.find(
          (p: any) => p.code?.toUpperCase() === cleanCode && p.active !== false
        );

        if (promo) {
          // Check expiry
          const isExpired = promo.expiryDate && new Date(promo.expiryDate).getTime() < Date.now();
          // Check min order
          const meetsMinOrder = !promo.minOrderAmount || subtotal >= promo.minOrderAmount;
          // Check max uses
          const usageCount = promo.usageCount || 0;
          const withinUsageLimit = !promo.maxUses || usageCount < promo.maxUses;

          if (!isExpired && meetsMinOrder && withinUsageLimit) {
            if (promo.type === 'percentage') {
              const pct = Math.min(100, Math.max(0, Number(promo.value) || 0));
              discountAmount = Math.round((subtotal * pct) / 100);
            } else {
              discountAmount = Math.min(subtotal, Math.max(0, Number(promo.value) || 0));
            }
            appliedPromoCode = cleanCode;

            // Increment usage count in private config
            promo.usageCount = usageCount + 1;
            transaction.set(privateConfigRef, { promoCodes: promoList }, { merge: true });
          }
        }
      }

      // 6. Server-side Shipping Fee Calculation (consistent with frontend & pickup rules)
      const isPickup = customer.deliveryType === 'pickup';
      const discountedSubtotal = Math.round(Math.max(0, subtotal - discountAmount) * 100) / 100;
      const freeShippingThreshold = Number(settings.freeShippingThreshold) || 0;
      const standardShippingRate =
        typeof settings.shippingFee === 'number'
          ? Number(settings.shippingFee)
          : Number(settings.standardShippingRate) || 0;
      const qualifiesForFreeShipping =
        !isPickup &&
        (freeShippingThreshold > 0
          ? discountedSubtotal >= freeShippingThreshold
          : standardShippingRate === 0);
      const shippingFee = isPickup ? 0 : qualifiesForFreeShipping ? 0 : standardShippingRate;

      // 7. Determine ZATCA compliance type, VAT breakdown, and Grand Total
      const preVatTotal = Math.round((discountedSubtotal + shippingFee) * 100) / 100;
      const complianceType: 'non_registered' | 'phase_1' | 'phase_2' =
        settings.zatcaComplianceType || (settings.vatNumber ? 'phase_1' : 'non_registered');

      let vatAmount = 0;
      let vatRate = 0;
      let grandTotal = preVatTotal;
      if (complianceType !== 'non_registered') {
        const effectiveRate = Number(settings.vatRate) > 0 ? Number(settings.vatRate) : 0.15;
        vatRate = effectiveRate;
        const pricesIncludeVat = settings.pricesIncludeVat ?? true;
        if (pricesIncludeVat) {
          const net = Math.round((preVatTotal / (1 + effectiveRate)) * 100) / 100;
          vatAmount = Math.round((preVatTotal - net) * 100) / 100;
          grandTotal = preVatTotal;
        } else {
          vatAmount = Math.round(preVatTotal * effectiveRate * 100) / 100;
          grandTotal = Math.round((preVatTotal + vatAmount) * 100) / 100;
        }
      }

      // 8. Generate Unique Order ID with Collision Check
      let orderId = '';
      let isUnique = false;
      let attempts = 0;

      while (!isUnique && attempts < 5) {
        attempts++;
        const randHex = Math.random().toString(36).substring(2, 6).toUpperCase();
        const timePart = Date.now().toString(36).slice(-4).toUpperCase();
        const candidateId = `ORD-${randHex}${timePart}`;
        const orderRef = storeRef.collection('orders').doc(candidateId);
        const orderSnap = await transaction.get(orderRef);
        if (!orderSnap.exists) {
          orderId = candidateId;
          isUnique = true;
        }
      }

      if (!orderId) {
        orderId = `ORD-${Date.now()}`;
      }

      // 9. Initial Order Status
      const isOnlinePayment = ['card', 'apple_pay', 'stc_pay'].includes(paymentMethod);
      const isBankTransfer = paymentMethod === 'bank_transfer';
      const initialStatus = isOnlinePayment ? 'Pending Payment' : 'Received';
      const initialPaymentStatus = isBankTransfer
        ? 'pending_receipt_review'
        : isOnlinePayment
        ? 'pending_payment'
        : 'cash_on_delivery';

      const itemsSummary = verifiedOrderItems
        .map((i) => `${i.quantity}x ${i.name}${i.variant ? ` (${i.variant})` : ''} - ${i.price * i.quantity} ${settings.currency || 'ر.س'}`)
        .join(', ');

      const timestamp = new Date().toISOString();

      const deliveryPin = String(1000 + Math.floor(Math.random() * 9000));

      const fullOrderRecord = {
        id: orderId,
        storeId,
        storeSlug: storeData.slug || settings.storeSlug || '',
        timestamp,
        deliveryPin,
        customerName: customer.name.trim(),
        customerPhone: cleanPhone,
        city: isPickup ? settings.city || customer.city.trim() : customer.city.trim(),
        deliveryAddress: isPickup
          ? settings.storePickupAddress || 'استلام مباشر من مقر المتجر'
          : customer.address.trim(),
        landmarkNotes: customer.landmark?.trim() || '',
        paymentMethod,
        paymentStatus: initialPaymentStatus,
        bankTransferReceiptUrl: isBankTransfer ? bankTransferReceiptUrl?.trim() || '' : null,
        bankTransferReceiptFileName: isBankTransfer ? bankTransferReceiptFileName?.trim() || '' : null,
        bankTransferSenderName: isBankTransfer ? bankTransferSenderName?.trim() || '' : null,
        itemsSummary,
        items: verifiedOrderItems,
        subtotal,
        discountCode: appliedPromoCode || null,
        discountAmount: discountAmount > 0 ? discountAmount : 0,
        shippingFee,
        grandTotal,
        vatAmount,
        vatRate,
        zatcaComplianceType: complianceType,
        status: initialStatus,
        trackingNotes: isBankTransfer
          ? 'تحويل بنكي — تم إرفاق إيصال التحويل وبانتظار مراجعة التاجر واعتماد الدفع.'
          : isOnlinePayment
          ? 'في انتظار استكمال الدفع الإلكتروني'
          : 'تم استلام الطلب وتأكيده بنجاح.',
        googleMapsUrl: customer.googleMapsUrl?.trim() || '',
        deliveryType: customer.deliveryType === 'pickup' ? 'pickup' : 'delivery',
        utm: utm || {},
        createdAt: timestamp,
        returnStatus: null,
        returnEligibleUntil: null,
      };

      // 10. Persist Full Order
      const newOrderDocRef = storeRef.collection('orders').doc(orderId);
      transaction.set(newOrderDocRef, fullOrderRecord);

      // 10b. Persist Idempotency Record
      if (cleanIdempotencyKey) {
        const idempDocRef = storeRef.collection('idempotency').doc(cleanIdempotencyKey);
        transaction.set(idempDocRef, {
          orderId,
          createdAt: timestamp,
        });
      }

      // 11. Persist Stock Decrements (subcollection + legacy array fallback)
      for (const update of stockUpdatesToApply) {
        if (update.ref) {
          transaction.update(update.ref, {
            stockQuantity: update.newStock,
            inStock: update.inStock,
          });
        }
      }
      if (legacyProductsModified) {
        transaction.update(storeRef, {
          products: legacyProductsCopy,
          updatedAt: timestamp,
        });
      }

      // 12. Persist Minimal Public Tracking Projection (no customer PII)
      const trackingDocRef = db.collection('tracking').doc(orderId);
      transaction.set(trackingDocRef, {
        orderId,
        storeId,
        status: initialStatus,
        timestamp,
        itemsSummary,
        subtotal,
        discountAmount,
        shippingFee,
        grandTotal,
        paymentMethod,
        trackingNotes: fullOrderRecord.trackingNotes,
        phoneLast4: cleanPhone.slice(-4),
        returnStatus: null,
        returnEligibleUntil: null,
      });

      // 12b. Atomically enqueue durable notification job for immediately actionable orders (skip Pending Payment)
      if (initialStatus === 'Received') {
        enqueueNotificationJobInTransaction(transaction, storeRef, {
          storeId,
          orderId,
          eventType: 'order.created',
          order: fullOrderRecord,
          settings,
          webhookSecret: privateData.webhookSecret,
        });
      }

      return {
        isExisting: false,
        orderId,
        subtotal,
        discountAmount,
        shippingFee,
        grandTotal,
        amountHalalas: Math.round(grandTotal * 100),
        status: initialStatus,
        order: fullOrderRecord,
        settings,
        webhookSecret: privateData.webhookSecret,
      };
    });

    // 13. Reliably dispatch server-side merchant notifications (FCM Push, Resend Email, Telegram, Signed Webhook)
    // Skip for idempotent replays and Pending Payment online orders (which notify on Paid webhook/verification).
    if (!result.isExisting && result.status === 'Received') {
      await scheduleNotificationDispatch(() =>
        processNotificationJob({
          storeId,
          orderId: result.orderId,
          eventType: 'order.created',
          order: result.order,
          settings: result.settings,
          webhookSecret: result.webhookSecret,
        })
      );
    }

    return res.status(200).json({
      success: true,
      orderId: result.orderId,
      subtotal: result.subtotal,
      discountAmount: result.discountAmount,
      shippingFee: result.shippingFee,
      grandTotal: result.grandTotal,
      amountHalalas: result.amountHalalas,
      status: result.status,
      order: result.order,
    });
  } catch (err: any) {
    console.error('Order creation transaction failed:', err);
    const statusCode = typeof err?.statusCode === 'number' ? err.statusCode : 400;
    return res.status(statusCode).json({
      error: err.message || 'فشلت معالجة الطلب في الخادم.',
      success: false,
    });
  }
}
