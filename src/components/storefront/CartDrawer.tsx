import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CartItem, PromoCode, StoreSettings, getProductUnitLabel, getProductUnitMeta } from '../../types/store';
import { X, Trash2, ShoppingBag, ArrowLeft, Sparkles, Truck, Tag, Check, Loader2, Clock } from 'lucide-react';
import { ProductImage } from '../common/ProductImage';
import { apiUrl } from '../../utils/apiUrl';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  onUpdateQuantity: (index: number, newQty: number) => void;
  onRemoveItem: (index: number) => void;
  onProceedToCheckout: () => void;
  settings: StoreSettings;
  orderNotes: string;
  onOrderNotesChange: (notes: string) => void;
  appliedPromo: PromoCode | null;
  onApplyPromo: (promo: PromoCode | null) => void;
  storeId?: string;
  isStoreClosed?: boolean;
  storeClosedMessage?: string;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  items,
  onUpdateQuantity,
  onRemoveItem,
  onProceedToCheckout,
  settings,
  orderNotes,
  onOrderNotesChange,
  appliedPromo,
  onApplyPromo,
  storeId,
  isStoreClosed,
  storeClosedMessage,
}) => {
  const closed = Boolean(isStoreClosed ?? settings.isStoreClosed);
  const closedNotice =
    (storeClosedMessage ?? settings.storeClosedMessage)?.trim() ||
    'المتجر مغلق حالياً ولا يستقبل طلبات جديدة';

  const [couponInput, setCouponInput] = useState(appliedPromo?.code || '');
  const [couponError, setCouponError] = useState<string | null>(null);
  const [isValidatingCoupon, setIsValidatingCoupon] = useState(false);

  useEffect(() => {
    setCouponInput(appliedPromo?.code || '');
    if (!appliedPromo) {
      setCouponError(null);
    }
  }, [appliedPromo]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const brand = settings.brandTheme || {
    primaryColor: '#0B253F',
    accentColor: '#0077FF',
    highlightColor: '#A5F3B6',
    backgroundColor: '#F8FAFC',
    neutralColor: '#E4E7EB',
    textColor: '#0B253F',
  };

  const validItems = (items || []).filter((item) => item && item.product && typeof item.product === 'object' && item.product.id);

  const subtotal = validItems.reduce((sum, item) => {
    const hasSale =
      typeof item.product.salePrice === 'number' &&
      item.product.salePrice > 0 &&
      item.product.salePrice < item.product.price;
    const price = hasSale ? item.product.salePrice! : (item.product.price || 0);
    return sum + price * (item.quantity || 1);
  }, 0);

  // Calculate discount from appliedPromo
  let discountAmount = 0;
  if (appliedPromo && appliedPromo.active && subtotal > 0) {
    if (!appliedPromo.minOrderAmount || subtotal >= appliedPromo.minOrderAmount) {
      if (appliedPromo.type === 'percentage') {
        discountAmount = Math.round((subtotal * Math.min(100, Math.max(0, appliedPromo.value))) / 100);
      } else {
        discountAmount = Math.min(subtotal, Math.max(0, appliedPromo.value));
      }
    }
  }

  const discountedSubtotal = Math.max(0, subtotal - discountAmount);
  const hasFreeShippingPromo = settings.freeShippingThreshold > 0;
  const qualifiesForFreeShipping = hasFreeShippingPromo
    ? discountedSubtotal >= settings.freeShippingThreshold
    : settings.standardShippingRate === 0;
  const shippingFee =
    items.length === 0 ? 0 : qualifiesForFreeShipping ? 0 : settings.standardShippingRate;
  const grandTotal = discountedSubtotal + shippingFee;

  const freeShippingDelta = hasFreeShippingPromo
    ? Math.max(0, settings.freeShippingThreshold - discountedSubtotal)
    : 0;
  const freeShippingProgress = hasFreeShippingPromo
    ? Math.min(100, Math.round((discountedSubtotal / settings.freeShippingThreshold) * 100))
    : 100;

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setCouponError(null);
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      onApplyPromo(null);
      return;
    }

    // 1. Try local settings fallback first if promoCodes are populated
    const availableCodes = settings.promoCodes || [];
    const matched = availableCodes.find(
      (c) => c.active && c.code.trim().toUpperCase() === code
    );

    if (matched) {
      if (matched.minOrderAmount && subtotal < matched.minOrderAmount) {
        setCouponError(
          `الحد الأدنى لتفعيل هذا الكوبون هو ${matched.minOrderAmount} ${settings.currency}`
        );
        onApplyPromo(null);
        return;
      }
      onApplyPromo(matched);
      return;
    }

    // 2. Validate via backend endpoint /api/validatePromo against private merchant config
    if (storeId) {
      setIsValidatingCoupon(true);
      try {
        const res = await fetch(apiUrl('/api/validatePromo'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            storeId,
            promoCode: code,
            subtotal,
          }),
        });
        const data = await res.json();
        if (data.valid) {
          const promo: PromoCode = {
            code: data.promoCode || data.code || code,
            type: data.discountType || data.type || 'fixed',
            value: Number(data.discountValue ?? data.value) || 0,
            active: true,
            minOrderAmount: data.minOrderAmount,
          };
          onApplyPromo(promo);
          return;
        } else {
          setCouponError(data.error || data.message || 'كود الخصم غير صحيح أو منتهي الصلاحية.');
          onApplyPromo(null);
          return;
        }
      } catch (err) {
        console.warn('Backend promo validation error:', err);
      } finally {
        setIsValidatingCoupon(false);
      }
    }

    setCouponError('كود الخصم غير صحيح أو منتهي الصلاحية.');
    onApplyPromo(null);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden flex justify-end" dir="rtl">
          {/* Backdrop with exit animation */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-stone-950/70 backdrop-blur-xs cursor-pointer"
            onClick={onClose}
            aria-hidden="true"
          />

          {/* Drawer Surface with spring slide-in and slide-out */}
          <motion.div
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col justify-between z-10"
          >
        {/* Header */}
        <div className="px-5 py-4 border-b flex items-center justify-between bg-white" style={{ borderColor: brand.neutralColor }}>
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${brand.accentColor}14` }}
            >
              <ShoppingBag className="w-4.5 h-4.5" style={{ color: brand.accentColor }} />
            </div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold" style={{ color: brand.primaryColor }}>سلة مشترياتك</h2>
              <span
                className="text-xs px-2 py-0.5 rounded-full font-mono tabular-nums font-bold"
                style={{ backgroundColor: brand.neutralColor, color: brand.textColor }}
              >
                {Math.round(items.reduce((acc, i) => acc + i.quantity, 0) * 100) / 100}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900 flex items-center justify-center transition-all active:scale-90 cursor-pointer"
            aria-label="إغلاق السلة"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Milestone Free Shipping Progress Bar (Only shown when threshold > 0 and cart has items) */}
        {hasFreeShippingPromo && items.length > 0 && (
          <div className="px-5 py-3.5 bg-slate-50/90 border-b" style={{ borderColor: brand.neutralColor }}>
            <div className="flex items-center justify-between text-xs mb-2 font-medium gap-2">
              <div className="flex items-center gap-1.5 text-slate-800 min-w-0">
                <Truck className="w-4 h-4 shrink-0" style={{ color: qualifiesForFreeShipping ? '#059669' : brand.accentColor }} />
                {qualifiesForFreeShipping ? (
                  <span className="text-emerald-700 font-bold flex items-center gap-1 truncate">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    مبروك! طلبك مؤهل للشحن المجاني
                  </span>
                ) : (
                  <span className="truncate">
                    أضف بـ{' '}
                    <strong className="font-bold font-mono tabular-nums" style={{ color: brand.accentColor }}>
                      {freeShippingDelta.toLocaleString('en-US')} {settings.currency}
                    </strong>{' '}
                    للشحن المجاني
                  </span>
                )}
              </div>
              <span className="text-slate-500 font-mono tabular-nums text-[11px] shrink-0">{freeShippingProgress}%</span>
            </div>

            {/* Progress bar line */}
            <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full transition-all duration-500 rounded-full"
                style={{
                  width: `${freeShippingProgress}%`,
                  backgroundColor: qualifiesForFreeShipping ? '#059669' : brand.accentColor,
                }}
              />
            </div>
          </div>
        )}

        {/* Items List */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5 divide-y divide-slate-100">
          {items.length === 0 ? (
            <div className="py-20 text-center space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
                <ShoppingBag className="w-8 h-8" />
              </div>
              <h3 className="text-sm font-bold text-slate-800">سلة التسوق فارغة حالياً</h3>
              <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                تصفح المنتجات المتاحة وأضف ما يعجبك بضغطة زر.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-6 py-2.5 text-white rounded-xl text-xs font-bold shadow-xs hover:opacity-95 active:scale-95 transition-all cursor-pointer"
                  style={{ backgroundColor: brand.accentColor }}
                >
                  تصفح المنتجات
                </button>
              </div>
            </div>
          ) : (
            items.map((item, index) => {
              const hasSale =
                typeof item.product.salePrice === 'number' &&
                item.product.salePrice > 0 &&
                item.product.salePrice < item.product.price;
              const unitPrice = hasSale ? item.product.salePrice! : item.product.price;
              const itemTotal = Math.round(unitPrice * item.quantity * 100) / 100;
              const maxStock =
                typeof item.product.stockQuantity === 'number'
                  ? item.product.stockQuantity
                  : undefined;

              const uLabel = getProductUnitLabel(item.unit || item.product.unit, item.product.unitLabel);
              const uMeta = getProductUnitMeta(item.unit || item.product.unit);
              const isFrac = Boolean(uMeta?.allowDecimal || ['kg', 'meter', 'liter', 'tola'].includes(item.product.unit || ''));
              const step = item.product.quantityStep || (uMeta?.defaultStep ?? (isFrac ? 0.5 : 1));
              const minQty = item.product.minQuantity || (uMeta?.defaultMin ?? (isFrac ? 0.5 : 1));

              const handleDecrease = () => {
                const next = Math.round((item.quantity - step) * 1000) / 1000;
                if (next < minQty || next <= 0) {
                  onRemoveItem(index);
                } else {
                  onUpdateQuantity(index, next);
                }
              };

              const handleIncrease = () => {
                const next = Math.round((item.quantity + step) * 1000) / 1000;
                onUpdateQuantity(index, maxStock !== undefined ? Math.min(maxStock, next) : next);
              };

              return (
                <div key={`${item.product.id}-${item.selectedVariant}-${index}`} className="pt-3.5 first:pt-0 flex gap-3.5">
                  {/* Image */}
                  <div
                    className="w-20 h-20 rounded-xl bg-slate-100 shrink-0 border overflow-hidden relative"
                    style={{ borderColor: brand.neutralColor }}
                  >
                    <ProductImage
                      src={item.product.imageUrl}
                      alt={item.product.name}
                      category={item.product.category}
                      size="sm"
                      width={160}
                      height={160}
                      accentColor={brand.accentColor}
                      primaryColor={brand.primaryColor}
                      className="w-full h-full"
                      imgClassName="w-full h-full object-cover"
                    />
                  </div>

                  {/* Info */}
                  <div className="flex-1 flex flex-col justify-between min-w-0">
                    <div>
                      <div className="flex justify-between items-start gap-2">
                        <h4 className="text-xs sm:text-sm font-bold line-clamp-2 leading-snug" style={{ color: brand.primaryColor }}>
                          {item.product.name}
                        </h4>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(index)}
                          className="text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors p-1.5 cursor-pointer shrink-0"
                          title="حذف المنتج"
                          aria-label="حذف المنتج"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {item.selectedVariant && (
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                          <span>الخيار: </span>
                          <span className="font-semibold text-slate-700">{item.selectedVariant}</span>
                        </div>
                      )}
                    </div>

                    {/* Quantity & Item Total */}
                    <div className="flex items-center justify-between pt-2.5 gap-2">
                      <div className="flex items-center gap-1 bg-slate-100 rounded-xl p-1 border border-slate-200/80">
                        <button
                          type="button"
                          onClick={handleDecrease}
                          className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-lg bg-white text-slate-700 font-bold hover:bg-slate-50 flex items-center justify-center text-base cursor-pointer shadow-2xs active:scale-90 transition-transform"
                          aria-label="تقليل الكمية"
                        >
                          -
                        </button>
                        <span className="px-2 text-center text-xs font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                          {item.quantity}{uLabel ? ` ${uLabel}` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={handleIncrease}
                          disabled={maxStock !== undefined && item.quantity >= maxStock}
                          className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-lg bg-white text-slate-700 font-bold hover:bg-slate-50 disabled:opacity-40 flex items-center justify-center text-base cursor-pointer shadow-2xs active:scale-90 transition-transform"
                          aria-label="زيادة الكمية"
                        >
                          +
                        </button>
                      </div>

                      <div className="text-end font-bold text-xs sm:text-sm font-mono tabular-nums" style={{ color: brand.primaryColor }}>
                        <span>{itemTotal.toLocaleString('en-US')}</span>{' '}
                        <span className="text-[11px] font-sans font-semibold text-slate-500">{settings.currency}</span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer with breakdown & checkout button */}
        {items.length > 0 && (
          <div className="px-5 py-4 pb-safe border-t bg-slate-50/90 space-y-3" style={{ borderColor: brand.neutralColor }}>
            {/* Promo / Coupon Code Input */}
            <form onSubmit={handleApplyCoupon} className="flex gap-2">
              <div className="relative flex-1">
                <Tag className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  placeholder="كود الخصم (مثال: EID20)"
                  className="w-full pr-8 pl-3 py-2 text-xs bg-white border rounded-xl text-slate-800 font-mono uppercase placeholder:font-sans focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5"
                  style={{ borderColor: brand.neutralColor }}
                  dir="ltr"
                />
              </div>
              {appliedPromo ? (
                <button
                  type="button"
                  onClick={() => {
                    setCouponInput('');
                    onApplyPromo(null);
                  }}
                  className="px-3.5 py-2 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                >
                  إلغاء
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isValidatingCoupon}
                  className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer flex items-center justify-center gap-1 disabled:opacity-50"
                >
                  {isValidatingCoupon ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <span>تطبيق</span>
                  )}
                </button>
              )}
            </form>

            {couponError && <p className="text-[11px] text-red-600 font-medium">{couponError}</p>}
            {appliedPromo && discountAmount > 0 && (
              <div className="flex items-center justify-between text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2 rounded-xl font-bold">
                <span className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  تم تفعيل كوبون ({appliedPromo.code})
                </span>
                <span className="font-mono tabular-nums">-{discountAmount.toLocaleString('en-US')} {settings.currency}</span>
              </div>
            )}

            {/* Merchant order notes */}
            <div>
              <input
                type="text"
                value={orderNotes}
                onChange={(e) => onOrderNotesChange(e.target.value)}
                placeholder="ملاحظات إضافية للطلب أو الموعد المفضل..."
                className="w-full px-3.5 py-2 text-xs bg-white border rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5"
                style={{ borderColor: brand.neutralColor }}
              />
            </div>

            {/* Price Calculations */}
            <div className="space-y-1.5 text-xs text-slate-600 pt-1">
              <div className="flex justify-between">
                <span>المجموع الفرعي</span>
                <span className="font-semibold font-mono tabular-nums text-slate-900">
                  {subtotal.toLocaleString('en-US')} {settings.currency}
                </span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700 font-bold">
                  <span>خصم الكوبون ({appliedPromo?.code})</span>
                  <span className="font-mono tabular-nums">-{discountAmount.toLocaleString('en-US')} {settings.currency}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>رسوم التوصيل</span>
                <span className="font-mono tabular-nums">
                  {shippingFee === 0 ? (
                    <strong className="text-emerald-700 font-sans">مجاني</strong>
                  ) : (
                    `${shippingFee.toLocaleString('en-US')} ${settings.currency}`
                  )}
                </span>
              </div>
              <div className="pt-2.5 mt-1 border-t flex justify-between items-baseline text-sm sm:text-base font-black" style={{ borderColor: brand.neutralColor }}>
                <span style={{ color: brand.primaryColor }}>الإجمالي المستحق</span>
                <span className="font-mono tabular-nums" style={{ color: brand.accentColor }}>
                  {grandTotal.toLocaleString('en-US')} <span className="text-xs font-sans font-bold">{settings.currency}</span>
                </span>
              </div>
            </div>

            {/* Closed Store Notice */}
            {closed && (
              <div
                role="status"
                className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold flex items-center gap-2"
              >
                <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{closedNotice}</span>
              </div>
            )}

            {/* Checkout Action Button */}
            <button
              type="button"
              disabled={closed}
              onClick={() => {
                if (closed) return;
                onProceedToCheckout();
              }}
              className={`w-full min-h-[48px] py-3.5 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-all ${
                closed
                  ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                  : 'text-white hover:opacity-95 active:scale-[0.98] cursor-pointer'
              }`}
              style={closed ? undefined : { backgroundColor: brand.primaryColor }}
            >
              {closed ? (
                <>
                  <Clock className="w-4 h-4" />
                  <span>المتجر مغلق حالياً</span>
                </>
              ) : (
                <>
                  <span>متابعة إتمام الطلب</span>
                  <ArrowLeft className="w-4 h-4" style={{ color: brand.highlightColor || '#A5F3B6' }} />
                </>
              )}
            </button>
          </div>
        )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
