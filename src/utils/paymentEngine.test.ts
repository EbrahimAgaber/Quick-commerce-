import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOrderTotals,
  computeMerchantPaymentSummary,
  evaluatePaymentReconciliation,
  evaluateRefundRequest,
  isValidExternalPaymentUrl,
  resolvePaymentMethodId,
  validateCardDetails,
} from './paymentEngine';
import type { Order, PromoCode } from '../types/store';

describe('paymentEngine — pricing & promos', () => {
  const promos: PromoCode[] = [
    { code: 'SAVE20', type: 'percentage', value: 20, active: true, minOrderAmount: 100 },
    { code: 'FLAT50', type: 'fixed', value: 50, active: true, maxUses: 2, usageCount: 2 },
    { code: 'OLD', type: 'percentage', value: 10, active: true, expiryDate: '2020-01-01T00:00:00Z' },
  ];

  it('applies sale price and checks free-shipping threshold against discountedSubtotal', () => {
    const res = calculateOrderTotals({
      items: [{ unitPrice: 360, salePrice: 280, qty: 1 }],
      deliveryType: 'delivery',
      standardShippingRate: 20,
      freeShippingThreshold: 250,
      promoCode: 'SAVE20',
      availablePromoCodes: promos,
    });
    // 280 - 20% (56) = 224 < 250 threshold -> shipping fee applies (20) -> grandTotal 244
    assert.equal(res.subtotal, 280);
    assert.equal(res.discountAmount, 56);
    assert.equal(res.discountedSubtotal, 224);
    assert.equal(res.qualifiesForFreeShipping, false);
    assert.equal(res.shippingFee, 20);
    assert.equal(res.grandTotal, 244);
    assert.equal(res.amountHalalas, 24400);
  });

  it('always sets shippingFee to 0 for store pickup', () => {
    const res = calculateOrderTotals({
      items: [{ unitPrice: 100, qty: 1 }],
      deliveryType: 'pickup',
      standardShippingRate: 25,
      freeShippingThreshold: 300,
    });
    assert.equal(res.shippingFee, 0);
    assert.equal(res.grandTotal, 100);
    assert.equal(res.amountHalalas, 10000);
  });

  it('rejects expired and maxed-out promo codes', () => {
    const expired = calculateOrderTotals({
      items: [{ unitPrice: 200, qty: 1 }],
      promoCode: 'OLD',
      availablePromoCodes: promos,
    });
    assert.equal(expired.discountAmount, 0);
    assert.ok(expired.promoRejectionReason?.includes('صلاحية'));

    const maxed = calculateOrderTotals({
      items: [{ unitPrice: 200, qty: 1 }],
      promoCode: 'FLAT50',
      availablePromoCodes: promos,
    });
    assert.equal(maxed.discountAmount, 0);
    assert.ok(maxed.promoRejectionReason?.includes('استنفاد'));
  });
});

describe('paymentEngine — reconciliation security checks', () => {
  const baseInput = {
    orderId: 'ORD-1001',
    storeId: 'store_aurora_01',
    storeSlug: 'aurora',
    orderGrandTotal: 280,
    orderStatus: 'Pending Payment' as const,
    paymentId: 'pay_test_123',
    paymentStatus: 'paid',
    paymentCurrency: 'SAR',
    paymentAmountHalalas: 28000,
    metadataOrderId: 'ORD-1001',
    metadataStoreId: 'store_aurora_01',
    existingClaim: null,
  };

  it('approves valid SAR payment matching exact halalas and metadata', () => {
    const res = evaluatePaymentReconciliation(baseInput);
    assert.equal(res.valid, true);
    assert.equal(res.action, 'mark_paid');
    assert.equal(res.shouldReleaseStock, false);
  });

  it('fails closed when currency is missing or non-SAR', () => {
    assert.equal(
      evaluatePaymentReconciliation({ ...baseInput, paymentCurrency: undefined }).valid,
      false
    );
    assert.equal(
      evaluatePaymentReconciliation({ ...baseInput, paymentCurrency: 'USD' }).valid,
      false
    );
  });

  it('fails closed when metadata orderId or storeId is missing or mismatched', () => {
    assert.equal(
      evaluatePaymentReconciliation({ ...baseInput, metadataOrderId: undefined }).valid,
      false
    );
    assert.equal(
      evaluatePaymentReconciliation({ ...baseInput, metadataStoreId: 'other_store' }).valid,
      false
    );
  });

  it('rejects amount mismatch even by 1 halala', () => {
    const res = evaluatePaymentReconciliation({ ...baseInput, paymentAmountHalalas: 27999 });
    assert.equal(res.valid, false);
    assert.equal(res.statusCode, 400);
  });

  it('blocks replay attack when paymentId already claimed by another order', () => {
    const res = evaluatePaymentReconciliation({
      ...baseInput,
      existingClaim: { orderId: 'ORD-9999', storeId: 'store_aurora_01' },
    });
    assert.equal(res.valid, false);
    assert.equal(res.statusCode, 409);
  });

  it('blocks marking a Cancelled order as Paid', () => {
    const res = evaluatePaymentReconciliation({
      ...baseInput,
      orderStatus: 'Cancelled',
    });
    assert.equal(res.valid, false);
    assert.equal(res.statusCode, 409);
  });

  it('signals stock release on failed or voided payment', () => {
    const res = evaluatePaymentReconciliation({
      ...baseInput,
      paymentStatus: 'failed',
    });
    assert.equal(res.valid, true);
    assert.equal(res.action, 'mark_failed');
    assert.equal(res.shouldReleaseStock, true);
  });
});

