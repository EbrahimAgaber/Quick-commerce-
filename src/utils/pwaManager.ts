/**
 * PWA Lifecycle, Service Worker Registration, Install Prompt Capture & Per-Store Manifest Sync
 *
 * Designed for $0 App-Store-free distribution across Android (native one-tap install)
 * and iOS Safari 16.4+ (guided Add to Home Screen + Web Push).
 */

import { isNativePlatform } from './capacitor';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export interface PwaState {
  isStandalone: boolean;
  isIos: boolean;
  isIosSafari: boolean;
  isInAppBrowser: boolean;
  canPromptInstall: boolean;
  isDismissed: boolean;
  isInstalling: boolean;
  justInstalled: boolean;
}

export interface DynamicManifestOptions {
  mode: 'landing' | 'storefront' | 'dashboard';
  storeName?: string;
  storeSlug?: string;
  themeColor?: string;
  customDomain?: string;
}

const DISMISS_STORAGE_KEY = 'quick_ecommerce_pwa_dismissed_at';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let isInitialized = false;
let isInstallingState = false;
let justInstalledState = false;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore subscriber errors
    }
  });
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const mediaStandalone =
      typeof window.matchMedia === 'function' &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches);
    const iosStandalone = Boolean((window.navigator as { standalone?: boolean }).standalone);
    return mediaStandalone || iosStandalone;
  } catch {
    return false;
  }
}

export function detectUserAgentFlags(userAgent?: string, maxTouchPoints = 0): {
  isIos: boolean;
  isIosSafari: boolean;
  isInAppBrowser: boolean;
} {
  const ua =
    userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');
  const touchPoints =
    userAgent !== undefined
      ? maxTouchPoints
      : typeof navigator !== 'undefined'
        ? navigator.maxTouchPoints || 0
        : 0;

  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && touchPoints > 1);

  const isInAppBrowser =
    /FBAN|FBAV|Instagram|Snapchat|TikTok|BytedanceWebview|WhatsApp|Line\/|Twitter|X-App|MicroMessenger/i.test(
      ua
    );

  // Safari on iOS includes "Safari" and excludes third-party iOS browsers (CriOS, FxiOS, EdgiOS, OPiOS) & in-app webviews
  const isIosSafari =
    isIos &&
    /Safari/i.test(ua) &&
    !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua) &&
    !isInAppBrowser;

  return { isIos, isIosSafari, isInAppBrowser };
}

export function isPwaBannerDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const timestamp = Number(raw);
    if (!Number.isFinite(timestamp)) return false;
    return Date.now() - timestamp < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

export function dismissPwaInstallBanner(): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
  }
  notifyListeners();
}

export function getPwaState(): PwaState {
  const { isIos, isIosSafari, isInAppBrowser } = detectUserAgentFlags();
  return {
    isStandalone: isStandalonePwa(),
    isIos,
    isIosSafari,
    isInAppBrowser,
    canPromptInstall: Boolean(deferredPrompt),
    isDismissed: isPwaBannerDismissed(),
    isInstalling: isInstallingState,
    justInstalled: justInstalledState,
  };
}

export function subscribePwaState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Triggers the native Chromium/Android install dialog captured via `beforeinstallprompt`.
 */
export async function triggerNativePwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable';
  isInstallingState = true;
  notifyListeners();

  try {
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    deferredPrompt = null;
    isInstallingState = false;
    if (choice.outcome === 'accepted') {
      justInstalledState = true;
    }
    notifyListeners();
    return choice.outcome;
  } catch {
    deferredPrompt = null;
    isInstallingState = false;
    notifyListeners();
    return 'dismissed';
  }
}

/**
 * Initializes PWA Service Worker registration and captures install events early on startup.
 * Safe no-op inside native Capacitor shells and non-browser test environments.
 */
export function initPwaManager(): void {
  if (isInitialized || typeof window === 'undefined' || isNativePlatform()) {
    return;
  }
  isInitialized = true;

  // 1. Capture native install prompt early before React mounts
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    justInstalledState = true;
    isInstallingState = false;
    notifyListeners();
  });

  // React to display-mode transitions
  if (typeof window.matchMedia === 'function') {
    try {
      const mql = window.matchMedia('(display-mode: standalone)');
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', () => notifyListeners());
      }
    } catch {
      // ignore unsupported browsers
    }
  }

  // 2. Register unified PWA + FCM Service Worker at root scope `/`
  if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
    const registerSw = () => {
      navigator.serviceWorker
        .register('/firebase-messaging-sw.js', { scope: '/' })
        .then((registration) => {
          // Proactively check for SW updates on page resume
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              registration.update().catch(() => undefined);
            }
          });
        })
        .catch((err) => {
          console.warn('[PWA] Service Worker registration skipped:', err);
        });
    };

    if (document.readyState === 'complete') {
      registerSw();
    } else {
      window.addEventListener('load', registerSw, { once: true });
    }
  }
}

/**
 * Updates theme-color, iOS Home Screen title, and per-store Web App Manifest
 * so shoppers installing a specific merchant's store get that store's branding & start_url.
 */
export function syncDynamicPwaManifest(options: DynamicManifestOptions): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const isStorefront = options.mode === 'storefront' && Boolean(options.storeSlug);
  const themeColor = options.themeColor?.trim() || '#0B253F';
  const appTitle = isStorefront
    ? (options.storeName?.trim() || 'QuickStore').slice(0, 30)
    : 'QuickStore';

  // Update theme-color meta tag
  let themeMeta = document.querySelector('meta[name="theme-color"]');
  if (!themeMeta) {
    themeMeta = document.createElement('meta');
    themeMeta.setAttribute('name', 'theme-color');
    document.head.appendChild(themeMeta);
  }
  themeMeta.setAttribute('content', themeColor);

  // Update Apple Home Screen title
  let appleTitleMeta = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (!appleTitleMeta) {
    appleTitleMeta = document.createElement('meta');
    appleTitleMeta.setAttribute('name', 'apple-mobile-web-app-title');
    document.head.appendChild(appleTitleMeta);
  }
  appleTitleMeta.setAttribute('content', appTitle);

  // Update manifest link
  let manifestLink = document.querySelector('link[rel="manifest"]') as HTMLLinkElement | null;
  if (!manifestLink) {
    manifestLink = document.createElement('link');
    manifestLink.setAttribute('rel', 'manifest');
    document.head.appendChild(manifestLink);
  }

  if (!isStorefront) {
    if (manifestLink.getAttribute('href') !== '/manifest.json') {
      manifestLink.setAttribute('href', '/manifest.json');
    }
    return;
  }

  const origin = window.location.origin;
  const slug = options.storeSlug!;
  const startUrl = options.customDomain
    ? `${origin}/`
    : `${origin}/?store=${encodeURIComponent(slug)}`;

  const storeManifest = {
    id: startUrl,
    name: options.storeName?.trim() || 'Quick E-Commerce',
    short_name: appTitle.slice(0, 14),
    description: `تطبيق متجر ${options.storeName?.trim() || ''} للتسوق السريع وتتبع الطلبات.`,
    lang: 'ar',
    dir: 'rtl',
    start_url: startUrl,
    scope: `${origin}/`,
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'portrait-primary',
    background_color: '#F8FAFC',
    theme_color: themeColor,
    icons: [
      { src: `${origin}/icons/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `${origin}/icons/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: `${origin}/icons/icon-maskable-192.png`, sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: `${origin}/icons/icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };

  const encoded = `data:application/manifest+json;charset=utf-8,${encodeURIComponent(
    JSON.stringify(storeManifest)
  )}`;
  manifestLink.setAttribute('href', encoded);
}
