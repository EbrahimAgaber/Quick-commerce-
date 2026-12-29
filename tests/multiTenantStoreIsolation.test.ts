import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Mock localStorage & window before importing StoreManager / StoreStorage
const storageMap = new Map<string, string>();
const dispatchedEvents: Event[] = [];
const mockLocalStorage = {
  getItem: (key: string) => storageMap.get(key) ?? null,
  setItem: (key: string, value: string) => storageMap.set(key, String(value)),
  removeItem: (key: string) => storageMap.delete(key),
  clear: () => storageMap.clear(),
  get length() {
    return storageMap.size;
  },
  key: (i: number) => Array.from(storageMap.keys())[i] ?? null,
};

(globalThis as any).localStorage = mockLocalStorage;
(globalThis as any).window = {
  location: {
    origin: 'https://quick-ecommerce-saas-app.web.app',
    hostname: 'quick-ecommerce-saas-app.web.app',
    pathname: '/',
    search: '',
    hash: '',
    href: 'https://quick-ecommerce-saas-app.web.app/',
  },
  dispatchEvent: (ev: Event) => {
    dispatchedEvents.push(ev);
    return true;
  },
  addEventListener: () => {},
  removeEventListener: () => {},
};

const getDocMock = vi.fn<(...args: any[]) => any>();
const getDocsMock = vi.fn<(...args: any[]) => any>();
const setDocMock = vi.fn<(...args: any[]) => any>();
const docMock = vi.fn((...args: any[]) => {
  const [, ...segments] = args as [any, ...string[]];
  return { path: segments.join('/'), segments };
});
const collectionMock = vi.fn((...args: any[]) => {
  const [, ...segments] = args as [any, ...string[]];
  return { path: segments.join('/'), segments };
});
const queryMock = vi.fn((...args: any[]) => {
  const [colRef, ...constraints] = args;
  return { colRef, constraints };
});
const whereMock = vi.fn((...args: any[]) => ({ field: args[0], op: args[1], value: args[2] }));
const limitMock = vi.fn((...args: any[]) => ({ limit: args[0] }));
const orderByMock = vi.fn((...args: any[]) => ({ field: args[0], dir: args[1] }));

vi.mock('firebase/firestore', () => ({
  doc: (...args: any[]) => docMock(...args),
  getDoc: (...args: any[]) => getDocMock(...args),
  setDoc: (...args: any[]) => setDocMock(...args),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  collection: (...args: any[]) => collectionMock(...args),
  query: (...args: any[]) => queryMock(...args),
  where: (...args: any[]) => whereMock(...args),
  orderBy: (...args: any[]) => orderByMock(...args),
  limit: (...args: any[]) => limitMock(...args),
  getDocs: (...args: any[]) => getDocsMock(...args),
  onSnapshot: vi.fn(),
  writeBatch: vi.fn(() => ({ set: vi.fn(), commit: vi.fn() })),
}));

vi.mock('../src/services/firebase', () => ({
  db: { __mockDb: true },
  auth: { currentUser: { uid: 'owner_jbal' } },
  isFirebaseConfigured: true,
}));

import { StoreManager } from '../src/services/storeManager';
import { StoreStorage, DEFAULT_SETTINGS, DEFAULT_POLICIES } from '../src/services/storeStorage';
import type { StoreInstance, Order, Product } from '../src/types/store';

function makeProduct(id: string, name: string, category: string): Product {
  return {
    id,
    name,
    category,
    price: 50,
    variants: [],
    imageUrl: '',
    galleryImages: [],
    description: '',
    featured: false,
    inStock: true,
  };
}

function makeOrder(id: string, storeId: string): Order {
  return {
    id,
    storeId,
    timestamp: '2026-12-29T10:00:00Z',
    customerName: 'عميل تجريبي',
    customerPhone: '+966500000001',
    city: 'الرياض',
    deliveryAddress: 'حي العليا',
    paymentMethod: 'الدفع عند الاستلام',
    itemsSummary: '1x منتج',
    items: [],
    subtotal: 50,
    shippingFee: 0,
    grandTotal: 50,
    status: 'Received',
  };
}

