import React, { useState, useMemo, useEffect, useDeferredValue } from 'react';
import {
  Truck,
  Download,
  TrendingUp,
  MapPin,
  ShoppingBag,
  Search,
  Package,
  MessageCircle,
  Eye,
  FileText,
  Tag,
  CheckCircle2,
  Clock,
  X,
  Store,
  ArrowLeft,
} from 'lucide-react';
import type { Order, OrderStatus, StoreSettings, OrderItem } from '../../../types/store';
import type { PrintDocumentFormat } from '../../storefront/InvoiceModal';
import { getPaymentMethodLabel, isBankTransferMethod } from '../../../utils/paymentEngine';

interface OrdersTabProps {
  orders: Order[];
  settings: StoreSettings;
  brand: {
    primaryColor: string;
    neutralColor: string;
    fontClass?: string;
  };
  onOrderStatusChange: (orderId: string, newStatus: OrderStatus) => void;
  onDispatchToDriver: (order: Order) => void;
  onContactCustomerWhatsApp: (order: Order) => void;
  onSelectOrderDetail: (order: Order) => void;
  onOpenInvoice: (order: Order, format?: PrintDocumentFormat) => void;
  onOpenSettlement: () => void;
  onExportCSV: () => void;
  localTrackingNotes: Record<string, string>;
  onTrackingNoteChange: (orderId: string, note: string) => void;
  onCommitTrackingNote: (orderId: string) => void;
  onOpenWhatsAppConnect?: () => void;
  isWhatsAppConnected?: boolean;
}

