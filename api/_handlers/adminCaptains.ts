import * as crypto from 'crypto';
import { getAdminAuth, getAdminFirestore, hasFirebaseAdminCredentials } from '../_firebaseAdmin.js';
import { evaluateRateLimit, getClientIp, handleCors, setRateLimitHeaders } from '../_security.js';

const DEFAULT_OWNER_EMAIL = 'gaberibra48@gmail.com';

function normalizeArabicDigits(str: string): string {
  return String(str || '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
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

function buildCaptainWhatsAppUrl(captain: {
  name: string;
  phone: string;
  city: string;
  activationCode?: string;
  platformFeePercent?: number;
}, origin?: string): string {
  const cleanPhone = normalizeArabicDigits(captain.phone).replace(/\D/g, '');
  const intlPhone = cleanPhone.startsWith('966') ? cleanPhone : `966${cleanPhone.replace(/^0+/, '')}`;
  const baseUrl = (origin || process.env.VITE_PUBLIC_WEB_URL || 'https://quick-ecommerce-saas-app.web.app').replace(/\/$/, '');
  const code = captain.activationCode || '';
  const fee = captain.platformFeePercent ?? 2.0;
  const message = encodeURIComponent(
    `السلام عليكم كابتن ${captain.name} 🌟\nتم تسجيل واعتماد حسابك ككابتن توصيل في مدينة (${captain.city}) على منصة Quick E-Commerce!\n━━━━━━━━━━━━━━━━━━━━\n🔑 كود التفعيل الخاص بك: ${code}\n💰 نسبة رسوم المنصة المتفق عليها: ${fee}%\n🚗 يمكنك الدخول إلى بوابة الكباتن عبر الرابط:\n${baseUrl}/?view=captain\n━━━━━━━━━━━━━━━━━━━━\nنتمنى لك كل التوفيق!`
  );
  return `https://wa.me/${intlPhone}?text=${message}`;
}

function getAllowedOwnerEmails(): string[] {
  const raw = process.env.PLATFORM_OWNER_EMAIL || DEFAULT_OWNER_EMAIL;
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Platform Owner (Super-Admin) Driver/Captain Management Endpoint
 * Strictly restricted to verified Platform Owner via Firebase Auth ID Token.
 * Completely invisible and inaccessible (403) to merchants and shoppers.
 */
export default async function handler(req: any, res: any) {
  if (!handleCors(req, res)) {
    if (res.writableEnded || res.headersSent || (res as any)._corsPreflightHandled) return;
    return res.status(403).json({ error: 'Origin not allowed.', success: false });
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed.', success: false });
  }

  const clientIp = getClientIp(req);
  const rateLimit = await evaluateRateLimit(`admin_captains_${clientIp}`, 60, 10 * 60 * 1000);
  setRateLimitHeaders(res, rateLimit);
  if (!rateLimit.allowed) {
    return res.status(429).json({ error: 'Too many requests.', success: false });
  }

  const isCheckOnly = req.method === 'GET' && (req.query?.check === '1' || req.query?.check === 'true');

  // 1. Verify Firebase ID Token
  const authHeader = req.headers?.authorization || req.headers?.Authorization;
  if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    if (isCheckOnly) {
      return res.status(200).json({ success: true, isPlatformOwner: false });
    }
    return res.status(401).json({ error: 'Authentication required.', success: false });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    if (isCheckOnly) {
      return res.status(200).json({ success: true, isPlatformOwner: false });
    }
    return res.status(401).json({ error: 'Authentication required.', success: false });
  }
  let decoded: any;
  try {
    decoded = await getAdminAuth().verifyIdToken(token);
  } catch {
    if (isCheckOnly) {
      return res.status(200).json({ success: true, isPlatformOwner: false });
    }
    return res.status(401).json({ error: 'Invalid or expired authentication token.', success: false });
  }

  const ownerEmails = getAllowedOwnerEmails();
  const userEmail = String(decoded.email || '').trim().toLowerCase();
  const hasOwnerClaim = decoded.role === 'platform_owner';
  const isEmailOwner = Boolean(userEmail && ownerEmails.includes(userEmail));
  const isOwner = hasOwnerClaim || isEmailOwner;

  if (!isOwner) {
    if (isCheckOnly) {
      return res.status(200).json({ success: true, isPlatformOwner: false });
    }
    return res.status(403).json({ error: 'Forbidden: Platform Owner privileges required.', success: false });
  }

  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  const hasAdminCreds = hasFirebaseAdminCredentials();
  let claimSynced = hasOwnerClaim;

  // Auto-bootstrap Firebase custom claim `role: 'platform_owner'` so Firestore rules work natively too
  if (isEmailOwner && !hasOwnerClaim && decoded.uid && (hasAdminCreds || isTestEnv)) {
    try {
      const adminAuth = getAdminAuth();
      if (typeof adminAuth.setCustomUserClaims === 'function') {
        await adminAuth.setCustomUserClaims(decoded.uid, { role: 'platform_owner' });
        claimSynced = true;
      }
    } catch (claimErr) {
      console.warn('Could not bootstrap platform_owner custom claim:', claimErr);
    }
  }

  if (isCheckOnly) {
    return res.status(200).json({
      success: true,
      isPlatformOwner: true,
      email: userEmail,
      claimSynced,
      adminCredentialsConfigured: hasAdminCreds,
    });
  }

  if (!hasAdminCreds && !isTestEnv) {
    return res.status(503).json({
      success: false,
      code: 'ADMIN_CREDENTIALS_MISSING',
      error: 'خدمة إدارة الكباتن غير مهيأة حالياً على الخادم (بيانات اعتماد Firebase Admin مفقودة). يرجى إضافة متغيرات البيئة المطلوبة.',
    });
  }

  const db = getAdminFirestore();
  const captainsCol = db.collection('captains');
  const originHeader = req.headers?.origin || '';

  try {
    // GET: List all captains across all statuses
    if (req.method === 'GET') {
      const snap = await captainsCol.get();
      const captains: any[] = [];
      snap.forEach((docSnap: any) => {
        const data = docSnap.data() || {};
        captains.push({ ...data, id: data.id || docSnap.id });
      });

      captains.sort((a, b) =>
        String(b.registeredAt || '').localeCompare(String(a.registeredAt || ''))
      );

      return res.status(200).json({
        success: true,
        captains,
      });
    }

    // POST: Full lifecycle actions (register | activate | update | delete)
    const body = parseRequestBody(req.body);
    const action = String(body.action || '').trim().toLowerCase();

    if (action === 'register') {
      const cleanName = String(body.name || '').trim();
      const cleanPhone = normalizeArabicDigits(String(body.phone || '')).replace(/\D/g, '');
      const cleanCity = String(body.city || '').trim() || 'الرياض';
      const vehicleType = ['car', 'motorcycle', 'van'].includes(body.vehicleType)
        ? body.vehicleType
        : 'car';
      const feePercent = Math.max(0.5, Math.min(10, Number(body.platformFeePercent ?? 2.0) || 2.0));
      const activateImmediately = body.activateImmediately !== false;
      const customCode = String(body.activationCode || '').trim().toUpperCase();
      const activationCode = customCode || generateSecureActivationCode();

      if (cleanName.length < 2 || cleanName.length > 120) {
        return res.status(400).json({ error: 'يرجى إدخال الاسم الكامل للكابتن (حرفان على الأقل).', success: false });
      }
      if (cleanPhone.length < 8 || cleanPhone.length > 20) {
        return res.status(400).json({ error: 'يرجى إدخال رقم جوال سعودي صحيح.', success: false });
      }

      // Check duplicate phone
      const existingSnap = await captainsCol.where('phone', '==', cleanPhone).limit(1).get();
      if (!existingSnap.empty) {
        return res.status(409).json({
          error: 'رقم الجوال مسجل مسبقاً لكابتن آخر في النظام.',
          success: false,
        });
      }

      const nowIso = new Date().toISOString();
      const uniqueId = `cap_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;

      const newCaptain = {
        id: uniqueId,
        name: cleanName,
        phone: cleanPhone,
        city: cleanCity,
        vehicleType,
        idNumber: String(body.idNumber || '').trim(),
        iban: String(body.iban || '').trim(),
        status: activateImmediately ? 'active' : 'pending_activation',
        activationCode,
        platformFeePercent: feePercent,
        completedDeliveries: 0,
        totalDeliveryFeesEarned: 0,
        totalPlatformCommission: 0,
        registeredAt: nowIso,
        registeredBy: 'platform_owner',
        ...(activateImmediately ? { activatedAt: nowIso, lastActiveAt: nowIso } : {}),
      };

      await captainsCol.doc(uniqueId).set(newCaptain);

      return res.status(200).json({
        success: true,
        captain: newCaptain,
        activationCode,
        whatsAppUrl: buildCaptainWhatsAppUrl(newCaptain, originHeader),
      });
    }

    if (action === 'activate') {
      const captainId = String(body.captainId || '').trim();
      if (!captainId) {
        return res.status(400).json({ error: 'captainId مطلوب.', success: false });
      }

      const docRef = captainsCol.doc(captainId);
      const snap = await docRef.get();
      if (!snap.exists) {
        return res.status(404).json({ error: 'الكابتن غير موجود.', success: false });
      }

      const existing = snap.data() || {};
      const feePercent = Math.max(
        0.5,
        Math.min(10, Number(body.platformFeePercent ?? existing.platformFeePercent ?? 2.0) || 2.0)
      );
      const customCode = String(body.activationCode || '').trim().toUpperCase();
      const activationCode = customCode || existing.activationCode || generateSecureActivationCode();
      const nowIso = new Date().toISOString();

      const updates = {
        status: 'active',
        activationCode,
        platformFeePercent: feePercent,
        activatedAt: nowIso,
        lastActiveAt: nowIso,
      };

      await docRef.update(updates);
      const updatedCaptain: any = { ...existing, ...updates, id: captainId };

      return res.status(200).json({
        success: true,
        captain: updatedCaptain,
        activationCode,
        whatsAppUrl: buildCaptainWhatsAppUrl(updatedCaptain, originHeader),
      });
    }

    if (action === 'update') {
      const captainId = String(body.captainId || '').trim();
      if (!captainId) {
        return res.status(400).json({ error: 'captainId مطلوب.', success: false });
      }

      const docRef = captainsCol.doc(captainId);
      const snap = await docRef.get();
      if (!snap.exists) {
        return res.status(404).json({ error: 'الكابتن غير موجود.', success: false });
      }

      const existing = snap.data() || {};
      const updates: Record<string, any> = {
        updatedAt: new Date().toISOString(),
      };

      if (typeof body.name === 'string' && body.name.trim().length >= 2) {
        updates.name = body.name.trim();
      }
      if (typeof body.phone === 'string' && body.phone.trim()) {
        const cleanPhone = normalizeArabicDigits(body.phone).replace(/\D/g, '');
        if (cleanPhone.length >= 8 && cleanPhone.length <= 20) {
          updates.phone = cleanPhone;
        }
      }
      if (typeof body.city === 'string' && body.city.trim()) {
        updates.city = body.city.trim();
      }
      if (['car', 'motorcycle', 'van'].includes(body.vehicleType)) {
        updates.vehicleType = body.vehicleType;
      }
      if (typeof body.activationCode === 'string' && body.activationCode.trim()) {
        updates.activationCode = body.activationCode.trim().toUpperCase();
      }
      if (body.platformFeePercent !== undefined) {
        const fee = Number(body.platformFeePercent);
        if (Number.isFinite(fee)) {
          updates.platformFeePercent = Math.max(0.5, Math.min(10, fee));
        }
      }
      if (['active', 'pending_activation', 'suspended'].includes(body.status)) {
        updates.status = body.status;
        if (body.status === 'active' && !existing.activatedAt) {
          updates.activatedAt = new Date().toISOString();
        }
      }

      await docRef.update(updates);
      const updatedCaptain: any = { ...existing, ...updates, id: captainId };

      return res.status(200).json({
        success: true,
        captain: updatedCaptain,
        whatsAppUrl: buildCaptainWhatsAppUrl(updatedCaptain, originHeader),
      });
    }

    if (action === 'delete') {
      const captainId = String(body.captainId || '').trim();
      if (!captainId) {
        return res.status(400).json({ error: 'captainId مطلوب للحذف.', success: false });
      }

      const docRef = captainsCol.doc(captainId);
      const snap = await docRef.get();
      if (!snap.exists) {
        // Idempotent DELETE: if already absent in Firestore (e.g. legacy localStorage ghost), succeed cleanly
        return res.status(200).json({
          success: true,
          deletedId: captainId,
          alreadyDeleted: true,
        });
      }

      await docRef.delete();

      return res.status(200).json({
        success: true,
        deletedId: captainId,
      });
    }

    if (action === 'bulk_delete') {
      const rawIds = Array.isArray(body.captainIds) ? body.captainIds : [];
      const ids: string[] = Array.from(
        new Set<string>(rawIds.map((id: any) => String(id || '').trim()).filter(Boolean))
      ).slice(0, 100);

      if (ids.length === 0) {
        return res.status(400).json({ error: 'يرجى تحديد كابتن واحد على الأقل للحذف.', success: false });
      }

      await Promise.all(ids.map((id) => captainsCol.doc(id).delete().catch(() => {})));

      return res.status(200).json({
        success: true,
        deletedIds: ids,
        deletedCount: ids.length,
      });
    }

    return res.status(400).json({
      error: `Unsupported action "${action}". Use register, activate, update, delete, or bulk_delete.`,
      success: false,
    });
  } catch (err: any) {
    console.error('adminCaptains handler error:', err);
    return res.status(500).json({
      error: 'حدث خطأ في الخادم أثناء إدارة الكباتن.',
      success: false,
    });
  }
}
