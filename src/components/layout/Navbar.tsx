import React, { useState, useRef, useEffect } from 'react';
import { StoreSettings, MerchantUser, StoreInstance } from '../../types/store';
import { 
  ShoppingBag, 
  Search, 
  Smartphone, 
  Monitor, 
  Info, 
  PackageCheck, 
  Palette, 
  LayoutDashboard,
  Plus,
  User,
  ChevronDown,
  LogOut,
  Store,
  Share2,
  Check,
  Truck,
  X,
  Eye
} from 'lucide-react';

export type AppViewMode = 'landing' | 'dashboard' | 'storefront';
export type DevicePreviewMode = 'desktop' | 'mobile';

interface NavbarProps {
  settings: StoreSettings;
  cartCount: number;
  cartTotal: number;
  onOpenCart: () => void;
  onOpenTracker: () => void;
  onOpenPolicies: () => void;
  onOpenBrandStudio: () => void;
  onOpenNewStoreWizard?: () => void;
  onOpenCaptainPortal?: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  viewMode: AppViewMode;
  onViewModeChange: (mode: AppViewMode) => void;
  devicePreview: DevicePreviewMode;
  onDevicePreviewChange: (mode: DevicePreviewMode) => void;
  currentUser?: MerchantUser | null;
  isStoreOwner?: boolean;
  merchantStores?: StoreInstance[];
  activeStoreId?: string;
  activeStoreSlug?: string;
  onSelectStore?: (storeId: string) => void;
  onOpenAuth?: () => void;
  onLogout?: () => void;
  isShopperPreviewOnly?: boolean;
  onToggleShopperPreview?: () => void;
  isMobileSearchExpanded?: boolean;
  onToggleMobileSearch?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  settings,
  cartCount,
  cartTotal,
  onOpenCart,
  onOpenTracker,
  onOpenPolicies,
  onOpenBrandStudio,
  onOpenNewStoreWizard,
  onOpenCaptainPortal,
  searchQuery,
  onSearchChange,
  viewMode,
  onViewModeChange,
  devicePreview,
  onDevicePreviewChange,
  currentUser,
  isStoreOwner = false,
  merchantStores = [],
  activeStoreId,
  activeStoreSlug,
  onSelectStore,
  onOpenAuth,
  onLogout,
  isShopperPreviewOnly = false,
  onToggleShopperPreview,
  isMobileSearchExpanded = false,
  onToggleMobileSearch,
}) => {
  const [isStoreMenuOpen, setIsStoreMenuOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [localSearchExpanded, setLocalSearchExpanded] = useState(false);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const storeMenuRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const isSearchVisible = isMobileSearchExpanded || localSearchExpanded || Boolean(searchQuery);

  const brand = settings.brandTheme || {
    primaryColor: '#0F172A',
    accentColor: '#2563EB',
    highlightColor: '#86EFAC',
    backgroundColor: '#F8FAFC',
    neutralColor: '#E2E8F0',
    textColor: '#0F172A',
  };

  const handleCopyShareLink = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const shareUrl = `${origin}/?store=${encodeURIComponent(activeStoreSlug || activeStoreId || 'aurora')}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const toggleSearch = () => {
    if (onToggleMobileSearch) {
      onToggleMobileSearch();
    } else {
      setLocalSearchExpanded((prev) => !prev);
    }
  };

  useEffect(() => {
    if (isSearchVisible && mobileSearchInputRef.current) {
      mobileSearchInputRef.current.focus();
    }
  }, [isSearchVisible]);

  // Close merchant dropdowns on outside click or Escape key
  useEffect(() => {
    if (!isStoreMenuOpen && !isUserMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (storeMenuRef.current && !storeMenuRef.current.contains(e.target as Node)) {
        setIsStoreMenuOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setIsUserMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsStoreMenuOpen(false);
        setIsUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isStoreMenuOpen, isUserMenuOpen]);

  // Strictly show Merchant Toolbar ONLY when the logged-in user owns this store (or is inside dashboard view) and is not in shopper preview mode
  const showMerchantToolbar = !isShopperPreviewOnly && Boolean(currentUser && (isStoreOwner || viewMode === 'dashboard'));

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      {/* Top Merchant Control Bar - Strictly isolated to the authenticated store owner */}
      {showMerchantToolbar && currentUser && (
        <div
          className="text-slate-200 px-3 sm:px-6 py-1.5 text-xs border-b"
          style={{ backgroundColor: brand.primaryColor, borderColor: 'rgba(255,255,255,0.1)' }}
        >
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                <span
                  className="inline-block w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: brand.highlightColor || '#86EFAC' }}
                />
                <span className="font-bold text-white text-xs whitespace-nowrap">لوحة التاجر</span>
              </div>

              {/* Store Switcher Dropdown - Shows ONLY this merchant's own stores */}
              <div className="relative" ref={storeMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    setIsStoreMenuOpen((prev) => !prev);
                    setIsUserMenuOpen(false);
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors font-semibold text-[11px] sm:text-xs cursor-pointer whitespace-nowrap"
                >
                  <Store className="w-3.5 h-3.5 shrink-0" style={{ color: brand.highlightColor || '#86EFAC' }} />
                  <span className="max-w-[110px] sm:max-w-[170px] truncate">{settings.storeName}</span>
                  <ChevronDown className={`w-3 h-3 text-slate-300 transition-transform ${isStoreMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {isStoreMenuOpen && (
                  <div
                    className="absolute start-0 top-full mt-2 w-60 sm:w-64 bg-white text-slate-900 rounded-2xl shadow-xl border border-slate-200 p-2 z-50 animate-in fade-in zoom-in-95"
                    onClick={() => setIsStoreMenuOpen(false)}
                  >
                    <div className="text-[11px] font-bold text-slate-400 px-2.5 py-1">متاجرك الخاصة</div>
                    <div className="space-y-0.5 max-h-56 overflow-y-auto">
                      {merchantStores.length > 0 ? (
                        merchantStores.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => onSelectStore && onSelectStore(st.id)}
                            className={`w-full text-start px-2.5 py-2 rounded-xl text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              st.id === activeStoreId ? 'bg-blue-50 text-[#2563EB] font-bold' : 'hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <div className="flex items-center gap-2 truncate">
                              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: st.settings.primaryColor || '#2563EB' }} />
                              <span className="truncate">{st.settings.storeName}</span>
                            </div>
                            {st.id === activeStoreId && (
                              <span className="text-[10px] bg-blue-100 text-[#2563EB] px-1.5 py-0.5 rounded-md shrink-0">نشط</span>
                            )}
                          </button>
                        ))
                      ) : (
                        <div className="px-2.5 py-2 text-xs text-slate-500">لم تقم بإنشاء متجر بعد</div>
                      )}
                    </div>

                    <div className="border-t border-slate-100 mt-2 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenNewStoreWizard) onOpenNewStoreWizard();
                        }}
                        className="w-full text-start px-2.5 py-2 rounded-xl text-xs font-bold text-[#2563EB] hover:bg-blue-50 flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>إنشاء متجر جديد</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Quick Share Live Store URL */}
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="flex items-center gap-1.5 px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors text-[11px] sm:text-xs font-medium cursor-pointer whitespace-nowrap"
                title="نسخ رابط المتجر للعملاء"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Share2 className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{copiedLink ? 'تم النسخ!' : 'نسخ رابط المتجر'}</span>
                <span className="sm:hidden">{copiedLink ? 'تم' : 'مشاركة'}</span>
              </button>
            </div>

            {/* View Switcher: Dashboard vs Storefront */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="flex items-center gap-0.5 bg-black/25 p-0.5 rounded-lg border border-white/10">
                <button
                  type="button"
                  onClick={() => onViewModeChange('dashboard')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    viewMode === 'dashboard'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <LayoutDashboard className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span className="hidden sm:inline">لوحة التحكم</span>
                  <span className="sm:hidden">الإدارة</span>
                </button>

                <button
                  type="button"
                  onClick={() => onViewModeChange('storefront')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    viewMode === 'storefront'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <ShoppingBag className="w-3.5 h-3.5 text-amber-500" />
                  <span className="hidden sm:inline">واجهة الزبون</span>
                  <span className="sm:hidden">المتجر</span>
                </button>
              </div>

              {viewMode === 'storefront' && (
                <div className="hidden md:flex items-center gap-0.5 text-[11px] text-slate-300 ms-1 border-s border-white/15 ps-2">
                  <button
                    type="button"
                    onClick={() => onDevicePreviewChange('desktop')}
                    className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                      devicePreview === 'desktop' ? 'bg-white/20 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                    title="عرض شاشة سطح المكتب"
                    aria-label="عرض سطح المكتب"
                  >
                    <Monitor className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDevicePreviewChange('mobile')}
                    className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                      devicePreview === 'mobile' ? 'bg-white/20 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                    title="معاينة شاشة الجوال"
                    aria-label="معاينة الجوال"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {viewMode === 'storefront' && onToggleShopperPreview && (
                <button
                  type="button"
                  onClick={onToggleShopperPreview}
                  className="hidden sm:flex items-center gap-1 px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors text-[11px] font-bold cursor-pointer whitespace-nowrap"
                  title="معاينة المتجر كما يراه المتسوق"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>معاينة كمتسوق</span>
                </button>
              )}

              {/* Owner Profile Dropdown */}
              <div className="relative" ref={userMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    setIsUserMenuOpen((prev) => !prev);
                    setIsStoreMenuOpen(false);
                  }}
                  className="flex items-center gap-1 p-1 sm:px-2 sm:py-1 bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors text-xs font-medium cursor-pointer"
                  aria-label="قائمة الحساب"
                >
                  {currentUser.avatarUrl ? (
                    <img src={currentUser.avatarUrl} alt="" className="w-5 h-5 rounded-full object-cover" />
                  ) : (
                    <div className="w-5 h-5 rounded-full bg-[#86EFAC] text-[#0F172A] flex items-center justify-center text-[10px] font-black">
                      {currentUser.name.charAt(0) || 'U'}
                    </div>
                  )}
                  <ChevronDown className={`w-3 h-3 text-slate-300 transition-transform ${isUserMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {isUserMenuOpen && (
                  <div
                    className="absolute end-0 top-full mt-2 w-56 sm:w-60 bg-white text-slate-900 rounded-2xl shadow-xl border border-slate-200 p-2 z-50 animate-in fade-in zoom-in-95"
                    onClick={() => setIsUserMenuOpen(false)}
                  >
                    <div className="px-2.5 py-2 border-b border-slate-100">
                      <div className="font-bold text-xs text-slate-900 truncate">{currentUser.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono truncate">{currentUser.email}</div>
                    </div>

                    <div className="pt-1 space-y-0.5">
                      <button
                        type="button"
                        onClick={onOpenAuth}
                        className="w-full text-start px-2.5 py-2 rounded-xl text-xs hover:bg-slate-50 text-slate-700 flex items-center gap-2 cursor-pointer font-medium"
                      >
                        <User className="w-3.5 h-3.5 text-slate-500" />
                        <span>تبديل الحساب</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (onLogout) onLogout();
                        }}
                        className="w-full text-start px-2.5 py-2 rounded-xl text-xs hover:bg-red-50 text-red-600 flex items-center gap-2 cursor-pointer font-medium"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>تسجيل الخروج</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Customer Storefront Header - Compact, Touch-First & Clean */}
      {viewMode !== 'dashboard' && (
        <>
          <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-15 sm:h-[68px] flex items-center justify-between gap-3">
            {/* Zone 1: Brand Wordmark & Avatar */}
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div
                className="relative w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl p-[1.5px] shadow-xs flex items-center justify-center shrink-0 overflow-hidden"
                style={{
                  background: `linear-gradient(135deg, ${brand.primaryColor}, ${brand.accentColor})`,
                }}
              >
                <div
                  className="w-full h-full rounded-[10px] sm:rounded-[14px] flex items-center justify-center overflow-hidden p-0.5"
                  style={{ backgroundColor: settings.logoUrl ? '#FFFFFF' : brand.primaryColor }}
                >
                  {settings.logoUrl ? (
                    <img
                      src={settings.logoUrl}
                      alt={settings.storeName || 'Logo'}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="font-extrabold text-sm sm:text-base tracking-wider text-white">
                      {settings.logoLetter || (settings.storeName ? settings.storeName.charAt(0) : 'S')}
                    </span>
                  )}
                </div>
              </div>
              <div className="min-w-0">
                <h1
                  className="text-sm sm:text-lg font-black tracking-tight leading-tight truncate"
                  style={{ color: brand.primaryColor }}
                >
                  {settings.storeName}
                </h1>
                {(settings.tagline || settings.storeSubtitle) && (
                  <p className="text-[11px] sm:text-xs text-slate-500 truncate max-w-[140px] sm:max-w-xs font-medium">
                    {settings.tagline || settings.storeSubtitle}
                  </p>
                )}
              </div>
            </div>

            {/* Zone 2: Desktop Search Bar */}
            <div className="hidden md:flex items-center flex-1 max-w-md mx-4">
              <div className="relative w-full">
                <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="ابحث عن منتج أو قسم..."
                  className="w-full ps-10 pe-9 py-2.5 bg-slate-100/90 hover:bg-slate-100 focus:bg-white text-slate-900 text-sm rounded-xl border border-transparent focus:border-slate-300 focus:ring-2 focus:ring-slate-900/5 focus:outline-none transition-all placeholder:text-slate-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
                    aria-label="مسح البحث"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Zone 3: Storefront Actions */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Tablet Search Toggle Button (Mobile < sm uses MobileBottomNav) */}
              <button
                type="button"
                onClick={toggleSearch}
                className="hidden sm:flex md:hidden w-10 h-10 items-center justify-center rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors active:scale-95 cursor-pointer"
                aria-label="البحث عن منتج"
              >
                <Search className="w-5 h-5" style={{ color: isSearchVisible ? brand.accentColor : undefined }} />
              </button>

              {/* Brand Customizer Trigger (Desktop owner only) */}
              {showMerchantToolbar && isStoreOwner && (
                <button
                  type="button"
                  onClick={onOpenBrandStudio}
                  className="hidden lg:flex items-center gap-1.5 px-3 h-10 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-xl transition-colors active:scale-95 cursor-pointer"
                  title="تخصيص الهوية البصرية، الألوان، والخطوط"
                >
                  <Palette className="w-4 h-4" style={{ color: brand.accentColor }} />
                  <span>الهوية</span>
                </button>
              )}

              {/* Delivery Captain Portal Button */}
              {isStoreOwner && onOpenCaptainPortal && (
                <button
                  type="button"
                  onClick={onOpenCaptainPortal}
                  className="hidden lg:flex items-center gap-1.5 px-3 h-10 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 rounded-xl transition-colors cursor-pointer"
                  title="بوابة كباتن التوصيل وتسجيل المناديب"
                >
                  <Truck className="w-4 h-4 text-emerald-600" />
                  <span>الكباتن</span>
                </button>
              )}

              {/* Track Order Button (Mobile < sm uses MobileBottomNav) */}
              <button
                type="button"
                onClick={onOpenTracker}
                className="hidden sm:flex h-10 min-w-[40px] px-2.5 sm:px-3.5 items-center justify-center gap-1.5 text-xs sm:text-[13px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-xl transition-colors cursor-pointer active:scale-95"
                title="تتبع شحنتك وطلبك"
              >
                <PackageCheck className="w-4 h-4 shrink-0" style={{ color: brand.accentColor }} />
                <span>تتبع طلبك</span>
              </button>

              {/* Store Policies */}
              <button
                type="button"
                onClick={onOpenPolicies}
                className="w-10 h-10 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer active:scale-95"
                title="سياسات المتجر والضمان"
                aria-label="سياسات المتجر"
              >
                <Info className="w-4.5 h-4.5" />
              </button>

              {/* Cart Drawer Trigger (Desktop/Tablet Header CTA; Mobile < sm uses MobileBottomNav) */}
              <button
                type="button"
                onClick={onOpenCart}
                className="hidden sm:flex relative items-center justify-center gap-2 px-3.5 sm:px-4 h-10 sm:h-11 text-white rounded-xl shadow-xs hover:opacity-95 transition-all active:scale-95 cursor-pointer"
                style={{ backgroundColor: brand.primaryColor }}
                aria-label="سلة المشتريات"
              >
                <ShoppingBag className="w-4.5 h-4.5 shrink-0" style={{ color: brand.highlightColor || '#86EFAC' }} />
                <span className="text-xs sm:text-[13px] font-mono tabular-nums font-bold text-white whitespace-nowrap">
                  {cartTotal > 0 ? `${cartTotal.toLocaleString('en-US')}` : '0'}
                  <span className="text-[10px] ms-1 font-sans font-semibold opacity-90">{settings.currency}</span>
                </span>
                {cartCount > 0 && (
                  <span
                    className="absolute -top-1.5 -start-1.5 font-bold text-[10px] min-w-[20px] h-5 px-1 rounded-full flex items-center justify-center shadow-sm ring-2 ring-white tabular-nums"
                    style={{ backgroundColor: brand.accentColor, color: '#ffffff' }}
                  >
                    {cartCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Collapsible Mobile Search Field */}
          {isSearchVisible && (
            <div className="md:hidden px-3.5 pb-3 animate-in slide-in-from-top-4 duration-200">
              <div className="relative w-full">
                <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <input
                  ref={mobileSearchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="ابحث عن منتج، تصنيف، أو مواصفات..."
                  className="w-full ps-10 pe-10 py-2.5 bg-slate-100 text-slate-900 text-sm rounded-xl border border-slate-200 focus:outline-none focus:bg-white focus:border-slate-300 focus:ring-2 focus:ring-blue-500/15"
                />
                <button
                  type="button"
                  onClick={() => (searchQuery ? onSearchChange('') : toggleSearch())}
                  className="absolute end-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label={searchQuery ? 'مسح البحث' : 'إغلاق البحث'}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </header>
  );
};
