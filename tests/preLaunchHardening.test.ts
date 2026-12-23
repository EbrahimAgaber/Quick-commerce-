import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockDb = {
  collection: vi.fn(),
  collectionGroup: vi.fn(),
  runTransaction: vi.fn(),
};

const mockAuth = {
  verifyIdToken: vi.fn(),
};

vi.mock('../api/_firebaseAdmin.js', () => ({
  getAdminFirestore: () => mockDb,
  getAdminAuth: () => mockAuth,
  hasFirebaseAdminCredentials: () => false,
}));

vi.mock('../api/_notificationEngine.js', () => ({
  enqueueNotificationJob: vi.fn().mockResolvedValue(undefined),
  enqueueNotificationJobInTransaction: vi.fn(),
  processNotificationJob: vi.fn().mockResolvedValue(undefined),
  scheduleNotificationDispatch: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../api/_stockManager.js', () => ({
  releaseOrderStock: vi.fn().mockResolvedValue({ success: true }),
}));

import {
  verifyWebhookSignature,
  generateWebhookSignature,
  generateDriverDispatchToken,
  verifyDriverDispatchToken,
} from '../api/_security';
import updateOrderStatusHandler from '../api/_handlers/updateOrderStatus';
import paylinkWebhookHandler from '../api/_handlers/paylinkWebhook';
import createOrderHandler from '../api/_handlers/createOrder';
import createPaylinkInvoiceHandler from '../api/_handlers/createPaylinkInvoice';
import releaseExpiredOrdersHandler from '../api/_handlers/releaseExpiredOrders';
import { zatcaPhase2Engine } from '../src/services/zatcaPhase2Engine';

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

