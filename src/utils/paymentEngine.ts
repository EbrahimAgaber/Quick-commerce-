import { Order, OrderStatus, PromoCode } from '../types/store';
import {
  CardBrand,
  detectCardBrand,
  sanitizeCardNumber,
  validateLuhnChecksum,
} from './paymentBinDetector';

export type NormalizedPaymentMethod =
  | 'cod'
  | 'bank_transfer'
  | 'card'
  | 'apple_pay'
  | 'stc_pay';

export interface PaymentMethodMeta {
  id: NormalizedPaymentMethod;
  titleAr: string;
  subtitleAr: string;
  badgeAr?: string;
  instantConfirmation: boolean;
}

export const PAYMENT_METHOD_CATALOG: Record<NormalizedPaymentMethod, PaymentMethodMeta> = {
  card: {
    id: 'card',
    titleAr: 'بطاقة مدى / فيزا / ماستركارد',
    subtitleAr: 'دفع إلكتروني فوري ومشفّر مع تأكيد تلقائي للطلب',
    badgeAr: 'تأكيد فوري',
    instantConfirmation: true,
  },
  apple_pay: {
    id: 'apple_pay',
    titleAr: 'Apple Pay',
    subtitleAr: 'دفع سريع بلمسة واحدة عبر محفظة أبل',
    badgeAr: 'سريع',
    instantConfirmation: true,
  },
  stc_pay: {
    id: 'stc_pay',
    titleAr: 'STC Pay',
    subtitleAr: 'الدفع الفوري عبر محفظة STC Pay الرقمية',
    instantConfirmation: true,
  },
  bank_transfer: {
    id: 'bank_transfer',
    titleAr: 'تحويل بنكي مباشر',
    subtitleAr: 'حوّل للمتجر وأرفق إيصال التحويل لاعتماد الطلب',
    instantConfirmation: false,
  },
  cod: {
    id: 'cod',
    titleAr: 'الدفع عند الاستلام',
    subtitleAr: 'ادفع نقداً أو بالشبكة لمندوب التوصيل عند وصول الطلب',
    instantConfirmation: false,
  },
};

export function resolvePaymentMethodId(raw?: string): NormalizedPaymentMethod {
  const value = (raw || '').trim().toLowerCase();
  if (value === 'apple_pay') return 'apple_pay';
  if (value === 'stc_pay' || value.includes('stc')) return 'stc_pay';
  if (
    value === 'card' ||
    value.includes('مدى') ||
    value.includes('mada') ||
    value.includes('بطاق') ||
    value.includes('فيزا') ||
    value.includes('visa') ||
    value.includes('mastercard') ||
    value.includes('إلكترون') ||
    value.includes('online') ||
    value.includes('moyasar')
  ) {
    return 'card';
  }
  if (value.includes('apple pay') || value.includes('أبل باي')) {
    return 'apple_pay';
  }
  if (
    value === 'bank_transfer' ||
    value.includes('تحويل') ||
    value.includes('بنك') ||
    value.includes('bank')
  ) {
    return 'bank_transfer';
  }
  return 'cod';
}

export function isOnlinePaymentMethod(method?: string): boolean {
  const id = resolvePaymentMethodId(method);
  return id === 'card' || id === 'apple_pay' || id === 'stc_pay';
}

export function isBankTransferMethod(method?: string): boolean {
  return resolvePaymentMethodId(method) === 'bank_transfer';
}

export function isCodMethod(method?: string): boolean {
  return resolvePaymentMethodId(method) === 'cod';
}

export function getPaymentMethodLabel(method?: string): string {
  const id = resolvePaymentMethodId(method);
  return PAYMENT_METHOD_CATALOG[id].titleAr;
}

/**
 * Validates that an external merchant payment link uses strict HTTPS.
 * Blocks javascript:, data:, http:, and malformed URLs.
 */
