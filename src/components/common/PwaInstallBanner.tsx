import React, { useEffect, useState } from 'react';
import { Download, Share, PlusSquare, X, Smartphone, CheckCircle2, ExternalLink } from 'lucide-react';
import {
  getPwaState,
  subscribePwaState,
  triggerNativePwaInstall,
  dismissPwaInstallBanner,
  PwaState,
} from '../../utils/pwaManager';
import { isNativePlatform } from '../../utils/capacitor';

interface PwaInstallBannerProps {
  /** Display name for the app or active merchant store */
  appName?: string;
  /** Optional store logo URL; falls back to platform PWA icon */
  iconUrl?: string;
  /** Brand primary/accent color for the CTA button */
  accentColor?: string;
  /** Raise banner above MobileBottomNav when on storefront */
  hasBottomNav?: boolean;
  /** Temporarily hide when checkout/cart/modals are open */
  hidden?: boolean;
}

export const PwaInstallBanner: React.FC<PwaInstallBannerProps> = ({
  appName = 'QuickStore',
  iconUrl,
  accentColor = '#0B253F',
  hasBottomNav = false,
  hidden = false,
}) => {
  const [pwa, setPwa] = useState<PwaState>(() => getPwaState());
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [delayReady, setDelayReady] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribePwaState(() => {
      setPwa(getPwaState());
    });
    // Slight delay so the first paint and main content stay completely unobstructed
    const timer = window.setTimeout(() => setDelayReady(true), 2200);
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
    };
  }, []);

  // Allow any button in the app to open the install prompt on demand
  useEffect(() => {
    const handleManualOpen = () => {
      const current = getPwaState();
      if (current.canPromptInstall) {
        void triggerNativePwaInstall();
      } else if (current.isIos && !current.isStandalone) {
        setShowIosGuide(true);
      }
    };
    window.addEventListener('quick-ecommerce-open-pwa-install', handleManualOpen);
    return () => {
      window.removeEventListener('quick-ecommerce-open-pwa-install', handleManualOpen);
    };
  }, []);

  // Never render inside native Capacitor, already-installed PWAs, or while modals are open
  if (isNativePlatform() || pwa.isStandalone || hidden) {
    return null;
  }

  // Brief celebratory confirmation right after installation succeeds
  if (pwa.justInstalled) {
    return (
      <div
        dir="rtl"
        className={`fixed inset-x-3 sm:inset-x-auto sm:end-5 z-40 sm:max-w-sm ${
          hasBottomNav ? 'bottom-[72px] sm:bottom-5' : 'bottom-4 sm:bottom-5'
        }`}
      >
        <div className="flex items-center gap-3 rounded-2xl bg-emerald-600 text-white px-4 py-3 shadow-xl border border-emerald-400/40 animate-in fade-in slide-in-from-bottom-5">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <div className="text-xs sm:text-sm font-bold leading-snug">
            تم تثبيت تطبيق {appName} على جهازك بنجاح!
          </div>
        </div>
      </div>
    );
  }

  const canShowAndroidBanner = pwa.canPromptInstall;
  const canShowIosBanner = pwa.isIos && !pwa.isStandalone;

  if (!delayReady || pwa.isDismissed || (!canShowAndroidBanner && !canShowIosBanner)) {
    return null;
  }

  const resolvedIcon = iconUrl?.trim() || '/icons/icon-192.png';

  const handleInstallClick = async () => {
    if (canShowAndroidBanner) {
      await triggerNativePwaInstall();
    } else if (canShowIosBanner) {
      setShowIosGuide(true);
    }
  };

  return (
    <>
      {/* Compact Floating Install Banner */}
      <div
        dir="rtl"
        role="region"
        aria-label="تثبيت التطبيق"
        data-testid="pwa-install-banner"
        className={`fixed inset-x-3 sm:inset-x-auto sm:end-5 z-40 sm:w-[370px] ${
          hasBottomNav ? 'bottom-[72px] sm:bottom-5' : 'bottom-4 sm:bottom-5'
        }`}
      >
        <div className="flex items-center gap-3 rounded-2xl bg-white/95 backdrop-blur-md p-3 shadow-[0_12px_36px_rgba(15,23,42,0.16)] border border-slate-200/90 animate-in fade-in slide-in-from-bottom-5">
          <img
            src={resolvedIcon}
            alt={appName}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = '/icons/icon-192.png';
            }}
            className="w-11 h-11 rounded-xl object-cover shrink-0 ring-1 ring-slate-200 bg-[#0B253F]"
          />

          <div className="min-w-0 flex-1">
            <p className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
              ثبّت تطبيق {appName}
            </p>
            <p className="text-[11px] text-slate-500 leading-tight mt-0.5 line-clamp-1">
              {canShowAndroidBanner
                ? 'تصفح أسرع وإشعارات فورية بضغطة واحدة'
                : 'أضفه لشاشتك الرئيسية مجاناً كتطبيق كامل'}
            </p>
          </div>

          <button
            type="button"
            disabled={pwa.isInstalling}
            onClick={handleInstallClick}
            style={{ backgroundColor: accentColor }}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 active:scale-95 transition cursor-pointer shrink-0 disabled:opacity-60"
          >
            {canShowAndroidBanner ? (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>{pwa.isInstalling ? 'جارٍ...' : 'تثبيت'}</span>
              </>
            ) : (
              <>
                <Smartphone className="w-3.5 h-3.5" />
                <span>الطريقة</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={dismissPwaInstallBanner}
            aria-label="إغلاق إشعار التثبيت"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* iOS Step-by-Step Add to Home Screen Bottom Sheet */}
      {showIosGuide && (
        <div
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-pwa-guide-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in"
          onClick={() => setShowIosGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white p-5 pb-safe shadow-2xl border border-slate-200 animate-in slide-in-from-bottom-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={resolvedIcon}
                  alt={appName}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = '/icons/icon-192.png';
                  }}
                  className="w-11 h-11 rounded-xl object-cover ring-1 ring-slate-200 bg-[#0B253F] shrink-0"
                />
                <div className="min-w-0">
                  <h2 id="ios-pwa-guide-title" className="text-base font-extrabold text-slate-900 truncate">
                    تثبيت {appName} على الآيفون
                  </h2>
                  <p className="text-xs text-slate-500">خطوتان سريعتان بدون App Store</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                aria-label="إغلاق"
                className="p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {pwa.isInAppBrowser && (
              <div className="mb-4 flex items-start gap-2.5 rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 leading-relaxed">
                <ExternalLink className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  أنت تتصفح من داخل تطبيق آخر. اضغط على زر الخيارات واختر{' '}
                  <strong>الفتح في Safari</strong> أولاً لتظهر لك خيارات التثبيت.
                </span>
              </div>
            )}

            <ol className="space-y-3 text-sm text-slate-700">
              <li className="flex items-start gap-3 rounded-2xl bg-slate-50 border border-slate-200/80 p-3">
                <span className="flex items-center justify-center w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-extrabold shrink-0">
                  1
                </span>
                <div className="flex-1 leading-relaxed">
                  اضغط على زر{' '}
                  <strong className="inline-flex items-center gap-1 text-slate-900">
                    المشاركة <Share className="w-4 h-4 text-blue-600 inline" />
                  </strong>{' '}
                  في أسفل شاشة Safari.
                </div>
              </li>

              <li className="flex items-start gap-3 rounded-2xl bg-slate-50 border border-slate-200/80 p-3">
                <span className="flex items-center justify-center w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-extrabold shrink-0">
                  2
                </span>
                <div className="flex-1 leading-relaxed">
                  مرّر للأسفل واضغط على{' '}
                  <strong className="inline-flex items-center gap-1 text-slate-900">
                    إضافة إلى الشاشة الرئيسية <PlusSquare className="w-4 h-4 text-slate-700 inline" />
                  </strong>{' '}
                  <span className="text-xs text-slate-500">(Add to Home Screen)</span>.
                </div>
              </li>

              <li className="flex items-start gap-3 rounded-2xl bg-slate-50 border border-slate-200/80 p-3">
                <span className="flex items-center justify-center w-7 h-7 rounded-full bg-emerald-600 text-white text-xs font-extrabold shrink-0">
                  3
                </span>
                <div className="flex-1 leading-relaxed">
                  اضغط <strong className="text-slate-900">إضافة (Add)</strong> في أعلى الشاشة ليظهر
                  التطبيق مباشرة على جهازك.
                </div>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              style={{ backgroundColor: accentColor }}
              className="mt-5 w-full rounded-xl py-3 text-sm font-bold text-white shadow-sm hover:opacity-95 active:scale-[0.99] transition cursor-pointer"
            >
              فهمت، حسناً
            </button>
          </div>
        </div>
      )}
    </>
  );
};
