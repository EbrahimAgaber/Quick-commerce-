import React from 'react';
import { StoreSettings, MerchantUser } from '../../types/store';
import { MessageCircle, ExternalLink, Sparkles, Mail, Phone, ShieldCheck, Building2, FileCheck2, Truck } from 'lucide-react';
import { isValidSafeUrl, isPlatformSuperOwner } from '../../utils/security';
import { toWhatsAppNumber } from '../../utils/digits';
import { getZatcaComplianceType } from '../../utils/zatca';

interface FooterProps {
  settings: StoreSettings;
  onOpenPolicies: () => void;
  onOpenTracker: () => void;
  onOpenBrandStudio?: () => void;
  onOpenCaptainPortal?: () => void;
  currentUser?: MerchantUser | null;
  onOpenPlatformOwnerPortal?: (mode?: 'list' | 'create') => void;
  isStoreOwner?: boolean;
}

export const Footer: React.FC<FooterProps> = ({ 
  settings, 
  onOpenPolicies, 
  onOpenTracker, 
  onOpenBrandStudio,
  currentUser,
  onOpenPlatformOwnerPortal,
  isStoreOwner = false
}) => {
  const brand = settings.brandTheme || {
    primaryColor: '#0F172A',
    accentColor: '#2563EB',
    highlightColor: '#86EFAC',
    backgroundColor: '#F8FAFC',
    neutralColor: '#E2E8F0',
    textColor: '#0F172A',
  };

  const complianceType = getZatcaComplianceType(settings);

  const cleanWhatsapp = toWhatsAppNumber(settings.whatsappNumber);
  const displayPhone = settings.supportPhone || (cleanWhatsapp ? `+${cleanWhatsapp}` : '');

  const cleanInstagram = (settings.instagramHandle || '').trim().replace(/^@/, '');
  const cleanTiktok = (settings.tiktokHandle || '').trim().replace(/^@/, '');
  const configuredVatNumber = (settings.vatNumber || '').trim();
  const hasRegisteredBusinessId = Boolean(
    settings.commercialRegister?.trim() || settings.freelanceCertificate?.trim()
  );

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
  const paymentBadges: string[] = [
    ...(hasOnlineCards ? ['مدى mada', 'Apple Pay', 'VISA', 'Mastercard'] : []),
    ...(hasBankMethod ? ['تحويل بنكي'] : []),
    ...(hasCodMethod ? ['الدفع عند الاستلام'] : []),
  ];

  return (
    <footer
      className="mt-16 text-white transition-colors pb-20 sm:pb-0"
      style={{ backgroundColor: brand.primaryColor }}
    >
      {/* 3 Core Trust Highlights Strip */}
      <div className="border-b border-white/10 bg-black/15">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-white/10 gap-3 sm:gap-0">
            <div className="flex items-center justify-start gap-3 py-2 sm:py-1 sm:px-4 first:sm:ps-0">
              <div className="w-10 h-10 rounded-xl bg-white/10 text-blue-300 flex items-center justify-center shrink-0 border border-white/10">
                <Truck className="w-5 h-5" />
              </div>
              <div className="text-start">
                <h4 className="text-xs sm:text-sm font-bold text-white leading-tight">
                  شحن سريع ومباشر
                </h4>
                <p className="text-[11px] text-slate-300 mt-0.5">توصيل آمن لجميع المدن خلال 1-3 أيام عمل</p>
              </div>
            </div>

            <div className="flex items-center justify-start gap-3 py-2 sm:py-1 sm:px-4">
              <div className="w-10 h-10 rounded-xl bg-white/10 text-emerald-300 flex items-center justify-center shrink-0 border border-white/10">
                <MessageCircle className="w-5 h-5" />
              </div>
              <div className="text-start">
                <h4 className="text-xs sm:text-sm font-bold text-white leading-tight">
                  طلب فوري عبر الواتساب
                </h4>
                <p className="text-[11px] text-slate-300 mt-0.5">إرسال الفاتورة وتفاصيل الطلب بنقرة واحدة</p>
              </div>
            </div>

            <div className="flex items-center justify-start gap-3 py-2 sm:py-1 sm:px-4">
              <div className="w-10 h-10 rounded-xl bg-white/10 text-amber-300 flex items-center justify-center shrink-0 border border-white/10">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="text-start">
                <h4 className="text-xs sm:text-sm font-bold text-white leading-tight">
                  ضمان ذهبي 100%
                </h4>
                <p className="text-[11px] text-slate-300 mt-0.5">استبدال واسترجاع مرن وحماية تامة للطلب</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          {/* Brand Col */}
          <div className="space-y-3 md:col-span-2">
            <div className="flex items-center gap-3">
              {settings.logoUrl ? (
                <img
                  src={settings.logoUrl}
                  alt={settings.storeName}
                  className="w-10 h-10 rounded-xl object-contain p-1 border border-white/20 bg-white shrink-0"
                />
              ) : (
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-white text-base shadow-sm border border-white/20 shrink-0"
                  style={{ backgroundColor: brand.accentColor }}
                >
                  {settings.logoLetter || settings.storeName?.charAt(0) || 'S'}
                </div>
              )}
              <div>
                <h3 className="text-base font-bold text-white tracking-tight">{settings.storeName}</h3>
                {settings.storeSubtitle && (
                  <p className="text-xs text-slate-300">{settings.storeSubtitle}</p>
                )}
              </div>
            </div>

            {settings.tagline && (
              <p className="text-xs text-slate-300 max-w-sm leading-relaxed">
                {settings.tagline}
              </p>
            )}

            <div className="text-xs text-slate-300 pt-1 space-y-1.5">
              {displayPhone && (
                <div className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span dir="ltr" className="font-mono">{displayPhone}</span>
                </div>
              )}
              {settings.supportEmail && (
                <div className="flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{settings.supportEmail}</span>
                </div>
              )}
              {(cleanInstagram || cleanTiktok) && (
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {cleanInstagram && (
                    <a
                      href={`https://instagram.com/${cleanInstagram}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-medium transition-colors"
                      dir="ltr"
                    >
                      Instagram: @{cleanInstagram}
                    </a>
                  )}
                  {cleanTiktok && (
                    <a
                      href={`https://tiktok.com/@${cleanTiktok}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-medium transition-colors"
                      dir="ltr"
                    >
                      TikTok: @{cleanTiktok}
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Quick Links */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-white tracking-wide">روابط المتجر</h4>
            <ul className="space-y-2.5 text-xs">
              <li>
                <button
                  type="button"
                  onClick={onOpenTracker}
                  className="text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  تتبع حالة الطلب والشحنة
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenPolicies}
                  className="text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  السياسات والشحن والضمان
                </button>
              </li>
              {isStoreOwner && onOpenBrandStudio && (
                <li>
                  <button
                    type="button"
                    onClick={onOpenBrandStudio}
                    className="text-slate-300 hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>تخصيص الهوية والألوان</span>
                    <Sparkles className="w-3 h-3 text-amber-400" />
                  </button>
                </li>
              )}
              {isPlatformSuperOwner(currentUser) && onOpenPlatformOwnerPortal && (
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenPlatformOwnerPortal('list')}
                    className="text-amber-300 hover:text-amber-200 font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>إدارة وتسجيل الكباتن (المالك)</span>
                  </button>
                </li>
              )}
              {settings.websiteUrl && isValidSafeUrl(settings.websiteUrl) && (
                <li>
                  <a
                    href={settings.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-slate-300 hover:text-white transition-colors flex items-center gap-1.5"
                  >
                    <span>الموقع الرسمي</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </li>
              )}
            </ul>
          </div>

          {/* Customer Service & WhatsApp */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-white tracking-wide">خدمة العملاء</h4>
            <p className="text-xs text-slate-300 leading-relaxed">
              لأي استفسار أو متابعة خاصة لطلبك، يسعدنا تواصلك المباشر معنا:
            </p>
            {cleanWhatsapp && (
              <a
                href={`https://wa.me/${cleanWhatsapp}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition-colors shadow-xs"
              >
                <MessageCircle className="w-4 h-4" />
                <span>محادثة واتساب مباشرة</span>
              </a>
            )}
          </div>
        </div>

        {/* Saudi E-Commerce Regulatory & Legal Disclosure Banner */}
        <div className="mt-8 pt-6 border-t border-white/10 text-xs text-slate-300 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
              {settings.commercialRegister && (
                <div className="flex items-center gap-1.5 bg-white/10 border border-white/10 px-2.5 py-1.5 rounded-xl">
                  <Building2 className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                  <span>سجل تجاري: <strong className="font-mono">{settings.commercialRegister}</strong></span>
                </div>
              )}
              {settings.freelanceCertificate && (
                <div className="flex items-center gap-1.5 bg-white/10 border border-white/10 px-2.5 py-1.5 rounded-xl">
                  <FileCheck2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>وثيقة عمل حر: <strong className="font-mono">{settings.freelanceCertificate}</strong></span>
                </div>
              )}
              {complianceType === 'non_registered' ? (
                <div className="flex items-center gap-1.5 bg-amber-500/15 text-amber-200 border border-amber-400/25 px-2.5 py-1.5 rounded-xl">
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>منشأة غير مسجلة في ضريبة القيمة المضافة</span>
                </div>
              ) : configuredVatNumber ? (
                <div className="flex flex-wrap items-center gap-1.5 bg-white/10 border border-white/10 px-2.5 py-1.5 rounded-xl">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>الرقم الضريبي: <strong className="font-mono">{configuredVatNumber}</strong></span>
                  <span className="text-emerald-300 text-[10px]">(شامل ضريبة القيمة المضافة 15%)</span>
                </div>
              ) : null}
              {hasRegisteredBusinessId && (
                <div className="flex items-center gap-1.5 text-slate-400 text-[11px]">
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span>موثق بالمركز السعودي للأعمال (SBC)</span>
                </div>
              )}
            </div>

            {/* Payment Trust Badges */}
            {paymentBadges.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] text-slate-400 me-1">طرق الدفع المعتمدة:</span>
                {paymentBadges.map((method) => (
                  <span
                    key={method}
                    className="bg-white/10 border border-white/10 px-2.5 py-1 rounded-lg text-[10px] font-bold text-white tracking-wide"
                  >
                    {method}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Credits */}
        <div className="mt-6 pt-4 border-t border-white/10 text-[11px] text-slate-400 flex flex-col sm:flex-row items-center justify-between gap-2">
          <p>© {new Date().getFullYear()} {settings.storeName}. كافة الحقوق محفوظة.</p>
          <span className="text-slate-400/80">يعمل بواسطة منصة Quick E-Commerce</span>
        </div>
      </div>
    </footer>
  );
};
