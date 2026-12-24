/**
 * Saudi City normalization and geolocation coordinates helper
 */

export const SAUDI_CITY_COORDINATES: Record<string, { lat: number; lng: number }> = {
  'الرياض': { lat: 24.7136, lng: 46.6753 },
  'جدة': { lat: 21.5433, lng: 39.1728 },
  'مكة المكرمة': { lat: 21.4225, lng: 39.8262 },
  'المدينة المنورة': { lat: 24.4672, lng: 39.6111 },
  'العلا': { lat: 26.6167, lng: 37.9167 },
  'الدمام': { lat: 26.4385, lng: 50.1118 },
  'الخبر': { lat: 26.2974, lng: 50.2078 },
  'الظهران': { lat: 26.3055, lng: 50.1422 },
  'الأحساء': { lat: 25.4151, lng: 49.5786 },
  'القطيف': { lat: 26.5594, lng: 50.0097 },
  'الجبيل': { lat: 27.0046, lng: 49.6601 },
  'حفر الباطن': { lat: 28.4328, lng: 45.9708 },
  'الخرج': { lat: 24.1554, lng: 47.3119 },
  'الدوادمي': { lat: 24.5072, lng: 44.4039 },
  'بريدة (القصيم)': { lat: 26.3592, lng: 43.9818 },
  'عنيزة': { lat: 26.0911, lng: 43.9877 },
  'الرس': { lat: 25.8694, lng: 43.4975 },
  'حائل': { lat: 27.5216, lng: 41.6959 },
  'أبها': { lat: 18.2164, lng: 42.5053 },
  'خميس مشيط': { lat: 18.3000, lng: 42.7333 },
  'محايل عسير': { lat: 18.5447, lng: 42.0544 },
  'بيشة': { lat: 19.9897, lng: 42.6053 },
  'جازان': { lat: 16.8892, lng: 42.5706 },
  'صبيا': { lat: 17.1495, lng: 42.6256 },
  'أبو عريش': { lat: 16.9689, lng: 42.8306 },
  'صامطة': { lat: 16.5969, lng: 42.9469 },
  'نجران': { lat: 17.4933, lng: 44.1322 },
  'شرورة': { lat: 17.4875, lng: 47.1239 },
  'تبوك': { lat: 28.3835, lng: 36.5662 },
  'ينبع': { lat: 24.0895, lng: 38.0637 },
  'الطائف': { lat: 21.2703, lng: 40.4158 },
  'عرعر': { lat: 30.9753, lng: 41.0381 },
  'سكاكا': { lat: 29.9697, lng: 40.2064 },
  'القريات': { lat: 31.3317, lng: 37.3428 },
  'وادي الدواسر': { lat: 20.4500, lng: 44.8000 },
  'الباحة': { lat: 20.0129, lng: 41.4677 },
  'بلجرشي': { lat: 19.8594, lng: 41.5572 },
  'القنفذة': { lat: 19.1264, lng: 41.0789 },
  'رابغ': { lat: 22.7986, lng: 39.0349 },
  'الليث': { lat: 20.1497, lng: 40.2722 },
  'المجمعة': { lat: 25.9039, lng: 45.3447 },
  'الزلفي': { lat: 26.2994, lng: 44.8154 },
  'شقراء': { lat: 25.2478, lng: 45.2525 },
  'الأفلاج': { lat: 22.2889, lng: 46.7336 },
  'الخفجي': { lat: 28.4391, lng: 48.4913 },
  'بقيق': { lat: 25.9372, lng: 49.6689 },
  'رأس تنورة': { lat: 26.6439, lng: 50.1592 },
  'النعيرية': { lat: 27.4694, lng: 48.4872 },
  'البكيرية': { lat: 26.1444, lng: 43.6594 },
  'المذنب': { lat: 25.8601, lng: 44.2223 },
  'ضباء': { lat: 27.3513, lng: 35.6901 },
  'أملج': { lat: 25.0213, lng: 37.2685 },
  'الوجه': { lat: 26.2367, lng: 36.4525 },
  'حقل': { lat: 29.2995, lng: 34.9467 },
  'رفحاء': { lat: 29.6264, lng: 43.4906 },
  'طريف': { lat: 31.6725, lng: 38.6637 },
  'دومة الجندل': { lat: 29.8114, lng: 39.8664 },
  'طبرجل': { lat: 30.4997, lng: 38.2194 },
  'أحد رفيدة': { lat: 18.2068, lng: 42.8384 },
  'النماص': { lat: 19.1206, lng: 42.1319 },
  'تنومة': { lat: 18.9222, lng: 42.1711 },
  'الدرب': { lat: 17.7229, lng: 42.2526 },
  'بيش': { lat: 17.3792, lng: 42.5364 },
  'الخرمة': { lat: 21.9089, lng: 42.0339 },
  'تربة': { lat: 21.2141, lng: 41.6331 },
  'رنية': { lat: 21.2586, lng: 42.8492 },
  'المزاحمية': { lat: 24.4744, lng: 46.2719 },
  'حوطة بني تميم': { lat: 23.4856, lng: 46.8439 },
  'السليل': { lat: 20.4606, lng: 45.5778 },
  'الغاط': { lat: 26.0268, lng: 44.9609 },
  'ثادق': { lat: 25.2944, lng: 45.8694 },
  'حريملاء': { lat: 25.1258, lng: 46.1244 },
  'الدرعية': { lat: 24.7324, lng: 46.5754 },
  'بدر': { lat: 23.7829, lng: 38.7905 },
  'خيبر': { lat: 25.6986, lng: 39.2925 },
  'مهد الذهب': { lat: 23.5036, lng: 40.8619 },
  'الجبيل الصناعية': { lat: 27.0112, lng: 49.6583 },
  'القيصومة': { lat: 28.3112, lng: 46.1273 },
};

