import React from 'react';
import { Store, Search, PackageCheck, ShoppingBag, LayoutDashboard } from 'lucide-react';
import { StoreSettings, BrandTheme } from '../../types/store';

interface MobileBottomNavProps {
  settings: StoreSettings;
  activeTab: 'store' | 'search' | 'tracker' | 'cart' | 'dashboard';
  onSelectTab: (tab: 'store' | 'search' | 'tracker' | 'cart' | 'dashboard') => void;
  cartCount: number;
  cartTotal: number;
  onOpenCart: () => void;
  onOpenTracker: () => void;
  onToggleSearch: () => void;
  onOpenDashboard?: () => void;
  isStoreOwner?: boolean;
  isDashboardActive?: boolean;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  settings,
  activeTab,
  onSelectTab,
  cartCount,
  cartTotal,
  onOpenDashboard,
  isStoreOwner = false,
  isDashboardActive = false,
}) => {
  const brand: BrandTheme = settings.brandTheme || {
    primaryColor: '#0F172A',
    accentColor: '#2563EB',
    highlightColor: '#86EFAC',
    backgroundColor: '#F8FAFC',
    neutralColor: '#E2E8F0',
    textColor: '#0F172A',
  };

  const isStoreActive = activeTab === 'store' && !isDashboardActive;
  const isSearchActive = activeTab === 'search';
  const isTrackerActive = activeTab === 'tracker';

  return (
    <nav
      aria-label="التنقل الرئيسي للجوال"
      data-testid="mobile-bottom-nav"
      className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 pb-[env(safe-area-inset-bottom,0px)] sm:hidden shadow-[0_-4px_20px_rgba(15,23,42,0.05)]"
    >
      <div className="grid grid-cols-4 items-center h-[58px] px-1">
        {/* Tab 1: Store / Catalog */}
        <button
          type="button"
          onClick={() => onSelectTab('store')}
          aria-current={isStoreActive ? 'page' : undefined}
          className={`relative flex flex-col items-center justify-center min-h-[48px] gap-1 transition-colors active:scale-95 cursor-pointer min-w-0 ${
            isStoreActive ? 'font-bold' : 'text-slate-500 font-medium hover:text-slate-800'
          }`}
          style={{ color: isStoreActive ? brand.accentColor : undefined }}
        >
          {isStoreActive && (
            <span
              className="absolute top-0 w-7 h-0.5 rounded-full"
              style={{ backgroundColor: brand.accentColor }}
            />
          )}
          <Store className="w-5 h-5" />
          <span className="text-[11px] leading-none truncate max-w-full">المتجر</span>
        </button>

        {/* Tab 2: Search */}
        <button
          type="button"
          onClick={() => onSelectTab('search')}
          aria-current={isSearchActive ? 'page' : undefined}
          className={`relative flex flex-col items-center justify-center min-h-[48px] gap-1 transition-colors active:scale-95 cursor-pointer min-w-0 ${
            isSearchActive ? 'font-bold' : 'text-slate-500 font-medium hover:text-slate-800'
          }`}
          style={{ color: isSearchActive ? brand.accentColor : undefined }}
        >
          {isSearchActive && (
            <span
              className="absolute top-0 w-7 h-0.5 rounded-full"
              style={{ backgroundColor: brand.accentColor }}
            />
          )}
          <Search className="w-5 h-5" />
          <span className="text-[11px] leading-none truncate max-w-full">البحث</span>
        </button>

        {/* Tab 3: Order Tracker */}
        <button
          type="button"
          onClick={() => onSelectTab('tracker')}
          aria-current={isTrackerActive ? 'page' : undefined}
          className={`relative flex flex-col items-center justify-center min-h-[48px] gap-1 transition-colors active:scale-95 cursor-pointer min-w-0 ${
            isTrackerActive ? 'font-bold' : 'text-slate-500 font-medium hover:text-slate-800'
          }`}
          style={{ color: isTrackerActive ? brand.accentColor : undefined }}
        >
          {isTrackerActive && (
            <span
              className="absolute top-0 w-7 h-0.5 rounded-full"
              style={{ backgroundColor: brand.accentColor }}
            />
          )}
          <PackageCheck className="w-5 h-5" />
          <span className="text-[11px] leading-none truncate max-w-full">تتبع طلبك</span>
        </button>

        {/* Tab 4: Cart / Shopping Bag (or Dashboard if owner in dashboard) */}
        {isStoreOwner && isDashboardActive ? (
          <button
            type="button"
            onClick={onOpenDashboard}
            className="relative flex flex-col items-center justify-center min-h-[48px] gap-1 transition-colors active:scale-95 cursor-pointer font-bold min-w-0"
            style={{ color: brand.accentColor }}
          >
            <span
              className="absolute top-0 w-7 h-0.5 rounded-full"
              style={{ backgroundColor: brand.accentColor }}
            />
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-[11px] leading-none truncate max-w-full">لوحة التحكم</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onSelectTab('cart')}
            className="relative flex flex-col items-center justify-center min-h-[48px] gap-1 transition-colors active:scale-95 cursor-pointer text-slate-600 hover:text-slate-900 min-w-0"
          >
            <div className="relative">
              <ShoppingBag
                className="w-5 h-5"
                style={{ color: cartCount > 0 ? brand.accentColor : undefined }}
              />
              {cartCount > 0 && (
                <span
                  className="absolute -top-1.5 -start-2 text-[10px] font-black min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center text-white shadow-xs ring-2 ring-white tabular-nums"
                  style={{ backgroundColor: brand.accentColor }}
                >
                  {cartCount}
                </span>
              )}
            </div>
            <span
              className="text-[11px] leading-none font-bold tabular-nums truncate max-w-full px-1"
              style={{ color: cartCount > 0 ? brand.primaryColor : undefined }}
            >
              {cartCount > 0 ? `${cartTotal.toLocaleString('en-US')} ${settings.currency}` : 'السلة'}
            </span>
          </button>
        )}
      </div>
    </nav>
  );
};
