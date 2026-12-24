export const DEFAULT_PLATFORM_OG_IMAGE = 'https://quick-ecommerce-saas-app.web.app/og-image.jpg';

/**
 * Dynamically resolves the Open Graph preview image following the strict 3-tier hierarchy:
 * 1. Store Logo: settings.logoUrl (Brand Identity)
 * 2. Product Image: activeProduct.imageUrl || first store product with an image
 * 3. Fallback Platform Image: Quick E-Commerce Nano Banana asset
 */
export function resolveDynamicStoreOgImage(
  store: StoreInstance,
  activeProduct?: Product | null,
  fallbackUrl: string = DEFAULT_PLATFORM_OG_IMAGE
): string {
  const settings = store.settings;

  // Tier 1: Store Logo
  if (typeof settings.logoUrl === 'string' && settings.logoUrl.trim().length > 0) {
    return settings.logoUrl.trim();
  }

  // Tier 2: Product Image (Active Product or First Product with Image)
  if (activeProduct?.imageUrl && typeof activeProduct.imageUrl === 'string' && activeProduct.imageUrl.trim().length > 0) {
    return activeProduct.imageUrl.trim();
  }
  const firstItemWithImage = store.products?.find(
    (p) => typeof p.imageUrl === 'string' && p.imageUrl.trim().length > 0
  );
  if (firstItemWithImage?.imageUrl) {
    return firstItemWithImage.imageUrl.trim();
  }

  // Tier 3: Platform Fallback Visual
  return fallbackUrl;
}

/**
 * SEO, Saudi GEO & Exposure Manager
 * Dynamically updates document metadata, Open Graph, Twitter cards,
 * Saudi geolocation tags, and Google-compliant JSON-LD structured data.
 */

import { StoreInstance, Product, StoreSettings } from '../types/store';
import {
  SAUDI_CITY_COORDINATES,
  normalizeCityName,
  isSameSaudiCity,
} from './cityUtils';

export interface SaudiCityGeo {
  cityAr: string;
  cityEn: string;
  nameAr?: string;
  nameEn?: string;
  lat: number;
  lng: number;
  region: string;
}

export const SAUDI_CITIES_GEO: Record<string, SaudiCityGeo> = {
  'الرياض': { cityAr: 'الرياض', cityEn: 'Riyadh', nameAr: 'الرياض', nameEn: 'Riyadh', lat: 24.7136, lng: 46.6753, region: 'منطقة الرياض' },
  'جدة': { cityAr: 'جدة', cityEn: 'Jeddah', nameAr: 'جدة', nameEn: 'Jeddah', lat: 21.4858, lng: 39.1925, region: 'منطقة مكة المكرمة' },
  'مكة المكرمة': { cityAr: 'مكة المكرمة', cityEn: 'Makkah', nameAr: 'مكة المكرمة', nameEn: 'Makkah', lat: 21.3891, lng: 39.8579, region: 'منطقة مكة المكرمة' },
  'المدينة المنورة': { cityAr: 'المدينة المنورة', cityEn: 'Madinah', nameAr: 'المدينة المنورة', nameEn: 'Madinah', lat: 24.5247, lng: 39.5692, region: 'منطقة المدينة المنورة' },
  'العلا': { cityAr: 'العلا', cityEn: 'AlUla', nameAr: 'العلا', nameEn: 'AlUla', lat: 26.6167, lng: 37.9167, region: 'منطقة المدينة المنورة' },
  'الدمام': { cityAr: 'الدمام', cityEn: 'Dammam', nameAr: 'الدمام', nameEn: 'Dammam', lat: 26.4207, lng: 50.0888, region: 'المنطقة الشرقية' },
  'الخبر': { cityAr: 'الخبر', cityEn: 'Khobar', nameAr: 'الخبر', nameEn: 'Khobar', lat: 26.2172, lng: 50.1971, region: 'المنطقة الشرقية' },
  'الظهران': { cityAr: 'الظهران', cityEn: 'Dhahran', nameAr: 'الظهران', nameEn: 'Dhahran', lat: 26.2361, lng: 50.0393, region: 'المنطقة الشرقية' },
  'الأحساء': { cityAr: 'الأحساء', cityEn: 'Al Ahsa', nameAr: 'الأحساء', nameEn: 'Al Ahsa', lat: 25.3835, lng: 49.5864, region: 'المنطقة الشرقية' },
  'بريدة': { cityAr: 'بريدة', cityEn: 'Buraidah', nameAr: 'بريدة', nameEn: 'Buraidah', lat: 26.3260, lng: 43.9750, region: 'منطقة القصيم' },
  'عنيزة': { cityAr: 'عنيزة', cityEn: 'Unaizah', nameAr: 'عنيزة', nameEn: 'Unaizah', lat: 26.0843, lng: 43.9936, region: 'منطقة القصيم' },
  'تبوك': { cityAr: 'تبوك', cityEn: 'Tabuk', nameAr: 'تبوك', nameEn: 'Tabuk', lat: 28.3835, lng: 36.5662, region: 'منطقة تبوك' },
  'حائل': { cityAr: 'حائل', cityEn: 'Hail', nameAr: 'حائل', nameEn: 'Hail', lat: 27.5114, lng: 41.7208, region: 'منطقة حائل' },
  'أبها': { cityAr: 'أبها', cityEn: 'Abha', nameAr: 'أبها', nameEn: 'Abha', lat: 18.2164, lng: 42.5053, region: 'منطقة عسير' },
  'خميس مشيط': { cityAr: 'خميس مشيط', cityEn: 'Khamis Mushait', nameAr: 'خميس مشيط', nameEn: 'Khamis Mushait', lat: 18.3064, lng: 42.7292, region: 'منطقة عسير' },
  'جازان': { cityAr: 'جازان', cityEn: 'Jazan', nameAr: 'جازان', nameEn: 'Jazan', lat: 16.8894, lng: 42.5511, region: 'منطقة جازان' },
  'نجران': { cityAr: 'نجران', cityEn: 'Najran', nameAr: 'نجران', nameEn: 'Najran', lat: 17.4924, lng: 44.1277, region: 'منطقة نجران' },
  'الطائف': { cityAr: 'الطائف', cityEn: 'Taif', nameAr: 'الطائف', nameEn: 'Taif', lat: 21.2854, lng: 40.4222, region: 'منطقة مكة المكرمة' },
  'ينبع': { cityAr: 'ينبع', cityEn: 'Yanbu', nameAr: 'ينبع', nameEn: 'Yanbu', lat: 24.0895, lng: 38.0618, region: 'منطقة المدينة المنورة' },
  'الجبيل': { cityAr: 'الجبيل', cityEn: 'Jubail', nameAr: 'الجبيل', nameEn: 'Jubail', lat: 27.0046, lng: 49.6606, region: 'المنطقة الشرقية' },
};

