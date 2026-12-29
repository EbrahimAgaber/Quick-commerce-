import React, { useState, useEffect, useMemo, useRef, useCallback, useDeferredValue, Suspense, lazy } from 'react';
import { MotionConfig } from 'motion/react';
import { 
  StoreSettings, 
  Product, 
  Order, 
  StorePolicy, 
  CartItem,
  MerchantUser,
  StoreInstance,
  PromoCode,
  getProductUnitMeta
} from './types/store';
import { StoreStorage, DEFAULT_PRODUCTS, MODERN_RETAIL_THEME, safeSetLocalStorage } from './services/storeStorage';
import { StoreManager } from './services/storeManager';
import { LargeCatalogStorage } from './services/catalogIndexedDB';
import { AuthService } from './services/authService';
import { onFirebaseAuthStateChanged, auth } from './services/firebase';
import { injectBrandThemeStyles } from './utils/themeInjector';
import { initializeMarketingPixels } from './utils/analytics';
import { buildSearchIndex, normalizeSearchTokens, matchesNormalizedSearch } from './utils/arabicSearch';
import { parseStoreRouteFromLocation } from './utils/urlRouter';
import { apiUrl } from './utils/apiUrl';
import { injectStoreSEO, injectPlatformSEO } from './utils/seoManager';
import { syncDynamicPwaManifest } from './utils/pwaManager';
import { isPlatformSuperOwner } from './utils/security';
import { CaptainService } from './services/captainService';

// Core Storefront Layout & Components (Eagerly loaded for instant First Contentful Paint)
import { Navbar, AppViewMode, DevicePreviewMode } from './components/layout/Navbar';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { AnnouncementBar } from './components/layout/AnnouncementBar';
import { CategoryFilter } from './components/storefront/CategoryFilter';
import { ProductGrid } from './components/storefront/ProductGrid';
import { ProductModal } from './components/storefront/ProductModal';
import { CartDrawer } from './components/storefront/CartDrawer';
import { CartNotificationToast } from './components/storefront/CartNotificationToast';
import { OrderSuccessModal } from './components/storefront/OrderSuccessModal';
import { QuickReachMerchantButton } from './components/storefront/QuickReachMerchantButton';
import { MerchantAuthGate } from './components/auth/MerchantAuthGate';
import { Footer } from './components/layout/Footer';
import { OrderNotificationToast } from './components/common/OrderNotificationToast';
import { PwaInstallBanner } from './components/common/PwaInstallBanner';
import { NotificationHub } from './services/notificationService';
import { Plus, Sparkles, RotateCcw, Eye, EyeOff, Package, ShoppingBag, Store, Loader2, Clock } from 'lucide-react';

