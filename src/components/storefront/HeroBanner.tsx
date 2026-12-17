import React from 'react';
import { StoreSettings } from '../../types/store';
import { toWhatsAppNumber } from '../../utils/digits';
import { MessageCircle, ArrowDown, ShieldCheck, Truck, CreditCard } from 'lucide-react';

interface HeroBannerProps {
  settings: StoreSettings;
  onExploreClick: () => void;
  onOpenBrandStudio?: () => void;
  onOpenTracker?: () => void;
  isMerchantLoggedIn?: boolean;
}

export const HeroBanner: React.FC<HeroBannerProps> = ({
  settings,
  onExploreClick,
}) => {
  const brand = settings.brandTheme || {
    primaryColor: '#0F172A',
    accentColor: '#2563EB',
    secondaryAccentColor: '#2563EB',
    highlightColor: '#86EFAC',
    backgroundColor: '#F8FAFC',
    neutralColor: '#E2E8F0',
    textColor: '#0F172A',
  };

  const cleanWhatsapp = toWhatsAppNumber(settings.whatsappNumber);
  const heroTitle = settings.heroTitle || settings.storeName;
  const heroSubtitle = settings.heroSubtitle || settings.tagline;
  const eyebrowSubtitle = settings.storeSubtitle && settings.storeSubtitle !== heroSubtitle ? settings.storeSubtitle : '';

  const configuredMethods = Array.isArray(settings.paymentMethods) ? settings.paymentMethods : [];
  const hasOnlineCards =
    settings.enableOnlinePayments !== false &&
    configuredMethods.some(
      (m) =>
        m.includes('مدى') ||
        m.includes('بطاق') ||
        m.includes('فيزا') ||
        m.includes('Apple') ||
        m.toLowerCase().includes('card')
    );
  const hasBankMethod = configuredMethods.some(
    (m) => m.includes('بنكي') || m.includes('تحويل') || m.toLowerCase().includes('bank')
  );
  const hasCodMethod = configuredMethods.some(
    (m) => m.includes('الاستلام') || m.toLowerCase().includes('cod') || m.toLowerCase().includes('cash')
  );
  const paymentTrustLabels: string[] = [
    ...(hasOnlineCards ? ['مدى و Apple Pay'] : []),
    ...(hasBankMethod ? ['التحويل البنكي'] : []),
    ...(hasCodMethod ? ['الدفع عند الاستلام'] : []),
  ];
  const paymentTrustText =
    paymentTrustLabels.length > 0 ? paymentTrustLabels.join(' · ') : 'طرق دفع مرنة وآمنة';

  return (
    <section
      className="relative overflow-hidden rounded-2xl sm:rounded-3xl p-5 sm:p-8 mb-5 border w-full"
      style={{
        backgroundColor: '#FFFFFF',
        borderColor: brand.neutralColor,
      }}
    >
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div className="space-y-3 max-w-2xl text-right">
          {eyebrowSubtitle && (
            <p className="text-xs font-bold tracking-wide" style={{ color: brand.accentColor }}>
              {eyebrowSubtitle}
            </p>
          )}

          <h2
            className="text-xl sm:text-3xl font-black tracking-tight leading-snug [text-wrap:balance]"
            style={{ color: brand.primaryColor }}
          >
            {heroTitle}
          </h2>

          {heroSubtitle && heroSubtitle !== heroTitle && (
            <p className="text-xs sm:text-sm leading-relaxed text-slate-600 max-w-xl">
              {heroSubtitle}
            </p>
          )}

          {/* Unboxed Trust Metadata Strip */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-slate-600 font-medium">
            <span className="flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-slate-400" />
              <span>{paymentTrustText}</span>
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-slate-300">·</span>
            <span className="flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-slate-400" />
              <span>
                {settings.freeShippingThreshold > 0
                  ? `شحن مجاني فوق ${settings.freeShippingThreshold} ${settings.currency}`
                  : settings.deliveryEstimationDays || 'توصيل سريع لكافة المدن'}
              </span>
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-slate-300">·</span>
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>فوترة إلكترونية معتمدة</span>
            </span>
          </div>
        </div>

        {/* Clean Action Group */}
        <div className="flex flex-row md:flex-col items-stretch sm:items-center md:items-stretch gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onExploreClick}
            className="flex-1 md:flex-none min-h-[44px] px-6 py-3 text-white rounded-xl text-xs sm:text-sm font-bold shadow-xs transition-opacity hover:opacity-95 active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer"
            style={{ backgroundColor: brand.accentColor }}
          >
            <span>تصفح المنتجات</span>
            <ArrowDown className="w-4 h-4" />
          </button>

          {cleanWhatsapp && (
            <a
              href={`https://wa.me/${cleanWhatsapp}`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-5 py-3 rounded-xl text-xs sm:text-sm font-bold border bg-slate-50 hover:bg-slate-100 text-slate-800 transition-colors flex items-center justify-center gap-2"
              style={{ borderColor: brand.neutralColor }}
            >
              <MessageCircle className="w-4 h-4 text-emerald-600" />
              <span>تواصل واتساب</span>
            </a>
          )}
        </div>
      </div>
    </section>
  );
};
