import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockCaptainsStore = new Map<string, any>();

const mockDb = {
  collection: vi.fn((name: string) => {
    if (name !== 'captains') return { doc: () => ({}) };
    return {
      get: vi.fn(async () => ({
        forEach: (cb: (d: any) => void) => {
          for (const [id, data] of mockCaptainsStore.entries()) {
            cb({
              id,
              data: () => data,
              ref: {
                update: vi.fn(async (updates: any) => {
                  const existing = mockCaptainsStore.get(id) || {};
                  mockCaptainsStore.set(id, { ...existing, ...updates });
                }),
              },
            });
          }
        },
      })),
      where: vi.fn((field: string, _op: string, value: any) => ({
        limit: vi.fn(() => ({
          get: vi.fn(async () => {
            const matches = Array.from(mockCaptainsStore.values()).filter((c) => c[field] === value);
            return { empty: matches.length === 0, docs: matches };
          }),
        })),
      })),
      doc: vi.fn((id: string) => ({
        get: vi.fn(async () => ({
          exists: mockCaptainsStore.has(id),
          data: () => mockCaptainsStore.get(id),
        })),
        set: vi.fn(async (data: any) => {
          mockCaptainsStore.set(id, data);
        }),
        update: vi.fn(async (updates: any) => {
          const existing = mockCaptainsStore.get(id) || {};
          mockCaptainsStore.set(id, { ...existing, ...updates });
        }),
        delete: vi.fn(async () => {
          mockCaptainsStore.delete(id);
        }),
      })),
    };
  }),
};

const mockAuth = {
  verifyIdToken: vi.fn(),
  setCustomUserClaims: vi.fn().mockResolvedValue(undefined),
};

vi.mock('../api/_firebaseAdmin.js', () => ({
  getAdminFirestore: () => mockDb,
  getAdminAuth: () => mockAuth,
  hasFirebaseAdminCredentials: () => false,
}));

import adminCaptainsHandler from '../api/_handlers/adminCaptains';
import captainPortalHandler from '../api/_handlers/captainPortal';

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

