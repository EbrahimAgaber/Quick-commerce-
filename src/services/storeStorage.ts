import { StoreSettings, Product, Order, StorePolicy, BrandTheme } from '../types/store';

export const MODERN_RETAIL_THEME: BrandTheme = {
  primaryColor: '#0F172A', // Slate 900 (High-contrast, elegant)
  accentColor: '#2563EB', // Royal Blue (High converting CTA)
  highlightColor: '#86EFAC', // Soft Mint (Discounts & Badges)
  backgroundColor: '#F8FAFC', // Crisp Slate 50
  neutralColor: '#E2E8F0', // Slate 200 (Clean borders)
  textColor: '#0F172A',
  secondaryAccentColor: '#F59E0B', // Amber 500
  fontFamily: 'Cairo',
  borderRadius: 14,
};

export const DEFAULT_SETTINGS: StoreSettings = {
  storeName: 'أورورا ريتيل | Aurora Store',
  storeSubtitle: 'تشكيلة حصرية منتقاة بعناية',
  logoLetter: 'A',
  tagline: 'تسوق أحدث المنتجات العصرية الفاخرة مع توصيل سريع وضمان جودة معتمد',
  currency: 'ر.س',
  whatsappNumber: '966500000000',
  supportPhone: '+966 50 000 0000',
  supportEmail: 'support@aurorastore.com',
  instagramHandle: '@aurora.boutique',
  tiktokHandle: '@aurora.store',
  websiteUrl: '',
  freeShippingThreshold: 250,
  standardShippingRate: 20,
  paymentMethods: [
    'الدفع عند الاستلام (Cash on Delivery)',
    'تحويل بنكي فوري (Bank Transfer)',
    'بطاقات مدى / فيزا / Apple Pay',
  ],
  bankDetails: {
    bankName: 'مصرف الراجحي / البنك الأهلي',
    iban: '',
    accountHolder: 'متجر أورورا للتجزئة الحديثة',
  },
  orderNotificationEmail: 'orders@aurorastore.com',
  primaryColor: '#0F172A',
  secondaryColor: '#2563EB',
  brandTheme: MODERN_RETAIL_THEME,
  heroTitle: 'أناقة عصرية وتجربة تسوق استثنائية',
  heroSubtitle:
    'استكشف تشكيلة واسعة من الإكسسوارات والمقتنيات الفاخرة بجودة فائقة وضمان ذهبي مع شحن فوري لكافة المدن.',
  announcementText: 'شحن مجاني لكافة الطلبات فوق 250 ر.س · الدفع عبر مدى وApple Pay أو عند الاستلام',
  deliveryEstimationDays: '1 - 3 أيام عمل للتسليم المباشر',
  googleWebAppUrl: '',
  enableOnlinePayments: false,
  onlinePaymentMode: 'integrated',
  restrictCodToStoreCity: false,
  paymentLinkProvider: 'paylink',
  paylinkApiId: '',
  paylinkSecretKey: '',
  paylinkTestMode: true,
  moyasarPublishableKey: '',
  moyasarTestMode: true,
  promoCodes: [
    {
      code: 'WELCOME10',
      type: 'percentage',
      value: 10,
      minOrderAmount: 100,
      active: true,
      usageCount: 0,
    },
  ],
  enableAudioNotifications: true,
  enableDesktopNotifications: true,
  enableEmailNotifications: true,
  notificationWebhookUrl: '',
  telegramBotToken: '',
  telegramChatId: '',
  customDomain: '',
  metaTitle: 'أورورا ريتيل | تسوق أرقى المنتجات العصرية الفاخرة في السعودية',
  metaDescription: 'تسوق أحدث المنتجات العصرية الفاخرة من متجر أورورا مع شحن فوري لكافة مدن المملكة ودفع آمن عند الاستلام أو ببطاقات مدى وأبل باي.',
  metaKeywords: ['متجر أورورا', 'تسوق أونلاين السعودية', 'ساعات فاخرة', 'إكسسوارات', 'الدفع عند الاستلام'],
  geoCity: 'الرياض',
  geoCoordinates: { lat: 24.7136, lng: 46.6753 },
};