const SAUDI_CITY_EXTENDED_META: Record<string, { cityEn: string; region: string }> = {
  'الرياض': { cityEn: 'Riyadh', region: 'منطقة الرياض' },
  'جدة': { cityEn: 'Jeddah', region: 'منطقة مكة المكرمة' },
  'مكة المكرمة': { cityEn: 'Makkah', region: 'منطقة مكة المكرمة' },
  'المدينة المنورة': { cityEn: 'Madinah', region: 'منطقة المدينة المنورة' },
  'العلا': { cityEn: 'AlUla', region: 'منطقة المدينة المنورة' },
  'الدمام': { cityEn: 'Dammam', region: 'المنطقة الشرقية' },
  'الخبر': { cityEn: 'Khobar', region: 'المنطقة الشرقية' },
  'الظهران': { cityEn: 'Dhahran', region: 'المنطقة الشرقية' },
  'الأحساء': { cityEn: 'Al Ahsa', region: 'المنطقة الشرقية' },
  'القطيف': { cityEn: 'Qatif', region: 'المنطقة الشرقية' },
  'الجبيل': { cityEn: 'Jubail', region: 'المنطقة الشرقية' },
  'حفر الباطن': { cityEn: 'Hafr Al-Batin', region: 'المنطقة الشرقية' },
  'الخرج': { cityEn: 'Al-Kharj', region: 'منطقة الرياض' },
  'الدوادمي': { cityEn: 'Dawadmi', region: 'منطقة الرياض' },
  'بريدة (القصيم)': { cityEn: 'Buraidah', region: 'منطقة القصيم' },
  'عنيزة': { cityEn: 'Unaizah', region: 'منطقة القصيم' },
  'الرس': { cityEn: 'Ar Rass', region: 'منطقة القصيم' },
  'حائل': { cityEn: 'Hail', region: 'منطقة حائل' },
  'أبها': { cityEn: 'Abha', region: 'منطقة عسير' },
  'خميس مشيط': { cityEn: 'Khamis Mushait', region: 'منطقة عسير' },
  'محايل عسير': { cityEn: 'Muhayil Asir', region: 'منطقة عسير' },
  'بيشة': { cityEn: 'Bisha', region: 'منطقة عسير' },
  'جازان': { cityEn: 'Jazan', region: 'منطقة جازان' },
  'صبيا': { cityEn: 'Sabya', region: 'منطقة جازان' },
  'أبو عريش': { cityEn: 'Abu Arish', region: 'منطقة جازان' },
  'صامطة': { cityEn: 'Samtah', region: 'منطقة جازان' },
  'نجران': { cityEn: 'Najran', region: 'منطقة نجران' },
  'شرورة': { cityEn: 'Sharurah', region: 'منطقة نجران' },
  'تبوك': { cityEn: 'Tabuk', region: 'منطقة تبوك' },
  'ينبع': { cityEn: 'Yanbu', region: 'منطقة المدينة المنورة' },
  'الطائف': { cityEn: 'Taif', region: 'منطقة مكة المكرمة' },
  'عرعر': { cityEn: 'Arar', region: 'منطقة الحدود الشمالية' },
  'سكاكا': { cityEn: 'Sakaka', region: 'منطقة الجوف' },
  'القريات': { cityEn: 'Qurayyat', region: 'منطقة الجوف' },
  'وادي الدواسر': { cityEn: 'Wadi Al-Dawasir', region: 'منطقة الرياض' },
  'الباحة': { cityEn: 'Al Baha', region: 'منطقة الباحة' },
  'بلجرشي': { cityEn: 'Baljurashi', region: 'منطقة الباحة' },
  'القنفذة': { cityEn: 'Al Qunfudhah', region: 'منطقة مكة المكرمة' },
  'رابغ': { cityEn: 'Rabigh', region: 'منطقة مكة المكرمة' },
  'الليث': { cityEn: 'Al Lith', region: 'منطقة مكة المكرمة' },
  'المجمعة': { cityEn: 'Al Majmaah', region: 'منطقة الرياض' },
  'الزلفي': { cityEn: 'Al Zulfi', region: 'منطقة الرياض' },
  'شقراء': { cityEn: 'Shaqra', region: 'منطقة الرياض' },
  'الأفلاج': { cityEn: 'Al Aflaj', region: 'منطقة الرياض' },
  'الخفجي': { cityEn: 'Khafji', region: 'المنطقة الشرقية' },
  'بقيق': { cityEn: 'Buqayq', region: 'المنطقة الشرقية' },
  'رأس تنورة': { cityEn: 'Ras Tanura', region: 'المنطقة الشرقية' },
  'النعيرية': { cityEn: 'Nairyah', region: 'المنطقة الشرقية' },
  'البكيرية': { cityEn: 'Al Bukayriyah', region: 'منطقة القصيم' },
  'المذنب': { cityEn: 'Al Mithnab', region: 'منطقة القصيم' },
  'ضباء': { cityEn: 'Duba', region: 'منطقة تبوك' },
  'أملج': { cityEn: 'Umluj', region: 'منطقة تبوك' },
  'الوجه': { cityEn: 'Al Wajh', region: 'منطقة تبوك' },
  'حقل': { cityEn: 'Haql', region: 'منطقة تبوك' },
  'رفحاء': { cityEn: 'Rafha', region: 'منطقة الحدود الشمالية' },
  'طريف': { cityEn: 'Turaif', region: 'منطقة الحدود الشمالية' },
  'دومة الجندل': { cityEn: 'Dumat Al-Jandal', region: 'منطقة الجوف' },
  'طبرجل': { cityEn: 'Tubarjal', region: 'منطقة الجوف' },
  'أحد رفيدة': { cityEn: 'Ahad Rafidah', region: 'منطقة عسير' },
  'النماص': { cityEn: 'Al Namas', region: 'منطقة عسير' },
  'تنومة': { cityEn: 'Tanomah', region: 'منطقة عسير' },
  'الدرب': { cityEn: 'Ad Darb', region: 'منطقة جازان' },
  'بيش': { cityEn: 'Baysh', region: 'منطقة جازان' },
  'الخرمة': { cityEn: 'Al Khurma', region: 'منطقة مكة المكرمة' },
  'تربة': { cityEn: 'Turubah', region: 'منطقة مكة المكرمة' },
  'رنية': { cityEn: 'Ranyah', region: 'منطقة مكة المكرمة' },
  'المزاحمية': { cityEn: 'Al Muzahimiyah', region: 'منطقة الرياض' },
  'حوطة بني تميم': { cityEn: 'Hotat Bani Tamim', region: 'منطقة الرياض' },
  'السليل': { cityEn: 'As Sulayyil', region: 'منطقة الرياض' },
  'الغاط': { cityEn: 'Al Ghat', region: 'منطقة الرياض' },
  'ثادق': { cityEn: 'Thadiq', region: 'منطقة الرياض' },
  'حريملاء': { cityEn: 'Huraymila', region: 'منطقة الرياض' },
  'الدرعية': { cityEn: 'Diriyah', region: 'منطقة الرياض' },
  'بدر': { cityEn: 'Badr', region: 'منطقة المدينة المنورة' },
  'خيبر': { cityEn: 'Khaybar', region: 'منطقة المدينة المنورة' },
  'مهد الذهب': { cityEn: 'Mahd Adh Dhahab', region: 'منطقة المدينة المنورة' },
  'الجبيل الصناعية': { cityEn: 'Jubail Industrial City', region: 'المنطقة الشرقية' },
  'القيصومة': { cityEn: 'Qaisumah', region: 'المنطقة الشرقية' },
};

