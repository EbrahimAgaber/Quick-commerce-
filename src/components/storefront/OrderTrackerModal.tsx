import React, { useState, useEffect, useMemo } from 'react';
import { Order, OrderStatus, StoreSettings } from '../../types/store';
import { StoreManager } from '../../services/storeManager';
import { 
  X, 
  Search, 
  PackageCheck, 
  Clock, 
  Package, 
  Truck, 
  CheckCircle2, 
  XCircle, 
  MessageCircle,
  MapPin,
  Calendar,
  CreditCard,
  Loader2,
  FileText,
  RotateCcw,
  ShieldCheck,
  Store
} from 'lucide-react';
import { createWhatsAppUrl } from '../../utils/whatsappInvoice';
import { getPaymentMethodLabel, isOnlinePaymentMethod } from '../../utils/paymentEngine';
import { InvoiceModal } from './InvoiceModal';
import { ReturnRequestModal } from './ReturnRequestModal';
import { MoyasarPaymentModal } from './MoyasarPaymentModal';
import { PaylinkPaymentModal } from './PaylinkPaymentModal';
import type { RecentShopperOrder } from './OrderSuccessModal';

interface OrderTrackerModalProps {
  isOpen: boolean;
  onClose: () => void;
  storeId: string;
  orders: Order[];
  settings: StoreSettings;
  initialOrderId?: string;
  onReorder?: (order: Order) => void;
}

const DELIVERY_STEPS: { status: OrderStatus; label: string; desc: string; icon: any }[] = [
  {
    status: 'Received',
    label: 'تم استلام الطلب',
    desc: 'تم تسجيل الطلب وتأكيد بيانات العميل',
    icon: Clock,
  },
  {
    status: 'In Progress',
    label: 'قيد التجهيز',
    desc: 'جاري تجهيز وتغليف المنتجات المطلوبة',
    icon: Package,
  },
  {
    status: 'Out for Delivery',
    label: 'جاري التوصيل',
    desc: 'الشحنة مع مندوب التوصيل أو شركة الشحن',
    icon: Truck,
  },
  {
    status: 'Delivered',
    label: 'تم التوصيل بنجاح',
    desc: 'تم تسليم الشحنة للعميل بنجاح',
    icon: CheckCircle2,
  },
];

const PICKUP_STEPS: { status: OrderStatus; label: string; desc: string; icon: any }[] = [
  {
    status: 'Received',
    label: 'تم استلام الطلب',
    desc: 'تم تسجيل طلب الاستلام من الفرع بنجاح',
    icon: Clock,
  },
  {
    status: 'In Progress',
    label: 'قيد التجهيز بالفرع',
    desc: 'جاري تجهيز وتغليف طلبك في المتجر',
    icon: Package,
  },
  {
    status: 'Out for Delivery',
    label: 'جاهز للاستلام',
    desc: 'طلبك جاهز للاستلام من مقر المتجر',
    icon: Store,
  },
  {
    status: 'Delivered',
    label: 'تم الاستلام بنجاح',
    desc: 'تم تسليم الطلب للعميل في الفرع بنجاح',
    icon: CheckCircle2,
  },
];

