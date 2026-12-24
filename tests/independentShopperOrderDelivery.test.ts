import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockDb = {
  collection: vi.fn(),
  collectionGroup: vi.fn(),
  runTransaction: vi.fn(),
};

const enqueueInTxMock = vi.fn();
const processNotificationJobMock = vi.fn().mockResolvedValue(undefined);
const scheduleNotificationDispatchMock = vi.fn(async (task: () => Promise<any>) => {
  await task();
});

vi.mock('../api/_firebaseAdmin.js', () => ({
  getAdminFirestore: () => mockDb,
  getAdminAuth: () => ({ verifyIdToken: vi.fn() }),
  hasFirebaseAdminCredentials: () => false,
}));

vi.mock('../api/_notificationEngine.js', () => ({
  enqueueNotificationJob: vi.fn().mockResolvedValue(undefined),
  enqueueNotificationJobInTransaction: (...args: any[]) => enqueueInTxMock(...args),
  processNotificationJob: (...args: any[]) => processNotificationJobMock(...args),
  scheduleNotificationDispatch: (task: () => Promise<any>) => scheduleNotificationDispatchMock(task),
}));

import createOrderHandler from '../api/_handlers/createOrder';
import { StoreManager } from '../src/services/storeManager';
import type { Order } from '../src/types/store';

function createMockRes() {
  const res: any = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: null as any,
    writableEnded: false,
    headersSent: false,
    setHeader(k: string, v: string) {
      this.headers[k] = v;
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
    end() {
      this.writableEnded = true;
      this.headersSent = true;
      return this;
    },
  };
  return res;
}

function hasUndefinedDeep(value: unknown): boolean {
  if (value === undefined) return true;
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some(hasUndefinedDeep);
  return Object.values(value).some(hasUndefinedDeep);
}