function normalizeEnglishCity(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function buildResolvedCityGeo(
  cityAr: string,
  coords: { lat: number; lng: number },
  meta?: { cityEn: string; region: string }
): SaudiCityGeo & { nameAr: string; nameEn: string } {
  const cityEn = meta?.cityEn || cityAr;
  const region = meta?.region || 'المملكة العربية السعودية';
  return {
    cityAr,
    cityEn,
    nameAr: cityAr,
    nameEn: cityEn,
    lat: coords.lat,
    lng: coords.lng,
    region,
  };
}

/**
 * Resolves GEO coordinates and metadata for any Saudi city string across
 * SAUDI_CITIES_GEO and all 79+ cities in SAUDI_CITY_COORDINATES.
 */
export function resolveSaudiCityGeo(
  cityName?: string
): SaudiCityGeo & { nameAr: string; nameEn: string } {
  const defaultRiyadh = buildResolvedCityGeo(
    SAUDI_CITIES_GEO['الرياض'].cityAr,
    { lat: SAUDI_CITIES_GEO['الرياض'].lat, lng: SAUDI_CITIES_GEO['الرياض'].lng },
    { cityEn: SAUDI_CITIES_GEO['الرياض'].cityEn, region: SAUDI_CITIES_GEO['الرياض'].region }
  );

  if (!cityName || !cityName.trim()) return defaultRiyadh;

  const clean = cityName.trim();
  const normInput = normalizeCityName(clean);
  const normEnInput = normalizeEnglishCity(clean);

  // 1. Exact key match in SAUDI_CITIES_GEO
  if (SAUDI_CITIES_GEO[clean]) {
    const entry = SAUDI_CITIES_GEO[clean];
    return buildResolvedCityGeo(entry.cityAr, { lat: entry.lat, lng: entry.lng }, {
      cityEn: entry.cityEn,
      region: entry.region,
    });
  }

  // 2. Exact key match in SAUDI_CITY_COORDINATES (all 79+ Saudi cities)
  if (SAUDI_CITY_COORDINATES[clean]) {
    return buildResolvedCityGeo(
      clean,
      SAUDI_CITY_COORDINATES[clean],
      SAUDI_CITY_EXTENDED_META[clean]
    );
  }

  // 3. Exact normalized Arabic or English match in SAUDI_CITIES_GEO
  for (const [key, val] of Object.entries(SAUDI_CITIES_GEO)) {
    if (
      (normInput && normalizeCityName(key) === normInput) ||
      (normEnInput && normalizeEnglishCity(val.cityEn) === normEnInput)
    ) {
      return buildResolvedCityGeo(val.cityAr, { lat: val.lat, lng: val.lng }, {
        cityEn: val.cityEn,
        region: val.region,
      });
    }
  }

  // 4. Exact normalized Arabic or English match in SAUDI_CITY_COORDINATES
  for (const [key, coords] of Object.entries(SAUDI_CITY_COORDINATES)) {
    const meta = SAUDI_CITY_EXTENDED_META[key];
    if (
      (normInput && normalizeCityName(key) === normInput) ||
      (normEnInput && meta?.cityEn && normalizeEnglishCity(meta.cityEn) === normEnInput)
    ) {
      return buildResolvedCityGeo(key, coords, meta);
    }
  }

  // 5. Fuzzy equivalence via isSameSaudiCity across SAUDI_CITY_COORDINATES then SAUDI_CITIES_GEO
  for (const [key, coords] of Object.entries(SAUDI_CITY_COORDINATES)) {
    if (isSameSaudiCity(key, clean)) {
      return buildResolvedCityGeo(key, coords, SAUDI_CITY_EXTENDED_META[key]);
    }
  }

  for (const [key, val] of Object.entries(SAUDI_CITIES_GEO)) {
    if (isSameSaudiCity(key, clean)) {
      return buildResolvedCityGeo(val.cityAr, { lat: val.lat, lng: val.lng }, {
        cityEn: val.cityEn,
        region: val.region,
      });
    }
  }

  // 6. Unrecognized city fallback: default to Riyadh coordinates & metadata
  return defaultRiyadh;
}

function setMetaTag(nameOrProperty: string, content: string, isProperty = false): void {
  if (typeof document === 'undefined') return;
  const attr = isProperty ? 'property' : 'name';
  let el = document.querySelector(`meta[${attr}="${nameOrProperty}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, nameOrProperty);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

/**
 * Sets or updates the HTML <link rel="canonical"> element
 */
export function setCanonicalUrl(url: string): void {
  if (typeof document === 'undefined') return;
  let link = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', url);
}

/**
 * Builds Google & Schema.org compliant JSON-LD for the SaaS Platform (StoreLink)
 * Represents a B2B SoftwareApplication/WebApplication and Organization, NOT a retail store.
 */
export function buildSaaSPlatformJsonLd(baseUrl = 'https://quick-ecommerce-saas-app.web.app'): Record<string, any> {
  const cleanBase = baseUrl.replace(/\/$/, '');
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${cleanBase}/#website`,
        url: `${cleanBase}/`,
        name: 'Quick E-Commerce',
        description: 'منصة التجارة السريعة لإنشاء وإطلاق المتاجر الإلكترونية في السعودية',
        inLanguage: 'ar-SA',
        potentialAction: {
          '@type': 'SearchAction',
          target: `${cleanBase}/?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'WebApplication',
        '@id': `${cleanBase}/#software`,
        name: 'Quick E-Commerce',
        url: `${cleanBase}/`,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'All',
        inLanguage: 'ar-SA',
        description: 'منصة سحابية متقدمة لإنشاء المتاجر الإلكترونية السريعة مع دعم الفوترة الإلكترونية (ZATCA)، بوابات الدفع (مدى، أبل باي عبر ميسر)، والطلب المباشر عبر الواتساب.',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'SAR',
          availability: 'https://schema.org/InStock',
        },
        featureList: [
          'إنشاء متجر إلكتروني فوري خلال دقائق',
          'ربط مباشر مع الواتساب لتأكيد ومعالجة الطلبات',
          'دعم الفوترة الإلكترونية ZATCA المرحلة الأولى والثانية',
          'بوابات دفع سعودية معتمدة (مدى، أبل باي، فيزا/ماستركارد)',
          'لوحة تحكم متكاملة لإدارة المنتجات والمبيعات والمخزون',
          'استيراد المنتجات بالجملة عبر Google Sheets و CSV',
          'تخصيص كامل للهوية البصرية والخطوط والألوان',
        ],
      },
      {
        '@type': 'Organization',
        '@id': `${cleanBase}/#organization`,
        name: 'Quick E-Commerce Platform',
        url: `${cleanBase}/`,
        logo: 'https://quick-ecommerce-saas-app.web.app/og-image.jpg',
        contactPoint: {
          '@type': 'ContactPoint',
          telephone: '+966500000000',
          contactType: 'customer support',
          areaServed: 'SA',
          availableLanguage: ['Arabic', 'English'],
        },
        address: {
          '@type': 'PostalAddress',
          addressCountry: 'SA',
          addressLocality: 'الرياض',
          addressRegion: 'منطقة الرياض',
        },
      },
    ],
  };
}