export const DEFAULT_PRODUCTS: Product[] = [
  {
    id: 'prod-001',
    name: 'ساعة يد كلاسيكية فاخرة بإطار ستانلس ستيل',
    category: 'ساعات وإكسسوارات',
    price: 360,
    salePrice: 280,
    variants: ['ميناء كحلي داكن', 'ميناء أسود مطفي', 'ميناء فضي كلاسيكي'],
    imageUrl: 'https://images.unsplash.com/photo-1524805444758-089113d48a6d?auto=format&fit=crop&w=800&q=80',
    galleryImages: [
      'https://images.unsplash.com/photo-1524805444758-089113d48a6d?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=800&q=80',
    ],
    description:
      'ساعة يد فاخرة مصنعة من أجود أنواع الستانلس ستيل المقاوم للصدأ 316L مع زجاج ياقوتي مضاد للخدش ومقاومة للماء حتى عمق 50 متراً. ملائمة لجميع المناسبات الرسمية واليومية.',
    featured: true,
    inStock: true,
    fabricComposition: 'ستانلس ستيل 316L · زجاج ياقوتي',
    colorName: 'كحلي ملوكي',
  },
  {
    id: 'prod-002',
    name: 'حقيبة ظهر جلدية عصرية متعددة الجيوب',
    category: 'حقائب ومقتنيات',
    price: 320,
    salePrice: 245,
    variants: ['جلد هافان بني كلاسيكي', 'جلد أسود كربوني'],
    imageUrl: 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=800&q=80',
    galleryImages: [
      'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=800&q=80',
    ],
    description:
      'حقيبة ظهر عملية وأنيقة من الجلد الطبيعي المعالج، تحتوي على جيب مبطن ومخصص لأجهزة الحاسوب حتى 15.6 بوصة، مع حمالات كتف مريحة وتوزيع ذكي للوزن.',
    featured: true,
    inStock: true,
    fabricComposition: 'جلد طبيعي فاخر · بطانة مقاومة للمياه',
    colorName: 'هافان بني',
  },
  {
    id: 'prod-003',
    name: 'نظارة شمسية بإطار تيتانيوم مصقول وعدسات مستقطبة',
    category: 'ساعات وإكسسوارات',
    price: 210,
    salePrice: 165,
    variants: ['إطار رمادي تيتانيوم', 'إطار ذهبي مطفي'],
    imageUrl: 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=800&q=80',
    galleryImages: [
      'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=800&q=80',
    ],
    description:
      'نظارة شمسية خفيفة الوزن للغاية مع حماية كاملة 100% من الأشعة فوق البنفسجية UV400 وعدسات بولارايزد تمنع التوهج وتمنحك رؤية بالغة النقاء.',
    featured: true,
    inStock: true,
    fabricComposition: 'تيتانيوم فائق الخفة · عدسات مستقطبة',
    colorName: 'رمادي تيتانيوم',
  },
  {
    id: 'prod-004',
    name: 'سماعة رأس لاسلكية مريحة مع إلغاء الضوضاء النشط',
    category: 'إلكترونيات ذكية',
    price: 390,
    salePrice: 295,
    variants: ['فضي بلاتينيوم', 'أسود ليلي'],
    imageUrl: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=800&q=80',
    galleryImages: [
      'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=800&q=80',
    ],
    description:
      'تجربة صوتية فائقة النقاء بتقنية Hi-Res Audio مع بطارية تدوم حتى 40 ساعة متواصلة وشحن سريع يمنحك 4 ساعات تشغيل خلال 10 دقائق فقط.',
    featured: true,
    inStock: true,
    fabricComposition: 'ألمنيوم مفرغ · وسائد أذن ميموري فوم',
    colorName: 'فضي بلاتينيوم',
  },
  {
    id: 'prod-005',
    name: 'عطر أورورا نوار المركز 100 مل',
    category: 'عطور ومستحضرات',
    price: 260,
    salePrice: 195,
    variants: ['عبوة 100 مل', 'عبوة 50 مل السفر'],
    imageUrl: 'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=800&q=80',
    galleryImages: [
      'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=800&q=80',
    ],
    description:
      'توليفة عطرية شرقية حديثة بنفحات البرغموت والعود الأبيض وخشب الأرز والعنبر الدافئ، بثبات استثنائي يدوم لأكثر من 24 ساعة.',
    featured: false,
    inStock: true,
    fabricComposition: 'تركيز أو دو بارفان (Eau de Parfum)',
    colorName: 'أورورا نوار',
  },
  {
    id: 'prod-006',
    name: 'محفظة بطاقات نحيفة ذكية بتقنية حماية RFID',
    category: 'حقائب ومقتنيات',
    price: 110,
    salePrice: 85,
    variants: ['جلد كربوني أسود', 'جلد عسلي أصلي'],
    imageUrl: 'https://images.unsplash.com/photo-1627123424574-724758594e93?auto=format&fit=crop&w=800&q=80',
    galleryImages: [
      'https://images.unsplash.com/photo-1627123424574-724758594e93?auto=format&fit=crop&w=800&q=80',
    ],
    description:
      'محفظة بطاقات مدمجة تتسع لـ 8 بطاقات مع آلية إخراج سريعة بلمسة زر واحدة وطبقة حماية تمنع سرقة بيانات البطاقات اللاسلكية.',
    featured: false,
    inStock: true,
    fabricComposition: 'جلد طبيعي · حماية RFID مدمجة',
    colorName: 'كربون أسود',
    unit: 'piece',
    minQuantity: 1,
    quantityStep: 1,
  },
  {
    id: 'prod-007',
    name: 'عسل سدر جبلي حر فاخر',
    category: 'أغذية وعسل طبيعي',
    price: 180,
    salePrice: 150,
    variants: [],
    imageUrl: '/images/sidr-honey.jpg',
    galleryImages: [
      '/images/sidr-honey.jpg',
    ],
    description:
      'عسل سدر بلدي نقي 100% مستخرج من مناحل جنوب المملكة الجبلية غني بالفوائد الغذائية، متوفر بالطلب بالكيلوجرام والكسور (نصف كيلو، كيلو ونصف، وغيرها).',
    featured: true,
    inStock: true,
    stockQuantity: 45,
    unit: 'kg',
    unitLabel: 'كجم',
    minQuantity: 0.5,
    quantityStep: 0.5,
  },
  {
    id: 'prod-008',
    name: 'قماش كتان إيطالي نقي فاخر للمتر',
    category: 'أقمشة ومنسوجات',
    price: 65,
    variants: ['أبيض ناصع', 'بيج صحراوي', 'كحلي ليلي'],
    imageUrl: '/images/italian-linen.jpg',
    galleryImages: [
      '/images/italian-linen.jpg',
    ],
    description:
      'قماش كتان طبيعي نقي 100% عالي الجودة والنعومة، مناسب للملابس الصيفية والعبايات والديكور المنزلي. يُقاس ويُباع بالمتر مع إمكانية طلب كسور الأمتار.',
    featured: true,
    inStock: true,
    stockQuantity: 150,
    unit: 'meter',
    unitLabel: 'متر',
    minQuantity: 1,
    quantityStep: 0.5,
  },
];

