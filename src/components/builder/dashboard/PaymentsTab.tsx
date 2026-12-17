import React, { useMemo, useState } from 'react';
import { Order, OrderStatus, StoreSettings } from '../../../types/store';
import {
  computeMerchantPaymentSummary,
  getPaymentMethodLabel,
  isBankTransferMethod,
  isOnlinePaymentMethod,
  isValidExternalPaymentUrl,
  roundMoney,
} from '../../../utils/paymentEngine';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  FileText,
  Landmark,
  Link2,
  Lock,
  RotateCcw,
  Save,
  ShieldCheck,
  Truck,
  Wallet,
  X,
} from 'lucide-react';

interface PaymentsTabProps {
  orders: Order[];
  editableSettings: StoreSettings;
  setEditableSettings: React.Dispatch<React.SetStateAction<StoreSettings>>;
  onSaveSettingsForm: (e: React.FormEvent) => void;
  onOrderStatusChange: (orderId: string, newStatus: OrderStatus) => void;
  onSelectOrderDetail: (order: Order) => void;
}

const getPaymentStatusChip = (order: Order): { label: string; className: string } => {
  const ps = order.paymentStatus;
  if (ps === 'refunded' || order.status === 'Refunded') {
    return { label: 'مسترد بالكامل', className: 'bg-purple-50 text-purple-800 border-purple-200' };
  }
  if (ps === 'partially_refunded' || order.status === 'Partially Refunded') {
    return { label: 'استرداد جزئي', className: 'bg-indigo-50 text-indigo-800 border-indigo-200' };
  }
  if (ps === 'failed' || order.status === 'Payment Failed') {
    return { label: 'فشل الدفع', className: 'bg-rose-50 text-rose-800 border-rose-200' };
  }
  if (ps === 'pending_receipt_review') {
    return { label: 'بانتظار مراجعة الإيصال', className: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  if (ps === 'pending_payment' || order.status === 'Pending Payment') {
    return { label: 'بانتظار السداد', className: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  if (ps === 'paid' || order.status === 'Paid') {
    return { label: 'مدفوع', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
  }
  if (ps === 'cash_on_delivery' || order.paymentMethod.toLowerCase().includes('cod') || order.paymentMethod.includes('استلام')) {
    return order.status === 'Delivered'
      ? { label: 'تم التحصيل (نقداً)', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' }
      : { label: 'تحصيل عند الاستلام', className: 'bg-stone-100 text-stone-700 border-stone-200' };
  }
  return { label: 'قيد المعالجة', className: 'bg-stone-100 text-stone-700 border-stone-200' };
};

export const PaymentsTab: React.FC<PaymentsTabProps> = ({
  orders,
  editableSettings,
  setEditableSettings,
  onSaveSettingsForm,
  onOrderStatusChange,
  onSelectOrderDetail,
}) => {
  const [previewReceiptOrder, setPreviewReceiptOrder] = useState<Order | null>(null);
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'online' | 'bank' | 'cod' | 'refunds'>('all');

  const summary = useMemo(() => computeMerchantPaymentSummary(orders), [orders]);

  const pendingBankReceipts = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status !== 'Cancelled' &&
          isBankTransferMethod(o.paymentMethod) &&
          o.paymentStatus !== 'paid' &&
          o.status !== 'Paid' &&
          o.status !== 'Delivered' &&
          o.status !== 'Refunded'
      ),
    [orders]
  );

  const ledgerOrders = useMemo(() => {
    const filtered = orders.filter((o) => {
      if (ledgerFilter === 'online') return isOnlinePaymentMethod(o.paymentMethod);
      if (ledgerFilter === 'bank') return isBankTransferMethod(o.paymentMethod);
      if (ledgerFilter === 'cod') {
        return !isOnlinePaymentMethod(o.paymentMethod) && !isBankTransferMethod(o.paymentMethod);
      }
      if (ledgerFilter === 'refunds') {
        return (
          Number(o.refundedAmount || 0) > 0 ||
          o.status === 'Refunded' ||
          o.status === 'Partially Refunded'
        );
      }
      return true;
    });
    return [...filtered].sort((a, b) => {
      const ta = Date.parse(a.createdAt || a.timestamp || '') || 0;
      const tb = Date.parse(b.createdAt || b.timestamp || '') || 0;
      return tb - ta;
    });
  }, [orders, ledgerFilter]);

  const onlinePaymentMode = editableSettings.onlinePaymentMode || 'integrated';
  const externalLinkRaw = (editableSettings.customPaymentLink || '').trim();
  const isExternalLinkValid = !externalLinkRaw || isValidExternalPaymentUrl(externalLinkRaw);
  const publishableKey = (editableSettings.moyasarPublishableKey || '').trim();
  const isPublishableKeyValid =
    !publishableKey || publishableKey.startsWith('pk_test_') || publishableKey.startsWith('pk_live_');

  const paymentMethodsList = editableSettings.paymentMethods || [];
  const isBankEnabled = paymentMethodsList.some((m) => isBankTransferMethod(m));
  const isCodEnabled = paymentMethodsList.some(
    (m) => m.toLowerCase().includes('cod') || m.includes('استلام')
  );

  const togglePaymentMethodInList = (kind: 'bank' | 'cod', enabled: boolean) => {
    setEditableSettings((prev) => {
      const current = prev.paymentMethods || [];
      const filtered = current.filter((m) => {
        if (kind === 'bank') return !isBankTransferMethod(m);
        return !(m.toLowerCase().includes('cod') || m.includes('استلام'));
      });
      if (enabled) {
        filtered.push(
          kind === 'bank' ? 'تحويل بنكي (رفع الإيصال)' : 'الدفع عند الاستلام (COD)'
        );
      }
      return { ...prev, paymentMethods: filtered };
    });
  };

  const pendingTotalCount = summary.pendingOnlinePaymentCount + summary.pendingBankReviewCount;

  return (
    <div className="space-y-6" data-testid="merchant-payments-tab">
      {/* Financial KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200">
          <div className="flex items-center justify-between text-xs text-stone-500 mb-1.5">
            <span className="font-semibold">التحصيل الإلكتروني المؤكد</span>
            <CreditCard className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-lg sm:text-2xl font-black text-stone-900 tabular-nums">
            {roundMoney(summary.totalPaidOnline + summary.totalBankApproved).toLocaleString('en-US')}{' '}
            <span className="text-xs font-bold text-stone-500">{editableSettings.currency}</span>
          </div>
          <p className="text-[11px] text-emerald-700 font-semibold mt-1 tabular-nums">
            {summary.paidOrdersCount} عملية مؤكدة (إلكتروني وبنكي)
          </p>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200">
          <div className="flex items-center justify-between text-xs text-stone-500 mb-1.5">
            <span className="font-semibold">بانتظار السداد / المراجعة</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-lg sm:text-2xl font-black text-stone-900 tabular-nums">
            {summary.totalPendingPayment.toLocaleString('en-US')}{' '}
            <span className="text-xs font-bold text-stone-500">{editableSettings.currency}</span>
          </div>
          <p className="text-[11px] text-amber-700 font-semibold mt-1 tabular-nums">
            {pendingTotalCount} طلب ({summary.pendingBankReviewCount} تحويل بنكي)
          </p>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200">
          <div className="flex items-center justify-between text-xs text-stone-500 mb-1.5">
            <span className="font-semibold">الدفع عند الاستلام (COD)</span>
            <Truck className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-lg sm:text-2xl font-black text-stone-900 tabular-nums">
            {summary.totalCodCollectedOrActive.toLocaleString('en-US')}{' '}
            <span className="text-xs font-bold text-stone-500">{editableSettings.currency}</span>
          </div>
          <p className="text-[11px] text-stone-500 font-medium mt-1">
            الطلبات النشطة والمحصّلة عبر المندوب
          </p>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200">
          <div className="flex items-center justify-between text-xs text-stone-500 mb-1.5">
            <span className="font-semibold">إجمالي المستردات</span>
            <RotateCcw className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-lg sm:text-2xl font-black text-stone-900 tabular-nums">
            {summary.totalRefunded.toLocaleString('en-US')}{' '}
            <span className="text-xs font-bold text-stone-500">{editableSettings.currency}</span>
          </div>
          <p className="text-[11px] text-stone-500 font-medium mt-1 tabular-nums">
            {summary.failedPaymentCount > 0
              ? `${summary.failedPaymentCount} عملية دفع فاشلة`
              : 'المبالغ المستردة كلياً أو جزئياً'}
          </p>
        </div>
      </div>

      {/* Bank Transfer Receipt Verification Queue */}
      {pendingBankReceipts.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-amber-950 flex items-center gap-2">
                <Landmark className="w-4 h-4 text-amber-700" />
                <span>إيصالات التحويل البنكي بانتظار الاعتماد ({pendingBankReceipts.length})</span>
              </h3>
              <p className="text-xs text-amber-800 mt-0.5">
                راجع صورة الإيصال وتأكد من وصول المبلغ لحسابك البنكي قبل اعتماد الدفع وتجهيز الشحنة.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingBankReceipts.map((ord) => (
              <div
                key={ord.id}
                className="bg-white rounded-xl border border-amber-200 p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-xs text-blue-700">#{ord.id}</span>
                      <span className="text-xs font-bold text-stone-900">{ord.customerName}</span>
                    </div>
                    {ord.bankTransferSenderName && (
                      <p className="text-[11px] text-stone-600">
                        اسم المحوّل: <strong>{ord.bankTransferSenderName}</strong>
                      </p>
                    )}
                    <p className="text-[11px] text-stone-400">{ord.timestamp}</p>
                  </div>
                  <div className="text-left">
                    <span className="text-sm font-black text-stone-900 tabular-nums">
                      {ord.grandTotal.toLocaleString('en-US')} {editableSettings.currency}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1 border-t border-stone-100">
                  {ord.bankTransferReceiptUrl ? (
                    <button
                      type="button"
                      onClick={() => setPreviewReceiptOrder(ord)}
                      className="px-3 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>معاينة الإيصال</span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-amber-700 font-semibold">لا يوجد ملف مرفق</span>
                  )}
                  <button
                    type="button"
                    onClick={() => onOrderStatusChange(ord.id, 'Paid')}
                    className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>اعتماد الدفع (مدفوع)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectOrderDetail(ord)}
                    className="px-2.5 py-2 bg-stone-50 hover:bg-stone-100 border border-stone-200 text-stone-700 rounded-lg text-xs font-bold cursor-pointer"
                  >
                    التفاصيل
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Payment Gateway & Methods Configuration Form */}
      <form onSubmit={onSaveSettingsForm} className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Card 1: Online Payments (Integrated Gateway vs External Link) */}
          <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-stone-100 pb-3">
              <div>
                <h3 className="text-sm font-black text-stone-900 flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-blue-600" />
                  <span>بوابة الدفع الإلكتروني (مدى / Apple Pay / فيزا / STC Pay)</span>
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  اختر بين بوابة الدفع المدمجة داخل المتجر أو رابط دفع خارجي مباشر.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-700 shrink-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editableSettings.enableOnlinePayments !== false}
                  onChange={(e) =>
                    setEditableSettings((prev) => ({
                      ...prev,
                      enableOnlinePayments: e.target.checked,
                    }))
                  }
                  className="w-4 h-4 accent-blue-600 rounded"
                />
                <span>مفعّل</span>
              </label>
            </div>

            {editableSettings.enableOnlinePayments !== false && (
              <div className="space-y-4 text-xs">
                {/* Payment Mode Segmented Selector */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setEditableSettings((prev) => ({ ...prev, onlinePaymentMode: 'integrated' }))
                    }
                    className={`p-3 rounded-xl border text-right transition-colors cursor-pointer ${
                      onlinePaymentMode === 'integrated'
                        ? 'border-blue-600 bg-blue-50/70 text-blue-950'
                        : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
                      <span>بوابة الدفع المدمجة (Moyasar)</span>
                    </div>
                    <p className="text-[11px] text-stone-500 mt-1">
                      دفع مباشر داخل المتجر مع تحقق فوري من السيرفر ودعم مدى وApple Pay.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setEditableSettings((prev) => ({ ...prev, onlinePaymentMode: 'external_link' }))
                    }
                    className={`p-3 rounded-xl border text-right transition-colors cursor-pointer ${
                      onlinePaymentMode === 'external_link'
                        ? 'border-blue-600 bg-blue-50/70 text-blue-950'
                        : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      <Link2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>رابط دفع خارجي (Newleap / Paylink)</span>
                    </div>
                    <p className="text-[11px] text-stone-500 mt-1">
                      عرض رابط الدفع الآمن للعميل لإتمام التحويل عبر مزودك الخارجي.
                    </p>
                  </button>
                </div>

                {onlinePaymentMode === 'integrated' ? (
                  <div className="space-y-3 bg-stone-50 rounded-xl p-3.5 border border-stone-200">
                    {/* Sandbox vs Live Environment */}
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-stone-800 block">بيئة التشغيل (Sandbox / Live)</span>
                        <span className="text-[11px] text-stone-500">
                          استخدم وضع الاختبار لتجربة البطاقات الوهمية قبل الربط الحي.
                        </span>
                      </div>
                      <div className="flex items-center bg-white border border-stone-200 rounded-lg p-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setEditableSettings((prev) => ({ ...prev, moyasarTestMode: true }))
                          }
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                            editableSettings.moyasarTestMode !== false
                              ? 'bg-amber-100 text-amber-900'
                              : 'text-stone-500 hover:text-stone-800'
                          }`}
                        >
                          تجريبي
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditableSettings((prev) => ({ ...prev, moyasarTestMode: false }))
                          }
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                            editableSettings.moyasarTestMode === false
                              ? 'bg-emerald-600 text-white'
                              : 'text-stone-500 hover:text-stone-800'
                          }`}
                        >
                          مباشر Live
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1">
                        المفتاح العام للبوابة (Moyasar Publishable Key)
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={editableSettings.moyasarPublishableKey || ''}
                        onChange={(e) =>
                          setEditableSettings((prev) => ({
                            ...prev,
                            moyasarPublishableKey: e.target.value.trim(),
                          }))
                        }
                        placeholder="pk_test_... أو pk_live_..."
                        className={`w-full px-3 py-2 bg-white border rounded-xl font-mono text-xs focus:outline-none ${
                          isPublishableKeyValid
                            ? 'border-stone-200 focus:border-blue-500'
                            : 'border-rose-400 focus:border-rose-500'
                        }`}
                      />
                      {!isPublishableKeyValid && (
                        <p className="text-[11px] text-rose-600 font-semibold mt-1">
                          يجب أن يبدأ المفتاح العام بـ pk_test_ أو pk_live_. لا تدخل المفتاح السري هنا.
                        </p>
                      )}
                    </div>

                    <div className="flex items-start gap-2 text-[11px] text-stone-600 bg-white p-2.5 rounded-lg border border-stone-200">
                      <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        لأمان متجرك، المفتاح السري للتحقق والاسترداد محفوظ على السيرفر فقط ولا يُخزن في المتصفح.
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 bg-stone-50 rounded-xl p-3.5 border border-stone-200">
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">مزود رابط الدفع</label>
                      <select
                        value={editableSettings.paymentLinkProvider || 'newleap'}
                        onChange={(e) =>
                          setEditableSettings((prev) => ({
                            ...prev,
                            paymentLinkProvider: e.target.value as StoreSettings['paymentLinkProvider'],
                          }))
                        }
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-semibold"
                      >
                        <option value="newleap">نيوليب (Newleap)</option>
                        <option value="paylink">باي لينك (Paylink)</option>
                        <option value="tap">تاب (Tap Payments)</option>
                        <option value="custom">رابط دفع مخصص آخر</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">
                        رابط الدفع الآمن (HTTPS فقط)
                      </label>
                      <input
                        type="url"
                        dir="ltr"
                        value={editableSettings.customPaymentLink || ''}
                        onChange={(e) =>
                          setEditableSettings((prev) => ({
                            ...prev,
                            customPaymentLink: e.target.value.trim(),
                          }))
                        }
                        placeholder="https://pay.example.com/your-store"
                        className={`w-full px-3 py-2 bg-white border rounded-xl font-mono text-xs focus:outline-none ${
                          isExternalLinkValid
                            ? 'border-stone-200 focus:border-blue-500'
                            : 'border-rose-400 focus:border-rose-500'
                        }`}
                      />
                      {!isExternalLinkValid && (
                        <p className="text-[11px] text-rose-600 font-semibold mt-1 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>يُسمح فقط بروابط HTTPS الصالحة لحماية العملاء.</span>
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Card 2: Bank Transfer & Cash on Delivery */}
          <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-5">
            {/* Bank Transfer Block */}
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3 border-b border-stone-100 pb-3">
                <div>
                  <h3 className="text-sm font-black text-stone-900 flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-emerald-700" />
                    <span>التحويل البنكي مع رفع الإيصال</span>
                  </h3>
                  <p className="text-xs text-stone-500 mt-0.5">
                    يظهر الآيبان للعميل عند الدفع ويرفع صورة الإيصال لتعتمده من هنا.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-700 shrink-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isBankEnabled}
                    onChange={(e) => togglePaymentMethodInList('bank', e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 rounded"
                  />
                  <span>مفعّل</span>
                </label>
              </div>

              {isBankEnabled && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-bold text-stone-700 mb-1">اسم البنك</label>
                    <input
                      type="text"
                      value={editableSettings.bankDetails?.bankName || ''}
                      onChange={(e) =>
                        setEditableSettings((prev) => ({
                          ...prev,
                          bankDetails: {
                            ...(prev.bankDetails || { bankName: '', iban: '', accountHolder: '' }),
                            bankName: e.target.value,
                          },
                        }))
                      }
                      placeholder="مصرف الراجحي / البنك الأهلي"
                      className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-stone-700 mb-1">اسم صاحب الحساب</label>
                    <input
                      type="text"
                      value={editableSettings.bankDetails?.accountHolder || ''}
                      onChange={(e) =>
                        setEditableSettings((prev) => ({
                          ...prev,
                          bankDetails: {
                            ...(prev.bankDetails || { bankName: '', iban: '', accountHolder: '' }),
                            accountHolder: e.target.value,
                          },
                        }))
                      }
                      placeholder="اسم المؤسسة أو التاجر"
                      className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:bg-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-stone-700 mb-1">رقم الآيبان (IBAN)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={editableSettings.bankDetails?.iban || ''}
                      onChange={(e) =>
                        setEditableSettings((prev) => ({
                          ...prev,
                          bankDetails: {
                            ...(prev.bankDetails || { bankName: '', iban: '', accountHolder: '' }),
                            iban: e.target.value.toUpperCase(),
                          },
                        }))
                      }
                      placeholder="SA00 0000 0000 0000 0000 0000"
                      className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl font-mono focus:bg-white"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* COD Block */}
            <div className="pt-4 border-t border-stone-100 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-black text-stone-900 flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-stone-700" />
                    <span>الدفع عند الاستلام (COD)</span>
                  </h4>
                  <p className="text-xs text-stone-500 mt-0.5">
                    يتيح للعميل الدفع نقداً أو عبر الشبكة لمندوب التوصيل عند التسليم.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-700 shrink-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isCodEnabled}
                    onChange={(e) => togglePaymentMethodInList('cod', e.target.checked)}
                    className="w-4 h-4 accent-stone-900 rounded"
                  />
                  <span>مفعّل</span>
                </label>
              </div>

              {isCodEnabled && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editableSettings.restrictCodToStoreCity)}
                    onChange={(e) =>
                      setEditableSettings((prev) => ({
                        ...prev,
                        restrictCodToStoreCity: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-blue-600 rounded mt-0.5"
                  />
                  <div>
                    <span className="font-bold text-stone-800 block">
                      قصر الدفع عند الاستلام على مدينة المتجر فقط ({editableSettings.city || 'الرياض'})
                    </span>
                    <span className="text-[11px] text-stone-500">
                      يقلل نسبة الإلغاء والمرتجعات لطلبات الشحن بين المدن.
                    </span>
                  </div>
                </label>
              )}
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!isExternalLinkValid || !isPublishableKeyValid}
            className="px-6 py-2.5 bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4 text-emerald-400" />
            <span>حفظ إعدادات الدفع والتحصيل</span>
          </button>
        </div>
      </form>

      {/* Transactions & Refunds Ledger */}
      <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-stone-900">سجل المعاملات والاستردادات</h3>
            <p className="text-xs text-stone-500 mt-0.5">
              تتبع حالة تحصيل كل طلب وإدارة عمليات الاسترداد الجزئي أو الكلي من نافذة تفاصيل الطلب.
            </p>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto text-xs font-bold">
            {(
              [
                { id: 'all', label: `الكل (${orders.length})` },
                { id: 'online', label: 'إلكتروني' },
                { id: 'bank', label: 'تحويل بنكي' },
                { id: 'cod', label: 'عند الاستلام' },
                { id: 'refunds', label: 'المستردات' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLedgerFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg whitespace-nowrap cursor-pointer transition-colors ${
                  ledgerFilter === tab.id
                    ? 'bg-stone-900 text-white'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {ledgerOrders.length === 0 ? (
          <div className="p-10 text-center text-xs text-stone-500">
            لا توجد معاملات مطابقة لهذا التصنيف حالياً.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right divide-y divide-stone-100">
              <thead className="bg-stone-50 text-stone-600 font-bold">
                <tr>
                  <th className="p-3">رقم الطلب</th>
                  <th className="p-3">العميل</th>
                  <th className="p-3">وسيلة الدفع</th>
                  <th className="p-3">حالة الدفع</th>
                  <th className="p-3">المبلغ</th>
                  <th className="p-3">المسترد</th>
                  <th className="p-3">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {ledgerOrders.map((ord) => {
                  const chip = getPaymentStatusChip(ord);
                  const refunded = roundMoney(Number(ord.refundedAmount || 0));
                  return (
                    <tr key={ord.id} className="hover:bg-stone-50/70">
                      <td className="p-3 font-mono font-bold text-blue-700">
                        <div>#{ord.id}</div>
                        {ord.paymentId && (
                          <div className="text-[10px] text-stone-400 font-normal truncate max-w-[130px]" dir="ltr">
                            {ord.paymentId}
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="font-bold text-stone-900">{ord.customerName}</div>
                        <div className="text-[10px] text-stone-400">{ord.timestamp}</div>
                      </td>
                      <td className="p-3 text-stone-700">
                        <div className="font-semibold">{getPaymentMethodLabel(ord.paymentMethod)}</div>
                        {ord.paymentBrand && (
                          <div className="text-[10px] text-stone-400 font-mono" dir="ltr">
                            {ord.paymentBrand.toUpperCase()}
                            {ord.paymentLast4 ? ` •••• ${ord.paymentLast4}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        <span className={`inline-flex px-2.5 py-1 rounded-lg border text-[11px] font-bold ${chip.className}`}>
                          {chip.label}
                        </span>
                      </td>
                      <td className="p-3 font-bold text-stone-900 tabular-nums">
                        {ord.grandTotal.toLocaleString('en-US')} {editableSettings.currency}
                      </td>
                      <td className="p-3 tabular-nums">
                        {refunded > 0 ? (
                          <span className="font-bold text-purple-700">
                            {refunded.toLocaleString('en-US')} {editableSettings.currency}
                          </span>
                        ) : (
                          <span className="text-stone-400">—</span>
                        )}
                      </td>
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={() => onSelectOrderDetail(ord)}
                          className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg font-bold text-[11px] cursor-pointer"
                        >
                          تفاصيل / استرداد
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Receipt Lightbox Modal */}
      {previewReceiptOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/70 backdrop-blur-xs">
          <div className="fixed inset-0" onClick={() => setPreviewReceiptOrder(null)} aria-hidden="true" />
          <div className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-stone-200 p-5 z-10 space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h4 className="text-sm font-bold text-stone-900">
                  إيصال التحويل البنكي — طلب #{previewReceiptOrder.id}
                </h4>
                <p className="text-xs text-stone-500 tabular-nums">
                  {previewReceiptOrder.customerName} · {previewReceiptOrder.grandTotal.toLocaleString('en-US')}{' '}
                  {editableSettings.currency}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewReceiptOrder(null)}
                className="w-8 h-8 rounded-lg bg-stone-100 text-stone-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-stone-50 rounded-xl border border-stone-200 p-3 max-h-[55vh] overflow-auto flex items-center justify-center">
              {previewReceiptOrder.bankTransferReceiptUrl?.startsWith('data:image/') ||
              previewReceiptOrder.bankTransferReceiptUrl?.startsWith('http') ? (
                <img
                  src={previewReceiptOrder.bankTransferReceiptUrl}
                  alt="إيصال التحويل البنكي"
                  className="max-w-full max-h-[48vh] object-contain rounded-lg"
                />
              ) : (
                <div className="text-center p-6 space-y-2 text-xs text-stone-600">
                  <FileText className="w-8 h-8 text-stone-400 mx-auto" />
                  <p>ملف إيصال مرفق ({previewReceiptOrder.bankTransferReceiptFileName || 'إيصال تحويل'})</p>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onOrderStatusChange(previewReceiptOrder.id, 'Paid');
                  setPreviewReceiptOrder(null);
                }}
                className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>اعتماد الإيصال وتأكيد الدفع</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewReceiptOrder(null)}
                className="px-4 py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
