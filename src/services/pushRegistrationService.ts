import { getFirebaseIdToken, getFirebaseMessagingSafe } from './firebase';
import { apiUrl } from '../utils/apiUrl';
import { isNativePlatform, getNativePlatform } from '../utils/capacitor';

export interface PushRegistrationStatus {
  supported: boolean;
  permission: 'granted' | 'denied' | 'default' | 'unsupported';
  registered: boolean;
  platform: 'android' | 'ios' | 'web';
  error?: string;
}

const STORED_TOKEN_KEY = 'quick_merchant_push_token';
const STORED_STORE_KEY = 'quick_merchant_push_store_id';

function resolvePlatform(): 'android' | 'ios' | 'web' {
  if (isNativePlatform()) {
    const p = getNativePlatform();
    if (p === 'android' || p === 'ios') return p;
  }
  return 'web';
}

function getStoredToken(): string {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(STORED_TOKEN_KEY) || '' : '';
  } catch {
    return '';
  }
}

function saveStoredToken(token: string, storeId: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORED_TOKEN_KEY, token);
      localStorage.setItem(STORED_STORE_KEY, storeId);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function clearStoredToken(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORED_TOKEN_KEY);
      localStorage.removeItem(STORED_STORE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function getDeviceLabel(platform: 'android' | 'ios' | 'web'): string {
  if (platform === 'android') return 'Android Merchant App';
  if (platform === 'ios') return 'iOS Merchant App';
  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent || '';
    if (/Edg\//i.test(ua)) return 'Edge Browser';
    if (/Chrome\//i.test(ua)) return 'Chrome Browser';
    if (/Safari\//i.test(ua)) return 'Safari Browser';
    if (/Firefox\//i.test(ua)) return 'Firefox Browser';
  }
  return 'Web Browser';
}

async function registerTokenWithBackend(
  storeId: string,
  fcmToken: string,
  platform: 'android' | 'ios' | 'web'
): Promise<{ ok: boolean; error?: string }> {
  const idToken = await getFirebaseIdToken();
  if (!idToken) {
    return { ok: false, error: 'يرجى تسجيل الدخول بحساب التاجر أولاً لتفعيل إشعارات الجهاز.' };
  }

  const res = await fetch(apiUrl('/api/notifications/registerDevice'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      storeId,
      fcmToken,
      platform,
      deviceName: getDeviceLabel(platform),
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.success) {
    return {
      ok: false,
      error: data?.error || `تعذر تسجيل الجهاز في الخادم (HTTP ${res.status}).`,
    };
  }
  return { ok: true };
}

/**
 * Inspects current browser or native Capacitor push notification capability & registration state.
 */
export async function getPushStatus(): Promise<PushRegistrationStatus> {
  const platform = resolvePlatform();
  const hasStoredToken = Boolean(getStoredToken());

  if (typeof window === 'undefined') {
    return { supported: false, permission: 'unsupported', registered: false, platform };
  }

  if (platform === 'android' || platform === 'ios') {
    try {
      const { PushNotifications } = await import('@capacitor/push-notifications');
      const perm = await PushNotifications.checkPermissions();
      const mappedPerm: PushRegistrationStatus['permission'] =
        perm.receive === 'granted'
          ? 'granted'
          : perm.receive === 'denied'
          ? 'denied'
          : 'default';
      return {
        supported: true,
        permission: mappedPerm,
        registered: mappedPerm === 'granted' && hasStoredToken,
        platform,
      };
    } catch (err: any) {
      return {
        supported: false,
        permission: 'unsupported',
        registered: false,
        platform,
        error: err?.message,
      };
    }
  }

  // Web PWA / Browser
  const webSupported =
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;

  if (!webSupported) {
    return {
      supported: false,
      permission: 'unsupported',
      registered: false,
      platform: 'web',
    };
  }

  const perm = Notification.permission as 'granted' | 'denied' | 'default';
  return {
    supported: true,
    permission: perm,
    registered: perm === 'granted' && hasStoredToken,
    platform: 'web',
  };
}

/**
 * Requests permission, obtains an FCM token (native Capacitor or Web SW), and registers it
 * under `/stores/{storeId}/deviceTokens/{tokenHash}` via `/api/notifications/registerDevice`.
 */
export async function enableMerchantPushNotifications(
  storeId: string
): Promise<PushRegistrationStatus> {
  const platform = resolvePlatform();
  if (!storeId) {
    return {
      supported: false,
      permission: 'unsupported',
      registered: false,
      platform,
      error: 'معرف المتجر غير متوفر.',
    };
  }

  // 1. Native Capacitor Android / iOS
  if (platform === 'android' || platform === 'ios') {
    try {
      const { PushNotifications } = await import('@capacitor/push-notifications');

      if (platform === 'android') {
        try {
          await PushNotifications.createChannel({
            id: 'new_orders_high',
            name: 'تنبيهات الطلبات الجديدة',
            description: 'إشعارات فورية بصوت مميز عند وصول طلب جديد للمتجر',
            importance: 5,
            visibility: 1,
            sound: 'order_chime',
            vibration: true,
            lights: true,
          });
        } catch {
          // Channel creation is best-effort
        }
      }

      const permRes = await PushNotifications.requestPermissions();
      if (permRes.receive !== 'granted') {
        return {
          supported: true,
          permission: permRes.receive === 'denied' ? 'denied' : 'default',
          registered: false,
          platform,
          error: 'لم يتم منح إذن الإشعارات على الجهاز.',
        };
      }

      const token = await new Promise<string>((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            reject(new Error('انتهت مهلة الحصول على رمز الإشعارات من الجهاز. تأكد من إعداد google-services.json.'));
          }
        }, 10000);

        PushNotifications.addListener('registration', (t) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(t.value);
          }
        }).catch(() => {});

        PushNotifications.addListener('registrationError', (err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(new Error(err?.error || 'فشل تسجيل إشعارات الجهاز.'));
          }
        }).catch(() => {});

        PushNotifications.register().catch((err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(err);
          }
        });
      });

      const regResult = await registerTokenWithBackend(storeId, token, platform);
      if (!regResult.ok) {
        return {
          supported: true,
          permission: 'granted',
          registered: false,
          platform,
          error: regResult.error,
        };
      }

      saveStoredToken(token, storeId);
      return {
        supported: true,
        permission: 'granted',
        registered: true,
        platform,
      };
    } catch (err: any) {
      return {
        supported: true,
        permission: 'default',
        registered: false,
        platform,
        error: err?.message || 'تعذر تفعيل إشعارات التطبيق.',
      };
    }
  }

  // 2. Web Push (PWA / Browser via FCM + /firebase-messaging-sw.js)
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator)
  ) {
    return {
      supported: false,
      permission: 'unsupported',
      registered: false,
      platform: 'web',
      error: 'هذا المتصفح لا يدعم إشعارات الخلفية (Web Push).',
    };
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return {
        supported: true,
        permission,
        registered: false,
        platform: 'web',
        error:
          permission === 'denied'
            ? 'تم حظر الإشعارات من إعدادات المتصفح. يرجى السماح بها من شريط العنوان.'
            : 'لم يتم قبول إذن الإشعارات.',
      };
    }

    const vapidKey =
      (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_FIREBASE_VAPID_KEY?.trim() ||
      '';
    if (!vapidKey) {
      return {
        supported: true,
        permission: 'granted',
        registered: false,
        platform: 'web',
        error: 'مفتاح الإشعارات السحابية (VITE_FIREBASE_VAPID_KEY) غير مضاف في إعدادات البيئة.',
      };
    }

    const swRegistration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
      scope: '/',
    });
    const messaging = await getFirebaseMessagingSafe();
    if (!messaging) {
      return {
        supported: false,
        permission: 'granted',
        registered: false,
        platform: 'web',
        error: 'خدمة Firebase Messaging غير مدعومة في هذا المتصفح.',
      };
    }

    const { getToken } = await import('firebase/messaging');
    const fcmToken = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: swRegistration,
    });

    if (!fcmToken) {
      return {
        supported: true,
        permission: 'granted',
        registered: false,
        platform: 'web',
        error: 'تعذر إصدار رمز إشعارات لهذا المتصفح.',
      };
    }

    const regResult = await registerTokenWithBackend(storeId, fcmToken, 'web');
    if (!regResult.ok) {
      return {
        supported: true,
        permission: 'granted',
        registered: false,
        platform: 'web',
        error: regResult.error,
      };
    }

    saveStoredToken(fcmToken, storeId);
    return {
      supported: true,
      permission: 'granted',
      registered: true,
      platform: 'web',
    };
  } catch (err: any) {
    return {
      supported: true,
      permission: (Notification.permission as PushRegistrationStatus['permission']) || 'default',
      registered: false,
      platform: 'web',
      error: err?.message || 'حدث خطأ أثناء تفعيل إشعارات المتصفح.',
    };
  }
}

