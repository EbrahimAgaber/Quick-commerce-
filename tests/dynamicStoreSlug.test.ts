import { beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { StoreInstance } from '../src/types/store';

const storageMap = new Map<string, string>();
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
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {},
};

import {
  DEFAULT_ORDERS,
  DEFAULT_POLICIES,
  DEFAULT_PRODUCTS,
  DEFAULT_SETTINGS,
} from '../src/services/storeStorage';

const mockDoc = vi.fn((...args: any[]) => ({ path: args.slice(1).join('/') }));
const mockGetDoc = vi.fn();
const mockSetDoc = vi.fn();
const mockDeleteDoc = vi.fn();
const mockGetDocs = vi.fn();
const mockCollection = vi.fn((...args: any[]) => ({ path: args.slice(1).join('/') }));
const mockQuery = vi.fn((...args: any[]) => ({ queryArgs: args }));
const mockWhere = vi.fn((...args: any[]) => ({ whereArgs: args }));
const mockOrderBy = vi.fn((...args: any[]) => ({ orderByArgs: args }));
const mockLimit = vi.fn((...args: any[]) => ({ limitArgs: args }));
const mockWriteBatch = vi.fn(() => ({
  set: vi.fn(),
  commit: vi.fn().mockResolvedValue(undefined),
}));

const mockFirebaseState = {
  isConfigured: true,
  currentUser: { uid: 'owner_user_1' } as { uid: string } | null,
};

vi.mock('../src/services/firebase', () => ({
  db: { __mockDb: true },
  auth: {
    get currentUser() {
      return mockFirebaseState.currentUser;
    },
  },
  get isFirebaseConfigured() {
    return mockFirebaseState.isConfigured;
  },
}));

vi.mock('firebase/firestore', () => ({
  doc: (...args: any[]) => mockDoc(...args),
  getDoc: (...args: any[]) => mockGetDoc(...args),
  setDoc: (...args: any[]) => mockSetDoc(...args),
  updateDoc: vi.fn(),
  deleteDoc: (...args: any[]) => mockDeleteDoc(...args),
  collection: (...args: any[]) => mockCollection(...args),
  query: (...args: any[]) => mockQuery(...args),
  where: (...args: any[]) => mockWhere(...args),
  orderBy: (...args: any[]) => mockOrderBy(...args),
  limit: (...args: any[]) => mockLimit(...args),
  getDocs: (...args: any[]) => mockGetDocs(...args),
  onSnapshot: vi.fn(() => vi.fn()),
  writeBatch: () => mockWriteBatch(),
}));

import { StoreManager } from '../src/services/storeManager';

function makeStore(id: string, slug: string, storeName: string, ownerId = 'owner_user_1'): StoreInstance {
  return {
    id,
    slug,
    ownerId,
    createdAt: '2026-12-29T10:00:00.000Z',
    settings: {
      ...DEFAULT_SETTINGS,
      storeName,
    },
    products: DEFAULT_PRODUCTS.slice(0, 2),
    orders: DEFAULT_ORDERS.slice(0, 1),
    policies: DEFAULT_POLICIES.slice(0, 1),
  };
}

