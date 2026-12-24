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
  X,
  Eye,
  Home,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { isPlatformSuperOwner } from '../../utils/security';
import {
  resolveHeaderVisibility,
  buildStoreShareUrl,
  formatCartTotalValue,
} from '../../utils/headerLayout';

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
  onOpenPlatformOwnerPortal?: (mode?: 'list' | 'create') => void;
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
  onOpenPlatformOwnerPortal,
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

  const isPlatformOwner = isPlatformSuperOwner(currentUser);
  const canOpenPlatformOwnerPortal = Boolean(isPlatformOwner && onOpenPlatformOwnerPortal);

  const { showMerchantBar, showStorefrontHeader, isMerchantBarSticky } = resolveHeaderVisibility({
    isAuthenticated: Boolean(currentUser),
    isStoreOwner,
    isShopperPreviewOnly,
    viewMode,
  });

  const handleCopyShareLink = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const shareUrl = buildStoreShareUrl(origin, activeStoreSlug, activeStoreId);
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(shareUrl).catch(() => {});
    }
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

  return (
    <>
      {/*
        Merchant Control Bar:
        - Strictly isolated to the authenticated store owner.
        - Neutral slate-950 surface so it never clashes with the store's own brand color.
        - Non-sticky on storefront mode (scrolls away naturally so mobile sticky chrome stays < 15%).
        - Sticky on dashboard mode so store switching and returning to storefront are always 1 tap away.
      */}
      {showMerchantBar && currentUser && (
        <div
          data-testid="merchant-control-bar"
          className={`bg-slate-950 text-slate-100 border-b border-white/10 ${
            isMerchantBarSticky ? 'sticky top-0 z-40' : 'relative z-40'
          }`}
        >
          <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-12 flex items-center justify-between gap-2 sm:gap-4">
            {/* Start Zone: Store Switcher (+ Copy Link on >= sm) */}
            <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-initial">
              <div className="relative min-w-0 max-w-full" ref={storeMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    setIsStoreMenuOpen((prev) => !prev);
                    setIsUserMenuOpen(false);
                  }}
                  aria-expanded={isStoreMenuOpen}
                  aria-haspopup="menu"
                  aria-label="تبديل المتجر"
                  className="flex items-center gap-1.5 h-9 px-2.5 bg-white/10 hover:bg-white/15 text-white rounded-lg transition-colors font-semibold text-xs cursor-pointer min-w-0 max-w-full sm:max-w-[220px]"
                >
                  <Store className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                  <span className="truncate">{settings.storeName}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                      isStoreMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isStoreMenuOpen && (
                  <div
                    role="menu"
                    className="absolute start-0 top-full mt-2 w-64 max-w-[calc(100vw-1.5rem)] bg-white text-slate-900 rounded-2xl shadow-xl border border-slate-200/90 p-2 z-50 animate-in fade-in zoom-in-95"
                    onClick={() => setIsStoreMenuOpen(false)}
                  >
                    <div className="text-[11px] font-bold text-slate-400 px-2.5 py-1.5">
                      متاجرك الخاصة
                    </div>
                    <div className="space-y-0.5 max-h-56 overflow-y-auto">
                      {merchantStores.length > 0 ? (
                        merchantStores.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            role="menuitem"
                            onClick={() => onSelectStore && onSelectStore(st.id)}
                            className={`w-full text-start px-2.5 py-2.5 rounded-xl text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              st.id === activeStoreId
                                ? 'bg-slate-100 text-slate-950 font-bold'
                                : 'hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
                                style={{ backgroundColor: st.settings.primaryColor || '#0F172A' }}
                              />
                              <span className="truncate">{st.settings.storeName}</span>
                            </div>
                            {st.id === activeStoreId && (
                              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            )}
                          </button>
                        ))
                      ) : (
                        <div className="px-2.5 py-2 text-xs text-slate-500">
                          لم تقم بإنشاء متجر بعد
                        </div>
                      )}
                    </div>

                    <div className="border-t border-slate-100 mt-2 pt-2">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          if (onOpenNewStoreWizard) onOpenNewStoreWizard();
                        }}
                        className="w-full text-start px-2.5 py-2.5 rounded-xl text-xs font-bold text-[#2563EB] hover:bg-blue-50 flex items-center gap-2 transition-colors cursor-pointer"
                      >
                        <Plus className="w-4 h-4 shrink-0" />
                        <span>إنشاء متجر جديد</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Desktop/Tablet Share Store Link */}
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="hidden sm:inline-flex items-center gap-1.5 h-9 px-2.5 bg-white/10 hover:bg-white/15 text-slate-100 rounded-lg transition-colors text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                title="نسخ رابط المتجر للعملاء"
              >
                {copiedLink ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Share2 className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                )}
                <span>{copiedLink ? 'تم النسخ' : 'نسخ الرابط'}</span>
              </button>
            </div>

            {/* Center Zone: Segmented Mode Switcher on >= sm */}
            <div className="hidden sm:flex items-center bg-white/10 p-0.5 rounded-lg border border-white/10 shrink-0">
              <button
                type="button"
                onClick={() => onViewModeChange('dashboard')}
                className={`flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  viewMode === 'dashboard'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                <span>لوحة التحكم</span>
              </button>

              <button
                type="button"
                onClick={() => onViewModeChange('storefront')}
                className={`flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  viewMode === 'storefront'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                <span>واجهة المتجر</span>
              </button>
            </div>

            {/* End Zone: Contextual Mobile Switch + Desktop Quick Tools + Account Menu */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Platform Owner Compact Pill (100% invisible to regular merchants & shoppers; hidden on mobile < md to prevent top-bar crowding) */}
              {canOpenPlatformOwnerPortal && (
                <button
                  type="button"
                  onClick={() => onOpenPlatformOwnerPortal!('list')}
                  className="hidden md:inline-flex items-center gap-1.5 h-9 px-3 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-full text-xs font-black transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
                  title="إدارة وتسجيل كباتن التوصيل (حصري لمالك المنصة)"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>إدارة الكباتن (المالك)</span>
                </button>
              )}

              {/* Mobile (< sm): Single crisp contextual mode toggle — eliminates overlap */}
              <button
                type="button"
                onClick={() =>
                  onViewModeChange(viewMode === 'dashboard' ? 'storefront' : 'dashboard')
                }
                className="sm:hidden inline-flex items-center gap-1.5 h-9 px-3 bg-white text-slate-950 rounded-lg text-xs font-bold transition-transform active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
              >
                {viewMode === 'dashboard' ? (
                  <>
                    <ShoppingBag className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>المتجر</span>
                  </>
                ) : (
                  <>
                    <LayoutDashboard className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                    <span>الإدارة</span>
                  </>
                )}
              </button>

              {/* Desktop Storefront Quick Controls */}
              {viewMode === 'storefront' && (
                <>
                  <div className="hidden lg:flex items-center gap-0.5 bg-white/10 p-0.5 rounded-lg border border-white/10 shrink-0">
                    <button
                      type="button"
                      onClick={() => onDevicePreviewChange('desktop')}
                      className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                        devicePreview === 'desktop'
                          ? 'bg-white text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                      title="عرض شاشة سطح المكتب"
                      aria-label="عرض سطح المكتب"
                    >
                      <Monitor className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDevicePreviewChange('mobile')}
                      className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                        devicePreview === 'mobile'
                          ? 'bg-white text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                      title="معاينة شاشة الجوال"
                      aria-label="معاينة الجوال"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {isStoreOwner && (
                    <button
                      type="button"
                      onClick={onOpenBrandStudio}
                      className="hidden lg:inline-flex items-center gap-1.5 h-9 px-2.5 bg-white/10 hover:bg-white/15 text-slate-100 rounded-lg transition-colors text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                      title="تخصيص الهوية البصرية والألوان"
                    >
                      <Palette className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                      <span>الهوية</span>
                    </button>
                  )}

                  {onToggleShopperPreview && (
                    <button
                      type="button"
                      onClick={onToggleShopperPreview}
                      className="hidden md:inline-flex items-center gap-1.5 h-9 px-2.5 bg-white/10 hover:bg-white/15 text-slate-100 rounded-lg transition-colors text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                      title="معاينة المتجر كما يراه المتسوق"
                    >
                      <Eye className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                      <span>معاينة كمتسوق</span>
                    </button>
                  )}
                </>
              )}

              {/* Unified Merchant Account & Quick Actions Menu */}
              <div className="relative shrink-0" ref={userMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    setIsUserMenuOpen((prev) => !prev);
                    setIsStoreMenuOpen(false);
                  }}
                  aria-expanded={isUserMenuOpen}
                  aria-haspopup="menu"
                  aria-label="قائمة التاجر والحساب"
                  className="flex items-center gap-1.5 h-9 px-2 bg-white/10 hover:bg-white/15 text-white rounded-lg transition-colors text-xs font-medium cursor-pointer shrink-0"
                >
                  {currentUser.avatarUrl ? (
                    <img
                      src={currentUser.avatarUrl}
                      alt={currentUser.name}
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <span className="w-6 h-6 rounded-full bg-white text-slate-950 flex items-center justify-center text-[11px] font-black leading-none shrink-0">
                      {currentUser.name.charAt(0) || 'U'}
                    </span>
                  )}
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                      isUserMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isUserMenuOpen && (
                  <div
                    role="menu"
                    className="absolute end-0 top-full mt-2 w-64 max-w-[calc(100vw-1.5rem)] bg-white text-slate-900 rounded-2xl shadow-xl border border-slate-200/90 p-2 z-50 animate-in fade-in zoom-in-95"
                  >
                    <div className="px-2.5 py-2 border-b border-slate-100">
                      <div className="font-bold text-xs text-slate-900 truncate">
                        {currentUser.name}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono truncate">
                        {currentUser.email}
                      </div>
                    </div>

                    <div className="py-1.5 space-y-0.5">
                      {canOpenPlatformOwnerPortal && (
                        <div className="pb-1.5 mb-1.5 border-b border-amber-100 space-y-0.5">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setIsUserMenuOpen(false);
                              onOpenPlatformOwnerPortal!('create');
                            }}
                            className="w-full text-start px-2.5 py-2.5 rounded-xl text-xs bg-amber-50 hover:bg-amber-100 text-amber-950 flex items-center gap-2.5 cursor-pointer font-bold"
                          >
                            <UserPlus className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>تسجيل كابتن جديد (المالك)</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setIsUserMenuOpen(false);
                              onOpenPlatformOwnerPortal!('list');
                            }}
                            className="w-full text-start px-2.5 py-2.5 rounded-xl text-xs hover:bg-amber-50 text-amber-900 flex items-center gap-2.5 cursor-pointer font-bold"
                          >
                            <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>إدارة الكباتن والأكواد (المالك)</span>
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          handleCopyShareLink();
                          setIsUserMenuOpen(false);
                        }}
                        className="w-full text-start px-2.5 py-2.5 rounded-xl text-xs hover:bg-slate-50 text-slate-700 flex items-center gap-2.5 cursor-pointer font-medium"
                      >
                        {copiedLink ? (
                          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <Share2 className="w-4 h-4 text-slate-500 shrink-0" />
                        )}
                        <span>{copiedLink ? 'تم نسخ رابط المتجر' : 'نسخ رابط المتجر للعملاء'}</span>
                      </button>

                      {viewMode === 'storefront' && onToggleShopperPreview && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onToggleShopperPreview();
                            setIsUserMenuOpen(false);
                          }}
                          className="w-full text-start px-2.5 py-2.5 rounded-xl text-xs hover:bg-slate-50 text-slate-700 flex items-center gap-2.5 cursor-pointer font-medium"
                        >
                          <Eye className="w-4 h-4 text-slate-500 shrink-0" />
                          <span>معاينة كمتسوق</span>
                        </button>
                      )}

                      {isStoreOwner && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onOpenBrandStudio();
                            setIsUserMenuOpen(false);
                          }}
                          className="w-full text-start px-2.5 py-2.5 rounded-xl text-xs hover:bg-slate-50 text-slate-700 flex items-center gap-2.5 cursor-pointer font-medium"
                        >
                          <Palette className="w-4 h-4 text-slate-500 shrink-0" />
                          <span>تخصيص الهوية والألوان</span>
                        </button>
                      )}

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onViewModeChange('landing');
                          setIsUserMenuOpen(false);
                        }}
                        className="w-full text-start px-2.5 py-2.5 rounded-xl text-xs hover:bg-slate-50 text-slate-700 flex items-center gap-2.5 cursor-pointer font-medium"
                      >
                        <Home className="w-4 h-4 text-slate-500 shrink-0" />
                        <span>الرئيسية للمنصة</span>
                      </button>
                    </div>

                    <div className="pt-1.5 border-t border-slate-100 space-y-0.5">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsUserMenuOpen(false);
                          if (onOpenAuth) onOpenAuth();
                        }}
                        className="w-full text-start px-2.5 py-2.5 rounded-xl text-xs hover:bg-slate-50 text-slate-700 flex items-center gap-2.5 cursor-pointer font-medium"
                      >
                        <User className="w-4 h-4 text-slate-500 shrink-0" />
                        <span>تبديل الحساب</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsUserMenuOpen(false);
                          if (onLogout) onLogout();
                        }}
                        className="w-full text-start px-2.5 py-2.5 rounded-xl text-xs hover:bg-red-50 text-red-600 flex items-center gap-2.5 cursor-pointer font-medium"
                      >
                        <LogOut className="w-4 h-4 shrink-0" />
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

      {/*
        Main Customer Storefront Header:
        - Clean 3-zone top bar contract: [Brand] — [Search (desktop)] — [Actions]
        - Compact 54px mobile / 64px desktop sticky bar (strictly < 15% viewport budget with bottom nav).
        - Zero merchant clutter inside the shopper header.
      */}
      {showStorefrontHeader && (
        <header
          data-testid="storefront-header"
          className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80"
        >
          <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 h-[54px] sm:h-16 flex items-center justify-between gap-3 sm:gap-6">
            {/* Zone 1: Single-line Store Brand Lockup */}
            <div className="flex items-center gap-2.5 min-w-0 flex-1 md:flex-initial md:max-w-[280px]">
              <div
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-slate-200/90 flex items-center justify-center shrink-0 overflow-hidden p-0.5"
                style={{ backgroundColor: settings.logoUrl ? '#FFFFFF' : brand.primaryColor }}
              >
                {settings.logoUrl ? (
                  <img
                    src={settings.logoUrl}
                    alt={settings.storeName || 'شعار المتجر'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain rounded-[9px]"
                  />
                ) : (
                  <span className="font-extrabold text-sm sm:text-base tracking-wide text-white">
                    {settings.logoLetter || (settings.storeName ? settings.storeName.charAt(0) : 'S')}
                  </span>
                )}
              </div>

              <h1
                className="text-[15px] sm:text-base font-extrabold tracking-tight leading-tight truncate"
                style={{ color: brand.primaryColor }}
              >
                {settings.storeName}
              </h1>
            </div>

            {/* Zone 2: Centered Desktop Search */}
            <div className="hidden md:flex items-center flex-1 max-w-lg">
              <div className="relative w-full">
                <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="ابحث عن منتج أو قسم..."
                  aria-label="البحث عن منتج أو قسم"
                  className="w-full h-10 ps-10 pe-9 bg-slate-50/90 hover:bg-slate-100/80 focus:bg-white text-slate-900 text-sm rounded-xl border border-slate-200/80 focus:border-slate-300 focus:ring-2 focus:ring-slate-900/5 focus:outline-none transition-all placeholder:text-slate-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    className="absolute end-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
                    aria-label="مسح البحث"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Zone 3: Focused Shopper Actions */}
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              {/* Platform Owner Compact Pill when viewing non-owned storefront (100% invisible to regular merchants & shoppers) */}
              {!showMerchantBar && !isShopperPreviewOnly && canOpenPlatformOwnerPortal && (
                <button
                  type="button"
                  onClick={() => onOpenPlatformOwnerPortal!('list')}
                  className="inline-flex items-center gap-1.5 h-9 px-3 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-full text-xs font-black transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
                  title="إدارة وتسجيل كباتن التوصيل (حصري لمالك المنصة)"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>إدارة الكباتن (المالك)</span>
                </button>
              )}

              {/* Mobile & Tablet Search Toggle (44x44 touch target on mobile) */}
              <button
                type="button"
                onClick={toggleSearch}
                aria-expanded={isSearchVisible}
                aria-label={isSearchVisible ? 'إغلاق البحث' : 'البحث في المتجر'}
                className="md:hidden w-11 h-11 sm:w-10 sm:h-10 min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-xl text-slate-600 hover:text-slate-950 hover:bg-slate-100 transition-colors active:scale-95 cursor-pointer"
              >
                {isSearchVisible ? (
                  <X className="w-5 h-5" style={{ color: brand.accentColor }} />
                ) : (
                  <Search className="w-5 h-5" />
                )}
              </button>

              {/* Track Order (Tablet/Desktop — mobile uses MobileBottomNav) */}
              <button
                type="button"
                onClick={onOpenTracker}
                className="hidden sm:inline-flex h-10 px-3 items-center justify-center gap-1.5 text-[13px] font-semibold text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
                title="تتبع شحنتك وطلبك"
              >
                <PackageCheck className="w-4 h-4 shrink-0" style={{ color: brand.accentColor }} />
                <span>تتبع طلبك</span>
              </button>

              {/* Store Info & Policies (44x44 touch target on mobile) */}
              <button
                type="button"
                onClick={onOpenPolicies}
                className="w-11 h-11 sm:w-10 sm:h-10 min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center text-slate-500 hover:text-slate-950 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer active:scale-95"
                title="سياسات المتجر والضمان"
                aria-label="سياسات المتجر"
              >
                <Info className="w-5 h-5 sm:w-[18px] sm:h-[18px]" />
              </button>

              {/* Primary Cart CTA (Tablet/Desktop — mobile uses MobileBottomNav) */}
              <button
                type="button"
                onClick={onOpenCart}
                className="hidden sm:inline-flex relative items-center justify-center gap-2 px-4 h-10 text-white rounded-xl shadow-xs hover:opacity-95 transition-all active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                style={{ backgroundColor: brand.primaryColor }}
                aria-label="سلة المشتريات"
              >
                <ShoppingBag
                  className="w-4 h-4 shrink-0"
                  style={{ color: brand.highlightColor || '#86EFAC' }}
                />
                <span className="text-[13px] font-mono tabular-nums font-bold text-white whitespace-nowrap">
                  {formatCartTotalValue(cartTotal)}
                  <span className="text-[11px] ms-1 font-sans font-semibold opacity-90">
                    {settings.currency}
                  </span>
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

          {/* Collapsible Mobile/Tablet Search Field */}
          {isSearchVisible && (
            <div className="md:hidden px-3.5 pb-3 pt-1 border-t border-slate-100/90 bg-white animate-in fade-in duration-150">
              <div className="relative w-full">
                <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <input
                  ref={mobileSearchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="ابحث عن منتج، تصنيف، أو مواصفات..."
                  aria-label="البحث عن منتج"
                  className="w-full h-11 ps-10 pe-10 bg-slate-100/90 text-slate-900 text-sm rounded-xl border border-slate-200/80 focus:outline-none focus:bg-white focus:border-slate-300 focus:ring-2 focus:ring-slate-900/5"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    className="absolute end-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="مسح البحث"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}
        </header>
      )}
    </>
  );
};