export const OrdersTab: React.FC<OrdersTabProps> = ({
  orders,
  settings,
  brand,
  onOrderStatusChange,
  onDispatchToDriver,
  onContactCustomerWhatsApp,
  onSelectOrderDetail,
  onOpenInvoice,
  onOpenSettlement,
  onExportCSV,
  localTrackingNotes,
  onTrackingNoteChange,
  onCommitTrackingNote,
  onOpenWhatsAppConnect,
  isWhatsAppConnected,
}) => {
  const [orderStatusFilter, setOrderStatusFilter] = useState<OrderStatus | 'ALL'>('ALL');
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const deferredOrderSearchQuery = useDeferredValue(orderSearchQuery);
  const [visibleOrdersLimit, setVisibleOrdersLimit] = useState(40);
  const [previewReceiptOrder, setPreviewReceiptOrder] = useState<Order | null>(null);

  useEffect(() => {
    setVisibleOrdersLimit(40);
  }, [orderStatusFilter, deferredOrderSearchQuery]);

  useEffect(() => {
    if (!previewReceiptOrder) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewReceiptOrder(null);
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [previewReceiptOrder]);

  const isBankTransferOrder = (ord: Order) =>
    Boolean(ord.bankTransferReceiptUrl || isBankTransferMethod(ord.paymentMethod));

  const isOrderPaid = (ord: Order) =>
    ord.status === 'Paid' || ord.paymentStatus === 'paid' || Boolean(ord.paidAt);

  const getStatusLabel = (status: OrderStatus): string => {
    const labels: Record<OrderStatus, string> = {
      'Pending Payment': 'بانتظار الدفع',
      Received: 'تم الاستلام',
      Paid: 'مدفوع',
      'In Progress': 'قيد التجهيز',
      'Out for Delivery': 'جاري التوصيل',
      Delivered: 'تم التوصيل',
      'Return Requested': 'طلب استرجاع',
      Returned: 'تم الإرجاع',
      'Partially Refunded': 'استرداد جزئي',
      Refunded: 'مسترد بالكامل',
      'Payment Failed': 'فشل الدفع',
      Cancelled: 'ملغي',
    };
    return labels[status] || status;
  };

  const SAFE_OPERATIONAL_STATUSES: OrderStatus[] = [
    'Received',
    'In Progress',
    'Out for Delivery',
    'Delivered',
  ];

  const getStatusSelectClass = (status: OrderStatus): string => {
    if (status === 'Delivered' || status === 'Paid') return 'bg-emerald-50 text-emerald-800 border-emerald-300';
    if (status === 'Pending Payment' || status === 'Return Requested' || status === 'In Progress') {
      return 'bg-amber-50 text-amber-800 border-amber-300';
    }
    if (status === 'Returned' || status === 'Refunded' || status === 'Partially Refunded') {
      return 'bg-purple-50 text-purple-800 border-purple-300';
    }
    if (status === 'Out for Delivery') return 'bg-blue-50 text-blue-800 border-blue-300';
    if (status === 'Cancelled' || status === 'Payment Failed') return 'bg-rose-50 text-rose-800 border-rose-300';
    return 'bg-stone-100 text-stone-800 border-stone-300';
  };

  const getNextStatusAction = (
    ord: Order
  ): { nextStatus: OrderStatus; label: string; toneClass: string } | null => {
    switch (ord.status) {
      case 'Pending Payment':
        return {
          nextStatus: 'Paid',
          label: 'اعتماد الدفع',
          toneClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
        };
      case 'Received':
      case 'Paid':
        return {
          nextStatus: 'In Progress',
          label: 'بدء التجهيز',
          toneClass: 'bg-amber-500 hover:bg-amber-600 text-white',
        };
      case 'In Progress':
        return ord.deliveryType === 'pickup'
          ? {
              nextStatus: 'Delivered',
              label: 'تأكيد الاستلام',
              toneClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
            }
          : {
              nextStatus: 'Out for Delivery',
              label: 'إرسال للتوصيل',
              toneClass: 'bg-blue-600 hover:bg-blue-700 text-white',
            };
      case 'Out for Delivery':
        return {
          nextStatus: 'Delivered',
          label: 'تأكيد التسليم',
          toneClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
        };
      case 'Return Requested':
        return {
          nextStatus: 'Returned',
          label: 'تأكيد الإرجاع',
          toneClass: 'bg-purple-600 hover:bg-purple-700 text-white',
        };
      default:
        return null;
    }
  };

  // Deduplicate orders by ID defensively
  const dedupedOrders = useMemo(() => {
    const map = new Map<string, Order>();
    for (const o of orders) {
      if (!o || !o.id) continue;
      const cleanId = String(o.id).trim().toUpperCase();
      if (!map.has(cleanId)) {
        map.set(cleanId, o);
      }
    }
    return Array.from(map.values());
  }, [orders]);

  // Accurate Metrics (Excludes Cancelled, Returned, and Refunded orders from Revenue)
  const validOrders = useMemo(
    () =>
      dedupedOrders.filter(
        (o) => o.status !== 'Cancelled' && o.status !== 'Returned' && o.status !== 'Refunded'
      ),
    [dedupedOrders]
  );

  const totalRevenue = useMemo(
    () =>
      Math.round(
        validOrders.reduce((sum, o) => {
          const net = (Number(o.grandTotal) || 0) - (Number(o.refundedAmount) || 0);
          return sum + Math.max(0, net);
        }, 0) * 100
      ) / 100,
    [validOrders]
  );

  const deliveredOrders = useMemo(
    () => dedupedOrders.filter((o) => o.status === 'Delivered').length,
    [dedupedOrders]
  );

  const averageOrderValue = useMemo(() => {
    return validOrders.length > 0 ? Math.round(totalRevenue / validOrders.length) : 0;
  }, [validOrders.length, totalRevenue]);

  const cityBreakdown = useMemo(() => {
    const counts: Record<string, { count: number; total: number }> = {};
    validOrders.forEach((o) => {
      const c = o.city || 'أخرى';
      if (!counts[c]) counts[c] = { count: 0, total: 0 };
      counts[c].count += 1;
      counts[c].total += o.grandTotal;
    });
    return Object.entries(counts).sort((a, b) => b[1].total - a[1].total);
  }, [validOrders]);

  const topProducts = useMemo(() => {
    const map: Record<string, { name: string; qty: number; revenue: number }> = {};
    validOrders.forEach((o) => {
      (o.items || []).forEach((item: OrderItem) => {
        const id = item.productId || item.name;
        if (!map[id]) map[id] = { name: item.name, qty: 0, revenue: 0 };
        map[id].qty += item.quantity;
        map[id].revenue += Number(item.price || 0) * item.quantity;
      });
    });
    return Object.values(map).sort((a, b) => b.qty - a.qty).slice(0, 5);
  }, [validOrders]);

  // Single-pass status counts so filter pills never scan dedupedOrders 10 times per render
  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {
      ALL: dedupedOrders.length,
      'Pending Payment': 0,
      Received: 0,
      Paid: 0,
      'In Progress': 0,
      'Out for Delivery': 0,
      Delivered: 0,
      'Return Requested': 0,
      Returned: 0,
      'Payment Failed': 0,
      Cancelled: 0,
    };
    for (let i = 0; i < dedupedOrders.length; i++) {
      const st = dedupedOrders[i].status;
      if (st === 'Returned' || st === 'Refunded' || st === 'Partially Refunded') {
        counts.Returned += 1;
      } else if (counts[st] !== undefined) {
        counts[st] += 1;
      }
    }
    return counts;
  }, [dedupedOrders]);

  const filteredOrders = useMemo(() => {
    const q = deferredOrderSearchQuery.toLowerCase().trim();
    return dedupedOrders.filter((ord) => {
      if (orderStatusFilter !== 'ALL') {
        if (orderStatusFilter === 'Returned') {
          if (ord.status !== 'Returned' && ord.status !== 'Refunded' && ord.status !== 'Partially Refunded') {
            return false;
          }
        } else if (ord.status !== orderStatusFilter) {
          return false;
        }
      }
      if (q) {
        const matchId = ord.id.toLowerCase().includes(q);
        const matchName = ord.customerName.toLowerCase().includes(q);
        const matchPhone = ord.customerPhone.toLowerCase().includes(q);
        const matchCity = ord.city.toLowerCase().includes(q);
        if (!matchId && !matchName && !matchPhone && !matchCity) return false;
      }
      return true;
    });
  }, [dedupedOrders, orderStatusFilter, deferredOrderSearchQuery]);

  const visibleOrders = useMemo(
    () => filteredOrders.slice(0, visibleOrdersLimit),
    [filteredOrders, visibleOrdersLimit]
  );

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base sm:text-lg font-bold text-slate-900">سجل الطلبات</h3>
            <span className="text-xs font-mono tabular-nums font-bold px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700">
              {dedupedOrders.length}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            تابع الطلبات الواردة بالوقت الفعلي، اعتمد التحويلات، ونسّق التوصيل مع المندوب
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {onOpenWhatsAppConnect && (
            <button
              type="button"
              onClick={onOpenWhatsAppConnect}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2 shadow-2xs transition-colors cursor-pointer border ${
                isWhatsAppConnected
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
              }`}
              title="ربط واتساب لإرسال مهام التوصيل للمندوب تلقائياً"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isWhatsAppConnected ? 'bg-emerald-500' : 'bg-slate-300'
                }`}
              />
              <span>{isWhatsAppConnected ? 'واتساب متصل' : 'ربط واتساب'}</span>
            </button>
          )}

          {orders.length > 0 && (
            <button
              type="button"
              onClick={onExportCSV}
              className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>تصدير CSV</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettlement}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
            title="تصفية حسابات ومبالغ التوصيل مع المندوب"
          >
            <Truck className="w-3.5 h-3.5 text-emerald-400" />
            <span>تصفية المندوب</span>
          </button>
        </div>
      </div>

      {/* Analytics & Insights Performance Breakdown */}
      {validOrders.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {/* AOV & Efficiency Card */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">الأداء والكفاءة</span>
              <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500">متوسط قيمة الطلب</span>
                <span className="font-mono tabular-nums font-bold text-slate-900">
                  {averageOrderValue.toLocaleString('en-US')} {settings.currency}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500">معدل إتمام التوصيل</span>
                <span className="font-mono tabular-nums font-bold text-emerald-700">
                  {dedupedOrders.length > 0 ? Math.round((deliveredOrders / dedupedOrders.length) * 100) : 0}%
                </span>
              </div>
            </div>
          </div>

          {/* Geographic Performance */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">أعلى المدن مبيعاً</span>
              <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                <MapPin className="w-4 h-4" />
              </div>
            </div>
            <div className="space-y-1.5 max-h-24 overflow-y-auto text-xs">
              {cityBreakdown.slice(0, 3).map(([cityName, data]) => (
                <div key={cityName} className="flex justify-between items-center gap-2">
                  <span className="text-slate-700 font-medium truncate">
                    {cityName} <span className="text-slate-400">({data.count})</span>
                  </span>
                  <span className="font-mono tabular-nums font-bold text-slate-900 shrink-0">
                    {data.total.toLocaleString('en-US')} {settings.currency}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Top Selling Products */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">المنتجات الأكثر طلباً</span>
              <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                <ShoppingBag className="w-4 h-4" />
              </div>
            </div>
            <div className="space-y-1.5 max-h-24 overflow-y-auto text-xs">
              {topProducts.slice(0, 3).map((p, idx) => (
                <div key={idx} className="flex justify-between items-center gap-2">
                  <span className="text-slate-700 font-medium truncate">
                    {p.name} <span className="text-slate-400">({p.qty})</span>
                  </span>
                  <span className="font-mono tabular-nums font-bold text-slate-900 shrink-0">
                    {p.revenue.toLocaleString('en-US')} {settings.currency}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Orders Filter & Search Bar */}
      {orders.length > 0 && (
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none text-xs font-bold">
            {(
              [
                { id: 'ALL', label: 'الكل', count: statusCounts.ALL, alwaysShow: true },
                { id: 'Pending Payment', label: 'بانتظار الدفع', count: statusCounts['Pending Payment'], alwaysShow: false },
                { id: 'Received', label: 'تم الاستلام', count: statusCounts.Received, alwaysShow: true },
                { id: 'Paid', label: 'مدفوع', count: statusCounts.Paid, alwaysShow: false },
                { id: 'In Progress', label: 'قيد التجهيز', count: statusCounts['In Progress'], alwaysShow: true },
                { id: 'Out for Delivery', label: 'جاري التوصيل', count: statusCounts['Out for Delivery'], alwaysShow: true },
                { id: 'Delivered', label: 'مكتمل', count: statusCounts.Delivered, alwaysShow: true },
                { id: 'Return Requested', label: 'طلبات استرجاع', count: statusCounts['Return Requested'], alwaysShow: false },
                { id: 'Returned', label: 'مرتجع / مسترد', count: statusCounts.Returned, alwaysShow: false },
                { id: 'Payment Failed', label: 'فشل الدفع', count: statusCounts['Payment Failed'], alwaysShow: false },
                { id: 'Cancelled', label: 'ملغي', count: statusCounts.Cancelled, alwaysShow: false },
              ] as const
            )
              .filter((st) => st.alwaysShow || st.count > 0 || orderStatusFilter === st.id)
              .map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setOrderStatusFilter(st.id)}
                  className={`px-3 py-1.5 rounded-xl transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                    orderStatusFilter === st.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                  }`}
                >
                  <span>{st.label}</span>
                  <span
                    className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
                      orderStatusFilter === st.id
                        ? 'bg-white/15 text-white'
                        : 'bg-white text-slate-500'
                    }`}
                  >
                    {st.count}
                  </span>
                </button>
              ))}
          </div>

          <div className="relative w-full md:w-64 shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={orderSearchQuery}
              onChange={(e) => setOrderSearchQuery(e.target.value)}
              placeholder="ابحث برقم الطلب، العميل، الجوال..."
              className="w-full ps-9 pe-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-slate-300 focus:ring-2 focus:ring-blue-500/15"
            />
            {orderSearchQuery && (
              <button
                type="button"
                onClick={() => setOrderSearchQuery('')}
                className="absolute end-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="مسح البحث"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {filteredOrders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center space-y-2.5 shadow-2xs">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
            <Package className="w-6 h-6" />
          </div>
          <h4 className="text-sm font-bold text-slate-800">
            {orders.length === 0 ? 'لا توجد طلبات مسجلة حتى الآن' : 'لا توجد طلبات مطابقة للبحث'}
          </h4>
          <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
            {orders.length === 0
              ? 'شارك رابط متجرك مع عملائك، وستظهر جميع الطلبات الواردة هنا فور إتمامها.'
              : 'جرّب تغيير حالة التصفية أو البحث بكلمة مختلفة.'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Order Cards */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {visibleOrders.map((ord) => (
              <div
                key={ord.id}
                className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3 shadow-2xs"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <span className="font-mono font-black text-sm text-[#2563EB]">#{ord.id}</span>
                    <span className="text-[11px] text-slate-400 block mt-0.5">{ord.timestamp}</span>
                  </div>
                  <select
                    value={ord.status}
                    onChange={(e) => onOrderStatusChange(ord.id, e.target.value as OrderStatus)}
                    aria-label={`تغيير حالة الطلب ${ord.id}`}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border focus:outline-none cursor-pointer ${getStatusSelectClass(ord.status)}`}
                  >
                    {!SAFE_OPERATIONAL_STATUSES.includes(ord.status) && (
                      <option value={ord.status} disabled>
                        {getStatusLabel(ord.status)}
                      </option>
                    )}
                    <option value="Received">تم الاستلام</option>
                    <option value="In Progress">قيد التجهيز</option>
                    <option value="Out for Delivery">جاري التوصيل</option>
                    <option value="Delivered">تم التوصيل</option>
                  </select>
                </div>

                {/* Bank Transfer Receipt Status & Quick Verification */}
                {isBankTransferOrder(ord) && (
                  <div
                    className={`p-3 rounded-xl border text-xs space-y-2 ${
                      isOrderPaid(ord)
                        ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                        : 'bg-amber-50/80 border-amber-200 text-amber-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold flex items-center gap-1.5">
                        {isOrderPaid(ord) ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>تحويل بنكي — تم اعتماد الدفع</span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span>تحويل بنكي — بانتظار المراجعة</span>
                          </>
                        )}
                      </span>
                      {ord.bankTransferSenderName && (
                        <span className="text-[10px] opacity-80 truncate">
                          المحوّل: {ord.bankTransferSenderName}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {ord.bankTransferReceiptUrl && (
                        <button
                          type="button"
                          onClick={() => setPreviewReceiptOrder(ord)}
                          className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>معاينة الإيصال</span>
                        </button>
                      )}
                      {!isOrderPaid(ord) && (
                        <button
                          type="button"
                          onClick={() => onOrderStatusChange(ord.id, 'Paid')}
                          className="flex-1 py-1.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>اعتماد الدفع</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 truncate">{ord.customerName}</span>
                    <span className="font-black text-slate-900 font-mono tabular-nums text-sm shrink-0">
                      {ord.grandTotal.toLocaleString('en-US')} {settings.currency}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap text-slate-500">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{ord.city} — {ord.deliveryAddress}</span>
                    {ord.deliveryType === 'pickup' && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[10px] inline-flex items-center gap-1">
                        <Store className="w-3 h-3" />
                        <span>استلام من الفرع</span>
                      </span>
                    )}
                  </div>
                  <div className="text-slate-600 bg-slate-50 p-2.5 rounded-xl font-mono text-[11px] line-clamp-2 border border-slate-100">
                    {ord.itemsSummary}
                  </div>
                </div>

                <div>
                  <input
                    type="text"
                    value={localTrackingNotes[ord.id] ?? ord.trackingNotes ?? ''}
                    onChange={(e) => onTrackingNoteChange(ord.id, e.target.value)}
                    onBlur={() => onCommitTrackingNote(ord.id)}
                    placeholder="رقم البوليصة أو ملاحظة للعميل..."
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-slate-300 focus:outline-none"
                  />
                </div>

                {(() => {
                  const nextAction = getNextStatusAction(ord);
                  return nextAction ? (
                    <button
                      type="button"
                      onClick={() => onOrderStatusChange(ord.id, nextAction.nextStatus)}
                      className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer ${nextAction.toneClass}`}
                    >
                      <span>{nextAction.label}</span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                  ) : null;
                })()}

                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onDispatchToDriver(ord)}
                    className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs text-white ${
                      isWhatsAppConnected
                        ? 'bg-emerald-600 hover:bg-emerald-700'
                        : 'bg-[#2563EB] hover:bg-blue-600'
                    }`}
                    title="إرسال تفاصيل الشحنة للمندوب عبر واتساب"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>للمندوب</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onContactCustomerWhatsApp(ord)}
                    className="flex-1 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                    <span>مراسلة العميل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectOrderDetail(ord)}
                    className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl cursor-pointer"
                    title="عرض التفاصيل"
                    aria-label="عرض تفاصيل الطلب"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenInvoice(ord, 'label')}
                    className="p-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl cursor-pointer"
                    title="طباعة ملصق الشحن"
                    aria-label="طباعة ملصق الشحن"
                  >
                    <Tag className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenInvoice(ord, 'a4')}
                    className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl cursor-pointer"
                    title="الفاتورة الضريبية"
                    aria-label="عرض الفاتورة الضريبية"
                  >
                    <FileText className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Orders Table */}
          <div
            className="hidden md:block overflow-x-auto rounded-2xl border bg-white shadow-2xs"
            style={{ borderColor: brand.neutralColor }}
          >
            <table className="w-full text-xs text-start divide-y divide-slate-200">
              <thead className="bg-slate-50/90 text-slate-600 font-bold text-[11px]">
                <tr>
                  <th className="px-4 py-3 text-start">رقم الطلب</th>
                  <th className="px-4 py-3 text-start">العميل والجوال</th>
                  <th className="px-4 py-3 text-start">المدينة والعنوان</th>
                  <th className="px-4 py-3 text-start">المنتجات</th>
                  <th className="px-4 py-3 text-start">الإجمالي والدفع</th>
                  <th className="px-4 py-3 text-start">حالة الطلب</th>
                  <th className="px-4 py-3 text-start">رقم البوليصة</th>
                  <th className="px-4 py-3 text-start">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleOrders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-3.5 font-mono font-black text-[#2563EB] whitespace-nowrap">
                      <div>#{ord.id}</div>
                      <div className="text-[10px] font-normal text-slate-400 mt-0.5">
                        {ord.timestamp}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-bold text-slate-900">{ord.customerName}</div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5" dir="ltr">
                        {ord.customerPhone}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 max-w-[200px] text-slate-700">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <strong className="font-bold">{ord.city}</strong>
                        {ord.deliveryType === 'pickup' && (
                          <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[10px] inline-flex items-center gap-1">
                            <Store className="w-2.5 h-2.5" />
                            <span>استلام فرع</span>
                          </span>
                        )}
                      </div>
                      <div className="text-slate-500 text-[11px] truncate mt-0.5">{ord.deliveryAddress}</div>
                    </td>
                    <td className="px-4 py-3.5 max-w-[200px] truncate font-mono text-slate-600">
                      {ord.itemsSummary}
                    </td>
                    <td className="px-4 py-3.5 font-black text-slate-900 font-mono tabular-nums">
                      <div>
                        {ord.grandTotal.toLocaleString('en-US')} {settings.currency}
                      </div>
                      <div className="text-[10px] font-sans font-semibold text-slate-500 mt-0.5">
                        {getPaymentMethodLabel(ord.paymentMethod)}
                      </div>
                      {ord.refundedAmount && ord.refundedAmount > 0 ? (
                        <div className="text-[10px] font-sans font-bold text-purple-700 mt-0.5">
                          مسترد: {ord.refundedAmount.toLocaleString('en-US')} {settings.currency}
                        </div>
                      ) : null}
                      {isBankTransferOrder(ord) && (
                        <div className="mt-1.5 space-y-1.5 font-sans">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              isOrderPaid(ord)
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {isOrderPaid(ord) ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" />
                                <span>تم اعتماد الإيصال</span>
                              </>
                            ) : (
                              <>
                                <Clock className="w-3 h-3" />
                                <span>بانتظار مراجعة الإيصال</span>
                              </>
                            )}
                          </span>
                          <div className="flex items-center gap-1">
                            {ord.bankTransferReceiptUrl && (
                              <button
                                type="button"
                                onClick={() => setPreviewReceiptOrder(ord)}
                                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-[10px] font-bold cursor-pointer inline-flex items-center gap-1"
                              >
                                <Eye className="w-3 h-3" />
                                <span>عرض الإيصال</span>
                              </button>
                            )}
                            {!isOrderPaid(ord) && (
                              <button
                                type="button"
                                onClick={() => onOrderStatusChange(ord.id, 'Paid')}
                                className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[10px] font-bold cursor-pointer"
                              >
                                اعتماد الدفع
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-col items-start gap-1.5">
                        <select
                          value={ord.status}
                          onChange={(e) => onOrderStatusChange(ord.id, e.target.value as OrderStatus)}
                          aria-label={`حالة الطلب ${ord.id}`}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border focus:outline-none cursor-pointer ${getStatusSelectClass(ord.status)}`}
                        >
                          {!SAFE_OPERATIONAL_STATUSES.includes(ord.status) && (
                            <option value={ord.status} disabled>
                              {getStatusLabel(ord.status)}
                            </option>
                          )}
                          <option value="Received">تم الاستلام</option>
                          <option value="In Progress">قيد التجهيز</option>
                          <option value="Out for Delivery">جاري التوصيل</option>
                          <option value="Delivered">تم التوصيل</option>
                        </select>
                        {(() => {
                          const nextAction = getNextStatusAction(ord);
                          return nextAction ? (
                            <button
                              type="button"
                              onClick={() => onOrderStatusChange(ord.id, nextAction.nextStatus)}
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 shadow-2xs transition-colors cursor-pointer whitespace-nowrap ${nextAction.toneClass}`}
                            >
                              <span>{nextAction.label}</span>
                              <ArrowLeft className="w-3 h-3" />
                            </button>
                          ) : null;
                        })()}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 min-w-[170px]">
                      <input
                        type="text"
                        value={localTrackingNotes[ord.id] ?? ord.trackingNotes ?? ''}
                        onChange={(e) => onTrackingNoteChange(ord.id, e.target.value)}
                        onBlur={() => onCommitTrackingNote(ord.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') onCommitTrackingNote(ord.id);
                        }}
                        placeholder="رقم البوليصة..."
                        className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-slate-300 focus:outline-none"
                      />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onDispatchToDriver(ord)}
                          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                            isWhatsAppConnected
                              ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                              : 'bg-blue-50 hover:bg-blue-100 text-blue-700'
                          }`}
                          title="إرسال تفاصيل الشحنة للمندوب عبر واتساب"
                          aria-label="إرسال للمندوب"
                        >
                          <Truck className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onContactCustomerWhatsApp(ord)}
                          className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg transition-colors cursor-pointer"
                          title="مراسلة العميل عبر واتساب"
                          aria-label="مراسلة العميل"
                        >
                          <MessageCircle className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectOrderDetail(ord)}
                          className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors cursor-pointer"
                          title="عرض تفاصيل الطلب"
                          aria-label="عرض تفاصيل الطلب"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenInvoice(ord, 'label')}
                          className="p-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80 rounded-lg transition-colors cursor-pointer"
                          title="طباعة ملصق الطرد"
                          aria-label="طباعة ملصق الطرد"
                        >
                          <Tag className="w-4 h-4 text-amber-700" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenInvoice(ord, 'a4')}
                          className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors cursor-pointer"
                          title="عرض وطباعة الفاتورة الضريبية"
                          aria-label="عرض الفاتورة الضريبية"
                        >
                          <FileText className="w-4 h-4 text-emerald-600" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {filteredOrders.length > visibleOrders.length && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleOrdersLimit((prev) => prev + 40)}
                className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold shadow-2xs cursor-pointer transition-colors"
              >
                عرض المزيد من الطلبات ({filteredOrders.length - visibleOrders.length} متبقي)
              </button>
            </div>
          )}
        </>
      )}

      {/* Bank Transfer Receipt Lightbox Modal */}
      {previewReceiptOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
          <div className="fixed inset-0" onClick={() => setPreviewReceiptOrder(null)} aria-hidden="true" />
          <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 p-5 z-10 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  إيصال التحويل البنكي — طلب #{previewReceiptOrder.id}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  العميل: {previewReceiptOrder.customerName} • المبلغ:{' '}
                  <span className="font-mono tabular-nums font-bold text-slate-700">
                    {previewReceiptOrder.grandTotal.toLocaleString('en-US')} {settings.currency}
                  </span>
                </p>
                {previewReceiptOrder.bankTransferSenderName && (
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    اسم المحوّل: <strong>{previewReceiptOrder.bankTransferSenderName}</strong>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewReceiptOrder(null)}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 rounded-2xl border border-slate-200 p-3 max-h-[60vh] overflow-auto flex items-center justify-center">
              {previewReceiptOrder.bankTransferReceiptUrl?.startsWith('data:image/') ||
              previewReceiptOrder.bankTransferReceiptUrl?.startsWith('http') ? (
                <img
                  src={previewReceiptOrder.bankTransferReceiptUrl}
                  alt="إيصال التحويل البنكي"
                  className="max-w-full max-h-[52vh] object-contain rounded-xl"
                />
              ) : (
                <div className="text-center p-6 space-y-2.5 text-xs text-slate-600">
                  <FileText className="w-8 h-8 text-slate-400 mx-auto" />
                  <p>ملف إيصال مرفق ({previewReceiptOrder.bankTransferReceiptFileName || 'إيصال تحويل'})</p>
                  {previewReceiptOrder.bankTransferReceiptUrl && (
                    <a
                      href={previewReceiptOrder.bankTransferReceiptUrl}
                      download={previewReceiptOrder.bankTransferReceiptFileName || `receipt-${previewReceiptOrder.id}`}
                      className="inline-block px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold transition-colors"
                    >
                      تحميل ملف الإيصال
                    </a>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1">
              {!isOrderPaid(previewReceiptOrder) ? (
                <button
                  type="button"
                  onClick={() => {
                    onOrderStatusChange(previewReceiptOrder.id, 'Paid');
                    setPreviewReceiptOrder(null);
                  }}
                  className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>اعتماد الإيصال وتأكيد الدفع</span>
                </button>
              ) : (
                <div className="flex-1 py-2.5 px-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold text-center flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>تم اعتماد الإيصال وتأكيد الدفع</span>
                </div>
              )}
              <button
                type="button"
                onClick={() => setPreviewReceiptOrder(null)}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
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