describe('Dynamic Store Slug Synchronization', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mockFirebaseState.isConfigured = true;
    mockFirebaseState.currentUser = { uid: 'owner_user_1' };
    mockGetDoc.mockResolvedValue({ exists: () => false, data: () => undefined });
    mockSetDoc.mockResolvedValue(undefined);
    mockDeleteDoc.mockResolvedValue(undefined);
    mockGetDocs.mockResolvedValue({ empty: true, docs: [], forEach: () => {} });
  });

  it('dynamically updates store slug from an Arabic store name and updates slug index + Firestore in safe order', async () => {
    const store = makeStore('store_8ba16b939d634ab9', 'mltqa-alzbwn', 'مؤسسة جبال العلا لتجارة');
    StoreManager.saveAllStores([store], { skipLocalServerSync: true });
    StoreManager.recordSlugMapping('mltqa-alzbwn', store.id);

    const callOrder: string[] = [];
    const remoteSlugs: Record<string, { storeId: string; ownerId: string }> = {
      'slugs/mltqa-alzbwn': { storeId: store.id, ownerId: store.ownerId },
    };

    mockGetDoc.mockImplementation(async (ref: { path: string }) => {
      const existing = remoteSlugs[ref.path];
      return {
        exists: () => Boolean(existing),
        data: () => existing,
      };
    });

    mockSetDoc.mockImplementation(async (ref: { path: string }, payload: any) => {
      callOrder.push(`set:${ref.path}`);
      if (ref.path.startsWith('slugs/')) {
        remoteSlugs[ref.path] = { storeId: payload.storeId, ownerId: payload.ownerId };
      }
    });

    mockDeleteDoc.mockImplementation(async (ref: { path: string }) => {
      callOrder.push(`delete:${ref.path}`);
      delete remoteSlugs[ref.path];
    });

    const res = await StoreManager.syncSlugWithStoreName(store.id, 'مؤسسة جبال العلا لتجارة');

    expect(res.success).toBe(true);
    expect(res.unchanged).toBeUndefined();
    expect(res.updatedStore?.slug).toBe('est-jbal-alala-ltjara');

    // Local store & slug index updated cleanly
    expect(StoreManager.getStoreById(store.id)?.slug).toBe('est-jbal-alala-ltjara');
    expect(StoreManager.resolveMappedStoreIdBySlug('est-jbal-alala-ltjara')).toBe(store.id);
    expect(StoreManager.resolveMappedStoreIdBySlug('mltqa-alzbwn')).toBeNull();
    expect(StoreManager.getStoreBySlug('est-jbal-alala-ltjara')?.id).toBe(store.id);

    // New store doc & new /slugs/{newSlug} created BEFORE /slugs/{oldSlug} is deleted
    const setStoreIdx = callOrder.indexOf(`set:stores/${store.id}`);
    const setNewSlugIdx = callOrder.indexOf('set:slugs/est-jbal-alala-ltjara');
    const deleteOldSlugIdx = callOrder.indexOf('delete:slugs/mltqa-alzbwn');
    expect(setStoreIdx).toBeGreaterThanOrEqual(0);
    expect(setNewSlugIdx).toBeGreaterThan(setStoreIdx);
    expect(deleteOldSlugIdx).toBeGreaterThan(setNewSlugIdx);
  });

  it('does not delete old /slugs/{oldSlug} if it belongs to a different store', async () => {
    const store = makeStore('store_mine', 'shared-old-slug', 'متجر جديد رائع');
    StoreManager.saveAllStores([store], { skipLocalServerSync: true });

    mockGetDoc.mockImplementation(async (ref: { path: string }) => {
      if (ref.path === 'slugs/shared-old-slug') {
        return {
          exists: () => true,
          data: () => ({ storeId: 'store_other_owner', ownerId: 'someone_else' }),
        };
      }
      return { exists: () => false, data: () => undefined };
    });

    const res = await StoreManager.syncSlugWithStoreName(store.id, 'متجر جديد رائع');
    expect(res.success).toBe(true);
    expect(res.updatedStore?.slug).toBe('store-jdyd-raea');
    expect(mockDeleteDoc).not.toHaveBeenCalled();
  });

  it('skips setDoc on /slugs/{slug} in syncStoreToFirestore when the slug doc already exists', async () => {
    const store = makeStore('store_existing_slug', 'est-jbal-alala', 'مؤسسة جبال العلا');
    mockGetDoc.mockImplementation(async (ref: { path: string }) => {
      if (ref.path === 'slugs/est-jbal-alala') {
        return {
          exists: () => true,
          data: () => ({ storeId: store.id, ownerId: store.ownerId }),
        };
      }
      return { exists: () => false, data: () => undefined };
    });

    const ok = await StoreManager.syncStoreToFirestore(store);
    expect(ok).toBe(true);

    const slugSetCalls = mockSetDoc.mock.calls.filter(
      (call) => call[0]?.path === 'slugs/est-jbal-alala'
    );
    expect(slugSetCalls).toHaveLength(0);
  });

  it('resolves local and Firestore slug collisions with deterministic suffixes and respects length/reserved rules', async () => {
    const storeA = makeStore('store_a', 'est-jbal-alala', 'مؤسسة جبال العلا');
    const storeB = makeStore('store_b', 'old-slug-b', 'متجر مؤقت');
    StoreManager.saveAllStores([storeA, storeB], { skipLocalServerSync: true });

    // Local collision with storeA + remote collision on -2 -> picks -3
    mockGetDoc.mockImplementation(async (ref: { path: string }) => {
      if (ref.path === 'slugs/est-jbal-alala-2') {
        return {
          exists: () => true,
          data: () => ({ storeId: 'store_remote_c', ownerId: 'other_uid' }),
        };
      }
      return { exists: () => false, data: () => undefined };
    });

    const collidedSlug = await StoreManager.resolveUniqueSlugForStoreName(
      storeB.id,
      'مؤسسة جبال العلا'
    );
    expect(collidedSlug).toBe('est-jbal-alala-3');

    // Reserved slug handling
    const reservedResolved = await StoreManager.resolveUniqueSlugForStoreName(storeB.id, 'admin');
    expect(reservedResolved).toBe('admin-store');

    // Short name handling (< 3 chars)
    const shortResolved = await StoreManager.resolveUniqueSlugForStoreName(storeB.id, 'AI');
    expect(shortResolved).toBe('shop-ai');

    // Very long name with collision stays <= 40 chars
    const longName = 'super-ultra-mega-long-store-brand-name-extra-words-here';
    const longBase = longName.slice(0, 40).replace(/-+$/g, '');
    mockGetDoc.mockImplementation(async (ref: { path: string }) => {
      if (ref.path === `slugs/${longBase}`) {
        return {
          exists: () => true,
          data: () => ({ storeId: 'store_other', ownerId: 'other_uid' }),
        };
      }
      return { exists: () => false, data: () => undefined };
    });
    const longResolved = await StoreManager.resolveUniqueSlugForStoreName(storeB.id, longName);
    expect(longResolved).toBeTruthy();
    expect(longResolved!.length).toBeLessThanOrEqual(40);
    expect(longResolved!.endsWith('-2')).toBe(true);
  });

  it('never alters the demo store (store_aurora_01) slug automatically', async () => {
    const demoStore = makeStore('store_aurora_01', 'aurora', 'أورورا', 'system_demo');
    StoreManager.saveAllStores([demoStore], { skipLocalServerSync: true });

    const res = await StoreManager.syncSlugWithStoreName('store_aurora_01', 'اسم جديد للتجربة');
    expect(res.success).toBe(true);
    expect(res.unchanged).toBe(true);
    expect(StoreManager.getStoreById('store_aurora_01')?.slug).toBe('aurora');
  });

  it('wires handleUpdateSettings in App.tsx to sync slug dynamically and update browser URL', () => {
    const appSource = fs.readFileSync(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    expect(appSource).toContain('StoreManager.syncSlugWithStoreName(targetStoreId, nextStoreName)');
    expect(appSource).toContain('syncBrowserUrlSlug(res.updatedStore.slug)');
    expect(appSource).toContain('/^\\/s\\/[^/]+/i');
  });
});