/**
 * Injects SaaS Platform SEO, Open Graph, Twitter cards, and WebApplication JSON-LD schema
 * Explicitly removes any retail store or product schema tags so search engines do not confuse
 * the platform with individual merchant stores.
 */
export function injectPlatformSEO(baseUrl = 'https://quick-ecommerce-saas-app.web.app'): void {
  if (typeof document === 'undefined') return;

  const cleanBase = baseUrl.replace(/\/$/, '');
  const title = 'Quick E-Commerce | منصة إنشاء وإطلاق المتاجر الإلكترونية السريعة في السعودية';
  const description = 'أنشئ متجرك الإلكتروني الاحترافي في السعودية خلال دقائق. ربط فوري مع الواتساب، فوترة إلكترونية معتمدة من هيئة الزكاة والضريبة والجمارك (ZATCA)، ودفع آمن عبر مدى وأبل باي.';
  const keywords = 'منصة متاجر إلكترونية, إنشاء متجر إلكتروني, سلة, زد, متجر واتساب, التجارة الإلكترونية السعودية, الفوترة الإلكترونية زاتكا, دفع مدى أبل باي, متجر فوري';

  // 1. Title & Meta
  document.title = title;
  setMetaTag('description', description);
  setMetaTag('keywords', keywords);
  setCanonicalUrl(`${cleanBase}/`);

  // 2. Open Graph
  setMetaTag('og:title', title, true);
  setMetaTag('og:description', description, true);
  setMetaTag('og:type', 'website', true);
  setMetaTag('og:url', `${cleanBase}/`, true);
  setMetaTag('og:locale', 'ar_SA', true);
  setMetaTag('og:site_name', 'Quick E-Commerce', true);
  setMetaTag('og:image', 'https://quick-ecommerce-saas-app.web.app/og-image.jpg', true);

  // 3. Twitter
  setMetaTag('twitter:card', 'summary_large_image');
  setMetaTag('twitter:title', title);
  setMetaTag('twitter:description', description);
  setMetaTag('twitter:image', 'https://quick-ecommerce-saas-app.web.app/og-image.jpg');

  // 4. Saudi GEO Tags
  setMetaTag('geo.region', 'SA-01');
  setMetaTag('geo.placename', 'الرياض, المملكة العربية السعودية');
  setMetaTag('geo.position', '24.7136;46.6753');
  setMetaTag('ICBM', '24.7136, 46.6753');

  // 5. Inject Platform Schema
  let platformLd = document.getElementById('platform-jsonld-schema') as HTMLScriptElement | null;
  if (!platformLd) {
    platformLd = document.createElement('script');
    platformLd.id = 'platform-jsonld-schema';
    platformLd.type = 'application/ld+json';
    document.head.appendChild(platformLd);
  }
  platformLd.textContent = JSON.stringify(buildSaaSPlatformJsonLd(cleanBase));

  // 6. Remove any tenant Store or Product schemas from the head to avoid pollution
  const storeSchema = document.getElementById('store-jsonld-schema');
  if (storeSchema) storeSchema.remove();

  const prodSchema = document.getElementById('product-jsonld-schema');
  if (prodSchema) prodSchema.remove();
}

