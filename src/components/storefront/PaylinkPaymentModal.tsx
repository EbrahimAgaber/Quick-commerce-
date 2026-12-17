import React, { useState, useEffect } from 'react';
import { Order, StoreSettings } from '../../types/store';
import { StoreManager } from '../../services/storeManager';
import { apiUrl, publicWebUrl } from '../../utils/apiUrl';
import {
  X,
  Lock,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ExternalLink,
  CreditCard,
  Sparkles,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';

interface PaylinkPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: Order;
  settings: StoreSettings;
  storeSlug?: string;
  onPaymentSuccess: (updatedOrder: Order) => void;
  onPaymentFailed?: (errorMessage: string) => void;
}

export const PaylinkPaymentModal: React.FC<PaylinkPaymentModalProps> = ({
  isOpen,
  onClose,
  order,
  settings,
  storeSlug,
  onPaymentSuccess,
  onPaymentFailed,
}) => {
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [paymentUrl, setPaymentUrl] = useState<string | null>(null);
  const [transactionNo, setTransactionNo] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [success, setSuccess] = useState<boolean>(false);

  const canonicalStoreId = order.storeId || storeSlug || settings.storeSlug || (settings as any).storeId || 'default';
  const grandTotal = order.grandTotal || 0;
  const currency = settings.currency || 'SAR';
  const isTestMode = settings.paylinkTestMode !== false;

  // Gate 1-tap sandbox simulator strictly to local dev or explicit demo mode (never live production shoppers)
  const isDevOrDemoEnv =
    Boolean((import.meta as any).env?.DEV) ||
    (import.meta as any).env?.VITE_DEMO_MODE === 'true' ||
    canonicalStoreId === 'store_aurora_01';
  const canSimulateSandbox = isTestMode && isDevOrDemoEnv;

  // Reset state when opening for a new order
  useEffect(() => {
    if (isOpen) {
      setPaymentUrl(order.paylinkUrl || null);
      setTransactionNo(order.paylinkTransactionNo || null);
      setErrorMsg(null);
      setSuccess(false);
    }
  }, [isOpen, order.id, order.paylinkUrl, order.paylinkTransactionNo]);

  // Escape key closes modal safely when idle
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isGenerating && !isVerifying) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isGenerating, isVerifying, onClose]);

  const handleStartPayment = async () => {
    setIsGenerating(true);
    setErrorMsg(null);

    try {
      const cleanOrderId = String(order.id || '').replace(/#/g, '').trim();
      const targetSlug = storeSlug || settings.storeSlug || canonicalStoreId;
      const callBackUrl = publicWebUrl(`/?store=${encodeURIComponent(targetSlug)}&order=${encodeURIComponent(cleanOrderId)}&paylink_callback=1`);
      const cancelUrl = publicWebUrl(`/?store=${encodeURIComponent(targetSlug)}&order=${encodeURIComponent(cleanOrderId)}&paylink_cancel=1`);

      // Always create Paylink invoice server-side so merchant secret keys are never exposed to the browser
      const res = await fetch(apiUrl('/api/createPaylinkInvoice'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          storeId: canonicalStoreId,
          orderId: cleanOrderId,
          callBackUrl,
          cancelUrl,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          'خادم بوابة الدفع غير متاح حالياً على هذا النطاق. يرجى المحاولة مرة أخرى أو اختيار التحويل البنكي / الدفع عند الاستلام.'
        );
      }

      const data = await res.json();
      if (!res.ok || !data.success || !data.url) {
        throw new Error(data?.error || 'تعذر إنشاء رابط الدفع في بايلينك. يرجى التحقق من إعدادات البوابة أو المحاولة مجدداً.');
      }

      setTransactionNo(data.transactionNo);
      setPaymentUrl(data.url);

      // Open Paylink checkout in a new tab (with same-tab fallback if popup blocked)
      try {
        const win = window.open(data.url, '_blank', 'noopener,noreferrer');
        if (!win || win.closed || typeof win.closed === 'undefined') {
          window.location.href = data.url;
        }
      } catch {
        window.location.href = data.url;
      }
    } catch (err: any) {
      const msg = err?.message || 'حدث خطأ أثناء الاتصال ببوابة بايلينك.';
      setErrorMsg(msg);
      if (onPaymentFailed) onPaymentFailed(msg);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSimulateSandboxPayment = async () => {
    if (!canSimulateSandbox) return;
    setIsVerifying(true);
    setErrorMsg(null);
    try {
      const simTransactionNo = `SIM_PAYLINK_${Date.now()}`;
      setTransactionNo(simTransactionNo);
      const updatedOrder: Order = {
        ...order,
        status: 'Paid',
        paymentStatus: 'paid',
        paymentMethod: 'Paylink Sandbox (مدى / Apple Pay)',
        paymentId: simTransactionNo,
        paidAt: new Date().toISOString(),
        paylinkTransactionNo: simTransactionNo,
      };
      await StoreManager.updateOrderInStore(canonicalStoreId, updatedOrder);
      setSuccess(true);
      setTimeout(() => {
        onPaymentSuccess(updatedOrder);
      }, 900);
    } catch (err: any) {
      setErrorMsg(err?.message || 'حدث خطأ أثناء محاكاة الدفع التجريبي.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleVerifyPayment = async () => {
    if (!transactionNo) {
      setErrorMsg('لم يتم العثور على رقم معاملة للتحقق. يرجى إنشاء رابط الدفع أولاً.');
      return;
    }

    setIsVerifying(true);
    setErrorMsg(null);

    try {
      // Always verify Paylink payment server-side via /api/verifyPaylinkPayment
      const res = await fetch(apiUrl('/api/verifyPaylinkPayment'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          storeId: canonicalStoreId,
          orderId: order.id,
          transactionNo,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('تعذر الاتصال بخادم التحقق من الدفع. يرجى المحاولة مرة أخرى.');
      }

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(
          data?.error || 'فشل التحقق من حالة الدفع لدى بايلينك. يرجى التأكد من إتمام الدفع أو المحاولة مجدداً.'
        );
      }

      if (data.status !== 'Paid') {
        throw new Error('لم يتم تأكيد الدفع بعد في بايلينك. يرجى إتمام العملية في نافذة بايلينك ثم الضغط على تحقق الآن.');
      }

      const paidOrder: Order = data.updatedOrder || {
        ...order,
        status: 'Paid',
        paymentStatus: 'paid',
        paymentId: transactionNo,
        paylinkTransactionNo: transactionNo,
        paidAt: new Date().toISOString(),
      };

      await StoreManager.updateOrderInStore(canonicalStoreId, paidOrder);
      setSuccess(true);
      setTimeout(() => {
        onPaymentSuccess(paidOrder);
      }, 900);
    } catch (err: any) {
      setErrorMsg(err?.message || 'فشل التحقق من الدفع.');
    } finally {
      setIsVerifying(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/70 backdrop-blur-xs">
      <div
        className="fixed inset-0"
        onClick={() => !isGenerating && !isVerifying && onClose()}
        aria-hidden="true"
      />
      <div className="relative z-10 bg-white w-full max-w-md rounded-3xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-5 py-4 bg-stone-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="p-1.5 bg-blue-500/20 text-blue-400 rounded-xl">
              <CreditCard className="w-5 h-5" />
            </span>
            <div>
              <h3 className="font-bold text-sm">بوابة الدفع الإلكتروني (Paylink)</h3>
              <p className="text-[11px] text-stone-300">مدى · أبل باي (Apple Pay) · فيزا وماستركارد</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => !isGenerating && !isVerifying && onClose()}
            disabled={isGenerating || isVerifying}
            className="p-1.5 rounded-full hover:bg-white/10 text-stone-400 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Order Summary Pill */}
          <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 flex items-center justify-between">
            <div>
              <span className="text-[11px] text-stone-500 block">رقم الطلب</span>
              <span className="font-mono font-bold text-sm text-stone-900">#{order.id}</span>
            </div>
            <div className="text-left">
              <span className="text-[11px] text-stone-500 block">المبلغ الإجمالي</span>
              <span className="font-extrabold text-base text-blue-600 font-mono">
                {grandTotal.toFixed(2)} {currency}
              </span>
            </div>
          </div>

          {/* Test Mode Badge */}
          {isTestMode && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>وضع التجربة الآمن (Sandbox):</strong> يمكنك استخدام بطاقات بايلينك التجريبية لإكمال الطلب دون سحب أموال حقيقية.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs space-y-2.5">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{errorMsg}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={paymentUrl ? handleVerifyPayment : handleStartPayment}
                  disabled={isGenerating || isVerifying}
                  className="flex-1 py-2 px-3 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{paymentUrl ? 'إعادة التحقق' : 'إعادة المحاولة'}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="py-2 px-3 rounded-xl bg-white border border-red-200 hover:bg-red-100/50 text-red-800 font-bold text-[11px] cursor-pointer"
                >
                  تغيير طريقة الدفع
                </button>
              </div>
            </div>
          )}

          {success && (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-center space-y-1">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <p className="font-bold text-sm">تم تأكيد الدفع بنجاح!</p>
              <p className="text-xs text-emerald-700">جاري توجيهك لتأكيد الطلب...</p>
            </div>
          )}

          {!success && !paymentUrl && (
            <div className="space-y-4">
              <p className="text-xs text-stone-600 leading-relaxed text-center">
                سيتم نقلك إلى صفحة بايلينك الآمنة المعتمدة لإتمام الدفع بواسطة <strong>مدى</strong> أو <strong>Apple Pay</strong> أو البطاقة الائتمانية بأمان تام وموثوقية عالية.
              </p>

              <button
                type="button"
                onClick={handleStartPayment}
                disabled={isGenerating}
                className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-2xl flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer text-sm"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري تحضير بوابة الدفع...</span>
                  </>
                ) : (
                  <>
                    <span>متابعة للدفع عبر Paylink</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              {canSimulateSandbox && (
                <div className="pt-2 border-t border-dashed border-stone-200">
                  <button
                    type="button"
                    onClick={handleSimulateSandboxPayment}
                    disabled={isVerifying}
                    className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-2xl text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>إتمام الطلب في وضع التجربة (Demo Sandbox)</span>
                  </button>
                  <p className="text-center text-[10px] text-stone-400 mt-1.5">
                    متاح فقط في المتجر التجريبي / بيئة التطوير لتجربة دورة الطلب دون سحب أموال حقيقية.
                  </p>
                </div>
              )}
            </div>
          )}

          {!success && paymentUrl && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 text-xs space-y-2">
                <p className="font-bold">تم فتح نافذة الدفع في بايلينك</p>
                <p className="text-[11px] leading-relaxed">
                  بعد إتمام الدفع في نافذة بايلينك، عُد هنا واضغط على زر التحقق أدناه. إذا لم تفتح النافذة تلقائياً يمكنك فتحها من الرابط:
                </p>
                <a
                  href={paymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-bold text-blue-700 hover:underline pt-1"
                >
                  <span>فتح نافذة الدفع مرة أخرى</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <button
                type="button"
                onClick={handleVerifyPayment}
                disabled={isVerifying}
                className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-2xl flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer text-sm"
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري التحقق من نجاح العملية لدى بايلينك...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>لقد أتممت عملية الدفع بنجاح — تحقق الآن</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* SAMA / Security Footer */}
          <div className="pt-2 border-t border-stone-100 flex items-center justify-center gap-1.5 text-[11px] text-stone-400">
            <Lock className="w-3.5 h-3.5 text-stone-400" />
            <span>مدعوم ومشفر بالكامل عبر بوابة بايلينك المعتمدة من البنك المركزي السعودي</span>
          </div>
        </div>
      </div>
    </div>
  );
};
