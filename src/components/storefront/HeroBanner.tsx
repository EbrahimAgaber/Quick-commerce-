import React from 'react';
import { StoreSettings } from '../../types/store';
import { toWhatsAppNumber } from '../../utils/digits';
import { Sparkles, MessageCircle, ArrowDown } from 'lucide-react';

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
  onOpenBrandStudio,
  onOpenTracker,
  isMerchantLoggedIn = false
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

  return (
    <div
      className="relative overflow-hidden rounded-2xl sm:rounded-3xl px-5 py-6 sm:px-8 sm:py-9 mb-5 border transition-all duration-300 w-full"
      style={{
        backgroundColor: '#FFFFFF',
        borderColor: brand.neutralColor,
        boxShadow: '0 4px 24px rgba(15,23,42,0.04)',
      }}
    >
      {/* Subtle Brand Ambient Glow */}
      <div
        className="absolute -top-20 -end-20 w-56 h-56 rounded-full blur-3xl opacity-10 pointer-events-none"
        style={{ backgroundColor: brand.accentColor }}
      />
      <div
        className="absolute -bottom-24 -start-16 w-48 h-48 rounded-full blur-3xl opacity-[0.07] pointer-events-none"
        style={{ backgroundColor: brand.primaryColor }}
      />

      <div className="relative max-w-2xl mx-auto text-center space-y-3 sm:space-y-3.5">
        {/* Eyebrow Subtitle */}
        {eyebrowSubtitle && (
          <div className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-500">
            <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: brand.accentColor }} />
            <span>{eyebrowSubtitle}</span>
          </div>
        )}

        {/* Hero Title */}
        <h2
          className="text-xl sm:text-3xl font-black tracking-tight leading-snug break-words"
          style={{ color: brand.primaryColor }}
        >
          {heroTitle}
        </h2>

        {/* Hero Subtitle */}
        {heroSubtitle && heroSubtitle !== heroTitle && (
          <p className="text-xs sm:text-sm max-w-xl mx-auto leading-relaxed text-slate-600 break-words font-medium">
            {heroSubtitle}
          </p>
        )}

        {/* Trust Strip */}
        <div className="flex items-center justify-center flex-wrap gap-x-2.5 gap-y-1 text-[11px] sm:text-xs text-slate-500 pt-0.5">
          <span>دفع آمن مدى وأبل باي</span>
          <span aria-hidden="true" className="text-slate-300">•</span>
          <span>توصيل لكافة مدن المملكة</span>
          <span aria-hidden="true" className="text-slate-300">•</span>
          <span>فوترة إلكترونية معتمدة</span>
        </div>

        {/* Action CTAs */}
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={onExploreClick}
            className="min-h-[44px] px-6 py-2.5 text-white rounded-xl text-xs sm:text-sm font-bold shadow-sm hover:opacity-95 transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
            style={{ backgroundColor: brand.accentColor }}
          >
            <span>استكشاف المنتجات</span>
            <ArrowDown className="w-4 h-4" />
          </button>

          {cleanWhatsapp && (
            <a
              href={`https://wa.me/${cleanWhatsapp}`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold border bg-white hover:bg-slate-50 text-emerald-800 transition-colors flex items-center justify-center gap-2 active:scale-95"
              style={{ borderColor: brand.neutralColor }}
            >
              <MessageCircle className="w-4 h-4 text-emerald-600" />
              <span>استفسار واتساب</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
