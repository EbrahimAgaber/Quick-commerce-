import React, { useState, useMemo, useRef, useEffect, useDeferredValue, useCallback } from 'react';
import {
  Search,
  Download,
  FileSpreadsheet,
  Trash2,
  Plus,
  ShoppingBag,
  Star,
  Edit3,
  FileJson,
  Upload,
  ChevronDown,
  MoreHorizontal,
  X,
} from 'lucide-react';
import type { Product, StoreSettings } from '../../../types/store';
import { getProductUnitLabel } from '../../../types/store';
import { ProductImage } from '../../common/ProductImage';
import {
  buildSearchIndex,
  normalizeSearchTokens,
  matchesNormalizedSearch,
} from '../../../utils/arabicSearch';
import { resolveGridColumns, computeVirtualGridWindow } from '../../../utils/virtualGrid';

interface ProductsTabProps {
  products: Product[];
  settings: StoreSettings;
  onExportCSV: () => void;
  onOpenCsvImport: () => void;
  onClearCatalog: () => void;
  onOpenAddProduct: () => void;
  onOpenEditProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onToggleProductStock: (productId: string) => void;
  onDownloadBackupJson?: () => void;
  onOpenRestoreBackupModal?: () => void;
}

const MERCHANT_VIRTUALIZE_THRESHOLD = 48;

