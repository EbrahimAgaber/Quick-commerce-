import React, { useState, useEffect } from 'react';
import { Order, StoreSettings } from '../../types/store';
import { CheckCircle2, MessageCircle, Copy, Check, PackageCheck, Sparkles, X, FileText, ShieldCheck, Building2, AlertCircle } from 'lucide-react';
import { buildWhatsAppInvoiceMessage, createWhatsAppUrl, getOrderDeliveryPin } from '../../utils/whatsappInvoice';
import { InvoiceModal } from './InvoiceModal';

function isConfiguredBankIban(iban?: string): boolean {
  const clean = (iban || '').replace(/\s+/g, '').trim().toUpperCase();
  if (!clean) return false;
  if (/^SA0+$/.test(clean) || /^0+$/.test(clean)) return false;
  return clean.length >= 12;
}

function formatIbanDisplay(iban: string): string {
  const clean = iban.replace(/\s+/g, '').trim().toUpperCase();
  return clean.replace(/(.{4})(?=.)/g, '$1 ');
}

interface OrderSuccessModalProps {
  order: Order | null;
  settings: StoreSettings;
  storeId?: string;
  onClose: () => void;
  onTrackOrder: (orderId: string) => void;
}

export interface RecentShopperOrder {
  id: string;
  total: number;
  createdAt: string;
  deliveryPin?: string;
  deliveryType?: 'delivery' | 'pickup';
}

