import type { AppViewMode } from '../components/layout/Navbar';

export interface HeaderVisibilityInput {
  isAuthenticated: boolean;
  isStoreOwner: boolean;
  isShopperPreviewOnly: boolean;
  viewMode: AppViewMode;
}

export interface HeaderVisibilityState {
  showMerchantBar: boolean;
  showStorefrontHeader: boolean;
  showShopperPreviewBanner: boolean;
  isMerchantBarSticky: boolean;
}

/**
 * Pure role-based visibility resolver for the top navigation system.
 * Guarantees strict separation between merchant admin controls and shopper UI:
 * - In storefront mode, only the compact storefront header stays sticky so
 *   mobile sticky chrome stays within the 15% viewport budget.
 * - In dashboard mode, the merchant bar itself acts as the sticky top bar.
 */
export function resolveHeaderVisibility(input: HeaderVisibilityInput): HeaderVisibilityState {
  const showShopperPreviewBanner = Boolean(input.isStoreOwner && input.isShopperPreviewOnly);
  const showMerchantBar = Boolean(
    !input.isShopperPreviewOnly &&
      input.isAuthenticated &&
      (input.isStoreOwner || input.viewMode === 'dashboard')
  );
  const showStorefrontHeader = input.viewMode !== 'dashboard';
  const isMerchantBarSticky = showMerchantBar && input.viewMode === 'dashboard';

  return {
    showMerchantBar,
    showStorefrontHeader,
    showShopperPreviewBanner,
    isMerchantBarSticky,
  };
}

/**
 * Builds the canonical shareable URL for a store using its slug or fallback ID.
 */
export function buildStoreShareUrl(origin: string, storeSlug?: string, storeId?: string): string {
  const cleanOrigin = (origin || '').replace(/\/+$/, '');
  const identifier = (storeSlug || storeId || 'aurora').trim() || 'aurora';
  return `${cleanOrigin}/?store=${encodeURIComponent(identifier)}`;
}

/**
 * Formats cart total compactly with tabular-friendly Latin digits.
 */
export function formatCartTotalValue(cartTotal: number): string {
  const safeTotal = Number.isFinite(cartTotal) && cartTotal > 0 ? cartTotal : 0;
  return safeTotal > 0 ? safeTotal.toLocaleString('en-US') : '0';
}

/**
 * Computes mobile sticky viewport ratio (0..1) to enforce the <= 15% cap.
 */
export function computeStickyViewportRatio(
  stickyTopPx: number,
  stickyBottomPx: number,
  viewportHeightPx: number
): number {
  if (!Number.isFinite(viewportHeightPx) || viewportHeightPx <= 0) return 0;
  return Math.max(0, stickyTopPx + stickyBottomPx) / viewportHeightPx;
}