export const OrderTrackerModal: React.FC<OrderTrackerModalProps> = ({
  isOpen,
  onClose,
  storeId,
  orders,
  settings,
  initialOrderId = '',
  onReorder,
}) => {
  const [searchId, setSearchId] = useState(initialOrderId);
  const [searchedOrder, setSearchedOrder] = useState<Order | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [showPayNowModal, setShowPayNowModal] = useState(false);
  const [recentOrders, setRecentOrders] = useState<RecentShopperOrder[]>([]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const keysToTry = Array.from(
      new Set([
        `storelink_recent_orders_${storeId}`,
        settings.storeSlug ? `storelink_recent_orders_${settings.storeSlug}` : '',
      ].filter(Boolean))
    );
    const merged: RecentShopperOrder[] = [];
    for (const key of keysToTry) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((item) => {
            if (item?.id && !merged.some((m) => m.id === item.id)) {
              merged.push(item);
            }
          });
        }
      } catch {}
    }
    setRecentOrders(merged.slice(0, 10));
  }, [isOpen, storeId, settings.storeSlug]);

  useEffect(() => {
    // Only auto-search if the customer just completed an order and clicked "Track This Order"
    if (initialOrderId) {
      setSearchId(initialOrderId);
      handleSearch(initialOrderId);
    } else {
      setSearchId('');
      setSearchedOrder(null);
      setHasSearched(false);
    }
  }, [initialOrderId]);

  const handleSearch = async (idToSearch: string) => {
    const cleanId = idToSearch.toUpperCase().trim().replace('#', '');
    if (!cleanId) return;

    setIsSearching(true);
    try {
      const found = await StoreManager.lookupOrderById(storeId, cleanId, orders);
      setSearchedOrder(found || null);
      setHasSearched(true);
    } finally {
      setIsSearching(false);
    }
  };

  const getStepIndex = (status: OrderStatus): number => {
    switch (status) {
      case 'Received':
        return 0;
      case 'In Progress':
        return 1;
      case 'Out for Delivery':
        return 2;
      case 'Delivered':
      case 'Return Requested':
      case 'Returned':
      case 'Refunded':
      case 'Partially Refunded':
        return 3;
      case 'Cancelled':
        return -1;
      default:
        return 0;
    }
  };

  const isReturnEligible = useMemo(() => {
    if (!searchedOrder || searchedOrder.status !== 'Delivered') return false;
    const deliveryDate = searchedOrder.driverDeliveredAt || searchedOrder.timestamp;
    const eligibleTime = searchedOrder.returnEligibleUntil
      ? new Date(searchedOrder.returnEligibleUntil).getTime()
      : new Date(deliveryDate).getTime() + 7 * 24 * 60 * 60 * 1000;
    return Date.now() <= eligibleTime;
  }, [searchedOrder]);

  const eligibleUntilFormatted = useMemo(() => {
    if (!searchedOrder) return '';
    const deliveryDate = searchedOrder.driverDeliveredAt || searchedOrder.timestamp;
    const eligibleTime = searchedOrder.returnEligibleUntil
      ? new Date(searchedOrder.returnEligibleUntil)
      : new Date(new Date(deliveryDate).getTime() + 7 * 24 * 60 * 60 * 1000);
    return eligibleTime.toLocaleDateString('ar-SA');
  }, [searchedOrder]);

  const currentStepIdx = searchedOrder ? getStepIndex(searchedOrder.status) : 0;
  const activeSteps = searchedOrder?.deliveryType === 'pickup' ? PICKUP_STEPS : DELIVERY_STEPS;
  const savedRecentMatch = searchedOrder
    ? recentOrders.find((r) => r.id.toUpperCase() === searchedOrder.id.toUpperCase())
    : undefined;
  const resolvedDeliveryPin =
    (searchedOrder?.deliveryPin && /^\d{4}$/.test(searchedOrder.deliveryPin)
      ? searchedOrder.deliveryPin
      : undefined) ||
    (savedRecentMatch?.deliveryPin && /^\d{4}$/.test(savedRecentMatch.deliveryPin)
      ? savedRecentMatch.deliveryPin
      : undefined);
  const activeOnlineProvider = settings.paymentLinkProvider === 'moyasar' ? 'moyasar' : 'paylink';

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showInvoiceModal && !showReturnModal && !showPayNowModal) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, showInvoiceModal, showReturnModal, showPayNowModal, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end sm:items-center sm:justify-center p-0 sm:p-4 bg-stone-950/70 backdrop-blur-xs">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="relative w-full max-w-2xl bg-white rounded-t-[28px] sm:rounded-3xl shadow-2xl overflow-hidden z-10 border-t sm:border border-stone-200 flex flex-col max-h-[92vh] sm:max-h-[90vh] pb-safe animate-in slide-in-from-bottom-5 sm:zoom-in-95 duration-200">
        {/* Mobile Drag Indicator Handle */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center bg-stone-50 cursor-grab">
          <div className="w-10 h-1 bg-stone-300 rounded-full" />
        </div>
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-stone-200 bg-stone-50 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center">
              <PackageCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-stone-900">
                تتبع حالة الطلب والشحنة
              </h3>
              <p className="text-xs text-stone-500">
                أدخل رقم الطلب المرفق في فاتورتك لمتابعة حالة التجهيز والتوصيل
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-stone-200 text-stone-600 hover:text-stone-900 flex items-center justify-center transition-colors cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-6">
          {/* Search Box */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-stone-700">
              أدخل رقم الطلب الخاص بك (مثال: BA-4821):
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={searchId}
                  onChange={(e) => setSearchId(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearch(searchId)}
                  placeholder="رقم الطلب (BA-XXXX)"
                  className="w-full pr-10 pl-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-stone-900 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                />
                <Search className="absolute right-3 top-3 w-4 h-4 text-stone-400" />
              </div>

              <button
                onClick={() => handleSearch(searchId)}
                disabled={isSearching || !searchId.trim()}
                className="px-5 py-2.5 bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 cursor-pointer"
              >
                {isSearching && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>بحث</span>
              </button>
            </div>

            {/* 1-Tap Recent Shopper Orders Chips */}
            {!searchedOrder && recentOrders.length > 0 && (
              <div className="pt-2 space-y-1.5">
                <span className="text-[11px] font-bold text-stone-500 block">
                  طلباتك الأخيرة على هذا الجهاز:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {recentOrders.map((rec) => (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => {
                        setSearchId(rec.id);
                        handleSearch(rec.id);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-blue-50 border border-stone-200 hover:border-blue-300 text-xs font-bold text-stone-800 hover:text-blue-800 transition-colors cursor-pointer"
                    >
                      <span className="font-mono">#{rec.id}</span>
                      <span className="text-[10px] text-stone-500 font-mono">
                        ({Number(rec.total || 0).toLocaleString('en-US')} {settings.currency})
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Searched Order Result */}
          {searchedOrder ? (
            <div className="space-y-6">
              {/* Status Header Card */}
              <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-stone-500">رقم الطلب:</span>
                    <span className="text-base font-black font-mono text-stone-900">
                      #{searchedOrder.id}
                    </span>
                  </div>
                  <div className="text-xs text-stone-500 flex items-center gap-1 mt-0.5">
                    <Calendar className="w-3.5 h-3.5 text-stone-400" />
                    <span>
                      {new Date(searchedOrder.timestamp).toLocaleDateString('ar-SA', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-stone-500">الحالة الحالية:</span>
                  <span
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${
                      searchedOrder.status === 'Delivered' || searchedOrder.status === 'Paid'
                        ? 'bg-emerald-100 text-emerald-800'
                        : searchedOrder.status === 'Pending Payment'
                        ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300'
                        : searchedOrder.status === 'Payment Failed' || searchedOrder.status === 'Cancelled'
                        ? 'bg-red-100 text-red-800'
                        : searchedOrder.status === 'Return Requested'
                        ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300'
                        : searchedOrder.status === 'Returned' || searchedOrder.status === 'Refunded' || searchedOrder.status === 'Partially Refunded'
                        ? 'bg-purple-100 text-purple-800 ring-1 ring-purple-300'
                        : searchedOrder.status === 'Out for Delivery'
                        ? 'bg-blue-100 text-blue-800'
                        : searchedOrder.status === 'In Progress'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-stone-200 text-stone-800'
                    }`}
                  >
                    {searchedOrder.status === 'Delivered'
                      ? 'تم التوصيل بنجاح'
                      : searchedOrder.status === 'Paid'
                      ? 'مدفوع ومؤكد'
                      : searchedOrder.status === 'Pending Payment'
                      ? 'بانتظار إتمام الدفع'
                      : searchedOrder.status === 'Payment Failed'
                      ? 'فشل الدفع الإلكتروني'
                      : searchedOrder.status === 'Return Requested'
                      ? 'طلب استرجاع قيد المراجعة'
                      : searchedOrder.status === 'Returned'
                      ? 'تم الإرجاع'
                      : searchedOrder.status === 'Refunded'
                      ? 'تم الاسترداد'
                      : searchedOrder.status === 'Partially Refunded'
                      ? 'استرداد جزئي'
                      : searchedOrder.status === 'Out for Delivery'
                      ? 'جاري التوصيل'
                      : searchedOrder.status === 'In Progress'
                      ? 'قيد التجهيز'
                      : searchedOrder.status === 'Cancelled'
                      ? 'ملغي'
                      : 'تم الاستلام'}
                  </span>
                </div>
              </div>

              {/* Pending / Failed Payment Direct Retry Action */}
              {(searchedOrder.status === 'Pending Payment' || searchedOrder.status === 'Payment Failed') &&
                isOnlinePaymentMethod(searchedOrder.paymentMethod) && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5 text-right">
                    <h4 className="text-xs font-extrabold text-amber-950">
                      {searchedOrder.status === 'Payment Failed'
                        ? 'تعذر إتمام الدفع السابق — يمكنك المحاولة مجدداً'
                        : 'هذا الطلب بانتظار إتمام الدفع الإلكتروني'}
                    </h4>
                    <p className="text-[11px] text-amber-800">
                      أكمل السداد الآن لتأكيد الطلب وبدء التجهيز فوراً.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPayNowModal(true)}
                    className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>إتمام الدفع الآن</span>
                  </button>
                </div>
              )}

              {/* Return Status Alerts if Applicable */}
              {searchedOrder.status === 'Return Requested' && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1.5 animate-in fade-in">
                  <div className="flex items-center gap-2 font-bold text-xs">
                    <RotateCcw className="w-4 h-4 text-amber-600" />
                    <span>تم تقديم طلب استرجاع لهذا الطلب</span>
                  </div>
                  <p className="text-xs text-amber-800 leading-relaxed">
                    السبب المسجل: <span className="font-semibold">{searchedOrder.returnReason || 'طلب استرجاع أو استبدال'}</span>. يقوم فريق المتجر بمراجعة الطلب وترتيب الاستلام أو الاستبدال معك.
                  </p>
                </div>
              )}

              {(searchedOrder.status === 'Returned' || searchedOrder.status === 'Refunded') && (
                <div className="p-4 rounded-2xl bg-purple-50 border border-purple-200 text-purple-900 space-y-1.5 animate-in fade-in">
                  <div className="flex items-center gap-2 font-bold text-xs">
                    <CheckCircle2 className="w-4 h-4 text-purple-600" />
                    <span>تم إنهاء استرجاع الطلب</span>
                  </div>
                  <p className="text-xs text-purple-800 leading-relaxed">
                    تم استلام المنتجات المرتجعة ومعالجة تسوية المبلغ بنجاح وفق سياسة المتجر.
                  </p>
                </div>
              )}

              {/* Delivery / Pickup PIN Badge for Active Orders (only when genuine PIN is available) */}
              {resolvedDeliveryPin &&
               searchedOrder.status !== 'Delivered' && 
               searchedOrder.status !== 'Cancelled' && 
               searchedOrder.status !== 'Returned' && 
               searchedOrder.status !== 'Refunded' && (
                <div className="p-3.5 rounded-2xl bg-amber-50/90 border border-amber-200/90 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-amber-600" />
                      <span>
                        {searchedOrder.deliveryType === 'pickup'
                          ? 'كود الاستلام من الفرع:'
                          : 'كود تأكيد التسليم للمندوب:'}
                      </span>
                    </span>
                    <p className="text-[11px] text-amber-800">
                      {searchedOrder.deliveryType === 'pickup'
                        ? 'يرجى إبراز هذا الكود لموظف الفرع عند استلام طلبك'
                        : 'يرجى تزويد مندوب التوصيل بهذا الكود عند وصول الشحنة لإتمام التسليم'}
                    </p>
                  </div>
                  <div className="text-2xl font-black font-mono tracking-widest text-amber-700 bg-white px-3.5 py-1 rounded-xl border border-amber-200 shadow-2xs select-all">
                    {resolvedDeliveryPin}
                  </div>
                </div>
              )}

              {/* Milestone Progress Stepper */}
              {searchedOrder.status !== 'Cancelled' ? (
                <div className="py-2">
                  <h4 className="text-xs font-bold text-stone-700 mb-4">
                    {searchedOrder.deliveryType === 'pickup'
                      ? 'مسار تجهيز واستلام الطلب من الفرع:'
                      : 'مسار تجهيز وشحن الطلب:'}
                  </h4>

                  <div className="relative">
                    <div className="space-y-6 sm:space-y-0 sm:grid sm:grid-cols-4 gap-2">
                      {activeSteps.map((step, idx) => {
                        const Icon = step.icon;
                        const isDone = currentStepIdx >= idx;
                        const isCurrent = currentStepIdx === idx;

                        return (
                          <div
                            key={step.status}
                            className={`flex sm:flex-col items-center sm:items-center text-right sm:text-center gap-3 sm:gap-2 p-2 rounded-xl transition-all ${
                              isCurrent ? 'bg-blue-50/80 ring-1 ring-blue-300' : ''
                            }`}
                          >
                            <div
                              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 font-bold transition-all ${
                                isDone
                                  ? 'bg-stone-900 text-white ring-4 ring-blue-100'
                                  : 'bg-stone-100 text-stone-400 border border-stone-200'
                              }`}
                            >
                              <Icon className="w-5 h-5" />
                            </div>

                            <div className="flex-1 sm:flex-initial">
                              <h5
                                className={`text-xs font-bold leading-tight ${
                                  isDone ? 'text-stone-900' : 'text-stone-400'
                                }`}
                              >
                                {step.label}
                              </h5>
                              <p className="text-[11px] text-stone-500 mt-0.5 line-clamp-2">
                                {step.desc}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-3">
                  <XCircle className="w-6 h-6 text-red-600 shrink-0" />
                  <div>
                    <h5 className="font-bold">هذا الطلب تم إلغاؤه</h5>
                    <p className="text-[11px] text-red-700">
                      يرجى التواصل مع خدمة العملاء لمعرفة تفاصيل الإلغاء أو إعادة تقديم الطلب.
                    </p>
                  </div>
                </div>
              )}

              {/* Courier Tracking Notes */}
              {searchedOrder.trackingNotes && (
                <div className="p-4 rounded-2xl bg-blue-50/50 border border-blue-200/70 text-xs space-y-1">
                  <span className="font-bold text-blue-900 flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-blue-700" />
                    ملاحظات التتبع والشحن:
                  </span>
                  <p className="text-stone-700 font-medium leading-relaxed">
                    {searchedOrder.trackingNotes}
                  </p>
                </div>
              )}

              {/* Privacy-Safe Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 space-y-1">
                  <span className="font-bold text-stone-800 flex items-center gap-1.5">
                    {searchedOrder.deliveryType === 'pickup' ? (
                      <Store className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <MapPin className="w-3.5 h-3.5 text-stone-500" />
                    )}
                    {searchedOrder.deliveryType === 'pickup' ? 'طريقة الاستلام:' : 'مدينة التوصيل:'}
                  </span>
                  <p className="text-stone-700 font-semibold">
                    {searchedOrder.deliveryType === 'pickup'
                      ? 'استلام من الفرع / المتجر (بدون شحن)'
                      : searchedOrder.city}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 space-y-1">
                  <span className="font-bold text-stone-800 flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-stone-500" />
                    طريقة الدفع والمبلغ:
                  </span>
                  <p className="text-stone-700">{getPaymentMethodLabel(searchedOrder.paymentMethod)}</p>
                  <p className="text-stone-900 font-bold font-mono tabular-nums text-sm">
                    {searchedOrder.grandTotal.toLocaleString('en-US')} {settings.currency}
                  </p>
                </div>
              </div>

              {/* Items in order */}
              <div className="border border-stone-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h5 className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-stone-500" />
                    <span>المنتجات المطلوبة:</span>
                  </h5>
                  <span className="text-[11px] font-bold text-stone-500">
                    {searchedOrder.items?.length || 1} منتج
                  </span>
                </div>

                {searchedOrder.items && searchedOrder.items.length > 0 ? (
                  <div className="divide-y divide-stone-100 space-y-2">
                    {searchedOrder.items.map((item, idx) => (
                      <div key={idx} className="pt-2 flex items-center justify-between text-xs gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {item.imageUrl && (
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              className="w-10 h-10 object-cover rounded-lg border border-stone-100 shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="font-bold text-stone-800 truncate">{item.name}</p>
                            {item.variant && (
                              <p className="text-[11px] text-stone-500">{item.variant}</p>
                            )}
                          </div>
                        </div>
                        <div className="text-left shrink-0">
                          <p className="font-bold text-stone-900 font-mono">
                            {item.price} {settings.currency} × {item.quantity}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-stone-600 leading-relaxed font-mono">
                    {searchedOrder.itemsSummary}
                  </p>
                )}
              </div>

              {/* Reorder Button: automatically adds items back into cart */}
              {onReorder && (
                <button
                  type="button"
                  onClick={() => {
                    onReorder(searchedOrder);
                    onClose();
                  }}
                  className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-sm active:scale-98 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 text-white" />
                  <span>إعادة طلب هذه المنتجات (إضافة للسلة)</span>
                </button>
              )}

              {/* Return / Exchange Action Card for Delivered Orders */}
              {searchedOrder.status === 'Delivered' && (
                <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-amber-950 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-amber-600" />
                      سياسة الاسترجاع والاستبدال (وزارة التجارة)
                    </span>
                    <span className="text-[11px] text-amber-800 font-medium">
                      {isReturnEligible ? `متاح حتى ${eligibleUntilFormatted}` : 'انتهت فترة الاسترجاع'}
                    </span>
                  </div>

                  <p className="text-[11px] text-stone-600 leading-relaxed">
                    يحق لك طلب استرجاع أو استبدال المنتج في حال وجود عيب مصنعي أو رغبة في استبدال المقاس وفق الشروط والأنظمة.
                  </p>

                  {isReturnEligible && (
                    <button
                      type="button"
                      onClick={() => setShowReturnModal(true)}
                      className="w-full py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>تقديم طلب استرجاع أو استبدال للمنتجات</span>
                    </button>
                  )}
                </div>
              )}

              {/* View Tax Invoice Button */}
              <button
                type="button"
                onClick={() => setShowInvoiceModal(true)}
                className="w-full py-2.5 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <FileText className="w-4 h-4 text-emerald-400" />
                <span>عرض وطباعة الفاتورة الضريبية (ZATCA)</span>
              </button>

              {/* Inquire on WhatsApp */}
              {settings.whatsappNumber && (
                <a
                  href={createWhatsAppUrl(
                    settings.whatsappNumber,
                    `مرحباً متجر ${settings.storeName}، أود الاستفسار عن حالة طلبي رقم #${searchedOrder.id}.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>مراسلة المتجر عبر واتساب بخصوص هذا الطلب</span>
                </a>
              )}
            </div>
          ) : hasSearched ? (
            <div className="py-12 text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-stone-100 text-stone-400 mx-auto flex items-center justify-center">
                <Search className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-stone-800">
                لم يتم العثور على أي طلب برقم: {searchId}
              </h4>
              <p className="text-xs text-stone-500 max-w-sm mx-auto">
                يرجى التأكد من كتابة رمز الطلب بشكل صحيح كما ورد في رسالة الواتساب أو الفاتورة.
              </p>
            </div>
          ) : null}
        </div>
      </div>

      {/* ZATCA Tax Invoice Modal (Customer View: A4 Invoice only) */}
      <InvoiceModal
        isOpen={showInvoiceModal}
        onClose={() => setShowInvoiceModal(false)}
        order={searchedOrder}
        settings={settings}
        initialFormat="a4"
        isCustomerView={true}
      />

      {/* Return Request Modal */}
      {searchedOrder && (
        <ReturnRequestModal
          isOpen={showReturnModal}
          onClose={() => setShowReturnModal(false)}
          order={searchedOrder}
          settings={settings}
          storeId={storeId}
          onSuccess={() => {
            // Refresh order state in background while keeping ReturnRequestModal open on its success & WhatsApp confirmation view
            handleSearch(searchedOrder.id);
          }}
        />
      )}

      {/* Pay Pending Order Modal (respects merchant's active payment gateway) */}
      {searchedOrder && showPayNowModal && activeOnlineProvider === 'moyasar' && (
        <MoyasarPaymentModal
          isOpen={showPayNowModal}
          onClose={() => setShowPayNowModal(false)}
          order={searchedOrder}
          settings={settings}
          storeSlug={searchedOrder.storeSlug || settings.storeSlug}
          onPaymentSuccess={(paidOrder) => {
            setSearchedOrder(paidOrder);
            setShowPayNowModal(false);
          }}
        />
      )}

      {searchedOrder && showPayNowModal && activeOnlineProvider !== 'moyasar' && (
        <PaylinkPaymentModal
          isOpen={showPayNowModal}
          onClose={() => setShowPayNowModal(false)}
          order={searchedOrder}
          settings={settings}
          storeSlug={searchedOrder.storeSlug || settings.storeSlug}
          onPaymentSuccess={(paidOrder) => {
            setSearchedOrder(paidOrder);
            setShowPayNowModal(false);
          }}
        />
      )}
    </div>
  );
};
