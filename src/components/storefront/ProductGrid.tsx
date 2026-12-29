import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Product, StoreSettings } from '../../types/store';
import { ProductCard } from './ProductCard';
import { SearchX, SlidersHorizontal, MessageCircle } from 'lucide-react';
import {
  resolveGridColumns,
  computeVirtualGridWindow,
  sortProductsFast,
  type ProductSortMode,
} from '../../utils/virtualGrid';

interface ProductGridProps {
  products: Product[];
  settings: StoreSettings;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product, e: React.MouseEvent) => void;
  justAddedId: string | null;
  onResetFilters: () => void;
  isFiltered: boolean;
  isLoading?: boolean;
  isStoreClosed?: boolean;
  searchQuery?: string;
  onAskMerchant?: () => void;
}

const VIRTUALIZE_THRESHOLD = 48;

export const ProductGrid: React.FC<ProductGridProps> = ({
  products,
  settings,
  onSelectProduct,
  onQuickAdd,
  justAddedId,
  onResetFilters,
  isFiltered,
  isLoading = false,
  isStoreClosed = false,
  searchQuery = '',
  onAskMerchant,
}) => {
  const [sortBy, setSortBy] = useState<ProductSortMode>('default');
  const gridWrapperRef = useRef<HTMLDivElement | null>(null);
  const firstCardRef = useRef<HTMLDivElement | null>(null);

  const [columns, setColumns] = useState<number>(() =>
    typeof window !== 'undefined' ? resolveGridColumns(window.innerWidth) : 4
  );
  const [rowHeight, setRowHeight] = useState<number>(340);
  const [scrollOffset, setScrollOffset] = useState<number>(0);
  const [viewportHeight, setViewportHeight] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight : 900
  );

  const brand = settings.brandTheme || {
    primaryColor: '#0B253F',
    accentColor: '#0077FF',
  };

  const sortedProducts = useMemo(() => {
    return sortProductsFast(products, sortBy);
  }, [products, sortBy]);

  const shouldVirtualize = sortedProducts.length > VIRTUALIZE_THRESHOLD;

  const updateScrollWindow = useCallback(() => {
    if (typeof window === 'undefined') return;
    const wrapper = gridWrapperRef.current;
    if (!wrapper) return;
    const rect = wrapper.getBoundingClientRect();
    const offsetInsideGrid = Math.max(0, -rect.top);
    setScrollOffset((prev) => (Math.abs(prev - offsetInsideGrid) > 24 ? offsetInsideGrid : prev));
    setViewportHeight((prev) => (prev !== window.innerHeight ? window.innerHeight : prev));
  }, []);

  // Track responsive column count & measured row height smoothly
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const measureLayout = () => {
      const containerWidth = gridWrapperRef.current?.clientWidth || window.innerWidth;
      // Tailwind breakpoints apply to viewport width; for simulated 390px mobile preview use containerWidth if smaller
      const effectiveWidth = Math.min(window.innerWidth, containerWidth < 640 ? containerWidth : window.innerWidth);
      setColumns(resolveGridColumns(effectiveWidth));

      const cardEl = firstCardRef.current;
      if (cardEl) {
        const measured = cardEl.getBoundingClientRect().height;
        const gapPx = effectiveWidth >= 768 ? 20 : effectiveWidth >= 640 ? 16 : 12;
        if (measured > 120) {
          const nextRowH = Math.round(measured + gapPx);
          setRowHeight((prev) => (Math.abs(prev - nextRowH) > 4 ? nextRowH : prev));
        }
      }
      updateScrollWindow();
    };

    measureLayout();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && gridWrapperRef.current) {
      resizeObserver = new ResizeObserver(() => {
        measureLayout();
      });
      resizeObserver.observe(gridWrapperRef.current);
    }

    window.addEventListener('resize', measureLayout, { passive: true });
    return () => {
      window.removeEventListener('resize', measureLayout);
      resizeObserver?.disconnect();
    };
  }, [updateScrollWindow, sortedProducts.length]);

  // rAF-throttled scroll listener — only active when virtualizing large catalogs
  useEffect(() => {
    if (!shouldVirtualize || typeof window === 'undefined') return;

    let rafId: number | null = null;
    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        updateScrollWindow();
      });
    };

    updateScrollWindow();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [shouldVirtualize, updateScrollWindow]);

  // Reset scroll offset smoothly when filter/sort changes
  useEffect(() => {
    setScrollOffset(0);
    updateScrollWindow();
  }, [products, sortBy, updateScrollWindow]);

  const virtualWindow = useMemo(() => {
    if (!shouldVirtualize) {
      return {
        totalRows: Math.ceil(sortedProducts.length / Math.max(1, columns)),
        startRow: 0,
        endRow: Math.max(0, Math.ceil(sortedProducts.length / Math.max(1, columns)) - 1),
        startIndex: 0,
        endIndex: sortedProducts.length,
        topSpacerPx: 0,
        bottomSpacerPx: 0,
      };
    }
    return computeVirtualGridWindow({
      totalItems: sortedProducts.length,
      columns,
      rowHeight,
      scrollOffset,
      viewportHeight,
      overscanRows: 3,
    });
  }, [shouldVirtualize, sortedProducts.length, columns, rowHeight, scrollOffset, viewportHeight]);

  const visibleProducts = useMemo(() => {
    return sortedProducts.slice(virtualWindow.startIndex, virtualWindow.endIndex);
  }, [sortedProducts, virtualWindow.startIndex, virtualWindow.endIndex]);

  const trimmedQuery = searchQuery.trim();

  return (
    <section className="space-y-4">
      {/* Controls & Counts Bar */}
      <div className="flex items-center justify-between gap-2 text-xs sm:text-sm text-slate-600 pb-3 border-b border-slate-200/80">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-bold text-slate-900 text-xs sm:text-sm whitespace-nowrap">المنتجات</span>
          <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded-lg font-mono tabular-nums text-xs font-bold">
            {sortedProducts.length.toLocaleString('en-US')}
          </span>
          {isFiltered && (
            <button
              type="button"
              onClick={onResetFilters}
              className="text-[11px] sm:text-xs ms-1 font-bold hover:underline cursor-pointer whitespace-nowrap"
              style={{ color: brand.accentColor }}
            >
              إلغاء التصفية
            </button>
          )}
        </div>

        {/* Sort Select */}
        <div className="flex items-center gap-2 shrink-0">
          <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 hidden sm:inline" />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as ProductSortMode)}
            aria-label="ترتيب المنتجات"
            className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/15 cursor-pointer"
          >
            <option value="default">المميز والأكثر طلباً</option>
            <option value="newest">الأحدث إضافة</option>
            <option value="discount">العروض والخصومات</option>
            <option value="price-asc">السعر: الأقل أولاً</option>
            <option value="price-desc">السعر: الأعلى أولاً</option>
          </select>
        </div>
      </div>

      {/* Grid of cards */}
      {isLoading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 md:gap-5 animate-pulse">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="bg-white rounded-2xl overflow-hidden border border-slate-200/80 shadow-2xs flex flex-col">
              <div className="aspect-square sm:aspect-4/3 bg-slate-200/80" />
              <div className="p-3.5 space-y-2.5">
                <div className="h-3 bg-slate-200/80 rounded-md w-1/3" />
                <div className="h-4 bg-slate-200/80 rounded-md w-4/5" />
                <div className="h-4 bg-slate-200/80 rounded-md w-1/2 pt-2" />
              </div>
            </div>
          ))}
        </div>
      ) : sortedProducts.length === 0 ? (
        <div className="py-14 text-center space-y-3 bg-white rounded-2xl border border-slate-200/80 p-6 shadow-2xs">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
            <SearchX className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-800">لا توجد نتائج مطابقة لبحثك</h3>
          <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
            لم تجد ما تبحث عنه؟ يمكنك سؤال التاجر مباشرة للتحقق من توفره أو جرب كلمات أخرى.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
            {onAskMerchant && (
              <button
                type="button"
                onClick={onAskMerchant}
                className="px-5 py-2.5 bg-[#16A34A] hover:bg-[#15803D] text-white rounded-xl text-xs font-bold shadow-xs active:scale-95 transition-all cursor-pointer inline-flex items-center gap-1.5"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>
                  {trimmedQuery ? `اسأل التاجر عن «${trimmedQuery}»` : 'اسأل التاجر مباشرة'}
                </span>
              </button>
            )}
            {isFiltered && (
              <button
                type="button"
                onClick={onResetFilters}
                className="px-5 py-2.5 text-white rounded-xl text-xs font-bold shadow-xs hover:opacity-95 active:scale-95 transition-all cursor-pointer"
                style={{ backgroundColor: brand.accentColor }}
              >
                عرض كل المنتجات
              </button>
            )}
          </div>
        </div>
      ) : (
        <div ref={gridWrapperRef} data-testid="virtual-product-grid">
          {virtualWindow.topSpacerPx > 0 && (
            <div style={{ height: `${virtualWindow.topSpacerPx}px` }} aria-hidden="true" />
          )}

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 md:gap-5">
            {visibleProducts.map((product, idx) => (
              <div
                key={product.id}
                ref={idx === 0 ? firstCardRef : undefined}
                className="min-w-0 flex"
              >
                <div className="w-full">
                  <ProductCard
                    product={product}
                    settings={settings}
                    onSelectProduct={onSelectProduct}
                    onQuickAdd={onQuickAdd}
                    isAddedJustNow={justAddedId === product.id}
                    isStoreClosed={isStoreClosed}
                  />
                </div>
              </div>
            ))}
          </div>

          {virtualWindow.bottomSpacerPx > 0 && (
            <div style={{ height: `${virtualWindow.bottomSpacerPx}px` }} aria-hidden="true" />
          )}
        </div>
      )}
    </section>
  );
};