describe('paymentEngine — cumulative refund bounds', () => {
  it('handles two 50% partial refunds and transitions to Refunded on the second', () => {
    const first = evaluateRefundRequest({
      orderStatus: 'Paid',
      grandTotal: 200,
      alreadyRefundedAmount: 0,
      requestedAmount: 100,
    });
    assert.equal(first.valid, true);
    assert.equal(first.isFullRefund, false);
    assert.equal(first.nextOrderStatus, 'Partially Refunded');
    assert.equal(first.nextPaymentStatus, 'partially_refunded');
    assert.equal(first.remainingRefundableAfter, 100);

    const second = evaluateRefundRequest({
      orderStatus: 'Partially Refunded',
      grandTotal: 200,
      alreadyRefundedAmount: 100,
      requestedAmount: 100,
    });
    assert.equal(second.valid, true);
    assert.equal(second.isFullRefund, true);
    assert.equal(second.nextOrderStatus, 'Refunded');
    assert.equal(second.nextPaymentStatus, 'refunded');
    assert.equal(second.remainingRefundableAfter, 0);
  });

  it('rejects negative, zero, and over-refund requests', () => {
    assert.equal(
      evaluateRefundRequest({ orderStatus: 'Paid', grandTotal: 200, requestedAmount: 0 }).valid,
      false
    );
    assert.equal(
      evaluateRefundRequest({
        orderStatus: 'Partially Refunded',
        grandTotal: 200,
        alreadyRefundedAmount: 150,
        requestedAmount: 60,
      }).valid,
      false
    );
  });
});

describe('paymentEngine — card validation, URL safety & method resolution', () => {
  it('validates Saudi Mada BIN and Luhn checksum', () => {
    const validMada = validateCardDetails({
      holderName: 'Sara Alshammari',
      number: '5888450000000003', // 588845 is official SAMA Mada BIN, Luhn-valid
      expiry: '12/29',
      cvv: '123',
      now: new Date('2026-06-01T00:00:00Z'),
    });
    assert.equal(validMada.brand, 'mada');
    assert.equal(validMada.valid, true);
    assert.equal(validMada.last4, '0003');

    const expiredCard = validateCardDetails({
      holderName: 'Sara Alshammari',
      number: '5888450000000003',
      expiry: '01/25',
      cvv: '123',
      now: new Date('2026-06-01T00:00:00Z'),
    });
    assert.equal(expiredCard.valid, false);
    assert.ok(expiredCard.errors.expiry);
  });

  it('strictly allows only https external payment URLs', () => {
    assert.equal(isValidExternalPaymentUrl('https://pay.example.sa/link/abc'), true);
    assert.equal(isValidExternalPaymentUrl('http://pay.example.sa/link/abc'), false);
    assert.equal(isValidExternalPaymentUrl('javascript:alert(1)'), false);
    assert.equal(isValidExternalPaymentUrl('data:text/html,hi'), false);
  });

  it('resolves canonical and Arabic payment method strings cleanly', () => {
    assert.equal(resolvePaymentMethodId('بطاقات مدى / فيزا / Apple Pay'), 'card');
    assert.equal(resolvePaymentMethodId('Apple Pay'), 'apple_pay');
    assert.equal(resolvePaymentMethodId('تحويل بنكي فوري'), 'bank_transfer');
    assert.equal(resolvePaymentMethodId('الدفع عند الاستلام'), 'cod');
  });

  it('computes merchant payment summary accurately', () => {
    const sampleOrders: Order[] = [
      {
        id: 'ORD-1',
        timestamp: '2026-10-01T10:00:00Z',
        customerName: 'A',
        customerPhone: '0500000001',
        city: 'الرياض',
        deliveryAddress: 'حي العليا',
        paymentMethod: 'card',
        paymentStatus: 'paid',
        itemsSummary: '1x A',
        items: [],
        subtotal: 300,
        shippingFee: 0,
        grandTotal: 300,
        status: 'Paid',
      },
      {
        id: 'ORD-2',
        timestamp: '2026-10-01T11:00:00Z',
        customerName: 'B',
        customerPhone: '0500000002',
        city: 'الرياض',
        deliveryAddress: 'حي الملقا',
        paymentMethod: 'bank_transfer',
        paymentStatus: 'pending_receipt_review',
        itemsSummary: '1x B',
        items: [],
        subtotal: 150,
        shippingFee: 20,
        grandTotal: 170,
        status: 'Received',
      },
      {
        id: 'ORD-3',
        timestamp: '2026-10-01T12:00:00Z',
        customerName: 'C',
        customerPhone: '0500000003',
        city: 'جدة',
        deliveryAddress: 'حي الشاطئ',
        paymentMethod: 'card',
        paymentStatus: 'pending_payment',
        itemsSummary: '1x C',
        items: [],
        subtotal: 120,
        shippingFee: 20,
        grandTotal: 140,
        status: 'Pending Payment',
      },
    ];

    const summary = computeMerchantPaymentSummary(sampleOrders);
    assert.equal(summary.totalPaidOnline, 300);
    assert.equal(summary.pendingBankReviewCount, 1);
    assert.equal(summary.pendingOnlinePaymentCount, 1);
    assert.equal(summary.totalPendingPayment, 310);
    assert.equal(summary.paidOrdersCount, 1);
  });
});
