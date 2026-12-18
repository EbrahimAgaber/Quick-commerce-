import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { Keyboard } from '@capacitor/keyboard';

let isInitialized = false;

/**
 * Returns true when running inside a native Capacitor shell (Android or iOS).
 */
export function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/**
 * Returns the active Capacitor platform ('ios' | 'android' | 'web').
 */
export function getNativePlatform(): string {
  try {
    return Capacitor.getPlatform();
  } catch {
    return 'web';
  }
}

/**
 * Initializes native Capacitor plugins (StatusBar, Keyboard, Android back button, SplashScreen).
 * Safe no-op in web browsers, SSR, and Vitest test environments.
 */
export async function initCapacitorApp(): Promise<void> {
  if (isInitialized || typeof window === 'undefined' || !isNativePlatform()) {
    return;
  }
  isInitialized = true;

  const platform = getNativePlatform();

  if (typeof document !== 'undefined') {
    document.documentElement.classList.add('capacitor-native', `capacitor-${platform}`);
  }

  // Configure Status Bar to match the light #F8FAFC app chrome
  try {
    await StatusBar.setStyle({ style: Style.Light });
    if (platform === 'android') {
      await StatusBar.setOverlaysWebView({ overlay: false });
      await StatusBar.setBackgroundColor({ color: '#F8FAFC' });
    }
  } catch (err) {
    console.warn('[Capacitor] StatusBar configuration skipped:', err);
  }

  // Ensure iOS keyboard scroll assistance is enabled
  if (platform === 'ios') {
    try {
      await Keyboard.setScroll({ isDisabled: false });
    } catch (err) {
      console.warn('[Capacitor] Keyboard configuration skipped:', err);
    }
  }

  // Handle Android hardware back button gracefully
  if (platform === 'android') {
    try {
      await App.addListener('backButton', ({ canGoBack }) => {
        // Allow open modals/drawers to intercept the back button via cancelable event
        const event = new CustomEvent('capacitor-back-button', { cancelable: true });
        const notPrevented = window.dispatchEvent(event);
        if (!notPrevented) {
          return;
        }

        if (canGoBack || window.history.length > 1) {
          window.history.back();
        } else {
          void App.exitApp();
        }
      });
    } catch (err) {
      console.warn('[Capacitor] Back button listener skipped:', err);
    }
  }

  // Configure native Push Notifications channel & deep-link tap listener
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');

    if (platform === 'android') {
      await PushNotifications.createChannel({
        id: 'new_orders_high',
        name: 'تنبيهات الطلبات الجديدة',
        description: 'إشعارات فورية بصوت مميز عند وصول طلب جديد للمتجر',
        importance: 5,
        visibility: 1,
        sound: 'order_chime',
        vibration: true,
        lights: true,
      }).catch((channelErr) => {
        console.warn('[Capacitor] Notification channel setup skipped:', channelErr);
      });
    }

    await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
      const data = action?.notification?.data || {};
      const orderId = typeof data.orderId === 'string' ? data.orderId : '';
      const storeId = typeof data.storeId === 'string' ? data.storeId : '';
      if (orderId && typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('capacitor-open-order', {
            detail: { orderId, storeId },
          })
        );
      }
    });
  } catch (err) {
    console.warn('[Capacitor] PushNotifications init skipped:', err);
  }

  // Hide SplashScreen once the web app has initialized
  try {
    await SplashScreen.hide();
  } catch (err) {
    console.warn('[Capacitor] SplashScreen hide skipped:', err);
  }
}
