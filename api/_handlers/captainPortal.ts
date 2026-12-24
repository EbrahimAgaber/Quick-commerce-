import * as crypto from 'crypto';
import { getAdminAuth, getAdminFirestore, hasFirebaseAdminCredentials } from '../_firebaseAdmin.js';
import { evaluateRateLimit, getClientIp, handleCors, setRateLimitHeaders } from '../_security.js';
import { isSameSaudiCity } from '../../src/utils/cityUtils.js';

function normalizeArabicDigits(str: string): string {
  return String(str || '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
}

function normalizePhoneDigits(phone: string): string {
  return normalizeArabicDigits(phone).replace(/\D/g, '');
}

function normalizeActivationCode(code: string): string {
  return normalizeArabicDigits(String(code || ''))
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, '')
    .trim()
    .toUpperCase();
}

function phoneMatches(a: string, b: string): boolean {
  const da = normalizePhoneDigits(a);
  const db = normalizePhoneDigits(b);
  if (!da || !db) return false;
  if (da === db) return true;
  if (da.length >= 9 && db.length >= 9) {
    return da.slice(-9) === db.slice(-9);
  }
  return false;
}

const MIN_ACTIVATION_CODE_LENGTH = 4;

function safeCodeEquals(a: string, b: string): boolean {
  const ca = normalizeActivationCode(a);
  const cb = normalizeActivationCode(b);
  if (
    !ca ||
    !cb ||
    ca.length < MIN_ACTIVATION_CODE_LENGTH ||
    cb.length < MIN_ACTIVATION_CODE_LENGTH
  ) {
    return false;
  }
  const bufA = Buffer.from(ca, 'utf8');
  const bufB = Buffer.from(cb, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function pickBestCaptainMatch(
  matches: Array<{ ref: any; data: Record<string, any> }>,
  enteredCode?: string
): { ref: any; data: Record<string, any> } | null {
  if (matches.length === 0) return null;
  if (matches.length === 1) return matches[0];

  const statusRank = (status: unknown): number => {
    if (status === 'active') return 3;
    if (status === 'pending_activation') return 2;
    if (status === 'suspended') return 1;
    return 0;
  };

  const sortByPriority = (list: Array<{ ref: any; data: Record<string, any> }>) =>
    [...list].sort((a, b) => {
      const rankDiff = statusRank(b.data.status) - statusRank(a.data.status);
      if (rankDiff !== 0) return rankDiff;
      return String(b.data.registeredAt || '').localeCompare(String(a.data.registeredAt || ''));
    });

  if (enteredCode) {
    const codeMatches = matches.filter((m) => safeCodeEquals(enteredCode, m.data.activationCode));
    if (codeMatches.length > 0) {
      return sortByPriority(codeMatches)[0];
    }
  }

  return sortByPriority(matches)[0];
}

function parseRequestBody(rawBody: any): Record<string, any> {
  if (typeof rawBody === 'string') {
    try {
      const parsed = JSON.parse(rawBody);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return rawBody && typeof rawBody === 'object' ? rawBody : {};
}

function generateSecureActivationCode(): string {
  const num = crypto.randomInt(1000, 9999);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const c1 = chars[crypto.randomInt(0, chars.length)];
  const c2 = chars[crypto.randomInt(0, chars.length)];
  return `CAP-${c1}${c2}${num}`;
}

function toSafeCaptainView(captain: Record<string, any>, includeCode: boolean = false) {
  const copy = { ...captain };
  if (!includeCode) {
    delete copy.activationCode;
  }
  return copy;
}

/**
 * Strict allowlist view returned to authenticated merchants browsing active drivers in their city.
 * NEVER exposes activationCode, iban, idNumber, or earnings/commission totals.
 */
function toMerchantSafeCaptainView(captain: Record<string, any>) {
  return {
    id: String(captain.id || ''),
    name: String(captain.name || ''),
    phone: String(captain.phone || ''),
    city: String(captain.city || ''),
    vehicleType: ['car', 'motorcycle', 'van'].includes(captain.vehicleType)
      ? captain.vehicleType
      : 'car',
    status: 'active' as const,
    completedDeliveries: Number(captain.completedDeliveries || 0),
    ...(typeof captain.rating === 'number' ? { rating: captain.rating } : {}),
    isAvailable: captain.isAvailable !== false,
    ...(captain.lastActiveAt ? { lastActiveAt: String(captain.lastActiveAt) } : {}),
  };
}

function extractCityQueryParam(req: any): string {
  const fromQuery = req?.query?.city;
  if (typeof fromQuery === 'string') {
    return fromQuery.trim();
  }
  if (Array.isArray(fromQuery) && typeof fromQuery[0] === 'string') {
    return fromQuery[0].trim();
  }
  const rawUrl = String(req?.url || '');
  const queryIdx = rawUrl.indexOf('?');
  if (queryIdx >= 0) {
    const params = new URLSearchParams(rawUrl.slice(queryIdx + 1));
    return String(params.get('city') || '').trim();
  }
  return '';
}

/**
 * Server-Authoritative Captain Portal API (/api/captain/portal & /api/captains/active)
 *  - GET  ?city=<city>   -> Authenticated merchant fetches sanitized active drivers matched strictly by city
 *  - POST action: 'register' -> Driver submits join request -> saved directly to Firestore as 'pending_activation'
 *  - POST action: 'login'    -> Driver signs in with Phone + Activation Code (verified against Firestore)
 *  - POST action: 'activate' -> Pending driver enters activation code received from Platform Owner
 */
export default async function handler(req: any, res: any) {
  if (!handleCors(req, res)) {
    if (res.writableEnded || res.headersSent || (res as any)._corsPreflightHandled) return;
    return res.status(403).json({ error: 'Origin not allowed.', success: false });
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed. Use GET or POST.', success: false });
  }

  const clientIp = getClientIp(req);
  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

  if (req.method === 'GET') {
    const rateLimit = await evaluateRateLimit(`captain_portal_list_${clientIp}`, 60, 10 * 60 * 1000);
    setRateLimitHeaders(res, rateLimit);
    if (!rateLimit.allowed) {
      return res.status(429).json({ error: 'طلبات كثيرة جداً. يرجى الانتظار بضع دقائق.', success: false });
    }

    const authHeader = req.headers?.authorization || req.headers?.Authorization;
    if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required.', success: false });
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      return res.status(401).json({ error: 'Authentication required.', success: false });
    }
    try {
      await getAdminAuth().verifyIdToken(token);
    } catch {
      return res.status(401).json({ error: 'Invalid or expired authentication token.', success: false });
    }

    const requestedCity = extractCityQueryParam(req);
    if (!requestedCity) {
      return res.status(400).json({
        success: false,
        error: 'يرجى تحديد المدينة لعرض كباتن التوصيل النشطين.',
      });
    }

    if (!hasFirebaseAdminCredentials() && !isTestEnv) {
      return res.status(503).json({
        success: false,
        code: 'ADMIN_CREDENTIALS_MISSING',
        error: 'خدمة بوابة الكباتن غير مهيأة حالياً على الخادم (بيانات اعتماد Firebase Admin مفقودة). يرجى التواصل مع إدارة المنصة.',
      });
    }

    try {
      const db = getAdminFirestore();
      const captainsCol = db.collection('captains');
      const snap = await captainsCol.where('status', '==', 'active').get();
      const rawCaptains: Record<string, any>[] = [];

      if (typeof (snap as any)?.forEach === 'function') {
        (snap as any).forEach((docSnap: any) => {
          const d = typeof docSnap?.data === 'function' ? docSnap.data() || {} : (docSnap || {});
          rawCaptains.push({ ...d, id: d.id || docSnap?.id });
        });
      } else if (Array.isArray((snap as any)?.docs)) {
        for (const docSnap of (snap as any).docs) {
          const d = typeof docSnap?.data === 'function' ? docSnap.data() || {} : (docSnap || {});
          rawCaptains.push({ ...d, id: d.id || docSnap?.id });
        }
      }

      const matchedCaptains = rawCaptains
        .filter((c) => c.status === 'active' && isSameSaudiCity(c.city, requestedCity))
        .sort((a, b) => Number(b.completedDeliveries || 0) - Number(a.completedDeliveries || 0))
        .map((c) => toMerchantSafeCaptainView(c));

      return res.status(200).json({
        success: true,
        city: requestedCity,
        captains: matchedCaptains,
      });
    } catch (err: any) {
      console.error('captainPortal GET active captains error:', err);
      return res.status(500).json({
        error: 'حدث خطأ في الخادم أثناء جلب قائمة الكباتن النشطين.',
        success: false,
      });
    }
  }

  const rateLimit = await evaluateRateLimit(`captain_portal_${clientIp}`, 25, 10 * 60 * 1000);
  setRateLimitHeaders(res, rateLimit);
  if (!rateLimit.allowed) {
    return res.status(429).json({ error: 'طلبات كثيرة جداً. يرجى الانتظار بضع دقائق.', success: false });
  }

  if (!hasFirebaseAdminCredentials() && !isTestEnv) {
    return res.status(503).json({
      success: false,
      code: 'ADMIN_CREDENTIALS_MISSING',
      error: 'خدمة بوابة الكباتن غير مهيأة حالياً على الخادم (بيانات اعتماد Firebase Admin مفقودة). يرجى التواصل مع إدارة المنصة.',
    });
  }

  const body = parseRequestBody(req.body);
  const action = String(body.action || '').trim().toLowerCase();
  const db = getAdminFirestore();
  const captainsCol = db.collection('captains');

  try {
    if (action === 'register') {
      const cleanName = String(body.name || '').trim();
      const cleanPhone = normalizePhoneDigits(String(body.phone || ''));
      const cleanCity = String(body.city || '').trim();
      const vehicleType = ['car', 'motorcycle', 'van'].includes(body.vehicleType)
        ? body.vehicleType
        : 'car';

      if (cleanName.length < 2 || cleanName.length > 120) {
        return res.status(400).json({ error: 'يرجى كتابة الاسم الكامل للكابتن.', success: false });
      }
      if (cleanPhone.length < 8 || cleanPhone.length > 20) {
        return res.status(400).json({ error: 'يرجى إدخال رقم جوال سعودي صحيح للتواصل.', success: false });
      }
      if (!cleanCity || cleanCity.length > 100) {
        return res.status(400).json({ error: 'يرجى اختيار أو كتابة المدينة.', success: false });
      }

      // Check duplicate phone across Firestore captains
      const allSnap = await captainsCol.get();
      let existingCaptain: any = null;
      allSnap.forEach((docSnap: any) => {
        const d = docSnap.data() || {};
        if (!existingCaptain && phoneMatches(d.phone || '', cleanPhone)) {
          existingCaptain = { ...d, id: d.id || docSnap.id };
        }
      });

      if (existingCaptain) {
        return res.status(409).json({
          error: 'رقم الجوال مسجل مسبقاً. يرجى تسجيل الدخول باستخدام كود التفعيل المعتمد من إدارة المنصة.',
          success: false,
        });
      }

      const nowIso = new Date().toISOString();
      const uniqueId = `cap_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      const generatedCode = generateSecureActivationCode();

      const newCaptain = {
        id: uniqueId,
        name: cleanName,
        phone: cleanPhone,
        city: cleanCity,
        vehicleType,
        idNumber: String(body.idNumber || '').trim(),
        iban: String(body.iban || '').trim(),
        status: 'pending_activation',
        activationCode: generatedCode,
        platformFeePercent: 2.0,
        completedDeliveries: 0,
        totalDeliveryFeesEarned: 0,
        totalPlatformCommission: 0,
        registeredAt: nowIso,
        registeredBy: 'self',
      };

      await captainsCol.doc(uniqueId).set(newCaptain);

      // Do NOT expose the activationCode to the unapproved applicant; only the Platform Owner sees & sends it
      return res.status(200).json({
        success: true,
        captain: toSafeCaptainView(newCaptain, false),
      });
    }

    if (action === 'login') {
      const cleanPhone = normalizePhoneDigits(String(body.phone || ''));
      const enteredCode = normalizeActivationCode(String(body.activationCode || ''));

      if (cleanPhone.length < 8 || cleanPhone.length > 20) {
        return res.status(400).json({ error: 'يرجى إدخال رقم الجوال المسجل.', success: false });
      }

      const allSnap = await captainsCol.get();
      const phoneMatchesList: Array<{ ref: any; data: Record<string, any> }> = [];
      allSnap.forEach((docSnap: any) => {
        const d = docSnap.data() || {};
        if (phoneMatches(d.phone || '', cleanPhone)) {
          phoneMatchesList.push({
            ref: docSnap.ref,
            data: { ...d, id: d.id || docSnap.id },
          });
        }
      });

      const bestMatch = pickBestCaptainMatch(phoneMatchesList, enteredCode);
      const matchedDocRef: any = bestMatch?.ref || null;
      const matchedCaptain: any = bestMatch?.data || null;

      if (!matchedCaptain) {
        return res.status(404).json({
          error: 'لم يتم العثور على كابتن مسجل بهذا الرقم. يرجى تقديم طلب الانضمام أولاً.',
          success: false,
        });
      }

      if (matchedCaptain.status === 'suspended') {
        return res.status(403).json({
          error: 'تم إيقاف حسابك مؤقتاً من قبل إدارة المنصة. يرجى التواصل مع الدعم.',
          success: false,
        });
      }

      const nowIso = new Date().toISOString();

      if (matchedCaptain.status === 'pending_activation') {
        if (!enteredCode) {
          return res.status(200).json({
            success: true,
            requiresActivation: true,
            captain: toSafeCaptainView(matchedCaptain, false),
          });
        }
        const storedCode = normalizeActivationCode(String(matchedCaptain.activationCode || ''));
        if (storedCode.length < MIN_ACTIVATION_CODE_LENGTH) {
          return res.status(403).json({
            error: 'حسابك لا يزال بانتظار موافقة إدارة المنصة وإصدار كود التفعيل الرسمي.',
            success: false,
          });
        }
        if (
          enteredCode.length < MIN_ACTIVATION_CODE_LENGTH ||
          !safeCodeEquals(enteredCode, storedCode)
        ) {
          return res.status(403).json({
            error: 'كود التفعيل غير صحيح. يرجى انتظار كود التفعيل الرسمي من إدارة المنصة.',
            success: false,
          });
        }
        await matchedDocRef.update({
          status: 'active',
          activatedAt: matchedCaptain.activatedAt || nowIso,
          lastActiveAt: nowIso,
        });
        const activated = {
          ...matchedCaptain,
          status: 'active',
          activatedAt: matchedCaptain.activatedAt || nowIso,
          lastActiveAt: nowIso,
        };
        return res.status(200).json({
          success: true,
          captain: toSafeCaptainView(activated, true),
        });
      }

      if (matchedCaptain.status !== 'active') {
        return res.status(403).json({
          error: 'حالة حساب الكابتن غير مفعّلة حالياً. يرجى التواصل مع إدارة المنصة.',
          success: false,
        });
      }

      // Active captain: require matching activation code to prevent phone-only takeover
      if (
        enteredCode.length < MIN_ACTIVATION_CODE_LENGTH ||
        !safeCodeEquals(enteredCode, matchedCaptain.activationCode)
      ) {
        return res.status(403).json({
          error: 'يرجى إدخال كود التفعيل الصحيح الخاص بحسابك لتسجيل الدخول.',
          success: false,
        });
      }

      await matchedDocRef.update({ lastActiveAt: nowIso }).catch(() => {});
      return res.status(200).json({
        success: true,
        captain: toSafeCaptainView({ ...matchedCaptain, lastActiveAt: nowIso }, true),
      });
    }

    if (action === 'activate') {
      const captainId = String(body.captainId || '').trim();
      const cleanPhone = normalizePhoneDigits(String(body.phone || ''));
      const enteredCode = normalizeActivationCode(String(body.activationCode || ''));

      if (!enteredCode || enteredCode.length < MIN_ACTIVATION_CODE_LENGTH) {
        return res.status(400).json({ error: 'يرجى إدخال كود التفعيل الممنوح من إدارة المنصة.', success: false });
      }

      if (!captainId && (cleanPhone.length < 8 || cleanPhone.length > 20)) {
        return res.status(400).json({ error: 'يرجى تحديد معرف الكابتن أو إدخال رقم الجوال المسجل.', success: false });
      }

      let docRef: any = null;
      let captain: any = null;

      if (captainId) {
        const snap = await captainsCol.doc(captainId).get();
        if (snap.exists) {
          docRef = snap.ref;
          captain = { ...(snap.data() || {}), id: snap.id };
        }
      }

      if (!captain && cleanPhone.length >= 8) {
        const allSnap = await captainsCol.get();
        const phoneMatchesList: Array<{ ref: any; data: Record<string, any> }> = [];
        allSnap.forEach((docSnap: any) => {
          const d = docSnap.data() || {};
          if (phoneMatches(d.phone || '', cleanPhone)) {
            phoneMatchesList.push({
              ref: docSnap.ref,
              data: { ...d, id: d.id || docSnap.id },
            });
          }
        });
        const bestMatch = pickBestCaptainMatch(phoneMatchesList, enteredCode);
        if (bestMatch) {
          docRef = bestMatch.ref;
          captain = bestMatch.data;
        }
      }

      if (!captain) {
        return res.status(404).json({ error: 'لم يتم العثور على حساب الكابتن.', success: false });
      }

      if (captain.status === 'suspended') {
        return res.status(403).json({ error: 'تم إيقاف حسابك مؤقتاً من قبل إدارة المنصة.', success: false });
      }

      const storedCode = normalizeActivationCode(String(captain.activationCode || ''));
      if (storedCode.length < MIN_ACTIVATION_CODE_LENGTH) {
        return res.status(403).json({
          error: 'حسابك لا يزال بانتظار موافقة إدارة المنصة وإصدار كود التفعيل الرسمي.',
          success: false,
        });
      }

      if (!safeCodeEquals(enteredCode, storedCode)) {
        return res.status(403).json({
          error: 'كود التفعيل غير صحيح. يرجى التأكد من الكود المرسل إليك من إدارة المنصة.',
          success: false,
        });
      }

      const nowIso = new Date().toISOString();
      const activatedAt = captain.activatedAt || nowIso;
      await docRef.update({
        status: 'active',
        activatedAt,
        lastActiveAt: nowIso,
      });

      return res.status(200).json({
        success: true,
        captain: toSafeCaptainView({ ...captain, status: 'active', activatedAt, lastActiveAt: nowIso }, true),
      });
    }

    return res.status(400).json({
      error: `Unsupported action "${action}". Use register, login, or activate.`,
      success: false,
    });
  } catch (err: any) {
    console.error('captainPortal handler error:', err);
    return res.status(500).json({
      error: 'حدث خطأ في الخادم أثناء معالجة طلب الكابتن.',
      success: false,
    });
  }
}
