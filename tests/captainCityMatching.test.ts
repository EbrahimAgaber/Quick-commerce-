import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  normalizeCityName,
  isSameSaudiCity,
  getCanonicalSaudiCityName,
} from '../src/utils/cityUtils';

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
        get: vi.fn(async () => {
          const matches = Array.from(mockCaptainsStore.entries())
            .filter(([, c]) => c[field] === value)
            .map(([id, data]) => ({
              id,
              data: () => data,
            }));
          return {
            empty: matches.length === 0,
            docs: matches,
            forEach: (cb: (d: any) => void) => matches.forEach(cb),
          };
        }),
      })),
      doc: vi.fn((id: string) => ({
        get: vi.fn(async () => ({
          exists: mockCaptainsStore.has(id),
          id,
          data: () => mockCaptainsStore.get(id),
          ref: {
            update: vi.fn(async (updates: any) => {
              const existing = mockCaptainsStore.get(id) || {};
              mockCaptainsStore.set(id, { ...existing, ...updates });
            }),
          },
        })),
      })),
    };
  }),
};

const mockAuth = {
  verifyIdToken: vi.fn(),
};

vi.mock('../api/_firebaseAdmin.js', () => ({
  getAdminFirestore: () => mockDb,
  getAdminAuth: () => mockAuth,
  hasFirebaseAdminCredentials: () => true,
}));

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

describe('Saudi City Normalization & Strict Matching', () => {
  it('matches AlUla Arabic/English/diacritic variants canonically', () => {
    expect(isSameSaudiCity('العلا', 'AlUla')).toBe(true);
    expect(isSameSaudiCity('العلا', 'Al-Ula')).toBe(true);
    expect(isSameSaudiCity('العلا', 'Al Ula')).toBe(true);
    expect(isSameSaudiCity('العلا', 'العُلا')).toBe(true);
    expect(isSameSaudiCity('العلا', 'العلى')).toBe(true);
    expect(isSameSaudiCity('العلا', 'مدينة العلا')).toBe(true);
    expect(getCanonicalSaudiCityName('AlUla')).toBe('العلا');
    expect(getCanonicalSaudiCityName('Al-Ula')).toBe('العلا');
    expect(getCanonicalSaudiCityName('العُلا')).toBe('العلا');
  });

  it('prevents substring false positives like بيش vs بيشة and empty strings', () => {
    expect(isSameSaudiCity('بيش', 'بيشة')).toBe(false);
    expect(isSameSaudiCity('الجبيل', 'الجبيل الصناعية')).toBe(false);
    expect(isSameSaudiCity('', 'الرياض')).toBe(false);
    expect(isSameSaudiCity('الرياض', '')).toBe(false);
    expect(isSameSaudiCity('   ', '   ')).toBe(false);
    expect(isSameSaudiCity('()', 'الرياض')).toBe(false);
  });

  it('resolves English aliases for major Saudi cities', () => {
    expect(isSameSaudiCity('Riyadh', 'الرياض')).toBe(true);
    expect(isSameSaudiCity('Jeddah', 'جدة')).toBe(true);
    expect(isSameSaudiCity('Mecca', 'مكة المكرمة')).toBe(true);
    expect(isSameSaudiCity('Madinah', 'المدينة المنورة')).toBe(true);
    expect(isSameSaudiCity('Al Khobar', 'الخبر')).toBe(true);
    expect(isSameSaudiCity('Buraydah', 'بريدة (القصيم)')).toBe(true);
    expect(normalizeCityName('بريدة (القصيم)')).toBe('بريدة');
    expect(getCanonicalSaudiCityName('Buraydah')).toBe('بريدة (القصيم)');
    expect(getCanonicalSaudiCityName('مدينة مخصصة')).toBe('مدينة مخصصة');
  });
});

