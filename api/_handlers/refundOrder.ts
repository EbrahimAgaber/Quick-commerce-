import { getAdminFirestore, getAdminAuth } from '../_firebaseAdmin.js';
import { handleCors, evaluateRateLimit, setRateLimitHeaders, getClientIp } from '../_security.js';

export default async function handler(req: any, res: any) {
  if (!handleCors(req, res)) {
    if (res.writableEnded || res.headersSent || (res as any)._corsPreflightHandled) return;
    return res.status(403).json({ error: 'Origin not allowed.', success: false });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed. Use POST.', success: false });
  }

  const clientIp = getClientIp(req);
  const ipLimit = await evaluateRateLimit(`refund_ip_${clientIp}`, 20, 10 * 60 * 1000);
  setRateLimitHeaders(res, ipLimit);
  if (!ipLimit.allowed) {
    return res.status(429).json({ error: 'Too many refund requests. Please wait.', success: false });
  }

  // 1. Authenticate Merchant
  const authHeader = req.headers?.authorization || req.headers?.Authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required to process refunds.', success: false });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  let merchantUid = '';
  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    merchantUid = decoded.uid;
  } catch {
    return res.status(401).json({ error: 'Invalid merchant authentication token.', success: false });
  }

  const { storeId, orderId, amount, reason, manualConfirm } = req.body || {};
  if (!storeId || !orderId) {
    return res.status(400).json({ error: 'storeId and orderId are required.', success: false });
  }

  const db = getAdminFirestore();

  try {
    let storeRef = db.collection('stores').doc(storeId);
    let storeSnap = await storeRef.get();
    if (!storeSnap.exists) {
      const slugQuery = await db.collection('stores').where('slug', '==', storeId).limit(1).get();
      if (!slugQuery.empty) {
        storeRef = slugQuery.docs[0].ref;
        storeSnap = slugQuery.docs[0];
      } else {
        return res.status(404).json({ error: 'Store not found.', success: false });
      }
    }

    // Verify ownership
    if (storeSnap.data()?.ownerId !== merchantUid) {
      return res.status(403).json({ error: 'You are not authorized to refund orders for this store.', success: false });
    }

    const orderRef = storeRef.collection('orders').doc(orderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) {
      return res.status(404).json({ error: 'Order not found.', success: false });
    }

    const orderData = orderSnap.data() || {};
    const refundableStatuses = ['Paid', 'In Progress', 'Out for Delivery', 'Delivered', 'Return Requested', 'Partially Refunded'];
    if (!refundableStatuses.includes(orderData.status)) {
      return res.status(400).json({
        error: 'يمكن استرداد قيمة الطلبات المدفوعة، المستلمة، أو التي عليها طلب استرجاع فقط.',
        success: false
      });
    }

    const grandTotalSar = Math.round(Number(orderData.grandTotal || 0) * 100) / 100;
    const alreadyRefundedSar = Math.round(Math.max(0, Number(orderData.refundedAmount || 0)) * 100) / 100;
    const remainingSar = Math.round(Math.max(0, grandTotalSar - alreadyRefundedSar) * 100) / 100;

    if (remainingSar <= 0) {
      return res.status(400).json({
        error: 'تم استرداد كامل قيمة هذا الطلب مسبقاً.',
        success: false,
      });
    }

    const requestedSar =
      amount !== undefined && amount !== null && amount !== ''
        ? Math.round(Number(amount) * 100) / 100
        : remainingSar;

    if (!Number.isFinite(requestedSar) || requestedSar <= 0) {
      return res.status(400).json({
        error: 'مبلغ الاسترداد يجب أن يكون أكبر من صفر.',
        success: false,
      });
    }

    const refundAmountHalalas = Math.round(requestedSar * 100);
    const remainingHalalas = Math.round(remainingSar * 100);
    if (refundAmountHalalas > remainingHalalas) {
      return res.status(400).json({
        error: `مبلغ الاسترداد (${requestedSar} ر.س) يتجاوز الرصيد المتبقي القابل للاسترداد (${remainingSar} ر.س).`,
        success: false,
      });
    }

    const paymentId = orderData.paymentId;
    const isPaylinkOrder = Boolean(
      orderData.paylinkTransactionNo ||
        orderData.paylinkUrl ||
        orderData.paymentGateway === 'paylink' ||
        String(orderData.paymentMethod || '').toLowerCase().includes('paylink') ||
        (typeof paymentId === 'string' && paymentId.startsWith('sim_paylink_'))
    );
    const isElectronicPayment = Boolean(paymentId);
    let refundResultId = `manual_refund_${Date.now()}`;

    if (isPaylinkOrder) {
      if (!manualConfirm) {
        return res.status(400).json({
          success: false,
          code: 'PAYLINK_MANUAL_REFUND_REQUIRED',
          gateway: 'paylink',
          transactionNo: orderData.paylinkTransactionNo || paymentId || null,
          error:
            'الاسترداد الآلي غير متاح لطلبات Paylink عبر بوابة Moyasar. يرجى تنفيذ الاسترداد من لوحة تحكم Paylink ثم إعادة التأكيد يدوياً.',
        });
      }
      refundResultId = `paylink_manual_refund_${Date.now()}`;
    } else if (isElectronicPayment) {
      // If Moyasar electronic payment ID exists, trigger gateway refund via Moyasar
      // Resolve merchant Moyasar secret key
      const privatePaymentRef = storeRef.collection('private').doc('payment');
      const privatePaymentSnap = await privatePaymentRef.get();
      let secretKey = process.env.MOYASAR_SECRET_KEY || '';
      if (privatePaymentSnap.exists) {
        const pData = privatePaymentSnap.data() || {};
        if (pData.moyasarSecretKey) secretKey = pData.moyasarSecretKey;
        else if (pData.secretKey) secretKey = pData.secretKey;
      }

      if (!secretKey) {
        return res.status(500).json({ error: 'Merchant Moyasar secret key is not configured.', success: false });
      }

      const moyasarApiUrl = process.env.MOYASAR_API_URL || 'https://api.moyasar.com/v1';
      const authHeaderMoyasar = 'Basic ' + Buffer.from(`${secretKey}:`).toString('base64');

      const moyasarRes = await fetch(`${moyasarApiUrl}/payments/${paymentId}/refund`, {
        method: 'POST',
        headers: {
          Authorization: authHeaderMoyasar,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: refundAmountHalalas,
          description: reason || 'Merchant requested refund',
        }),
      });

      if (!moyasarRes.ok) {
        const errData = await moyasarRes.json();
        return res.status(400).json({
          error: errData?.message || 'Moyasar gateway rejected the refund request.',
          success: false,
        });
      }

      const refundResult = await moyasarRes.json();
      refundResultId = refundResult.id || refundResultId;
    }

    const nowIso = new Date().toISOString();
    const txOutcome = await db.runTransaction(async (transaction: any) => {
      const freshSnap = await transaction.get(orderRef);
      const freshData = freshSnap.data() || {};
      const freshAlready = Math.round(Math.max(0, Number(freshData.refundedAmount || 0)) * 100) / 100;
      const freshGrand = Math.round(Number(freshData.grandTotal || 0) * 100) / 100;
      const freshRemainingHalalas = Math.round(Math.max(0, freshGrand - freshAlready) * 100);
      if (refundAmountHalalas > freshRemainingHalalas) {
        throw new Error('تجاوز الرصيد المتبقي للاسترداد بسبب عملية متزامنة.');
      }

      const cumulativeRefunded = Math.round((freshAlready + requestedSar) * 100) / 100;
      const isFullRefund = Math.round(cumulativeRefunded * 100) >= Math.round(freshGrand * 100);
      const newStatus = isFullRefund ? 'Refunded' : 'Partially Refunded';
      const newPaymentStatus = isFullRefund ? 'refunded' : 'partially_refunded';
      const prevHistory = Array.isArray(freshData.refundHistory) ? freshData.refundHistory : [];
      const nextHistory = [
        ...prevHistory,
        { id: refundResultId, amount: requestedSar, reason: reason || '', createdAt: nowIso },
      ];

      transaction.update(orderRef, {
        status: newStatus,
        paymentStatus: newPaymentStatus,
        returnStatus: 'completed',
        refundedAmount: cumulativeRefunded,
        refundReason: reason || '',
        refundedAt: nowIso,
        refundHistory: nextHistory,
        updatedAt: nowIso,
      });

      const refundDocRef = orderRef.collection('refunds').doc();
      transaction.set(refundDocRef, {
        id: refundResultId,
        amountHalalas: refundAmountHalalas,
        amountSar: requestedSar,
        reason: reason || '',
        paymentMethod: freshData.paymentMethod || 'Manual / Cash',
        createdAt: nowIso,
      });

      return { newStatus, newPaymentStatus, cumulativeRefunded };
    });

    // Synchronize minimal public tracking projection
    try {
      const trackingRef = db.collection('tracking').doc(orderId);
      await trackingRef.update({
        status: txOutcome.newStatus,
        paymentStatus: txOutcome.newPaymentStatus,
        returnStatus: 'completed',
        trackingNotes: `تم استرداد المبلغ (${requestedSar} ريال) بنجاح.`,
        updatedAt: nowIso,
      });
    } catch (trackErr) {
      console.warn('Tracking projection refund update notice:', trackErr);
    }

    return res.status(200).json({
      success: true,
      status: txOutcome.newStatus,
      paymentStatus: txOutcome.newPaymentStatus,
      refundedAmount: requestedSar,
      cumulativeRefundedAmount: txOutcome.cumulativeRefunded,
      orderId,
    });
  } catch (err: any) {
    console.error('Refund processing error:', err);
    return res.status(500).json({ error: 'Internal error processing refund.', success: false });
  }
}