export const OrderSuccessModal: React.FC<OrderSuccessModalProps> = ({
  order,
  settings,
  storeId,
  onClose,
  onTrackOrder,
}) => {
  const [copied, setCopied] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedIban, setCopiedIban] = useState(false);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);

  const brand = settings.brandTheme || {
    primaryColor: '#0B253F',
    accentColor: '#0077FF',
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Auto-save recent order metadata per store so shoppers can always find their order ID & PIN later
  useEffect(() => {
    if (!order || typeof window === 'undefined') return;
    const resolvedStoreKey = storeId || order.storeId || order.storeSlug || settings.storeSlug || 'default';
    const storageKey = `storelink_recent_orders_${resolvedStoreKey}`;
    try {
      const existingRaw = localStorage.getItem(storageKey);
      const parsed: RecentShopperOrder[] = existingRaw ? JSON.parse(existingRaw) : [];
      const list = Array.isArray(parsed) ? parsed : [];
      const entry: RecentShopperOrder = {
        id: order.id,
        total: order.grandTotal,
        createdAt: order.timestamp || new Date().toISOString(),
        deliveryPin: getOrderDeliveryPin(order),
        deliveryType: order.deliveryType || 'delivery',
      };
      const next = [entry, ...list.filter((item) => item && item.id !== order.id)].slice(0, 10);
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {}
  }, [order, storeId, settings.storeSlug]);

  if (!order) return null;

  const isBankTransferOrder =
    (order.paymentMethod || '').toLowerCase().includes('bank') ||
    (order.paymentMethod || '').includes('تحويل') ||
    (order.paymentMethod || '').includes('بنكي') ||
    order.paymentStatus === 'pending_receipt_review';
  const rawBankIban = (settings.bankDetails?.iban || '').trim();
  const hasValidBankIban = isConfiguredBankIban(rawBankIban);

  const handleCopyIban = () => {
    if (!hasValidBankIban) return;
    const clean = rawBankIban.replace(/\s+/g, '').toUpperCase();
    navigator.clipboard?.writeText(clean).catch(() => {});
    setCopiedIban(true);
    setTimeout(() => setCopiedIban(false), 2000);
  };

  const handleCopyInvoice = () => {
    const text = buildWhatsAppInvoiceMessage(order, settings, order.storeSlug || settings.storeSlug);
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyOrderId = () => {
    navigator.clipboard.writeText(order.id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleReopenWhatsApp = () => {
    const text = buildWhatsAppInvoiceMessage(order, settings, order.storeSlug || settings.storeSlug);
    const url = createWhatsAppUrl(settings.whatsappNumber, text);
    window.open(url, '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end sm:items-center sm:justify-center p-0 sm:p-4 bg-stone-950/75 backdrop-blur-xs">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="relative w-full sm:max-w-md bg-white rounded-t-[28px] sm:rounded-3xl shadow-2xl overflow-y-auto max-h-[92vh] sm:max-h-[90vh] z-10 border-t sm:border border-stone-200 p-5 sm:p-8 text-center space-y-4 pb-safe animate-in slide-in-from-bottom-5 sm:zoom-in-95 duration-200">
        {/* Mobile Drag Handle */}
        <div className="sm:hidden -mt-1 pb-1 flex justify-center cursor-grab">
          <div className="w-10 h-1 bg-stone-300 rounded-full" />
        </div>
        {/* Top Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 left-4 w-8 h-8 rounded-full bg-stone-100 text-stone-500 hover:text-stone-900 flex items-center justify-center transition-colors cursor-pointer"
          aria-label="إغلاق"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Celebration Icon */}
        <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 mx-auto flex items-center justify-center shadow-inner">
          <CheckCircle2 className="w-9 h-9" />
        </div>

        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold mb-2">
            <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
            <span>تم استلام وتوثيق طلبك بنجاح!</span>
          </div>

          <h3 className="text-xl font-extrabold" style={{ color: brand.primaryColor }}>
            شكراً لتسوقك، {order.customerName}
          </h3>

          <p className="text-xs text-stone-500 mt-1">
            {order.paymentStatus === 'pending_receipt_review'
              ? 'تم استلام طلبك وإيصال التحويل البنكي بنجاح، وحالة الدفع قيد المراجعة حتى يقوم التاجر بالتحقق من الإيصال واعتماده.'
              : 'تم تسجيل طلبك وإرسال إشعار للنظام، ويمكنك تأكيده فوراً عبر الواتساب لتسريع التجهيز.'}
          </p>
          <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-[11px] font-bold">
            <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse"></span>
            <span>
              {order.paymentStatus === 'pending_receipt_review'
                ? 'تم تسجيل الطلب ومرفق الإيصال للمراجعة واعتماد الدفع 🧾⏳'
                : 'تم توثيق الطلب بنجاح — يمكنك إرسال نسخة فورية عبر واتساب أدناه'}
            </span>
          </div>
        </div>

        {/* Order Reference Box */}
        <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-1.5">
          <span className="text-xs text-stone-500">رقم الطلب الخاص بك:</span>
          <div className="flex items-center justify-center gap-2">
            <span
              className="text-2xl font-black font-mono tracking-wider select-all"
              style={{ color: brand.accentColor }}
            >
              #{order.id}
            </span>
            <button
              onClick={handleCopyOrderId}
              className="p-1.5 rounded-lg bg-white border border-stone-200 text-stone-600 hover:text-stone-900 text-xs cursor-pointer"
              title="نسخ رقم الطلب"
            >
              {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
          <p className="text-[11px] text-stone-400">
            احفظ هذا الرقم لتتبع مسار شحنتك في أي وقت
          </p>
        </div>

        {/* Bank Transfer IBAN Card (shown for bank transfer orders) */}
        {isBankTransferOrder && (
          <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 text-right space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-extrabold text-indigo-950">
                <Building2 className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>بيانات التحويل البنكي للمتجر</span>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-indigo-900 font-bold text-[10px] font-mono">
                {order.grandTotal.toLocaleString('en-US')} {settings.currency}
              </span>
            </div>

            {hasValidBankIban ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                  <div className="bg-white/90 px-2.5 py-1.5 rounded-xl border border-indigo-100">
                    <span className="text-stone-400 block text-[10px]">البنك</span>
                    <span className="font-bold text-stone-900">
                      {settings.bankDetails?.bankName?.trim() || 'الحساب البنكي للمتجر'}
                    </span>
                  </div>
                  <div className="bg-white/90 px-2.5 py-1.5 rounded-xl border border-indigo-100">
                    <span className="text-stone-400 block text-[10px]">المستفيد</span>
                    <span className="font-bold text-stone-900">
                      {settings.bankDetails?.accountHolder?.trim() || settings.storeName}
                    </span>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-white border border-indigo-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-indigo-700">رقم الآيبان (IBAN)</span>
                    <button
                      type="button"
                      onClick={handleCopyIban}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                        copiedIban
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                      }`}
                    >
                      {copiedIban ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>تم النسخ</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>نسخ الآيبان</span>
                        </>
                      )}
                    </button>
                  </div>
                  <code
                    className="block font-mono font-black text-xs text-stone-950 bg-stone-50 px-2 py-1.5 rounded-lg border border-stone-200 text-center select-all break-all"
                    dir="ltr"
                  >
                    {formatIbanDisplay(rawBankIban)}
                  </code>
                </div>
              </>
            ) : (
              <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>لم يتم تسجيل رقم الآيبان في إعدادات المتجر بعد — يرجى التواصل مع المتجر عبر الواتساب أدناه.</span>
              </div>
            )}
          </div>
        )}

        {/* Delivery / Pickup Confirmation PIN Card */}
        <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-200/90 text-center space-y-1.5 shadow-sm">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100/80 text-amber-900 text-[11px] font-bold">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
            <span>
              {order.deliveryType === 'pickup'
                ? 'كود الاستلام من الفرع'
                : 'كود تأكيد التسليم للمندوب'}
            </span>
          </div>
          <div className="text-3xl font-black font-mono tracking-widest text-amber-700 py-0.5 select-all">
            {getOrderDeliveryPin(order)}
          </div>
          <p className="text-[11px] text-amber-800 leading-relaxed">
            {order.deliveryType === 'pickup'
              ? 'أبرز هذا الكود لموظف الفرع عند حضورك لاستلام طلبك بنجاح 🏪'
              : 'زوّد مندوب التوصيل بهذا الكود السري عند وصول الشحنة ليتمكن من تأكيد تسليمها بنجاح 📦'}
          </p>
        </div>

        {/* Actions */}
        <div className="space-y-2.5 pt-2">
          {/* Re-open WhatsApp */}
          {settings.whatsappNumber && (
            <button
              onClick={handleReopenWhatsApp}
              className="w-full py-3.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-all active:scale-98 cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              <span>فتح محادثة واتساب مع المتجر</span>
            </button>
          )}

          {/* Copy Invoice */}
          <button
            onClick={handleCopyInvoice}
            className="w-full py-2.5 px-4 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" />
                <span className="text-emerald-700">تم نسخ نص الفاتورة!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-stone-500" />
                <span>نسخ نص الفاتورة</span>
              </>
            )}
          </button>

          {/* View ZATCA Tax Invoice */}
          <button
            onClick={() => setShowInvoiceModal(true)}
            className="w-full py-2.5 px-4 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4 text-emerald-400" />
            <span>عرض وطباعة الفاتورة الضريبية (ZATCA)</span>
          </button>

          {/* Track Order Now */}
          <button
            onClick={() => {
              onClose();
              onTrackOrder(order.id);
            }}
            className="w-full py-3 px-4 text-white rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
            style={{ backgroundColor: brand.primaryColor }}
          >
            <PackageCheck className="w-4 h-4" />
            <span>تتبع حالة هذا الطلب مباشرة</span>
          </button>

          {/* Back to store */}
          <button
            onClick={onClose}
            className="text-xs text-stone-500 hover:text-stone-800 pt-2 block mx-auto underline cursor-pointer"
          >
            متابعة تصفح المتجر
          </button>
        </div>
      </div>

      {/* ZATCA Tax Invoice Modal (Customer View: A4 Invoice only, internal merchant labels hidden) */}
      <InvoiceModal
        isOpen={showInvoiceModal}
        onClose={() => setShowInvoiceModal(false)}
        order={order}
        settings={settings}
        initialFormat="a4"
        isCustomerView={true}
      />
    </div>
  );
};