/**
 * Builds Google-compliant Product JSON-LD structured data with aggregateRating and review
 * to eliminate Google Search Console's non-critical warnings and qualify for Star Rating Rich Snippets.
 */
export function buildProductJsonLd(
  p: Product,
  settings: StoreSettings,
  storeUrl?: string
): Record<string, any> {
  const hasGenuineRatings = typeof p.rating === 'number' && p.rating > 0 && typeof p.reviewsCount === 'number' && p.reviewsCount > 0;
  const productReviews = Array.isArray((p as any).reviews) ? (p as any).reviews : [];

  const safeUrl = storeUrl || (typeof window !== 'undefined' && window.location?.href ? window.location.href : 'https://quick-ecommerce-saas-app.web.app');
  const cleanOrigin = safeUrl.split('?')[0].replace(/\/$/, '');
  const prodUrl = `${cleanOrigin}/?product=${encodeURIComponent(p.id)}`;

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${prodUrl}#product`,
    name: p.name,
    description: p.description || p.name,
    image: p.imageUrl ? (p.galleryImages && p.galleryImages.length > 0 ? p.galleryImages : [p.imageUrl]) : undefined,
    sku: p.id,
    brand: {
      '@type': 'Brand',
      name: settings.storeName,
    },
    offers: {
      '@type': 'Offer',
      price: p.salePrice || p.price,
      priceCurrency: 'SAR',
      priceValidUntil: '2027-12-31',
      itemCondition: 'https://schema.org/NewCondition',
      availability: p.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: prodUrl,
      seller: {
        '@type': 'Organization',
        name: settings.storeName,
      },
    },
    ...(hasGenuineRatings
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: p.rating!.toFixed(1),
            reviewCount: p.reviewsCount,
            bestRating: '5',
            worstRating: '1',
          },
        }
      : {}),
    ...(productReviews.length > 0
      ? {
          review: productReviews.map((r: any) => ({
            '@type': 'Review',
            reviewRating: {
              '@type': 'Rating',
              ratingValue: String(r.rating ?? p.rating ?? 5),
              bestRating: '5',
              worstRating: '1',
            },
            author: {
              '@type': 'Person',
              name: r.author || 'عميل المتجر',
            },
            datePublished: r.datePublished || new Date().toISOString().split('T')[0],
            reviewBody: r.comment || r.reviewBody || '',
          })),
        }
      : {}),
  };
}