export function isValidExternalPaymentUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function roundMoney(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export function toHalalas(sarAmount: number): number {
  return Math.round(roundMoney(sarAmount) * 100);
}

export interface PricedLineItem {
  unitPrice: number;
  salePrice?: number;
  qty: number;
}

export interface OrderPricingInput {
  items: PricedLineItem[];
  deliveryType?: 'delivery' | 'pickup';
  standardShippingRate?: number;
  freeShippingThreshold?: number;
  promoCode?: string;
  availablePromoCodes?: PromoCode[];
  nowMs?: number;
}

export interface OrderPricingResult {
  subtotal: number;
  discountAmount: number;
  appliedPromoCode?: string;
  promoRejectionReason?: string;
  discountedSubtotal: number;
  shippingFee: number;
  qualifiesForFreeShipping: boolean;
  amountRemainingForFreeShipping: number;
  grandTotal: number;
  amountHalalas: number;
}

export function calculateOrderTotals(input: OrderPricingInput): OrderPricingResult {
  const nowMs = input.nowMs ?? Date.now();
  let subtotal = 0;

  for (const item of input.items || []) {
    const qty = Number(item.qty);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const hasSale =
      typeof item.salePrice === 'number' &&
      item.salePrice > 0 &&
      item.salePrice < item.unitPrice;
    const effectivePrice = hasSale ? item.salePrice! : item.unitPrice;
    subtotal = roundMoney(subtotal + roundMoney(effectivePrice * qty));
  }

  let discountAmount = 0;
  let appliedPromoCode: string | undefined;
  let promoRejectionReason: string | undefined;

  if (input.promoCode && input.promoCode.trim()) {
    const cleanCode = input.promoCode.trim().toUpperCase();
    const promo = (input.availablePromoCodes || []).find(
      (p) => p.code?.trim().toUpperCase() === cleanCode && p.active !== false
    );

    if (!promo) {
      promoRejectionReason = 'كوبون الخصم غير صحيح أو غير مفعل.';
    } else if (promo.expiryDate && new Date(promo.expiryDate).getTime() < nowMs) {
      promoRejectionReason = 'انتهت صلاحية كوبون الخصم.';
    } else if (promo.minOrderAmount && subtotal < promo.minOrderAmount) {
      promoRejectionReason = `الحد الأدنى لتطبيق هذا الكوبون هو ${promo.minOrderAmount} ر.س.`;
    } else if (promo.maxUses && (promo.usageCount || 0) >= promo.maxUses) {
      promoRejectionReason = 'تم استنفاد الحد الأقصى لاستخدام هذا الكوبون.';
    } else {
      appliedPromoCode = promo.code;
      if (promo.type === 'percentage') {
        const pct = Math.min(100, Math.max(0, Number(promo.value) || 0));
        discountAmount = roundMoney((subtotal * pct) / 100);
      } else {
        discountAmount = roundMoney(Math.min(subtotal, Math.max(0, Number(promo.value) || 0)));
      }
    }
  }

  const discountedSubtotal = roundMoney(Math.max(0, subtotal - discountAmount));
  const isPickup = input.deliveryType === 'pickup';
  const freeThreshold = Math.max(0, Number(input.freeShippingThreshold) || 0);
  const baseShipping = Math.max(0, Number(input.standardShippingRate) || 0);
  const qualifiesForFreeShipping =
    !isPickup && freeThreshold > 0 && discountedSubtotal >= freeThreshold;
  const shippingFee = isPickup ? 0 : qualifiesForFreeShipping ? 0 : baseShipping;
  const amountRemainingForFreeShipping =
    !isPickup && freeThreshold > 0 && discountedSubtotal < freeThreshold
      ? roundMoney(freeThreshold - discountedSubtotal)
      : 0;
  const grandTotal = roundMoney(discountedSubtotal + shippingFee);

  return {
    subtotal,
    discountAmount,
    appliedPromoCode,
    promoRejectionReason,
    discountedSubtotal,
    shippingFee,
    qualifiesForFreeShipping,
    amountRemainingForFreeShipping,
    grandTotal,
    amountHalalas: toHalalas(grandTotal),
  };
}

export interface PaymentReconciliationInput {
  orderId: string;
  storeId: string;
  storeSlug?: string;
  orderGrandTotal: number;
  orderStatus: OrderStatus;
  existingOrderPaymentId?: string;
  paymentId: string;
  paymentStatus: string;
  paymentCurrency?: string;
  paymentAmountHalalas: number;
  metadataOrderId?: string;
  metadataStoreId?: string;
  existingClaim?: { orderId: string; storeId: string } | null;
}

export interface PaymentReconciliationDecision {
  valid: boolean;
  statusCode: number;
  action: 'already_paid' | 'mark_paid' | 'pending' | 'mark_failed' | 'mark_refunded' | 'reject';
  shouldReleaseStock: boolean;
  error?: string;
}

const NON_PAYABLE_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'Cancelled',
  'Refunded',
  'Returned',
]);

