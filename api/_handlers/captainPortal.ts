import * as crypto from 'crypto';
import { getAdminFirestore } from '../_firebaseAdmin.js';
import { evaluateRateLimit, getClientIp, handleCors, setRateLimitHeaders } from '../_security.js';

function normalizeArabicDigits(str: string): string {
  const arabicIndic = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  let res = String(str || '');
  for (let i = 0; i < 10; i++) {
    res = res.replaceAll(arabicIndic[i], String(i));
  }
  return res;
}

function normalizePhoneDigits(phone: string): string {
  return normalizeArabicDigits(phone).replace(/\D/g, '');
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

function safeCodeEquals(a: string, b: string): boolean {
  const ca = String(a || '').trim().toUpperCase();
  const cb = String(b || '').trim().toUpperCase();
  if (!ca || !cb) return false;
  const bufA = Buffer.from(ca, 'utf8');
  const bufB = Buffer.from(cb, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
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
 * Public Server-Authoritative Captain Portal API (/api/captain/portal)
 * Completes the end-to-end driver onboarding & login cycle across any device:
 *  - action: 'register' -> Driver submits join request -> saved directly to Firestore as 'pending_activation'
 *  - action: 'login'    -> Driver signs in with Phone + Activation Code (verified against Firestore)
 *  - action: 'activate' -> Pending driver enters activation code received from Platform Owner
 */
export default async function handler(req: any, res: any) {
  if (!handleCors(req, res)) {
    if (res.writableEnded || res.headersSent || (res as any)._corsPreflightHandled) return;
    return res.status(403).json({ error: 'Origin not allowed.', success: false });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed. Use POST.', success: false });
  }

  const clientIp = getClientIp(req);
  const rateLimit = await evaluateRateLimit(`captain_portal_${clientIp}`, 25, 10 * 60 * 1000);
  setRateLimitHeaders(res, rateLimit);
  if (!rateLimit.allowed) {
    return res.status(429).json({ error: 'طلبات كثيرة جداً. يرجى الانتظار بضع دقائق.', success: false });
  }

  const body = req.body || {};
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
      const enteredCode = String(body.activationCode || '').trim().toUpperCase();

      if (cleanPhone.length < 8) {
        return res.status(400).json({ error: 'يرجى إدخال رقم الجوال المسجل.', success: false });
      }

      const allSnap = await captainsCol.get();
      let matchedDocRef: any = null;
      let matchedCaptain: any = null;
      allSnap.forEach((docSnap: any) => {
        const d = docSnap.data() || {};
        if (!matchedCaptain && phoneMatches(d.phone || '', cleanPhone)) {
          matchedDocRef = docSnap.ref;
          matchedCaptain = { ...d, id: d.id || docSnap.id };
        }
      });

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
        if (!safeCodeEquals(enteredCode, matchedCaptain.activationCode)) {
          return res.status(403).json({
            error: 'كود التفعيل غير صحيح. يرجى انتظار كود التفعيل الرسمي من إدارة المنصة.',
            success: false,
          });
        }
        await matchedDocRef.update({
          status: 'active',
          activatedAt: nowIso,
          lastActiveAt: nowIso,
        });
        const activated = { ...matchedCaptain, status: 'active', activatedAt: nowIso, lastActiveAt: nowIso };
        return res.status(200).json({
          success: true,
          captain: toSafeCaptainView(activated, true),
        });
      }

      // Active captain: require matching activation code to prevent phone-only takeover
      if (!enteredCode || !safeCodeEquals(enteredCode, matchedCaptain.activationCode)) {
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
      const enteredCode = String(body.activationCode || '').trim().toUpperCase();

      if (!enteredCode) {
        return res.status(400).json({ error: 'يرجى إدخال كود التفعيل الممنوح من إدارة المنصة.', success: false });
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
        allSnap.forEach((docSnap: any) => {
          const d = docSnap.data() || {};
          if (!captain && phoneMatches(d.phone || '', cleanPhone)) {
            docRef = docSnap.ref;
            captain = { ...d, id: d.id || docSnap.id };
          }
        });
      }

      if (!captain) {
        return res.status(404).json({ error: 'لم يتم العثور على حساب الكابتن.', success: false });
      }

      if (captain.status === 'suspended') {
        return res.status(403).json({ error: 'تم إيقاف حسابك مؤقتاً من قبل إدارة المنصة.', success: false });
      }

      if (!safeCodeEquals(enteredCode, captain.activationCode)) {
        return res.status(403).json({
          error: 'كود التفعيل غير صحيح. يرجى التأكد من الكود المرسل إليك من إدارة المنصة.',
          success: false,
        });
      }

      const nowIso = new Date().toISOString();
      await docRef.update({
        status: 'active',
        activatedAt: captain.activatedAt || nowIso,
        lastActiveAt: nowIso,
      });

      return res.status(200).json({
        success: true,
        captain: toSafeCaptainView({ ...captain, status: 'active', lastActiveAt: nowIso }, true),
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