export const ProductsTab: React.FC<ProductsTabProps> = ({
  products,
  settings,
  onExportCSV,
  onOpenCsvImport,
  onClearCatalog,
  onOpenAddProduct,
  onOpenEditProduct,
  onDeleteProduct,
  onToggleProductStock,
  onDownloadBackupJson,
  onOpenRestoreBackupModal,
}) => {
  const [productSearch, setProductSearch] = useState('');
  const deferredProductSearch = useDeferredValue(productSearch);
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'out_of_stock'>('all');
  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement>(null);
  const gridWrapperRef = useRef<HTMLDivElement | null>(null);
  const firstCardRef = useRef<HTMLDivElement | null>(null);

  const [columns, setColumns] = useState<number>(() =>
    typeof window !== 'undefined'
      ? resolveGridColumns(window.innerWidth, { base: 1, md: 2, lg: 3 })
      : 3
  );
  const [rowHeight, setRowHeight] = useState<number>(215);
  const [scrollOffset, setScrollOffset] = useState<number>(0);
  const [viewportHeight, setViewportHeight] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight : 900
  );

  useEffect(() => {
    if (!isToolsOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (toolsRef.current && !toolsRef.current.contains(e.target as Node)) {
        setIsToolsOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsToolsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isToolsOpen]);

  const inStockCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < products.length; i++) {
      if (products[i].inStock) count++;
    }
    return count;
  }, [products]);
  const outOfStockCount = products.length - inStockCount;

  // Precompute normalized Arabic search index so typing stays instant even at 5,000+ items
  const searchIndexMap = useMemo(() => {
    const map = new Map<string, string>();
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      map.set(p.id, buildSearchIndex([p.name, p.category, p.description, ...(p.variants || [])]));
    }
    return map;
  }, [products]);

  const filteredProductsList = useMemo(() => {
    const tokens = normalizeSearchTokens(deferredProductSearch);
    if (stockFilter === 'all' && tokens.length === 0) return products;
    return products.filter((p) => {
      if (stockFilter === 'in_stock' && !p.inStock) return false;
      if (stockFilter === 'out_of_stock' && p.inStock) return false;
      if (tokens.length === 0) return true;
      return matchesNormalizedSearch(tokens, searchIndexMap.get(p.id) || '');
    });
  }, [products, searchIndexMap, deferredProductSearch, stockFilter]);

  const shouldVirtualize = filteredProductsList.length > MERCHANT_VIRTUALIZE_THRESHOLD;

  const updateScrollWindow = useCallback(() => {
    if (typeof window === 'undefined' || !gridWrapperRef.current) return;
    const rect = gridWrapperRef.current.getBoundingClientRect();
    const offsetInside = Math.max(0, -rect.top);
    setScrollOffset((prev) => (Math.abs(prev - offsetInside) > 24 ? offsetInside : prev));
    setViewportHeight((prev) => (prev !== window.innerHeight ? window.innerHeight : prev));
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const measure = () => {
      setColumns(resolveGridColumns(window.innerWidth, { base: 1, md: 2, lg: 3 }));
      const el = firstCardRef.current;
      if (el) {
        const h = el.getBoundingClientRect().height;
        if (h > 100) {
          const nextRowH = Math.round(h + 16);
          setRowHeight((prev) => (Math.abs(prev - nextRowH) > 4 ? nextRowH : prev));
        }
      }
      updateScrollWindow();
    };
    measure();
    window.addEventListener('resize', measure, { passive: true });
    return () => window.removeEventListener('resize', measure);
  }, [updateScrollWindow, filteredProductsList.length]);

  useEffect(() => {
    if (!shouldVirtualize || typeof window === 'undefined') return;
    let rafId: number | null = null;
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        updateScrollWindow();
      });
    };
    updateScrollWindow();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [shouldVirtualize, updateScrollWindow]);

  const virtualWindow = useMemo(() => {
    if (!shouldVirtualize) {
      return {
        startIndex: 0,
        endIndex: filteredProductsList.length,
        topSpacerPx: 0,
        bottomSpacerPx: 0,
      };
    }
    return computeVirtualGridWindow({
      totalItems: filteredProductsList.length,
      columns,
      rowHeight,
      scrollOffset,
      viewportHeight,
      overscanRows: 3,
    });
  }, [shouldVirtualize, filteredProductsList.length, columns, rowHeight, scrollOffset, viewportHeight]);

  const visibleProducts = useMemo(
    () => filteredProductsList.slice(virtualWindow.startIndex, virtualWindow.endIndex),
    [filteredProductsList, virtualWindow.startIndex, virtualWindow.endIndex]
  );

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base sm:text-lg font-bold text-slate-900">كتالوج المنتجات</h3>
            <span className="text-xs font-mono tabular-nums font-bold px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700">
              {products.length}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            أدر منتجاتك، الأسعار، والمخزون بسهولة مع دعم الاستيراد والنسخ الاحتياطي
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {/* Secondary Catalog Tools Menu */}
          <div className="relative" ref={toolsRef}>
            <button
              type="button"
              onClick={() => setIsToolsOpen((prev) => !prev)}
              className="px-3.5 py-2.5 bg-white hover:bg-slate-50 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-200 shadow-2xs"
            >
              <MoreHorizontal className="w-4 h-4 text-slate-500" />
              <span>أدوات الكتالوج</span>
              <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isToolsOpen ? 'rotate-180' : ''}`} />
            </button>

            {isToolsOpen && (
              <div
                className="absolute end-0 top-full mt-2 w-60 bg-white rounded-2xl shadow-xl border border-slate-200 p-1.5 z-40 animate-in fade-in zoom-in-95"
                onClick={() => setIsToolsOpen(false)}
              >
                <div className="px-2.5 py-1.5 text-[11px] font-bold text-slate-400">
                  استيراد وتصدير
                </div>

                <button
                  type="button"
                  onClick={onOpenCsvImport}
                  className="w-full text-start px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>استيراد من CSV / Sheets</span>
                </button>

                {products.length > 0 && (
                  <button
                    type="button"
                    onClick={onExportCSV}
                    className="w-full text-start px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>تصدير الكتالوج (CSV)</span>
                  </button>
                )}

                {(onDownloadBackupJson || onOpenRestoreBackupModal) && (
                  <>
                    <div className="border-t border-slate-100 my-1.5" />
                    <div className="px-2.5 py-1 text-[11px] font-bold text-slate-400">
                      النسخ الاحتياطي
                    </div>
                  </>
                )}

                {onDownloadBackupJson && (
                  <button
                    type="button"
                    onClick={onDownloadBackupJson}
                    className="w-full text-start px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <FileJson className="w-4 h-4 text-slate-700 shrink-0" />
                    <span>تحميل نسخة احتياطية (JSON)</span>
                  </button>
                )}

                {onOpenRestoreBackupModal && (
                  <button
                    type="button"
                    onClick={onOpenRestoreBackupModal}
                    className="w-full text-start px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>استعادة نسخة احتياطية</span>
                  </button>
                )}

                {products.length > 0 && (
                  <>
                    <div className="border-t border-slate-100 my-1.5" />
                    <button
                      type="button"
                      onClick={onClearCatalog}
                      className="w-full text-start px-2.5 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span>تفريغ الكتالوج بالكامل</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Primary CTA */}
          <button
            type="button"
            onClick={onOpenAddProduct}
            className="px-4 py-2.5 bg-[#2563EB] hover:bg-blue-600 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-xs transition-all active:scale-95 shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة منتج</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      {products.length > 0 && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none text-xs font-bold">
            {(
              [
                { id: 'all', label: 'الكل', count: products.length },
                { id: 'in_stock', label: 'متوفر', count: inStockCount },
                { id: 'out_of_stock', label: 'نفذت الكمية', count: outOfStockCount },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStockFilter(tab.id)}
                className={`px-3 py-1.5 rounded-xl transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  stockFilter === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
                    stockFilter === tab.id ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              placeholder="ابحث بالاسم أو القسم..."
              className="w-full ps-9 pe-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-slate-300 focus:ring-2 focus:ring-blue-500/15"
            />
            {productSearch && (
              <button
                type="button"
                onClick={() => setProductSearch('')}
                className="absolute end-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="مسح البحث"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Products Grid */}
      {filteredProductsList.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center space-y-3 shadow-2xs">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <ShoppingBag className="w-6 h-6" />
          </div>
          <h4 className="font-bold text-slate-800 text-sm">
            {products.length === 0 ? 'لا توجد منتجات حالياً' : 'لا توجد منتجات مطابقة للتصفية'}
          </h4>
          <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
            {productSearch || stockFilter !== 'all'
              ? 'جرّب تغيير كلمة البحث أو إعادة تعيين التصفية.'
              : 'ابدأ بإضافة أول منتج أو استورد منتجاتك من ملف CSV أو استعد نسختك الاحتياطية.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            {products.length === 0 ? (
              <>
                <button
                  type="button"
                  onClick={onOpenAddProduct}
                  className="px-4 py-2.5 bg-[#2563EB] hover:bg-blue-600 text-white font-bold rounded-xl text-xs inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة منتج يدوياً</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenCsvImport}
                  className="px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold rounded-xl text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  <span>استيراد CSV</span>
                </button>
                {onOpenRestoreBackupModal && (
                  <button
                    type="button"
                    onClick={onOpenRestoreBackupModal}
                    className="px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold rounded-xl text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Upload className="w-4 h-4 text-blue-600" />
                    <span>استعادة نسخة (JSON)</span>
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setProductSearch('');
                  setStockFilter('all');
                }}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs cursor-pointer transition-colors"
              >
                عرض جميع المنتجات
              </button>
            )}
          </div>
        </div>
      ) : (
        <div ref={gridWrapperRef} data-testid="merchant-virtual-products-grid">
          {virtualWindow.topSpacerPx > 0 && (
            <div style={{ height: `${virtualWindow.topSpacerPx}px` }} aria-hidden="true" />
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleProducts.map((prod, idx) => (
              <div
                key={prod.id}
                ref={idx === 0 ? firstCardRef : undefined}
                className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-2xs hover:shadow-md hover:border-slate-300/80 transition-all flex flex-col justify-between"
              >
                <div className="p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="w-16 h-16 rounded-xl overflow-hidden bg-slate-100 shrink-0 border border-slate-200/70 relative">
                      <ProductImage
                        src={prod.imageUrl}
                        alt={prod.name}
                        category={prod.category}
                        size="sm"
                        width={160}
                        height={160}
                        accentColor={settings.brandTheme?.accentColor || '#2563EB'}
                        primaryColor={settings.brandTheme?.primaryColor || '#0F172A'}
                        className="w-full h-full"
                        imgClassName="w-full h-full object-cover"
                      />
                      {prod.featured && (
                        <span
                          className="absolute top-1 start-1 bg-amber-400 text-slate-950 p-0.5 rounded-full z-20 shadow-xs"
                          title="منتج مميز"
                        >
                          <Star className="w-2.5 h-2.5 fill-current" />
                        </span>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 truncate">
                          {prod.category}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                            prod.inStock
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                              : 'bg-rose-50 text-rose-700 border border-rose-200/80'
                          }`}
                        >
                          {prod.inStock
                            ? prod.stockQuantity !== undefined
                              ? `متوفر (${prod.stockQuantity} ${getProductUnitLabel(prod.unit, prod.unitLabel)})`
                              : 'متوفر'
                            : 'نفذت الكمية'}
                        </span>
                      </div>

                      <h4 className="font-bold text-slate-900 text-sm mt-1.5 truncate">
                        {prod.name}
                      </h4>

                      <div className="flex items-baseline gap-1.5 mt-1 flex-wrap">
                        <span className="font-black text-sm text-slate-900 font-mono tabular-nums">
                          {(prod.salePrice ?? prod.price).toLocaleString('en-US')} {settings.currency}
                        </span>
                        {prod.unit && prod.unit !== 'piece' && (
                          <span className="text-[11px] font-medium text-slate-500">
                            / {getProductUnitLabel(prod.unit, prod.unitLabel)}
                          </span>
                        )}
                        {Boolean(prod.salePrice && prod.salePrice < prod.price) && (
                          <span className="text-xs text-slate-400 line-through font-mono tabular-nums ms-1">
                            {prod.price.toLocaleString('en-US')} {settings.currency}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {prod.description && (
                    <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                      {prod.description}
                    </p>
                  )}

                  {prod.variants && prod.variants.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {prod.variants.slice(0, 3).map((v: string, i: number) => (
                        <span
                          key={i}
                          className="text-[10px] px-2 py-0.5 rounded-md bg-slate-50 text-slate-700 border border-slate-200/80"
                        >
                          {v}
                        </span>
                      ))}
                      {prod.variants.length > 3 && (
                        <span className="text-[10px] text-slate-400 self-center">
                          +{prod.variants.length - 3} أخرى
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Card Bottom Actions */}
                <div className="px-4 py-2.5 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => onToggleProductStock(prod.id)}
                    className={`text-[11px] font-bold transition-colors cursor-pointer ${
                      prod.inStock
                        ? 'text-slate-500 hover:text-slate-800'
                        : 'text-emerald-700 hover:text-emerald-800'
                    }`}
                  >
                    {prod.inStock ? 'تعيين كغير متوفر' : 'تعيين كمتوفر'}
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onOpenEditProduct(prod)}
                      className="px-2.5 py-1.5 text-slate-700 hover:text-[#2563EB] hover:bg-white rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-[11px] font-semibold"
                      title="تعديل المنتج"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>تعديل</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteProduct(prod.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-white rounded-lg transition-colors cursor-pointer"
                      title="حذف المنتج"
                      aria-label="حذف المنتج"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {virtualWindow.bottomSpacerPx > 0 && (
            <div style={{ height: `${virtualWindow.bottomSpacerPx}px` }} aria-hidden="true" />
          )}
        </div>
      )}
    </div>
  );
};