export function evaluatePaymentReconciliation(
  input: PaymentReconciliationInput
): PaymentReconciliationDecision {
  const {
    orderId,
    storeId,
    storeSlug,
    orderGrandTotal,
    orderStatus,
    existingOrderPaymentId,
    paymentId,
    paymentStatus,
    paymentCurrency,
    paymentAmountHalalas,
    metadataOrderId,
    metadataStoreId,
    existingClaim,
  } = input;

  if (!paymentId || !paymentId.trim()) {
    return {
      valid: false,
      statusCode: 400,
      action: 'reject',
      shouldReleaseStock: false,
      error: 'Missing paymentId.',
    };
  }

  // Idempotent repeat call for already-paid order with same paymentId
  if (orderStatus === 'Paid' && existingOrderPaymentId === paymentId) {
    return {
      valid: true,
      statusCode: 200,
      action: 'already_paid',
      shouldReleaseStock: false,
    };
  }

  // Strictly enforce SAR currency (fail closed if missing)
  if (!paymentCurrency || paymentCurrency.trim().toUpperCase() !== 'SAR') {
    return {
      valid: false,
      statusCode: 400,
      action: 'reject',
      shouldReleaseStock: false,
      error: 'Invalid or missing payment currency. Only SAR is accepted.',
    };
  }

  // Strictly enforce metadata binding (fail closed if missing or mismatched)
  if (!metadataOrderId || metadataOrderId.trim().toUpperCase() !== orderId.trim().toUpperCase()) {
    return {
      valid: false,
      statusCode: 400,
      action: 'reject',
      shouldReleaseStock: false,
      error: 'Payment metadata orderId is missing or does not match.',
    };
  }

  const normalizedMetaStore = (metadataStoreId || '').trim().toLowerCase();
  const validStoreIdentifiers = [storeId, storeSlug]
    .filter(Boolean)
    .map((s) => String(s).trim().toLowerCase());
  if (!normalizedMetaStore || !validStoreIdentifiers.includes(normalizedMetaStore)) {
    return {
      valid: false,
      statusCode: 400,
      action: 'reject',
      shouldReleaseStock: false,
      error: 'Payment metadata storeId is missing or does not match.',
    };
  }

  // Exact halala amount check
  const expectedHalalas = toHalalas(orderGrandTotal);
  if (!Number.isFinite(paymentAmountHalalas) || paymentAmountHalalas !== expectedHalalas) {
    return {
      valid: false,
      statusCode: 400,
      action: 'reject',
      shouldReleaseStock: false,
      error: `Payment amount mismatch: expected ${expectedHalalas} halalas, received ${paymentAmountHalalas}.`,
    };
  }

  const normalizedStatus = (paymentStatus || '').trim().toLowerCase();

  if (normalizedStatus === 'initiated' || normalizedStatus === 'authorized') {
    return {
      valid: true,
      statusCode: 200,
      action: 'pending',
      shouldReleaseStock: false,
    };
  }

  if (normalizedStatus === 'paid') {
    if (NON_PAYABLE_ORDER_STATUSES.has(orderStatus)) {
      return {
        valid: false,
        statusCode: 409,
        action: 'reject',
        shouldReleaseStock: false,
        error: `Cannot mark order in status "${orderStatus}" as Paid.`,
      };
    }

    if (
      existingClaim &&
      (existingClaim.orderId.toUpperCase() !== orderId.toUpperCase() ||
        !validStoreIdentifiers.includes(existingClaim.storeId.toLowerCase()))
    ) {
      return {
        valid: false,
        statusCode: 409,
        action: 'reject',
        shouldReleaseStock: false,
        error: 'Payment ID has already been claimed by another order.',
      };
    }

    return {
      valid: true,
      statusCode: 200,
      action: 'mark_paid',
      shouldReleaseStock: false,
    };
  }

  if (normalizedStatus === 'failed' || normalizedStatus === 'voided') {
    return {
      valid: true,
      statusCode: 200,
      action: 'mark_failed',
      shouldReleaseStock: true,
    };
  }

  if (normalizedStatus === 'refunded') {
    return {
      valid: true,
      statusCode: 200,
      action: 'mark_refunded',
      shouldReleaseStock: false,
    };
  }

  return {
    valid: false,
    statusCode: 400,
    action: 'reject',
    shouldReleaseStock: false,
    error: `Unhandled payment status: ${paymentStatus}`,
  };
}

export interface RefundEvaluationInput {
  orderStatus: OrderStatus;
  grandTotal: number;
  alreadyRefundedAmount?: number;
  requestedAmount?: number;
}

