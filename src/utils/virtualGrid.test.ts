import { describe, it, expect } from 'vitest';
import {
  resolveGridColumns,
  computeVirtualGridWindow,
  sortProductsFast,
} from './virtualGrid';
import type { Product } from '../types/store';

function makeProduct(index: number, overrides: Partial<Product> = {}): Product {
  return {
    id: `prod_${String(index).padStart(5, '0')}`,
    name: `منتج رقم ${index}`,
    category: 'عام',
    price: 50 + (index % 300),
    imageUrl: '',
    galleryImages: [],
    variants: [],
    description: '',
    featured: index % 50 === 0,
    inStock: true,
    ...overrides,
  };
}

describe('virtualGrid utilities', () => {
  it('resolves responsive column counts accurately', () => {
    expect(resolveGridColumns(390)).toBe(2);
    expect(resolveGridColumns(768)).toBe(3);
    expect(resolveGridColumns(1280)).toBe(4);
    expect(resolveGridColumns(390, { base: 1, md: 2, lg: 3 })).toBe(1);
    expect(resolveGridColumns(900, { base: 1, md: 2, lg: 3 })).toBe(2);
    expect(resolveGridColumns(1200, { base: 1, md: 2, lg: 3 })).toBe(3);
  });

  it('handles empty catalogs safely', () => {
    const win = computeVirtualGridWindow({
      totalItems: 0,
      columns: 4,
      rowHeight: 340,
      scrollOffset: 0,
      viewportHeight: 900,
    });
    expect(win.totalRows).toBe(0);
    expect(win.startIndex).toBe(0);
    expect(win.endIndex).toBe(0);
    expect(win.topSpacerPx).toBe(0);
    expect(win.bottomSpacerPx).toBe(0);
  });

  it('bounds mounted DOM items strictly across a 6,000-item catalog at any scroll position', () => {
    const topWin = computeVirtualGridWindow({
      totalItems: 6000,
      columns: 4,
      rowHeight: 340,
      scrollOffset: 0,
      viewportHeight: 900,
      overscanRows: 3,
    });
    expect(topWin.totalRows).toBe(1500);
    expect(topWin.startIndex).toBe(0);
    expect(topWin.endIndex - topWin.startIndex).toBeLessThanOrEqual(40);
    expect(topWin.topSpacerPx).toBe(0);
    expect(topWin.bottomSpacerPx).toBeGreaterThan(400_000);

    const midWin = computeVirtualGridWindow({
      totalItems: 6000,
      columns: 4,
      rowHeight: 340,
      scrollOffset: 255_000,
      viewportHeight: 900,
      overscanRows: 3,
    });
    expect(midWin.startIndex).toBeGreaterThan(2900);
    expect(midWin.endIndex).toBeLessThan(3100);
    expect(midWin.endIndex - midWin.startIndex).toBeLessThanOrEqual(48);
    expect(midWin.topSpacerPx).toBeGreaterThan(200_000);
    expect(midWin.bottomSpacerPx).toBeGreaterThan(200_000);

    const endWin = computeVirtualGridWindow({
      totalItems: 6000,
      columns: 4,
      rowHeight: 340,
      scrollOffset: 600_000,
      viewportHeight: 900,
      overscanRows: 3,
    });
    expect(endWin.endIndex).toBe(6000);
    expect(endWin.bottomSpacerPx).toBe(0);
  });

  it('sorts 6,000 items accurately and rapidly across all sort modes', () => {
    const items = Array.from({ length: 6000 }, (_, i) =>
      makeProduct(i + 1, {
        salePrice: i % 4 === 0 ? 30 + (i % 50) : undefined,
      })
    );

    const t0 = performance.now();
    const defSorted = sortProductsFast(items, 'default');
    const ascSorted = sortProductsFast(items, 'price-asc');
    const descSorted = sortProductsFast(items, 'price-desc');
    const discSorted = sortProductsFast(items, 'discount');
    const newestSorted = sortProductsFast(items, 'newest');
    const elapsed = performance.now() - t0;

    expect(defSorted[0].featured).toBe(true);
    expect(defSorted.length).toBe(6000);

    const firstAscPrice = ascSorted[0].salePrice ?? ascSorted[0].price;
    const lastAscPrice = ascSorted[5999].salePrice ?? ascSorted[5999].price;
    expect(firstAscPrice).toBeLessThanOrEqual(lastAscPrice);

    const firstDescPrice = descSorted[0].salePrice ?? descSorted[0].price;
    const lastDescPrice = descSorted[5999].salePrice ?? descSorted[5999].price;
    expect(firstDescPrice).toBeGreaterThanOrEqual(lastDescPrice);

    expect(discSorted[0].salePrice).toBeDefined();
    expect(newestSorted[0].id).toBe('prod_06000');
    expect(elapsed).toBeLessThan(250);
  });
});