describe('Independent Shopper Order Delivery & Merchant Notification Regression Suite', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalAllowedOrigin = process.env.ALLOWED_ORIGIN;
  const originalTurnstileSecret = process.env.TURNSTILE_SECRET_KEY;
  const originalRequireTurnstile = process.env.REQUIRE_TURNSTILE;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.TURNSTILE_SECRET_KEY;
    delete process.env.REQUIRE_TURNSTILE;
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    if (originalAllowedOrigin !== undefined) process.env.ALLOWED_ORIGIN = originalAllowedOrigin;
    else delete process.env.ALLOWED_ORIGIN;
    if (originalTurnstileSecret !== undefined) process.env.TURNSTILE_SECRET_KEY = originalTurnstileSecret;
    else delete process.env.TURNSTILE_SECRET_KEY;
    if (originalRequireTurnstile !== undefined) process.env.REQUIRE_TURNSTILE = originalRequireTurnstile;
    else delete process.env.REQUIRE_TURNSTILE;
  });

  it('persists order to Firestore without undefined fields and dispatches merchant notifications in production when Turnstile is not configured', async () => {
    process.env.NODE_ENV = 'production';
    process.env.ALLOWED_ORIGIN = 'https://quick-ecommerce-saas-app.web.app';

    const txWrites: { ref: any; data: any }[] = [];
    const storeRef: any = {
      id: 'store_live_merchant',
      collection: vi.fn((sub: string) => ({
        doc: vi.fn((id: string) => ({ id, _sub: sub })),
      })),
    };

    mockDb.collection.mockImplementation((name: string) => {
      if (name === 'stores') return { doc: () => storeRef };
      if (name === 'tracking') return { doc: (id: string) => ({ id, _col: 'tracking' }) };
      return { doc: () => ({}) };
    });

    mockDb.runTransaction.mockImplementation(async (cb: any) => {
      const tx = {
        get: vi.fn(async (ref: any) => {
          if (ref === storeRef) {
            return {
              exists: true,
              data: () => ({
                slug: 'merchant-shop',
                ownerId: 'uid_merchant_1',
                settings: {
                  storeName: 'متجر التاجر',
                  city: 'الرياض',
                  standardShippingRate: 20,
                  freeShippingThreshold: 250,
                  currency: 'ر.س',
                },
                products: [
                  { id: 'prod-1', name: 'منتج تجريبي', price: 120, inStock: true, stockQuantity: 5 },
                ],
              }),
            };
          }
          if (ref._sub === 'private') return { exists: false, data: () => ({}) };
          return { exists: false };
        }),
        set: vi.fn((ref: any, data: any) => {
          txWrites.push({ ref, data });
        }),
        update: vi.fn(),
      };
      return cb(tx);
    });

    const res = createMockRes();
    await createOrderHandler(
      {
        method: 'POST',
        headers: {
          origin: 'https://quick-ecommerce-saas-app.web.app',
          'x-forwarded-for': '203.0.113.42',
        },
        body: {
          storeId: 'store_live_merchant',
          items: [{ productId: 'prod-1', qty: 1 }],
          customer: {
            name: 'متسوق مستقل',
            phone: '0551234567',
            city: 'الرياض',
            address: 'حي النرجس',
          },
          paymentMethod: 'cod',
          turnstileToken: 'dev-bypass-token',
        },
      },
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.order).toBeDefined();
    expect(res.body.order.status).toBe('Received');

    // Order doc written to Firestore with ZERO undefined values (Firebase Admin v13 safe)
    const orderWrite = txWrites.find((w) => w.ref?._sub === 'orders');
    expect(orderWrite).toBeDefined();
    expect(hasUndefinedDeep(orderWrite!.data)).toBe(false);
    expect(orderWrite!.data.discountCode).toBeNull();
    expect('unit' in orderWrite!.data.items[0]).toBe(false);

    // Tracking projection written
    const trackingWrite = txWrites.find((w) => w.ref?._col === 'tracking');
    expect(trackingWrite).toBeDefined();
    expect(hasUndefinedDeep(trackingWrite!.data)).toBe(false);

    // Durable notification job enqueued AND dispatched
    expect(enqueueInTxMock).toHaveBeenCalledTimes(1);
    expect(scheduleNotificationDispatchMock).toHaveBeenCalledTimes(1);
    expect(processNotificationJobMock).toHaveBeenCalledTimes(1);
    expect(processNotificationJobMock.mock.calls[0][0].storeId).toBe('store_live_merchant');
    expect(processNotificationJobMock.mock.calls[0][0].eventType).toBe('order.created');
  });

  it('still fails closed with 503 when REQUIRE_TURNSTILE=true and TURNSTILE_SECRET_KEY is missing', async () => {
    process.env.NODE_ENV = 'production';
    process.env.ALLOWED_ORIGIN = 'https://quick-ecommerce-saas-app.web.app';
    process.env.REQUIRE_TURNSTILE = 'true';

    const res = createMockRes();
    await createOrderHandler(
      {
        method: 'POST',
        headers: {
          origin: 'https://quick-ecommerce-saas-app.web.app',
          'x-forwarded-for': '203.0.113.43',
        },
        body: {
          storeId: 'store_live_merchant',
          items: [{ productId: 'prod-1', qty: 1 }],
          customer: {
            name: 'متسوق مستقل',
            phone: '0551234568',
            city: 'الرياض',
            address: 'حي النرجس',
          },
          paymentMethod: 'cod',
        },
      },
      res
    );

    expect(res.statusCode).toBe(503);
    expect(res.body.code).toBe('TURNSTILE_NOT_CONFIGURED');
  });

  it('StoreManager.syncCachedOrders updates local store cache so real-time orders are not overwritten by handleDbSync', () => {
    const storeMap = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => storeMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storeMap.set(k, String(v));
      },
      removeItem: (k: string) => {
        storeMap.delete(k);
      },
      clear: () => {
        storeMap.clear();
      },
      key: (i: number) => Array.from(storeMap.keys())[i] ?? null,
      get length() {
        return storeMap.size;
      },
    };
    vi.stubGlobal('localStorage', mockStorage);

    try {
      const store = StoreManager.createStore({
        storeName: 'متجر الإشعارات الفورية',
        ownerId: 'merchant_live_sync',
        tagline: 'اختبار المزامنة',
        whatsappNumber: '966500000001',
        currency: 'ر.س',
        primaryColor: '#0F172A',
        accentColor: '#2563EB',
        backgroundColor: '#F8FAFC',
        logoLetter: 'م',
        initialProducts: [],
      });

      expect(StoreManager.getStoreById(store.id)?.orders).toHaveLength(0);

      const incomingOrder: Order = {
        id: 'ORD-LIVE99',
        storeId: store.id,
        timestamp: new Date().toISOString(),
        customerName: 'عميل مستقل',
        customerPhone: '+966551234567',
        city: 'الرياض',
        deliveryAddress: 'حي الياسمين',
        paymentMethod: 'cod',
        itemsSummary: '1x منتج',
        items: [{ productId: 'p1', name: 'منتج', price: 100, quantity: 1 }],
        subtotal: 100,
        shippingFee: 20,
        grandTotal: 120,
        status: 'Received',
      };

      StoreManager.syncCachedOrders(store.id, [incomingOrder]);

      const refreshed = StoreManager.getStoreById(store.id);
      expect(refreshed?.orders).toHaveLength(1);
      expect(refreshed?.orders[0].id).toBe('ORD-LIVE99');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
