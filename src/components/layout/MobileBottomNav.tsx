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
  onOpenCart,
  onOpenTracker,
  onToggleSearch,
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

  return (
    <nav
      aria-label="التنقل الرئيسي للجوال"
      className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 pb-safe sm:hidden shadow-[0_-6px_24px_rgba(15,23,42,0.06)]"
    >
      <div className="grid grid-cols-4 items-center h-16 px-2">
        {/* Tab 1: Store / Catalog */}
        <button
          type="button"
          onClick={() => onSelectTab('store')}
          className={`flex flex-col items-center justify-center min-h-[48px] py-1 transition-all active:scale-95 cursor-pointer min-w-0 ${
            isStoreActive ? 'font-bold' : 'text-slate-500 font-medium'
          }`}
          style={{ color: isStoreActive ? brand.accentColor : undefined }}
        >
          <div
            className="px-3 py-1 rounded-full transition-colors"
            style={{ backgroundColor: isStoreActive ? `${brand.accentColor}14` : 'transparent' }}
          >
            <Store className="w-5 h-5" />
          </div>
          <span className="text-[11px] mt-0.5 leading-none truncate max-w-full">المتجر</span>
        </button>

        {/* Tab 2: Search & Filter */}
        <button
          type="button"
          onClick={() => {
            onSelectTab('search');
            onToggleSearch();
          }}
          className={`flex flex-col items-center justify-center min-h-[48px] py-1 transition-all active:scale-95 cursor-pointer min-w-0 ${
            activeTab === 'search' ? 'font-bold' : 'text-slate-500 font-medium'
          }`}
          style={{ color: activeTab === 'search' ? brand.accentColor : undefined }}
        >
          <div
            className="px-3 py-1 rounded-full transition-colors"
            style={{ backgroundColor: activeTab === 'search' ? `${brand.accentColor}14` : 'transparent' }}
          >
            <Search className="w-5 h-5" />
          </div>
          <span className="text-[11px] mt-0.5 leading-none truncate max-w-full">البحث</span>
        </button>

        {/* Tab 3: Order Tracker */}
        <button
          type="button"
          onClick={() => {
            onSelectTab('tracker');
            onOpenTracker();
          }}
          className={`flex flex-col items-center justify-center min-h-[48px] py-1 transition-all active:scale-95 cursor-pointer min-w-0 ${
            activeTab === 'tracker' ? 'font-bold' : 'text-slate-500 font-medium'
          }`}
          style={{ color: activeTab === 'tracker' ? brand.accentColor : undefined }}
        >
          <div
            className="px-3 py-1 rounded-full transition-colors"
            style={{ backgroundColor: activeTab === 'tracker' ? `${brand.accentColor}14` : 'transparent' }}
          >
            <PackageCheck className="w-5 h-5" />
          </div>
          <span className="text-[11px] mt-0.5 leading-none truncate max-w-full">تتبع طلبك</span>
        </button>

        {/* Tab 4: Cart / Shopping Bag (or Dashboard if owner) */}
        {isStoreOwner && isDashboardActive ? (
          <button
            type="button"
            onClick={onOpenDashboard}
            className="flex flex-col items-center justify-center min-h-[48px] py-1 transition-all active:scale-95 cursor-pointer font-bold min-w-0"
            style={{ color: brand.accentColor }}
          >
            <div
              className="px-3 py-1 rounded-full"
              style={{ backgroundColor: `${brand.accentColor}14` }}
            >
              <LayoutDashboard className="w-5 h-5" />
            </div>
            <span className="text-[11px] mt-0.5 leading-none truncate max-w-full">لوحة التحكم</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onSelectTab('cart');
              onOpenCart();
            }}
            className="flex flex-col items-center justify-center min-h-[48px] py-1 transition-all active:scale-95 cursor-pointer text-slate-700 relative min-w-0"
          >
            <div
              className="relative px-3 py-1 rounded-full transition-colors"
              style={{ backgroundColor: cartCount > 0 ? `${brand.accentColor}14` : 'transparent' }}
            >
              <ShoppingBag className="w-5 h-5" style={{ color: cartCount > 0 ? brand.accentColor : undefined }} />
              {cartCount > 0 && (
                <span
                  className="absolute -top-0.5 end-1 text-[10px] font-black min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center text-white shadow-xs ring-2 ring-white"
                  style={{ backgroundColor: brand.accentColor }}
                >
                  {cartCount}
                </span>
              )}
            </div>
            <span className="text-[11px] mt-0.5 leading-none font-bold tabular-nums truncate max-w-full px-1">
              {cartCount > 0 ? `${cartTotal.toLocaleString('en-US')} ${settings.currency}` : 'السلة'}
            </span>
          </button>
        )}
      </div>
    </nav>
  );
};