export const ALL_SAUDI_CITIES: string[] = Object.keys(SAUDI_CITY_COORDINATES);

/**
 * Maps normalized Arabic/English variants and spelling aliases to canonical normalized Arabic names.
 */
const SAUDI_CITY_ALIAS_GROUPS: Record<string, string[]> = {
  'الرياض': ['الرياض', 'رياض', 'riyadh', 'al riyadh', 'ar riyadh', 'alriyadh'],
  'جدة': ['جده', 'جدة', 'jeddah', 'jiddah', 'jidda', 'jedda'],
  'مكة المكرمة': ['مكه', 'مكه المكرمه', 'مكة', 'مكة المكرمة', 'makkah', 'mecca', 'makka', 'makkah al mukarramah'],
  'المدينة المنورة': ['المدينه', 'المدينه المنوره', 'المدينة', 'المدينة المنورة', 'مدينه', 'madinah', 'medina', 'al madinah', 'al medina', 'madina', 'al madinah al munawwarah'],
  'العلا': ['العلا', 'العلي', 'علا', 'alula', 'al ula', 'alola', 'al ola', 'ula'],
  'الدمام': ['الدمام', 'دمام', 'dammam', 'ad dammam', 'al dammam'],
  'الخبر': ['الخبر', 'خبر', 'khobar', 'al khobar', 'alkhobar'],
  'الظهران': ['الظهران', 'ظهران', 'dhahran', 'az zahran'],
  'الأحساء': ['الاحساء', 'الاحسا', 'احساء', 'الحسا', 'الهفوف', 'هفوف', 'المبرز', 'مبرز', 'al ahsa', 'alahsa', 'ahsa', 'hasa', 'al hasa', 'hofuf', 'al hofuf', 'mubarraz'],
  'القطيف': ['القطيف', 'قطيف', 'qatif', 'al qatif'],
  'الجبيل': ['الجبيل', 'جبيل', 'jubail', 'al jubail'],
  'الجبيل الصناعية': ['الجبيل الصناعيه', 'jubail industrial', 'jubail industrial city', 'al jubail industrial'],
  'حفر الباطن': ['حفر الباطن', 'حفرالباطن', 'hafr al batin', 'hafar al batin', 'hafr albatin', 'hafralbatin'],
  'الخرج': ['الخرج', 'خرج', 'kharj', 'al kharj', 'alkharj'],
  'الدوادمي': ['الدوادمي', 'دوادمي', 'dawadmi', 'al dawadmi', 'ad dawadimi'],
  'بريدة': ['بريده', 'بريدة', 'القصيم', 'قصيم', 'buraydah', 'buraidah', 'qassim', 'al qassim', 'alqassim'],
  'عنيزة': ['عنيزه', 'عنيزة', 'unaizah', 'onaizah', 'unayzah'],
  'الرس': ['الرس', 'رس', 'ar rass', 'al rass', 'rass'],
  'حائل': ['حايل', 'حائل', 'hail', 'ha il'],
  'أبها': ['ابها', 'أبها', 'abha'],
  'خميس مشيط': ['خميس', 'خميس مشيط', 'khamis mushait', 'khamis mushayt', 'khamis'],
  'محايل عسير': ['محايل', 'محايل عسير', 'muhayil', 'muhayil asir', 'mahayil'],
  'بيشة': ['بيشه', 'بيشة', 'bisha', 'bishah'],
  'بيش': ['بيش', 'baish', 'baysh', 'bish'],
  'جازان': ['جازان', 'جيزان', 'jazan', 'jizan'],
  'صبيا': ['صبيا', 'sabya', 'sabia'],
  'أبو عريش': ['ابو عريش', 'ابوعريش', 'أبو عريش', 'abu arish', 'abuarish'],
  'صامطة': ['صامطه', 'صامطة', 'samtah', 'samta'],
  'نجران': ['نجران', 'najran'],
  'شرورة': ['شروره', 'شرورة', 'sharurah', 'sharura'],
  'تبوك': ['تبوك', 'tabuk', 'tabouk'],
  'ينبع': ['ينبع', 'yanbu', 'yanbu al bahr'],
  'الطائف': ['الطايف', 'الطائف', 'طايف', 'طائف', 'taif', 'al taif', 'at taif'],
  'عرعر': ['عرعر', 'arar'],
  'سكاكا': ['سكاكا', 'الجوف', 'sakaka', 'skaka', 'al jouf', 'jouf', 'al jawf'],
  'القريات': ['القريات', 'قريات', 'qurayyat', 'al qurayyat', 'gurayat'],
  'وادي الدواسر': ['وادي الدواسر', 'wadi ad dawasir', 'wadi al dawasir', 'wadi dawasir'],
  'الباحة': ['الباحه', 'الباحة', 'باحه', 'al baha', 'albaha', 'baha', 'al bahah', 'bahah'],
  'بلجرشي': ['بلجرشي', 'baljurashi', 'baljarashi'],
  'القنفذة': ['القنفذه', 'القنفذة', 'قنفذه', 'qunfudhah', 'al qunfudhah', 'qunfudah', 'al qunfudah'],
  'رابغ': ['رابغ', 'rabigh'],
  'الليث': ['الليث', 'ليث', 'al lith', 'lith'],
  'المجمعة': ['المجمعه', 'المجمعة', 'مجمعه', 'al majmaah', 'majmaah', 'almajmaah', 'al majma ah'],
  'الزلفي': ['الزلفي', 'زلفي', 'zulfi', 'az zulfi', 'al zulfi'],
  'شقراء': ['شقراء', 'شقرا', 'shaqra'],
  'الأفلاج': ['الافلاج', 'الأفلاج', 'افلاج', 'al aflaj', 'aflaj'],
  'الخفجي': ['الخفجي', 'خفجي', 'khafji', 'al khafji'],
  'بقيق': ['بقيق', 'buqayq', 'abqaiq'],
  'رأس تنورة': ['راس تنوره', 'رأس تنورة', 'ras tanura', 'ras tanurah'],
  'النعيرية': ['النعيريه', 'النعيرية', 'نعيريه', 'nairyah', 'an nairiyah', 'al nairiyah'],
  'البكيرية': ['البكيريه', 'البكيرية', 'بكيريه', 'al bukayriyah', 'bukayriyah'],
  'المذنب': ['المذنب', 'مذنب', 'al mithnab', 'mithnab'],
  'ضباء': ['ضباء', 'ضبا', 'duba'],
  'أملج': ['املج', 'أملج', 'umluj'],
  'الوجه': ['الوجه', 'وجه', 'al wajh', 'wajh'],
  'حقل': ['حقل', 'haql'],
  'رفحاء': ['رفحاء', 'رفحا', 'rafha'],
  'طريف': ['طريف', 'turaif', 'turayf'],
  'دومة الجندل': ['دومه الجندل', 'دومة الجندل', 'dumat al jandal', 'dawmat al jandal'],
  'طبرجل': ['طبرجل', 'tubarjal', 'tabarjal'],
  'أحد رفيدة': ['احد رفيده', 'أحد رفيدة', 'ahad rafidah', 'ahad rufaidah'],
  'النماص': ['النماص', 'نماص', 'al namas', 'namas'],
  'تنومة': ['تنومه', 'تنومة', 'tanomah', 'tanumah'],
  'الدرب': ['الدرب', 'درب', 'al darb', 'darb'],
  'الخرمة': ['الخرمه', 'الخرمة', 'خرمه', 'al khurma', 'khurma'],
  'تربة': ['تربه', 'تربة', 'turubah', 'turabah'],
  'رنية': ['رنيه', 'رنية', 'ranyah', 'ranya'],
  'المزاحمية': ['المزاحميه', 'المزاحمية', 'مزاحميه', 'al muzahmiyah', 'muzahmiyah'],
  'حوطة بني تميم': ['حوطه بني تميم', 'حوطة بني تميم', 'hotat bani tamim', 'hawtat bani tamim'],
  'السليل': ['السليل', 'سليل', 'as sulayyil', 'al sulayyil', 'sulayyil'],
  'الغاط': ['الغاط', 'غاط', 'al ghat', 'ghat'],
  'ثادق': ['ثادق', 'thadiq'],
  'حريملاء': ['حريملاء', 'حريملا', 'huraymila', 'huraimila'],
  'الدرعية': ['الدرعيه', 'الدرعية', 'درعيه', 'diriyah', 'ad diriyah', 'al diriyah'],
  'بدر': ['بدر', 'badr'],
  'خيبر': ['خيبر', 'khaybar', 'khaibar'],
  'مهد الذهب': ['مهد الذهب', 'mahd adh dhahab', 'mahd al dhahab'],
  'القيصومة': ['القيصومه', 'القيصومة', 'قيصومه', 'qaisumah', 'al qaisumah'],
};