/**
 * Unregisters this device's FCM token from `/stores/{storeId}/deviceTokens`.
 */
export async function disableMerchantPushNotifications(storeId: string): Promise<boolean> {
  const token = getStoredToken();
  clearStoredToken();

  if (!storeId || !token) return true;

  try {
    const idToken = await getFirebaseIdToken();
    if (!idToken) return false;

    const res = await fetch(apiUrl('/api/notifications/unregisterDevice'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ storeId, fcmToken: token }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Triggers a real server-side test notification (Push / Email / Telegram / Webhook)
 * via `/api/notifications/test`.
 */
export async function sendTestMerchantNotification(
  storeId: string,
  channels?: string[]
): Promise<{ ok: boolean; results?: Record<string, any>; error?: string }> {
  if (!storeId) {
    return { ok: false, error: 'معرف المتجر مطلوب.' };
  }

  try {
    const idToken = await getFirebaseIdToken();
    if (!idToken) {
      return { ok: false, error: 'يرجى تسجيل الدخول بحساب التاجر أولاً.' };
    }

    const res = await fetch(apiUrl('/api/notifications/test'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ storeId, channels }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        results: data?.results,
        error: data?.error || `فشل إرسال الإشعار التجريبي (HTTP ${res.status}).`,
      };
    }

    return {
      ok: Boolean(data?.ok ?? data?.success),
      results: data?.results,
      error:
        !data?.ok && Array.isArray(data?.errors) && data.errors.length > 0
          ? data.errors.join(' • ')
          : data?.error,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'تعذر الاتصال بخادم الإشعارات.',
    };
  }
}
