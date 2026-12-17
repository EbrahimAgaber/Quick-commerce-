import React, { useState, useEffect } from 'react';
import { Product, StoreSettings, getProductUnitLabel } from '../../types/store';
import { Plus, Check, Flame, Package, Eye, Star, Lock } from 'lucide-react';
import { getOptimizedImageUrl } from '../../utils/imageOptimizer';

interface ProductCardProps {
  product: Product;
  settings: StoreSettings;
  onSelectProduct: (p: Product) => void;
  onQuickAdd: (p: Product, e: React.MouseEvent) => void;
  isAddedJustNow?: boolean;
  isStoreClosed?: boolean;
}

const ProductCardComponent: React.FC<ProductCardProps> = ({
  product,
  settings,
  onSelectProduct,
  onQuickAdd,
  isAddedJustNow,
  isStoreClosed = false,
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [product.imageUrl]);

  const brand = settings.brandTheme || {
    primaryColor: '#0B253F',
    accentColor: '#0077FF',
    highlightColor: '#A5F3B6',
    backgroundColor: '#F8FAFC',
    neutralColor: '#E4E7EB',
    textColor: '#0B253F',
  };

  const hasDiscount = Boolean(
    typeof product.salePrice === 'number' &&
      product.salePrice > 0 &&
      product.price > 0 &&
      product.salePrice < product.price
  );
  const currentPrice = hasDiscount ? product.salePrice! : product.price;
  const discountPercent = hasDiscount
    ? Math.round(((product.price - product.salePrice!) / product.price) * 100)
    : 0;

  const isOutOfStock =
    !product.inStock || (typeof product.stockQuantity === 'number' && product.stockQuantity <= 0);
  const isLowStock =
    !isOutOfStock &&
    typeof product.stockQuantity === 'number' &&
    product.stockQuantity > 0 &&
    product.stockQuantity <= 5;

  const isFractional = Boolean(
    ['kg', 'meter', 'liter', 'tola'].includes(product.unit || '') ||
    (product.quantityStep !== undefined && product.quantityStep < 1) ||
    (product.minQuantity !== undefined && product.minQuantity < 1)
  );
  const hasVariants = (product.variants || []).filter((v) => v && v !== 'الخيار الافتراضي').length > 1;
  const isQuickAddDisabled = isOutOfStock || isStoreClosed;
  const quickAddTooltip = isStoreClosed
    ? 'مغلق — المتجر لا يستقبل طلبات حالياً'
    : isOutOfStock
    ? 'غير متوفر'
    : hasVariants || isFractional
    ? 'اختيار الخيارات أو الكمية'
    : 'إضافة سريعة للسلة';

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelectProduct(product)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectProduct(product);
        }
      }}
      className="group relative bg-white rounded-2xl overflow-hidden transition-all duration-200 flex flex-col cursor-pointer border hover:shadow-lg hover:shadow-slate-900/5 hover:-translate-y-0.5 active:scale-[0.99] select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      style={{
        borderColor: brand.neutralColor,
        boxShadow: '0 1px 4px rgba(15,23,42,0.04)',
        contentVisibility: 'auto',
        containIntrinsicSize: '0 320px',
      }}
    >
      {/* Product Image Frame */}
      <div className="relative aspect-square sm:aspect-4/3 w-full overflow-hidden bg-slate-100">
        {!imgError && product.imageUrl ? (
          <img
            src={getOptimizedImageUrl(product.imageUrl, 400, 80)}
            alt={product.name}
            width={400}
            height={400}
            loading="lazy"
            decoding="async"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 text-slate-400 gap-1.5 p-3 text-center">
            <Package className="w-7 h-7 sm:w-8 sm:h-8 opacity-55" />
            <span className="text-[10px] sm:text-xs font-medium truncate max-w-full">{product.name}</span>
          </div>
        )}

        {/* Top Start Badges (Discount & Low Stock) */}
        {(hasDiscount || isLowStock) && (
          <div className="absolute top-2 start-2 flex flex-col items-start gap-1 z-10 pointer-events-none">
            {hasDiscount && (
              <span
                className="text-white text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-lg shadow-xs"
                style={{ backgroundColor: brand.accentColor }}
              >
                خصم {discountPercent}%
              </span>
            )}
            {isLowStock && (
              <span className="bg-amber-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-lg shadow-xs flex items-center gap-0.5">
                <Flame className="w-2.5 h-2.5 shrink-0" />
                <span>متبقي {product.stockQuantity}</span>
              </span>
            )}
          </div>
        )}

        {/* Top End Featured Badge */}
        {product.featured && !isOutOfStock && (
          <div className="absolute top-2 end-2 z-10 pointer-events-none">
            <span
              className="text-[10px] font-bold px-2 py-0.5 rounded-lg shadow-xs text-slate-900 border inline-flex items-center gap-1"
              style={{ backgroundColor: brand.highlightColor, borderColor: 'rgba(0,0,0,0.06)' }}
            >
              <Star className="w-2.5 h-2.5 fill-current" />
              <span>مميز</span>
            </span>
          </div>
        )}

        {/* Stock status overlay */}
        {isOutOfStock && (
          <div className="absolute inset-0 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-2">
            <span className="bg-white text-slate-900 text-[11px] sm:text-xs font-bold px-3 py-1 rounded-xl border border-slate-200 shadow-sm">
              نفدت الكمية
            </span>
          </div>
        )}

        {/* Quick View hint on desktop hover */}
        {!isOutOfStock && (
          <div className="absolute bottom-2 inset-x-2 opacity-0 group-hover:opacity-100 transition-opacity hidden md:flex items-center justify-center gap-1.5 bg-slate-900/85 backdrop-blur-xs text-white text-xs font-semibold py-1.5 rounded-xl">
            <Eye className="w-3.5 h-3.5" style={{ color: brand.highlightColor }} />
            <span>عرض التفاصيل</span>
          </div>
        )}
      </div>

      {/* Product Meta & Details */}
      <div className="p-3 sm:p-3.5 flex flex-col flex-1 justify-between gap-2.5">
        <div className="text-start">
          {/* Category */}
          <div className="text-[10px] sm:text-[11px] font-bold mb-1 truncate" style={{ color: brand.accentColor }}>
            {product.category}
          </div>

          {/* Product Name */}
          <h3
            className="text-xs sm:text-sm font-bold line-clamp-2 leading-snug group-hover:opacity-85 transition-opacity min-h-[2.1rem] sm:min-h-[2.5rem]"
            style={{ color: brand.primaryColor }}
          >
            {product.name}
          </h3>
        </div>

        {/* Price & Action row */}
        <div className="pt-2 border-t flex items-center justify-between gap-2" style={{ borderColor: brand.neutralColor }}>
          <div className="flex flex-col min-w-0">
            <div className="flex items-baseline gap-1">
              <span className="text-sm sm:text-base font-black font-mono tabular-nums leading-none" style={{ color: brand.primaryColor }}>
                {currentPrice.toLocaleString('en-US')}
              </span>
              <span className="text-[10px] sm:text-xs font-semibold text-slate-500">{settings.currency}</span>
            </div>

            {hasDiscount && (
              <span className="text-[10px] text-slate-400 line-through font-mono tabular-nums leading-none mt-1">
                {product.price.toLocaleString('en-US')}
              </span>
            )}

            {product.unit && product.unit !== 'piece' && (
              <span className="text-[10px] text-slate-500 truncate mt-0.5">
                لكل {getProductUnitLabel(product.unit, product.unitLabel)}
              </span>
            )}
          </div>

          {/* Quick Add Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (isQuickAddDisabled) return;
              onQuickAdd(product, e);
            }}
            disabled={isQuickAddDisabled}
            className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition-all shrink-0 ${
              isAddedJustNow && !isStoreClosed
                ? 'bg-emerald-600 text-white cursor-pointer'
                : !isQuickAddDisabled
                ? 'text-white hover:opacity-90 active:scale-90 shadow-xs cursor-pointer'
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            }`}
            style={{
              backgroundColor:
                isAddedJustNow && !isStoreClosed
                  ? '#059669'
                  : !isQuickAddDisabled
                  ? brand.accentColor
                  : '#E2E8F0',
            }}
            title={quickAddTooltip}
            aria-label={quickAddTooltip}
          >
            {isStoreClosed ? (
              <Lock className="w-4 h-4 text-slate-500" />
            ) : isAddedJustNow ? (
              <Check className="w-4 h-4 animate-in zoom-in" />
            ) : (
              <Plus className="w-4.5 h-4.5 text-white" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export const ProductCard = React.memo(ProductCardComponent);
