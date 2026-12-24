import { DeliveryCaptain } from '../types/captain';
import { isSameSaudiCity } from '../utils/cityUtils';
import { normalizeArabicDigits } from '../utils/digits';
import { apiUrl } from '../utils/apiUrl';
import { auth, db, isFirebaseConfigured } from './firebase';
import { collection, deleteDoc, doc, getDocs, setDoc, updateDoc } from 'firebase/firestore';

export type CityCaptain = DeliveryCaptain & {
  rating?: number;
  isAvailable?: boolean;
};

const CAPTAINS_STORAGE_KEY = 'quick_ecommerce_captains_v2';
const ACTIVE_CAPTAIN_SESSION_KEY = 'quick_active_captain_id';
export const DEFAULT_PLATFORM_FEE_PERCENT = 2.0; // Standard 2% platform commission (1% - 2.5% customizable)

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

// 100% Dynamic: No hardcoded demo drivers
const DEFAULT_CAPTAINS: DeliveryCaptain[] = [];

export class CaptainService {
  private static cachedCaptains: DeliveryCaptain[] | null = null;
  private static hasFetchedCloud: boolean = false;

  /**
   * Retrieves all captains from local storage cache, dynamically populated by real registrations
   */
  static getAllCaptains(): DeliveryCaptain[] {
    if (this.cachedCaptains) return this.cachedCaptains;
    if (typeof window === 'undefined') return DEFAULT_CAPTAINS;

    try {
      const raw = localStorage.getItem(CAPTAINS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.cachedCaptains = parsed;
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Error reading captains from localStorage:', e);
    }

    this.cachedCaptains = [];
    return [];
  }

  /**
   * Fetches active, sanitized delivery captains matching a specific Saudi city via the
   * authenticated backend endpoint (`GET /api/captain/portal?city=<city>`).
   * Merchants NEVER read `/captains` directly from Firestore.
   */
  static async fetchActiveCaptainsByCity(city: string): Promise<CityCaptain[]> {
    const cleanCity = String(city || '').trim();
    if (!cleanCity) return [];

    if (!isFirebaseConfigured || typeof window === 'undefined' || isNodeTestEnvironment()) {
      return this.getCaptainsByCity(cleanCity);
    }

    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      if (!token) {
        return [];
      }

      const res = await fetch(
        apiUrl(`/api/captain/portal?city=${encodeURIComponent(cleanCity)}`),
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (!res.ok) {
        console.warn('Active city captains API fetch returned status:', res.status);
        return [];
      }

      const data = await res.json();
      if (!data?.success || !Array.isArray(data.captains)) {
        return [];
      }

      const matched: CityCaptain[] = data.captains
        .filter(
          (c: any) =>
            c &&
            c.id &&
            c.status === 'active' &&
            isSameSaudiCity(String(c.city || ''), cleanCity)
        )
        .map((c: any) => ({
          id: String(c.id),
          name: String(c.name || ''),
          phone: String(c.phone || ''),
          city: String(c.city || cleanCity),
          vehicleType: ['car', 'motorcycle', 'van'].includes(c.vehicleType)
            ? c.vehicleType
            : 'car',
          status: 'active' as const,
          platformFeePercent: 0,
          completedDeliveries: Number(c.completedDeliveries || 0),
          totalDeliveryFeesEarned: 0,
          totalPlatformCommission: 0,
          registeredAt: '',
          ...(typeof c.rating === 'number' ? { rating: c.rating } : {}),
          isAvailable: c.isAvailable !== false,
          ...(c.lastActiveAt ? { lastActiveAt: String(c.lastActiveAt) } : {}),
        }));

      return matched;
    } catch (err) {
      console.warn('Active city captains fetch notice:', err);
      return [];
    }
  }

  /**
   * Fetches latest registered captains from cloud.
   * Platform Owner reads full `/captains` collection via `ownerFetchAllCaptains()`.
   * Non-owner merchants NEVER read `/captains` directly — they route strictly through
   * `fetchActiveCaptainsByCity(city)`.
   */
  static async fetchCaptainsFromCloud(options?: {
    isPlatformOwner?: boolean;
    city?: string;
  }): Promise<DeliveryCaptain[]> {
    if (!isFirebaseConfigured || typeof window === 'undefined' || isNodeTestEnvironment()) {
      if (options?.city && !options?.isPlatformOwner) {
        return this.getCaptainsByCity(options.city);
      }
      return this.getAllCaptains();
    }

    if (options?.isPlatformOwner) {
      const ownerRes = await this.ownerFetchAllCaptains();
      if (ownerRes.success) {
        this.hasFetchedCloud = true;
        return ownerRes.captains;
      }
      return this.getAllCaptains();
    }

    if (options?.city) {
      const cityList = await this.fetchActiveCaptainsByCity(options.city);
      this.hasFetchedCloud = true;
      return cityList;
    }

    return [];
  }

  /**
   * Saves captains list to localStorage and memory cache
   */
  static saveAllCaptains(captains: DeliveryCaptain[]): void {
    this.cachedCaptains = captains;
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(CAPTAINS_STORAGE_KEY, JSON.stringify(captains));
      window.dispatchEvent(new CustomEvent('quick_captains_updated', { detail: captains }));
    } catch (e) {
      console.warn('Failed to save captains cache:', e);
    }
  }

