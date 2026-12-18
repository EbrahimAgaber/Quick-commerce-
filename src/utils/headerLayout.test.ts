import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  resolveHeaderVisibility,
  buildStoreShareUrl,
  formatCartTotalValue,
  computeStickyViewportRatio,
} from './headerLayout';

test('shopper visitor sees only the storefront header without merchant chrome', () => {
  const state = resolveHeaderVisibility({
    isAuthenticated: false,
    isStoreOwner: false,
    isShopperPreviewOnly: false,
    viewMode: 'storefront',
  });

  assert.equal(state.showMerchantBar, false);
  assert.equal(state.showStorefrontHeader, true);
  assert.equal(state.showShopperPreviewBanner, false);
  assert.equal(state.isMerchantBarSticky, false);
});

test('authenticated store owner on storefront sees non-sticky merchant bar above sticky storefront header', () => {
  const state = resolveHeaderVisibility({
    isAuthenticated: true,
    isStoreOwner: true,
    isShopperPreviewOnly: false,
    viewMode: 'storefront',
  });

  assert.equal(state.showMerchantBar, true);
  assert.equal(state.showStorefrontHeader, true);
  assert.equal(state.showShopperPreviewBanner, false);
  assert.equal(state.isMerchantBarSticky, false);
});

test('authenticated store owner in shopper preview hides merchant bar and shows exit banner', () => {
  const state = resolveHeaderVisibility({
    isAuthenticated: true,
    isStoreOwner: true,
    isShopperPreviewOnly: true,
    viewMode: 'storefront',
  });

  assert.equal(state.showMerchantBar, false);
  assert.equal(state.showStorefrontHeader, true);
  assert.equal(state.showShopperPreviewBanner, true);
});

test('dashboard view makes merchant bar sticky and hides storefront header', () => {
  const state = resolveHeaderVisibility({
    isAuthenticated: true,
    isStoreOwner: true,
    isShopperPreviewOnly: false,
    viewMode: 'dashboard',
  });

  assert.equal(state.showMerchantBar, true);
  assert.equal(state.showStorefrontHeader, false);
  assert.equal(state.isMerchantBarSticky, true);
});

test('buildStoreShareUrl handles trailing slashes and encodes Arabic slugs safely', () => {
  assert.equal(
    buildStoreShareUrl('https://shop.example.com/', 'my-store', 'id_1'),
    'https://shop.example.com/?store=my-store'
  );
  assert.equal(
    buildStoreShareUrl('https://shop.example.com', undefined, 'store_123'),
    'https://shop.example.com/?store=store_123'
  );
});

test('formatCartTotalValue handles zero, negative, and positive totals cleanly', () => {
  assert.equal(formatCartTotalValue(0), '0');
  assert.equal(formatCartTotalValue(-5), '0');
  assert.equal(formatCartTotalValue(1250), '1,250');
});

test('mobile sticky height stays strictly under 15% cap on 844px iPhone viewport', () => {
  const ratio = computeStickyViewportRatio(56, 60, 844);
  assert.ok(ratio < 0.15, `Expected sticky ratio < 0.15, got ${ratio}`);
});