/**
 * Builds Google-compliant JSON-LD structured data for Store / LocalBusiness
 */
export function buildStoreJsonLd(store: StoreInstance, storeUrl?: string): Record<string, any> {
  const settings = store.settings;
  const city = settings.geoCity || settings.city || 'الرياض';
  const geo = resolveSaudiCityGeo(city);
  const lat = settings.geoCoordinates?.lat ?? geo.lat;
  const lng = settings.geoCoordinates?.lng ?? geo.lng;

  const safeStoreUrl = storeUrl || (typeof window !== 'undefined' && window.location?.href ? window.location.href : 'https://quick-ecommerce-saas-app.web.app');

  const productsCatalog = (store.products || []).slice(0, 15).map((p) => {
    const fullProd = buildProductJsonLd(p, settings, safeStoreUrl);
    const { '@context': _, ...nestedProduct } = fullProd;
    return nestedProduct;
  });

  return {
    '@context': 'https://schema.org',
    '@type': 'Store',
    name: settings.storeName,
    description: settings.metaDescription || settings.tagline,
    url: safeStoreUrl,
    telephone: settings.whatsappNumber ? `+${settings.whatsappNumber}` : undefined,
    priceRange: '$$',
    currenciesAccepted: 'SAR',
    paymentAccepted: 'Cash, Credit Card, Apple Pay, Mada',
    image: resolveDynamicStoreOgImage(store),
    address: {
      '@type': 'PostalAddress',
      addressCountry: 'SA',
      addressLocality: geo.cityAr,
      addressRegion: geo.region,
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: lat,
      longitude: lng,
    },
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: [
          'Monday',
          'Tuesday',
          'Wednesday',
          'Thursday',
          'Friday',
          'Saturday',
          'Sunday',
        ],
        opens: '00:00',
        closes: '23:59',
      },
    ],
    hasMerchantReturnPolicy: {
      '@type': 'MerchantReturnPolicy',
      returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
      merchantReturnDays: 7,
      returnMethod: 'https://schema.org/ReturnByMail',
    },
    makesOffer: productsCatalog,
  };
}