export interface RefundEvaluationResult {
  valid: boolean;
  error?: string;
  refundAmount: number;
  refundAmountHalalas: number;
  cumulativeRefundedAmount: number;
  remainingRefundableAfter: number;
  isFullRefund: boolean;
  nextOrderStatus?: 'Refunded' | 'Partially Refunded';
  nextPaymentStatus?: 'refunded' | 'partially_refunded';
}

const REFUNDABLE_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'Paid',
  'In Progress',
  'Out for Delivery',
  'Delivered',
  'Return Requested',
  'Partially Refunded',
]);

export function evaluateRefundRequest(input: RefundEvaluationInput): RefundEvaluationResult {
  const grandTotal = roundMoney(input.grandTotal);
  const alreadyRefunded = roundMoney(Math.max(0, input.alreadyRefundedAmount || 0));
  const remainingBefore = roundMoney(Math.max(0, grandTotal - alreadyRefunded));

  if (!REFUNDABLE_STATUSES.has(input.orderStatus)) {
    return {
      valid: false,
      error: 'يمكن استرداد قيمة الطلبات المدفوعة أو المستلمة أو التي عليها طلب استرجاع فقط.',
      refundAmount: 0,
      refundAmountHalalas: 0,
      cumulativeRefundedAmount: alreadyRefunded,
      remainingRefundableAfter: remainingBefore,
      isFullRefund: false,
    };
  }

  if (remainingBefore <= 0) {
    return {
      valid: false,
      error: 'تم استرداد كامل قيمة هذا الطلب مسبقاً.',
      refundAmount: 0,
      refundAmountHalalas: 0,
      cumulativeRefundedAmount: alreadyRefunded,
      remainingRefundableAfter: 0,
      isFullRefund: true,
    };
  }

  const rawRequested =
    input.requestedAmount !== undefined && input.requestedAmount !== null
      ? Number(input.requestedAmount)
      : remainingBefore;

  if (!Number.isFinite(rawRequested) || rawRequested <= 0) {
    return {
      valid: false,
      error: 'مبلغ الاسترداد يجب أن يكون أكبر من صفر.',
      refundAmount: 0,
      refundAmountHalalas: 0,
      cumulativeRefundedAmount: alreadyRefunded,
      remainingRefundableAfter: remainingBefore,
      isFullRefund: false,
    };
  }

  const refundAmount = roundMoney(rawRequested);
  if (toHalalas(refundAmount) > toHalalas(remainingBefore)) {
    return {
      valid: false,
      error: `مبلغ الاسترداد (${refundAmount} ر.س) يتجاوز الرصيد المتبقي القابل للاسترداد (${remainingBefore} ر.س).`,
      refundAmount: 0,
      refundAmountHalalas: 0,
      cumulativeRefundedAmount: alreadyRefunded,
      remainingRefundableAfter: remainingBefore,
      isFullRefund: false,
    };
  }

  const cumulativeRefundedAmount = roundMoney(alreadyRefunded + refundAmount);
  const isFullRefund = toHalalas(cumulativeRefundedAmount) >= toHalalas(grandTotal);
  const remainingRefundableAfter = roundMoney(Math.max(0, grandTotal - cumulativeRefundedAmount));

  return {
    valid: true,
    refundAmount,
    refundAmountHalalas: toHalalas(refundAmount),
    cumulativeRefundedAmount,
    remainingRefundableAfter,
    isFullRefund,
    nextOrderStatus: isFullRefund ? 'Refunded' : 'Partially Refunded',
    nextPaymentStatus: isFullRefund ? 'refunded' : 'partially_refunded',
  };
}

export interface CardValidationInput {
  holderName: string;
  number: string;
  expiry: string; // MM/YY or MM/YYYY
  cvv: string;
  now?: Date;
}

export interface CardValidationResult {
  valid: boolean;
  brand: CardBrand;
  last4: string;
  errors: {
    holderName?: string;
    number?: string;
    expiry?: string;
    cvv?: string;
  };
}