export const DEFAULT_ORDERS: Order[] = [
  {
    id: 'ORD-1088',
    timestamp: '2026-10-16T10:15:00Z',
    customerName: 'سارة الشمري',
    customerPhone: '+966501234567',
    city: 'الرياض',
    deliveryAddress: 'حي الياسمين - شارع أنس بن مالك',
    landmarkNotes: 'التواصل عبر الواتساب قبل الوصول',
    paymentMethod: 'الدفع عند الاستلام',
    itemsSummary: '1x ساعة يد كلاسيكية فاخرة بإطار ستانلس ستيل - 280 ر.س',
    items: [
      {
        productId: 'prod-001',
        name: 'ساعة يد كلاسيكية فاخرة بإطار ستانلس ستيل',
        variant: 'ميناء كحلي داكن',
        price: 280,
        quantity: 1,
        imageUrl: 'https://images.unsplash.com/photo-1524805444758-089113d48a6d?auto=format&fit=crop&w=800&q=80',
      },
    ],
    subtotal: 280,
    shippingFee: 0,
    grandTotal: 280,
    status: 'In Progress',
    trackingNotes: 'تم تأكيد الطلب وجاري تجهيز الشحنة مع شركة الشحن.',
  },
];

export const DEFAULT_POLICIES: StorePolicy[] = [
  {
    id: 'policy-01',
    title: 'سرعة الشحن والتوصيل المباشر',
    icon: 'Truck',
    content: `• يتم تجهيز وشحن الطلبات فور تأكيدها خلال 24 ساعة عمل.
• التوصيل لجميع المدن الرئيسية خلال 1 إلى 3 أيام عمل كحد أقصى.
• كود تتبع مباشر للشحنة يتم إرساله للعميل لمتابعة مسار الطلب لحظة بلحظة.`,
  },
  {
    id: 'policy-02',
    title: 'الضمان الذهبي والاستبدال المرن',
    icon: 'RefreshCw',
    content: `• ضمان ذهبي شامل 100% ضد عيوب الصناعة مع استبدال فوري.
• إمكانية الاستبدال أو الاسترجاع بكل سهولة خلال 14 يوماً من استلام الطلب.`,
  },
  {
    id: 'policy-03',
    title: 'طرق دفع آمنة ومتنوعة',
    icon: 'Sparkles',
    content: `• خيارات مرنة تشمل الدفع عند الاستلام، التحويل البنكي المباشر، وبطاقات مدى وApple Pay.
• بياناتك الشخصية ومعاملاتك مشفرة ومحمية بأعلى معايير الأمان العالمية.`,
  },
  {
    id: 'policy-04',
    title: 'خدمة عملاء ودعم مباشر عبر الواتساب',
    icon: 'MessageCircle',
    content: `• فريق دعم متواجد لخدمتك والإجابة على أي استفسارات على مدار الساعة.
• متابعة شخصية لكل عميل لضمان تجربة تسوق راقية ومرضية تماماً.`,
  },
];