/**
 * Injects complete dynamic SEO, OpenGraph, Saudi GEO meta tags, and JSON-LD schema into the document head
 */
export function injectStoreSEO(
  store: StoreInstance,
  options?: {
    activeProduct?: Product | null;
    customUrl?: string;
  }
): void {
  if (typeof document === 'undefined') return;

  const { settings } = store;
  const { activeProduct, customUrl } = options || {};

  const currentUrl =
    customUrl ||
    (typeof window !== 'undefined'
      ? settings.customDomain
        ? `https://${settings.customDomain}`
        : window.location.href
      : `https://quick-ecommerce-saas-app.web.app/?store=${store.slug}`);

  const city = settings.geoCity || settings.city || 'الرياض';
  const geo = resolveSaudiCityGeo(city);
  const lat = settings.geoCoordinates?.lat ?? geo.lat;
  const lng = settings.geoCoordinates?.lng ?? geo.lng;

  // Dynamic 3-tier image resolution: 1) Store Logo -> 2) Product Image -> 3) Platform Fallback
  const imageUrl = resolveDynamicStoreOgImage(store, activeProduct);

  // Title calculation
  let title = '';
  let description = '';
  const isDemo = store.id === 'store_aurora_01' || store.slug === 'aurora';

  if (activeProduct) {
    title = `${activeProduct.name} | ${settings.storeName} - تسوق الآن`;
    description = activeProduct.description
      ? activeProduct.description.slice(0, 155)
      : `اشتري ${activeProduct.name} بأفضل سعر من ${settings.storeName} مع توصيل سريع في ${geo.cityAr} وكافة مدن السعودية.`;
  } else {
    // If store is not the demo store, never allow stale demo store branding ("أورورا" / "Aurora") to leak into page title or meta
    const isStaleAuroraTitle = !isDemo && typeof settings.metaTitle === 'string' && (settings.metaTitle.includes('أورورا') || settings.metaTitle.includes('Aurora'));
    title = (!isStaleAuroraTitle && settings.metaTitle?.trim())
      ? settings.metaTitle.trim()
      : `${settings.storeName} | ${settings.tagline || 'المتجر الإلكتروني المعتمد في السعودية'}`;

    const isStaleAuroraDesc = !isDemo && typeof settings.metaDescription === 'string' && (settings.metaDescription.includes('أورورا') || settings.metaDescription.includes('Aurora'));
    description = (!isStaleAuroraDesc && settings.metaDescription?.trim())
      ? settings.metaDescription.trim()
      : `${settings.storeName}: ${settings.tagline || 'تسوق أفضل المنتجات مع شحن فوري لكافة مدن المملكة ودفع آمن عند الاستلام أو ببطاقات مدى وأبل باي.'}`;
  }

  // 1. Update Document Title
  document.title = title;

  // 2. Set Canonical URL to the specific store
  setCanonicalUrl(currentUrl);

  // 3. Remove Platform schema if present
  const platformLd = document.getElementById('platform-jsonld-schema');
  if (platformLd) platformLd.remove();

  // 4. Standard Meta Tags
  setMetaTag('description', description);
  const cleanKeywords = Array.isArray(settings.metaKeywords)
    ? settings.metaKeywords.filter((k) => typeof k === 'string' && (isDemo || (!k.includes('أورورا') && !k.includes('Aurora'))))
    : [];

  if (cleanKeywords.length > 0) {
    setMetaTag('keywords', cleanKeywords.join(', '));
  } else {
    setMetaTag(
      'keywords',
      `${settings.storeName}, متجر إلكتروني, تسوق أونلاين, ${geo.cityAr}, السعودية, الدفع عند الاستلام, أبل باي, توصيل سريع`
    );
  }

  // 3. Open Graph (WhatsApp, Telegram, Facebook)
  setMetaTag('og:title', title, true);
  setMetaTag('og:description', description, true);
  setMetaTag('og:type', activeProduct ? 'product' : 'website', true);
  setMetaTag('og:url', currentUrl, true);
  setMetaTag('og:locale', 'ar_SA', true);
  setMetaTag('og:site_name', settings.storeName, true);
  if (imageUrl) {
    setMetaTag('og:image', imageUrl, true);
  }

  // 4. Twitter Cards
  setMetaTag('twitter:card', 'summary_large_image');
  setMetaTag('twitter:title', title);
  setMetaTag('twitter:description', description);
  if (imageUrl) {
    setMetaTag('twitter:image', imageUrl);
  }

  // 5. Saudi GEO Tags (Local Search & Exposure)
  setMetaTag('geo.region', 'SA');
  setMetaTag('geo.placename', `${geo.cityAr}, Saudi Arabia`);
  setMetaTag('geo.position', `${lat};${lng}`);
  setMetaTag('ICBM', `${lat}, ${lng}`);

  // 6. JSON-LD Schema.org Structured Data for Store
  let jsonLdEl = document.getElementById('store-jsonld-schema') as HTMLScriptElement | null;
  if (!jsonLdEl) {
    jsonLdEl = document.createElement('script');
    jsonLdEl.id = 'store-jsonld-schema';
    jsonLdEl.type = 'application/ld+json';
    document.head.appendChild(jsonLdEl);
  }
  jsonLdEl.textContent = JSON.stringify(buildStoreJsonLd(store, currentUrl));

  // 7. Dedicated Product JSON-LD schema when a specific product is viewed
  let prodJsonLdEl = document.getElementById('product-jsonld-schema') as HTMLScriptElement | null;
  if (activeProduct) {
    if (!prodJsonLdEl) {
      prodJsonLdEl = document.createElement('script');
      prodJsonLdEl.id = 'product-jsonld-schema';
      prodJsonLdEl.type = 'application/ld+json';
      document.head.appendChild(prodJsonLdEl);
    }
    prodJsonLdEl.textContent = JSON.stringify(buildProductJsonLd(activeProduct, settings, currentUrl));
  } else if (prodJsonLdEl) {
    prodJsonLdEl.remove();
  }
}

