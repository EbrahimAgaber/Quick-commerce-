import { describe, it, expect, beforeEach, vi } from 'vitest';

const { mockGetAdminFirestore } = vi.hoisted(() => ({
  mockGetAdminFirestore: vi.fn(),
}));

vi.mock('../api/_firebaseAdmin', () => ({
  getAdminFirestore: mockGetAdminFirestore,
  hasFirebaseAdminCredentials: () => false,
}));

import { StoreManager } from '../src/services/storeManager';
import createOrderHandler from '../api/createOrder';

function createLocalStorageMock() {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => (key in store ? store[key] : null),
    setItem: (key: string, value: string) => {
      store[key] = String(value);
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
    get length() {
      return Object.keys(store).length;
    },
    key: (idx: number) => Object.keys(store)[idx] || null,
  };
}

function createMockRes() {
  const res: any = {
    statusCode: 200,
    headers: {} as Record<string, any>,
    body: undefined as any,
    writableEnded: false,
    headersSent: false,
    setHeader(key: string, val: any) {
      this.headers[key] = val;
      return this;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: any) {
      this.body = data;
      this.writableEnded = true;
      this.headersSent = true;
      return this;
    },
    end(data?: any) {
      if (data !== undefined) this.body = data;
      this.writableEnded = true;
      this.headersSent = true;
      return this;
    },
  };
  return res;
}

describe('Merchant Store-Closed Ordering Control', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createLocalStorageMock());
    vi.stubGlobal('window', {
      dispatchEvent: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      location: { origin: 'http://localhost:3000', hostname: 'localhost', pathname: '/', search: '' },
    });
    vi.clearAllMocks();
  });

  it('persists isStoreClosed and storeClosedMessage via StoreManager', () => {
    const active = StoreManager.getActiveStore();
    const customMsg = 'نعود لاستقبال الطلبات غداً الساعة 9 صباحاً';

    StoreManager.updateStore({
      ...active,
      settings: {
        ...active.settings,
        isStoreClosed: true,
        storeClosedMessage: customMsg,
      },
    });

    const reloaded = StoreManager.getStoreById(active.id);
    expect(reloaded?.settings.isStoreClosed).toBe(true);
    expect(reloaded?.settings.storeClosedMessage).toBe(customMsg);

    // Re-opening preserves custom message and flips boolean
    StoreManager.updateStore({
      ...reloaded!,
      settings: {
        ...reloaded!.settings,
        isStoreClosed: false,
      },
    });

    const reopened = StoreManager.getStoreById(active.id);
    expect(reopened?.settings.isStoreClosed).toBe(false);
    expect(reopened?.settings.storeClosedMessage).toBe(customMsg);
  });

  it('rejects new orders in StoreManager.submitOrderToServer when store is closed, and allows them when reopened', async () => {
    const active = StoreManager.getActiveStore();
    const firstProduct = active.products[0];
    expect(firstProduct).toBeDefined();

    // Close store
    StoreManager.updateStore({
      ...active,
      settings: {
        ...active.settings,
        isStoreClosed: true,
        storeClosedMessage: 'مغلق للصيانة',
      },
    });

    const rejected = await StoreManager.submitOrderToServer({
      storeId: active.id,
      items: [{ productId: firstProduct.id, qty: 1 }],
      customer: {
        name: 'خالد العتيبي',
        phone: '0551234567',
        city: 'الرياض',
        address: 'حي العليا',
        deliveryType: 'delivery',
      },
      paymentMethod: 'cod',
    });

    expect(rejected.success).toBe(false);
    expect(rejected.error).toBe('المتجر مغلق حالياً ولا يستقبل طلبات جديدة');

    // Reopen store and confirm orders succeed again
    const latest = StoreManager.getStoreById(active.id)!;
    StoreManager.updateStore({
      ...latest,
      settings: {
        ...latest.settings,
        isStoreClosed: false,
      },
    });

    const accepted = await StoreManager.submitOrderToServer({
      storeId: active.id,
      items: [{ productId: firstProduct.id, qty: 1 }],
      customer: {
        name: 'خالد العتيبي',
        phone: '0551234567',
        city: 'الرياض',
        address: 'حي العليا',
        deliveryType: 'delivery',
      },
      paymentMethod: 'cod',
    });

    expect(accepted.success).toBe(true);
    expect(accepted.order?.id).toBeTruthy();
  });

  it('rejects new orders with HTTP 403 in api/createOrder.ts when store settings.isStoreClosed is true', async () => {
    mockGetAdminFirestore.mockReturnValue({
      collection: () => ({
        doc: () => ({
          collection: () => ({
            doc: () => ({}),
          }),
        }),
      }),
      runTransaction: async (fn: (tx: any) => Promise<any>) => {
        const tx = {
          get: async () => ({
            exists: true,
            data: () => ({
              id: 'store_closed_test',
              settings: {
                storeName: 'متجر مغلق',
                isStoreClosed: true,
                storeClosedMessage: 'نعود غداً',
              },
            }),
          }),
          set: vi.fn(),
          update: vi.fn(),
        };
        return fn(tx);
      },
    });

    const req: any = {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
      socket: { remoteAddress: '127.0.0.1' },
      body: {
        storeId: 'store_closed_test',
        items: [{ productId: 'prod_1', qty: 1 }],
        customer: {
          name: 'سارة الشمري',
          phone: '0559876543',
          city: 'الرياض',
          address: 'حي النرجس',
          deliveryType: 'delivery',
        },
        paymentMethod: 'cod',
      },
    };
    const res = createMockRes();

    await createOrderHandler(req, res);

    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({
      error: 'المتجر مغلق حالياً ولا يستقبل طلبات جديدة',
      success: false,
    });
  });
});