export function validateCardDetails(input: CardValidationInput): CardValidationResult {
  const errors: CardValidationResult['errors'] = {};
  const cleanNum = sanitizeCardNumber(input.number || '');
  const brand = detectCardBrand(cleanNum);

  if (!input.holderName || input.holderName.trim().length < 3) {
    errors.holderName = 'يرجى إدخال اسم حامل البطاقة كما يظهر عليها.';
  }

  if (cleanNum.length < 13 || cleanNum.length > 19 || !validateLuhnChecksum(cleanNum)) {
    errors.number = 'رقم البطاقة غير صحيح. يرجى التحقق من الأرقام.';
  }

  // Parse MM/YY or MM/YYYY
  const cleanExpiry = (input.expiry || '').replace(/\s/g, '');
  const expMatch = cleanExpiry.match(/^(\d{2})\/(\d{2}|\d{4})$/);
  if (!expMatch) {
    errors.expiry = 'أدخل تاريخ الانتهاء بصيغة MM/YY.';
  } else {
    const month = parseInt(expMatch[1], 10);
    let year = parseInt(expMatch[2], 10);
    if (year < 100) year += 2000;
    const now = input.now || new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;
    if (month < 1 || month > 12) {
      errors.expiry = 'شهر الانتهاء غير صالح.';
    } else if (year < curYear || (year === curYear && month < curMonth)) {
      errors.expiry = 'البطاقة منتهية الصلاحية.';
    }
  }

  const cleanCvv = sanitizeCardNumber(input.cvv || '');
  const expectedCvvLen = brand === 'amex' ? 4 : 3;
  if (cleanCvv.length !== expectedCvvLen && cleanCvv.length !== 3 && cleanCvv.length !== 4) {
    errors.cvv = `رمز الأمان CVV يجب أن يتكون من ${expectedCvvLen} أرقام.`;
  } else if (brand === 'amex' && cleanCvv.length !== 4) {
    errors.cvv = 'بطاقات Amex تتطلب رمز CVV من 4 أرقام.';
  } else if (brand !== 'amex' && cleanCvv.length !== 3) {
    errors.cvv = 'رمز الأمان CVV يجب أن يتكون من 3 أرقام.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    brand,
    last4: cleanNum.slice(-4),
    errors,
  };
}

export interface MerchantPaymentSummary {
  totalPaidOnline: number;
  totalBankApproved: number;
  totalCodCollectedOrActive: number;
  totalPendingPayment: number;
  totalRefunded: number;
  pendingBankReviewCount: number;
  pendingOnlinePaymentCount: number;
  failedPaymentCount: number;
  paidOrdersCount: number;
}

export function computeMerchantPaymentSummary(orders: Order[]): MerchantPaymentSummary {
  let totalPaidOnline = 0;
  let totalBankApproved = 0;
  let totalCodCollectedOrActive = 0;
  let totalPendingPayment = 0;
  let totalRefunded = 0;
  let pendingBankReviewCount = 0;
  let pendingOnlinePaymentCount = 0;
  let failedPaymentCount = 0;
  let paidOrdersCount = 0;

  for (const order of orders || []) {
    const amount = roundMoney(order.grandTotal || 0);
    const refunded = roundMoney(order.refundedAmount || 0);
    totalRefunded = roundMoney(totalRefunded + refunded);

    if (order.status === 'Payment Failed' || order.paymentStatus === 'failed') {
      failedPaymentCount++;
      continue;
    }

    if (order.status === 'Cancelled') {
      continue;
    }

    if (isBankTransferMethod(order.paymentMethod)) {
      if (order.paymentStatus === 'pending_receipt_review') {
        pendingBankReviewCount++;
        totalPendingPayment = roundMoney(totalPendingPayment + amount);
      } else if (order.paymentStatus === 'paid' || order.status === 'Paid' || order.status === 'Delivered') {
        totalBankApproved = roundMoney(totalBankApproved + Math.max(0, amount - refunded));
        paidOrdersCount++;
      }
      continue;
    }

    if (isOnlinePaymentMethod(order.paymentMethod)) {
      if (order.status === 'Pending Payment' || order.paymentStatus === 'pending_payment') {
        pendingOnlinePaymentCount++;
        totalPendingPayment = roundMoney(totalPendingPayment + amount);
      } else if (
        order.paymentStatus === 'paid' ||
        order.paymentStatus === 'partially_refunded' ||
        order.status === 'Paid' ||
        order.status === 'In Progress' ||
        order.status === 'Out for Delivery' ||
        order.status === 'Delivered' ||
        order.status === 'Partially Refunded'
      ) {
        totalPaidOnline = roundMoney(totalPaidOnline + Math.max(0, amount - refunded));
        paidOrdersCount++;
      }
      continue;
    }

    // COD
    if (order.status !== 'Refunded') {
      totalCodCollectedOrActive = roundMoney(
        totalCodCollectedOrActive + Math.max(0, amount - refunded)
      );
    }
  }

  return {
    totalPaidOnline,
    totalBankApproved,
    totalCodCollectedOrActive,
    totalPendingPayment,
    totalRefunded,
    pendingBankReviewCount,
    pendingOnlinePaymentCount,
    failedPaymentCount,
    paidOrdersCount,
  };
}