/**
 * Intelligent AI SEO & Appearance Recommendation Engine
 * Analyzes store name, categories, and city to recommend optimal SEO title,
 * meta description, high-intent keywords, and brand palette.
 */
export function generateAIOptimizedSEO(store: StoreInstance): {
  metaTitle: string;
  metaDescription: string;
  metaKeywords: string[];
  heroTitle: string;
  heroSubtitle: string;
  announcementText: string;
  geoCity: string;
  palette: {
    primaryColor: string;
    accentColor: string;
    backgroundColor: string;
  };
} {
  const storeName = store.settings.storeName || 'متجرنا';
  const city = store.settings.geoCity || store.settings.city || 'الرياض';
  const products = store.products || [];
  const categories = Array.from(new Set(products.map((p) => p.category).filter(Boolean)));
  const primaryCat = categories[0] || 'منتجات فاخرة';

  const metaTitle = `${storeName} | أفضل عروض ${primaryCat} في ${city} والسعودية`;
  const metaDescription = `تسوق الآن من ${storeName} تشكيلة راقية من ${categories.slice(0, 3).join(' و ') || primaryCat}. توصيل سريع في ${city} وكافة مناطق المملكة والدفع عند الاستلام مع أبل باي ومدى.`;
  const metaKeywords = [
    storeName,
    primaryCat,
    ...categories,
    `متجر ${city}`,
    'تسوق أونلاين السعودية',
    'الدفع عند الاستلام',
    'توصيل سريع',
    'عروض خاصة',
  ].slice(0, 8);

  const heroTitle = `أناقة واختيارات استثنائية من ${storeName}`;
  const heroSubtitle = `اكتشف مجموعتنا الحصرية المختارة بعناية، مع شحن مباشر إلى باب منزلك في ${city} وضمان استبدال ذهبي.`;
  const announcementText = `✨ شحن سريع لكافة مدن المملكة | خصومات خاصة والدفع عند الاستلام أو بأبل باي 🛍️`;

  return {
    metaTitle,
    metaDescription,
    metaKeywords,
    heroTitle,
    heroSubtitle,
    announcementText,
    geoCity: city,
    palette: {
      primaryColor: '#0F172A',
      accentColor: '#2563EB',
      backgroundColor: '#F8FAFC',
    },
  };
}