function makeStore(overrides: Partial<StoreInstance> & { id: string; slug: string }): StoreInstance {
  return {
    ownerId: 'owner_default',
    createdAt: '2026-12-01T00:00:00Z',
    settings: { ...DEFAULT_SETTINGS, storeName: overrides.slug },
    products: [],
    orders: [],
    policies: DEFAULT_POLICIES,
    ...overrides,
  };
}

describe('Multi-Tenant Store Isolation & Race-Condition Regression Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storageMap.clear();
    dispatchedEvents.length = 0;
    StoreStorage.clearMemoryMirrors();
    StoreManager.resetCorruptedStorage();
    (globalThis as any).window.location = {
      origin: 'https://quick-ecommerce-saas-app.web.app',
      hostname: 'quick-ecommerce-saas-app.web.app',
      pathname: '/',
      search: '',
      hash: '',
      href: 'https://quick-ecommerce-saas-app.web.app/',
    };
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('does NOT hijack ACTIVE_STORE_KEY or fetch massive inactive subcollections when an explicit ?store=<slug> URL is open', async () => {
    const otherStore = makeStore({
      id: 'store_other_123',
      slug: 'albsma-alsadsa',
      ownerId: 'owner_other',
      products: [makeProduct('p-other-1', 'تفاح طازج', 'فواكه')],
    });
    StoreManager.saveAllStores([otherStore], { skipLocalServerSync: true });
    StoreManager.setActiveStoreId(otherStore.id);

    // Simulate visiting another store's URL while logged in as the owner of est-jbal-alala
    (globalThis as any).window.location.search = '?store=albsma-alsadsa';
    (globalThis as any).window.location.href =
      'https://quick-ecommerce-saas-app.web.app/?store=albsma-alsadsa';

    let subcollectionReadAttempted = false;
    getDocsMock.mockImplementation(async (qRef: any) => {
      const colPath = qRef?.colRef?.path || qRef?.path || '';
      if (colPath === 'stores') {
        return {
          empty: false,
          docs: [
            {
              id: 'store_8be3bb39c00d4b09',
              data: () => ({
                id: 'store_8be3bb39c00d4b09',
                slug: 'est-jbal-alala',
                ownerId: 'owner_jbal',
                hasSubcollectionProducts: true,
                totalProductsCount: 4486,
                settings: { ...DEFAULT_SETTINGS, storeName: 'مؤسسة جبال العلا' },
                products: [makeProduct('jbal-1', 'منتج جبال العلا', 'مواد بناء')],
              }),
            },
          ],
          forEach: () => {},
        };
      }
      if (colPath === 'stores/store_8be3bb39c00d4b09/products') {
        subcollectionReadAttempted = true;
      }
      return { empty: true, docs: [], forEach: () => {} };
    });

    getDocMock.mockResolvedValue({ exists: () => false, data: () => ({}) });

    const fetched = await StoreManager.fetchUserStoresFromFirestore('owner_jbal');
    expect(fetched).toHaveLength(1);
    expect(fetched[0].slug).toBe('est-jbal-alala');

    // Active store MUST remain the URL-pinned store, NOT snap to est-jbal-alala
    expect(StoreManager.getActiveStore().id).toBe(otherStore.id);
    expect(mockLocalStorage.getItem('storelink_active_store_id')).toBe(otherStore.id);
    // Massive 4,486-item overflow subcollection must NOT be downloaded in the background for an inactive store
    expect(subcollectionReadAttempted).toBe(false);
  });

  it('auto-selects merchant store on root landing/dashboard when NO explicit storefront URL is pinned', async () => {
    // Default active store is demo aurora on root `/`
    expect(StoreManager.getActiveStore().id).toBe('store_aurora_01');

    getDocsMock.mockImplementation(async (qRef: any) => {
      const colPath = qRef?.colRef?.path || qRef?.path || '';
      if (colPath === 'stores') {
        return {
          empty: false,
          docs: [
            {
              id: 'store_merchant_home',
              data: () => ({
                id: 'store_merchant_home',
                slug: 'my-home-store',
                ownerId: 'owner_jbal',
                settings: { ...DEFAULT_SETTINGS, storeName: 'متجري الرئيسي' },
                products: [makeProduct('m-1', 'منتج 1', 'عام')],
              }),
            },
          ],
          forEach: () => {},
        };
      }
      return { empty: true, docs: [], forEach: () => {} };
    });
    getDocMock.mockResolvedValue({ exists: () => false, data: () => ({}) });

    await StoreManager.fetchUserStoresFromFirestore('owner_jbal');
    expect(StoreManager.getActiveStore().id).toBe('store_merchant_home');
  });

  it('isolates duplicate slugs by authoritative /slugs/{slug} mapping and store.id (no cross-store cache overwrite)', async () => {
    const legacyDuplicate = makeStore({
      id: 'store_105a3ad17ba84c1c',
      slug: 'est-jbal-alala',
      ownerId: 'owner_other',
      products: [makeProduct('dup-1', 'منتج متجر آخر', 'فواكه')],
      orders: [makeOrder('ORD-LEGACY-1', 'store_105a3ad17ba84c1c')],
    });
    StoreManager.saveAllStores([legacyDuplicate], { skipLocalServerSync: true });

    // Firestore /slugs/est-jbal-alala authoritatively points to store_8be3bb39c00d4b09
    getDocMock.mockImplementation(async (docRef: any) => {
      if (docRef.path === 'slugs/est-jbal-alala') {
        return {
          exists: () => true,
          data: () => ({ storeId: 'store_8be3bb39c00d4b09', ownerId: 'owner_jbal' }),
        };
      }
      if (docRef.path === 'stores/store_8be3bb39c00d4b09') {
        return {
          exists: () => true,
          data: () => ({
            id: 'store_8be3bb39c00d4b09',
            slug: 'est-jbal-alala',
            ownerId: 'owner_jbal',
            settings: { ...DEFAULT_SETTINGS, storeName: 'مؤسسة جبال العلا' },
            products: [makeProduct('jbal-real-1', 'منتج جبال العلا الأصلي', 'أدوات')],
          }),
        };
      }
      return { exists: () => false, data: () => ({}) };
    });
    getDocsMock.mockResolvedValue({ empty: true, docs: [], forEach: () => {} });

    const fetched = await StoreManager.fetchStoreFromFirestore('est-jbal-alala');
    expect(fetched).not.toBeNull();
    expect(fetched!.id).toBe('store_8be3bb39c00d4b09');
    // Must NOT inherit orders or products from the duplicate-slug store_105a3ad17ba84c1c
    expect(fetched!.orders).toEqual([]);
    expect(fetched!.products.map((p) => p.id)).toEqual(['jbal-real-1']);

    // Both stores remain cleanly separated in local cache by store.id
    expect(StoreManager.getStoreById('store_105a3ad17ba84c1c')?.products.map((p) => p.id)).toEqual(['dup-1']);
    expect(StoreManager.getStoreById('store_8be3bb39c00d4b09')?.products.map((p) => p.id)).toEqual(['jbal-real-1']);

    // Authoritative slug lookup now resolves directly to store_8be3bb39c00d4b09
    expect(StoreManager.getStoreBySlug('est-jbal-alala')?.id).toBe('store_8be3bb39c00d4b09');
  });

  it('StoreStorage.hydrateStore replaces orders cleanly when switching storeId without leaking prior tenant orders', () => {
    const orderA = makeOrder('ORD-STORE-A', 'store_a');
    StoreStorage.hydrateStore({
      storeId: 'store_a',
      settings: { ...DEFAULT_SETTINGS, storeName: 'Store A' },
      products: [makeProduct('pa-1', 'Product A', 'Cat A')],
      orders: [orderA],
      policies: DEFAULT_POLICIES,
    });

    expect(StoreStorage.getActiveStoreId()).toBe('store_a');
    expect(StoreStorage.getOrders().map((o) => o.id)).toEqual(['ORD-STORE-A']);

    // Switch to Store B (which has 0 orders): MUST NOT merge Store A's orders
    StoreStorage.hydrateStore({
      storeId: 'store_b',
      settings: { ...DEFAULT_SETTINGS, storeName: 'Store B' },
      products: [makeProduct('pb-1', 'Product B', 'Cat B')],
      orders: [],
      policies: DEFAULT_POLICIES,
    });

    expect(StoreStorage.getActiveStoreId()).toBe('store_b');
    expect(StoreStorage.getOrders()).toEqual([]);
    expect(StoreStorage.getProducts().map((p) => p.id)).toEqual(['pb-1']);

    // Re-hydrating SAME store (store_b) with a new order merges cleanly
    const orderB1 = makeOrder('ORD-STORE-B1', 'store_b');
    StoreStorage.saveOrders([orderB1], 'store_b');
    StoreStorage.hydrateStore({
      storeId: 'store_b',
      settings: { ...DEFAULT_SETTINGS, storeName: 'Store B' },
      products: [makeProduct('pb-1', 'Product B', 'Cat B')],
      orders: [],
      policies: DEFAULT_POLICIES,
    });
    expect(StoreStorage.getOrders().map((o) => o.id)).toEqual(['ORD-STORE-B1']);
  });

  it('App.tsx enforces monotonic cancellation guards, in-memory IndexedDB promotion, and never hijacks URL-pinned storefronts', () => {
    const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    expect(appSource).toContain('storeSelectionSeqRef');
    expect(appSource).toContain('preserveActiveStore: hasPinnedStorefrontAtAuth');
    expect(appSource).toContain('skipLargeSubcollectionHydration: hasPinnedStorefrontAtAuth');
    expect(appSource).toContain('const isStale = () => isDisposed || storeSelectionSeqRef.current !== requestSeq;');
    expect(appSource).toContain('StoreManager.hydrateStoreProductsInMemory(');
    expect(appSource).toContain('StoreManager.isStoreCatalogTruncated(');
    expect(appSource).not.toContain('StoreManager.getStoreById(activeStoreIdRef.current) || StoreManager.getActiveStore();\n      if (curr)');
  });

  it('never snaps a 400+ item catalog back to 50 items or overwrites IndexedDB/Firestore from a truncated localStorage slice', async () => {
    const { LargeCatalogStorage } = await import('../src/services/catalogIndexedDB');
    const idbSaveSpy = vi.spyOn(LargeCatalogStorage, 'saveStoreProducts').mockResolvedValue(true);

    const fullProducts = Array.from({ length: 420 }, (_, i) =>
      makeProduct(`jbal-${i + 1}`, `منتج ${i + 1}`, `قسم ${i % 10}`)
    );
    const bigStore = makeStore({
      id: 'store_big_420',
      slug: 'est-jbal-alala',
      ownerId: 'owner_jbal',
      products: fullProducts,
    });

    // 1. Save full catalog -> localStorage stores 50-item preview marked truncated; memory keeps all 420
    StoreManager.saveAllStores([bigStore], { skipLocalServerSync: true });
    const rawSaved = JSON.parse(mockLocalStorage.getItem('storelink_all_stores') || '[]');
    const storedSlice = rawSaved.find((s: any) => s.id === 'store_big_420');
    expect(storedSlice.products).toHaveLength(50);
    expect(storedSlice._catalogTruncatedInLocalStorage).toBe(true);
    expect(storedSlice.totalProductsCount).toBe(420);
    expect(StoreManager.getStoreById('store_big_420')?.products).toHaveLength(420);

    // 2. Simulate page reload where memory is cold and only the 50-item localStorage slice is present
    const snapshotRaw = mockLocalStorage.getItem('storelink_all_stores')!;
    StoreManager.resetCorruptedStorage();
    mockLocalStorage.setItem('storelink_all_stores', snapshotRaw);
    mockLocalStorage.setItem('storelink_active_store_id', 'store_big_420');
    idbSaveSpy.mockClear();

    const reloaded = StoreManager.getStoreById('store_big_420');
    expect(reloaded?.products).toHaveLength(50);
    expect(StoreManager.isStoreCatalogTruncated(reloaded)).toBe(true);

    // 3. Background syncCachedOrders while truncated MUST NOT overwrite IndexedDB with 50 items
    StoreManager.syncCachedOrders('store_big_420', [makeOrder('ORD-LIVE-1', 'store_big_420')]);
    expect(idbSaveSpy).not.toHaveBeenCalledWith('store_big_420', expect.any(Array));

    // 4. syncStoreToFirestore while truncated MUST NOT overwrite products or delete subcollection docs
    setDocMock.mockClear();
    getDocsMock.mockClear();
    await StoreManager.syncStoreToFirestore(StoreManager.getStoreById('store_big_420')!);
    const mainStoreWrite = setDocMock.mock.calls.find((c: any[]) => c[0]?.path === 'stores/store_big_420');
    expect(mainStoreWrite).toBeDefined();
    expect(mainStoreWrite![1]).not.toHaveProperty('products');
    expect(mainStoreWrite![1]).not.toHaveProperty('_catalogTruncatedInLocalStorage');
    expect(getDocsMock).not.toHaveBeenCalled();

    // 5. Promoting IndexedDB full catalog into memory updates StoreManager so subsequent syncs stay at 420 (never 50)
    StoreManager.hydrateStoreProductsInMemory('store_big_420', fullProducts);
    expect(StoreManager.getStoreById('store_big_420')?.products).toHaveLength(420);
    expect(StoreManager.isStoreCatalogTruncated(StoreManager.getStoreById('store_big_420'))).toBe(false);

    // Even if localStorage is externally touched with a 50-item slice, getAllStores() keeps all 420 in memory
    StoreManager.syncCachedOrders('store_big_420', [makeOrder('ORD-LIVE-2', 'store_big_420')]);
    expect(StoreManager.getStoreById('store_big_420')?.products).toHaveLength(420);

    idbSaveSpy.mockRestore();
  });

  it('progressively returns main-doc products immediately and upgrades to full subcollection catalog in background', async () => {
    const mainDocProds = Array.from({ length: 120 }, (_, i) =>
      makeProduct(`main-${i + 1}`, `منتج رئيسي ${i + 1}`, 'أدوات')
    );
    const fullSubcolProds = Array.from({ length: 300 }, (_, i) =>
      makeProduct(`full-${i + 1}`, `منتج كامل ${i + 1}`, 'أدوات')
    );

    let resolveSubcol!: (val: any) => void;
    const subcolPromise = new Promise((resolve) => {
      resolveSubcol = resolve;
    });

    getDocMock.mockImplementation(async (docRef: any) => {
      if (docRef.path === 'slugs/est-jbal-alala') {
        return {
          exists: () => true,
          data: () => ({ storeId: 'store_8be3bb39c00d4b09', ownerId: 'owner_jbal' }),
        };
      }
      if (docRef.path === 'stores/store_8be3bb39c00d4b09') {
        return {
          exists: () => true,
          data: () => ({
            id: 'store_8be3bb39c00d4b09',
            slug: 'est-jbal-alala',
            ownerId: 'owner_jbal',
            hasSubcollectionProducts: true,
            totalProductsCount: 300,
            settings: { ...DEFAULT_SETTINGS, storeName: 'مؤسسة جبال العلا' },
            products: mainDocProds,
          }),
        };
      }
      return { exists: () => false, data: () => ({}) };
    });

    getDocsMock.mockImplementation((colRef: any) => {
      const colPath = colRef?.colRef?.path || colRef?.path || '';
      if (colPath === 'stores/store_8be3bb39c00d4b09/products') {
        return subcolPromise;
      }
      return Promise.resolve({ empty: true, docs: [], forEach: () => {} });
    });

    const upgradedPromise = new Promise<StoreInstance>((resolve) => {
      StoreManager.fetchStoreFromFirestore('est-jbal-alala', {
        onSubcollectionProducts: resolve,
      }).then((phase1Store) => {
        // Phase 1 resolves immediately with the main doc's products BEFORE subcollection resolves
        expect(phase1Store).not.toBeNull();
        expect(phase1Store!.products).toHaveLength(120);

        // Now complete Phase 2 subcollection download
        resolveSubcol({
          empty: false,
          docs: fullSubcolProds.map((p) => ({ id: p.id, data: () => p })),
          forEach: (cb: (d: any) => void) =>
            fullSubcolProds.forEach((p) => cb({ id: p.id, data: () => p })),
        });
      });
    });

    const fullStore = await upgradedPromise;
    expect(fullStore.products).toHaveLength(300);
    expect(StoreManager.getStoreById('store_8be3bb39c00d4b09')?.products).toHaveLength(300);
    expect(StoreManager.isStoreCatalogTruncated(StoreManager.getStoreById('store_8be3bb39c00d4b09'))).toBe(false);
  });
});
