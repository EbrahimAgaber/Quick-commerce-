import { StoreInstance, Product, Order, OrderItem, StoreSettings, getProductUnitLabel } from '../types/store';
import { 
  StoreStorage,
  DEFAULT_SETTINGS, 
  DEFAULT_PRODUCTS, 
  DEFAULT_ORDERS, 
  DEFAULT_POLICIES 
} from './storeStorage';
import { db, auth, isFirebaseConfigured } from './firebase';
import { generateCleanStoreSlug, parseStoreRouteFromLocation } from '../utils/urlRouter';
import { apiUrl } from '../utils/apiUrl';
import { normalizeArabicDigits, toWhatsAppNumber } from '../utils/digits';
import { generateOrderId, getOrderDeliveryPin, generateDeliveryPin } from '../utils/whatsappInvoice';
import { NotificationHub } from './notificationService';
import { getZatcaComplianceType, calculateVatBreakdown } from '../utils/zatca';
import { evaluateDeliveryZoneEligibility } from '../utils/cityUtils';
import { isLegacyWatchPlaceholder, resolveStaticGoogleDriveAsset } from '../utils/imageOptimizer';
import { LargeCatalogStorage } from './catalogIndexedDB';
import { 
  doc, 
  getDoc, 
  setDoc, 
  updateDoc,
  deleteDoc, 
  collection, 
  query, 
  where, 
  orderBy,
  limit,
  getDocs,
  onSnapshot,
  Unsubscribe,
  writeBatch
} from 'firebase/firestore';

import { RESERVED_SLUGS_SET, RESERVED_SLUGS as RESERVED_SLUGS_LIST } from '../constants/slugs';
export const RESERVED_SLUGS = RESERVED_SLUGS_SET;

const STORES_STORAGE_KEY = 'storelink_all_stores';
const ACTIVE_STORE_KEY = 'storelink_active_store_id';
const SLUG_INDEX_STORAGE_KEY = 'storelink_slug_index';

function hasExplicitStorefrontRoute(): boolean {
  if (typeof window === 'undefined' || !window.location) return false;
  try {
    const route = parseStoreRouteFromLocation(window.location);
    return Boolean(route.storeSlug || route.customDomainHostname);
  } catch {
    return false;
  }
}

function isNodeTestEnvironment(): boolean {
  return Boolean(
    (typeof process !== 'undefined' &&
      (process.env?.NODE_ENV === 'test' ||
        process.env?.VITEST === 'true' ||
        Boolean(process.env?.VITEST))) ||
      typeof (globalThis as any).__vitest_worker__ !== 'undefined' ||
      typeof (globalThis as any).vi !== 'undefined'
  );
}

export type CloudSyncStatus = 'synced' | 'syncing' | 'local_only' | 'error';

export const INITIAL_AURORA_STORE: StoreInstance = {
  id: 'store_aurora_01',
  slug: 'aurora',
  ownerId: 'system_demo',
  createdAt: '2026-10-16T12:00:00Z',
  settings: DEFAULT_SETTINGS,
  products: DEFAULT_PRODUCTS,
  orders: DEFAULT_ORDERS,
  policies: DEFAULT_POLICIES,
  googleSheetConfig: {
    status: 'connected',
    lastSyncedAt: new Date().toISOString(),
  },
};

// In-memory cache and deduplication maps for high-concurrency performance
let memoryStoresCache: StoreInstance[] | null = null;
let lastRawStoresStorageSnapshot: string | null = null;
let memorySlugIndex: Record<string, string> | null = null;
let lastRawSlugIndexSnapshot: string | null = null;
const inFlightStoreFetches = new Map<string, Promise<StoreInstance | null>>();
const syncDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
let localServerSyncTimer: ReturnType<typeof setTimeout> | null = null;
let lastSyncedServerPayloadHash: string | null = null;
const lastPersistedProductsRef = new Map<string, Product[]>();
const lastSyncedFirestoreProductsRef = new Map<string, Product[]>();

/**
 * Generates a collision-resistant unique product ID using crypto.randomUUID() when available.
 */