export const BRAND_PRESETS = [
  {
    id: 'modern-retail',
    name: 'Modern Retail (الافتراضي العصري)',
    theme: MODERN_RETAIL_THEME,
    description: 'Slate 900 #0F172A, Royal Blue #2563EB, crisp slate background #F8FAFC',
  },
  {
    id: 'simpler-navy',
    name: 'Deep Navy & Electric Blue (أزرق تقني)',
    theme: {
      primaryColor: '#0B253F',
      accentColor: '#0077FF',
      highlightColor: '#A5F3B6',
      backgroundColor: '#F8F3ED',
      neutralColor: '#E4E7EB',
      textColor: '#0B253F',
      secondaryAccentColor: '#FF6B35',
      fontFamily: 'Cairo' as const,
      borderRadius: 12,
    },
    description: 'Deep navy with electric blue and warm cream background',
  },
  {
    id: 'warm-amber',
    name: 'Warm Amber & Gold (بوتيك فاخر)',
    theme: {
      primaryColor: '#1C1917',
      accentColor: '#D97706',
      highlightColor: '#FDE68A',
      backgroundColor: '#FAF9F6',
      neutralColor: '#E7E5E4',
      textColor: '#1C1917',
      secondaryAccentColor: '#B45309',
      fontFamily: 'Alexandria' as const,
      borderRadius: 14,
    },
    description: 'Luxury warm stone with golden amber accents',
  },
  {
    id: 'emerald-fresh',
    name: 'Emerald Green (أخضر زمردي طبيعي)',
    theme: {
      primaryColor: '#064E3B',
      accentColor: '#059669',
      highlightColor: '#A7F3D0',
      backgroundColor: '#F7FDF9',
      neutralColor: '#D1FAE5',
      textColor: '#064E3B',
      secondaryAccentColor: '#10B981',
      fontFamily: 'Tajawal' as const,
      borderRadius: 10,
    },
    description: 'Natural forest greens with fresh mint highlights',
  },
  {
    id: 'monochrome-minimal',
    name: 'Minimal Mono (أسود وأبيض مونوكروم)',
    theme: {
      primaryColor: '#18181B',
      accentColor: '#18181B',
      highlightColor: '#E4E4E7',
      backgroundColor: '#FFFFFF',
      neutralColor: '#E4E4E7',
      textColor: '#18181B',
      secondaryAccentColor: '#71717A',
      fontFamily: 'Inter' as const,
      borderRadius: 8,
    },
    description: 'High fashion editorial black, white, and subtle zinc borders',
  },
];

