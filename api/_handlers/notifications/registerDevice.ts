import { getAdminAuth, getAdminFirestore } from '../../_firebaseAdmin.js';
import { handleCors, evaluateRateLimit, setRateLimitHeaders, getClientIp } from '../../_security.js';
import { hashDeviceToken } from '../../_notificationEngine.js';

export default async function handler(req: any, res: any) {
  if (!handleCors(req, res)) {
    if (res.writableEnded || res.headersSent || (res as any)._corsPreflightHandled) return;
    return res.status(403).json({ error: 'Origin not allowed.', success: false });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed. Use POST.', success: false });
  }

  const clientIp = getClientIp(req);
  const rateLimit = await evaluateRateLimit(`notif_reg_${clientIp}`, 30, 10 * 60 * 1000);
  setRateLimitHeaders(res, rateLimit);
  if (!rateLimit.allowed) {
    return res.status(429).json({ error: 'Too many requests.', success: false });
  }

  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Merchant authentication required.', success: false });
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  let uid = '';
  try {
    const decoded = await getAdminAuth().verifyIdToken(idToken);
    uid = decoded.uid;
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token.', success: false });
  }

  const { storeId, fcmToken, platform, deviceName } = req.body || {};
  const cleanStoreId = String(storeId || '').trim();
  const cleanToken = String(fcmToken || '').trim();
  const cleanPlatform = ['android', 'ios', 'web'].includes(platform) ? platform : 'web';

  if (!cleanStoreId || cleanStoreId.length > 128) {
    return res.status(400).json({ error: 'Invalid storeId.', success: false });
  }
  if (!cleanToken || cleanToken.length < 20 || cleanToken.length > 4096) {
    return res.status(400).json({ error: 'Invalid FCM device token.', success: false });
  }

  try {
    const db = getAdminFirestore();
    const storeRef = db.collection('stores').doc(cleanStoreId);
    const storeSnap = await storeRef.get();
    if (!storeSnap.exists) {
      return res.status(404).json({ error: 'Store not found.', success: false });
    }
    if (storeSnap.data()?.ownerId !== uid) {
      return res.status(403).json({ error: 'Forbidden: you do not own this store.', success: false });
    }

    const tokenHash = hashDeviceToken(cleanToken);
    const nowIso = new Date().toISOString();
    const userAgent = String(req.headers?.['user-agent'] || '').slice(0, 240);

    await storeRef
      .collection('deviceTokens')
      .doc(tokenHash)
      .set(
        {
          tokenHash,
          fcmToken: cleanToken,
          platform: cleanPlatform,
          deviceName: String(deviceName || '').trim().slice(0, 120) || `${cleanPlatform.toUpperCase()} Device`,
          userAgent,
          ownerId: uid,
          enabled: true,
          lastSeenAt: nowIso,
          updatedAt: nowIso,
          createdAt: nowIso,
        },
        { merge: true }
      );

    return res.status(200).json({
      success: true,
      tokenHash,
      platform: cleanPlatform,
    });
  } catch (err: any) {
    console.error('[registerDevice] Error:', err);
    return res.status(500).json({
      error: err?.message || 'Failed to register push notification device.',
      success: false,
    });
  }
}