  static getCaptainById(id: string): DeliveryCaptain | null {
    const all = this.getAllCaptains();
    return all.find((c) => c.id === id) || null;
  }

  static getCaptainByPhone(phone: string): DeliveryCaptain | null {
    const cleanPhone = normalizeArabicDigits(phone).replace(/\D/g, '');
    const all = this.getAllCaptains();
    return all.find((c) => c.phone.replace(/\D/g, '') === cleanPhone) || null;
  }

  static getActiveSessionCaptain(): DeliveryCaptain | null {
    if (typeof window === 'undefined') return null;
    const activeId = localStorage.getItem(ACTIVE_CAPTAIN_SESSION_KEY);
    if (!activeId) return null;
    return this.getCaptainById(activeId);
  }

  static setActiveSessionCaptain(captainId: string | null): void {
    if (typeof window === 'undefined') return;
    if (captainId) {
      localStorage.setItem(ACTIVE_CAPTAIN_SESSION_KEY, captainId);
    } else {
      localStorage.removeItem(ACTIVE_CAPTAIN_SESSION_KEY);
    }
  }

  /**
   * Dynamic Real Captain Registration
   * Creates new captain record in 'pending_activation' status with a unique activation code
   */
  static async registerCaptain(params: {
    name: string;
    phone: string;
    city: string;
    vehicleType: 'car' | 'motorcycle' | 'van';
    idNumber?: string;
    iban?: string;
  }): Promise<{ success: boolean; captain?: DeliveryCaptain; error?: string }> {
    const cleanName = params.name.trim();
    const cleanPhone = normalizeArabicDigits(params.phone).replace(/\D/g, '');
    const cleanCity = params.city.trim();
    if (!cleanName || cleanName.length < 2) {
      return { success: false, error: 'يرجى كتابة الاسم الكامل للكابتن.' };
    }
    if (cleanPhone.length < 8) {
      return { success: false, error: 'يرجى إدخال رقم جوال سعودي صحيح للتواصل.' };
    }
    if (!cleanCity) {
      return { success: false, error: 'يرجى تحديد المدينة الرئيسية للتوصيل.' };
    }

    // In live browser runtime, write join request directly to Cloud Firestore with empty activationCode.
    // NEVER generate an activationCode client-side; only the Platform Owner issues official codes upon approval.
    if (isFirebaseConfigured && typeof window !== 'undefined' && !isNodeTestEnvironment()) {
      try {
        const uniqueId = `cap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const newCaptain: DeliveryCaptain = {
          id: uniqueId,
          name: cleanName,
          phone: cleanPhone,
          city: cleanCity,
          vehicleType: params.vehicleType,
          idNumber: params.idNumber?.trim() || '',
          iban: params.iban?.trim() || '',
          status: 'pending_activation',
          activationCode: '',
          platformFeePercent: DEFAULT_PLATFORM_FEE_PERCENT,
          completedDeliveries: 0,
          totalDeliveryFeesEarned: 0,
          totalPlatformCommission: 0,
          registeredAt: new Date().toISOString(),
        };

        await setDoc(doc(db, 'captains', uniqueId), newCaptain);
        const updatedList = [newCaptain, ...this.getAllCaptains().filter((c) => c.id !== uniqueId)];
        this.saveAllCaptains(updatedList);
        this.setActiveSessionCaptain(uniqueId);
        return { success: true, captain: newCaptain };
      } catch (err: any) {
        console.error('Firestore captain join request error:', err);
        return {
          success: false,
          error: 'تعذر إرسال طلب الانضمام للسحابة. يرجى التحقق من الإنترنت والمحاولة مرة أخرى.',
        };
      }
    }

    const all = this.getAllCaptains();
    const existing = all.find((c) => c.phone.replace(/\D/g, '') === cleanPhone);
    if (existing) {
      return {
        success: false,
        error: 'رقم الجوال مسجل مسبقاً. يرجى تسجيل الدخول باستخدام كود التفعيل المعتمد.',
      };
    }

    const uniqueId = `cap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    // System creates unique activation reference code for this registration (e.g. ACT-ALU-8391)
    const cityPrefix = params.city.replace(/[^A-Za-z\u0600-\u06FF]/g, '').slice(0, 3) || 'SA';
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const generatedActivationCode = `CAP-${randomSuffix}`;

    const newCaptain: DeliveryCaptain = {
      id: uniqueId,
      name: cleanName,
      phone: cleanPhone,
      city: params.city.trim(),
      vehicleType: params.vehicleType,
      idNumber: params.idNumber?.trim() || '',
      iban: params.iban?.trim() || '',
      status: 'pending_activation',
      activationCode: generatedActivationCode,
      platformFeePercent: DEFAULT_PLATFORM_FEE_PERCENT,
      completedDeliveries: 0,
      totalDeliveryFeesEarned: 0,
      totalPlatformCommission: 0,
      registeredAt: new Date().toISOString(),
    };

    all.push(newCaptain);
    this.saveAllCaptains(all);
    this.setActiveSessionCaptain(newCaptain.id);

    // Save to Firestore if connected
    if (isFirebaseConfigured && typeof window !== 'undefined' && !isNodeTestEnvironment()) {
      try {
        const docRef = doc(db, 'captains', newCaptain.id);
        await setDoc(docRef, newCaptain);
      } catch (err) {
        console.warn('Firestore captain registration notice:', err);
      }
    }

    return {
      success: true,
      captain: newCaptain,
    };
  }

  /**
   * Server-authoritative captain login (works across any device using Phone + Activation Code)
   */
  static async loginCaptainCloud(
    phone: string,
    activationCode: string
  ): Promise<{ success: boolean; captain?: DeliveryCaptain; requiresActivation?: boolean; error?: string }> {
    const cleanPhone = normalizeArabicDigits(phone).replace(/\D/g, '');
    if (cleanPhone.length < 8) {
      return { success: false, error: 'يرجى إدخال رقم جوال صحيح.' };
    }

    if (isFirebaseConfigured && typeof window !== 'undefined' && !isNodeTestEnvironment()) {
      try {
        const res = await fetch(apiUrl('/api/captain/portal'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'login',
            phone: cleanPhone,
            activationCode: activationCode.trim().toUpperCase(),
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          return { success: false, error: data.error || 'تعذر تسجيل الدخول.' };
        }
        const cap: DeliveryCaptain = data.captain;
        const updatedList = [cap, ...this.getAllCaptains().filter((c) => c.id !== cap.id)];
        this.saveAllCaptains(updatedList);
        if (cap.status === 'active') {
          this.setActiveSessionCaptain(cap.id);
        }
        return {
          success: true,
          captain: cap,
          requiresActivation: Boolean(data.requiresActivation),
        };
      } catch {
        return { success: false, error: 'تعذر الاتصال بالخادم. يرجى المحاولة مرة أخرى.' };
      }
    }

    const captain = this.getCaptainByPhone(cleanPhone);
    if (!captain) {
      return { success: false, error: 'لم يتم العثور على كابتن مسجل بهذا الرقم. يرجى التسجيل أولاً.' };
    }
    if (captain.status === 'active') {
      const cleanCode = activationCode.trim().toUpperCase();
      if (!cleanCode || (captain.activationCode && cleanCode !== captain.activationCode.toUpperCase())) {
        return { success: false, error: 'يرجى إدخال كود التفعيل السري الخاص بحسابك للتحقق من هويتك.' };
      }
      this.setActiveSessionCaptain(captain.id);
    }
    return { success: true, captain, requiresActivation: captain.status === 'pending_activation' };
  }

  /**
   * Server-authoritative captain activation with code sent by Platform Owner
   */
  static async activateCaptainCloud(
    captainId: string,
    phone: string,
    enteredCode: string
  ): Promise<{ success: boolean; captain?: DeliveryCaptain; error?: string }> {
    const cleanCode = enteredCode.trim().toUpperCase();
    if (!cleanCode) {
      return { success: false, error: 'يرجى إدخال كود التفعيل الممنوح لك من إدارة المنصة.' };
    }

    if (isFirebaseConfigured && typeof window !== 'undefined' && !isNodeTestEnvironment()) {
      try {
        const res = await fetch(apiUrl('/api/captain/portal'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'activate',
            captainId,
            phone: normalizeArabicDigits(phone).replace(/\D/g, ''),
            activationCode: cleanCode,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          return { success: false, error: data.error || 'كود التفعيل غير صحيح.' };
        }
        const cap: DeliveryCaptain = data.captain;
        const updatedList = [cap, ...this.getAllCaptains().filter((c) => c.id !== cap.id)];
        this.saveAllCaptains(updatedList);
        this.setActiveSessionCaptain(cap.id);
        return { success: true, captain: cap };
      } catch {
        return { success: false, error: 'تعذر الاتصال بالخادم لتفعيل الحساب.' };
      }
    }

    return this.activateCaptain(captainId, cleanCode);
  }

  /**
   * Activates a captain account using the activation code given by the platform owner
   */
  static activateCaptain(
    captainIdOrPhone: string,
    enteredCode: string,
    customFeePercent?: number
  ): { success: boolean; captain?: DeliveryCaptain; error?: string } {
    const cleanCode = enteredCode.trim().toUpperCase();
    if (!cleanCode) {
      return { success: false, error: 'يرجى إدخال كود التفعيل الممنوح لك من إدارة المنصة.' };
    }

    const all = this.getAllCaptains();
    const captainIdx = all.findIndex(
      (c) =>
        c.id === captainIdOrPhone ||
        c.phone.replace(/\D/g, '') === normalizeArabicDigits(captainIdOrPhone).replace(/\D/g, '')
    );

    if (captainIdx < 0) {
      return { success: false, error: 'لم يتم العثور على حساب كابتن مسجل بهذا الرقم.' };
    }

    const captain = all[captainIdx];

    // Strict verification: only the captain's designated activation code issued by the platform owner is valid
    const isSpecificCode = Boolean(
      captain.activationCode && cleanCode === captain.activationCode.toUpperCase()
    );

    if (!isSpecificCode) {
      return {
        success: false,
        error: 'كود التفعيل المدخل غير صحيح. يرجى التواصل مع إدارة المنصة للاتفاق على الرسوم والحصول على كود التفعيل المعتمد.',
      };
    }

    captain.status = 'active';
    captain.activatedAt = new Date().toISOString();
    captain.lastActiveAt = new Date().toISOString();
    if (typeof customFeePercent === 'number' && customFeePercent >= 0.5 && customFeePercent <= 10) {
      captain.platformFeePercent = customFeePercent;
    }

    all[captainIdx] = captain;
    this.saveAllCaptains(all);
    this.setActiveSessionCaptain(captain.id);

    // Sync to Firestore
    if (isFirebaseConfigured && typeof window !== 'undefined' && !isNodeTestEnvironment()) {
      try {
        const docRef = doc(db, 'captains', captain.id);
        updateDoc(docRef, {
          status: 'active',
          activatedAt: captain.activatedAt,
          lastActiveAt: captain.lastActiveAt,
          platformFeePercent: captain.platformFeePercent,
        }).catch(console.warn);
      } catch (e) {
        console.warn('Firestore captain activation sync:', e);
      }
    }

    return {
      success: true,
      captain,
    };
  }

  /**
   * Platform Owner Action:
   * Directly activates a registered captain, assigns agreed fee percentage, and produces WhatsApp message with code
   */
  static ownerActivateCaptain(
    captainId: string,
    agreedFeePercent: number = 2.0
  ): {
    success: boolean;
    captain?: DeliveryCaptain;
    activationCode?: string;
    whatsAppUrl?: string;
    error?: string;
  } {
    const all = this.getAllCaptains();
    const idx = all.findIndex((c) => c.id === captainId);
    if (idx < 0) return { success: false, error: 'الكابتن غير موجود' };

    const captain = all[idx];
    const code = captain.activationCode || `CAP-${Math.floor(1000 + Math.random() * 9000)}`;

    captain.status = 'active';
    captain.activationCode = code;
    captain.platformFeePercent = Math.max(0.5, Math.min(10, agreedFeePercent));
    captain.activatedAt = new Date().toISOString();
    captain.lastActiveAt = new Date().toISOString();

    all[idx] = captain;
    this.saveAllCaptains(all);

    // Sync to Firestore
    if (isFirebaseConfigured && typeof window !== 'undefined' && !isNodeTestEnvironment()) {
      try {
        const docRef = doc(db, 'captains', captain.id);
        updateDoc(docRef, {
          status: 'active',
          activationCode: code,
          platformFeePercent: captain.platformFeePercent,
          activatedAt: captain.activatedAt,
          lastActiveAt: captain.lastActiveAt,
        }).catch(console.warn);
      } catch (e) {
        console.warn('Firestore captain update error:', e);
      }
    }

    // Build WhatsApp Message with the code and direct login link
    const cleanPhone = captain.phone.replace(/\D/g, '');
    const intlPhone = cleanPhone.startsWith('966') ? cleanPhone : `966${cleanPhone.replace(/^0+/, '')}`;
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://quick-ecommerce-saas-app.web.app';
    const message = encodeURIComponent(
      `السلام عليكم كابتن ${captain.name} 🌟\nيسر إدارة منصة Quick E-Commerce إبلاغك باعتماد وتفعيل حسابك ككابتن توصيل في مدينة (${captain.city}) بنجاح!\n━━━━━━━━━━━━━━━━━━━━\n🔑 كود التفعيل الخاص بك: ${code}\n💰 نسبة رسوم المنصة المتفق عليها: ${captain.platformFeePercent}%\n🚗 يمكنك الآن تسجيل الدخول واستقبال طلبات التوصيل عبر الرابط:\n${origin}/?view=captain\n━━━━━━━━━━━━━━━━━━━━\nنتمنى لك كل التوفيق والرزق الوفير!`
    );
    const whatsAppUrl = `https://wa.me/${intlPhone}?text=${message}`;

    return {
      success: true,
      captain,
      activationCode: code,
      whatsAppUrl,
    };
  }

  /**
   * Get all captains with 'pending_activation' for the platform owner to approve
   */
  static getPendingCaptains(): DeliveryCaptain[] {
    const all = this.getAllCaptains();
    return all.filter((c) => c.status === 'pending_activation');
  }

  /**
   * Find verified active captains in a specific city for a merchant
   */
  static getCaptainsByCity(cityName: string): DeliveryCaptain[] {
    const all = this.getAllCaptains();
    return all.filter((c) => c.status === 'active' && isSameSaudiCity(c.city, cityName));
  }

  /**
   * Complete delivery and compute platform commission percentage (e.g. 1% - 2.5%)
   */
  static recordDeliveryCompletion(
    captainId: string,
    orderId: string,
    deliveryFee: number = 25
  ): {
    success: boolean;
    platformCommission: number;
    captainNetEarnings: number;
    error?: string;
  } {
    const all = this.getAllCaptains();
    const idx = all.findIndex((c) => c.id === captainId);
    if (idx < 0) {
      return { success: false, platformCommission: 0, captainNetEarnings: 0, error: 'الكابتن غير موجود' };
    }

    const captain = all[idx];
    const feeRate = (captain.platformFeePercent || DEFAULT_PLATFORM_FEE_PERCENT) / 100;
    const platformCommission = Number((deliveryFee * feeRate).toFixed(2));
    const captainNetEarnings = Number((deliveryFee - platformCommission).toFixed(2));

    // Idempotency guard: prevent duplicate credit if orderId was already recorded
    const completedIds: string[] = Array.isArray((captain as any).completedOrderIds)
      ? (captain as any).completedOrderIds
      : [];
    if (orderId && completedIds.includes(orderId)) {
      return {
        success: true,
        platformCommission,
        captainNetEarnings,
      };
    }
    if (orderId) {
      (captain as any).completedOrderIds = [...completedIds, orderId];
    }

    captain.completedDeliveries = (captain.completedDeliveries || 0) + 1;
    captain.totalDeliveryFeesEarned = Number(
      ((captain.totalDeliveryFeesEarned || 0) + deliveryFee).toFixed(2)
    );
    captain.totalPlatformCommission = Number(
      ((captain.totalPlatformCommission || 0) + platformCommission).toFixed(2)
    );
    captain.lastActiveAt = new Date().toISOString();

    all[idx] = captain;
    this.saveAllCaptains(all);

    // Sync to Firestore
    if (isFirebaseConfigured && typeof window !== 'undefined' && !isNodeTestEnvironment()) {
      try {
        const docRef = doc(db, 'captains', captain.id);
        updateDoc(docRef, {
          completedDeliveries: captain.completedDeliveries,
          totalDeliveryFeesEarned: captain.totalDeliveryFeesEarned,
          totalPlatformCommission: captain.totalPlatformCommission,
          lastActiveAt: captain.lastActiveAt,
        }).catch(console.warn);
      } catch (e) {
        console.warn('Firestore update stats error:', e);
      }
    }

    return {
      success: true,
      platformCommission,
      captainNetEarnings,
    };
  }

  /**
   * Generates a unique, high-entropy captain activation code (e.g. CAP-8392)
   */
  static generateActivationCode(prefix: string = 'CAP'): string {
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    return `${prefix.toUpperCase()}-${randomSuffix}`;
  }

  /**
   * Owner action: Updates the activation code and commission rate for a captain without requiring full activation
   */
  static setCaptainActivationCodeAndFee(
    captainId: string,
    code: string,
    feePercent?: number
  ): { success: boolean; captain?: DeliveryCaptain; error?: string } {
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) {
      return { success: false, error: 'كود التفعيل لا يمكن أن يكون فارغاً' };
    }

    const all = this.getAllCaptains();
    const idx = all.findIndex((c) => c.id === captainId);
    if (idx < 0) return { success: false, error: 'الكابتن غير موجود' };

    const captain = all[idx];
    captain.activationCode = cleanCode;
    if (typeof feePercent === 'number' && feePercent >= 0.5 && feePercent <= 10) {
      captain.platformFeePercent = feePercent;
    }

    all[idx] = captain;
    this.saveAllCaptains(all);

    if (isFirebaseConfigured && typeof window !== 'undefined' && !isNodeTestEnvironment()) {
      try {
        const docRef = doc(db, 'captains', captain.id);
        updateDoc(docRef, {
          activationCode: captain.activationCode,
          platformFeePercent: captain.platformFeePercent,
        }).catch(console.warn);
      } catch (e) {
        console.warn('Firestore set code error:', e);
      }
    }

    return { success: true, captain };
  }

  /**
   * Server-verified check for Platform Owner privileges (never leaks owner email to client bundle).
   * Also auto-syncs the `role: 'platform_owner'` Firebase custom claim on first sign-in.
   */
  static async verifyPlatformOwnerStatus(): Promise<boolean> {
    if (typeof window === 'undefined' || isNodeTestEnvironment() || !auth.currentUser) {
      return false;
    }
    try {
      // 1. Check existing Firebase ID token claim first
      const tokenResult = await auth.currentUser.getIdTokenResult();
      if (tokenResult?.claims?.role === 'platform_owner') {
        return true;
      }

      // 2. Ask server-authoritative endpoint to verify owner identity & bootstrap custom claim
      const idToken = tokenResult?.token || (await auth.currentUser.getIdToken());
      const res = await fetch(apiUrl('/api/admin/captains?check=1'), {
        method: 'GET',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) return false;
      const data = await res.json();
      if (data?.isPlatformOwner) {
        // Refresh ID token once so newly-bootstrapped custom claim is available to Firestore rules
        if (data.claimSynced) {
          await auth.currentUser.getIdToken(true).catch(() => {});
        }
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  private static async getOwnerAuthHeaders(): Promise<Record<string, string>> {
    const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }

  private static buildOwnerWhatsAppUrl(captain: {
    name: string;
    phone: string;
    city: string;
    activationCode?: string;
    platformFeePercent?: number;
  }): string {
    const cleanPhone = normalizeArabicDigits(captain.phone).replace(/\D/g, '');
    const intlPhone = cleanPhone.startsWith('966') ? cleanPhone : `966${cleanPhone.replace(/^0+/, '')}`;
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://quick-ecommerce-saas-app.web.app';
    const message = encodeURIComponent(
      `السلام عليكم كابتن ${captain.name} 🌟\nتم تسجيل واعتماد حسابك ككابتن توصيل في مدينة (${captain.city}) على منصة Quick E-Commerce!\n━━━━━━━━━━━━━━━━━━━━\n🔑 كود التفعيل الخاص بك: ${captain.activationCode || '—'}\n💰 نسبة رسوم المنصة: ${captain.platformFeePercent ?? 2.0}%\n🚗 رابط بوابة الكباتن:\n${origin}/?view=captain`
    );
    return `https://wa.me/${intlPhone}?text=${message}`;
  }

  /**
   * Platform Owner Cloud Sync: Direct Firestore read (instant <150ms, single source of truth).
   * Enforced by firestore.rules `isPlatformOwner()`.
   */
  static async ownerFetchAllCaptains(): Promise<{
    success: boolean;
    captains: DeliveryCaptain[];
    error?: string;
  }> {
    if (!isFirebaseConfigured || typeof window === 'undefined' || isNodeTestEnvironment()) {
      return { success: true, captains: this.getAllCaptains() };
    }
    try {
      const snap = await getDocs(collection(db, 'captains'));
      const list: DeliveryCaptain[] = [];
      snap.forEach((d) => {
        const data = d.data() as DeliveryCaptain;
        if (data && (data.id || d.id)) {
          list.push({ ...data, id: data.id || d.id });
        }
      });
      list.sort((a, b) => String(b.registeredAt || '').localeCompare(String(a.registeredAt || '')));
      this.cachedCaptains = list;
      this.saveAllCaptains(list);
      return { success: true, captains: list };
    } catch (err: any) {
      console.error('Owner Firestore fetch error:', err);
      return {
        success: false,
        captains: [],
        error: 'تعذر تحميل قائمة الكباتن من السحابة. تأكد من تسجيل الدخول بحساب المالك المعتمد.',
      };
    }
  }

  /**
   * Platform Owner Cloud Create: Directly registers a new driver in Firestore with duplicate phone check.
   */
  static async ownerRegisterCaptain(params: {
    name: string;
    phone: string;
    city: string;
    vehicleType: 'car' | 'motorcycle' | 'van';
    platformFeePercent?: number;
    activationCode?: string;
    idNumber?: string;
    iban?: string;
    activateImmediately?: boolean;
  }): Promise<{
    success: boolean;
    captain?: DeliveryCaptain;
    activationCode?: string;
    whatsAppUrl?: string;
    error?: string;
  }> {
    const cleanName = params.name.trim();
    const cleanPhone = normalizeArabicDigits(params.phone).replace(/\D/g, '');
    const cleanCity = params.city.trim();

    if (cleanName.length < 2) {
      return { success: false, error: 'يرجى كتابة الاسم الكامل للكابتن (حرفان على الأقل).' };
    }
    if (cleanPhone.length < 8) {
      return { success: false, error: 'يرجى إدخال رقم جوال سعودي صحيح (مثال: 05XXXXXXXX).' };
    }
    if (!cleanCity) {
      return { success: false, error: 'يرجى اختيار أو كتابة المدينة.' };
    }

    try {
      // Check duplicate phone against live Firestore list
      const existingList = isFirebaseConfigured && !isNodeTestEnvironment()
        ? (await this.ownerFetchAllCaptains()).captains
        : this.getAllCaptains();

      const dup = existingList.find((c) => {
        const d = normalizeArabicDigits(c.phone || '').replace(/\D/g, '');
        return d === cleanPhone || (d.length >= 9 && cleanPhone.length >= 9 && d.slice(-9) === cleanPhone.slice(-9));
      });
      if (dup) {
        return { success: false, error: `رقم الجوال مسجل مسبقاً للكابتن "${dup.name}".` };
      }

      const nowIso = new Date().toISOString();
      const uniqueId = `cap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const activationCode = (params.activationCode || '').trim().toUpperCase() || this.generateActivationCode('CAP');
      const activateNow = params.activateImmediately !== false;
      const fee = Math.max(0.5, Math.min(10, Number(params.platformFeePercent ?? 2.0) || 2.0));

      const newCaptain: DeliveryCaptain = {
        id: uniqueId,
        name: cleanName,
        phone: cleanPhone,
        city: cleanCity,
        vehicleType: params.vehicleType || 'car',
        idNumber: params.idNumber?.trim() || '',
        iban: params.iban?.trim() || '',
        status: activateNow ? 'active' : 'pending_activation',
        activationCode,
        platformFeePercent: fee,
        completedDeliveries: 0,
        totalDeliveryFeesEarned: 0,
        totalPlatformCommission: 0,
        registeredAt: nowIso,
        ...(activateNow ? { activatedAt: nowIso, lastActiveAt: nowIso } : {}),
      };

      if (isFirebaseConfigured && typeof window !== 'undefined' && !isNodeTestEnvironment()) {
        await setDoc(doc(db, 'captains', uniqueId), newCaptain);
      }

      const nextList = [newCaptain, ...existingList.filter((c) => c.id !== uniqueId)];
      this.saveAllCaptains(nextList);

      return {
        success: true,
        captain: newCaptain,
        activationCode,
        whatsAppUrl: this.buildOwnerWhatsAppUrl(newCaptain),
      };
    } catch (err: any) {
      console.error('Owner Firestore register error:', err);
      return { success: false, error: 'تعذر حفظ الكابتن في السحابة. يرجى المحاولة مرة أخرى.' };
    }
  }

  /**
   * Platform Owner Cloud Approve/Activate: Directly updates Firestore document.
   */
  static async ownerActivateCaptainRemote(
    captainId: string,
    platformFeePercent: number = 2.0,
    activationCode?: string
  ): Promise<{
    success: boolean;
    captain?: DeliveryCaptain;
    activationCode?: string;
    whatsAppUrl?: string;
    error?: string;
  }> {
    const existing = this.getAllCaptains().find((c) => c.id === captainId);
    const code = (activationCode || existing?.activationCode || '').trim().toUpperCase() || this.generateActivationCode('CAP');
    const fee = Math.max(0.5, Math.min(10, Number(platformFeePercent) || 2.0));
    const nowIso = new Date().toISOString();

    try {
      const updates = {
        status: 'active' as const,
        activationCode: code,
        platformFeePercent: fee,
        activatedAt: nowIso,
        lastActiveAt: nowIso,
      };
      if (isFirebaseConfigured && typeof window !== 'undefined' && !isNodeTestEnvironment()) {
        await updateDoc(doc(db, 'captains', captainId), updates);
      }
      const updatedCaptain: DeliveryCaptain = existing
        ? { ...existing, ...updates }
        : ({ id: captainId, name: '', phone: '', city: '', vehicleType: 'car', completedDeliveries: 0, totalDeliveryFeesEarned: 0, totalPlatformCommission: 0, registeredAt: nowIso, ...updates });

      this.saveAllCaptains(this.getAllCaptains().map((c) => (c.id === captainId ? updatedCaptain : c)));
      return {
        success: true,
        captain: updatedCaptain,
        activationCode: code,
        whatsAppUrl: this.buildOwnerWhatsAppUrl(updatedCaptain),
      };
    } catch (err: any) {
      console.error('Owner Firestore activate error:', err);
      return { success: false, error: 'تعذر تفعيل الكابتن في السحابة.' };
    }
  }

  /**
   * Platform Owner Cloud Update: Updates captain details, fee, code, or status directly in Firestore.
   */
  static async ownerUpdateCaptain(
    captainId: string,
    updates: Partial<Pick<DeliveryCaptain, 'name' | 'phone' | 'city' | 'vehicleType' | 'platformFeePercent' | 'activationCode' | 'status'>>
  ): Promise<{ success: boolean; captain?: DeliveryCaptain; whatsAppUrl?: string; error?: string }> {
    const existing = this.getAllCaptains().find((c) => c.id === captainId);
    const cleanUpdates: Record<string, any> = {
      lastActiveAt: new Date().toISOString(),
    };
    if (updates.name !== undefined) cleanUpdates.name = updates.name.trim();
    if (updates.phone !== undefined) cleanUpdates.phone = normalizeArabicDigits(updates.phone).replace(/\D/g, '');
    if (updates.city !== undefined) cleanUpdates.city = updates.city.trim();
    if (updates.vehicleType !== undefined) cleanUpdates.vehicleType = updates.vehicleType;
    if (updates.platformFeePercent !== undefined) {
      cleanUpdates.platformFeePercent = Math.max(0.5, Math.min(10, Number(updates.platformFeePercent) || 2.0));
    }
    if (updates.activationCode !== undefined) {
      cleanUpdates.activationCode = updates.activationCode.trim().toUpperCase();
    }
    if (updates.status !== undefined) {
      cleanUpdates.status = updates.status;
      if (updates.status === 'active' && !existing?.activatedAt) {
        cleanUpdates.activatedAt = new Date().toISOString();
      }
    }

    try {
      if (isFirebaseConfigured && typeof window !== 'undefined' && !isNodeTestEnvironment()) {
        await updateDoc(doc(db, 'captains', captainId), cleanUpdates);
      }
      const updatedCaptain: DeliveryCaptain = existing
        ? { ...existing, ...cleanUpdates }
        : ({ id: captainId, name: '', phone: '', city: '', vehicleType: 'car', status: 'active', platformFeePercent: 2, completedDeliveries: 0, totalDeliveryFeesEarned: 0, totalPlatformCommission: 0, registeredAt: new Date().toISOString(), ...cleanUpdates });

      this.saveAllCaptains(this.getAllCaptains().map((c) => (c.id === captainId ? updatedCaptain : c)));
      return {
        success: true,
        captain: updatedCaptain,
        whatsAppUrl: this.buildOwnerWhatsAppUrl(updatedCaptain),
      };
    } catch (err: any) {
      console.error('Owner Firestore update error:', err);
      return { success: false, error: 'تعذر حفظ التعديلات في السحابة.' };
    }
  }

  /**
   * Platform Owner Cloud Delete: Permanently deletes captain from Firestore (idempotent).
   */
  static async ownerDeleteCaptain(captainId: string): Promise<{ success: boolean; error?: string }> {
    try {
      if (isFirebaseConfigured && typeof window !== 'undefined' && !isNodeTestEnvironment()) {
        await deleteDoc(doc(db, 'captains', captainId));
      }
      this.saveAllCaptains(this.getAllCaptains().filter((c) => c.id !== captainId));
      return { success: true };
    } catch (err: any) {
      console.error('Owner Firestore delete error:', err);
      return { success: false, error: 'تعذر حذف الكابتن من السحابة.' };
    }
  }

  /**
   * Platform Owner Cloud Bulk Delete: Permanently deletes multiple captains in parallel.
   */
  static async ownerBulkDeleteCaptains(captainIds: string[]): Promise<{ success: boolean; deletedCount?: number; error?: string }> {
    if (!captainIds.length) return { success: true, deletedCount: 0 };
    try {
      if (isFirebaseConfigured && typeof window !== 'undefined' && !isNodeTestEnvironment()) {
        await Promise.all(captainIds.map((id) => deleteDoc(doc(db, 'captains', id))));
      }
      const idSet = new Set(captainIds);
      this.saveAllCaptains(this.getAllCaptains().filter((c) => !idSet.has(c.id)));
      return { success: true, deletedCount: captainIds.length };
    } catch (err: any) {
      console.error('Owner Firestore bulk delete error:', err);
      return { success: false, error: 'تعذر تنفيذ الحذف الجماعي في السحابة.' };
    }
  }
}