// Code-Split Heavy Merchant & Secondary Modals via React.lazy
const SaaSLandingPage = lazy(() =>
  import('./components/layout/SaaSLandingPage').then((m) => ({ default: m.SaaSLandingPage }))
);
const StoreDashboard = lazy(() =>
  import('./components/builder/StoreDashboard').then((m) => ({ default: m.StoreDashboard }))
);
const StoreOnboardingWizard = lazy(() =>
  import('./components/builder/StoreOnboardingWizard').then((m) => ({ default: m.StoreOnboardingWizard }))
);
const BrandCustomizerModal = lazy(() =>
  import('./components/admin/BrandCustomizerModal').then((m) => ({ default: m.BrandCustomizerModal }))
);
const DriverDispatchView = lazy(() =>
  import('./components/driver/DriverDispatchView').then((m) => ({ default: m.DriverDispatchView }))
);
const AuthModal = lazy(() =>
  import('./components/auth/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const CheckoutModal = lazy(() =>
  import('./components/storefront/CheckoutModal').then((m) => ({ default: m.CheckoutModal }))
);
const OrderTrackerModal = lazy(() =>
  import('./components/storefront/OrderTrackerModal').then((m) => ({ default: m.OrderTrackerModal }))
);
const StorePoliciesModal = lazy(() =>
  import('./components/storefront/StorePoliciesModal').then((m) => ({ default: m.StorePoliciesModal }))
);
const CaptainPortalModal = lazy(() =>
  import('./components/captain/CaptainPortalModal').then((m) => ({ default: m.CaptainPortalModal }))
);
const PlatformOwnerPortalModal = lazy(() =>
  import('./components/admin/PlatformOwnerPortalModal').then((m) => ({ default: m.PlatformOwnerPortalModal }))
);

export default function App() {
  // Merchant User & Multi-Store Management
  const [currentUser, setCurrentUser] = useState<MerchantUser | null>(() => AuthService.getCurrentUser());
  const [fbAuthUid, setFbAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);
  const [allStores, setAllStores] = useState<StoreInstance[]>(() => StoreManager.getAllStores());
  // When the URL targets a specific store that is already cached, start with THAT store
  // (never the last-active/demo store) so the shopper never sees a wrong store name flash.
  const [activeStore, setActiveStore] = useState<StoreInstance>(() => {
    try {
      const route = parseStoreRouteFromLocation();
      const slug = route.storeSlug;
      const routed = slug
        ? StoreManager.getStoreBySlug(slug) || StoreManager.getStoreById(slug)
        : route.customDomainHostname
          ? StoreManager.getStoreByCustomDomain(route.customDomainHostname)
          : null;
      if (routed) {
        StoreManager.setActiveStoreId(routed.id);
        return routed;
      }
    } catch {}
    return StoreManager.getActiveStore();
  });
  // Tracks the store the UI is currently bound to, so background sync events can't swap in another store.
  const activeStoreIdRef = useRef<string>(activeStore.id);
  // Monotonic sequence number incremented on every store switch or URL resolution to cancel stale async results.
  const storeSelectionSeqRef = useRef<number>(0);
  useEffect(() => {
    activeStoreIdRef.current = activeStore.id;
  }, [activeStore.id]);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  const [isShopperPreviewOnly, setIsShopperPreviewOnly] = useState(false);

  // Storefront Cloud Resolution States (Prevents flash of default demo store)
  const initialRoute = useMemo(() => parseStoreRouteFromLocation(), []);
  const hasInitialExplicitStoreRoute = Boolean(
    initialRoute.storeSlug || initialRoute.customDomainHostname
  );
  const [isResolvingStore, setIsResolvingStore] = useState<boolean>(() => {
    if (initialRoute.storeSlug) {
      const cached =
        StoreManager.getStoreBySlug(initialRoute.storeSlug) ||
        StoreManager.getStoreById(initialRoute.storeSlug);
      return !cached;
    }
    if (initialRoute.customDomainHostname) {
      const domainMatch = StoreManager.getStoreByCustomDomain(initialRoute.customDomainHostname);
      return !domainMatch;
    }
    return false;
  });
  const isResolvingStoreRef = useRef<boolean>(isResolvingStore);
  useEffect(() => {
    isResolvingStoreRef.current = isResolvingStore;
  }, [isResolvingStore]);
  const [storeNotFound, setStoreNotFound] = useState(false);
  const [activeDriverOrderId, setActiveDriverOrderId] = useState<string | null>(() => initialRoute.driverOrderId);

  // Active Store Database States
  const [settings, setSettings] = useState<StoreSettings>(() => activeStore.settings || StoreStorage.getSettings());
  const settingsRef = useRef<StoreSettings>(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  const [products, setProducts] = useState<Product[]>(() => Array.isArray(activeStore.products) ? activeStore.products : StoreStorage.getProducts());
  const [orders, setOrders] = useState<Order[]>(() => Array.isArray(activeStore.orders) ? activeStore.orders : StoreStorage.getOrders());
  const [policies, setPolicies] = useState<StorePolicy[]>(() => Array.isArray(activeStore.policies) ? activeStore.policies : StoreStorage.getPolicies());

  // Only stores belonging to the currently logged-in merchant
  const merchantStores = useMemo(
    () => StoreManager.getMerchantStores(currentUser?.id),
    [allStores, currentUser]
  );

  // Strict ownership check: merchant controls only appear if the logged-in user owns the active store
  const isStoreOwner = Boolean(currentUser && activeStore.ownerId === currentUser.id);

  // Google Maps Platform Quota Exceeded In-App Banner State
  const [isGmpQuotaExceeded, setIsGmpQuotaExceeded] = useState(false);
  useEffect(() => {
    const handler = () => setIsGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Emergency reset detection & Initial StoreStorage hydration
  useEffect(() => {
    if (typeof window !== 'undefined' && (window.location.search.includes('reset=true') || window.location.search.includes('repair=true'))) {
      StoreManager.resetCorruptedStorage();
      window.history.replaceState({}, '', window.location.pathname);
      window.location.reload();
      return;
    }

    const bootStoreId = activeStore.id;
    const bootSeq = storeSelectionSeqRef.current;
    // When an explicit storefront URL (`?store=<slug>`) wasn't cached yet, `activeStore` is only a
    // temporary placeholder while `isResolvingStore === true` — never hydrate StoreStorage or IndexedDB for it.
    const isPlaceholderForUnresolvedRoute = hasInitialExplicitStoreRoute && isResolvingStoreRef.current;

    if (!isPlaceholderForUnresolvedRoute && activeStore && activeStore.settings) {
      StoreStorage.hydrateStore({
        storeId: activeStore.id,
        settings: activeStore.settings,
        products: activeStore.products || [],
        orders: activeStore.orders || [],
        policies: activeStore.policies || [],
      });
    }

    // Hydrate from Local Server Database (/api/store/data -> /data/stores.json)
    // so products & settings persist across Edge, Chrome, and browser cache clears
    StoreManager.fetchStoresFromLocalServer()
      .then(async (serverData) => {
        if (serverData?.stores && serverData.stores.length > 0) {
          setAllStores(StoreManager.getAllStores());
          // Never hijack an explicit URL-targeted storefront or an already-switched store
          if (isResolvingStoreRef.current || storeSelectionSeqRef.current !== bootSeq) return;
          const liveRoute = parseStoreRouteFromLocation();
          const hasPinnedRoute = Boolean(liveRoute.storeSlug || liveRoute.customDomainHostname);
          const currentBoundId = activeStoreIdRef.current;
          const matchingStore =
            serverData.stores.find((s) => s.id === currentBoundId) ||
            (!hasPinnedRoute && currentBoundId === 'store_aurora_01'
              ? serverData.stores.find((s) => s.id !== 'store_aurora_01') || serverData.stores[0]
              : null);
          if (matchingStore) {
            let finalProds = matchingStore.products || [];
            try {
              const idbProds = await LargeCatalogStorage.getStoreProducts(matchingStore.id);
              if (Array.isArray(idbProds) && idbProds.length > finalProds.length) {
                finalProds = idbProds;
              }
            } catch {}

            // Re-verify after async IndexedDB read that the user didn't navigate/switch stores
            if (isResolvingStoreRef.current || storeSelectionSeqRef.current !== bootSeq) return;
            if (activeStoreIdRef.current !== currentBoundId) return;

            const mergedStore = { ...matchingStore, products: finalProds };
            activeStoreIdRef.current = matchingStore.id;
            setActiveStore(mergedStore);
            setSettings(mergedStore.settings);
            setProducts(finalProds);
            setOrders(mergedStore.orders || []);
            setPolicies(mergedStore.policies || []);
            StoreStorage.hydrateStore({
              storeId: mergedStore.id,
              replaceOrders: currentBoundId !== matchingStore.id,
              settings: mergedStore.settings,
              products: finalProds,
              orders: mergedStore.orders || [],
              policies: mergedStore.policies || [],
            });
          }
        }
      })
      .catch(() => {});

    // Asynchronously check LargeCatalogStorage (IndexedDB) for the bound store's products on boot/refresh
    if (!isPlaceholderForUnresolvedRoute && bootStoreId) {
      LargeCatalogStorage.getStoreProducts(bootStoreId)
        .then((idbProds) => {
          // Strict guard: only apply if the UI is STILL bound to bootStoreId and no newer selection occurred
          if (
            isResolvingStoreRef.current ||
            storeSelectionSeqRef.current !== bootSeq ||
            activeStoreIdRef.current !== bootStoreId
          ) {
            return;
          }
          if (Array.isArray(idbProds) && idbProds.length > 0) {
            // CRITICAL: Promote full IndexedDB catalog into StoreManager's in-memory cache FIRST
            // so StoreStorage.saveProducts -> handleDbSync / syncCachedOrders never snap back to a 50-item localStorage slice.
            StoreManager.hydrateStoreProductsInMemory(bootStoreId, idbProds);
            setProducts((curr) => {
              if (activeStoreIdRef.current !== bootStoreId) return curr;
              return idbProds.length > curr.length ? idbProds : curr;
            });
            setActiveStore((prev) =>
              prev.id === bootStoreId && idbProds.length > (prev.products?.length || 0)
                ? { ...prev, products: idbProds }
                : prev
            );
            if (idbProds.length > (activeStore.products?.length || 0)) {
              StoreStorage.saveProducts(idbProds, bootStoreId);
            }
          }

          // Self-heal: if this real store is STILL truncated (e.g. localStorage & IndexedDB only hold 50 items)
          // and no explicit URL route already kicked off fetchStoreFromFirestore, fetch the full catalog from Firestore.
          const latestBound = StoreManager.getStoreById(bootStoreId);
          const stillTruncated =
            StoreManager.isStoreCatalogTruncated(latestBound || activeStore) ||
            ((latestBound?.products?.length || 0) === 50 && !hasInitialExplicitStoreRoute);
          if (stillTruncated && !hasInitialExplicitStoreRoute && bootStoreId !== 'store_aurora_01') {
            StoreManager.fetchStoreFromFirestore(bootStoreId)
              .then((freshStore) => {
                if (
                  !freshStore ||
                  isResolvingStoreRef.current ||
                  storeSelectionSeqRef.current !== bootSeq ||
                  activeStoreIdRef.current !== bootStoreId
                ) {
                  return;
                }
                if (freshStore.products && freshStore.products.length > 0) {
                  setActiveStore((prev) => (prev.id === bootStoreId ? freshStore : prev));
                  setSettings(freshStore.settings);
                  setProducts(freshStore.products);
                  setPolicies(freshStore.policies || []);
                  if (freshStore.orders && freshStore.orders.length > 0) {
                    setOrders(freshStore.orders);
                  }
                  StoreStorage.hydrateStore({
                    storeId: freshStore.id,
                    settings: freshStore.settings,
                    products: freshStore.products,
                    orders: freshStore.orders || [],
                    policies: freshStore.policies || [],
                  });
                }
              })
              .catch(() => {});
          }
        })
        .catch(() => {});
    }
  }, []);

  // Listen to local storage & cross-tab sync events
  useEffect(() => {
    const handleDbSync = (evt?: Event) => {
      if (isResolvingStoreRef.current) return;
      const eventStoreId =
        (evt as CustomEvent<{ storeId?: string }> | undefined)?.detail?.storeId ||
        StoreStorage.getActiveStoreId();
      // Ignore storage snapshots that belong to a different store (prevents demo/other store flash)
      if (eventStoreId && eventStoreId !== activeStoreIdRef.current) return;
      const bound = StoreManager.getStoreById(activeStoreIdRef.current);
      if (bound && StoreManager.getActiveStore().id !== bound.id) return;
      if (bound) {
        const boundIsTruncated = StoreManager.isStoreCatalogTruncated(bound);
        setSettings(bound.settings || StoreStorage.getSettings());
        setProducts((prev) =>
          boundIsTruncated && prev.length > (bound.products?.length || 0)
            ? prev
            : bound.products || []
        );
        setOrders(bound.orders || []);
        setPolicies(bound.policies || []);
      } else if (StoreStorage.getActiveStoreId() === activeStoreIdRef.current) {
        setSettings(StoreStorage.getSettings());
        setProducts(StoreStorage.getProducts());
        setOrders(StoreStorage.getOrders());
        setPolicies(StoreStorage.getPolicies());
      }
    };

    const handleAuthChange = () => {
      setCurrentUser((prev) => {
        const next = AuthService.getCurrentUser();
        if (!next) return null;
        if (prev && prev.id === next.id && prev.role === 'platform_owner' && !next.role) {
          return { ...next, role: 'platform_owner' };
        }
        return next;
      });
    };

    const handleStoresChange = () => {
      const stores = StoreManager.getAllStores();
      setAllStores(stores);
      if (isResolvingStoreRef.current) return;
      // Stay strictly on the store the UI is bound to (never fall back to StoreManager.getActiveStore())
      const curr = StoreManager.getStoreById(activeStoreIdRef.current);
      if (curr) {
        const currIsTruncated = StoreManager.isStoreCatalogTruncated(curr);
        setActiveStore((prev) =>
          prev.id === curr.id &&
          currIsTruncated &&
          (prev.products?.length || 0) > (curr.products?.length || 0)
            ? { ...curr, products: prev.products }
            : curr
        );
        setSettings(curr.settings || StoreStorage.getSettings());
        setProducts((prev) =>
          currIsTruncated && prev.length > (curr.products?.length || 0)
            ? prev
            : curr.products || []
        );
        setOrders(curr.orders || []);
        setPolicies(curr.policies || []);
      }
    };

    const unsubscribeFb = onFirebaseAuthStateChanged((fbUser) => {
      setFbAuthUid(fbUser ? fbUser.uid : null);
      if (fbUser) {
        const existingStored = AuthService.getCurrentUser();
        const preservedRole =
          existingStored?.id === fbUser.uid && existingStored.role === 'platform_owner'
            ? ('platform_owner' as const)
            : undefined;
        const merchant: MerchantUser = {
          id: fbUser.uid,
          name: fbUser.displayName || fbUser.email?.split('@')[0] || 'تاجر',
          email: fbUser.email || '',
          avatarUrl: fbUser.photoURL || undefined,
          createdAt: existingStored?.id === fbUser.uid && existingStored.createdAt
            ? existingStored.createdAt
            : new Date().toISOString(),
          ...(preservedRole ? { role: preservedRole } : {}),
        };
        AuthService.setCurrentUser(merchant);
        setCurrentUser((prev) =>
          prev && prev.id === merchant.id && prev.role === 'platform_owner'
            ? { ...merchant, role: 'platform_owner' }
            : merchant
        );

        const promoteToPlatformOwner = () => {
          const latest = AuthService.getCurrentUser();
          const base = latest && latest.id === fbUser.uid ? latest : merchant;
          if (base.role === 'platform_owner') {
            setCurrentUser((prev) =>
              prev && prev.id === fbUser.uid && prev.role === 'platform_owner'
                ? prev
                : { ...base, role: 'platform_owner' }
            );
            return;
          }
          const ownerUser: MerchantUser = { ...base, role: 'platform_owner' };
          AuthService.setCurrentUser(ownerUser);
          setCurrentUser(ownerUser);
        };

        // Fast local ID-token custom claim check (restores role immediately on fresh browser)
        if (preservedRole !== 'platform_owner' && typeof fbUser.getIdTokenResult === 'function') {
          fbUser.getIdTokenResult().then((tokenResult) => {
            if (tokenResult?.claims?.role === 'platform_owner') {
              promoteToPlatformOwner();
            }
          }).catch(() => {});
        }

        // Server-verified Platform Owner check (strictly invisible to merchants & shoppers)
        CaptainService.verifyPlatformOwnerStatus().then((isOwner) => {
          if (isOwner) {
            promoteToPlatformOwner();
          }
        }).catch(() => {});

        // Claim any onboarding guest stores created before login
        StoreManager.claimGuestStores(fbUser.uid);

        // Fetch any cloud stores created by this merchant WITHOUT hijacking an explicit `?store=` / `/s/` / custom-domain storefront
        const routeAtAuth = parseStoreRouteFromLocation();
        const hasPinnedStorefrontAtAuth = Boolean(
          routeAtAuth.storeSlug || routeAtAuth.customDomainHostname
        );
        StoreManager.fetchUserStoresFromFirestore(fbUser.uid, {
          preserveActiveStore: hasPinnedStorefrontAtAuth,
          skipLargeSubcollectionHydration: hasPinnedStorefrontAtAuth,
        })
          .then((stores) => {
            setAllStores(StoreManager.getAllStores());
            // Re-check live URL in case navigation occurred while Firestore fetch was in flight
            const liveRoute = parseStoreRouteFromLocation();
            if (liveRoute.storeSlug || liveRoute.customDomainHostname || isResolvingStoreRef.current) {
              return;
            }
            if (stores.length > 0) {
              const currentActive =
                StoreManager.getStoreById(activeStoreIdRef.current) || StoreManager.getActiveStore();
              if (currentActive.ownerId !== fbUser.uid || currentActive.id === 'store_aurora_01') {
                handleSelectStore(stores[0].id);
              }
            }
          })
          .catch(console.warn);
      }
    });

    window.addEventListener('storelink_db_updated', handleDbSync);
    window.addEventListener('storelink_auth_changed', handleAuthChange);
    window.addEventListener('storelink_stores_changed', handleStoresChange);

    return () => {
      unsubscribeFb();
      window.removeEventListener('storelink_db_updated', handleDbSync);
      window.removeEventListener('storelink_auth_changed', handleAuthChange);
      window.removeEventListener('storelink_stores_changed', handleStoresChange);
    };
  }, []);

  // Real-time Orders Subscription for Store Owners
  useEffect(() => {
    if (isResolvingStore || !activeStore.id || activeStore.id === 'store_aurora_01') return;

    // ONLY subscribe and alert if a real merchant is logged in on this device and NOT in shopper preview!
    if (!currentUser || !fbAuthUid || isShopperPreviewOnly) return;
    const isOwner = Boolean(
      activeStore.ownerId === currentUser.id ||
      activeStore.ownerId === fbAuthUid ||
      activeStore.ownerId === 'merchant_user' ||
      activeStore.ownerId === 'guest'
    );
    if (!isOwner) return;

    const subscribedStoreId = activeStore.id;
    let cancelled = false;
    const unsubscribeOrders = StoreManager.subscribeToStoreOrders(
      subscribedStoreId,
      (liveOrders, _newCount, newOrders) => {
        if (cancelled || activeStoreIdRef.current !== subscribedStoreId) return;
        if (Array.isArray(liveOrders) && liveOrders.length > 0) {
          // Update StoreManager cache before StoreStorage so handleDbSync never overwrites live orders with stale cache
          StoreManager.syncCachedOrders(subscribedStoreId, liveOrders);
          setActiveStore((prev) =>
            prev.id === subscribedStoreId ? { ...prev, orders: liveOrders } : prev
          );
          setOrders(liveOrders);
          StoreStorage.saveOrders(liveOrders, subscribedStoreId);
        }
        // Merchant-device alerts (toast/chime/desktop) for orders that arrived after the listener started
        (newOrders || []).forEach((o) => NotificationHub.alertMerchantLocally(o, settingsRef.current));
      }
    );

    return () => {
      cancelled = true;
      if (unsubscribeOrders) unsubscribeOrders();
    };
  }, [currentUser, fbAuthUid, isStoreOwner, isShopperPreviewOnly, isResolvingStore, activeStore.id, activeStore.ownerId]);

  // Inject custom typography and brand colors whenever settings.brandTheme changes
  useEffect(() => {
    if (settings.brandTheme) {
      injectBrandThemeStyles(settings.brandTheme);
    }
  }, [settings.brandTheme]);

  // Initialize third-party marketing tags (GA4, Facebook Pixel, TikTok, Snapchat) safely
  useEffect(() => {
    if (settings) {
      initializeMarketingPixels(settings);
    }
  }, [settings]);

  // UI View Modes:
  // - Persists dashboard/storefront view across dev reloads via sessionStorage when no explicit URL param overrides it.
  // - If `?store=<slug>` or `/s/<slug>` is present in the URL, open the customer's pure `'storefront'` directly.
  // - If visiting root `/` without `?store=`, show the SaaS platform `'landing'` page.
  const [viewMode, setViewModeState] = useState<AppViewMode>(() => {
    if (initialRoute.viewParam === 'dashboard') return 'dashboard';
    if (initialRoute.storeSlug || initialRoute.customDomainHostname || initialRoute.viewParam === 'storefront') return 'storefront';
    try {
      const savedView = sessionStorage.getItem('storelink_active_view_mode') as AppViewMode | null;
      if (savedView === 'dashboard' || savedView === 'storefront') {
        return savedView;
      }
    } catch {}
    return 'landing';
  });

  const setViewMode = (nextMode: AppViewMode) => {
    setViewModeState(nextMode);
    try {
      sessionStorage.setItem('storelink_active_view_mode', nextMode);
    } catch {}
  };
  const [devicePreview, setDevicePreview] = useState<DevicePreviewMode>('desktop');

  // Modals State
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  // Inject Dynamic SEO, Open Graph, Saudi GEO tags and JSON-LD structured data
  // Cleanly separates SaaS platform metadata from individual merchant storefronts
  useEffect(() => {
    if (viewMode === 'landing') {
      injectPlatformSEO();
      syncDynamicPwaManifest({ mode: 'landing' });
    } else if (viewMode === 'storefront' && !isResolvingStore && activeStore && settings) {
      injectStoreSEO(
        { ...activeStore, settings, products },
        { activeProduct: selectedProduct }
      );
      syncDynamicPwaManifest({
        mode: 'storefront',
        storeName: settings.storeName,
        storeSlug: activeStore.slug,
        themeColor: settings.brandTheme?.primaryColor || '#0B253F',
        customDomain: settings.customDomain,
      });
    } else if (viewMode === 'dashboard') {
      document.title = `لوحة التحكم | ${settings?.storeName || 'StoreLink'}`;
      syncDynamicPwaManifest({
        mode: 'dashboard',
        storeName: settings?.storeName,
        themeColor: '#0B253F',
      });
    }
  }, [viewMode, isResolvingStore, activeStore, settings, products, selectedProduct]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isTrackerOpen, setIsTrackerOpen] = useState(() => Boolean(initialRoute.trackOrderId));
  const [trackerInitialId, setTrackerInitialId] = useState(() => initialRoute.trackOrderId || '');
  const [isPoliciesOpen, setIsPoliciesOpen] = useState(false);
  const [isCaptainPortalOpen, setIsCaptainPortalOpen] = useState(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return (
        params.get('view') === 'captain' ||
        params.get('captain') === 'true' ||
        params.get('driver') === 'register' ||
        window.location.pathname.startsWith('/captain')
      );
    }
    return false;
  });
  const [isPlatformOwnerPortalOpen, setIsPlatformOwnerPortalOpen] = useState(false);
  const [platformOwnerInitialMode, setPlatformOwnerInitialMode] = useState<'list' | 'create'>('list');

  const openPlatformOwnerPortal = useCallback((mode: 'list' | 'create' = 'list') => {
    setPlatformOwnerInitialMode(mode);
    setIsPlatformOwnerPortalOpen(true);
  }, []);

  // Ensure Platform Owner custom-claim verification runs reliably even if currentUser
  // was hydrated from localStorage alongside an already-active Firebase Auth session.
  useEffect(() => {
    if (!currentUser || currentUser.role === 'platform_owner') return;
    const fbUser = auth.currentUser;
    if (!fbUser || (currentUser.id && fbUser.uid !== currentUser.id)) return;

    let cancelled = false;
    CaptainService.verifyPlatformOwnerStatus()
      .then((isOwner) => {
        if (cancelled || !isOwner) return;
        setCurrentUser((prev) => {
          if (!prev || prev.id !== fbUser.uid || prev.role === 'platform_owner') return prev;
          const ownerUser: MerchantUser = { ...prev, role: 'platform_owner' };
          AuthService.setCurrentUser(ownerUser);
          return ownerUser;
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, currentUser?.role]);

  // Auto-open platform owner portal on URL request ONLY if logged in as platform owner
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const isOwnerUrl =
        params.get('view') === 'platform-owner' ||
        params.get('platform_owner') === 'true' ||
        window.location.pathname.startsWith('/platform-admin');

      if (isOwnerUrl && isPlatformSuperOwner(currentUser)) {
        const requestedMode = params.get('mode') === 'create' ? 'create' : 'list';
        openPlatformOwnerPortal(requestedMode);
      }
    }
  }, [currentUser, openPlatformOwnerPortal]);
  const [isBrandStudioOpen, setIsBrandStudioOpen] = useState(false);
  const [isNewStoreWizardOpen, setIsNewStoreWizardOpen] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const justAddedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (justAddedTimerRef.current) {
        clearTimeout(justAddedTimerRef.current);
      }
    };
  }, []);
  const [lastAddedItem, setLastAddedItem] = useState<{
    product: Product;
    quantity: number;
    variant?: string;
  } | null>(null);
  const [isCartToastOpen, setIsCartToastOpen] = useState(false);
  const [quickReachTrigger, setQuickReachTrigger] = useState(0);
  const [isMobileSearchExpanded, setIsMobileSearchExpanded] = useState(false);
  const [mobileActiveTab, setMobileActiveTab] = useState<'store' | 'search' | 'tracker' | 'cart' | 'dashboard'>('store');
  const [pendingOrderIdToOpen, setPendingOrderIdToOpen] = useState<string | null>(() => initialRoute.dashboardOrderId);
  const [paymentReturnNotice, setPaymentReturnNotice] = useState<{
    type: 'verifying' | 'error';
    message: string;
    orderId?: string;
  } | null>(null);

  // Deep-link from Capacitor native push notification tap -> open exact order in merchant dashboard
  useEffect(() => {
    const handleCapacitorOpenOrder = (e: Event) => {
      const detail = (e as CustomEvent<{ orderId?: string; storeId?: string }>).detail || {};
      if (detail.storeId) {
        const matched = StoreManager.getStoreById(detail.storeId) || StoreManager.getStoreBySlug(detail.storeId);
        if (matched) {
          handleSelectStore(matched.id);
        }
      }
      setViewMode('dashboard');
      if (detail.orderId) {
        setPendingOrderIdToOpen(detail.orderId);
      }
    };
    window.addEventListener('capacitor-open-order', handleCapacitorOpenOrder);
    return () => window.removeEventListener('capacitor-open-order', handleCapacitorOpenOrder);
  }, []);

  // Wire Capacitor Android hardware back button to dismiss active modals/drawers in LIFO order
  useEffect(() => {
    const handleCapacitorBack = (e: Event) => {
      if (isPlatformOwnerPortalOpen) {
        e.preventDefault();
        setIsPlatformOwnerPortalOpen(false);
      } else if (isCaptainPortalOpen) {
        e.preventDefault();
        setIsCaptainPortalOpen(false);
      } else if (isNewStoreWizardOpen) {
        e.preventDefault();
        setIsNewStoreWizardOpen(false);
      } else if (isBrandStudioOpen) {
        e.preventDefault();
        setIsBrandStudioOpen(false);
      } else if (isAuthModalOpen) {
        e.preventDefault();
        setIsAuthModalOpen(false);
      } else if (isPoliciesOpen) {
        e.preventDefault();
        setIsPoliciesOpen(false);
      } else if (isTrackerOpen) {
        e.preventDefault();
        setIsTrackerOpen(false);
        setTrackerInitialId('');
      } else if (completedOrder) {
        e.preventDefault();
        setCompletedOrder(null);
      } else if (isCheckoutOpen) {
        e.preventDefault();
        setIsCheckoutOpen(false);
      } else if (isCartOpen) {
        e.preventDefault();
        setIsCartOpen(false);
      } else if (selectedProduct) {
        e.preventDefault();
        setSelectedProduct(null);
      } else if (isMobileSearchExpanded) {
        e.preventDefault();
        setIsMobileSearchExpanded(false);
        setMobileActiveTab('store');
      }
    };
    window.addEventListener('capacitor-back-button', handleCapacitorBack);
    return () => window.removeEventListener('capacitor-back-button', handleCapacitorBack);
  }, [
    isPlatformOwnerPortalOpen,
    isCaptainPortalOpen,
    isNewStoreWizardOpen,
    isBrandStudioOpen,
    isAuthModalOpen,
    isPoliciesOpen,
    isTrackerOpen,
    completedOrder,
    isCheckoutOpen,
    isCartOpen,
    selectedProduct,
    isMobileSearchExpanded,
  ]);

  const handleSelectStore = (
    storeId: string,
    options?: { preserveFilters?: boolean; syncUrl?: boolean; requestSeq?: number }
  ) => {
    const store = StoreManager.getStoreById(storeId);
    const selectionSeq = options?.requestSeq ?? ++storeSelectionSeqRef.current;
    const previousStoreId = activeStoreIdRef.current;
    if (store) {
      activeStoreIdRef.current = store.id;
    }
    StoreManager.setActiveStoreId(storeId);
    if (store) {
      const isSwitchingStore = previousStoreId !== store.id;
      const canReuseStorageOrders =
        !isSwitchingStore && StoreStorage.getActiveStoreId() === store.id;
      const resolvedOrders = store.orders?.length
        ? store.orders
        : canReuseStorageOrders
          ? StoreStorage.getOrders()
          : [];
      const initialProducts = store.products || [];

      setActiveStore({
        ...store,
        orders: resolvedOrders,
      });
      setSettings(store.settings);
      setProducts(initialProducts);
      setOrders(resolvedOrders);
      setPolicies(store.policies || []);
      if (isSwitchingStore && !options?.preserveFilters) {
        setActiveCategory('all');
        setSearchQuery('');
      }
      StoreStorage.hydrateStore({
        storeId: store.id,
        replaceOrders: isSwitchingStore,
        settings: store.settings,
        products: initialProducts,
        orders: resolvedOrders,
        policies: store.policies || [],
      });

      if (options?.syncUrl && typeof window !== 'undefined' && store.slug) {
        try {
          const url = new URL(window.location.href);
          if (url.searchParams.has('store')) {
            url.searchParams.set('store', store.slug);
            url.searchParams.delete('product');
            window.history.replaceState({}, '', url.toString());
          }
        } catch {}
      }

      // If this store's catalog was truncated in localStorage (e.g. >150 items stored as 50-item slice),
      // hydrate the full store-scoped catalog from IndexedDB (and Firestore if still truncated) with strict sequence guards.
      if (initialProducts.length <= 50 || StoreManager.isStoreCatalogTruncated(store)) {
        const targetStoreId = store.id;
        LargeCatalogStorage.getStoreProducts(targetStoreId)
          .then((idbProds) => {
            if (
              storeSelectionSeqRef.current !== selectionSeq ||
              activeStoreIdRef.current !== targetStoreId
            ) {
              return;
            }
            if (Array.isArray(idbProds) && idbProds.length > initialProducts.length) {
              // Promote into StoreManager memory cache FIRST so StoreStorage.saveProducts -> handleDbSync sees the full list
              StoreManager.hydrateStoreProductsInMemory(targetStoreId, idbProds);
              setProducts((curr) =>
                activeStoreIdRef.current === targetStoreId && idbProds.length > curr.length
                  ? idbProds
                  : curr
              );
              setActiveStore((prev) =>
                prev.id === targetStoreId && idbProds.length > (prev.products?.length || 0)
                  ? { ...prev, products: idbProds }
                  : prev
              );
              StoreStorage.saveProducts(idbProds, targetStoreId);
            }

            // If still truncated after IndexedDB check and caller isn't already running resolveStoreFromUrl's cloud fetch,
            // self-heal the full catalog from Firestore.
            const latestTarget = StoreManager.getStoreById(targetStoreId);
            if (
              !options?.requestSeq &&
              targetStoreId !== 'store_aurora_01' &&
              (StoreManager.isStoreCatalogTruncated(latestTarget || store) ||
                (latestTarget?.products?.length || 0) === 50)
            ) {
              StoreManager.fetchStoreFromFirestore(targetStoreId)
                .then((freshStore) => {
                  if (
                    !freshStore ||
                    storeSelectionSeqRef.current !== selectionSeq ||
                    activeStoreIdRef.current !== targetStoreId
                  ) {
                    return;
                  }
                  if (freshStore.products && freshStore.products.length > 0) {
                    setActiveStore((prev) => (prev.id === targetStoreId ? freshStore : prev));
                    setSettings(freshStore.settings);
                    setProducts(freshStore.products);
                    setPolicies(freshStore.policies || []);
                    if (freshStore.orders && freshStore.orders.length > 0) {
                      setOrders(freshStore.orders);
                    }
                    StoreStorage.hydrateStore({
                      storeId: freshStore.id,
                      settings: freshStore.settings,
                      products: freshStore.products,
                      orders: freshStore.orders || [],
                      policies: freshStore.policies || [],
                    });
                  }
                })
                .catch(() => {});
            }
          })
          .catch(() => {});
      }
    }
  };

  // Handle URL parameters: ?store=<slug_or_id>&product=<product_id> or /s/<slug> or ?track=<order_id>
  useEffect(() => {
    let isDisposed = false;

    const resolveStoreFromUrl = async () => {
      let requestSeq = storeSelectionSeqRef.current;
      const isStale = () => isDisposed || storeSelectionSeqRef.current !== requestSeq;

      try {
        const route = parseStoreRouteFromLocation();
        const {
          storeSlug,
          productId,
          trackOrderId,
          dashboardOrderId,
          payCallback,
          paylinkCallback,
          paylinkCancel,
          callbackOrderId,
          paymentId,
          transactionNo,
          viewParam,
          driverOrderId,
          customDomainHostname,
        } = route;

        if (storeSlug || customDomainHostname) {
          requestSeq = ++storeSelectionSeqRef.current;
        }

        setActiveDriverOrderId(driverOrderId);

        if (dashboardOrderId) {
          setPendingOrderIdToOpen(dashboardOrderId);
        }

        if (trackOrderId) {
          setTrackerInitialId(trackOrderId);
          setIsTrackerOpen(true);
        } else {
          setIsTrackerOpen(false);
        }

        // Handle mobile 3DS / Paylink return callbacks cleanly
        if (paylinkCancel || payCallback || paylinkCallback) {
          const cleanReturnUrl = () => {
            try {
              const url = new URL(window.location.href);
              ['pay_callback', 'paylink_callback', 'paylink_cancel', 'id', 'transactionNo', 'order', 'status', 'message'].forEach((k) =>
                url.searchParams.delete(k)
              );
              window.history.replaceState({}, '', url.toString());
            } catch {}
          };

          if (paylinkCancel) {
            setPaymentReturnNotice({
              type: 'error',
              message: 'تم إلغاء عملية الدفع قبل إتمامها. يمكنك إعادة المحاولة من السلة أو متابعة الطلب.',
              orderId: callbackOrderId || undefined,
            });
            cleanReturnUrl();
          } else if (callbackOrderId) {
            setPaymentReturnNotice({
              type: 'verifying',
              message: 'جاري التحقق من حالة الدفع الإلكتروني وتأكيد طلبك...',
              orderId: callbackOrderId,
            });
            const resolvedStoreKey = storeSlug || activeStoreIdRef.current || 'store_aurora_01';
            (async () => {
              try {
                let verifiedOrder: Order | null = null;
                if (payCallback && paymentId) {
                  const res = await fetch(apiUrl('/api/verifyPayment'), {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                    body: JSON.stringify({
                      storeId: resolvedStoreKey,
                      orderId: callbackOrderId,
                      paymentId,
                    }),
                  });
                  const ct = res.headers.get('content-type') || '';
                  if (res.ok && ct.includes('application/json')) {
                    const data = await res.json();
                    if (data.success && data.status === 'Paid') {
                      const existing = await StoreManager.lookupOrderById(resolvedStoreKey, callbackOrderId);
                      if (existing) {
                        verifiedOrder = {
                          ...existing,
                          status: 'Paid',
                          paymentStatus: 'paid',
                          paymentId,
                          paidAt: new Date().toISOString(),
                        };
                      }
                    }
                  }
                } else if (paylinkCallback && transactionNo) {
                  const res = await fetch(apiUrl('/api/verifyPaylinkPayment'), {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                    body: JSON.stringify({
                      storeId: resolvedStoreKey,
                      orderId: callbackOrderId,
                      transactionNo,
                    }),
                  });
                  const ct = res.headers.get('content-type') || '';
                  if (res.ok && ct.includes('application/json')) {
                    const data = await res.json();
                    if (data.success && data.status === 'Paid') {
                      verifiedOrder = data.updatedOrder || (await StoreManager.lookupOrderById(resolvedStoreKey, callbackOrderId));
                    }
                  }
                }

                // Fallback: webhook may have already marked the order Paid in Firestore
                if (!verifiedOrder) {
                  const lookedUp = await StoreManager.lookupOrderById(resolvedStoreKey, callbackOrderId);
                  if (lookedUp && (lookedUp.status === 'Paid' || lookedUp.paymentStatus === 'paid')) {
                    verifiedOrder = lookedUp;
                  }
                }

                if (verifiedOrder) {
                  await StoreManager.updateOrderInStore(resolvedStoreKey, verifiedOrder);
                  setCart([]);
                  setAppliedPromo(null);
                  setIsCheckoutOpen(false);
                  setIsCartOpen(false);
                  setPaymentReturnNotice(null);
                  setCompletedOrder(verifiedOrder);
                } else {
                  setPaymentReturnNotice({
                    type: 'error',
                    message: 'لم يتم تأكيد الدفع بعد. يمكنك متابعة الطلب وإعادة محاولة الدفع من هنا.',
                    orderId: callbackOrderId,
                  });
                }
              } catch {
                setPaymentReturnNotice({
                  type: 'error',
                  message: 'تعذر التحقق التلقائي من الدفع. يرجى فتح تتبع الطلب للتحقق أو إعادة المحاولة.',
                  orderId: callbackOrderId,
                });
              } finally {
                cleanReturnUrl();
              }
            })();
          }
        }

        let targetSlugOrId = storeSlug;
        if (!targetSlugOrId && customDomainHostname) {
          const domainMatch =
            StoreManager.getStoreByCustomDomain(customDomainHostname) ||
            (await StoreManager.fetchStoreByCustomDomainFromFirestore(customDomainHostname));
          if (isStale()) return;
          if (domainMatch) {
            targetSlugOrId = domainMatch.slug || domainMatch.id;
          }
        }

        if (viewParam === 'dashboard') {
          setViewMode('dashboard');
        } else if (targetSlugOrId || viewParam === 'storefront') {
          setViewMode('storefront');
        } else if (viewParam === 'landing') {
          setViewMode('landing');
        }

        if (!productId) {
          setSelectedProduct(null);
        }

        if (!targetSlugOrId) return;

        // Helper to apply Phase-2 background subcollection catalog hydration (e.g. 2,870 -> 4,486 items)
        const applyFullSubcollectionStore = (fullStore: StoreInstance) => {
          if (isStale() || activeStoreIdRef.current !== fullStore.id) return;
          const nextProds = fullStore.products || [];
          if (nextProds.length === 0) return;
          setActiveStore((prev) =>
            prev.id === fullStore.id && nextProds.length >= (prev.products?.length || 0)
              ? { ...fullStore, products: nextProds, orders: prev.orders?.length ? prev.orders : fullStore.orders || [] }
              : prev
          );
          setProducts((prev) => (nextProds.length >= prev.length ? nextProds : prev));
          StoreStorage.saveProducts(nextProds, fullStore.id);
          if (productId) {
            const freshP = nextProds.find((item) => item.id === productId);
            if (freshP) setSelectedProduct(freshP);
          }
        };

        // 1. Check local cache for instant render
        const localMatch =
          StoreManager.getStoreBySlug(targetSlugOrId) || StoreManager.getStoreById(targetSlugOrId);

        if (localMatch) {
          isResolvingStoreRef.current = false;
          setIsResolvingStore(false);
          setStoreNotFound(false);
          handleSelectStore(localMatch.id, { requestSeq });
          setViewMode('storefront');
          if (productId) {
            const p = (localMatch.products || []).find((item) => item.id === productId);
            if (p) setSelectedProduct(p);
          }
          // Refresh catalog from Cloud Firestore in background so returning shoppers get latest prices/products.
          // Strictly guarded by `isStale()` so slow responses from a previous tenant NEVER overwrite a newer store.
          StoreManager.fetchStoreFromFirestore(targetSlugOrId, {
            onSubcollectionProducts: applyFullSubcollectionStore,
          })
            .then((freshStore) => {
              if (isStale() || !freshStore) return;
              const switchedToAuthoritativeStore = freshStore.id !== localMatch.id;

              if (switchedToAuthoritativeStore) {
                // Cloud `/slugs/{slug}` resolved to a different authoritative store ID than the stale local entry:
                // replace cleanly without mixing products or orders from the wrong local store.
                const nextProds = freshStore.products || [];
                const nextOrders = freshStore.orders || [];
                activeStoreIdRef.current = freshStore.id;
                StoreManager.setActiveStoreId(freshStore.id);
                setActiveStore({ ...freshStore, products: nextProds, orders: nextOrders });
                setSettings(freshStore.settings);
                setProducts(nextProds);
                setOrders(nextOrders);
                setPolicies(freshStore.policies || []);
                setActiveCategory('all');
                setSearchQuery('');
                StoreStorage.hydrateStore({
                  storeId: freshStore.id,
                  replaceOrders: true,
                  settings: freshStore.settings,
                  products: nextProds,
                  orders: nextOrders,
                  policies: freshStore.policies || [],
                });
              } else {
                if (activeStoreIdRef.current !== freshStore.id) return;
                const latestLocal = StoreManager.getStoreById(freshStore.id) || localMatch;
                const localProds = latestLocal.products || [];
                const freshProds = freshStore.products || [];
                // CRITICAL SAFEGUARD: Do not replace a large local/disk catalog with a smaller slice for the SAME store
                let resolvedProds = freshProds.length >= localProds.length && freshProds.length > 0 ? freshProds : localProds;
                if (
                  freshProds.length < localProds.length &&
                  localProds.length > 0 &&
                  !StoreManager.isStoreCatalogTruncated(freshStore)
                ) {
                  resolvedProds = localProds;
                  if (auth.currentUser && (latestLocal.ownerId === auth.currentUser.uid || latestLocal.ownerId === 'guest')) {
                    StoreManager.syncStoreToFirestore({ ...latestLocal, products: localProds }).catch(console.warn);
                  }
                }
                setActiveStore((prev) => {
                  if (prev.id !== freshStore.id) return prev;
                  return {
                    ...freshStore,
                    products: resolvedProds,
                    orders: prev.orders?.length ? prev.orders : freshStore.orders || [],
                  };
                });
                setSettings(freshStore.settings);
                setProducts(resolvedProds);
                setPolicies(freshStore.policies || []);
                if (freshStore.orders && freshStore.orders.length > 0) {
                  setOrders(freshStore.orders);
                }
                StoreStorage.hydrateStore({
                  storeId: freshStore.id,
                  settings: freshStore.settings,
                  products: resolvedProds,
                  orders: freshStore.orders || [],
                  policies: freshStore.policies || [],
                });
              }

              if (productId) {
                const freshP = (freshStore.products || []).find((item) => item.id === productId);
                if (freshP) setSelectedProduct(freshP);
              }
            })
            .catch(() => {});
          return;
        }

        // 2. First visit on this device -> Fetch from Cloud Firestore with instant Phase-1 render + Phase-2 background overflow hydration
        isResolvingStoreRef.current = true;
        setIsResolvingStore(true);
        setStoreNotFound(false);
        const cloudStore = await StoreManager.fetchStoreFromFirestore(targetSlugOrId, {
          onSubcollectionProducts: applyFullSubcollectionStore,
        });
        if (isStale()) return;
        isResolvingStoreRef.current = false;
        setIsResolvingStore(false);

        if (cloudStore) {
          handleSelectStore(cloudStore.id, { requestSeq });
          setViewMode('storefront');
          if (productId) {
            const p = (cloudStore.products || []).find((item) => item.id === productId);
            if (p) setSelectedProduct(p);
          }
        } else {
          setStoreNotFound(true);
        }
      } catch (e) {
        if (!isStale()) {
          isResolvingStoreRef.current = false;
          setIsResolvingStore(false);
        }
        console.warn('URL routing notice:', e);
      }
    };

    resolveStoreFromUrl();
    window.addEventListener('popstate', resolveStoreFromUrl);
    return () => {
      isDisposed = true;
      window.removeEventListener('popstate', resolveStoreFromUrl);
    };
  }, []);

  // Filter & Search State
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [activeCategory, setActiveCategory] = useState('all');

  // Store-Scoped Cart State (Prevents cart items from Store A leaking into Store B)
  const cartStorageKey = `storelink_cart_${activeStore.id}`;
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(`storelink_cart_${activeStore.id}`);
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.filter((item) => item && item.product && typeof item.product === 'object' && item.product.id);
      }
      return [];
    } catch {
      return [];
    }
  });
  const [appliedPromo, setAppliedPromo] = useState<PromoCode | null>(null);
  const [orderNotes, setOrderNotes] = useState('');

  // Reload store-scoped cart when switching activeStore.id
  useEffect(() => {
    try {
      const saved = localStorage.getItem(`storelink_cart_${activeStore.id}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setCart(parsed.filter((item) => item && item.product && typeof item.product === 'object' && item.product.id));
        } else {
          setCart([]);
        }
      } else {
        setCart([]);
      }
      setAppliedPromo(null);
    } catch {
      setCart([]);
    }
  }, [activeStore.id]);

  // Persist cart to store-scoped localStorage key
  useEffect(() => {
    safeSetLocalStorage(cartStorageKey, JSON.stringify(cart));
  }, [cart, cartStorageKey]);

  // Single-pass derived Category Lists & Counts (avoids iterating 5,000+ products twice)
  const { categories, categoryCounts } = useMemo(() => {
    const counts: Record<string, number> = { all: products.length };
    const cats: string[] = [];
    for (let i = 0; i < products.length; i++) {
      const cat = products[i].category;
      if (cat) {
        if (counts[cat] === undefined) {
          cats.push(cat);
          counts[cat] = 1;
        } else {
          counts[cat] += 1;
        }
      }
    }
    return { categories: cats, categoryCounts: counts };
  }, [products]);

  // Pre-compute normalized search index per product so keystrokes don't re-run Arabic regexes on every item
  const productSearchIndex = useMemo(() => {
    const indexMap = new Map<string, string>();
    for (const p of products) {
      indexMap.set(
        p.id,
        buildSearchIndex([
          p.name,
          p.category,
          p.description,
          p.fabricComposition,
          p.colorName,
          ...(p.variants || []),
        ])
      );
    }
    return indexMap;
  }, [products]);

  // Filtered Products using Arabic diacritic-tolerant fuzzy normalization
  const filteredProducts = useMemo(() => {
    const queryTokens = normalizeSearchTokens(deferredSearchQuery);
    return products.filter((p) => {
      if (activeCategory !== 'all' && p.category !== activeCategory) {
        return false;
      }
      if (queryTokens.length > 0) {
        const indexText = productSearchIndex.get(p.id) || '';
        if (!matchesNormalizedSearch(queryTokens, indexText)) return false;
      }
      return true;
    });
  }, [products, productSearchIndex, activeCategory, deferredSearchQuery]);

  // Cart Calculations
  const cartCount = useMemo(() => {
    return (cart || []).reduce((acc, item) => acc + (Number(item?.quantity) || 0), 0);
  }, [cart]);

  const cartTotal = useMemo(() => {
    return (cart || []).reduce((acc, item) => {
      if (!item?.product) return acc;
      const hasSale =
        typeof item.product.salePrice === 'number' &&
        item.product.salePrice > 0 &&
        item.product.salePrice < item.product.price;
      const price = (hasSale && typeof item.product.salePrice === 'number') ? item.product.salePrice : (item.product.price || 0);
      return acc + price * (Number(item.quantity) || 1);
    }, 0);
  }, [cart]);

  const isStoreClosed = Boolean(settings?.isStoreClosed);
  const storeClosedBannerText =
    settings?.storeClosedMessage?.trim() || 'المتجر مغلق حالياً ولا يستقبل طلبات جديدة';

  // Cart handlers
  const handleAddToCart = useCallback((
    product: Product,
    variant: string,
    quantity: number,
    replaceExisting = false,
    showToast = true
  ) => {
    if (isStoreClosed) return;
    const cleanVariant = (!variant || variant === 'الخيار الافتراضي') ? '' : variant;
    setCart((prev) => {
      const existingIdx = prev.findIndex((item) => {
        const itemVar = (!item.selectedVariant || item.selectedVariant === 'الخيار الافتراضي') ? '' : item.selectedVariant;
        return item.product.id === product.id && itemVar === cleanVariant;
      });
      const maxAllowed =
        product.stockQuantity !== undefined && product.stockQuantity > 0
          ? product.stockQuantity
          : 99;
      if (existingIdx >= 0) {
        const updated = [...prev];
        const nextQty = replaceExisting
          ? quantity
          : updated[existingIdx].quantity + quantity;
        updated[existingIdx] = {
          ...updated[existingIdx],
          selectedVariant: cleanVariant,
          quantity: Math.round(Math.min(maxAllowed, nextQty) * 1000) / 1000,
        };
        return updated;
      }
      return [...prev, { product, selectedVariant: cleanVariant, quantity: Math.round(Math.min(maxAllowed, quantity) * 1000) / 1000 }];
    });

    if (showToast) {
      setLastAddedItem({ product, quantity, variant: cleanVariant });
      setIsCartToastOpen(true);
    }
  }, [isStoreClosed]);

  // Smart Quick Add: If product has multiple variants or is sold by weight/fraction, open ProductModal so buyer picks their option
  const handleQuickAdd = useCallback((product: Product, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!product.inStock || isStoreClosed) return;
    const realVariants = (product.variants || []).filter((v) => v && v !== 'الخيار الافتراضي');
    const unitMeta = getProductUnitMeta(product.unit);
    const isFractional = Boolean(unitMeta?.allowDecimal || ['kg', 'meter', 'liter', 'tola'].includes(product.unit || ''));
    const hasFractionalStep = (product.quantityStep !== undefined && product.quantityStep < 1) || (product.minQuantity !== undefined && product.minQuantity < 1);

    // If product has multiple variants or is fractional (e.g. nuts by kg, perfumes by tola), open modal for precision choice
    if (realVariants.length > 1 || isFractional || hasFractionalStep) {
      setSelectedProduct(product);
      return;
    }

    const defaultVariant = realVariants.length > 0 ? realVariants[0] : '';
    const initialQty = product.minQuantity && product.minQuantity > 0 ? product.minQuantity : 1;
    handleAddToCart(product, defaultVariant, initialQty, false, true);
    setJustAddedId(product.id);
    if (justAddedTimerRef.current) {
      clearTimeout(justAddedTimerRef.current);
    }
    justAddedTimerRef.current = setTimeout(() => {
      setJustAddedId(null);
      justAddedTimerRef.current = null;
    }, 1200);
  }, [isStoreClosed, handleAddToCart]);

  const handleResetFilters = useCallback(() => {
    setActiveCategory('all');
    setSearchQuery('');
  }, []);

  const handleUpdateQuantity = (index: number, newQty: number) => {
    if (newQty <= 0) {
      handleRemoveItem(index);
    } else {
      setCart((prev) => {
        if (index < 0 || index >= prev.length) return prev;
        const item = prev[index];
        const maxStock = item.product.stockQuantity;
        const rawClamped = maxStock !== undefined ? Math.min(maxStock, newQty) : newQty;
        const clampedQty = Math.round(rawClamped * 1000) / 1000;
        if (clampedQty <= 0) {
          return prev.filter((_, i) => i !== index);
        }
        const updated = [...prev];
        updated[index] = { ...item, quantity: clampedQty };
        return updated;
      });
    }
  };

  const handleRemoveItem = (index: number) => {
    setCart((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Checkout Success handler
  const handleOrderSuccess = (order: Order) => {
    StoreManager.submitOrderToStore(activeStore.id, order);
    // Re-read THIS store only; never fall back to the last-active/demo store after checkout
    const updatedStore = StoreManager.getStoreById(activeStore.id);
    if (updatedStore) {
      setOrders(updatedStore.orders || []);
      setProducts(updatedStore.products || []);
      setActiveStore(updatedStore);
    } else {
      setOrders((prev) => {
        const cleanId = order.id.toUpperCase().trim();
        const exists = prev.some((o) => o.id.toUpperCase().trim() === cleanId);
        return exists ? prev.map((o) => (o.id.toUpperCase().trim() === cleanId ? order : o)) : [order, ...prev];
      });
    }
    setAllStores(StoreManager.getAllStores());
    setCart([]);
    setAppliedPromo(null);
    setIsCheckoutOpen(false);
    setIsCartOpen(false);
    setCompletedOrder(order);
  };

  // Reorder past order items into active shopping cart
  const handleReorderOrder = (order: Order) => {
    if (!order || isStoreClosed) return;

    const itemsToAdd: { product: Product; variant: string; quantity: number }[] = [];

    if (Array.isArray(order.items) && order.items.length > 0) {
      order.items.forEach((item) => {
        const found = products.find((p) => p.id === item.productId || p.name === item.name);
        const product: Product = found || {
          id: item.productId || `prod_reorder_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          name: item.name,
          category: 'الطلبات السابقة',
          price: item.price || 0,
          variants: item.variant ? [item.variant] : [],
          imageUrl: item.imageUrl || '',
          galleryImages: [],
          description: '',
          featured: false,
          inStock: true,
          unit: (item.unit as any) || 'piece',
          unitLabel: item.unitLabel,
        };
        itemsToAdd.push({
          product,
          variant: item.variant || '',
          quantity: item.quantity > 0 ? item.quantity : 1,
        });
      });
    } else if (order.itemsSummary) {
      const parts = order.itemsSummary.split('+').map((s) => s.trim()).filter(Boolean);
      parts.forEach((part, idx) => {
        const qtyMatch = part.match(/×\s*(\d+)/) || part.match(/x\s*(\d+)/);
        const qty = qtyMatch ? parseInt(qtyMatch[1], 10) : 1;
        const cleanName = part.replace(/×\s*\d+/, '').replace(/x\s*\d+/, '').trim();
        const found = products.find((p) => cleanName.includes(p.name) || p.name.includes(cleanName));
        const product: Product = found || {
          id: `reorder_summary_${idx}_${Date.now()}`,
          name: cleanName || 'منتج من طلب سابق',
          category: 'الطلبات السابقة',
          price: Math.round(order.subtotal / Math.max(1, parts.length)),
          variants: [],
          imageUrl: '',
          galleryImages: [],
          description: '',
          featured: false,
          inStock: true,
          unit: 'piece',
        };
        itemsToAdd.push({
          product,
          variant: '',
          quantity: qty,
        });
      });
    }

    if (itemsToAdd.length === 0) return;

    itemsToAdd.forEach(({ product, variant, quantity }) => {
      handleAddToCart(product, variant, quantity, false, false);
    });

    const firstItem = itemsToAdd[0];
    setLastAddedItem({
      product: firstItem.product,
      quantity: firstItem.quantity,
      variant: firstItem.variant,
    });
    setIsTrackerOpen(false);
    setTrackerInitialId('');
    setIsCartOpen(true);
    setIsCartToastOpen(true);
  };

  const syncBrowserUrlSlug = (nextSlug: string) => {
    if (typeof window === 'undefined' || !nextSlug) return;
    try {
      const url = new URL(window.location.href);
      let changed = false;
      if (url.searchParams.has('store')) {
        if (url.searchParams.get('store') !== nextSlug) {
          url.searchParams.set('store', nextSlug);
          changed = true;
        }
      } else if (/^\/s\/[^/]+/i.test(url.pathname)) {
        const nextPath = url.pathname.replace(/^\/s\/[^/]+/i, `/s/${encodeURIComponent(nextSlug)}`);
        if (nextPath !== url.pathname) {
          url.pathname = nextPath;
          changed = true;
        }
      }
      if (changed) {
        window.history.replaceState({}, '', url.toString());
      }
    } catch {}
  };

  // Admin DB Updaters
  const handleUpdateSettings = (newSettings: StoreSettings) => {
    const targetStoreId = activeStore.id;
    const prevStoreName = (activeStore.settings?.storeName || '').trim();
    const nextStoreName = (newSettings.storeName || '').trim();
    const shouldSyncSlug =
      targetStoreId !== 'store_aurora_01' &&
      Boolean(nextStoreName) &&
      nextStoreName !== prevStoreName;

    StoreStorage.saveSettings(newSettings, targetStoreId);
    setSettings(newSettings);
    const updatedStore: StoreInstance = { ...activeStore, settings: newSettings };
    StoreManager.updateStore(updatedStore, {
      immediateSync: !shouldSyncSlug,
      skipCloudSync: shouldSyncSlug,
    });
    setActiveStore((prev) => (prev.id === targetStoreId ? { ...prev, settings: newSettings } : prev));
    setAllStores(StoreManager.getAllStores());

    if (shouldSyncSlug) {
      StoreManager.syncSlugWithStoreName(targetStoreId, nextStoreName)
        .then((res) => {
          if (res.success && res.updatedStore) {
            if (res.unchanged) {
              StoreManager.updateStore(res.updatedStore, { immediateSync: true });
            } else {
              if (activeStoreIdRef.current === targetStoreId) {
                setActiveStore((prev) =>
                  prev.id === targetStoreId ? { ...prev, slug: res.updatedStore!.slug } : prev
                );
                syncBrowserUrlSlug(res.updatedStore.slug);
              }
              setAllStores(StoreManager.getAllStores());
            }
          } else {
            const latest = StoreManager.getStoreById(targetStoreId);
            if (latest) {
              StoreManager.updateStore(latest, { immediateSync: true });
            }
          }
        })
        .catch(() => {
          const latest = StoreManager.getStoreById(targetStoreId);
          if (latest) {
            StoreManager.updateStore(latest, { immediateSync: true });
          }
        });
    }
  };

  const handleUpdateProducts = (newProducts: Product[]) => {
    const nextProducts: Product[] = Array.isArray(newProducts) ? newProducts.slice() : [];
    StoreStorage.saveProducts(nextProducts, activeStore.id);
    setProducts(nextProducts);
    setActiveStore((prev) => {
      const updatedStore: StoreInstance = { ...prev, products: nextProducts };
      StoreManager.updateStore(updatedStore, { immediateSync: true });
      return updatedStore;
    });
    setAllStores(StoreManager.getAllStores());
  };

  const handleUpdateOrders = (newOrders: Order[]) => {
    newOrders.forEach((updatedOrder) => {
      const prev = orders.find((o) => o.id === updatedOrder.id);
      if (!prev || JSON.stringify(prev) !== JSON.stringify(updatedOrder)) {
        StoreManager.updateOrderInStore(activeStore.id, updatedOrder);
      }
    });
    StoreStorage.saveOrders(newOrders, activeStore.id);
    setOrders(newOrders);
    setActiveStore((prev) => {
      const updatedStore: StoreInstance = { ...prev, orders: newOrders };
      StoreManager.updateStore(updatedStore);
      return updatedStore;
    });
    setAllStores(StoreManager.getAllStores());
  };

  const handleUpdatePolicies = (newPolicies: StorePolicy[]) => {
    StoreStorage.savePolicies(newPolicies, activeStore.id);
    setPolicies(newPolicies);
    setActiveStore((prev) => {
      const updatedStore: StoreInstance = { ...prev, policies: newPolicies };
      StoreManager.updateStore(updatedStore);
      return updatedStore;
    });
    setAllStores(StoreManager.getAllStores());
  };

  const handleUpdateStoreSlug = async (newSlug: string) => {
    const targetStoreId = activeStore.id;
    const res = await StoreManager.updateStoreSlug(targetStoreId, newSlug);
    if (res.success && res.updatedStore) {
      if (activeStoreIdRef.current === targetStoreId) {
        setActiveStore((prev) =>
          prev.id === targetStoreId ? { ...prev, slug: res.updatedStore!.slug } : prev
        );
        syncBrowserUrlSlug(res.updatedStore.slug);
      }
      setAllStores(StoreManager.getAllStores());
    }
    return res;
  };

  const handleResetDefault = () => {
    StoreStorage.resetToDefault();
    setSettings(StoreStorage.getSettings());
    setProducts(StoreStorage.getProducts());
    setOrders(StoreStorage.getOrders());
    setPolicies(StoreStorage.getPolicies());
    const updatedStore: StoreInstance = {
      ...activeStore,
      settings: StoreStorage.getSettings(),
      products: StoreStorage.getProducts(),
      orders: StoreStorage.getOrders(),
      policies: StoreStorage.getPolicies(),
    };
    StoreManager.updateStore(updatedStore);
    setActiveStore(updatedStore);
    setAllStores(StoreManager.getAllStores());
  };

  const handleClearAllProducts = () => {
    handleUpdateProducts([]);
  };

  const handleLoadDefaultProducts = () => {
    handleUpdateProducts(DEFAULT_PRODUCTS);
  };

  const handleOpenTrackerWithId = (orderId: string) => {
    setTrackerInitialId(orderId);
    setIsTrackerOpen(true);
  };

  // Wizard completion handler (respects empty vs sample catalog choice & custom slug)
  const handleWizardComplete = (
    newSettings: StoreSettings,
    initialProds?: Product[],
    customSlug?: string
  ) => {
    const newStore = StoreManager.createStore({
      storeName: newSettings.storeName,
      storeSubtitle: newSettings.storeSubtitle,
      slug: customSlug,
      businessType: newSettings.businessType,
      ownerId: auth.currentUser?.uid || currentUser?.id || 'guest',
      tagline: newSettings.tagline,
      whatsappNumber: newSettings.whatsappNumber,
      currency: newSettings.currency,
      primaryColor: newSettings.brandTheme?.primaryColor || '#0F172A',
      accentColor: newSettings.brandTheme?.accentColor || '#2563EB',
      backgroundColor: newSettings.brandTheme?.backgroundColor || '#F8FAFC',
      logoLetter: newSettings.logoLetter || 'S',
      logoUrl: newSettings.logoUrl,
      freeShippingThreshold: newSettings.freeShippingThreshold,
      standardShippingRate: newSettings.standardShippingRate,
      initialProducts: initialProds ?? [],
    });
    handleSelectStore(newStore.id);
    setIsNewStoreWizardOpen(false);
    setViewMode('dashboard');
  };

  // Auth Success handler (awaits Firestore stores before deciding whether to open Wizard or Dashboard)
  const handleAuthSuccess = async (user: MerchantUser) => {
    // Preserve verified platform_owner role so sign-in callback never wipes it in a race with onFirebaseAuthStateChanged
    const existingStored = AuthService.getCurrentUser();
    let resolvedRole =
      user.role === 'platform_owner' ||
      (existingStored?.id === user.id && existingStored.role === 'platform_owner')
        ? ('platform_owner' as const)
        : user.role;

    if (resolvedRole !== 'platform_owner' && auth.currentUser?.uid === user.id) {
      try {
        const tokenRes = await auth.currentUser.getIdTokenResult();
        if (tokenRes?.claims?.role === 'platform_owner') {
          resolvedRole = 'platform_owner';
        }
      } catch {
        // Non-fatal: async verifyPlatformOwnerStatus check below still covers bootstrap
      }
    }

    const mergedUser: MerchantUser = resolvedRole ? { ...user, role: resolvedRole } : user;
    AuthService.setCurrentUser(mergedUser);
    setCurrentUser((prev) =>
      prev && prev.id === mergedUser.id && prev.role === 'platform_owner'
        ? { ...mergedUser, role: 'platform_owner' }
        : mergedUser
    );
    setIsAuthModalOpen(false);

    if (mergedUser.role !== 'platform_owner') {
      CaptainService.verifyPlatformOwnerStatus()
        .then((isOwner) => {
          if (!isOwner) return;
          setCurrentUser((prev) => {
            if (!prev || prev.id !== mergedUser.id) return prev;
            const ownerUser: MerchantUser = { ...prev, role: 'platform_owner' };
            AuthService.setCurrentUser(ownerUser);
            return ownerUser;
          });
        })
        .catch(() => {});
    }
    const claimed = StoreManager.claimGuestStores(user.id);
    for (const s of claimed) {
      StoreManager.syncStoreToFirestore(s).catch(console.warn);
    }
    setAllStores(StoreManager.getAllStores());
    try {
      await StoreManager.fetchUserStoresFromFirestore(user.id);
    } catch (e) {
      console.warn('Error fetching user stores from firestore:', e);
    }
    const allUserStores = StoreManager.getMerchantStores(user.id);
    setAllStores(StoreManager.getAllStores());
    if (allUserStores.length > 0) {
      const currentActive = StoreManager.getActiveStore();
      const targetStore = allUserStores.find((s) => s.id === currentActive.id) || allUserStores[0];
      handleSelectStore(targetStore.id);
      setViewMode('dashboard');
    } else {
      setIsNewStoreWizardOpen(true);
    }
  };

  const brand = settings.brandTheme || MODERN_RETAIL_THEME;

  // STORE LOADING SKELETON (When resolving a cloud store on first visit)
  if (isResolvingStore) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-[#0F172A] text-white flex items-center justify-center shadow-lg mb-4 animate-pulse">
          <Loader2 className="w-7 h-7 animate-spin text-[#86EFAC]" />
        </div>
        <h2 className="text-base sm:text-lg font-bold text-stone-900">جاري تحميل المتجر...</h2>
        <p className="text-xs text-stone-500 mt-1">يرجى الانتظار لحظات لتجهيز قائمة المنتجات</p>
      </div>
    );
  }

  // STORE NOT FOUND SCREEN (When an invalid `?store=` slug is visited)
  if (storeNotFound) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md w-full bg-white rounded-3xl border border-stone-200 p-8 shadow-sm space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <Store className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-black text-stone-900">عذراً، هذا المتجر غير موجود</h2>
          <p className="text-xs text-stone-500 leading-relaxed">
            الرابط الذي قمت بزيارته غير مرتبط بأي متجر نشط حالياً. تأكد من صحة الرابط أو أنشئ متجرك الإلكتروني مجاناً.
          </p>
          <div className="pt-2 flex flex-col sm:flex-row gap-2 justify-center">
            <button
              onClick={() => {
                setStoreNotFound(false);
                window.history.replaceState({}, '', '/');
                setViewMode('landing');
              }}
              className="px-5 py-2.5 bg-[#0F172A] hover:bg-stone-800 text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              العودة للصفحة الرئيسية للمنصة
            </button>
          </div>
        </div>
      </div>
    );
  }

  // VIEW MODE 0: SAAS LANDING PAGE (Root `/` when no `?store=` is specified)
  if (viewMode === 'landing') {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#0F172A] flex items-center justify-center text-white">
            <Loader2 className="w-6 h-6 animate-spin text-[#86EFAC]" />
          </div>
        }
      >
        <SaaSLandingPage
          currentUser={currentUser}
          merchantStores={merchantStores}
          onOpenAuth={() => {
            setAuthInitialMode('login');
            setIsAuthModalOpen(true);
          }}
          onStartCreateStore={() => {
            if (!currentUser) {
              setAuthInitialMode('register');
              setIsAuthModalOpen(true);
            } else {
              setIsNewStoreWizardOpen(true);
            }
          }}
          onOpenDashboard={() => {
            if (merchantStores.length > 0) {
              handleSelectStore(merchantStores[0].id);
            }
            setViewMode('dashboard');
          }}
          onPreviewDemoStore={() => {
            setViewMode('storefront');
          }}
          onOpenCaptainPortal={() => setIsCaptainPortalOpen(true)}
        />

        {isNewStoreWizardOpen && (
          <StoreOnboardingWizard
            isOpen={isNewStoreWizardOpen}
            onClose={() => setIsNewStoreWizardOpen(false)}
            currentSettings={settings}
            onComplete={handleWizardComplete}
          />
        )}

        {isAuthModalOpen && (
          <AuthModal
            isOpen={isAuthModalOpen}
            initialMode={authInitialMode}
            onClose={() => setIsAuthModalOpen(false)}
            onSuccess={handleAuthSuccess}
          />
        )}

        {isCaptainPortalOpen && (
          <CaptainPortalModal
            isOpen={isCaptainPortalOpen}
            onClose={() => setIsCaptainPortalOpen(false)}
          />
        )}

        {isPlatformOwnerPortalOpen && isPlatformSuperOwner(currentUser) && (
          <PlatformOwnerPortalModal
            isOpen={isPlatformOwnerPortalOpen}
            onClose={() => {
              setIsPlatformOwnerPortalOpen(false);
              setPlatformOwnerInitialMode('list');
            }}
            settings={settings}
            storeSlug={activeStore.slug}
            currentUser={currentUser}
            initialMode={platformOwnerInitialMode}
          />
        )}

        <PwaInstallBanner
          appName="Quick E-Commerce"
          accentColor="#0B253F"
          hidden={
            isAuthModalOpen ||
            isNewStoreWizardOpen ||
            isCaptainPortalOpen ||
            isPlatformOwnerPortalOpen
          }
        />
      </Suspense>
    );
  }

  // Driver 1-Tap Mobile View Route (?driver=<orderId>)
  if (activeDriverOrderId) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-stone-950 text-white flex items-center justify-center p-4"><Loader2 className="w-8 h-8 animate-spin text-emerald-400" /></div>}>
        <DriverDispatchView orderId={activeDriverOrderId} storeId={initialRoute.storeSlug || activeStore.id} />
      </Suspense>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
    <div 
      className="min-h-screen flex flex-col transition-colors duration-300"
      style={{
        backgroundColor: brand.backgroundColor || '#F8FAFC',
        color: brand.primaryColor || '#0F172A',
        fontFamily: brand.fontFamily ? `'${brand.fontFamily}', sans-serif` : 'Cairo, sans-serif',
      }}
    >
      {/* Google Maps Platform Quota Exceeded Sticky Notice Banner (Localized Arabic; dev link hidden from shoppers) */}
      {isGmpQuotaExceeded && (
        <div
          role="status"
          className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm"
        >
          <span>
            تعذر تحميل الخريطة التفاعلية مؤقتاً — يمكنك إدخال عنوان التوصيل يدوياً بكل سهولة.
            {isStoreOwner && (
              <>
                {' '}
                <a
                  href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold text-amber-950 hover:text-amber-800"
                >
                  (تحديث حصة Google Maps للمتجر)
                </a>
              </>
            )}
          </span>
        </div>
      )}

      {/* Mobile 3DS / Paylink Payment Return Verification Banner */}
      {paymentReturnNotice && (
        <div
          role="status"
          className={`border-b px-4 py-2.5 text-xs sm:text-sm sticky top-0 z-50 shadow-sm ${
            paymentReturnNotice.type === 'verifying'
              ? 'bg-blue-50 border-blue-200 text-blue-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold">
              {paymentReturnNotice.type === 'verifying' && (
                <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
              )}
              <span>{paymentReturnNotice.message}</span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {paymentReturnNotice.orderId && paymentReturnNotice.type === 'error' && (
                <button
                  type="button"
                  onClick={() => {
                    setTrackerInitialId(paymentReturnNotice.orderId || '');
                    setIsTrackerOpen(true);
                    setPaymentReturnNotice(null);
                  }}
                  className="text-xs font-extrabold underline text-amber-900 hover:text-amber-700 cursor-pointer"
                >
                  متابعة الطلب #{paymentReturnNotice.orderId}
                </button>
              )}
              <button
                type="button"
                onClick={() => setPaymentReturnNotice(null)}
                className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slim Shopper Preview Exit Banner (Only shown when owner actively toggled shopper preview) */}
      {isStoreOwner && isShopperPreviewOnly && (
        <div
          data-testid="shopper-preview-banner"
          className="bg-slate-950 text-slate-100 text-xs border-b border-white/10 z-50"
        >
          <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 h-11 flex items-center justify-between gap-3">
            <span className="font-medium text-slate-200 truncate">
              معاينة المتجر كمتسوق
            </span>
            <button
              type="button"
              onClick={() => setIsShopperPreviewOnly(false)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white text-slate-950 hover:bg-slate-100 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <EyeOff className="w-3.5 h-3.5 shrink-0" />
              <span>إنهاء المعاينة</span>
            </button>
          </div>
        </div>
      )}

      {/* Top Navigation */}
      <Navbar
        settings={settings}
        cartCount={cartCount}
        cartTotal={cartTotal}
        onOpenCart={() => setIsCartOpen(true)}
        onOpenTracker={() => {
          setTrackerInitialId('');
          setIsTrackerOpen(true);
        }}
        onOpenPolicies={() => setIsPoliciesOpen(true)}
        onOpenBrandStudio={() => setIsBrandStudioOpen(true)}
        onOpenNewStoreWizard={() => setIsNewStoreWizardOpen(true)}
        onOpenPlatformOwnerPortal={
          isPlatformSuperOwner(currentUser) ? openPlatformOwnerPortal : undefined
        }
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        devicePreview={devicePreview}
        onDevicePreviewChange={setDevicePreview}
        currentUser={currentUser}
        isStoreOwner={isStoreOwner}
        merchantStores={merchantStores}
        activeStoreId={activeStore.id}
        activeStoreSlug={activeStore.slug}
        onSelectStore={(storeId) => handleSelectStore(storeId, { syncUrl: true })}
        onOpenAuth={() => {
          setAuthInitialMode('login');
          setIsAuthModalOpen(true);
        }}
        onLogout={() => {
          AuthService.logout();
          setIsPlatformOwnerPortalOpen(false);
          setPlatformOwnerInitialMode('list');
          setCurrentUser(null);
          setViewMode('landing');
        }}
        isShopperPreviewOnly={isShopperPreviewOnly}
        onToggleShopperPreview={() => setIsShopperPreviewOnly((prev) => !prev)}
        isMobileSearchExpanded={isMobileSearchExpanded}
        onToggleMobileSearch={() => {
          setIsMobileSearchExpanded((prev) => !prev);
          setMobileActiveTab(isMobileSearchExpanded ? 'store' : 'search');
        }}
      />

      {/* VIEW MODE 1: BUSINESS OWNER DASHBOARD (SIMPLE MERCHANT HUB) */}
      {viewMode === 'dashboard' && (
        <main className="flex-1 w-full py-4 sm:py-6">
          {!currentUser ? (
            <MerchantAuthGate
              settings={settings}
              onOpenAuth={() => {
                setAuthInitialMode('login');
                setIsAuthModalOpen(true);
              }}
              onBackToStore={() => setViewMode('storefront')}
              targetViewName="لوحة تحكم المتجر"
            />
          ) : (
            <Suspense
              fallback={
                <div className="py-20 flex justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-[#2563EB]" />
                </div>
              }
            >
              <StoreDashboard
                storeId={activeStore.id}
                storeSlug={activeStore.slug}
                settings={settings}
                products={products}
                orders={orders}
                policies={policies}
                onUpdateSlug={handleUpdateStoreSlug}
                onUpdateSettings={handleUpdateSettings}
                onUpdateProducts={handleUpdateProducts}
                onUpdateOrders={handleUpdateOrders}
                onUpdatePolicies={handleUpdatePolicies}
                onViewStorefront={() => setViewMode('storefront')}
                onOpenBrandStudio={() => setIsBrandStudioOpen(true)}
                onOpenNewStoreWizard={() => setIsNewStoreWizardOpen(true)}
                currentUser={currentUser}
                onOpenPlatformOwnerPortal={
                  isPlatformSuperOwner(currentUser) ? openPlatformOwnerPortal : undefined
                }
                pendingOrderIdToOpen={pendingOrderIdToOpen}
                onPendingOrderHandled={() => setPendingOrderIdToOpen(null)}
              />
            </Suspense>
          )}
        </main>
      )}

      {/* VIEW MODE 2: CUSTOMER STOREFRONT */}
      {viewMode === 'storefront' && (
        <>
          <AnnouncementBar settings={settings} />

          {/* Polite Store-Closed Banner (Existing order tracking remains accessible) */}
          {isStoreClosed && (
            <div
              role="status"
              className="bg-amber-50 border-b border-amber-200 text-amber-950 px-4 py-2.5 text-xs sm:text-sm"
            >
              <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{storeClosedBannerText}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTrackerInitialId('');
                    setIsTrackerOpen(true);
                  }}
                  className="text-xs font-bold text-amber-900 underline hover:text-amber-700 cursor-pointer shrink-0"
                >
                  تتبع طلب سابق
                </button>
              </div>
            </div>
          )}

          {/* If mobile frame preview selected by owner, wrap in simulated phone bezel */}
          {isStoreOwner && !isShopperPreviewOnly && devicePreview === 'mobile' ? (
            <div className="flex-1 py-8 px-4 flex justify-center bg-stone-300/60">
              <div 
                className="w-[390px] min-h-[844px] rounded-[44px] shadow-2xl border-8 border-stone-800 overflow-hidden flex flex-col relative"
                style={{ backgroundColor: brand.backgroundColor || '#F8FAFC' }}
              >
                {/* Simulated Phone Notch */}
                <div className="h-6 bg-stone-800 w-36 mx-auto rounded-b-2xl flex items-center justify-center">
                  <div className="w-10 h-1 bg-stone-700 rounded-full" />
                </div>

                <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
                  {categories.length > 0 && (
                    <CategoryFilter
                      categories={categories}
                      activeCategory={activeCategory}
                      onSelectCategory={setActiveCategory}
                      categoryCounts={categoryCounts}
                      brandTheme={brand}
                    />
                  )}

                  <ProductGrid
                    products={filteredProducts}
                    settings={settings}
                    onSelectProduct={setSelectedProduct}
                    onQuickAdd={handleQuickAdd}
                    justAddedId={justAddedId}
                    onResetFilters={handleResetFilters}
                    isFiltered={activeCategory !== 'all' || !!searchQuery}
                    isStoreClosed={isStoreClosed}
                    searchQuery={searchQuery}
                    onAskMerchant={() => setQuickReachTrigger((n) => n + 1)}
                  />
                </div>

                {/* Simulated Phone Home Indicator */}
                <div className="h-4 flex items-center justify-center">
                  <div className="w-24 h-1 bg-stone-400 rounded-full" />
                </div>
              </div>
            </div>
          ) : (
            <main className="flex-1 max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 pt-3 sm:pt-5 pb-24 sm:pb-8 w-full">
              <div id="catalog-section">
                {categories.length > 0 && (
                  <CategoryFilter
                    categories={categories}
                    activeCategory={activeCategory}
                    onSelectCategory={setActiveCategory}
                    categoryCounts={categoryCounts}
                    brandTheme={brand}
                  />
                )}

                {/* Empty Catalog State: strictly separated between Store Owner vs. Customer Visitor */}
                {products.length === 0 ? (
                  isStoreOwner && !isShopperPreviewOnly ? (
                    <div className="py-16 text-center space-y-4 bg-white rounded-3xl border p-8 max-w-lg mx-auto shadow-xs" style={{ borderColor: brand.neutralColor }}>
                      <div className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto" style={{ backgroundColor: `${brand.accentColor}15`, color: brand.accentColor }}>
                        <Sparkles className="w-7 h-7" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold" style={{ color: brand.primaryColor }}>
                          متجرك جاهز لإضافة منتجاتك الأولى
                        </h3>
                        <p className="text-xs text-stone-500 mt-1 max-w-sm mx-auto leading-relaxed">
                          أضف منتجاتك وأسعارها وصورها بسهولة من لوحة تحكم المتجر أو قم بتحميل تشكيلة نموذجية للتجربة.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                        <button
                          onClick={() => setViewMode('dashboard')}
                          className="px-4 py-2.5 text-white rounded-xl text-xs font-bold shadow-xs transition-transform active:scale-95 flex items-center gap-1.5 cursor-pointer"
                          style={{ backgroundColor: brand.accentColor }}
                        >
                          <Plus className="w-4 h-4" />
                          <span>إضافة منتجات من لوحة التحكم</span>
                        </button>

                        <button
                          onClick={handleLoadDefaultProducts}
                          className="px-4 py-2.5 rounded-xl text-xs font-semibold border bg-white hover:bg-stone-50 text-stone-700 transition-colors flex items-center gap-1.5 cursor-pointer"
                          style={{ borderColor: brand.neutralColor }}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>تحميل تشكيلة نموذجية</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="py-16 text-center space-y-3 bg-white rounded-3xl border p-8 max-w-md mx-auto shadow-xs" style={{ borderColor: brand.neutralColor }}>
                      <div className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto" style={{ backgroundColor: `${brand.accentColor}15`, color: brand.accentColor }}>
                        <Package className="w-6 h-6" />
                      </div>
                      <h3 className="text-base font-bold" style={{ color: brand.primaryColor }}>
                        تشكيلة جديدة قريباً
                      </h3>
                      <p className="text-xs text-stone-500 max-w-xs mx-auto leading-relaxed">
                        يتم حالياً تجهيز وإضافة المنتجات الجديدة في {settings.storeName}. يرجى زيارة المتجر قريباً!
                      </p>
                    </div>
                  )
                ) : (
                  <ProductGrid
                    products={filteredProducts}
                    settings={settings}
                    onSelectProduct={setSelectedProduct}
                    onQuickAdd={handleQuickAdd}
                    justAddedId={justAddedId}
                    onResetFilters={handleResetFilters}
                    isFiltered={activeCategory !== 'all' || !!searchQuery}
                    isStoreClosed={isStoreClosed}
                    searchQuery={searchQuery}
                    onAskMerchant={() => setQuickReachTrigger((n) => n + 1)}
                  />
                )}
              </div>
            </main>
          )}

          <Footer
            settings={settings}
            onOpenPolicies={() => setIsPoliciesOpen(true)}
            onOpenTracker={() => {
              setTrackerInitialId('');
              setIsTrackerOpen(true);
            }}
            currentUser={currentUser}
            onOpenPlatformOwnerPortal={
              isPlatformSuperOwner(currentUser) ? openPlatformOwnerPortal : undefined
            }
            isStoreOwner={isStoreOwner}
          />

          {/* Mobile Bottom Thumb Navigation */}
          <MobileBottomNav
            settings={settings}
            activeTab={mobileActiveTab}
            onSelectTab={(tab) => {
              setMobileActiveTab(tab);
              if (tab === 'store') {
                setViewMode('storefront');
                const el = document.getElementById('catalog-section');
                el?.scrollIntoView({ behavior: 'smooth' });
              } else if (tab === 'search') {
                setViewMode('storefront');
                setIsMobileSearchExpanded(true);
                const el = document.getElementById('catalog-section');
                el?.scrollIntoView({ behavior: 'smooth' });
              } else if (tab === 'tracker') {
                setTrackerInitialId('');
                setIsTrackerOpen(true);
              } else if (tab === 'cart') {
                setIsCartOpen(true);
              } else if (tab === 'dashboard') {
                setViewMode('dashboard');
              }
            }}
            cartCount={cartCount}
            cartTotal={cartTotal}
            onOpenCart={() => setIsCartOpen(true)}
            onOpenTracker={() => {
              setTrackerInitialId('');
              setIsTrackerOpen(true);
            }}
            onToggleSearch={() => {
              setViewMode('storefront');
              setIsMobileSearchExpanded(true);
              const el = document.getElementById('catalog-section');
              el?.scrollIntoView({ behavior: 'smooth' });
            }}
            onOpenDashboard={() => setViewMode('dashboard')}
            isStoreOwner={isStoreOwner}
            isDashboardActive={false}
          />

          {/* Floating Quick-Reach Merchant Button (Shopper instant help when an item isn't found) */}
          <QuickReachMerchantButton
            settings={settings}
            searchQuery={searchQuery}
            activeCategory={activeCategory}
            openTrigger={quickReachTrigger}
            hidden={
              isCartOpen ||
              isCheckoutOpen ||
              Boolean(selectedProduct) ||
              Boolean(completedOrder) ||
              isCartToastOpen ||
              isAuthModalOpen ||
              isTrackerOpen ||
              isPoliciesOpen ||
              isBrandStudioOpen ||
              isNewStoreWizardOpen ||
              isCaptainPortalOpen ||
              isPlatformOwnerPortalOpen
            }
          />
        </>
      )}

      {/* MODALS */}
      <Suspense fallback={null}>
        {/* 1. New Store Onboarding Wizard */}
        {isNewStoreWizardOpen && (
          <StoreOnboardingWizard
            isOpen={isNewStoreWizardOpen}
            onClose={() => setIsNewStoreWizardOpen(false)}
            currentSettings={settings}
            onComplete={handleWizardComplete}
          />
        )}

        {/* 2. Brand & Setup Studio Modal (Store Owner Only) */}
        {isBrandStudioOpen && isStoreOwner && (
          <BrandCustomizerModal
            isOpen={isBrandStudioOpen}
            onClose={() => setIsBrandStudioOpen(false)}
            settings={settings}
            onSaveSettings={handleUpdateSettings}
            onResetToDefault={handleResetDefault}
            onClearAllProducts={handleClearAllProducts}
          />
        )}

        {/* 5. Checkout Modal */}
        {isCheckoutOpen && (
          <CheckoutModal
            isOpen={isCheckoutOpen}
            onClose={() => setIsCheckoutOpen(false)}
            items={cart}
            settings={settings}
            orderNotes={orderNotes}
            appliedPromo={appliedPromo}
            onOrderSuccess={handleOrderSuccess}
            storeId={activeStore.id}
            isStoreClosed={isStoreClosed}
            storeClosedMessage={settings?.storeClosedMessage}
          />
        )}

        {/* 7. Live Order Tracker Modal */}
        {isTrackerOpen && (
          <OrderTrackerModal
            isOpen={isTrackerOpen}
            onClose={() => {
              setIsTrackerOpen(false);
              setTrackerInitialId('');
              setMobileActiveTab('store');
            }}
            storeId={activeStore.id}
            orders={orders}
            settings={settings}
            initialOrderId={trackerInitialId}
            onReorder={handleReorderOrder}
          />
        )}

        {/* 8. Store Policies & Specs Modal */}
        {isPoliciesOpen && (
          <StorePoliciesModal
            isOpen={isPoliciesOpen}
            onClose={() => setIsPoliciesOpen(false)}
            policies={policies}
            storeName={settings.storeName}
          />
        )}

        {/* 9. Merchant User Auth Modal */}
        {isAuthModalOpen && (
          <AuthModal
            isOpen={isAuthModalOpen}
            initialMode={authInitialMode}
            onClose={() => setIsAuthModalOpen(false)}
            onSuccess={handleAuthSuccess}
          />
        )}

        {/* 11. Delivery Captain Network Portal (Phase 4) */}
        {isCaptainPortalOpen && (
          <CaptainPortalModal
            isOpen={isCaptainPortalOpen}
            onClose={() => setIsCaptainPortalOpen(false)}
          />
        )}

        {/* 12. Dedicated Platform Owner Super-Admin Portal (Phase 3) */}
        {isPlatformOwnerPortalOpen && isPlatformSuperOwner(currentUser) && (
          <PlatformOwnerPortalModal
            isOpen={isPlatformOwnerPortalOpen}
            onClose={() => {
              setIsPlatformOwnerPortalOpen(false);
              setPlatformOwnerInitialMode('list');
            }}
            settings={settings}
            storeSlug={activeStore.slug}
            currentUser={currentUser}
            initialMode={platformOwnerInitialMode}
          />
        )}
      </Suspense>

      {/* 3. Product Detail Modal */}
      {selectedProduct && (
        <ProductModal
          product={selectedProduct}
          settings={settings}
          storeSlug={activeStore.slug}
          isStoreClosed={isStoreClosed}
          storeClosedMessage={settings?.storeClosedMessage}
          onClose={() => setSelectedProduct(null)}
          onAddToCart={(prod, variant, qty) => {
            if (isStoreClosed) return;
            // Close ProductModal cleanly before opening CartDrawer to prevent overlapping z-50 overlays
            setSelectedProduct(null);
            handleAddToCart(prod, variant, qty, false, false);
            setIsCartOpen(true);
          }}
          onBuyNow={(prod, variant, qty) => {
            if (isStoreClosed) return;
            // 1-click direct checkout: add selected item/variant and jump straight to CheckoutModal
            setSelectedProduct(null);
            setIsCartOpen(false);
            handleAddToCart(prod, variant, qty, true, false);
            setIsCheckoutOpen(true);
          }}
        />
      )}

      {/* 4. Cart Drawer */}
      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => {
          setIsCartOpen(false);
          setMobileActiveTab('store');
        }}
        items={cart}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onProceedToCheckout={() => {
          if (isStoreClosed) return;
          setIsCartOpen(false);
          setIsCheckoutOpen(true);
        }}
        settings={settings}
        orderNotes={orderNotes}
        onOrderNotesChange={setOrderNotes}
        appliedPromo={appliedPromo}
        onApplyPromo={setAppliedPromo}
        storeId={activeStore.id}
        isStoreClosed={isStoreClosed}
        storeClosedMessage={settings?.storeClosedMessage}
      />

      {/* 6. Order Success Celebration Modal */}
      {completedOrder && (
        <OrderSuccessModal
          order={completedOrder}
          settings={settings}
          storeId={activeStore.id}
          onClose={() => setCompletedOrder(null)}
          onTrackOrder={handleOpenTrackerWithId}
        />
      )}

      {/* 13. Instant Shopper Add to Cart Toast */}
      <CartNotificationToast
        isOpen={isCartToastOpen}
        product={lastAddedItem?.product || null}
        quantity={lastAddedItem?.quantity || 1}
        variant={lastAddedItem?.variant}
        cartCount={cartCount}
        cartTotal={cartTotal}
        settings={settings}
        onClose={() => setIsCartToastOpen(false)}
        onOpenCheckout={() => {
          setIsCartToastOpen(false);
          setIsCartOpen(false);
          if (isStoreClosed) return;
          setIsCheckoutOpen(true);
        }}
        onOpenCart={() => {
          setIsCartToastOpen(false);
          setIsCartOpen(true);
        }}
      />

      {/* 10. Floating Multi-Channel Order Notification Toast - Merchant Only */}
      {currentUser && !isShopperPreviewOnly && (
        <OrderNotificationToast
          onSelectOrder={(orderId) => {
            setViewMode('dashboard');
            setPendingOrderIdToOpen(orderId);
          }}
        />
      )}

      {/* 14. Zero-Cost Mobile PWA Install Banner (Android 1-Tap & iOS Guided Add to Home Screen) */}
      <PwaInstallBanner
        appName={viewMode === 'storefront' ? settings?.storeName || 'QuickStore' : 'QuickStore'}
        iconUrl={viewMode === 'storefront' ? settings?.logoUrl : undefined}
        accentColor={
          viewMode === 'storefront'
            ? settings?.brandTheme?.accentColor || settings?.brandTheme?.primaryColor || '#0B253F'
            : '#0B253F'
        }
        hasBottomNav={viewMode === 'storefront'}
        hidden={
          isCartOpen ||
          isCheckoutOpen ||
          Boolean(selectedProduct) ||
          Boolean(completedOrder) ||
          isAuthModalOpen ||
          isTrackerOpen ||
          isPoliciesOpen ||
          isNewStoreWizardOpen ||
          isCaptainPortalOpen ||
          isPlatformOwnerPortalOpen
        }
      />
    </div>
    </MotionConfig>
  );
}