describe('GET /api/captain/portal?city=... & Empty Activation Code Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCaptainsStore.clear();
  });

  it('rejects unauthenticated GET requests with 401 and missing city with 400', async () => {
    const unauthRes = createMockRes();
    await captainPortalHandler({ method: 'GET', query: { city: 'العلا' }, headers: {} }, unauthRes);
    expect(unauthRes.statusCode).toBe(401);

    mockAuth.verifyIdToken.mockResolvedValue({ uid: 'merchant_1', email: 'shop@alula.sa' });
    const noCityRes = createMockRes();
    await captainPortalHandler(
      { method: 'GET', query: {}, headers: { authorization: 'Bearer valid_tok' } },
      noCityRes
    );
    expect(noCityRes.statusCode).toBe(400);
  });

  it('returns ONLY sanitized active captains matching the requested city (never activationCode/iban/idNumber)', async () => {
    mockAuth.verifyIdToken.mockResolvedValue({ uid: 'merchant_alula', email: 'shop@alula.sa' });

    mockCaptainsStore.set('cap_alula_1', {
      id: 'cap_alula_1',
      name: 'كابتن فهد العلا',
      phone: '0551112222',
      city: 'العلا',
      vehicleType: 'car',
      status: 'active',
      activationCode: 'CAP-SECRET1',
      iban: 'SA001234567890',
      idNumber: '1012345678',
      platformFeePercent: 2.0,
      completedDeliveries: 14,
      totalDeliveryFeesEarned: 350,
      totalPlatformCommission: 7,
      rating: 4.9,
      isAvailable: true,
      lastActiveAt: '2026-12-24T10:00:00.000Z',
    });
    mockCaptainsStore.set('cap_alula_pending', {
      id: 'cap_alula_pending',
      name: 'كابتن معلق',
      phone: '0552223333',
      city: 'العلا',
      vehicleType: 'car',
      status: 'pending_activation',
      activationCode: '',
      completedDeliveries: 0,
    });
    mockCaptainsStore.set('cap_riyadh_1', {
      id: 'cap_riyadh_1',
      name: 'كابتن الرياض',
      phone: '0553334444',
      city: 'الرياض',
      vehicleType: 'van',
      status: 'active',
      activationCode: 'CAP-RYD99',
      completedDeliveries: 50,
    });

    const res = createMockRes();
    await captainPortalHandler(
      {
        method: 'GET',
        query: { city: 'AlUla' },
        headers: { authorization: 'Bearer merchant_tok' },
      },
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.city).toBe('AlUla');
    expect(res.body.captains).toHaveLength(1);
    const cap = res.body.captains[0];
    expect(cap).toEqual({
      id: 'cap_alula_1',
      name: 'كابتن فهد العلا',
      phone: '0551112222',
      city: 'العلا',
      vehicleType: 'car',
      status: 'active',
      completedDeliveries: 14,
      rating: 4.9,
      isAvailable: true,
      lastActiveAt: '2026-12-24T10:00:00.000Z',
    });
    expect(cap.activationCode).toBeUndefined();
    expect(cap.iban).toBeUndefined();
    expect(cap.idNumber).toBeUndefined();
    expect(cap.totalDeliveryFeesEarned).toBeUndefined();
    expect(cap.totalPlatformCommission).toBeUndefined();
    expect(cap.platformFeePercent).toBeUndefined();
  });

  it('strictly blocks self-activation when pending captain has empty or short activationCode', async () => {
    mockCaptainsStore.set('cap_pending_empty', {
      id: 'cap_pending_empty',
      name: 'سائق جديد',
      phone: '0549998888',
      city: 'العلا',
      vehicleType: 'car',
      status: 'pending_activation',
      activationCode: '',
    });

    const actEmptyRes = createMockRes();
    await captainPortalHandler(
      {
        method: 'POST',
        headers: {},
        body: { action: 'activate', captainId: 'cap_pending_empty', activationCode: '' },
      },
      actEmptyRes
    );
    expect(actEmptyRes.statusCode).toBe(400);

    const actShortRes = createMockRes();
    await captainPortalHandler(
      {
        method: 'POST',
        headers: {},
        body: { action: 'activate', captainId: 'cap_pending_empty', activationCode: '123' },
      },
      actShortRes
    );
    expect(actShortRes.statusCode).toBe(400);

    const actGuessRes = createMockRes();
    await captainPortalHandler(
      {
        method: 'POST',
        headers: {},
        body: { action: 'activate', captainId: 'cap_pending_empty', activationCode: 'CAP-1234' },
      },
      actGuessRes
    );
    expect(actGuessRes.statusCode).toBe(403);

    const loginGuessRes = createMockRes();
    await captainPortalHandler(
      {
        method: 'POST',
        headers: {},
        body: { action: 'login', phone: '0549998888', activationCode: 'CAP-1234' },
      },
      loginGuessRes
    );
    expect(loginGuessRes.statusCode).toBe(403);
    expect(mockCaptainsStore.get('cap_pending_empty').status).toBe('pending_activation');
  });
});