describe('Pre-Launch Hardening Regression Suite (P0 & P1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.PAYLINK_WEBHOOK_SECRET;
    delete process.env.TURNSTILE_SECRET_KEY;
    process.env.CRON_SECRET = 'test-cron-secret';
  });

  it('P1-3: verifyWebhookSignature returns false without throwing on mismatched length signatures', () => {
    const payload = JSON.stringify({ event: 'order.created' });
    const signed = generateWebhookSignature('my-secret', payload);
    expect(verifyWebhookSignature('my-secret', payload, signed.header)).toBe(true);
    expect(() => verifyWebhookSignature('my-secret', payload, `t=${signed.timestamp},v1=short`)).not.toThrow();
    expect(verifyWebhookSignature('my-secret', payload, `t=${signed.timestamp},v1=short`)).toBe(false);
  });

  it('P0-2: driver dispatch HMAC tokens are order-scoped and expire properly', () => {
    const token = generateDriverDispatchToken('store_1', 'ORD-1234', 60_000)!;
    expect(token).toBeTruthy();
    expect(verifyDriverDispatchToken(token, 'store_1', 'ORD-1234')).toBe(true);
    expect(verifyDriverDispatchToken(token, 'store_1', 'ORD-9999')).toBe(false);
    expect(verifyDriverDispatchToken(token, 'store_2', 'ORD-1234')).toBe(false);

    const expired = generateDriverDispatchToken('store_1', 'ORD-1234', -1000)!;
    expect(verifyDriverDispatchToken(expired, 'store_1', 'ORD-1234')).toBe(false);
  });

  it('P0-2: updateOrderStatus rejects unauthenticated driver Out for Delivery & accepts valid dispatchToken while stripping merchant fields', async () => {
    const orderUpdates: Record<string, any>[] = [];
    const orderRef = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          id: 'ORD-5555',
          status: 'In Progress',
          deliveryPin: '4321',
          courierPhone: '+966500000001',
          grandTotal: 100,
          paymentMethod: 'cod',
        }),
      }),
      update: vi.fn(async (data: any) => {
        orderUpdates.push(data);
      }),
    };
    const trackingRef = {
      get: vi.fn().mockResolvedValue({ exists: true, data: () => ({}) }),
      update: vi.fn().mockResolvedValue(undefined),
    };
    const storeRef = {
      get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ ownerId: 'merchant_1', settings: {} }) }),
      collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue(orderRef) }),
    };

    mockDb.collection.mockImplementation((name: string) => {
      if (name === 'stores') return { doc: () => storeRef };
      if (name === 'tracking') return { doc: () => trackingRef };
      return { doc: () => ({}) };
    });

    // 1. Unauthenticated attacker without token -> 403
    const resDenied = createMockRes();
    await updateOrderStatusHandler(
      {
        method: 'POST',
        headers: {},
        body: {
          storeId: 'store_1',
          orderId: 'ORD-5555',
          source: 'driver',
          status: 'Out for Delivery',
          courierPhone: '+966599999999',
        },
      },
      resDenied
    );
    expect(resDenied.statusCode).toBe(403);
    expect(orderUpdates.length).toBe(0);

    // 2. Valid driver dispatchToken -> 200, but merchant-only fields (courierPhone, driverSettled) are stripped
    const validToken = generateDriverDispatchToken('store_1', 'ORD-5555');
    const resAllowed = createMockRes();
    await updateOrderStatusHandler(
      {
        method: 'POST',
        headers: {},
        body: {
          storeId: 'store_1',
          orderId: 'ORD-5555',
          source: 'driver',
          status: 'Out for Delivery',
          dispatchToken: validToken,
          courierPhone: '+966599999999',
          driverSettled: true,
        },
      },
      resAllowed
    );
    expect(resAllowed.statusCode).toBe(200);
    expect(orderUpdates[0].status).toBe('Out for Delivery');
    expect(orderUpdates[0].courierPhone).toBeUndefined();
    expect(orderUpdates[0].driverSettled).toBeUndefined();
  });

  it('P0-4: paylinkWebhook fails closed (401) when no webhook secret is configured', async () => {
    const privateDoc = { get: vi.fn().mockResolvedValue({ exists: true, data: () => ({}) }) };
    const trackingDoc = { get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ storeId: 'store_1' }) }) };

    mockDb.collection.mockImplementation((name: string) => {
      if (name === 'tracking') return { doc: () => trackingDoc };
      if (name === 'stores') {
        return {
          doc: () => ({
            collection: () => ({ doc: () => privateDoc }),
          }),
        };
      }
      return { doc: () => ({}) };
    });

    const res = createMockRes();
    await paylinkWebhookHandler(
      {
        method: 'POST',
        headers: {},
        body: { transactionNo: 'TX-123', merchantOrderNumber: 'ORD-1', orderStatus: 'Paid' },
      },
      res
    );
    expect(res.statusCode).toBe(401);
  });

  it('P0-7: createOrder adds 15% VAT to grandTotal when pricesIncludeVat is false', async () => {
    const storeRef: any = {
      id: 'store_vat',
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
                slug: 'vat-store',
                settings: {
                  zatcaComplianceType: 'phase_1',
                  vatNumber: '300000000000003',
                  vatRate: 0.15,
                  pricesIncludeVat: false,
                  shippingFee: 0,
                  city: 'الرياض',
                },
                products: [{ id: 'p1', name: 'Test', price: 100, inStock: true, stockQuantity: 10 }],
              }),
            };
          }
          if (ref._sub === 'private') return { exists: false, data: () => ({}) };
          if (ref._sub === 'products') return { exists: false };
          if (ref._sub === 'orders') return { exists: false };
          return { exists: false };
        }),
        set: vi.fn(),
        update: vi.fn(),
      };
      return cb(tx);
    });

    const res = createMockRes();
    await createOrderHandler(
      {
        method: 'POST',
        headers: {},
        body: {
          storeId: 'store_vat',
          items: [{ productId: 'p1', qty: 1 }],
          customer: {
            name: 'أحمد',
            phone: '0501234567',
            city: 'الرياض',
            address: 'حي العليا',
          },
          paymentMethod: 'cod',
        },
      },
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.subtotal).toBe(100);
    expect(res.body.order.vatAmount).toBe(15);
    expect(res.body.grandTotal).toBe(115);
  });

  it('P1-2: createPaylinkInvoice rejects untrusted external callBackUrl (open redirect protection)', async () => {
    const storeRef = {
      id: 'store_1',
      get: vi.fn().mockResolvedValue({ exists: true, id: 'store_1', data: () => ({ slug: 's1', settings: {} }) }),
      collection: vi.fn((sub: string) => ({
        doc: () => ({
          get: vi.fn().mockResolvedValue(
            sub === 'orders'
              ? { exists: true, data: () => ({ grandTotal: 50, items: [] }) }
              : { exists: false, data: () => ({}) }
          ),
        }),
      })),
    };
    mockDb.collection.mockReturnValue({ doc: () => storeRef });

    const res = createMockRes();
    await createPaylinkInvoiceHandler(
      {
        method: 'POST',
        headers: { origin: 'https://storelink.sa' },
        body: {
          storeId: 'store_1',
          orderId: 'ORD-1',
          callBackUrl: 'https://evil-phishing.example.com/steal',
        },
      },
      res
    );
    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('P0-5: releaseExpiredOrders queries collectionGroup("orders") filtered by Pending Payment', async () => {
    const whereCalls: any[] = [];
    const queryChain: any = {
      where: vi.fn((field: string, op: string, val: any) => {
        whereCalls.push([field, op, val]);
        return queryChain;
      }),
      limit: vi.fn(() => queryChain),
      get: vi.fn().mockResolvedValue({ docs: [] }),
    };
    mockDb.collectionGroup.mockReturnValue(queryChain);

    const res = createMockRes();
    await releaseExpiredOrdersHandler(
      {
        method: 'POST',
        headers: { 'x-cron-secret': 'test-cron-secret' },
      },
      res
    );

    expect(res.statusCode).toBe(200);
    expect(mockDb.collectionGroup).toHaveBeenCalledWith('orders');
    expect(whereCalls.some((c) => c[0] === 'status' && c[2] === 'Pending Payment')).toBe(true);
    expect(mockDb.collection).not.toHaveBeenCalledWith('stores');
  });

  it('P0-6: zatcaPhase2Engine escapes XML special characters and marks NON_CERTIFIED_PREVIEW', () => {
    const stamped = zatcaPhase2Engine.stampInvoice({
      invoiceNumber: 'INV-1',
      uuid: '12345678-1234-4123-8123-123456789012',
      issueDate: '2026-12-23',
      issueTime: '12:00:00',
      sellerName: 'R&D <Store> "KSA"',
      sellerVatNumber: '300000000000003',
      sellerAddress: { street: 'Main & 1st', buildingNumber: '1234', city: 'Riyadh', postalCode: '12345', district: 'Olaya' },
      lineItems: [{ name: 'Oil <Pure> & Co', quantity: 1, unitPrice: 100, vatRate: 0.15 }],
    });

    expect(stamped.certificationStatus).toBe('NON_CERTIFIED_PREVIEW');
    expect(stamped.ublXml).toContain('R&amp;D &lt;Store&gt; &quot;KSA&quot;');
    expect(stamped.ublXml).toContain('Oil &lt;Pure&gt; &amp; Co');
  });
});