const STORAGE_KEYS = {
  SETTINGS: 'storelink_settings',
  PRODUCTS: 'storelink_products',
  ORDERS: 'storelink_orders',
  POLICIES: 'storelink_policies',
  STORE_OWNER: 'storelink_storage_store_id',
};

// In-memory runtime mirrors to ensure zero data loss even if browser localStorage quota is full
let memorySettingsMirror: StoreSettings | null = null;
let memoryProductsMirror: Product[] | null = null;
let memoryOrdersMirror: Order[] | null = null;
let memoryPoliciesMirror: StorePolicy[] | null = null;
let memoryStoreIdMirror: string | null = null;

/**
 * Strips bulky Base64 image data strings (>8KB) before writing to browser localStorage
 * so the 5MB browser quota is never exceeded, while server `/data/stores.json` and `/public/uploads/`
 * hold the full assets.
 */
export function stripBulkyBase64FromProduct(prod: Product): Product {
  if (!prod || typeof prod !== 'object') return prod;
  const fallbackImg = '';
  const isBulky = (str?: string) => Boolean(str && str.startsWith('data:image/') && str.length > 8192);
  const cleanPrimary = isBulky(prod.imageUrl) ? fallbackImg : prod.imageUrl;
  const cleanGallery = Array.isArray(prod.galleryImages)
    ? prod.galleryImages.map((img) => (isBulky(img) ? fallbackImg : img)).filter(Boolean)
    : cleanPrimary
    ? [cleanPrimary]
    : [];
  return {
    ...prod,
    imageUrl: cleanPrimary,
    galleryImages: cleanGallery,
  };
}

export function safeSetLocalStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch (e) {
    console.warn(`LocalStorage quota notice for key "${key}":`, e);
    try {
      // 1. Evict old cached orders first to free space
      if (key !== STORAGE_KEYS.ORDERS) {
        const rawOrders = localStorage.getItem(STORAGE_KEYS.ORDERS);
        if (rawOrders) {
          try {
            const parsed = JSON.parse(rawOrders);
            if (Array.isArray(parsed) && parsed.length > 20) {
              localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(parsed.slice(0, 20)));
            }
          } catch {}
        }
      }
      // 2. If failing due to bulky base64 strings in products, strip only the >8KB base64 strings for localStorage
      if (key === STORAGE_KEYS.PRODUCTS) {
        try {
          const parsedProds = JSON.parse(value);
          if (Array.isArray(parsedProds)) {
            const compact = parsedProds.map(stripBulkyBase64FromProduct);
            try {
              localStorage.setItem(key, JSON.stringify(compact));
              return;
            } catch {
              // If still exceeding quota (e.g. 4000+ items), store lightweight slice in localStorage
              // while IndexedDB and server database hold the full 4000+ catalog
              if (compact.length > 50) {
                localStorage.setItem(key, JSON.stringify(compact.slice(0, 50)));
                return;
              }
            }
          }
        } catch {}
      }
      localStorage.setItem(key, value);
    } catch (retryErr) {
      console.warn('Could not persist to localStorage after eviction:', retryErr);
    }
  }
}

function deduplicateOrderList(orders: Order[]): Order[] {
  if (!Array.isArray(orders)) return [];
  const map = new Map<string, Order>();
  for (const o of orders) {
    if (!o || typeof o !== 'object' || !o.id) continue;
    const cleanId = String(o.id).trim().toUpperCase();
    if (!map.has(cleanId)) {
      map.set(cleanId, o);
    }
  }
  return Array.from(map.values());
}

export class StoreStorage {
  static clearMemoryMirrors(): void {
    memorySettingsMirror = null;
    memoryProductsMirror = null;
    memoryOrdersMirror = null;
    memoryPoliciesMirror = null;
    memoryStoreIdMirror = null;
  }