describe('Platform Owner Exclusive Driver Management API (/api/admin/captains)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCaptainsStore.clear();
  });

  it('hides owner status cleanly (?check=1 -> false) and blocks merchants/shoppers with 403', async () => {
    mockAuth.verifyIdToken.mockResolvedValue({ uid: 'merchant_1', email: 'merchant@store.sa' });

    const checkRes = createMockRes();
    await adminCaptainsHandler(
      { method: 'GET', query: { check: '1' }, headers: { authorization: 'Bearer merchant_tok' } },
      checkRes
    );
    expect(checkRes.statusCode).toBe(200);
    expect(checkRes.body.isPlatformOwner).toBe(false);

    const listRes = createMockRes();
    await adminCaptainsHandler(
      { method: 'GET', query: {}, headers: { authorization: 'Bearer merchant_tok' } },
      listRes
    );
    expect(listRes.statusCode).toBe(403);

    const delRes = createMockRes();
    await adminCaptainsHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer merchant_tok' },
        body: { action: 'delete', captainId: 'cap_1' },
      },
      delRes
    );
    expect(delRes.statusCode).toBe(403);
  });

  it('recognizes gaberibra48@gmail.com, bootstraps platform_owner custom claim, and runs full register -> update -> suspend -> delete flow', async () => {
    mockAuth.verifyIdToken.mockResolvedValue({ uid: 'owner_uid', email: 'gaberibra48@gmail.com' });

    // 1. Check owner status & bootstrap claim
    const checkRes = createMockRes();
    await adminCaptainsHandler(
      { method: 'GET', query: { check: '1' }, headers: { authorization: 'Bearer owner_tok' } },
      checkRes
    );
    expect(checkRes.statusCode).toBe(200);
    expect(checkRes.body.isPlatformOwner).toBe(true);
    expect(mockAuth.setCustomUserClaims).toHaveBeenCalledWith('owner_uid', { role: 'platform_owner' });

    // 2. Register a new driver with code
    const regRes = createMockRes();
    await adminCaptainsHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer owner_tok', origin: 'https://quick-ecommerce-saas-app.web.app' },
        body: {
          action: 'register',
          name: 'عبدالله القحطاني',
          phone: '0551234567',
          city: 'الرياض',
          vehicleType: 'car',
          platformFeePercent: 2.0,
          activateImmediately: true,
        },
      },
      regRes
    );
    expect(regRes.statusCode).toBe(200);
    expect(regRes.body.success).toBe(true);
    expect(regRes.body.captain.status).toBe('active');
    expect(regRes.body.activationCode).toMatch(/^CAP-/);
    expect(regRes.body.whatsAppUrl).toContain('wa.me/966551234567');

    const captainId = regRes.body.captain.id;

    // 3. Reject duplicate phone
    const dupRes = createMockRes();
    await adminCaptainsHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer owner_tok' },
        body: { action: 'register', name: 'Duplicate', phone: '0551234567', city: 'جدة' },
      },
      dupRes
    );
    expect(dupRes.statusCode).toBe(409);

    // 4. List all captains
    const listRes = createMockRes();
    await adminCaptainsHandler(
      { method: 'GET', query: {}, headers: { authorization: 'Bearer owner_tok' } },
      listRes
    );
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body.captains).toHaveLength(1);

    // 5. Suspend & update code/fee
    const updRes = createMockRes();
    await adminCaptainsHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer owner_tok' },
        body: { action: 'update', captainId, status: 'suspended', activationCode: 'CAP-VIP99', platformFeePercent: 1.5 },
      },
      updRes
    );
    expect(updRes.statusCode).toBe(200);
    expect(updRes.body.captain.status).toBe('suspended');
    expect(updRes.body.captain.activationCode).toBe('CAP-VIP99');
    expect(updRes.body.captain.platformFeePercent).toBe(1.5);

    // 6. Permanently delete driver
    const delRes = createMockRes();
    await adminCaptainsHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer owner_tok' },
        body: { action: 'delete', captainId },
      },
      delRes
    );
    expect(delRes.statusCode).toBe(200);
    expect(delRes.body.deletedId).toBe(captainId);
    expect(mockCaptainsStore.has(captainId)).toBe(false);

    // 7. Idempotent delete on already-missing/ghost captain returns 200 (never blocks cleanup)
    const ghostDelRes = createMockRes();
    await adminCaptainsHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer owner_tok' },
        body: { action: 'delete', captainId: 'legacy_seeded_ghost_1' },
      },
      ghostDelRes
    );
    expect(ghostDelRes.statusCode).toBe(200);
    expect(ghostDelRes.body.alreadyDeleted).toBe(true);

    // 8. Bulk delete multiple seeded/test drivers in one request
    mockCaptainsStore.set('seed_1', { id: 'seed_1', name: 'Seed 1', phone: '0500000001' });
    mockCaptainsStore.set('seed_2', { id: 'seed_2', name: 'Seed 2', phone: '0500000002' });
    const bulkRes = createMockRes();
    await adminCaptainsHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer owner_tok' },
        body: { action: 'bulk_delete', captainIds: ['seed_1', 'seed_2'] },
      },
      bulkRes
    );
    expect(bulkRes.statusCode).toBe(200);
    expect(bulkRes.body.deletedCount).toBe(2);
    expect(mockCaptainsStore.size).toBe(0);
  });

  it('completes the full end-to-end cycle: driver self-registers -> appears in Owner Console -> Owner approves -> driver logs in with code from any device', async () => {
    // 1. Driver submits join request via public /api/captain/portal (no Firebase Auth needed)
    const joinRes = createMockRes();
    await captainPortalHandler(
      {
        method: 'POST',
        headers: {},
        body: {
          action: 'register',
          name: 'خالد العتيبي',
          phone: '0534560118',
          city: 'القنفذة',
          vehicleType: 'car',
        },
      },
      joinRes
    );
    expect(joinRes.statusCode).toBe(200);
    expect(joinRes.body.success).toBe(true);
    expect(joinRes.body.captain.status).toBe('pending_activation');
    // Must NOT leak activationCode to unapproved applicant
    expect(joinRes.body.captain.activationCode).toBeUndefined();

    // 2. Platform Owner opens Owner Console -> sees the pending driver immediately
    mockAuth.verifyIdToken.mockResolvedValue({ uid: 'owner_uid', email: 'gaberibra48@gmail.com' });
    const ownerListRes = createMockRes();
    await adminCaptainsHandler(
      { method: 'GET', query: {}, headers: { authorization: 'Bearer owner_tok' } },
      ownerListRes
    );
    expect(ownerListRes.statusCode).toBe(200);
    expect(ownerListRes.body.captains).toHaveLength(1);
    const pendingCap = ownerListRes.body.captains[0];
    expect(pendingCap.name).toBe('خالد العتيبي');
    expect(pendingCap.city).toBe('القنفذة');
    expect(pendingCap.activationCode).toMatch(/^CAP-/);

    // 3. Platform Owner approves & activates the driver
    const activateRes = createMockRes();
    await adminCaptainsHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer owner_tok' },
        body: { action: 'activate', captainId: pendingCap.id, platformFeePercent: 2.0 },
      },
      activateRes
    );
    expect(activateRes.statusCode).toBe(200);
    const issuedCode = activateRes.body.activationCode;

    // 4. Driver logs in from ANY device using phone (+966 format) + issued code
    const loginRes = createMockRes();
    await captainPortalHandler(
      {
        method: 'POST',
        headers: {},
        body: { action: 'login', phone: '+966534560118', activationCode: issuedCode },
      },
      loginRes
    );
    expect(loginRes.statusCode).toBe(200);
    expect(loginRes.body.success).toBe(true);
    expect(loginRes.body.captain.status).toBe('active');
    expect(loginRes.body.captain.name).toBe('خالد العتيبي');
  });
});