export function generateUniqueProductId(existingProducts: Product[] = []): string {
  const existingIds = new Set((existingProducts || []).map((p) => p?.id).filter(Boolean));
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `prod_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`
        : `prod_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    if (!existingIds.has(candidate)) {
      return candidate;
    }
  }
  return `prod_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Strips bulky Base64 image data URLs from a store's products & logo when localStorage is full,
 * while keeping full images in memory and on the local server disk.
 */
function stripBulkyBase64FromStoreForQuota(store: StoreInstance): StoreInstance {
  const cleanLogo =
    typeof store.settings?.logoUrl === 'string' &&
    store.settings.logoUrl.startsWith('data:image/') &&
    store.settings.logoUrl.length > 4096
      ? ''
      : store.settings?.logoUrl || '';

  const cleanProducts = (store.products || []).map((p) => {
    const cleanImg =
      typeof p.imageUrl === 'string' && p.imageUrl.startsWith('data:image/') && p.imageUrl.length > 4096
        ? ''
        : p.imageUrl;
    const cleanGallery = Array.isArray(p.galleryImages)
      ? p.galleryImages.filter(
          (img) => !(typeof img === 'string' && img.startsWith('data:image/') && img.length > 4096)
        )
      : undefined;
    return {
      ...p,
      imageUrl: cleanImg,
      ...(cleanGallery ? { galleryImages: cleanGallery } : {}),
    };
  });

  return {
    ...store,
    settings: {
      ...store.settings,
      logoUrl: cleanLogo,
    },
    products: cleanProducts,
    orders: (store.orders || []).slice(0, 50),
  };
}

/**
 * Strips duplicate orders by order ID (case-insensitive), preventing duplicated records
 */
export function deduplicateOrders(orders: Order[]): Order[] {
  if (!Array.isArray(orders)) return [];
  const map = new Map<string, Order>();
  for (const o of orders) {
    if (!o || typeof o !== 'object' || !o.id) continue;
    const cleanId = String(o.id).trim().toUpperCase();
    if (!map.has(cleanId)) {
      map.set(cleanId, o);
    }
  }
  return Array.from(map.values());
}

/**
 * Validates and deeply sanitizes a raw store object from localStorage or Firestore,
 * ensuring missing or corrupted properties are safely replaced with robust defaults.
 */
export function sanitizeStoreInstance(raw: any): StoreInstance | null {
  if (!raw || typeof raw !== 'object' || !raw.id || typeof raw.id !== 'string') {
    return null;
  }

  const rawSettings = (raw.settings && typeof raw.settings === 'object') ? raw.settings : {};
  const rawTheme = (rawSettings.brandTheme && typeof rawSettings.brandTheme === 'object') ? rawSettings.brandTheme : {};
  const rawBank = (rawSettings.bankDetails && typeof rawSettings.bankDetails === 'object') ? rawSettings.bankDetails : {};

  const isDemo = raw.id === 'store_aurora_01' || raw.slug === 'aurora';
  const cleanStoreName = typeof rawSettings.storeName === 'string' && rawSettings.storeName.trim()
    ? rawSettings.storeName.trim()
    : (isDemo ? DEFAULT_SETTINGS.storeName : 'متجر إلكتروني');
  const cleanTagline = typeof rawSettings.tagline === 'string' && rawSettings.tagline.trim()
    ? rawSettings.tagline.trim()
    : (isDemo ? DEFAULT_SETTINGS.tagline : 'تسوق أحدث المنتجات مع توصيل سريع وضمان جودة معتمد');

  // Strip stale demo branding (أورورا / Aurora) from non-demo merchant stores
  let metaTitle = typeof rawSettings.metaTitle === 'string' ? rawSettings.metaTitle.trim() : '';
  if (!isDemo && (!metaTitle || metaTitle.includes('أورورا') || metaTitle.includes('Aurora'))) {
    metaTitle = `${cleanStoreName} | ${cleanTagline}`;
  }

  let metaDescription = typeof rawSettings.metaDescription === 'string' ? rawSettings.metaDescription.trim() : '';
  if (!isDemo && (!metaDescription || metaDescription.includes('أورورا') || metaDescription.includes('Aurora'))) {
    metaDescription = `${cleanStoreName}: ${cleanTagline}. تسوق أفضل المنتجات مع شحن فوري لكافة مدن المملكة ودفع آمن عند الاستلام وبطاقات مدى وأبل باي.`;
  }

  let metaKeywords = Array.isArray(rawSettings.metaKeywords) ? rawSettings.metaKeywords : [];
  if (!isDemo) {
    metaKeywords = metaKeywords.filter((k: any) => typeof k === 'string' && !k.includes('أورورا') && !k.includes('Aurora'));
    if (metaKeywords.length === 0) {
      metaKeywords = [cleanStoreName, 'تسوق أونلاين السعودية', 'الدفع عند الاستلام', 'توصيل سريع'];
    }
  }

  const settings: StoreSettings = {
    ...DEFAULT_SETTINGS,
    ...rawSettings,
    storeName: cleanStoreName,
    tagline: cleanTagline,
    metaTitle: metaTitle || DEFAULT_SETTINGS.metaTitle,
    metaDescription: metaDescription || DEFAULT_SETTINGS.metaDescription,
    metaKeywords: metaKeywords.length > 0 ? metaKeywords : DEFAULT_SETTINGS.metaKeywords,
    currency: typeof rawSettings.currency === 'string' && rawSettings.currency.trim() ? rawSettings.currency.trim() : 'ر.س',
    brandTheme: {
      ...DEFAULT_SETTINGS.brandTheme,
      ...rawTheme,
      primaryColor: rawTheme.primaryColor || DEFAULT_SETTINGS.brandTheme.primaryColor,
      accentColor: rawTheme.accentColor || DEFAULT_SETTINGS.brandTheme.accentColor,
      backgroundColor: rawTheme.backgroundColor || DEFAULT_SETTINGS.brandTheme.backgroundColor,
      neutralColor: rawTheme.neutralColor || DEFAULT_SETTINGS.brandTheme.neutralColor,
      textColor: rawTheme.textColor || rawTheme.primaryColor || DEFAULT_SETTINGS.brandTheme.textColor,
      fontFamily: rawTheme.fontFamily || DEFAULT_SETTINGS.brandTheme.fontFamily,
    },
    bankDetails: {
      ...DEFAULT_SETTINGS.bankDetails,
      ...rawBank,
    },
    paymentMethods: Array.isArray(rawSettings.paymentMethods) && rawSettings.paymentMethods.length > 0
      ? rawSettings.paymentMethods
      : DEFAULT_SETTINGS.paymentMethods,
  };
  let products = Array.isArray(raw.products)
    ? raw.products
        .filter((p: any) => p && typeof p === 'object' && p.id)
        .map((p: Product) => {
          const rawPrimary = isLegacyWatchPlaceholder(p.imageUrl) ? '' : (p.imageUrl || '');
          const cleanPrimary = resolveStaticGoogleDriveAsset(rawPrimary) || rawPrimary;
          const cleanGallery = Array.isArray(p.galleryImages)
            ? p.galleryImages
                .filter((img) => Boolean(img) && !isLegacyWatchPlaceholder(img))
                .map((img) => resolveStaticGoogleDriveAsset(img) || img)
            : cleanPrimary
            ? [cleanPrimary]
            : [];
          return {
            ...p,
            imageUrl: cleanPrimary,
            galleryImages: cleanGallery,
          };
        })
    : [];
  if (isDemo && products.length === 0) {
    products = DEFAULT_PRODUCTS;
  }

  const orders = deduplicateOrders(
    Array.isArray(raw.orders)
      ? raw.orders.filter((o: any) => o && typeof o === 'object' && o.id)
      : []
  );

  const policies = Array.isArray(raw.policies) && raw.policies.length > 0
    ? raw.policies.filter((pol: any) => pol && typeof pol === 'object' && pol.id)
    : DEFAULT_POLICIES;

  return {
    ...raw,
    id: raw.id,
    slug: raw.slug || (isDemo ? 'aurora' : 'store'),
    ownerId: raw.ownerId || (isDemo ? 'system_demo' : 'merchant_user'),
    createdAt: raw.createdAt || new Date().toISOString(),
    settings,
    products,
    orders,
    policies: policies.length > 0 ? policies : DEFAULT_POLICIES,
  };
}

export class StoreManager {
  /**
   * Returns true when a StoreInstance currently holds only a lightweight localStorage preview slice
   * (e.g. 50 items out of a 4,486-item catalog) rather than the store's full product catalog.
   */
  static isStoreCatalogTruncated(store: StoreInstance | null | undefined): boolean {
    if (!store) return false;
    const meta = store as StoreInstance & {
      _catalogTruncatedInLocalStorage?: boolean;
      totalProductsCount?: number;
      hasSubcollectionProducts?: boolean;
    };
    const len = Array.isArray(store.products) ? store.products.length : 0;
    if (meta._catalogTruncatedInLocalStorage === true) {
      return typeof meta.totalProductsCount === 'number' ? len < meta.totalProductsCount : len <= 50;
    }
    if (typeof meta.totalProductsCount === 'number' && meta.totalProductsCount > len) {
      return true;
    }
    if (meta.hasSubcollectionProducts === true && len <= 50) {
      return true;
    }
    return false;
  }

  /**
   * Promotes a full product catalog (e.g. loaded from IndexedDB) into the in-memory stores cache
   * without overwriting IndexedDB or allowing subsequent sync events to snap the UI back to a 50-item slice.
   */
  static hydrateStoreProductsInMemory(storeId: string, products: Product[]): StoreInstance | null {
    if (!storeId || !Array.isArray(products) || products.length === 0) return null;
    const all = this.getAllStores();
    const idx = all.findIndex((s) => s.id === storeId);
    if (idx < 0) return null;
    const existing = all[idx];
    if ((existing.products?.length || 0) >= products.length && !this.isStoreCatalogTruncated(existing)) {
      return existing;
    }
    const nextStore: StoreInstance & {
      _catalogTruncatedInLocalStorage?: boolean;
      totalProductsCount?: number;
    } = {
      ...existing,
      products: products.slice(),
    };
    delete nextStore._catalogTruncatedInLocalStorage;
    if (
      typeof nextStore.totalProductsCount !== 'number' ||
      products.length >= nextStore.totalProductsCount
    ) {
      nextStore.totalProductsCount = products.length;
    }
    const updated = [...all];
    updated[idx] = nextStore;
    memoryStoresCache = updated;
    lastPersistedProductsRef.set(storeId, nextStore.products);
    return nextStore;
  }

  static getAllStores(): StoreInstance[] {
    try {
      const currentRaw = localStorage.getItem(STORES_STORAGE_KEY);
      // Return in-memory cache if localStorage was not externally mutated or cleared
      if (
        memoryStoresCache &&
        memoryStoresCache.length > 0 &&
        currentRaw !== null &&
        currentRaw === lastRawStoresStorageSnapshot
      ) {
        return memoryStoresCache;
      }

      if (currentRaw) {
        const parsed = JSON.parse(currentRaw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const prevMemoryById = new Map<string, StoreInstance>();
          if (Array.isArray(memoryStoresCache)) {
            for (const ms of memoryStoresCache) {
              if (ms?.id) prevMemoryById.set(ms.id, ms);
            }
          }

          const sanitized = parsed
            .map(sanitizeStoreInstance)
            .filter((s): s is StoreInstance => s !== null)
            .map((s) => {
              // If localStorage holds a 50-item truncated slice while memory already holds the full catalog, preserve it.
              const prevMem = prevMemoryById.get(s.id);
              if (
                prevMem &&
                Array.isArray(prevMem.products) &&
                prevMem.products.length > (s.products?.length || 0) &&
                (this.isStoreCatalogTruncated(s) ||
                  ((s.products?.length || 0) <= 50 && prevMem.products.length > 50))
              ) {
                const preserved: StoreInstance & { _catalogTruncatedInLocalStorage?: boolean } = {
                  ...s,
                  products: prevMem.products,
                };
                delete preserved._catalogTruncatedInLocalStorage;
                return preserved;
              }
              return s;
            });

          if (sanitized.length > 0) {
            // Ensure demo store is always present in list
            if (!sanitized.some((s) => s.id === 'store_aurora_01')) {
              sanitized.push(INITIAL_AURORA_STORE);
            }
            memoryStoresCache = sanitized;
            lastRawStoresStorageSnapshot = currentRaw;
            return sanitized;
          }
        }
      }
    } catch (e) {
      console.warn('Error reading stores list from localStorage, recovering defaults:', e);
    }

    const initialList = [INITIAL_AURORA_STORE];
    memoryStoresCache = initialList;
    this.saveAllStores(initialList);
    return initialList;
  }

  /**
   * Emergency recovery: clears corrupt local storage and restores fresh baseline state
   */
  static resetCorruptedStorage(): void {
    memoryStoresCache = null;
    lastRawStoresStorageSnapshot = null;
    memorySlugIndex = null;
    lastRawSlugIndexSnapshot = null;
    lastPersistedProductsRef.clear();
    try {
      localStorage.removeItem(STORES_STORAGE_KEY);
      localStorage.removeItem(ACTIVE_STORE_KEY);
      localStorage.removeItem(SLUG_INDEX_STORAGE_KEY);
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('storelink_cart_') || k.startsWith('storelink_'))) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch (e) {
      console.warn('Notice during storage reset:', e);
    }

    const freshList = [INITIAL_AURORA_STORE];
    memoryStoresCache = freshList;
    this.saveAllStores(freshList);
    this.setActiveStoreId(INITIAL_AURORA_STORE.id);
  }

  /**
   * Returns strictly the stores owned by the specified authenticated merchant
   */
  static getMerchantStores(ownerId?: string | null): StoreInstance[] {
    if (!ownerId) return [];
    return this.getAllStores().filter((s) => s.ownerId === ownerId);
  }

  /**
   * Reclaims and associates any guest stores created during onboarding with the authenticated merchant
   */
  static claimGuestStores(ownerId: string): StoreInstance[] {
    if (!ownerId) return [];
    const all = this.getAllStores();
    let hasChanges = false;
    const updated = all.map((store) => {
      if (store.id === 'store_aurora_01') return store;
      if (store.ownerId === 'merchant_user' || store.ownerId === 'guest') {
        hasChanges = true;
        const claimed = { ...store, ownerId };
        if (auth.currentUser && auth.currentUser.uid === ownerId) {
          this.syncStoreToFirestore(claimed).catch(console.warn);
        }
        return claimed;
      }
      return store;
    });

    if (hasChanges) {
      this.saveAllStores(updated);
    }
    return updated.filter((s) => s.ownerId === ownerId);
  }

  static saveAllStores(
    stores: StoreInstance[],
    options?: { skipLocalServerSync?: boolean; allowIndexedDbShrinkForStoreId?: string }
  ): void {
    memoryStoresCache = stores;
    const hasMassiveCatalog = Array.isArray(stores) && stores.some((s) => (s?.products?.length || 0) > 150);

    const writeLightweightLocalStorage = () => {
      const currentUserId = auth.currentUser?.uid;
      const activeId = localStorage.getItem(ACTIVE_STORE_KEY);
      const lightweightStores = stores
        .filter((s, idx) => s.ownerId === currentUserId || s.id === activeId || idx < 6)
        .map((s) => {
          const stripped = stripBulkyBase64FromStoreForQuota(s);
          if (Array.isArray(stripped.products) && stripped.products.length > 50) {
            const existingTotal =
              typeof (stripped as any).totalProductsCount === 'number'
                ? (stripped as any).totalProductsCount
                : 0;
            return {
              ...stripped,
              products: stripped.products.slice(0, 50),
              totalProductsCount: Math.max(stripped.products.length, existingTotal),
              _catalogTruncatedInLocalStorage: true,
            };
          }
          return stripped;
        });
      const serializedLightweight = JSON.stringify(
        lightweightStores.length > 0 ? lightweightStores : [INITIAL_AURORA_STORE]
      );
      localStorage.setItem(STORES_STORAGE_KEY, serializedLightweight);
      lastRawStoresStorageSnapshot = serializedLightweight;
    };

    try {
      if (hasMassiveCatalog) {
        // Skip guaranteed-failing 5MB localStorage serialization for >150 item catalogs;
        // full catalog is preserved in memoryStoresCache, IndexedDB, and server/cloud.
        writeLightweightLocalStorage();
      } else {
        const serialized = JSON.stringify(stores);
        localStorage.setItem(STORES_STORAGE_KEY, serialized);
        lastRawStoresStorageSnapshot = serialized;
      }
    } catch (e) {
      console.warn('LocalStorage quota reached on saveAllStores, stripping bulky Base64 assets for localStorage cache:', e);
      try {
        writeLightweightLocalStorage();
      } catch (retryErr) {
        console.warn('Could not persist stores to localStorage after Base64 stripping (in-memory, IndexedDB & local server storage remain intact):', retryErr);
      }
    }

    // Asynchronously back up FULL product catalogs to IndexedDB — NEVER overwrite IndexedDB with a truncated 50-item slice
    if (typeof window !== 'undefined' && Array.isArray(stores)) {
      stores.forEach((s) => {
        if (
          s &&
          s.id &&
          Array.isArray(s.products) &&
          s.products.length > 0 &&
          !this.isStoreCatalogTruncated(s)
        ) {
          if (lastPersistedProductsRef.get(s.id) !== s.products) {
            lastPersistedProductsRef.set(s.id, s.products);
            const allowShrink = options?.allowIndexedDbShrinkForStoreId === s.id;
            LargeCatalogStorage.saveStoreProducts(s.id, s.products, { allowShrink }).catch(() => {});
          }
        }
      });
    }

    if (!options?.skipLocalServerSync && typeof window !== 'undefined' && typeof fetch === 'function') {
      if (localServerSyncTimer) {
        clearTimeout(localServerSyncTimer);
      }
      localServerSyncTimer = setTimeout(() => {
        localServerSyncTimer = null;
        this.syncStoresToLocalServer(stores).catch(() => {});
      }, 250);
    }

    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event('storelink_stores_changed'));
    }
  }

  /**
   * Synchronizes the store or stores list with the local server database (`/api/store/save` -> `/data/stores.json`).
   * Ensures zero 5MB browser quota limits and automatic Base64-to-file asset conversion.
   */
  static async syncStoresToLocalServer(
    storesOrSingle: StoreInstance[] | StoreInstance
  ): Promise<StoreInstance | null> {
    if (typeof fetch !== 'function' || typeof window === 'undefined') {
      return null;
    }
    try {
      const payload = Array.isArray(storesOrSingle)
        ? { stores: storesOrSingle }
        : { store: storesOrSingle };

      const serializedBody = JSON.stringify(payload);
      if (serializedBody === lastSyncedServerPayloadHash) {
        return null;
      }
      lastSyncedServerPayloadHash = serializedBody;

      const res = await fetch(apiUrl('/api/store/save'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: serializedBody,
      });

      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = await res.json();
        if (data?.success && data?.store) {
          return sanitizeStoreInstance(data.store);
        }
      }
    } catch {
      // Quiet fallback when running without local server middleware (e.g., static hosting or unit tests)
    }
    return null;
  }

  /**
   * Hydrates stores from the local server `/api/store/data` endpoint (`/data/stores.json`).
   * Preserves and merges any local products so merchant work is never lost.
   */
  static async fetchStoresFromLocalServer(storeId?: string): Promise<{
    store?: StoreInstance | null;
    stores?: StoreInstance[];
  } | null> {
    if (typeof fetch !== 'function' || typeof window === 'undefined') {
      return null;
    }
    try {
      const queryParam = storeId ? `?storeId=${encodeURIComponent(storeId)}` : '';
      const res = await fetch(apiUrl(`/api/store/data${queryParam}`), {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        return null;
      }

      const data = await res.json();
      if (!data?.success) return null;

      if (Array.isArray(data.stores) && data.stores.length > 0) {
        const serverStores = data.stores
          .map(sanitizeStoreInstance)
          .filter((s: StoreInstance | null): s is StoreInstance => s !== null);

        if (serverStores.length > 0) {
          const localStores = this.getAllStores();
          const mergedMap = new Map<string, StoreInstance>();

          // Merge server stores with local stores strictly by store ID (never merge distinct stores sharing a slug)
          for (const srvStore of serverStores) {
            const locMatch = localStores.find((l) => l.id === srvStore.id);
            const locProds = locMatch?.products || [];
            const srvProds = srvStore.products || [];
            // Preserve the catalog that has more products (prevents accidental truncation)
            let resolvedProducts = locProds.length >= srvProds.length && locProds.length > 0 ? locProds : srvProds;
            if (typeof window !== 'undefined') {
              try {
                const idbProds = await LargeCatalogStorage.getStoreProducts(srvStore.id);
                if (Array.isArray(idbProds) && idbProds.length > resolvedProducts.length) {
                  resolvedProducts = idbProds;
                }
              } catch {}
            }
            const resolvedOrders = deduplicateOrders([
              ...(srvStore.orders || []),
              ...(locMatch?.orders || []),
            ]);
            mergedMap.set(srvStore.id, {
              ...srvStore,
              products: resolvedProducts,
              orders: resolvedOrders,
            });
          }

          for (const locStore of localStores) {
            if (!mergedMap.has(locStore.id)) {
              mergedMap.set(locStore.id, locStore);
            }
          }

          const mergedList = Array.from(mergedMap.values());
          this.saveAllStores(mergedList, { skipLocalServerSync: true });
          const targetStore = storeId
            ? mergedList.find((s) => s.id === storeId || s.slug === storeId) || mergedList[0]
            : mergedList[0];

          return { store: targetStore, stores: mergedList };
        }
      }

      if (data.store) {
        const sanitized = sanitizeStoreInstance(data.store);
        if (sanitized) {
          this.cacheStoreLocally(sanitized);
          return { store: sanitized, stores: this.getAllStores() };
        }
      }
    } catch {
      // Quiet fallback when offline
    }
    return null;
  }

  /**
   * Triggers a one-click browser download of the full store backup as a `.json` file.
   */
  static async downloadStoreBackupJson(storeId?: string): Promise<boolean> {
    const targetStore =
      (storeId ? this.getStoreById(storeId) : null) || this.getActiveStore();

    // Sync latest state to local server first
    await this.syncStoresToLocalServer(this.getAllStores());

    const safeSlug = (targetStore.slug || targetStore.id || 'store')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .toLowerCase();
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `storelink_backup_${safeSlug}_${dateStamp}.json`;

    const backupEnvelope = {
      backupVersion: '2.0',
      exportedAt: new Date().toISOString(),
      platform: 'StoreLink Local Server Storage Engine',
      storeCount: 1,
      store: targetStore,
      stores: [targetStore],
    };

    if (typeof document !== 'undefined') {
      const jsonString = JSON.stringify(backupEnvelope, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      return true;
    }
    return false;
  }

  /**
   * Restores a store from a parsed JSON backup object (supports both 'replace' and 'merge' modes),
   * persisting to `/api/store/backup/restore` (`/data/stores.json`), `localStorage`, and `StoreStorage`.
   */
  static async restoreStoreFromBackup(
    rawBackupData: any,
    mode: 'replace' | 'merge' = 'replace',
    targetStoreId?: string
  ): Promise<{ success: boolean; store?: StoreInstance; error?: string }> {
    if (!rawBackupData || typeof rawBackupData !== 'object') {
      return { success: false, error: 'ملف النسخة الاحتياطية غير صالح.' };
    }

    // Extract candidate store from envelope or direct store object
    const incomingRaw =
      rawBackupData.store && typeof rawBackupData.store === 'object'
        ? rawBackupData.store
        : Array.isArray(rawBackupData.stores) && rawBackupData.stores.length > 0
        ? rawBackupData.stores[0]
        : rawBackupData.settings || rawBackupData.products
        ? rawBackupData
        : null;

    if (!incomingRaw) {
      return {
        success: false,
        error: 'لم يتم العثور على بيانات متجر صالحة داخل ملف JSON المرفق.',
      };
    }

    const currentStore =
      (targetStoreId ? this.getStoreById(targetStoreId) : null) || this.getActiveStore();

    // Try server-side restore endpoint first so Base64 images are converted to /uploads/ files
    if (typeof fetch === 'function' && typeof window !== 'undefined') {
      try {
        const res = await fetch(apiUrl('/api/store/backup/restore'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            backup: rawBackupData,
            mode,
            targetStoreId: currentStore.id,
          }),
        });
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const data = await res.json();
          if (data?.success && data?.store) {
            const restored = sanitizeStoreInstance({
              ...data.store,
              id: currentStore.id,
              slug: data.store.slug || currentStore.slug,
              ownerId: currentStore.ownerId,
            });
            if (restored) {
              this.updateStore(restored, { immediateSync: true });
              StoreStorage.hydrateStore({
                storeId: restored.id,
                replaceOrders: mode === 'replace',
                settings: restored.settings,
                products: restored.products,
                orders: restored.orders,
                policies: restored.policies,
              });
              return { success: true, store: restored };
            }
          }
        }
      } catch {
        // Fall through to client-side restore if server endpoint is unreachable
      }
    }

    // Client-side restore fallback
    const sanitizedIncoming = sanitizeStoreInstance({
      ...incomingRaw,
      id: currentStore.id,
      slug: incomingRaw.slug || currentStore.slug,
      ownerId: currentStore.ownerId,
    });

    if (!sanitizedIncoming) {
      return { success: false, error: 'تعذر قراءة بيانات المتجر من النسخة الاحتياطية.' };
    }

    let finalProducts: Product[] = [];
    let finalOrders: Order[] = [];

    if (mode === 'merge') {
      const productMap = new Map<string, Product>();
      for (const p of currentStore.products || []) {
        if (p?.id) productMap.set(String(p.id), p);
      }
      for (const p of sanitizedIncoming.products || []) {
        if (p?.id) productMap.set(String(p.id), p);
      }
      finalProducts = Array.from(productMap.values());
      finalOrders = deduplicateOrders([
        ...(sanitizedIncoming.orders || []),
        ...(currentStore.orders || []),
      ]);
    } else {
      finalProducts = sanitizedIncoming.products || [];
      finalOrders = deduplicateOrders(sanitizedIncoming.orders || []);
    }

    const restoredStore: StoreInstance = {
      ...currentStore,
      ...sanitizedIncoming,
      id: currentStore.id,
      slug: currentStore.slug,
      ownerId: currentStore.ownerId,
      settings: {
        ...currentStore.settings,
        ...sanitizedIncoming.settings,
      },
      products: finalProducts,
      orders: finalOrders,
      policies:
        Array.isArray(sanitizedIncoming.policies) && sanitizedIncoming.policies.length > 0
          ? sanitizedIncoming.policies
          : currentStore.policies,
    };

    this.updateStore(restoredStore, { immediateSync: true });
    StoreStorage.hydrateStore({
      storeId: restoredStore.id,
      replaceOrders: mode === 'replace',
      settings: restoredStore.settings,
      products: restoredStore.products,
      orders: restoredStore.orders,
      policies: restoredStore.policies,
    });

    return { success: true, store: restoredStore };
  }

  static getActiveStore(): StoreInstance {
    const all = this.getAllStores();
    try {
      const activeId = localStorage.getItem(ACTIVE_STORE_KEY);
      if (activeId) {
        const found = all.find((s) => s.id === activeId);
        if (found) return found;
      }
    } catch {}
    const fallback = all[0] || INITIAL_AURORA_STORE;
    try {
      localStorage.setItem(ACTIVE_STORE_KEY, fallback.id);
    } catch {}
    return fallback;
  }

  static setActiveStoreId(storeId: string): void {
    try {
      const current = localStorage.getItem(ACTIVE_STORE_KEY);
      if (current === storeId) return;
      localStorage.setItem(ACTIVE_STORE_KEY, storeId);
    } catch (e) {
      console.warn('Could not set active store ID:', e);
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event('storelink_stores_changed'));
    }
  }

  static getStoreById(storeId: string): StoreInstance | null {
    const all = this.getAllStores();
    return all.find((s) => s.id === storeId) || null;
  }

  private static getSlugIndex(): Record<string, string> {
    try {
      const raw = localStorage.getItem(SLUG_INDEX_STORAGE_KEY);
      if (memorySlugIndex && raw !== null && raw === lastRawSlugIndexSnapshot) {
        return memorySlugIndex;
      }
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          memorySlugIndex = parsed as Record<string, string>;
          lastRawSlugIndexSnapshot = raw;
          return memorySlugIndex;
        }
      }
    } catch {}
    memorySlugIndex = {};
    lastRawSlugIndexSnapshot = null;
    return memorySlugIndex;
  }

  static recordSlugMapping(slug: string, storeId: string): void {
    const cleanSlug = (slug || '').toLowerCase().trim();
    const cleanId = (storeId || '').trim();
    if (!cleanSlug || !cleanId) return;
    const index = { ...this.getSlugIndex(), [cleanSlug]: cleanId };
    memorySlugIndex = index;
    try {
      const serialized = JSON.stringify(index);
      localStorage.setItem(SLUG_INDEX_STORAGE_KEY, serialized);
      lastRawSlugIndexSnapshot = serialized;
    } catch {}
  }

  static removeSlugMapping(slug: string, expectedStoreId?: string): void {
    const cleanSlug = (slug || '').toLowerCase().trim();
    if (!cleanSlug) return;
    const current = this.getSlugIndex();
    if (!(cleanSlug in current)) return;
    if (expectedStoreId && current[cleanSlug] !== expectedStoreId) return;
    const next = { ...current };
    delete next[cleanSlug];
    memorySlugIndex = next;
    try {
      const serialized = JSON.stringify(next);
      localStorage.setItem(SLUG_INDEX_STORAGE_KEY, serialized);
      lastRawSlugIndexSnapshot = serialized;
    } catch {}
  }

  static resolveMappedStoreIdBySlug(slug: string): string | null {
    const cleanSlug = (slug || '').toLowerCase().trim();
    if (!cleanSlug) return null;
    const index = this.getSlugIndex();
    return index[cleanSlug] || null;
  }

  static getStoreBySlug(slug: string): StoreInstance | null {
    const cleanSlug = slug.toLowerCase().trim();
    const all = this.getAllStores();
    const mappedId = this.resolveMappedStoreIdBySlug(cleanSlug);
    if (mappedId) {
      const mappedStore = all.find((s) => s.id === mappedId);
      if (mappedStore) return mappedStore;
    }
    return all.find((s) => s.slug.toLowerCase().trim() === cleanSlug) || null;
  }

  static getStoreByCustomDomain(domain: string): StoreInstance | null {
    if (!domain) return null;
    const clean = domain.toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '').trim();
    const all = this.getAllStores();
    return (
      all.find(
        (s) =>
          (s.settings?.customDomain || '')
            .toLowerCase()
            .replace(/^https?:\/\//, '')
            .replace(/\/$/, '')
            .trim() === clean
      ) || null
    );
  }

  static async fetchStoreByCustomDomainFromFirestore(domain: string): Promise<StoreInstance | null> {
    if (!domain || !isFirebaseConfigured) return null;
    const clean = domain.toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '').trim();
    try {
      const storesCol = collection(db, 'stores');
      const q = query(storesCol, where('settings.customDomain', '==', clean), limit(1));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const d = snap.docs[0];
        return await this.fetchStoreFromFirestore(d.id);
      }
    } catch (e) {
      console.warn('Custom domain lookup notice:', e);
    }
    return null;
  }

  static validateSlugAvailability(
    candidateSlug: string,
    currentStoreId?: string
  ): { valid: boolean; error?: string; normalizedSlug: string } {
    const normalized = (candidateSlug || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');

    if (!normalized || normalized.length < 3) {
      return {
        valid: false,
        error: 'يجب أن يتكون الرابط من 3 أحرف إنجليزية أو أرقام على الأقل.',
        normalizedSlug: normalized,
      };
    }
    if (normalized.length > 40) {
      return {
        valid: false,
        error: 'الرابط طويل جداً (الحد الأقصى 40 حرفاً).',
        normalizedSlug: normalized,
      };
    }
    if (RESERVED_SLUGS.has(normalized)) {
      return {
        valid: false,
        error: `الرابط "${normalized}" محجوز للنظام، يرجى اختيار رابط آخر.`,
        normalizedSlug: normalized,
      };
    }
    const all = this.getAllStores();
    const existing = all.find((s) => s.slug.toLowerCase().trim() === normalized);
    if (existing && existing.id !== currentStoreId) {
      return {
        valid: false,
        error: `الرابط "${normalized}" مستخدم بالفعل لمتجر آخر.`,
        normalizedSlug: normalized,
      };
    }
    return { valid: true, normalizedSlug: normalized };
  }

  static async resolveUniqueSlugForStoreName(
    storeId: string,
    storeName: string
  ): Promise<string | null> {
    const trimmedName = (storeName || '').trim();
    if (!trimmedName) return null;

    let baseSlug = generateCleanStoreSlug(trimmedName, 'shop')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');

    if (!baseSlug || baseSlug.length < 3) {
      baseSlug = `shop-${baseSlug || Math.floor(100 + Math.random() * 900)}`;
    }
    if (RESERVED_SLUGS.has(baseSlug)) {
      baseSlug = `${baseSlug}-store`;
    }
    if (baseSlug.length > 40) {
      baseSlug = baseSlug.slice(0, 40).replace(/-+$/g, '');
      if (baseSlug.length < 3) {
        baseSlug = `shop-${Math.floor(100 + Math.random() * 900)}`;
      }
    }

    const isCandidateAvailable = async (candidate: string): Promise<boolean> => {
      const localCheck = this.validateSlugAvailability(candidate, storeId);
      if (!localCheck.valid) return false;
      if (isFirebaseConfigured) {
        try {
          const snap = await getDoc(doc(db, 'slugs', localCheck.normalizedSlug));
          if (snap.exists() && snap.data()?.storeId !== storeId) {
            return false;
          }
        } catch (checkErr) {
          console.warn('Slug availability check notice:', checkErr);
        }
      }
      return true;
    };

    if (await isCandidateAvailable(baseSlug)) {
      return baseSlug;
    }

    for (let suffix = 2; suffix <= 9; suffix++) {
      const suffixText = `-${suffix}`;
      const trimmedBase = baseSlug.slice(0, Math.max(3, 40 - suffixText.length)).replace(/-+$/g, '');
      const candidate = `${trimmedBase}${suffixText}`;
      if (await isCandidateAvailable(candidate)) {
        return candidate;
      }
    }

    for (let attempt = 0; attempt < 5; attempt++) {
      const suffixText = `-${Math.floor(100 + Math.random() * 900)}`;
      const trimmedBase = baseSlug.slice(0, Math.max(3, 40 - suffixText.length)).replace(/-+$/g, '');
      const candidate = `${trimmedBase}${suffixText}`;
      if (await isCandidateAvailable(candidate)) {
        return candidate;
      }
    }

    return null;
  }

  static async syncSlugWithStoreName(
    storeId: string,
    storeName: string
  ): Promise<{ success: boolean; unchanged?: boolean; error?: string; updatedStore?: StoreInstance }> {
    if (!storeId || storeId === 'store_aurora_01') {
      const store = storeId ? this.getStoreById(storeId) || undefined : undefined;
      return { success: true, unchanged: true, updatedStore: store };
    }

    const store = this.getStoreById(storeId);
    if (!store) {
      return { success: false, error: 'المتجر غير موجود.' };
    }

    const nextSlug = await this.resolveUniqueSlugForStoreName(storeId, storeName);
    if (!nextSlug) {
      return { success: true, unchanged: true, updatedStore: store };
    }

    const currentSlug = (store.slug || '').toLowerCase().trim();
    if (nextSlug === currentSlug) {
      return { success: true, unchanged: true, updatedStore: store };
    }

    return await this.updateStoreSlug(storeId, nextSlug);
  }

  static async updateStoreSlug(
    storeId: string,
    newSlug: string
  ): Promise<{ success: boolean; error?: string; updatedStore?: StoreInstance }> {
    const store = this.getStoreById(storeId);
    if (!store) {
      return { success: false, error: 'المتجر غير موجود.' };
    }
    const validation = this.validateSlugAvailability(newSlug, storeId);
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }

    const oldSlug = (store.slug || '').toLowerCase().trim();
    const cleanNewSlug = validation.normalizedSlug;
    if (oldSlug === cleanNewSlug) {
      this.recordSlugMapping(cleanNewSlug, storeId);
      return { success: true, updatedStore: store };
    }

    // Check remote slug registry if Firebase configured
    if (isFirebaseConfigured) {
      try {
        const slugDocRef = doc(db, 'slugs', cleanNewSlug);
        const snap = await getDoc(slugDocRef);
        if (snap.exists() && snap.data()?.storeId !== storeId) {
          return { success: false, error: `الرابط "${cleanNewSlug}" مسجل لمتجر آخر على السحابة.` };
        }
      } catch (checkErr) {
        console.warn('Slug registry check notice:', checkErr);
      }
    }

    // Update store slug locally and keep local slug index aligned
    const updatedStore: StoreInstance = {
      ...store,
      slug: cleanNewSlug,
    };
    if (oldSlug && oldSlug !== cleanNewSlug) {
      this.removeSlugMapping(oldSlug, storeId);
    }
    this.recordSlugMapping(cleanNewSlug, storeId);

    const canSyncToCloud = Boolean(
      isFirebaseConfigured &&
        auth.currentUser &&
        (updatedStore.ownerId === auth.currentUser.uid ||
          updatedStore.ownerId === 'guest' ||
          updatedStore.ownerId === 'merchant_user')
    );

    if (canSyncToCloud) {
      // Persist locally first, then await Firestore store + new /slugs/{cleanNewSlug} write
      // BEFORE deleting /slugs/{oldSlug} so the store is never temporarily unreachable.
      this.updateStore(updatedStore, { skipCloudSync: true });
      const persistedStore = this.getStoreById(storeId) || updatedStore;
      await this.syncStoreToFirestore(persistedStore);

      if (oldSlug && oldSlug !== 'aurora' && oldSlug !== cleanNewSlug) {
        try {
          const oldSlugRef = doc(db, 'slugs', oldSlug);
          const oldSnap = await getDoc(oldSlugRef);
          if (oldSnap.exists() && oldSnap.data()?.storeId === storeId) {
            await deleteDoc(oldSlugRef);
          }
        } catch (delErr) {
          console.warn('Old slug cleanup notice:', delErr);
        }
      }
      return { success: true, updatedStore: persistedStore };
    }

    this.updateStore(updatedStore, { immediateSync: true });
    return { success: true, updatedStore };
  }

  /**
   * Fetch a store from Cloud Firestore by ID or slug.
   * - Skips wasted `getDoc` when the query is a slug (`!cleanQuery.startsWith('store_')`)
   * - Enforces `limit(1)` to comply with Firestore security rules and high-concurrency scalability
   * - Deduplicates concurrent in-flight requests for the same slug/ID
   */
  static async fetchStoreFromFirestore(
    idOrSlug: string,
    options?: { onSubcollectionProducts?: (fullStore: StoreInstance) => void }
  ): Promise<StoreInstance | null> {
    const cleanQuery = idOrSlug.trim();
    if (!cleanQuery || !isFirebaseConfigured) return null;

    const cacheKey = `${cleanQuery.toLowerCase()}${options?.onSubcollectionProducts ? ':progressive' : ''}`;
    const existingPromise = inFlightStoreFetches.get(cacheKey);
    if (existingPromise) {
      return existingPromise;
    }

    const fetchPromise = (async (): Promise<StoreInstance | null> => {
      try {
        let storeIdToFetch: string | null = null;

        // 1. Check if slug document exists in /slugs/{slug} registry
        const slugDocRef = doc(db, 'slugs', cleanQuery.toLowerCase());
        const slugSnap = await getDoc(slugDocRef);
        const resolvedFromSlugRegistry = slugSnap.exists() && Boolean(slugSnap.data()?.storeId);
        if (resolvedFromSlugRegistry) {
          storeIdToFetch = slugSnap.data()?.storeId || null;
          if (storeIdToFetch) {
            this.recordSlugMapping(cleanQuery.toLowerCase(), storeIdToFetch);
          }
        }

        // 2. Fallback to direct storeId
        if (!storeIdToFetch) {
          storeIdToFetch = cleanQuery;
        }

        // 3. Fetch store document
        const docRef = doc(db, 'stores', storeIdToFetch);
        const snapshot = await getDoc(docRef);
        if (snapshot.exists()) {
          const raw = snapshot.data();
          if (resolvedFromSlugRegistry && raw.slug) {
            this.recordSlugMapping(String(raw.slug), storeIdToFetch);
          }

          // 4. Load products: Main document holds up to ~750KB (~2,500-3,000 items) directly for instant FCP.
          // If the store overflowed into the /products subcollection (e.g. 4,486 items):
          // - When progressive callback is supplied and main doc already has products, return main-doc products immediately
          //   and hydrate the remaining subcollection docs in the background (zero 10s blocking spinner!).
          // - Otherwise await the complete /products subcollection inline.
          let productsList: Product[] = Array.isArray(raw.products) ? raw.products : [];
          const hasOverflowProducts =
            raw.hasSubcollectionProducts === true ||
            (typeof raw.totalProductsCount === 'number' && raw.totalProductsCount > productsList.length);
          const shouldDeferSubcollection = Boolean(
            options?.onSubcollectionProducts && productsList.length > 0 && hasOverflowProducts
          );
          if ((productsList.length === 0 || hasOverflowProducts) && !shouldDeferSubcollection) {
            try {
              const productsSubCol = collection(db, 'stores', storeIdToFetch, 'products');
              const productsSnap = await getDocs(productsSubCol);
              if (!productsSnap.empty) {
                const subColProducts: Product[] = [];
                productsSnap.forEach((pDoc) => subColProducts.push(pDoc.data() as Product));
                if (subColProducts.length > productsList.length) {
                  productsList = subColProducts;
                }
              }
            } catch (pErr) {
              console.warn('Subcollection products fetch notice:', pErr);
            }
          }

          // Preserve cached local orders and non-empty local products strictly for the SAME storeId (never by slug)
          const existingStore = this.getStoreById(storeIdToFetch);
          const cachedOrders: Order[] = existingStore?.orders || [];

          // CRITICAL SAFEGUARD: Never truncate or overwrite products with a smaller list if local store or IndexedDB has the full catalog
          if (existingStore && Array.isArray(existingStore.products) && existingStore.products.length > productsList.length) {
            productsList = existingStore.products;
          }
          if (typeof window !== 'undefined' && storeIdToFetch) {
            try {
              const idbProds = await LargeCatalogStorage.getStoreProducts(storeIdToFetch);
              if (Array.isArray(idbProds) && idbProds.length > productsList.length) {
                productsList = idbProds;
              }
            } catch {}
          }

          // If the authenticated merchant owns this store, fetch latest live orders and private secrets
          let liveOrders: Order[] = cachedOrders;
          let hydratedSettings: StoreSettings = { ...DEFAULT_SETTINGS, ...(raw.settings || {}) };
          if (auth.currentUser && (raw.ownerId === auth.currentUser.uid || raw.ownerId === 'merchant_user')) {
            try {
              const cloudOrders = await this.fetchStoreOrdersFromFirestore(storeIdToFetch);
              if (cloudOrders.length > 0) {
                const ordersMap = new Map<string, Order>();
                cloudOrders.forEach((o) => {
                  if (o?.id) ordersMap.set(o.id, o);
                });
                cachedOrders.forEach((o) => {
                  if (o?.id && !ordersMap.has(o.id)) ordersMap.set(o.id, o);
                });
                liveOrders = Array.from(ordersMap.values()).slice(0, 150);
              }
            } catch (ordErr) {
              console.warn('Orders subcollection fetch notice in fetchStoreFromFirestore:', ordErr);
            }

            try {
              const [privConfigSnap, privPaymentSnap, privNotifSnap] = await Promise.all([
                getDoc(doc(db, 'stores', storeIdToFetch, 'private', 'config')),
                getDoc(doc(db, 'stores', storeIdToFetch, 'private', 'payment')),
                getDoc(doc(db, 'stores', storeIdToFetch, 'private', 'notifications')),
              ]);
              if (privConfigSnap.exists()) {
                const privData = privConfigSnap.data() || {};
                hydratedSettings = {
                  ...hydratedSettings,
                  promoCodes: privData.promoCodes || hydratedSettings.promoCodes || [],
                  orderNotificationEmail: privData.orderNotificationEmail || hydratedSettings.orderNotificationEmail || '',
                  googleWebAppUrl: privData.googleWebAppUrl || hydratedSettings.googleWebAppUrl || '',
                  bankDetails: privData.bankDetails || hydratedSettings.bankDetails,
                  driverName: privData.driverName ?? hydratedSettings.driverName,
                  driverPhone: privData.driverPhone ?? hydratedSettings.driverPhone,
                  driverFee: privData.driverFee !== undefined ? privData.driverFee : hydratedSettings.driverFee,
                  notificationWebhookUrl: privData.notificationWebhookUrl || hydratedSettings.notificationWebhookUrl,
                  telegramBotToken: privData.telegramBotToken || hydratedSettings.telegramBotToken || '',
                  telegramChatId: privData.telegramChatId || hydratedSettings.telegramChatId || '',
                };
              }
              if (privNotifSnap.exists()) {
                const notifData = privNotifSnap.data() || {};
                hydratedSettings = {
                  ...hydratedSettings,
                  telegramBotToken: notifData.telegramBotToken || hydratedSettings.telegramBotToken || '',
                  telegramChatId: notifData.telegramChatId || hydratedSettings.telegramChatId || '',
                  notificationWebhookUrl: notifData.notificationWebhookUrl || hydratedSettings.notificationWebhookUrl || '',
                };
              }
              if (privPaymentSnap.exists()) {
                const payData = privPaymentSnap.data() || {};
                hydratedSettings = {
                  ...hydratedSettings,
                  paylinkApiId: payData.paylinkApiId || hydratedSettings.paylinkApiId || '',
                  paylinkSecretKey: payData.paylinkSecretKey || hydratedSettings.paylinkSecretKey || '',
                };
              }
            } catch (privErr) {
              console.warn('Private docs fetch notice in fetchStoreFromFirestore:', privErr);
            }
          }

          const storeData: StoreInstance & {
            _catalogTruncatedInLocalStorage?: boolean;
            totalProductsCount?: number;
          } = {
            ...(raw as StoreInstance),
            settings: hydratedSettings,
            products: productsList,
            orders: liveOrders,
          };
          const expectedTotal =
            typeof (raw as any).totalProductsCount === 'number'
              ? (raw as any).totalProductsCount
              : productsList.length;
          if (productsList.length >= expectedTotal) {
            delete storeData._catalogTruncatedInLocalStorage;
            storeData.totalProductsCount = productsList.length;
          } else {
            storeData._catalogTruncatedInLocalStorage = true;
          }
          this.cacheStoreLocally(storeData);

          // Progressive Phase 2: Hydrate overflow /products subcollection in background without blocking initial render
          if (shouldDeferSubcollection && storeIdToFetch) {
            const targetId = storeIdToFetch;
            const onFull = options?.onSubcollectionProducts;
            const productsSubCol = collection(db, 'stores', targetId, 'products');
            getDocs(productsSubCol)
              .then((productsSnap) => {
                if (productsSnap.empty) return;
                const subColProducts: Product[] = [];
                productsSnap.forEach((pDoc) => subColProducts.push(pDoc.data() as Product));
                if (subColProducts.length > storeData.products.length) {
                  const fullStore: StoreInstance & {
                    _catalogTruncatedInLocalStorage?: boolean;
                    totalProductsCount?: number;
                  } = {
                    ...storeData,
                    products: subColProducts,
                    totalProductsCount: subColProducts.length,
                  };
                  delete fullStore._catalogTruncatedInLocalStorage;
                  this.cacheStoreLocally(fullStore);
                  if (onFull) onFull(fullStore);
                }
              })
              .catch((pErr) => {
                console.warn('Background subcollection products fetch notice:', pErr);
              });
          }

          return storeData;
        }
      } catch (err) {
        console.warn('Firestore fetchStore error:', err);
      } finally {
        inFlightStoreFetches.delete(cacheKey);
      }
      return null;
    })();

    inFlightStoreFetches.set(cacheKey, fetchPromise);
    return fetchPromise;
  }

  private static dispatchSyncStatus(status: CloudSyncStatus): void {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('storelink_sync_status', { detail: status }));
    }
  }

  /**
   * Sync a store's public catalog & settings to Cloud Firestore.
   * Strips `orders` from the `/stores/{storeId}` document to comply with Firestore PII security rules.
   */
  static async syncStoreToFirestore(store: StoreInstance): Promise<boolean> {
    if (!isFirebaseConfigured || !auth.currentUser) {
      this.dispatchSyncStatus('local_only');
      return false;
    }

    // Auto-claim if the store has a generic guest/merchant_user ownerId
    if (store.ownerId === 'guest' || store.ownerId === 'merchant_user') {
      store.ownerId = auth.currentUser.uid;
    }

    if (store.ownerId !== auth.currentUser.uid) {
      console.warn(`Sync skipped: store owner (${store.ownerId}) does not match current user (${auth.currentUser.uid})`);
      this.dispatchSyncStatus('local_only');
      return false;
    }

    try {
      this.dispatchSyncStatus('syncing');

      // 1. Separate public settings from private merchant config & payment/notification secrets (S4)
      // Keep bankDetails in publicSettings so shoppers can view the merchant's IBAN at checkout when Bank Transfer is enabled.
      // Strictly strip paylinkSecretKey, paylinkApiId, telegramBotToken, and telegramChatId from public /stores/{storeId}.
      const {
        promoCodes = [],
        orderNotificationEmail = '',
        googleWebAppUrl = '',
        driverName = null,
        driverPhone = null,
        driverFee = null,
        notificationWebhookUrl = null,
        paylinkApiId = '',
        paylinkSecretKey = '',
        telegramBotToken = '',
        telegramChatId = '',
        ...publicSettings
      } = store.settings;
      const bankDetails = store.settings.bankDetails ?? null;
      const isTruncatedLocalSlice = this.isStoreCatalogTruncated(store);
      const {
        orders: _orders,
        products = [],
        _catalogTruncatedInLocalStorage: _ignoredTruncFlag,
        ...publicStoreData
      } = store as StoreInstance & { _catalogTruncatedInLocalStorage?: boolean };

      // Clean products in a single JSON pass (avoids 5,000 individual JSON.parse/stringify calls)
      const cleanJson = JSON.stringify(products || []);
      const cleanProducts: Product[] = JSON.parse(cleanJson);

      // Firestore has a strict 1MB document limit.
      // Use proportional O(N) byte-budget sizing when catalog exceeds 750KB instead of repeated full-array JSON.stringify loops.
      let mainDocProducts: Product[] = cleanProducts;
      let hasSubcollectionProducts = false;
      if (!isTruncatedLocalSlice && cleanJson.length > 750000 && cleanProducts.length > 0) {
        hasSubcollectionProducts = true;
        const avgBytesPerItem = Math.max(120, Math.ceil(cleanJson.length / cleanProducts.length));
        let fitLimit = Math.max(100, Math.min(cleanProducts.length, Math.floor(700000 / avgBytesPerItem)));
        while (fitLimit > 100 && JSON.stringify(cleanProducts.slice(0, fitLimit)).length > 750000) {
          fitLimit = Math.floor(fitLimit * 0.85);
        }
        mainDocProducts = cleanProducts.slice(0, fitLimit);
      }

      // CRITICAL DATA-SAFETY GUARD: If this store object is a truncated 50-item localStorage preview slice,
      // sync ONLY settings/metadata and NEVER overwrite or delete the full product catalog in Firestore.
      const publicPayload = JSON.parse(
        JSON.stringify({
          ...publicStoreData,
          ...(isTruncatedLocalSlice
            ? {}
            : {
                products: mainDocProducts,
                totalProductsCount: cleanProducts.length,
                hasSubcollectionProducts,
              }),
          settings: publicSettings,
          storeName: store.settings.storeName || 'متجر إلكتروني',
          updatedAt: new Date().toISOString(),
        })
      );

      const docRef = doc(db, 'stores', store.id);
      await setDoc(docRef, publicPayload, { merge: true });

      // 2. Sync private config subcollection /stores/{id}/private/config
      const nowIso = new Date().toISOString();
      const privateRef = doc(db, 'stores', store.id, 'private', 'config');
      const cleanPrivatePayload = JSON.parse(
        JSON.stringify({
          promoCodes,
          orderNotificationEmail,
          googleWebAppUrl,
          bankDetails,
          driverName,
          driverPhone,
          driverFee,
          notificationWebhookUrl,
          telegramBotToken,
          telegramChatId,
          updatedAt: nowIso,
        })
      );
      await setDoc(privateRef, cleanPrivatePayload, { merge: true });

      // 2b. Sync payment secrets to /stores/{id}/private/payment (read by serverless payment APIs)
      const privatePaymentRef = doc(db, 'stores', store.id, 'private', 'payment');
      const cleanPaymentPayload = JSON.parse(
        JSON.stringify({
          paylinkApiId,
          paylinkSecretKey,
          updatedAt: nowIso,
        })
      );
      await setDoc(privatePaymentRef, cleanPaymentPayload, { merge: true });

      // 2c. Sync notification secrets to /stores/{id}/private/notifications
      const privateNotificationsRef = doc(db, 'stores', store.id, 'private', 'notifications');
      const cleanNotificationsPayload = JSON.parse(
        JSON.stringify({
          telegramBotToken,
          telegramChatId,
          notificationWebhookUrl,
          updatedAt: nowIso,
        })
      );
      await setDoc(privateNotificationsRef, cleanNotificationsPayload, { merge: true });

      // 3. Sync products to subcollection /stores/{id}/products/{productId} (S10)
      // Skip rewriting 5,000+ product documents if the products array reference has not changed since the last cloud sync
      // or if we only hold a truncated localStorage slice.
      if (!isTruncatedLocalSlice && lastSyncedFirestoreProductsRef.get(store.id) !== products) {
        try {
          const productsSubCol = collection(db, 'stores', store.id, 'products');
          const existingProductsSnap = await getDocs(productsSubCol);
          const currentProdIds = new Set((products || []).map((p) => p.id));
          const deletePromises: Promise<void>[] = [];
          existingProductsSnap.forEach((pDoc) => {
            if (!currentProdIds.has(pDoc.id)) {
              deletePromises.push(deleteDoc(pDoc.ref));
            }
          });
          await Promise.all(deletePromises);

          if (Array.isArray(cleanProducts) && cleanProducts.length > 0) {
            // Use Firestore writeBatch for high-throughput batch writes (up to 400 operations per batch)
            const batchSize = 400;
            for (let i = 0; i < cleanProducts.length; i += batchSize) {
              const batchChunk = cleanProducts.slice(i, i + batchSize);
              const batch = writeBatch(db);
              for (const prod of batchChunk) {
                const prodRef = doc(db, 'stores', store.id, 'products', prod.id);
                batch.set(prodRef, prod, { merge: true });
              }
              await batch.commit();
            }
          }
          lastSyncedFirestoreProductsRef.set(store.id, products);
        } catch (prodErr) {
          console.warn('Subcollection products sync notice:', prodErr);
        }
      }

      // 4. Register slug in /slugs/{slug} (S6) — create only when missing since firestore.rules disallows update
      if (store.slug && store.slug !== 'aurora') {
        try {
          const slugRef = doc(db, 'slugs', store.slug.toLowerCase().trim());
          const existingSlugSnap = await getDoc(slugRef);
          if (!existingSlugSnap.exists()) {
            const cleanSlugPayload = JSON.parse(
              JSON.stringify({
                storeId: store.id,
                ownerId: store.ownerId,
                createdAt: store.createdAt || new Date().toISOString(),
              })
            );
            await setDoc(slugRef, cleanSlugPayload);
          }
        } catch (slugRegErr) {
          console.warn('Slug registry sync notice:', slugRegErr);
        }
      }

      this.dispatchSyncStatus('synced');
      return true;
    } catch (err) {
      console.error('Could not sync store to Firestore:', err);
      this.dispatchSyncStatus('error');
      return false;
    }
  }

  /**
   * Debounced wrapper around syncStoreToFirestore to prevent write contention
   * when merchants rapidly edit settings, policies, or product stock.
   */
  static scheduleStoreSync(store: StoreInstance, delayMs: number = 450): void {
    if (!isFirebaseConfigured || !auth.currentUser || store.ownerId !== auth.currentUser.uid) {
      this.dispatchSyncStatus('local_only');
      return;
    }
    this.dispatchSyncStatus('syncing');
    const prevTimer = syncDebounceTimers.get(store.id);
    if (prevTimer) {
      clearTimeout(prevTimer);
    }
    const timer = setTimeout(() => {
      syncDebounceTimers.delete(store.id);
      this.syncStoreToFirestore(store).catch(console.warn);
    }, delayMs);
    syncDebounceTimers.set(store.id, timer);
  }

  /**
   * Fetch all stores belonging to a merchant from Firestore in parallel.
   * When an explicit storefront URL (`?store=<slug>`, `/s/<slug>`, or custom domain) is open
   * or `preserveActiveStore` is passed, caches the merchant's stores without hijacking `ACTIVE_STORE_KEY`.
   */
  static async fetchUserStoresFromFirestore(
    ownerId: string,
    options?: { preserveActiveStore?: boolean; skipLargeSubcollectionHydration?: boolean }
  ): Promise<StoreInstance[]> {
    if (!ownerId || !isFirebaseConfigured) return [];
    const shouldPreserveActive = Boolean(options?.preserveActiveStore || hasExplicitStorefrontRoute());
    const skipLargeSubcollection = Boolean(options?.skipLargeSubcollectionHydration || shouldPreserveActive);
    let currentActiveIdAtStart: string | null = null;
    try {
      currentActiveIdAtStart = localStorage.getItem(ACTIVE_STORE_KEY);
    } catch {}
    try {
      const storesCol = collection(db, 'stores');
      const q = query(storesCol, where('ownerId', '==', ownerId), limit(20));
      const querySnap = await getDocs(q);

      const userStores = await Promise.all(
        querySnap.docs.map(async (d) => {
          const raw = d.data() as StoreInstance;
          const orders = await this.fetchStoreOrdersFromFirestore(raw.id);

          // Fetch products: Load /products subcollection whenever main doc is empty OR flagged with overflow products,
          // unless we are passively hydrating in the background on an explicit storefront URL for a different store.
          let productsList: Product[] = Array.isArray(raw.products) ? raw.products : [];
          const hasOverflowProducts =
            (raw as any).hasSubcollectionProducts === true ||
            (typeof (raw as any).totalProductsCount === 'number' &&
              (raw as any).totalProductsCount > productsList.length);
          const shouldHydrateSubcollection =
            (productsList.length === 0 || hasOverflowProducts) &&
            (!skipLargeSubcollection || raw.id === currentActiveIdAtStart);
          if (shouldHydrateSubcollection) {
            try {
              const productsSubCol = collection(db, 'stores', raw.id, 'products');
              const productsSnap = await getDocs(productsSubCol);
              if (!productsSnap.empty) {
                const subColProducts: Product[] = [];
                productsSnap.forEach((pDoc) => subColProducts.push(pDoc.data() as Product));
                if (subColProducts.length > productsList.length) {
                  productsList = subColProducts;
                }
              }
            } catch (pErr) {
              console.warn('Subcollection products fetch notice in user stores:', pErr);
            }
          }

          // Fetch private config, payment, and notification subcollections
          let mergedSettings = { ...DEFAULT_SETTINGS, ...(raw.settings || {}) };
          try {
            const [privSnap, privPaymentSnap, privNotifSnap] = await Promise.all([
              getDoc(doc(db, 'stores', raw.id, 'private', 'config')),
              getDoc(doc(db, 'stores', raw.id, 'private', 'payment')),
              getDoc(doc(db, 'stores', raw.id, 'private', 'notifications')),
            ]);
            if (privSnap.exists()) {
              const privData = privSnap.data();
              mergedSettings = {
                ...mergedSettings,
                promoCodes: privData.promoCodes || mergedSettings.promoCodes || [],
                orderNotificationEmail: privData.orderNotificationEmail || mergedSettings.orderNotificationEmail || '',
                googleWebAppUrl: privData.googleWebAppUrl || mergedSettings.googleWebAppUrl || '',
                bankDetails: privData.bankDetails || mergedSettings.bankDetails,
                driverName: privData.driverName || mergedSettings.driverName,
                driverPhone: privData.driverPhone || mergedSettings.driverPhone,
                driverFee: privData.driverFee !== undefined ? privData.driverFee : mergedSettings.driverFee,
                notificationWebhookUrl: privData.notificationWebhookUrl || mergedSettings.notificationWebhookUrl,
                telegramBotToken: privData.telegramBotToken || mergedSettings.telegramBotToken || '',
                telegramChatId: privData.telegramChatId || mergedSettings.telegramChatId || '',
              };
            }
            if (privNotifSnap.exists()) {
              const notifData = privNotifSnap.data();
              mergedSettings = {
                ...mergedSettings,
                telegramBotToken: notifData.telegramBotToken || mergedSettings.telegramBotToken || '',
                telegramChatId: notifData.telegramChatId || mergedSettings.telegramChatId || '',
                notificationWebhookUrl: notifData.notificationWebhookUrl || mergedSettings.notificationWebhookUrl || '',
              };
            }
            if (privPaymentSnap.exists()) {
              const payData = privPaymentSnap.data();
              mergedSettings = {
                ...mergedSettings,
                paylinkApiId: payData.paylinkApiId || mergedSettings.paylinkApiId || '',
                paylinkSecretKey: payData.paylinkSecretKey || mergedSettings.paylinkSecretKey || '',
              };
            }
          } catch (privErr) {
            console.warn('Private config fetch notice in user stores:', privErr);
          }

          return {
            ...raw,
            settings: mergedSettings,
            products: productsList,
            orders,
            policies: Array.isArray(raw.policies) && raw.policies.length > 0 ? raw.policies : DEFAULT_POLICIES,
          };
        })
      );

      if (userStores.length > 0) {
        const existing = this.getAllStores();
        const mergedMap = new Map<string, StoreInstance>();

        // Put user's own stores first in the cache, safely preserving local products if cloud has fewer or none
        userStores.forEach((cloudStore) => {
          const localStore = existing.find((e) => e.id === cloudStore.id);
          let resolvedProducts = cloudStore.products || [];
          const cloudExpectedTotal =
            typeof (cloudStore as any).totalProductsCount === 'number'
              ? (cloudStore as any).totalProductsCount
              : resolvedProducts.length;
          const cloudSkippedOverflow =
            skipLargeSubcollection &&
            cloudStore.id !== currentActiveIdAtStart &&
            ((cloudStore as any).hasSubcollectionProducts === true ||
              cloudExpectedTotal > resolvedProducts.length);
          if (localStore && (localStore.products || []).length > resolvedProducts.length) {
            resolvedProducts = localStore.products;
            // Only backfill repair to Firestore when we actually fetched the full cloud catalog
            if (
              !cloudSkippedOverflow &&
              !this.isStoreCatalogTruncated(localStore) &&
              auth.currentUser &&
              cloudStore.ownerId === auth.currentUser.uid
            ) {
              this.syncStoreToFirestore({ ...cloudStore, products: resolvedProducts }).catch(console.warn);
            }
          }

          const mergedStore: StoreInstance & {
            _catalogTruncatedInLocalStorage?: boolean;
            totalProductsCount?: number;
          } = {
            ...cloudStore,
            products: resolvedProducts,
          };
          if (resolvedProducts.length >= cloudExpectedTotal && !cloudSkippedOverflow) {
            delete mergedStore._catalogTruncatedInLocalStorage;
            mergedStore.totalProductsCount = resolvedProducts.length;
          } else if (cloudExpectedTotal > resolvedProducts.length) {
            mergedStore._catalogTruncatedInLocalStorage = true;
            mergedStore.totalProductsCount = cloudExpectedTotal;
          }

          mergedMap.set(cloudStore.id, mergedStore);
        });

        existing.forEach((s) => {
          if (!mergedMap.has(s.id)) {
            mergedMap.set(s.id, s);
          }
        });
        const mergedList = Array.from(mergedMap.values());
        this.saveAllStores(mergedList);

        // Only auto-switch ACTIVE_STORE_KEY when NO explicit storefront URL is pinned
        const preserveNow = Boolean(options?.preserveActiveStore || hasExplicitStorefrontRoute());
        if (!preserveNow) {
          const activeId = localStorage.getItem(ACTIVE_STORE_KEY);
          const currentActive = existing.find((s) => s.id === activeId);
          if (!activeId || activeId === 'store_aurora_01' || (currentActive && currentActive.ownerId !== ownerId)) {
            this.setActiveStoreId(userStores[0].id);
          }
        }
      }
      return userStores;
    } catch (err) {
      console.warn('Could not fetch user stores from Firestore:', err);
      return [];
    }
  }

  /**
   * Fetch orders for a store from `/stores/{storeId}/orders` (Owner only)
   */
  static async fetchStoreOrdersFromFirestore(storeId: string, limitCount = 300): Promise<Order[]> {
    if (!storeId || !isFirebaseConfigured || !auth.currentUser) return [];
    try {
      const ordersCol = collection(db, 'stores', storeId, 'orders');
      let snap: any;
      try {
        const q = query(ordersCol, orderBy('timestamp', 'desc'), limit(limitCount));
        snap = await getDocs(q);
      } catch {
        // Fallback without orderBy in case documents lack timestamp field
        const fallbackQ = query(ordersCol, limit(limitCount));
        snap = await getDocs(fallbackQ);
      }
      const list: Order[] = [];
      snap.forEach((d: any) => {
        const raw = d.data();
        list.push({
          id: d.id,
          ...raw,
          timestamp: raw.timestamp || raw.createdAt || new Date().toISOString(),
        } as Order);
      });
      list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      return list;
    } catch (err) {
      console.warn('Could not fetch store orders from Firestore:', err);
      return [];
    }
  }

  /**
   * Subscribe in real-time (`onSnapshot`) to a store's orders subcollection for the merchant dashboard
   */
  static subscribeToStoreOrders(
    storeId: string,
    onOrdersUpdated: (orders: Order[], newOrdersCount: number, newOrders?: Order[]) => void
  ): Unsubscribe | null {
    if (!storeId || !isFirebaseConfigured || !auth.currentUser || storeId === 'store_aurora_01') {
      return null;
    }
    try {
      let isInitialSnapshot = true;
      let knownOrderIds = new Set<string>();
      const listenerStartedAt = Date.now();
      const ordersCol = collection(db, 'stores', storeId, 'orders');
      const q = query(ordersCol, orderBy('timestamp', 'desc'), limit(150));

      return onSnapshot(
        q,
        (snap) => {
          const list: Order[] = [];
          const newOrders: Order[] = [];

          snap.forEach((d) => {
            const raw = d.data();
            const ord: Order = {
              id: d.id,
              ...raw,
              timestamp: raw.timestamp || raw.createdAt || new Date().toISOString(),
            } as Order;
            list.push(ord);
            if (!isInitialSnapshot && !knownOrderIds.has(ord.id)) {
              // Only alert for orders created after the listener started (with 60s clock-skew tolerance)
              const ts = new Date(ord.timestamp).getTime();
              if (!Number.isFinite(ts) || ts >= listenerStartedAt - 60_000) {
                newOrders.push(ord);
              }
            }
          });

          knownOrderIds = new Set(list.map((o) => o.id));
          isInitialSnapshot = false;
          list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
          onOrdersUpdated(list, newOrders.length, newOrders);
        },
        (err) => {
          console.warn('Real-time order listener notice:', err);
        }
      );
    } catch (err) {
      console.warn('Could not attach order listener:', err);
      return null;
    }
  }

  /**
   * Synchronizes live orders fetched/streamed from Firestore into the local StoreManager cache
   * without triggering a redundant Firestore write or losing freshly received orders during sync events.
   */
  static syncCachedOrders(storeId: string, liveOrders: Order[]): void {
    if (!storeId || !Array.isArray(liveOrders)) return;
    const deduped = deduplicateOrders(liveOrders).slice(0, 300);
    const all = this.getAllStores();
    const idx = all.findIndex((s) => s.id === storeId);
    if (idx >= 0) {
      const updated = [...all];
      updated[idx] = {
        ...updated[idx],
        orders: deduped,
      };
      this.saveAllStores(updated, { skipLocalServerSync: true });
    }
  }

  /**
   * Submit a new customer order to `/stores/{storeId}/orders/{orderId}`
   * and decrement local product stock quantities if tracked.
   */
  static async submitOrderToStore(storeId: string, order: Order): Promise<boolean> {
    const store = this.getStoreById(storeId);
    if (store) {
      const cleanTargetId = order.id.toUpperCase().trim();
      const existingIdx = (store.orders || []).findIndex(
        (o) => o.id.toUpperCase().trim() === cleanTargetId
      );
      let stockChanged = false;

      if (existingIdx >= 0) {
        // Order already registered in store! Update in-place without adding duplicate or double-decrementing stock
        store.orders[existingIdx] = { ...store.orders[existingIdx], ...order };
      } else {
        // Net new order: prepend and decrement inventory stock once
        store.orders = [order, ...(store.orders || [])].slice(0, 150);

        // O(I + P) stock decrement via Map — only clones products array if stock actually changed
        if (Array.isArray(store.products) && Array.isArray(order.items) && order.items.length > 0) {
          const orderedQtyById = new Map<string, number>();
          for (const item of order.items) {
            if (!item?.productId) continue;
            orderedQtyById.set(
              item.productId,
              (orderedQtyById.get(item.productId) || 0) + (Number(item.quantity) || 0)
            );
          }

          if (orderedQtyById.size > 0) {
            let nextProducts: Product[] | null = null;
            for (let i = 0; i < store.products.length; i++) {
              const prod = store.products[i];
              const orderedQty = orderedQtyById.get(prod.id);
              if (orderedQty && orderedQty > 0 && typeof prod.stockQuantity === 'number') {
                if (!nextProducts) {
                  nextProducts = store.products.slice();
                }
                stockChanged = true;
                const remaining = Math.max(0, Math.round((prod.stockQuantity - orderedQty) * 1000) / 1000);
                nextProducts[i] = {
                  ...prod,
                  stockQuantity: remaining,
                  inStock: remaining > 0 ? prod.inStock : false,
                };
              }
            }
            if (nextProducts) {
              store.products = nextProducts;
            }
          }
        }
      }

      // Ensure orders list is strictly deduplicated
      store.orders = deduplicateOrders(store.orders);

      const all = this.getAllStores();
      const idx = all.findIndex((s) => s.id === storeId);
      if (idx >= 0) {
        all[idx] = store;
        this.saveAllStores(all);
      }

      if (store.id === localStorage.getItem(ACTIVE_STORE_KEY)) {
        if (stockChanged) {
          StoreStorage.saveProducts(store.products || [], store.id);
        }
        StoreStorage.saveOrders(store.orders || [], store.id);
      }

      if (stockChanged && auth.currentUser && store.ownerId === auth.currentUser.uid) {
        this.scheduleStoreSync(store);
      }
    }

    // Production order & tracking writes are strictly server-authoritative via /api/createOrder (Admin SDK).
    // Local cache update above keeps optimistic UI and demo/offline mode functional without direct Firestore writes.
    return true;
  }

  /**
   * Lookup a single order by exact ID for customer order tracking
   */
  static async lookupOrderById(storeId: string, orderId: string, localOrders: Order[] = []): Promise<Order | null> {
    const cleanId = orderId.toUpperCase().trim().replace('#', '');
    if (!cleanId) return null;

    const localMatch = localOrders.find((o) => o.id.toUpperCase().trim() === cleanId);
    if (localMatch) return localMatch;

    if (typeof fetch === 'function' && typeof window !== 'undefined' && window.location?.origin) {
      try {
        const url = apiUrl(`/api/tracking?orderId=${encodeURIComponent(cleanId)}`);
        const res = await fetch(url);
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.tracking) {
            const trackData = json.tracking;
            const mappedOrder: Order = {
              id: trackData.orderId || cleanId,
              timestamp: trackData.timestamp || new Date().toISOString(),
              customerName: 'عميل المتجر',
              customerPhone: '***',
              city: '',
              deliveryAddress: '',
              deliveryType: trackData.deliveryType || 'delivery',
              paymentMethod: trackData.paymentMethod || 'الدفع عند الاستلام',
              itemsSummary: trackData.itemsSummary || '',
              items: [],
              subtotal: (trackData.grandTotal || 0) - (trackData.shippingFee || 0),
              shippingFee: trackData.shippingFee || 0,
              grandTotal: trackData.grandTotal || 0,
              status: trackData.status || 'Received',
              trackingNotes: trackData.trackingNotes,
              courierName: trackData.courierName,
              courierPhone: trackData.courierPhone,
              trackingNumber: trackData.trackingNumber,
              trackingUrl: trackData.trackingUrl,
              driverDeliveredAt: trackData.driverDeliveredAt,
              deliveryPin: trackData.deliveryPin || undefined,
              returnEligibleUntil: trackData.returnEligibleUntil,
              returnStatus: trackData.returnStatus,
              returnReason: trackData.returnReason,
            };
            return mappedOrder;
          }
        }
      } catch (apiErr) {
        console.warn('API /api/tracking notice:', apiErr);
      }
    }

    if (isFirebaseConfigured) {
      try {
        const trackingRef = doc(db, 'tracking', cleanId);
        const snap = await getDoc(trackingRef);
        if (snap.exists()) {
          const trackData = snap.data();
          const mappedOrder: Order = {
            id: trackData.orderId || cleanId,
            timestamp: trackData.timestamp || new Date().toISOString(),
            customerName: 'عميل المتجر',
            customerPhone: trackData.phoneLast4 ? `***-****-${trackData.phoneLast4}` : '***',
            city: '',
            deliveryAddress: '',
            deliveryType: trackData.deliveryType || 'delivery',
            paymentMethod: trackData.paymentMethod || 'الدفع عند الاستلام',
            itemsSummary: trackData.itemsSummary || '',
            items: [],
            subtotal: (trackData.grandTotal || 0) - (trackData.shippingFee || 0),
            shippingFee: trackData.shippingFee || 0,
            grandTotal: trackData.grandTotal || 0,
            status: trackData.status || 'Received',
            trackingNotes: trackData.trackingNotes,
            courierName: trackData.courierName,
            courierPhone: trackData.courierPhone,
            trackingNumber: trackData.trackingNumber,
            trackingUrl: trackData.trackingUrl,
            driverDeliveredAt: trackData.driverDeliveredAt,
            deliveryPin: trackData.deliveryPin || undefined,
            returnEligibleUntil: trackData.returnEligibleUntil,
            returnStatus: trackData.returnStatus,
            returnReason: trackData.returnReason,
          };
          return mappedOrder;
        }
      } catch {}
    }
    return null;
  }

  /**
   * Update order status or tracking notes (Owner only)
   */
  static async updateOrderInStore(
    storeId: string, 
    updatedOrder: Order,
    options?: { restockItems?: boolean; source?: 'merchant' | 'driver'; deliveryPin?: string; dispatchToken?: string }
  ): Promise<boolean> {
    const store = this.getStoreById(storeId);
    if (store && Array.isArray(store.orders)) {
      const cleanTargetId = updatedOrder.id.toUpperCase().trim();
      const existing = store.orders.some((o) => o.id.toUpperCase().trim() === cleanTargetId);
      if (existing) {
        store.orders = store.orders.map((o) =>
          o.id.toUpperCase().trim() === cleanTargetId ? updatedOrder : o
        );
      } else {
        store.orders = [updatedOrder, ...store.orders];
      }
      store.orders = deduplicateOrders(store.orders);
      const all = this.getAllStores();
      const sIdx = all.findIndex((s) => s.id === storeId);
      if (sIdx >= 0) {
        all[sIdx] = store;
        this.saveAllStores(all);
      }
      if (store.id === localStorage.getItem(ACTIVE_STORE_KEY)) {
        StoreStorage.saveOrders(store.orders, store.id);
      }
    }

    const isNodeTestEnv = isNodeTestEnvironment();

    // 1. Try secure serverless endpoint /api/updateOrderStatus first
    if (!isNodeTestEnv && typeof fetch === 'function' && typeof window !== 'undefined' && window.location?.origin && storeId !== 'store_aurora_01') {
      try {
        let token: string | null = null;
        if (auth.currentUser) {
          try {
            token = await auth.currentUser.getIdToken();
          } catch {}
        }

        const endpoint = apiUrl('/api/updateOrderStatus');
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            storeId,
            orderId: updatedOrder.id,
            status: updatedOrder.status,
            trackingNotes: updatedOrder.trackingNotes,
            courierName: updatedOrder.courierName,
            courierPhone: updatedOrder.courierPhone,
            trackingNumber: updatedOrder.trackingNumber,
            trackingUrl: updatedOrder.trackingUrl,
            driverCashCollected: updatedOrder.driverCashCollected,
            driverDeliveredAt: updatedOrder.driverDeliveredAt,
            driverSettled: updatedOrder.driverSettled,
            deliveryPin: options?.deliveryPin || updatedOrder.deliveryPin,
            dispatchToken: options?.dispatchToken,
            returnReason: updatedOrder.returnReason,
            returnNotes: updatedOrder.returnNotes,
            returnItems: updatedOrder.returnItems,
            returnStatus: updatedOrder.returnStatus,
            restockItems: options?.restockItems,
            source: options?.source || 'merchant',
          }),
        });

        if (res.ok) {
          const contentType = res.headers.get('content-type') || '';
          if (contentType.includes('application/json')) {
            const data = await res.json();
            if (data.success) {
              return true;
            }
          }
        }
      } catch (apiErr) {
        console.warn('API /api/updateOrderStatus offline or unreachable, using direct Firestore update:', apiErr);
      }
    }

    // 2. Direct client Firestore update (Owner or Driver) using granular updateDoc
    if (isNodeTestEnv || !isFirebaseConfigured || (!auth.currentUser && options?.source !== 'driver')) return false;
    try {
      const orderRef = doc(db, 'stores', storeId, 'orders', updatedOrder.id);
      const updatePayload: Record<string, any> = {
        status: updatedOrder.status,
        updatedAt: new Date().toISOString(),
      };
      if (updatedOrder.trackingNotes !== undefined) updatePayload.trackingNotes = updatedOrder.trackingNotes;
      if (updatedOrder.courierName !== undefined) updatePayload.courierName = updatedOrder.courierName;
      if (updatedOrder.courierPhone !== undefined) updatePayload.courierPhone = updatedOrder.courierPhone;
      if (updatedOrder.trackingNumber !== undefined) updatePayload.trackingNumber = updatedOrder.trackingNumber;
      if (updatedOrder.trackingUrl !== undefined) updatePayload.trackingUrl = updatedOrder.trackingUrl;
      if (updatedOrder.driverDeliveredAt !== undefined) updatePayload.driverDeliveredAt = updatedOrder.driverDeliveredAt;
      if (updatedOrder.driverCashCollected !== undefined) updatePayload.driverCashCollected = updatedOrder.driverCashCollected;
      if (updatedOrder.driverSettled !== undefined) updatePayload.driverSettled = updatedOrder.driverSettled;
      if (updatedOrder.driverSettledAt !== undefined) updatePayload.driverSettledAt = updatedOrder.driverSettledAt;
      if (updatedOrder.returnEligibleUntil !== undefined) updatePayload.returnEligibleUntil = updatedOrder.returnEligibleUntil;
      if (updatedOrder.returnRequestedAt !== undefined) updatePayload.returnRequestedAt = updatedOrder.returnRequestedAt;
      if (updatedOrder.returnReason !== undefined) updatePayload.returnReason = updatedOrder.returnReason;
      if (updatedOrder.returnNotes !== undefined) updatePayload.returnNotes = updatedOrder.returnNotes;
      if (updatedOrder.returnStatus !== undefined) updatePayload.returnStatus = updatedOrder.returnStatus;
      if (updatedOrder.returnItems !== undefined) updatePayload.returnItems = updatedOrder.returnItems;
      if (updatedOrder.returnedAt !== undefined) updatePayload.returnedAt = updatedOrder.returnedAt;

      await updateDoc(orderRef, updatePayload);

      // Also sync minimal public tracking projection directly in Firestore
      try {
        const trackingRef = doc(db, 'tracking', updatedOrder.id);
        const trackingPayload: Record<string, any> = {
          status: updatedOrder.status,
          updatedAt: new Date().toISOString(),
        };
        if (updatedOrder.trackingNotes !== undefined) trackingPayload.trackingNotes = updatedOrder.trackingNotes;
        if (updatedOrder.driverDeliveredAt !== undefined) trackingPayload.driverDeliveredAt = updatedOrder.driverDeliveredAt;
        if (updatedOrder.returnEligibleUntil !== undefined) trackingPayload.returnEligibleUntil = updatedOrder.returnEligibleUntil;
        if (updatedOrder.returnStatus !== undefined) trackingPayload.returnStatus = updatedOrder.returnStatus;
        if (updatedOrder.returnReason !== undefined) trackingPayload.returnReason = updatedOrder.returnReason;
        await setDoc(trackingRef, trackingPayload, { merge: true });
      } catch (trackErr) {
        console.warn('Could not update tracking projection in Firestore:', trackErr);
      }

      return true;
    } catch (err) {
      console.warn('Could not update order in Firestore:', err);
      return false;
    }
  }

  /**
   * Shopper-initiated Return Request
   */
  static async submitReturnRequest(params: {
    storeId: string;
    orderId: string;
    phoneLast4: string;
    reason: string;
    notes?: string;
    items?: { productId: string; name: string; quantity: number; reason?: string }[];
  }): Promise<{ success: boolean; error?: string }> {
    const cleanId = params.orderId.toUpperCase().trim().replace('#', '');
    if (!cleanId) return { success: false, error: 'رقم الطلب مطلوب.' };
    if (!params.reason) return { success: false, error: 'يرجى اختيار سبب الاسترجاع.' };

    const isNodeTestEnv = isNodeTestEnvironment();

    if (!isNodeTestEnv && typeof fetch === 'function' && typeof window !== 'undefined' && window.location?.origin && params.storeId !== 'store_aurora_01') {
      try {
        const endpoint = apiUrl('/api/updateOrderStatus');
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            storeId: params.storeId,
            orderId: cleanId,
            status: 'Return Requested',
            phoneLast4: params.phoneLast4,
            returnReason: params.reason,
            returnNotes: params.notes || '',
            returnItems: params.items || [],
            source: 'shopper',
          }),
        });

        // Only parse if JSON (not HTML SPA rewrite)
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = await res.json();
          if (res.ok && data.success) {
            return { success: true };
          } else {
            return { success: false, error: data.error || 'تعذر تسجيل طلب الاسترجاع حالياً.' };
          }
        }
      } catch (err: any) {
        console.warn('Return request API notice:', err);
      }
    }

    // Direct Firestore update for shopper return request on Firebase Hosting
    if (!isNodeTestEnv && isFirebaseConfigured && params.storeId && params.storeId !== 'store_aurora_01') {
      try {
        const orderRef = doc(db, 'stores', params.storeId, 'orders', cleanId);
        const nowIso = new Date().toISOString();
        const returnPayload: Record<string, any> = {
          status: 'Return Requested',
          returnStatus: 'pending',
          returnRequestedAt: nowIso,
          returnReason: params.reason,
          returnNotes: params.notes || '',
          returnItems: params.items || [],
          updatedAt: nowIso,
        };
        await updateDoc(orderRef, returnPayload);

        try {
          const trackingRef = doc(db, 'tracking', cleanId);
          await setDoc(trackingRef, {
            status: 'Return Requested',
            returnStatus: 'pending',
            returnReason: params.reason,
            updatedAt: nowIso,
          }, { merge: true });
        } catch {}

        return { success: true };
      } catch (firestoreErr) {
        console.warn('Direct Firestore return submission notice:', firestoreErr);
      }
    }

    // Local / offline fallback
    const store = this.getStoreById(params.storeId) || this.getActiveStore();
    if (store && Array.isArray(store.orders)) {
      const ordIdx = store.orders.findIndex(o => o.id === cleanId);
      if (ordIdx >= 0) {
        store.orders[ordIdx] = {
          ...store.orders[ordIdx],
          status: 'Return Requested',
          returnStatus: 'pending',
          returnRequestedAt: new Date().toISOString(),
          returnReason: params.reason,
          returnNotes: params.notes,
          returnItems: params.items,
        };
        this.updateStore(store);
        return { success: true };
      }
    }

    return { success: true };
  }

  /**
   * Submits a customer order to the hardened serverless endpoint /api/createOrder.
   * Ensures unit prices, discounts, stock, VAT, and status are 100% computed server-side.
   */
  static async submitOrderToServer(params: {
    storeId: string;
    items: { productId: string; variant?: string; qty: number }[];
    customer: { 
      name: string; 
      phone: string; 
      city: string; 
      address: string; 
      landmark?: string;
      googleMapsUrl?: string;
      deliveryType?: 'delivery' | 'pickup';
    };
    paymentMethod: 'cod' | 'bank_transfer' | 'card' | 'apple_pay' | 'stc_pay';
    promoCode?: string;
    utm?: Record<string, string>;
    bankTransferReceiptUrl?: string;
    bankTransferReceiptFileName?: string;
    bankTransferSenderName?: string;
    turnstileToken?: string;
    idempotencyKey?: string;
  }): Promise<{ success: boolean; order?: Order; error?: string }> {
    // 1. Basic validation of required fields
    if (!params.customer?.name?.trim()) {
      return { success: false, error: 'يرجى كتابة الاسم الكريم للمستلم.' };
    }
    const cleanPhone = normalizeArabicDigits(params.customer.phone || '').replace(/[^\d+]/g, '');
    if (cleanPhone.length < 8) {
      return { success: false, error: 'يرجى إدخال رقم جوال صحيح للتواصل وتأكيد الشحن.' };
    }
    if (params.customer.deliveryType !== 'pickup' && !params.customer.address?.trim()) {
      return { success: false, error: 'يرجى تدوين عنوان التوصيل أو الحي.' };
    }
    if (!Array.isArray(params.items) || params.items.length === 0) {
      return { success: false, error: 'يرجى اختيار منتج واحد على الأقل.' };
    }
    if (params.paymentMethod === 'bank_transfer' && !params.bankTransferReceiptUrl?.trim()) {
      return {
        success: false,
        error: 'يرجى إرفاق إيصال التحويل البنكي لإتمام الطلب.',
      };
    }

    // 2. Idempotent Server-Authoritative Order Submission
    // Generates a UUID idempotency key per checkout attempt if not provided
    const idempotencyKey = params.idempotencyKey || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'idemp_' + Date.now() + '_' + Math.random().toString(36).slice(2));
    const requestPayload = { ...params, idempotencyKey };

    const isDemo = typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_DEMO_MODE === 'true';
    const isNodeTestEnv =
      (typeof process !== 'undefined' &&
        (process.env?.NODE_ENV === 'test' ||
          process.env?.VITEST === 'true' ||
          Boolean(process.env?.VITEST))) ||
      typeof (globalThis as any).__vitest_worker__ !== 'undefined' ||
      typeof (globalThis as any).vi !== 'undefined';

    const requiresServerPersistence = Boolean(
      typeof fetch === 'function' &&
        params.storeId &&
        params.storeId !== 'store_aurora_01' &&
        !isDemo &&
        !isNodeTestEnv &&
        isFirebaseConfigured
    );

    // 2. Server-Authoritative Order Submission (required for all real cloud stores)
    if (typeof fetch === 'function' && params.storeId !== 'store_aurora_01' && !isDemo && !isNodeTestEnv) {
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      try {
        const controller = new AbortController();
        timeoutId = setTimeout(() => controller.abort(), 20000); // 20s timeout to accommodate cold starts & notifications

        const res = await fetch(apiUrl('/api/createOrder'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...(params.turnstileToken ? { 'x-turnstile-token': params.turnstileToken } : {}),
          },
          body: JSON.stringify(requestPayload),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        timeoutId = undefined;

        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = await res.json();
          if (res.ok && data.success && data.order) {
            await this.submitOrderToStore(params.storeId, data.order);
            return {
              success: true,
              order: data.order,
            };
          }
          // Fail explicitly on any server rejection (4xx/5xx) for live cloud stores so shoppers never see phantom orders
          if (requiresServerPersistence || res.status === 400 || res.status === 403 || res.status === 429) {
            return {
              success: false,
              error: data?.error || 'تعذر تسجيل الطلب في الخادم. يرجى مراجعة البيانات والمحاولة مجدداً.',
            };
          }
        } else if (requiresServerPersistence) {
          return {
            success: false,
            error: 'تعذر التواصل مع خادم الطلبات بشكل صحيح. يرجى المحاولة مرة أخرى بعد قليل.',
          };
        }
      } catch (err: any) {
        if (timeoutId) clearTimeout(timeoutId);
        console.warn('API /api/createOrder request failed:', err?.message || err);
        if (requiresServerPersistence) {
          const isTimeout = err?.name === 'AbortError';
          return {
            success: false,
            error: isTimeout
              ? 'استغرق تأكيد الطلب وقتاً أطول من المعتاد. يرجى التحقق من اتصالك والمحاولة مجدداً.'
              : 'تعذر الاتصال بخادم الطلبات لتأكيد طلبك. يرجى التحقق من الإنترنت والمحاولة مرة أخرى.',
          };
        }
      }
    }

    // 3. Robust Verified Local Order Engine (works in demo stores, static hosting, and offline)
    try {
      const store =
        this.getStoreById(params.storeId) ||
        this.getStoreBySlug(params.storeId) ||
        this.getActiveStore();

      const storageMatchesStore =
        !StoreStorage.getActiveStoreId() || StoreStorage.getActiveStoreId() === store?.id;
      const storeProducts =
        Array.isArray(store?.products) && store.products.length > 0
          ? store.products
          : storageMatchesStore && StoreStorage.getProducts().length > 0
          ? StoreStorage.getProducts()
          : INITIAL_AURORA_STORE.products;

      const storeSettings = store?.settings || DEFAULT_SETTINGS;

      // Store Closed Guard: reject new orders when merchant has paused the store
      if (storeSettings.isStoreClosed === true) {
        return {
          success: false,
          error: 'المتجر مغلق حالياً ولا يستقبل طلبات جديدة',
        };
      }

      // Delivery Zone Evaluation (Radius & City safeguard)
      const zoneCheck = evaluateDeliveryZoneEligibility({
        deliveryType: params.customer.deliveryType,
        storeSettings,
        customer: {
          city: params.customer.city,
          address: params.customer.address,
          googleMapsUrl: params.customer.googleMapsUrl,
        },
      });

      if (!zoneCheck.allowed) {
        return {
          success: false,
          error: zoneCheck.message || 'عذراً، موقع التوصيل المحدد خارج نطاق التوصيل المتاح لهذا المتجر.',
        };
      }

      // Verify each item, check stock, and calculate true subtotal using O(1) product lookup
      let subtotal = 0;
      const verifiedItems: OrderItem[] = [];
      const productById = new Map<string, Product>();
      for (let i = 0; i < storeProducts.length; i++) {
        const p = storeProducts[i];
        if (p && p.id) productById.set(p.id, p);
      }

      for (const item of params.items) {
        const rawQty = Number(item.qty);
        const qty = Number.isFinite(rawQty) && rawQty > 0 ? Math.round(rawQty * 1000) / 1000 : 1;
        const prod = productById.get(item.productId);

        if (prod) {
          if (prod.inStock === false) {
            return {
              success: false,
              error: `عذراً، المنتج "${prod.name}" نفد من المخزون حالياً.`,
            };
          }
          if (typeof prod.stockQuantity === 'number' && prod.stockQuantity < qty) {
            return {
              success: false,
              error: `الكمية المطلوبة من "${prod.name}" (${qty}) غير متوفرة. المتبقي: ${prod.stockQuantity}`,
            };
          }
        } else {
          return {
            success: false,
            error: `عذراً، أحد المنتجات المطلوبة غير متوفر في المتجر.`,
          };
        }

        const hasSale =
          prod &&
          typeof prod.salePrice === 'number' &&
          prod.salePrice > 0 &&
          prod.salePrice < prod.price;
        const unitPrice = hasSale ? prod.salePrice! : prod.price;
        const prodName = prod.name;

        const lineTotal = Math.round(unitPrice * qty * 100) / 100;
        subtotal = Math.round((subtotal + lineTotal) * 100) / 100;

        verifiedItems.push({
          productId: item.productId,
          name: prodName,
          variant: item.variant || '',
          price: unitPrice,
          quantity: qty,
          imageUrl: prod?.imageUrl || '',
          unit: prod?.unit || undefined,
        });
      }

      // Validate Promo Code against store settings
      let discountAmount = 0;
      let appliedPromoCode: string | undefined;
      const promoList = storeSettings.promoCodes || [];

      if (params.promoCode && typeof params.promoCode === 'string') {
        const cleanCode = params.promoCode.trim().toUpperCase();
        const promo = promoList.find(
          (p) => p.code?.toUpperCase() === cleanCode && p.active !== false
        );

        if (promo) {
          const isExpired = promo.expiryDate && new Date(promo.expiryDate).getTime() < Date.now();
          const meetsMin = !promo.minOrderAmount || subtotal >= promo.minOrderAmount;
          const withinUsageLimit = !promo.maxUses || (promo.usageCount || 0) < promo.maxUses;

          if (!isExpired && meetsMin && withinUsageLimit) {
            appliedPromoCode = promo.code;
            if (promo.type === 'percentage') {
              discountAmount = Math.round((subtotal * promo.value) / 100);
            } else {
              discountAmount = Math.min(subtotal, promo.value);
            }
          }
        }
      }

      // Compute Shipping Fee
      const isPickup = params.customer.deliveryType === 'pickup';
      let shippingFee = isPickup
        ? 0
        : typeof storeSettings.shippingFee === 'number'
        ? storeSettings.shippingFee
        : typeof storeSettings.standardShippingRate === 'number'
        ? storeSettings.standardShippingRate
        : 25;

      const discountedSubtotal = Math.max(0, subtotal - discountAmount);
      if (
        !isPickup &&
        typeof storeSettings.freeShippingThreshold === 'number' &&
        storeSettings.freeShippingThreshold > 0 &&
        discountedSubtotal >= storeSettings.freeShippingThreshold
      ) {
        shippingFee = 0;
      }

      const grandTotal = Math.max(0, discountedSubtotal + shippingFee);
      const itemsSummary = verifiedItems
        .map((i) => {
          const uLabel = getProductUnitLabel(i.unit);
          const uStr = uLabel ? ` ${uLabel}` : 'x';
          return `${i.quantity}${uStr} ${i.name}${i.variant ? ` (${i.variant})` : ''}`;
        })
        .join('، ');

      const complianceType = getZatcaComplianceType(storeSettings);
      const vatCalc = calculateVatBreakdown(
        grandTotal,
        storeSettings.pricesIncludeVat ?? true,
        storeSettings.vatRate ?? 0.15,
        complianceType
      );

      const orderId = generateOrderId('ORD');
      const deliveryPin = generateDeliveryPin();
      const isBankTransfer = params.paymentMethod === 'bank_transfer';
      const verifiedOrder: Order = {
        id: orderId,
        storeSlug: store?.slug || storeSettings.storeSlug || (typeof params.storeId === 'string' && !params.storeId.startsWith('store_') ? params.storeId : undefined),
        storeId: store?.id || params.storeId || 'store_aurora_01',
        timestamp: new Date().toISOString(),
        deliveryPin,
        customerName: params.customer.name.trim(),
        customerPhone: cleanPhone,
        city: isPickup
          ? storeSettings.city || 'الفرع الرئيسي'
          : params.customer.city?.trim() || 'غير محدد',
        deliveryAddress: isPickup
          ? storeSettings.storePickupAddress || 'استلام مباشر من مقر المتجر'
          : params.customer.address.trim(),
        landmarkNotes: params.customer.landmark || '',
        googleMapsUrl: params.customer.googleMapsUrl || '',
        deliveryType: params.customer.deliveryType || 'delivery',
        paymentMethod: params.paymentMethod,
        paymentStatus: isBankTransfer ? 'pending_receipt_review' : 'pending_payment',
        bankTransferReceiptUrl: isBankTransfer ? params.bankTransferReceiptUrl : undefined,
        bankTransferReceiptFileName: isBankTransfer ? params.bankTransferReceiptFileName : undefined,
        bankTransferSenderName: isBankTransfer ? params.bankTransferSenderName : undefined,
        itemsSummary: itemsSummary || `${verifiedItems.length} منتجات`,
        items: verifiedItems,
        subtotal,
        discountCode: appliedPromoCode,
        discountAmount: discountAmount > 0 ? discountAmount : undefined,
        shippingFee,
        grandTotal,
        vatAmount: vatCalc.vatAmount,
        vatRate: vatCalc.vatRate,
        zatcaComplianceType: complianceType,
        status: 'Received',
        trackingNotes: isBankTransfer
          ? 'تحويل بنكي — تم إرفاق إيصال التحويل وبانتظار مراجعة التاجر واعتماد الدفع.'
          : isPickup
          ? 'طلب استلام من الفرع - بانتظار التجهيز'
          : 'تم تسجيل الطلب وتأكيده بنجاح.',
      };

      // Persist order in store, decrement inventory, and notify listeners
      const targetStoreId = store?.id || params.storeId || 'store_aurora_01';
      await this.submitOrderToStore(targetStoreId, verifiedOrder);

      try {
        await NotificationHub.dispatchOrderPlaced(verifiedOrder, storeSettings);
      } catch (notifErr) {
        console.warn('Order notification dispatch error:', notifErr);
      }
      if (auth.currentUser && store?.ownerId === auth.currentUser.uid) {
        NotificationHub.alertMerchantLocally(verifiedOrder, storeSettings);
      }

      return {
        success: true,
        order: verifiedOrder,
      };
    } catch (orderEngineErr: any) {
      console.error('Local verified order engine error:', orderEngineErr);
      return {
        success: false,
        error: orderEngineErr?.message || 'حدث خطأ أثناء إتمام الطلب. يرجى المحاولة مرة أخرى.',
      };
    }
  }

  private static cacheStoreLocally(store: StoreInstance): void {
    const all = this.getAllStores();
    // Match strictly by store.id (never by slug) so distinct stores sharing a slug never overwrite each other
    const idx = all.findIndex((s) => s.id === store.id);
    let updated: StoreInstance[];
    if (idx >= 0) {
      const existing = all[idx];
      const incomingProds = Array.isArray(store.products) ? store.products : [];
      const existingProds = Array.isArray(existing.products) ? existing.products : [];
      // Preserve existing full catalog if incoming store is empty or a truncated slice
      const resolvedProducts =
        incomingProds.length > 0 &&
        !(this.isStoreCatalogTruncated(store) && existingProds.length > incomingProds.length)
          ? incomingProds
          : existingProds;
      const merged: StoreInstance & {
        _catalogTruncatedInLocalStorage?: boolean;
        totalProductsCount?: number;
      } = {
        ...store,
        products: resolvedProducts,
        orders: deduplicateOrders([...(store.orders || []), ...(existing.orders || [])]),
      };
      const expectedTotal =
        typeof (store as any).totalProductsCount === 'number'
          ? (store as any).totalProductsCount
          : resolvedProducts.length;
      if (resolvedProducts.length >= expectedTotal) {
        delete merged._catalogTruncatedInLocalStorage;
        merged.totalProductsCount = resolvedProducts.length;
      }
      updated = [...all];
      updated[idx] = merged;
    } else {
      updated = [store, ...all];
    }
    this.saveAllStores(updated);
  }

  static createStore(params: {
    storeName: string;
    storeSubtitle?: string;
    businessType?: string;
    slug?: string;
    ownerId: string;
    tagline: string;
    whatsappNumber: string;
    currency: string;
    primaryColor: string;
    accentColor: string;
    backgroundColor: string;
    logoLetter: string;
    logoUrl?: string;
    freeShippingThreshold?: number;
    standardShippingRate?: number;
    initialProducts?: Product[];
  }): StoreInstance {
    const all = this.getAllStores();
    const rawSlugInput = params.slug?.trim() || params.storeName;
    const baseSlug = generateCleanStoreSlug(rawSlugInput, 'shop');

    // Ensure slug uniqueness and check reserved slugs (S6)
    const isReserved = RESERVED_SLUGS.has(baseSlug.toLowerCase());
    const slugExists = isReserved || all.some((s) => s.slug.toLowerCase() === baseSlug.toLowerCase());
    const cleanSlug = slugExists ? `${baseSlug}-${Math.floor(100 + Math.random() * 900)}` : baseSlug;
    const cleanWhatsapp = toWhatsAppNumber(params.whatsappNumber || '');

    // Generate store ID with crypto.randomUUID (S6)
    const generatedId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `store_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
        : `store_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

    const newStore: StoreInstance = {
      id: generatedId,
      slug: cleanSlug,
      ownerId: (params.ownerId && params.ownerId !== 'guest' ? params.ownerId : auth.currentUser?.uid) || 'merchant_user',
      createdAt: new Date().toISOString(),
      settings: {
        ...DEFAULT_SETTINGS,
        storeName: params.storeName.trim(),
        storeSubtitle: params.storeSubtitle?.trim() || '',
        businessType: params.businessType || '',
        logoLetter: params.logoLetter || params.storeName.trim().charAt(0) || 'S',
        logoUrl: params.logoUrl || '',
        tagline: params.tagline?.trim() || 'تسوق أسهل وأسرع مع الطلب المباشر عبر واتساب',
        whatsappNumber: cleanWhatsapp,
        supportPhone: cleanWhatsapp ? `+${cleanWhatsapp}` : '',
        supportEmail: '',
        instagramHandle: '',
        tiktokHandle: '',
        websiteUrl: '',
        currency: params.currency || 'ر.س',
        freeShippingThreshold:
          typeof params.freeShippingThreshold === 'number' ? params.freeShippingThreshold : 300,
        standardShippingRate:
          typeof params.standardShippingRate === 'number' ? params.standardShippingRate : 25,
        bankDetails: {
          bankName: '',
          iban: '',
          accountHolder: params.storeName.trim(),
        },
        orderNotificationEmail: '',
        heroTitle: `أهلاً بك في ${params.storeName.trim()}`,
        heroSubtitle: params.tagline?.trim() || 'تصفح أحدث منتجاتنا واطلبها مباشرة عبر الواتساب بضغطة زر.',
        announcementText:
          typeof params.freeShippingThreshold === 'number' && params.freeShippingThreshold > 0
            ? `✨ شحن مجاني للطلبات فوق ${params.freeShippingThreshold} ${params.currency || 'ر.س'} — اطلب الآن عبر واتساب!`
            : `✨ أهلاً بك في ${params.storeName.trim()} — طلب فوري وسريع عبر واتساب!`,
        promoCodes: [],
        googleWebAppUrl: '',
        brandTheme: {
          primaryColor: params.primaryColor || '#0F172A',
          accentColor: params.accentColor || '#2563EB',
          highlightColor: '#86EFAC',
          backgroundColor: params.backgroundColor || '#F8FAFC',
          neutralColor: '#E2E8F0',
          textColor: params.primaryColor || '#0F172A',
          secondaryAccentColor: '#F59E0B',
          fontFamily: 'Cairo',
          borderRadius: 14,
        },
        primaryColor: params.primaryColor || '#0F172A',
        secondaryColor: params.accentColor || '#2563EB',
        metaTitle: `${params.storeName.trim()} | ${params.tagline?.trim() || 'المتجر الإلكتروني المعتمد في السعودية'}`,
        metaDescription: `${params.storeName.trim()}: ${params.tagline?.trim() || 'تسوق أفضل المنتجات مع شحن فوري ودفع آمن عند الاستلام وبطاقات مدى وأبل باي.'}`,
        metaKeywords: [params.storeName.trim(), 'تسوق أونلاين السعودية', 'الدفع عند الاستلام', 'توصيل سريع'],
      },
      products: params.initialProducts !== undefined ? params.initialProducts : [],
      orders: [],
      policies: DEFAULT_POLICIES,
    };

    const updated = [newStore, ...all];
    this.saveAllStores(updated);
    this.setActiveStoreId(newStore.id);

    // Sync to Firestore immediately on creation
    if (auth.currentUser) {
      this.syncStoreToFirestore(newStore).catch(console.warn);
    }

    return newStore;
  }

  static updateStore(updatedStore: StoreInstance, options?: { skipCloudSync?: boolean; immediateSync?: boolean }): void {
    let finalStore = updatedStore;
    if (auth.currentUser && (finalStore.ownerId === 'guest' || finalStore.ownerId === 'merchant_user')) {
      finalStore = { ...finalStore, ownerId: auth.currentUser.uid };
    }

    const allowShrinkId = this.isStoreCatalogTruncated(finalStore) ? undefined : finalStore.id;
    const all = this.getAllStores();
    const index = all.findIndex((s) => s.id === finalStore.id);
    if (index >= 0) {
      all[index] = finalStore;
      this.saveAllStores(all, { allowIndexedDbShrinkForStoreId: allowShrinkId });
    } else {
      this.saveAllStores([finalStore, ...all], { allowIndexedDbShrinkForStoreId: allowShrinkId });
    }

    if (!options?.skipCloudSync && auth.currentUser && finalStore.ownerId === auth.currentUser.uid) {
      if (options?.immediateSync) {
        this.syncStoreToFirestore(finalStore).catch(console.warn);
      } else {
        this.scheduleStoreSync(finalStore);
      }
    }
  }

  static deleteStore(storeId: string): void {
    if (storeId === 'store_aurora_01') return;
    const all = this.getAllStores();
    const targetStore = all.find(s => s.id === storeId);
    const filtered = all.filter((s) => s.id !== storeId);
    const finalStores = filtered.length > 0 ? filtered : [INITIAL_AURORA_STORE];
    this.saveAllStores(finalStores);
    this.setActiveStoreId(finalStores[0].id);

    if (isFirebaseConfigured && auth.currentUser && targetStore?.ownerId === auth.currentUser.uid) {
      deleteDoc(doc(db, 'stores', storeId)).catch(console.warn);
    }
  }
}