  static getActiveStoreId(): string | null {
    if (memoryStoreIdMirror) return memoryStoreIdMirror;
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.STORE_OWNER);
      return stored && stored.trim() ? stored.trim() : null;
    } catch {
      return null;
    }
  }

  private static setActiveStoreIdInternal(storeId?: string): void {
    if (!storeId) return;
    memoryStoreIdMirror = storeId;
    safeSetLocalStorage(STORAGE_KEYS.STORE_OWNER, storeId);
  }

  static getSettings(): StoreSettings {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (data) {
        const parsed = JSON.parse(data);
        if (parsed && typeof parsed === 'object') {
          return {
            ...DEFAULT_SETTINGS,
            ...parsed,
            brandTheme: {
              ...DEFAULT_SETTINGS.brandTheme,
              ...(parsed.brandTheme && typeof parsed.brandTheme === 'object' ? parsed.brandTheme : {}),
            },
            bankDetails: {
              ...DEFAULT_SETTINGS.bankDetails,
              ...(parsed.bankDetails && typeof parsed.bankDetails === 'object' ? parsed.bankDetails : {}),
            },
            paymentMethods: Array.isArray(parsed.paymentMethods) && parsed.paymentMethods.length > 0
              ? parsed.paymentMethods
              : DEFAULT_SETTINGS.paymentMethods,
          };
        }
      }
    } catch (e) {
      console.error('Error reading settings from localStorage', e);
    }
    if (memorySettingsMirror) return memorySettingsMirror;
    return DEFAULT_SETTINGS;
  }

  static saveSettings(settings: StoreSettings, storeId?: string): void {
    this.setActiveStoreIdInternal(storeId);
    memorySettingsMirror = settings;
    safeSetLocalStorage(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    this.dispatchUpdate(storeId);
  }

  static getProducts(): Product[] {
    try {
      if (memoryProductsMirror && Array.isArray(memoryProductsMirror) && memoryProductsMirror.length > 0) {
        return memoryProductsMirror;
      }
      const data = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
      if (data !== null) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter((p) => p && typeof p === 'object' && p.id);
          return valid;
        }
      }
    } catch (e) {
      console.error('Error reading products from localStorage', e);
    }
    return [];
  }

  static saveProducts(products: Product[], storeId?: string): void {
    this.setActiveStoreIdInternal(storeId);
    const cleanList = Array.isArray(products) ? products.slice() : [];
    memoryProductsMirror = cleanList;
    // Skip attempting to serialize >120 items into 5MB localStorage (full catalog lives in memory + IndexedDB + server/cloud)
    const storageSlice =
      cleanList.length > 120
        ? cleanList.slice(0, 50).map(stripBulkyBase64FromProduct)
        : cleanList;
    safeSetLocalStorage(STORAGE_KEYS.PRODUCTS, JSON.stringify(storageSlice));
    this.dispatchUpdate(storeId);
  }

  static getOrders(): Order[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.ORDERS);
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          return deduplicateOrderList(parsed.filter((o) => o && typeof o === 'object' && o.id));
        }
      }
    } catch (e) {
      console.error('Error reading orders from localStorage', e);
    }
    if (memoryOrdersMirror) return memoryOrdersMirror;
    return DEFAULT_ORDERS;
  }

  static saveOrders(orders: Order[], storeId?: string): void {
    this.setActiveStoreIdInternal(storeId);
    const deduped = deduplicateOrderList(orders || []).slice(0, 300);
    memoryOrdersMirror = deduped;
    safeSetLocalStorage(STORAGE_KEYS.ORDERS, JSON.stringify(deduped));
    this.dispatchUpdate(storeId);
  }

  static addOrder(newOrder: Order): void {
    const orders = this.getOrders();
    const cleanId = newOrder.id.toUpperCase().trim();
    const exists = orders.some((o) => o.id.toUpperCase().trim() === cleanId);
    const updated = exists
      ? orders.map((o) => (o.id.toUpperCase().trim() === cleanId ? newOrder : o))
      : [newOrder, ...orders];
    this.saveOrders(updated);
  }

  static updateOrderStatus(orderId: string, status: Order['status'], trackingNotes?: string): void {
    const orders = this.getOrders();
    const updated = orders.map((ord) => {
      if (ord.id === orderId) {
        return {
          ...ord,
          status,
          trackingNotes: trackingNotes !== undefined ? trackingNotes : ord.trackingNotes,
        };
      }
      return ord;
    });
    this.saveOrders(updated);
  }

  static getPolicies(): StorePolicy[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.POLICIES);
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = parsed.filter((p) => p && typeof p === 'object' && p.id);
          if (valid.length > 0) return valid;
        }
      }
    } catch (e) {
      console.error('Error reading policies from localStorage', e);
    }
    if (memoryPoliciesMirror) return memoryPoliciesMirror;
    return DEFAULT_POLICIES;
  }

  static savePolicies(policies: StorePolicy[], storeId?: string): void {
    this.setActiveStoreIdInternal(storeId);
    memoryPoliciesMirror = policies;
    safeSetLocalStorage(STORAGE_KEYS.POLICIES, JSON.stringify(policies));
    this.dispatchUpdate(storeId);
  }

  /**
   * Batches hydrating all 4 active store slices in a single event dispatch.
   * When switching to a different `storeId` (or `replaceOrders: true`), replaces orders cleanly
   * instead of merging the previous tenant's orders into the new store.
   */
  static hydrateStore(data: {
    storeId?: string;
    replaceOrders?: boolean;
    settings: StoreSettings;
    products: Product[];
    orders: Order[];
    policies: StorePolicy[];
  }): void {
    const prevStoreId = this.getActiveStoreId();
    const isSameStoreRehydration = Boolean(!data.storeId || (prevStoreId && prevStoreId === data.storeId));
    if (data.storeId) {
      this.setActiveStoreIdInternal(data.storeId);
    }

    if (data.settings) {
      memorySettingsMirror = data.settings;
      safeSetLocalStorage(STORAGE_KEYS.SETTINGS, JSON.stringify(data.settings));
    }
    if (Array.isArray(data.products)) {
      const nextProds = data.products.slice();
      memoryProductsMirror = nextProds;
      const storageSlice =
        nextProds.length > 120
          ? nextProds.slice(0, 50).map(stripBulkyBase64FromProduct)
          : nextProds;
      safeSetLocalStorage(STORAGE_KEYS.PRODUCTS, JSON.stringify(storageSlice));
    }

    const incomingOrders = Array.isArray(data.orders) ? data.orders : [];
    const ordersMap = new Map<string, Order>();
    incomingOrders.forEach((o) => {
      if (o && o.id) ordersMap.set(o.id, o);
    });
    // Only merge existing cached orders when re-hydrating the SAME store (never across tenants or fresh init)
    if (isSameStoreRehydration && !data.replaceOrders) {
      const currentOrders = this.getOrders();
      currentOrders.forEach((o) => {
        if (o && o.id && !ordersMap.has(o.id)) ordersMap.set(o.id, o);
      });
    }
    const mergedOrders = Array.from(ordersMap.values()).slice(0, 300);
    memoryOrdersMirror = mergedOrders;
    safeSetLocalStorage(STORAGE_KEYS.ORDERS, JSON.stringify(mergedOrders));

    if (Array.isArray(data.policies) && data.policies.length > 0) {
      memoryPoliciesMirror = data.policies;
      safeSetLocalStorage(STORAGE_KEYS.POLICIES, JSON.stringify(data.policies));
    }
    this.dispatchUpdate(data.storeId);
  }

  static resetToDefault(): void {
    memorySettingsMirror = DEFAULT_SETTINGS;
    memoryProductsMirror = DEFAULT_PRODUCTS;
    memoryOrdersMirror = DEFAULT_ORDERS;
    memoryPoliciesMirror = DEFAULT_POLICIES;
    memoryStoreIdMirror = 'store_aurora_01';
    safeSetLocalStorage(STORAGE_KEYS.STORE_OWNER, 'store_aurora_01');
    safeSetLocalStorage(STORAGE_KEYS.SETTINGS, JSON.stringify(DEFAULT_SETTINGS));
    safeSetLocalStorage(STORAGE_KEYS.PRODUCTS, JSON.stringify(DEFAULT_PRODUCTS));
    safeSetLocalStorage(STORAGE_KEYS.ORDERS, JSON.stringify(DEFAULT_ORDERS));
    safeSetLocalStorage(STORAGE_KEYS.POLICIES, JSON.stringify(DEFAULT_POLICIES));
    this.dispatchUpdate('store_aurora_01');
  }

  private static dispatchUpdate(storeId?: string): void {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      const effectiveStoreId = storeId || memoryStoreIdMirror || undefined;
      if (typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('storelink_db_updated', { detail: { storeId: effectiveStoreId } }));
      } else {
        window.dispatchEvent(new Event('storelink_db_updated'));
      }
    }
  }
}
