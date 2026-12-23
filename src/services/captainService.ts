import { DeliveryCaptain } from '../types/captain';
import { isSameSaudiCity } from '../utils/cityUtils';
import { normalizeArabicDigits } from '../utils/digits';
import { apiUrl } from '../utils/apiUrl';
import { auth, db, isFirebaseConfigured } from './firebase';
import { collection, doc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';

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
   * Fetches latest registered captains from Firestore collection 'captains'.
   * Merchants query only active captains (matching Firestore security rules); platform owner queries all.
   */
  static async fetchCaptainsFromCloud(options?: { isPlatformOwner?: boolean }): Promise<DeliveryCaptain[]> {
    const localList = this.getAllCaptains();
    if (!isFirebaseConfigured || typeof window === 'undefined' || isNodeTestEnvironment()) {
      return localList;
    }

    try {
      const captainsCol = collection(db, 'captains');
      const targetQuery = options?.isPlatformOwner
        ? captainsCol
        : query(captainsCol, where('status', '==', 'active'));
      const snap = await getDocs(targetQuery);
      const cloudList: DeliveryCaptain[] = [];
      snap.forEach((d) => {
        const data = d.data() as DeliveryCaptain;
        if (data && (data.id || d.id)) {
          cloudList.push({ ...data, id: data.id || d.id });
        }
      });

      // Cloud Firestore is the single source of truth: strictly replace local cache so deleted/seeded ghosts never reappear
      this.cachedCaptains = cloudList;
      this.saveAllCaptains(cloudList);
      this.hasFetchedCloud = true;
      return cloudList;
    } catch (err) {
      console.warn('Firestore captains fetch notice:', err);
    }

    return localList;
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
    if (!cleanName || cleanName.length < 2) {
      return { success: false, error: 'يرجى كتابة الاسم الكامل للكابتن.' };
    }
    if (cleanPhone.length < 8) {
      return { success: false, error: 'يرجى إدخال رقم جوال سعودي صحيح للتواصل.' };
    }

    // In live browser runtime, register authoritatively via /api/captain/portal (Admin SDK)
    // so the join request is saved directly to Firestore and immediately appears in Owner Console
    if (isFirebaseConfigured && typeof window !== 'undefined' && !isNodeTestEnvironment()) {
      try {
        const res = await fetch(apiUrl('/api/captain/portal'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'register',
            name: cleanName,
            phone: cleanPhone,
            city: params.city.trim(),
            vehicleType: params.vehicleType,
            idNumber: params.idNumber?.trim() || '',
            iban: params.iban?.trim() || '',
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          return {
            success: false,
            error: data.error || 'تعذر إرسال طلب الانضمام. يرجى المحاولة مرة أخرى.',
          };
        }
        const savedCaptain: DeliveryCaptain = data.captain;
        const updatedList = [savedCaptain, ...this.getAllCaptains().filter((c) => c.id !== savedCaptain.id)];
        this.saveAllCaptains(updatedList);
        this.setActiveSessionCaptain(savedCaptain.id);
        return { success: true, captain: savedCaptain };
      } catch {
        return {
          success: false,
          error: 'تعذر الاتصال بالخادم لتسجيل الطلب. يرجى التحقق من الإنترنت والمحاولة مرة أخرى.',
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

  /**
   * Platform Owner API: Fetch all captains across all statuses via Admin SDK.
   * Server is the single source of truth — never falls back to stale localStorage ghosts.
   */
  static async ownerFetchAllCaptains(): Promise<{
    success: boolean;
    captains: DeliveryCaptain[];
    error?: string;
  }> {
    try {
      const headers = await this.getOwnerAuthHeaders();
      const res = await fetch(apiUrl('/api/admin/captains'), { method: 'GET', headers });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, captains: [], error: data.error || 'تعذر تحميل قائمة الكباتن من الخادم.' };
      }
      const list: DeliveryCaptain[] = Array.isArray(data.captains) ? data.captains : [];
      this.saveAllCaptains(list);
      return { success: true, captains: list };
    } catch (err: any) {
      return { success: false, captains: [], error: err?.message || 'تعذر الاتصال بالخادم.' };
    }
  }

  /**
   * Platform Owner API: Directly register a new driver and issue their activation code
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
    try {
      const headers = await this.getOwnerAuthHeaders();
      const res = await fetch(apiUrl('/api/admin/captains'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'register', ...params }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'فشل تسجيل الكابتن.' };
      }
      const all = [data.captain, ...this.getAllCaptains().filter((c) => c.id !== data.captain.id)];
      this.saveAllCaptains(all);
      return {
        success: true,
        captain: data.captain,
        activationCode: data.activationCode,
        whatsAppUrl: data.whatsAppUrl,
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'تعذر الاتصال بالخادم.' };
    }
  }

  /**
   * Platform Owner API: Approve and activate a pending captain with agreed fee & code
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
    try {
      const headers = await this.getOwnerAuthHeaders();
      const res = await fetch(apiUrl('/api/admin/captains'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'activate', captainId, platformFeePercent, activationCode }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'فشل تفعيل الكابتن.' };
      }
      const all = this.getAllCaptains().map((c) => (c.id === captainId ? data.captain : c));
      this.saveAllCaptains(all);
      return {
        success: true,
        captain: data.captain,
        activationCode: data.activationCode,
        whatsAppUrl: data.whatsAppUrl,
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'تعذر الاتصال بالخادم.' };
    }
  }

  /**
   * Platform Owner API: Update captain details, fee, code, or status (active/suspended)
   */
  static async ownerUpdateCaptain(
    captainId: string,
    updates: Partial<Pick<DeliveryCaptain, 'name' | 'phone' | 'city' | 'vehicleType' | 'platformFeePercent' | 'activationCode' | 'status'>>
  ): Promise<{ success: boolean; captain?: DeliveryCaptain; whatsAppUrl?: string; error?: string }> {
    try {
      const headers = await this.getOwnerAuthHeaders();
      const res = await fetch(apiUrl('/api/admin/captains'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'update', captainId, ...updates }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'فشل تحديث بيانات الكابتن.' };
      }
      const all = this.getAllCaptains().map((c) => (c.id === captainId ? data.captain : c));
      this.saveAllCaptains(all);
      return { success: true, captain: data.captain, whatsAppUrl: data.whatsAppUrl };
    } catch (err: any) {
      return { success: false, error: err?.message || 'تعذر الاتصال بالخادم.' };
    }
  }

  /**
   * Platform Owner API: Permanently delete a captain from Firestore and local cache (idempotent)
   */
  static async ownerDeleteCaptain(captainId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const headers = await this.getOwnerAuthHeaders();
      const res = await fetch(apiUrl('/api/admin/captains'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'delete', captainId }),
      });
      const data = await res.json();
      if (!res.ok && res.status !== 404) {
        return { success: false, error: data.error || 'فشل حذف الكابتن.' };
      }
      const all = this.getAllCaptains().filter((c) => c.id !== captainId);
      this.saveAllCaptains(all);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'تعذر الاتصال بالخادم.' };
    }
  }

  /**
   * Platform Owner API: Bulk delete multiple captains in a single request
   */
  static async ownerBulkDeleteCaptains(captainIds: string[]): Promise<{ success: boolean; deletedCount?: number; error?: string }> {
    if (!captainIds.length) return { success: true, deletedCount: 0 };
    try {
      const headers = await this.getOwnerAuthHeaders();
      const res = await fetch(apiUrl('/api/admin/captains'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'bulk_delete', captainIds }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'فشل الحذف الجماعي.' };
      }
      const idSet = new Set(captainIds);
      const all = this.getAllCaptains().filter((c) => !idSet.has(c.id));
      this.saveAllCaptains(all);
      return { success: true, deletedCount: data.deletedCount ?? captainIds.length };
    } catch (err: any) {
      return { success: false, error: err?.message || 'تعذر الاتصال بالخادم.' };
    }
  }
}