function sanitizeCityKey(raw: string): string {
  return raw
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/[-–—_/.,'`’]+/g, ' ')
    .replace(/^(مدينة|محافظة|منطقة|إمارة|امارة)\s+/g, '')
    .replace(/^(city of|province of|region of)\s+/gi, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ئ/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const SAUDI_CITY_ALIAS_LOOKUP: Map<string, string> = (() => {
  const map = new Map<string, string>();
  for (const [canonical, aliases] of Object.entries(SAUDI_CITY_ALIAS_GROUPS)) {
    const allTerms = [canonical, ...aliases];
    for (const term of allTerms) {
      const key = sanitizeCityKey(term);
      if (key) {
        map.set(key, canonical);
        // Also support collapsed spaceless key for Latin/Arabic compounds (e.g. "alula", "حفرالباطن")
        const compact = key.replace(/\s+/g, '');
        if (compact && !map.has(compact)) {
          map.set(compact, canonical);
        }
      }
    }
  }
  return map;
})();

/**
 * Normalizes Arabic and English Saudi city strings to canonical forms:
 * e.g. "بريدة (القصيم)" -> "بريدة"
 * "مكة" / "Makkah" / "Mecca" -> "مكة المكرمة"
 * "مدينة العلا" / "العُلا" / "العلى" / "AlUla" / "Al-Ula" -> "العلا"
 */
export function normalizeCityName(cityName?: string): string {
  if (!cityName || typeof cityName !== 'string') return '';
  const key = sanitizeCityKey(cityName);
  if (!key) return '';

  const exactAlias = SAUDI_CITY_ALIAS_LOOKUP.get(key);
  if (exactAlias) return exactAlias;

  const compactAlias = SAUDI_CITY_ALIAS_LOOKUP.get(key.replace(/\s+/g, ''));
  if (compactAlias) return compactAlias;

  return key;
}

/**
 * Returns the canonical display city name from ALL_SAUDI_CITIES when recognized,
 * otherwise returns the trimmed raw input.
 */
export function getCanonicalSaudiCityName(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (SAUDI_CITY_COORDINATES[trimmed]) return trimmed;

  const norm = normalizeCityName(trimmed);
  if (!norm) return trimmed;

  for (const displayCity of ALL_SAUDI_CITIES) {
    if (normalizeCityName(displayCity) === norm) {
      return displayCity;
    }
  }

  return trimmed;
}

/**
 * Compares two Saudi city names strictly by canonical normalized equality
 * (no unsafe substring `.includes()` matching, so e.g. "بيش" != "بيشة").
 */
export function isSameSaudiCity(cityA?: string, cityB?: string): boolean {
  const normA = normalizeCityName(cityA);
  const normB = normalizeCityName(cityB);
  if (!normA || !normB) return false;
  return normA === normB;
}

/**
 * Gets coordinates for a city with graceful fallback to Riyadh center
 */
export function getSaudiCityCoordinates(cityName?: string): { lat: number; lng: number } {
  if (!cityName) return { lat: 24.7136, lng: 46.6753 };

  // Exact match
  if (SAUDI_CITY_COORDINATES[cityName]) {
    return SAUDI_CITY_COORDINATES[cityName];
  }

  // Normalized search
  const norm = normalizeCityName(cityName);
  if (norm) {
    for (const [key, coords] of Object.entries(SAUDI_CITY_COORDINATES)) {
      if (normalizeCityName(key) === norm) {
        return coords;
      }
    }
  }

  return { lat: 24.7136, lng: 46.6753 };
}

/**
 * Calculates geodesic distance between two GPS coordinates using the Haversine formula (in Kilometers)
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lon1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lon2)
  ) {
    return 0;
  }

  const R = 6371; // Earth's mean radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;
  return Math.round(distance * 10) / 10; // Round to 1 decimal place (e.g. 14.2 km)
}

/**
 * Extracts latitude and longitude from a Google Maps URL, string coordinates, or returns null
 */
export function extractCoordinatesFromLocation(
  urlOrString?: string
): { lat: number; lng: number } | null {
  if (!urlOrString || typeof urlOrString !== 'string') return null;

  // Pattern 1: ?q=24.1234,46.5678 or &q=24.1234,46.5678
  const qMatch = urlOrString.match(/[?&]q=(-?\d+(\.\d+)?),(-?\d+(\.\d+)?)/);
  if (qMatch) {
    const lat = parseFloat(qMatch[1]);
    const lng = parseFloat(qMatch[3]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  }

  // Pattern 2: @24.1234,46.5678
  const atMatch = urlOrString.match(/@(-?\d+(\.\d+)?),(-?\d+(\.\d+)?)/);
  if (atMatch) {
    const lat = parseFloat(atMatch[1]);
    const lng = parseFloat(atMatch[3]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  }

  // Pattern 3: plain "24.1234, 46.5678"
  const rawMatch = urlOrString.match(/(-?\d+(\.\d+)?)[,\s]+(-?\d+(\.\d+)?)/);
  if (rawMatch) {
    const lat = parseFloat(rawMatch[1]);
    const lng = parseFloat(rawMatch[3]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { lat, lng };
    }
  }

  return null;
}

/**
 * Evaluates whether a customer delivery destination is within the merchant's configured delivery zone
 */
export function evaluateDeliveryZoneEligibility(params: {
  deliveryType?: 'delivery' | 'pickup';
  storeSettings?: {
    city?: string;
    geoCity?: string;
    geoCoordinates?: { lat: number; lng: number };
    storeLocationUrl?: string;
    deliveryZoneType?: 'anywhere' | 'radius' | 'city_only';
    maxDeliveryRadiusKm?: number;
    customDeliveryOutOfZoneMessage?: string;
  };
  customer: {
    city?: string;
    address?: string;
    googleMapsUrl?: string;
    coords?: { lat: number; lng: number };
  };
}): {
  allowed: boolean;
  distanceKm?: number;
  maxRadiusKm?: number;
  message?: string;
} {
  // Store pickup is always allowed regardless of distance
  if (params.deliveryType === 'pickup') {
    return { allowed: true };
  }

  const settings = params.storeSettings || {};
  const zoneType = settings.deliveryZoneType || 'anywhere';

  // 1. If merchant delivers anywhere, always allowed
  if (zoneType === 'anywhere') {
    return { allowed: true };
  }

  const storeCity = settings.city || settings.geoCity || 'الرياض';
  const customerCity = params.customer.city || '';

  // 2. City-only restriction
  if (zoneType === 'city_only') {
    const isSame = isSameSaudiCity(customerCity, storeCity);
    if (!isSame) {
      const defaultMsg = `عذراً، المتجر يوصل طلبات التوصيل المنزلي داخل نطاق مدينة (${storeCity}) فقط حالياً. بإمكانك اختيار "الاستلام من الفرع" أو التواصل معنا لتنسيق شحن خاص.`;
      return {
        allowed: false,
        message: settings.customDeliveryOutOfZoneMessage?.trim() || defaultMsg,
      };
    }
    return { allowed: true };
  }

  // 3. Radius restriction (e.g. 30km from store)
  if (zoneType === 'radius') {
    const maxRadius = typeof settings.maxDeliveryRadiusKm === 'number' && settings.maxDeliveryRadiusKm > 0
      ? settings.maxDeliveryRadiusKm
      : 30; // default 30km if enabled

    // Determine store coordinates: either geoCoordinates, or parsed from storeLocationUrl, or city center
    let storeCoords = settings.geoCoordinates;
    if (!storeCoords || !Number.isFinite(storeCoords.lat)) {
      storeCoords = extractCoordinatesFromLocation(settings.storeLocationUrl) || getSaudiCityCoordinates(storeCity);
    }

    // Determine customer coordinates: passed coords, or extracted from googleMapsUrl, or customer city center
    let customerCoords: { lat: number; lng: number } | null | undefined = params.customer.coords;
    if (!customerCoords || !Number.isFinite(customerCoords.lat)) {
      customerCoords = extractCoordinatesFromLocation(params.customer.googleMapsUrl) || extractCoordinatesFromLocation(params.customer.address);
    }

    // If customer has no exact GPS pin, fall back to comparing with their selected city coordinates
    if (!customerCoords || !Number.isFinite(customerCoords.lat)) {
      customerCoords = getSaudiCityCoordinates(customerCity);
    }

    const distanceKm = calculateHaversineDistanceKm(
      storeCoords.lat,
      storeCoords.lng,
      customerCoords.lat,
      customerCoords.lng
    );

    if (distanceKm > maxRadius) {
      const defaultMsg = `عذراً، موقع التوصيل يبعد قرابة (${distanceKm} كم) وهو خارج نطاق التوصيل المتاح حالياً لهذا المتجر (${maxRadius} كم من المتجر). يمكنك اختيار "الاستلام من الفرع مجاناً" أو تغيير موقع التوصيل.`;
      return {
        allowed: false,
        distanceKm,
        maxRadiusKm: maxRadius,
        message: settings.customDeliveryOutOfZoneMessage?.trim() || defaultMsg,
      };
    }

    return {
      allowed: true,
      distanceKm,
      maxRadiusKm: maxRadius,
    };
  }

  return { allowed: true };
}
