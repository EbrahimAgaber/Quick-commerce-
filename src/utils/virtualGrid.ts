import type { Product } from '../types/store';

export type ProductSortMode = 'default' | 'newest' | 'discount' | 'price-asc' | 'price-desc';

export interface VirtualGridWindowInput {
  totalItems: number;
  columns: number;
  rowHeight: number;
  scrollOffset: number;
  viewportHeight: number;
  overscanRows?: number;
}

export interface VirtualGridWindowResult {
  totalRows: number;
  startRow: number;
  endRow: number;
  startIndex: number;
  endIndex: number;
  topSpacerPx: number;
  bottomSpacerPx: number;
}

/**
 * Resolves grid column count from container/viewport width matching Tailwind breakpoints.
 */
export function resolveGridColumns(
  widthPx: number,
  breakpoints: { base: number; md: number; lg: number } = { base: 2, md: 3, lg: 4 }
): number {
  const safeWidth = Number.isFinite(widthPx) ? widthPx : 1024;
  if (safeWidth >= 1024) return Math.max(1, breakpoints.lg);
  if (safeWidth >= 768) return Math.max(1, breakpoints.md);
  return Math.max(1, breakpoints.base);
}

/**
 * Computes the visible slice of a grid along with top & bottom spacer heights
 * so a 5,000+ item catalog renders only ~30-48 DOM nodes at any scroll position.
 */
export function computeVirtualGridWindow(input: VirtualGridWindowInput): VirtualGridWindowResult {
  const totalItems = Math.max(0, Math.floor(input.totalItems || 0));
  const columns = Math.max(1, Math.floor(input.columns || 1));
  const rowHeight = Math.max(40, input.rowHeight || 320);
  const viewportHeight = Math.max(200, input.viewportHeight || 800);
  const overscanRows = Math.max(1, Math.floor(input.overscanRows ?? 3));

  if (totalItems === 0) {
    return {
      totalRows: 0,
      startRow: 0,
      endRow: -1,
      startIndex: 0,
      endIndex: 0,
      topSpacerPx: 0,
      bottomSpacerPx: 0,
    };
  }

  const totalRows = Math.ceil(totalItems / columns);
  const clampedScroll = Math.max(0, Number.isFinite(input.scrollOffset) ? input.scrollOffset : 0);

  const visibleStartRow = Math.floor(clampedScroll / rowHeight);
  const visibleRowCount = Math.ceil(viewportHeight / rowHeight) + 1;

  const startRow = Math.max(0, Math.min(totalRows - 1, visibleStartRow - overscanRows));
  const endRow = Math.min(totalRows - 1, visibleStartRow + visibleRowCount + overscanRows);

  const startIndex = startRow * columns;
  const endIndex = Math.min(totalItems, (endRow + 1) * columns);

  const topSpacerPx = startRow * rowHeight;
  const remainingRows = Math.max(0, totalRows - 1 - endRow);
  const bottomSpacerPx = remainingRows * rowHeight;

  return {
    totalRows,
    startRow,
    endRow,
    startIndex,
    endIndex,
    topSpacerPx,
    bottomSpacerPx,
  };
}

function getEffectivePrice(product: Product): number {
  if (
    typeof product.salePrice === 'number' &&
    product.salePrice > 0 &&
    product.salePrice < product.price
  ) {
    return product.salePrice;
  }
  return Number(product.price) || 0;
}

function getDiscountRatio(product: Product): number {
  if (
    typeof product.salePrice === 'number' &&
    product.salePrice > 0 &&
    product.price > 0 &&
    product.salePrice < product.price
  ) {
    return (product.price - product.salePrice) / product.price;
  }
  return 0;
}

/**
 * Fast product sorter optimized for 5,000+ item catalogs:
 * - 'default' uses a single O(N) stable featured partition (no O(N log N) comparator).
 * - numeric modes precompute sort keys once (Schwartzian transform) to avoid repeated work inside comparator.
 * - 'newest' avoids expensive locale-sensitive ICU collation on thousands of ASCII IDs.
 */
export function sortProductsFast(products: Product[], sortBy: ProductSortMode): Product[] {
  if (!Array.isArray(products) || products.length <= 1) {
    return Array.isArray(products) ? products : [];
  }

  if (sortBy === 'default') {
    const featured: Product[] = [];
    const regular: Product[] = [];
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      if (p.featured) featured.push(p);
      else regular.push(p);
    }
    if (featured.length === 0 || regular.length === 0) {
      return products;
    }
    return featured.concat(regular);
  }

  if (sortBy === 'newest') {
    const indexed = products.map((p, idx) => ({
      p,
      key: String(p.id || ''),
      idx,
    }));
    indexed.sort((a, b) => (b.key > a.key ? 1 : b.key < a.key ? -1 : a.idx - b.idx));
    return indexed.map((entry) => entry.p);
  }

  if (sortBy === 'price-asc' || sortBy === 'price-desc') {
    const dir = sortBy === 'price-asc' ? 1 : -1;
    const keyed = products.map((p, idx) => ({
      p,
      key: getEffectivePrice(p),
      idx,
    }));
    keyed.sort((a, b) => (a.key - b.key) * dir || a.idx - b.idx);
    return keyed.map((entry) => entry.p);
  }

  // discount
  const keyed = products.map((p, idx) => ({
    p,
    key: getDiscountRatio(p),
    idx,
  }));
  keyed.sort((a, b) => b.key - a.key || a.idx - b.idx);
  return keyed.map((entry) => entry.p);
}
