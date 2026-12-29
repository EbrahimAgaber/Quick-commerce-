import React, { useState, useEffect, useMemo } from 'react';
import {
  Globe,
  Link2,
  Save,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Sparkles,
  Loader2,
  Wand2,
  Search,
  MessageCircle,
  Upload,
  Trash2,
  CreditCard,
  ShieldCheck,
  ExternalLink,
  Bell,
  Radio,
  Volume2,
  Send,
  Truck,
  TrendingUp,
  Percent,
  Plus,
  HardDrive,
  FileJson,
  Download,
  MapPin,
  Navigation,
  Store,
  Building2,
  Banknote,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  FileText,
  SlidersHorizontal,
  KeyRound,
  Webhook,
  CheckCheck,
  Mail,
  Smartphone,
} from 'lucide-react';
import type { StorePolicy, StoreSettings, PromoCode } from '../../../types/store';
import {
  getPushStatus,
  enableMerchantPushNotifications,
  disableMerchantPushNotifications,
  sendTestMerchantNotification,
  type PushRegistrationStatus,
} from '../../../services/pushRegistrationService';
import { normalizeArabicDigits } from '../../../utils/digits';
import { resolveSaudiCityGeo } from '../../../utils/seoManager';
import { ALL_SAUDI_CITIES, normalizeCityName } from '../../../utils/cityUtils';
import { generateCleanStoreSlug } from '../../../utils/urlRouter';
import { MerchantCaptainsDirectory } from '../../admin/MerchantCaptainsDirectory';
import { LocationPickerModal } from '../../storefront/LocationPickerModal';

export type SettingsSectionId =
  | 'store'
  | 'payments'
  | 'shipping'
  | 'notifications'
  | 'policies'
  | 'advanced';

interface SettingsTabProps {
  editableSettings: StoreSettings;
  setEditableSettings: React.Dispatch<React.SetStateAction<StoreSettings>>;
  savedStoreName?: string;
  brand: {
    primaryColor: string;
    neutralColor: string;
    fontClass?: string;
  };
  storeId?: string;
  storeSlug: string;
  customSlugInput: string;
  setCustomSlugInput: (val: string) => void;
  slugFeedback: { status: 'idle' | 'valid' | 'error'; message?: string };
  setSlugFeedback: React.Dispatch<
    React.SetStateAction<{ status: 'idle' | 'valid' | 'error'; message?: string }>
  >;
  isSavingSlug: boolean;
  onSaveCustomSlug: () => void;
  onSyncSlugFromName?: () => void;
  isAiOptimizingSeo: boolean;
  onAiOptimizeSeo: () => void;
  uploadingStoreLogo: boolean;
  onStoreLogoUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  testSoundPlayed: boolean;
  onTestSound: () => void;
  desktopPermission: NotificationPermission;
  onRequestDesktopPermission: () => void;
  testTelegramLoading: boolean;
  testTelegramStatus: { type: 'success' | 'error'; message: string } | null;
  onTestTelegram: () => void;
  testWebhookLoading: boolean;
  testWebhookStatus: { type: 'success' | 'error'; message: string } | null;
  onTestWebhook: () => void;
  editablePolicies: StorePolicy[];
  setEditablePolicies: React.Dispatch<React.SetStateAction<StorePolicy[]>>;
  onSavePolicies: () => void;
  onSaveSettingsForm: (e: React.FormEvent) => void;
  onAddPromoCode: (code: string, type: 'percentage' | 'fixed', value: number) => void;
  onTogglePromoCode: (code: string) => void;
  onDeletePromoCode: (code: string) => void;
  onDownloadBackupJson?: () => void;
  onOpenRestoreBackupModal?: () => void;
  onExportCSV?: () => void;
  onOpenWhatsAppConnect?: () => void;
  isWhatsAppConnected?: boolean;
  initialSection?: SettingsSectionId;
  hasUnsavedChanges?: boolean;
  isPlatformOwner?: boolean;
  onOpenPlatformOwnerPortal?: (mode?: 'list' | 'create') => void;
}

const PLACEHOLDER_IBAN = 'SA0000000000000000000000';
const CUSTOM_CITY_OPTION = '__custom__';

const SaudiCityPickerField: React.FC<{
  value: string;
  onChange: (nextCity: string) => void;
  showEnglishLabel?: boolean;
  helperText?: string;
  compact?: boolean;
}> = ({ value, onChange, showEnglishLabel = false, helperText, compact = false }) => {
  const trimmedValue = (value || '').trim();
  const matchedPresetCity = useMemo(() => {
    if (!trimmedValue) return '';
    if (ALL_SAUDI_CITIES.includes(trimmedValue)) return trimmedValue;
    const norm = normalizeCityName(trimmedValue);
    if (!norm) return '';
    return ALL_SAUDI_CITIES.find((c) => normalizeCityName(c) === norm) || '';
  }, [trimmedValue]);

  const [manualMode, setManualMode] = useState<boolean>(
    () => Boolean(trimmedValue) && !matchedPresetCity
  );
  const [citySearch, setCitySearch] = useState('');
  const lastTypedRef = React.useRef<string | null>(null);

  useEffect(() => {
    if (matchedPresetCity && value !== lastTypedRef.current) {
      setManualMode(false);
    }
  }, [matchedPresetCity, value]);

  const isCustomActive = manualMode || (Boolean(trimmedValue) && !matchedPresetCity);
  const selectValue = isCustomActive ? CUSTOM_CITY_OPTION : matchedPresetCity || 'الرياض';

  const filteredCities = useMemo(() => {
    const q = citySearch.trim();
    if (!q) return ALL_SAUDI_CITIES;
    const normQ = normalizeCityName(q);
    const lowerQ = q.toLowerCase();
    return ALL_SAUDI_CITIES.filter((c) => {
      if (c.includes(q)) return true;
      if (normQ && normalizeCityName(c).includes(normQ)) return true;
      const geo = resolveSaudiCityGeo(c);
      return geo.cityEn.toLowerCase().includes(lowerQ);
    });
  }, [citySearch]);

  const selectOptions = useMemo(() => {
    if (!isCustomActive && selectValue && !filteredCities.includes(selectValue)) {
      return [selectValue, ...filteredCities];
    }
    return filteredCities;
  }, [filteredCities, isCustomActive, selectValue]);

  const handleSelectCity = (nextVal: string) => {
    if (nextVal === CUSTOM_CITY_OPTION) {
      lastTypedRef.current = '';
      setManualMode(true);
      onChange('');
      return;
    }
    lastTypedRef.current = null;
    setManualMode(false);
    setCitySearch('');
    onChange(nextVal);
  };

  return (
    <div className="space-y-2">
      <div className={compact ? 'space-y-2' : 'grid grid-cols-1 sm:grid-cols-2 gap-2'}>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={citySearch}
            onChange={(e) => setCitySearch(e.target.value)}
            placeholder="ابحث عن مدينتك (مثل: العلا، الرياض، جدة...)"
            className="w-full pr-8 pl-3 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-stone-800 placeholder:text-stone-400 focus:bg-white focus:border-blue-500 focus:outline-none"
          />
        </div>

        <select
          value={selectValue}
          onChange={(e) => handleSelectCity(e.target.value)}
          className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl font-bold text-stone-800 focus:bg-white focus:border-blue-500 focus:outline-none"
        >
          {selectOptions.map((c) => {
            const label = showEnglishLabel ? `${c} (${resolveSaudiCityGeo(c).cityEn})` : c;
            return (
              <option key={c} value={c}>
                {label}
              </option>
            );
          })}
          <option value={CUSTOM_CITY_OPTION}>مدينة أخرى (إدخال يدوي)</option>
        </select>
      </div>

      {citySearch.trim().length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {filteredCities.slice(0, 6).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => handleSelectCity(c)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                !isCustomActive && selectValue === c
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-blue-50/70 hover:bg-blue-100 text-blue-800 border-blue-200'
              }`}
            >
              {c}
            </button>
          ))}
          {filteredCities.length === 0 && (
            <button
              type="button"
              onClick={() => {
                const customName = citySearch.trim();
                lastTypedRef.current = customName;
                setManualMode(true);
                setCitySearch('');
                onChange(customName);
              }}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer"
            >
              استخدام "{citySearch.trim()}" كمدينة مخصصة
            </button>
          )}
        </div>
      )}

      {isCustomActive && (
        <input
          type="text"
          value={value}
          onChange={(e) => {
            lastTypedRef.current = e.target.value;
            setManualMode(true);
            onChange(e.target.value);
          }}
          placeholder="اكتب اسم المدينة أو المحافظة يدوياً (مثال: العلا، ضرماء...)"
          className="w-full px-3.5 py-2.5 bg-white border border-blue-300 rounded-xl font-bold text-stone-800 focus:border-blue-500 focus:outline-none"
        />
      )}

      {helperText && (
        <p className="text-[11px] text-stone-500 leading-relaxed flex items-start gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
          <span>{helperText}</span>
        </p>
      )}
    </div>
  );
};

const SAUDI_BANKS_PRESETS = [
  'مصرف الراجحي',
  'البنك الأهلي السعودي (SNB)',
  'مصرف الإنماء',
  'بنك الرياض',
  'بنك البلاد',
  'STC Bank',
];

function normalizeIban(raw: string): string {
  return normalizeArabicDigits(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function formatIbanGroups(raw: string): string {
  const clean = normalizeIban(raw);
  return clean.replace(/(.{4})/g, '$1 ').trim();
}

function validateIban(raw: string): {
  status: 'empty' | 'placeholder' | 'valid' | 'invalid';
  clean: string;
  message?: string;
} {
  const clean = normalizeIban(raw);
  if (!clean) {
    return {
      status: 'empty',
      clean,
      message: 'أدخل رقم الآيبان ليظهر لعملائك عند اختيار التحويل البنكي.',
    };
  }
  if (clean === PLACEHOLDER_IBAN || /^SA0+$/.test(clean)) {
    return {
      status: 'placeholder',
      clean,
      message:
        'هذا رقم آيبان افتراضي غير حقيقي — يرجى استبداله برقم الآيبان الفعلي لمتجرك ليظهر للعملاء في صفحة الدفع.',
    };
  }
  if (/^SA[0-9]{22}$/.test(clean)) {
    return { status: 'valid', clean };
  }
  if (/^(?!SA)[A-Z]{2}[0-9A-Z]{14,32}$/.test(clean)) {
    return { status: 'valid', clean };
  }
  return {
    status: 'invalid',
    clean,
    message: `صيغة الآيبان السعودي يجب أن تبدأ بـ SA متبوعة بـ 22 رقماً (المدخل حالياً: ${clean.length} / 24 خانة).`,
  };
}

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel?: string;
  accent?: 'emerald' | 'blue' | 'amber';
}> = ({ checked, onChange, ariaLabel, accent = 'emerald' }) => {
  const activeBg =
    accent === 'blue'
      ? 'bg-blue-600'
      : accent === 'amber'
      ? 'bg-amber-500'
      : 'bg-emerald-600';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      dir="ltr"
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-blue-500 ${
        checked ? activeBg : 'bg-stone-300'
      }`}
    >
      <span
        className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-5.5' : 'translate-x-1'
        }`}
      />
    </button>
  );
};

const StatusBadge: React.FC<{
  tone: 'connected' | 'sandbox' | 'incomplete' | 'disabled';
  label: string;
}> = ({ tone, label }) => {
  const styles = {
    connected: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    sandbox: 'bg-blue-50 text-blue-700 border-blue-200',
    incomplete: 'bg-amber-50 text-amber-800 border-amber-200',
    disabled: 'bg-stone-100 text-stone-500 border-stone-200',
  }[tone];

  const dot = {
    connected: 'bg-emerald-500',
    sandbox: 'bg-blue-500',
    incomplete: 'bg-amber-500',
    disabled: 'bg-stone-400',
  }[tone];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${styles}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      <span>{label}</span>
    </span>
  );
};

export const SettingsTab: React.FC<SettingsTabProps> = ({
  editableSettings,
  setEditableSettings,
  savedStoreName,
  brand,
  storeId,
  storeSlug,
  customSlugInput,
  setCustomSlugInput,
  slugFeedback,
  setSlugFeedback,
  isSavingSlug,
  onSaveCustomSlug,
  onSyncSlugFromName,
  isAiOptimizingSeo,
  onAiOptimizeSeo,
  uploadingStoreLogo,
  onStoreLogoUpload,
  testSoundPlayed,
  onTestSound,
  desktopPermission,
  onRequestDesktopPermission,
  testTelegramLoading,
  testTelegramStatus,
  onTestTelegram,
  testWebhookLoading,
  testWebhookStatus,
  onTestWebhook,
  editablePolicies,
  setEditablePolicies,
  onSavePolicies,
  onSaveSettingsForm,
  onAddPromoCode,
  onTogglePromoCode,
  onDeletePromoCode,
  onDownloadBackupJson,
  onOpenRestoreBackupModal,
  onExportCSV,
  onOpenWhatsAppConnect,
  isWhatsAppConnected,
  initialSection,
  hasUnsavedChanges,
  isPlatformOwner = false,
  onOpenPlatformOwnerPortal,
}) => {
  const derivedSlugFromName = useMemo(() => {
    const trimmed = (editableSettings.storeName || '').trim();
    if (!trimmed) return '';
    return generateCleanStoreSlug(trimmed, 'shop');
  }, [editableSettings.storeName]);
  const isStoreNameEdited =
    savedStoreName !== undefined &&
    (editableSettings.storeName || '').trim() !== (savedStoreName || '').trim();

  const [activeSection, setActiveSection] = useState<SettingsSectionId>(
    initialSection || 'store'
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [previewModeTab, setPreviewModeTab] = useState<'google' | 'whatsapp'>('google');
  const [showMoyasarGuide, setShowMoyasarGuide] = useState(false);
  const [showPaylinkGuide, setShowPaylinkGuide] = useState(false);
  const [showPaylinkSecret, setShowPaylinkSecret] = useState(false);
  const [showMoyasarSecret, setShowMoyasarSecret] = useState(false);
  const [showTelegramToken, setShowTelegramToken] = useState(false);
  const [paylinkVerifyStatus, setPaylinkVerifyStatus] = useState<{
    type: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);
  const [moyasarVerifyStatus, setMoyasarVerifyStatus] = useState<{
    type: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);
  const [newPromoCode, setNewPromoCode] = useState('');
  const [newPromoType, setNewPromoType] = useState<'percentage' | 'fixed'>('percentage');
  const [newPromoValue, setNewPromoValue] = useState<number>(10);
  const [showStoreLocationPicker, setShowStoreLocationPicker] = useState(false);
  const [storeLocationPickerTarget, setStoreLocationPickerTarget] = useState<
    'warehouse' | 'pickup'
  >('warehouse');
  const [pushStatus, setPushStatus] = useState<PushRegistrationStatus | null>(null);
  const [pushActionLoading, setPushActionLoading] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [offPlatformTestLoading, setOffPlatformTestLoading] = useState(false);
  const [offPlatformTestStatus, setOffPlatformTestStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (activeSection !== 'notifications') return;
    let cancelled = false;
    getPushStatus()
      .then((status: PushRegistrationStatus) => {
        if (!cancelled) setPushStatus(status);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeSection]);

  const effectiveStoreId = storeId || storeSlug;

  const handleToggleMerchantPush = async () => {
    if (!effectiveStoreId) return;
    setPushActionLoading(true);
    setPushFeedback(null);
    try {
      if (pushStatus?.registered) {
        const disabled = await disableMerchantPushNotifications(effectiveStoreId);
        const refreshed = await getPushStatus();
        setPushStatus(refreshed);
        setPushFeedback(
          disabled
            ? { type: 'success', message: 'تم إيقاف إشعارات الدفع الفورية لهذا الجهاز.' }
            : { type: 'error', message: 'تعذر إيقاف إشعارات هذا الجهاز. حاول مرة أخرى.' }
        );
      } else {
        const nextStatus = await enableMerchantPushNotifications(effectiveStoreId);
        setPushStatus(nextStatus);
        if (nextStatus.registered) {
          setPushFeedback({
            type: 'success',
            message: 'تم تفعيل إشعارات الطلبات الفورية لهذا الجهاز بنجاح! ستصلك التنبيهات حتى عند إغلاق المتجر.',
          });
        } else {
          setPushFeedback({
            type: 'error',
            message:
              nextStatus.error ||
              (nextStatus.permission === 'denied'
                ? 'تم حظر إذن الإشعارات في المتصفح/الجهاز. يرجى تفعيله من إعدادات المتصفح.'
                : 'تعذر تفعيل إشعارات الدفع الفورية حالياً.'),
          });
        }
      }
    } catch (err: any) {
      setPushFeedback({
        type: 'error',
        message: err?.message || 'حدث خطأ أثناء تحديث حالة الإشعارات.',
      });
    } finally {
      setPushActionLoading(false);
    }
  };

  const handleSendOffPlatformTest = async () => {
    if (!effectiveStoreId) return;
    setOffPlatformTestLoading(true);
    setOffPlatformTestStatus(null);
    try {
      const res = await sendTestMerchantNotification(effectiveStoreId);
      if (res.ok) {
        setOffPlatformTestStatus({
          type: 'success',
          message: 'تم إرسال إشعار تجريبي عبر القنوات المفعّلة بنجاح! ⚡',
        });
      } else {
        setOffPlatformTestStatus({
          type: 'error',
          message: res.error || 'تعذر إرسال الإشعار التجريبي. تأكد من تفعيل قناة واحدة على الأقل وحفظ الإعدادات.',
        });
      }
    } catch (err: any) {
      setOffPlatformTestStatus({
        type: 'error',
        message: err?.message || 'تعذر الاتصال بخدمة الإشعارات.',
      });
    } finally {
      setOffPlatformTestLoading(false);
    }
  };

  useEffect(() => {
    if (initialSection) {
      setActiveSection(initialSection);
    }
  }, [initialSection]);

  const appOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://your-store.example.com';
  const appHost =
    typeof window !== 'undefined' && window.location?.host
      ? window.location.host
      : 'your-store.example.com';

  const paylinkWebhookUrl = `${appOrigin}/api/paylinkWebhook`;
  const moyasarWebhookUrl = `${appOrigin}/api/moyasarWebhook`;

  const handleCopy = (key: string, text: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleInternalAddPromo = () => {
    if (!newPromoCode.trim()) return;
    onAddPromoCode(newPromoCode.trim().toUpperCase(), newPromoType, newPromoValue);
    setNewPromoCode('');
  };

  // Payment methods derived state
  const currentMethods = useMemo(
    () =>
      Array.isArray(editableSettings.paymentMethods)
        ? editableSettings.paymentMethods
        : [
            'الدفع عند الاستلام (Cash on Delivery)',
            'تحويل بنكي فوري (Bank Transfer)',
            'بطاقات مدى / فيزا / Apple Pay',
          ],
    [editableSettings.paymentMethods]
  );

  const hasCod = currentMethods.some(
    (m) =>
      m.includes('الاستلام') ||
      m.toLowerCase().includes('cod') ||
      m.toLowerCase().includes('cash')
  );
  const hasBank = currentMethods.some(
    (m) =>
      m.includes('بنكي') ||
      m.includes('تحويل') ||
      m.toLowerCase().includes('bank')
  );
  const hasCard =
    editableSettings.enableOnlinePayments !== false &&
    currentMethods.some(
      (m) =>
        m.includes('مدى') ||
        m.includes('بطاق') ||
        m.toLowerCase().includes('card') ||
        m.toLowerCase().includes('apple')
    );

  const activeOnlineProvider: 'paylink' | 'moyasar' =
    editableSettings.paymentLinkProvider === 'moyasar' ? 'moyasar' : 'paylink';

  const ibanValidation = validateIban(editableSettings.bankDetails?.iban || '');

  const bankDetailsSafe = editableSettings.bankDetails || {
    bankName: '',
    accountHolder: '',
    iban: '',
  };

  const updateBankDetails = (
    patch: Partial<{ bankName: string; accountHolder: string; iban: string }>
  ) => {
    setEditableSettings((prev) => ({
      ...prev,
      bankDetails: {
        bankName: prev.bankDetails?.bankName || '',
        accountHolder: prev.bankDetails?.accountHolder || '',
        iban: prev.bankDetails?.iban || '',
        ...patch,
      },
    }));
  };

  const ensureCardMethodInList = (methods: string[], enable: boolean): string[] => {
    const withoutCard = methods.filter(
      (m) =>
        !(
          m.includes('مدى') ||
          m.includes('بطاق') ||
          m.toLowerCase().includes('card') ||
          m.toLowerCase().includes('apple')
        )
    );
    if (enable) {
      return [...withoutCard, 'بطاقات مدى / فيزا / Apple Pay'];
    }
    return withoutCard.length > 0
      ? withoutCard
      : ['الدفع عند الاستلام (Cash on Delivery)'];
  };

  const togglePaymentOption = (
    type: 'cod' | 'bank' | 'card',
    canonicalLabel: string,
    checked: boolean
  ) => {
    const filtered = currentMethods.filter((m) => {
      if (type === 'cod') {
        return !(
          m.includes('الاستلام') ||
          m.toLowerCase().includes('cod') ||
          m.toLowerCase().includes('cash')
        );
      }
      if (type === 'bank') {
        return !(
          m.includes('بنكي') ||
          m.includes('تحويل') ||
          m.toLowerCase().includes('bank')
        );
      }
      return !(
        m.includes('مدى') ||
        m.includes('بطاق') ||
        m.toLowerCase().includes('card') ||
        m.toLowerCase().includes('apple')
      );
    });

    const nextMethods = checked ? [...filtered, canonicalLabel] : filtered;
    if (nextMethods.length === 0) {
      return; // Keep at least one payment method enabled
    }

    setEditableSettings({
      ...editableSettings,
      paymentMethods: nextMethods,
      ...(type === 'card' ? { enableOnlinePayments: checked } : {}),
    });
  };

  const selectOnlineGateway = (provider: 'paylink' | 'moyasar') => {
    const nextMethods = ensureCardMethodInList(currentMethods, true);
    setEditableSettings({
      ...editableSettings,
      enableOnlinePayments: true,
      paymentLinkProvider: provider,
      paymentMethods: nextMethods,
    });
  };

  // Payment status badges
  const bankStatus: { tone: 'connected' | 'incomplete' | 'disabled'; label: string } = !hasBank
    ? { tone: 'disabled', label: 'معطّل' }
    : ibanValidation.status === 'valid' && Boolean(bankDetailsSafe.bankName.trim())
    ? { tone: 'connected', label: 'متصل ومفعّل' }
    : { tone: 'incomplete', label: 'بيانات ناقصة' };

  const paylinkHasKeys = Boolean(
    editableSettings.paylinkApiId?.trim() && editableSettings.paylinkSecretKey?.trim()
  );
  const paylinkIsTest = editableSettings.paylinkTestMode !== false;
  const paylinkIsActive = hasCard && activeOnlineProvider === 'paylink';

  const paylinkStatus: {
    tone: 'connected' | 'sandbox' | 'incomplete' | 'disabled';
    label: string;
  } = !paylinkIsActive
    ? { tone: 'disabled', label: hasCard ? 'بوابة احتياطية' : 'معطّل' }
    : !paylinkHasKeys
    ? { tone: 'incomplete', label: 'بيانات ناقصة' }
    : paylinkIsTest
    ? { tone: 'sandbox', label: 'متصل (تجريبي)' }
    : { tone: 'connected', label: 'متصل (مباشر Live)' };

  const moyasarPub = (editableSettings.moyasarPublishableKey || '').trim();
  const moyasarSec = (editableSettings.moyasarSecretKey || '').trim();
  const moyasarIsTest = editableSettings.moyasarTestMode !== false;
  const moyasarIsActive = hasCard && activeOnlineProvider === 'moyasar';
  const moyasarPrefixMismatch =
    (moyasarPub &&
      ((moyasarIsTest && moyasarPub.startsWith('pk_live_')) ||
        (!moyasarIsTest && moyasarPub.startsWith('pk_test_')))) ||
    (moyasarSec &&
      ((moyasarIsTest && moyasarSec.startsWith('sk_live_')) ||
        (!moyasarIsTest && moyasarSec.startsWith('sk_test_'))));

  const moyasarStatus: {
    tone: 'connected' | 'sandbox' | 'incomplete' | 'disabled';
    label: string;
  } = !moyasarIsActive
    ? { tone: 'disabled', label: hasCard ? 'بوابة احتياطية' : 'معطّل' }
    : !moyasarPub || !moyasarPub.startsWith('pk_') || Boolean(moyasarPrefixMismatch)
    ? { tone: 'incomplete', label: 'بيانات ناقصة' }
    : moyasarIsTest
    ? { tone: 'sandbox', label: 'متصل (تجريبي)' }
    : { tone: 'connected', label: 'متصل (مباشر Live)' };

  const paymentsNeedsAttention =
    (hasBank && ibanValidation.status !== 'valid') ||
    (paylinkIsActive && !paylinkHasKeys) ||
    (moyasarIsActive && (!moyasarPub || Boolean(moyasarPrefixMismatch)));

  const handleVerifyPaylinkKeys = () => {
    const apiId = (editableSettings.paylinkApiId || '').trim();
    const secret = (editableSettings.paylinkSecretKey || '').trim();
    if (!apiId || !secret) {
      setPaylinkVerifyStatus({
        type: 'error',
        message: 'يرجى إدخال معرف التطبيق (API ID) والمفتاح السري (Secret Key) أولاً.',
      });
      return;
    }
    if (secret.length < 12) {
      setPaylinkVerifyStatus({
        type: 'error',
        message: 'المفتاح السري يبدو قصيراً جداً. تأكد من نسخه بالكامل من لوحة تحكم Paylink.',
      });
      return;
    }
    const isDemoCreds = apiId === 'APP_ID_1123453311';
    if (isDemoCreds && !paylinkIsTest) {
      setPaylinkVerifyStatus({
        type: 'warning',
        message:
          'أنت تستخدم بيانات Paylink التجريبية الافتراضية مع وضع الإنتاج (Live). بدّل إلى وضع الاختبار أو أدخل مفاتيح حسابك الحقيقية.',
      });
      return;
    }
    setPaylinkVerifyStatus({
      type: 'success',
      message: paylinkIsTest
        ? 'صيغة مفاتيح بايلينك صحيحة وجاهزة للعمل في بيئة الاختبار (Sandbox). لا تنسَ الضغط على "حفظ التغييرات".'
        : 'صيغة مفاتيح بايلينك صحيحة وجاهزة للعمل في الوضع المباشر (Live). لا تنسَ الضغط على "حفظ التغييرات".',
    });
  };

  const handleVerifyMoyasarKeys = () => {
    if (!moyasarPub) {
      setMoyasarVerifyStatus({
        type: 'error',
        message: 'يرجى إدخال المفتاح العام (Publishable Key) الذي يبدأ بـ pk_live_ أو pk_test_.',
      });
      return;
    }
    if (!moyasarPub.startsWith('pk_test_') && !moyasarPub.startsWith('pk_live_')) {
      setMoyasarVerifyStatus({
        type: 'error',
        message: 'صيغة المفتاح العام غير صحيحة؛ يجب أن يبدأ بـ pk_test_ أو pk_live_.',
      });
      return;
    }
    if (moyasarSec && !moyasarSec.startsWith('sk_test_') && !moyasarSec.startsWith('sk_live_')) {
      setMoyasarVerifyStatus({
        type: 'error',
        message: 'صيغة المفتاح السري غير صحيحة؛ يجب أن يبدأ بـ sk_test_ أو sk_live_.',
      });
      return;
    }
    if (moyasarPrefixMismatch) {
      setMoyasarVerifyStatus({
        type: 'warning',
        message: moyasarIsTest
          ? 'المفاتيح المدخلة هي مفاتيح إنتاج (live) بينما وضع الاختبار (Sandbox) مفعّل. يرجى مطابقة الوضع مع المفاتيح.'
          : 'المفاتيح المدخلة هي مفاتيح اختبار (test) بينما الوضع المباشر (Live) مفعّل. يرجى مطابقة الوضع مع المفاتيح.',
      });
      return;
    }
    if (!moyasarSec) {
      setMoyasarVerifyStatus({
        type: 'warning',
        message:
          'المفتاح العام صالح، ولكن يُنصح بإدخال المفتاح السري (sk_...) لضمان التحقق السيرفري والاسترجاع الآمن.',
      });
      return;
    }
    setMoyasarVerifyStatus({
      type: 'success',
      message: moyasarIsTest
        ? 'مفاتيح ميسّر متطابقة وجاهزة للعمل في بيئة الاختبار (Test Mode). لا تنسَ الضغط على "حفظ التغييرات".'
        : 'مفاتيح ميسّر متطابقة وجاهزة للعمل في الوضع المباشر (Live Mode). لا تنسَ الضغط على "حفظ التغييرات".',
    });
  };

  const navItems: {
    id: SettingsSectionId;
    label: string;
    subtitle: string;
    icon: React.ReactNode;
    alert?: boolean;
  }[] = [
    {
      id: 'store',
      label: 'بيانات المتجر والهوية',
      subtitle: 'الاسم، الشعار، التواصل',
      icon: <Store className="w-4 h-4" />,
    },
    {
      id: 'payments',
      label: 'الدفع والتحويل البنكي',
      subtitle: 'الآيبان، بايلينك، ميسّر',
      icon: <CreditCard className="w-4 h-4" />,
      alert: paymentsNeedsAttention,
    },
    {
      id: 'shipping',
      label: 'الشحن والتوصيل',
      subtitle: 'الأسعار، النطاق، المناديب',
      icon: <Truck className="w-4 h-4" />,
    },
    {
      id: 'notifications',
      label: 'واتساب والتنبيهات',
      subtitle: 'واتساب QR، تليجرام، ويب هوك',
      icon: <Bell className="w-4 h-4" />,
    },
    {
      id: 'policies',
      label: 'السياسات والضريبة',
      subtitle: 'ZATCA، الضمان، الاسترجاع',
      icon: <FileText className="w-4 h-4" />,
    },
    {
      id: 'advanced',
      label: 'النطاق، SEO والكوبونات',
      subtitle: 'الدومين، الكوبونات، النسخ الاحتياطي',
      icon: <SlidersHorizontal className="w-4 h-4" />,
    },
  ];

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Unified Top Section-Switcher Pill Bar (Desktop & Mobile) */}
      <div className="sticky top-14 z-20 bg-white/95 backdrop-blur-md rounded-2xl border border-stone-200/90 p-2.5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="أقسام إعدادات المتجر"
          className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5 lg:pb-0"
        >
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveSection(item.id)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer border shrink-0 ${
                  isActive
                    ? 'text-white shadow-2xs border-transparent'
                    : 'bg-stone-50/80 text-stone-700 border-stone-200/80 hover:bg-stone-100'
                }`}
                style={isActive ? { backgroundColor: brand.primaryColor } : undefined}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.alert && (
                  <span
                    className="w-2 h-2 rounded-full bg-amber-400 ring-2 ring-amber-200/80 shrink-0"
                    title="يحتاج استكمال بيانات"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Inline Save Status & Quick Save Button */}
        <div className="flex items-center justify-between lg:justify-end gap-2 border-t lg:border-t-0 border-stone-100 pt-2 lg:pt-0 shrink-0">
          {hasUnsavedChanges ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              <span>تغييرات غير محفوظة</span>
            </span>
          ) : (
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
              محفوظ ✓
            </span>
          )}
          <button
            type="button"
            onClick={(e) => onSaveSettingsForm(e)}
            className="py-2 px-4 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>حفظ الإعدادات</span>
          </button>
        </div>
      </div>

      {/* Main Focused Settings Content */}
      <div className="space-y-6 min-w-0">
        <form onSubmit={onSaveSettingsForm} className="space-y-6">
            {/* ============================================================== */}
            {/* SECTION 1: STORE INFO & BRANDING                               */}
            {/* ============================================================== */}
            {activeSection === 'store' && (
              <div className="space-y-5 animate-in fade-in duration-150">
                <div className="bg-white p-6 rounded-3xl border border-stone-200 space-y-5">
                  <div className="border-b border-stone-100 pb-3">
                    <h3 className="text-base font-black text-stone-900 flex items-center gap-2">
                      <Store className="w-4 h-4 text-[#2563EB]" />
                      <span>بيانات المتجر والهوية</span>
                    </h3>
                    <p className="text-xs text-stone-500 mt-0.5">
                      الاسم، الشعار، العملة، النصوص الترحيبية ووسائل التواصل التي يراها عملاؤك في المتجر
                    </p>
                  </div>

                  {/* Store Open/Closed & Order Acceptance Card */}
                  <div
                    className={`p-4 rounded-2xl border space-y-3 transition-colors ${
                      editableSettings.isStoreClosed
                        ? 'bg-rose-50/70 border-rose-200'
                        : 'bg-emerald-50/50 border-emerald-200/80'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                              editableSettings.isStoreClosed ? 'bg-rose-500' : 'bg-emerald-500'
                            }`}
                          />
                          <h4 className="text-sm font-black text-stone-900">
                            حالة المتجر واستقبال الطلبات
                          </h4>
                        </div>
                        <p className="text-[11px] text-stone-600 leading-relaxed">
                          {editableSettings.isStoreClosed
                            ? 'المتجر مغلق حالياً: يمكن للعملاء تصفح المنتجات وتتبع طلباتهم السابقة، لكن لا يمكنهم إنشاء طلبات جديدة.'
                            : 'المتجر مفتوح ويستقبل الطلبات الجديدة بشكل طبيعي.'}
                        </p>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(editableSettings.isStoreClosed)}
                        onClick={() =>
                          setEditableSettings({
                            ...editableSettings,
                            isStoreClosed: !Boolean(editableSettings.isStoreClosed),
                          })
                        }
                        className={`px-4 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer shrink-0 flex items-center gap-2 ${
                          editableSettings.isStoreClosed
                            ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-600'
                            : 'bg-white hover:bg-stone-50 text-stone-800 border-stone-300'
                        }`}
                      >
                        <span>
                          {editableSettings.isStoreClosed
                            ? 'مغلق — اضغط لفتح المتجر'
                            : 'إغلاق المتجر وإيقاف الطلبات'}
                        </span>
                      </button>
                    </div>

                    <div className="text-xs">
                      <label className="block font-bold text-stone-700 mb-1">
                        رسالة إغلاق المتجر (اختياري)
                      </label>
                      <input
                        type="text"
                        value={editableSettings.storeClosedMessage || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            storeClosedMessage: e.target.value,
                          })
                        }
                        placeholder="مثال: نعود لاستقبال الطلبات غداً الساعة 9 صباحاً"
                        className="w-full px-3.5 py-2 bg-white border border-stone-200 rounded-xl focus:border-blue-500 focus:outline-none text-xs"
                      />
                    </div>
                  </div>

                  {/* Logo Upload Bar */}
                  <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-3">
                      <div
                        className="w-14 h-14 rounded-2xl flex items-center justify-center font-bold text-lg text-white shadow-xs overflow-hidden shrink-0 border border-stone-200"
                        style={{
                          backgroundColor: editableSettings.logoUrl
                            ? '#FFFFFF'
                            : brand.primaryColor,
                        }}
                      >
                        {editableSettings.logoUrl ? (
                          <img
                            src={editableSettings.logoUrl}
                            alt="Logo"
                            className="w-full h-full object-contain p-1"
                          />
                        ) : (
                          <span>{editableSettings.logoLetter || 'S'}</span>
                        )}
                      </div>
                      <div>
                        <div className="font-bold text-stone-900">شعار المتجر (Logo)</div>
                        <p className="text-[11px] text-stone-500 mt-0.5">
                          ارفع صورة شعار متجرك بخلفية شفافة أو بيضاء لظهور أنيق في الواجهة والفواتير
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <label className="px-3.5 py-2 bg-white hover:bg-stone-100 border border-stone-200 rounded-xl font-bold text-stone-700 flex items-center gap-1.5 cursor-pointer transition-colors">
                        <Upload className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>{uploadingStoreLogo ? 'جاري الرفع...' : 'رفع الشعار'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={onStoreLogoUpload}
                          className="hidden"
                        />
                      </label>
                      {editableSettings.logoUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditableSettings({ ...editableSettings, logoUrl: '' })
                          }
                          className="p-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl cursor-pointer transition-colors"
                          title="إزالة الشعار"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Primary Store Info Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                    <div className="sm:col-span-2">
                      <label className="block font-bold text-stone-700 mb-1.5">
                        اسم المتجر
                      </label>
                      <input
                        type="text"
                        required
                        value={editableSettings.storeName}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            storeName: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:bg-white focus:border-blue-500 focus:outline-none"
                      />
                      {storeSlug !== 'aurora' &&
                        derivedSlugFromName &&
                        derivedSlugFromName !== storeSlug && (
                          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-blue-700 bg-blue-50/80 border border-blue-200/80 rounded-xl px-2.5 py-1.5">
                            <span className="flex items-center gap-1.5 min-w-0">
                              <Link2 className="w-3.5 h-3.5 shrink-0 text-blue-600" />
                              <span className="truncate">
                                {isStoreNameEdited
                                  ? 'سيتحدث رابط المتجر تلقائياً عند الحفظ إلى:'
                                  : 'الرابط المقترح حسب اسم المتجر:'}
                              </span>
                              <code className="font-mono font-bold text-blue-900" dir="ltr">
                                /?store={derivedSlugFromName}
                              </code>
                            </span>
                            {!isStoreNameEdited && onSyncSlugFromName && (
                              <button
                                type="button"
                                onClick={onSyncSlugFromName}
                                disabled={isSavingSlug}
                                className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-[10px] transition-colors cursor-pointer shrink-0"
                              >
                                {isSavingSlug ? 'جاري التحديث...' : 'مزامنة الرابط مع الاسم'}
                              </button>
                            )}
                          </div>
                        )}
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">العملة</label>
                      <input
                        type="text"
                        value={editableSettings.currency}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            currency: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:bg-white focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block font-bold text-stone-700 mb-1.5">
                        وصف المتجر المختصر (Tagline)
                      </label>
                      <input
                        type="text"
                        value={editableSettings.tagline}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            tagline: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:bg-white focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block font-bold text-stone-700 mb-1.5">
                        مدينة المتجر الرئيسية
                      </label>
                      <SaudiCityPickerField
                        value={editableSettings.city ?? editableSettings.geoCity ?? 'الرياض'}
                        onChange={(nextCity) =>
                          setEditableSettings((prev) => ({
                            ...prev,
                            city: nextCity,
                            geoCity: nextCity,
                          }))
                        }
                        helperText="سيظهر كباتن التوصيل النشطون في هذه المدينة تلقائياً لتوصيل طلبات متجرك وتحديد نطاق الشحن وظهور المتجر في البحث المحلي."
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block font-bold text-stone-700 mb-1.5">
                        عنوان البانر الترحيبي (Hero Title)
                      </label>
                      <input
                        type="text"
                        value={editableSettings.heroTitle || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            heroTitle: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:bg-white focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block font-bold text-stone-700 mb-1.5">
                        شريط الإعلانات العلوي (Announcement Bar)
                      </label>
                      <input
                        type="text"
                        value={editableSettings.announcementText}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            announcementText: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:bg-white focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Contact & Social Card */}
                <div className="bg-white p-6 rounded-3xl border border-stone-200 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-100 pb-3">
                    <div>
                      <h4 className="text-sm font-bold text-stone-900">
                        قنوات التواصل وحسابات السوشيال ميديا
                      </h4>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        تُستخدم لاستقبال طلبات العملاء وإظهارها في أسفل المتجر والفاتورة
                      </p>
                    </div>
                    {onOpenWhatsAppConnect && (
                      <button
                        type="button"
                        onClick={onOpenWhatsAppConnect}
                        className={`text-xs font-bold px-3 py-1.5 rounded-xl border transition-colors flex items-center gap-1.5 cursor-pointer self-start sm:self-auto ${
                          isWhatsAppConnected
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                        }`}
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                        <span>
                          {isWhatsAppConnected ? 'واتساب متصل بالخلفية' : 'ربط واتساب (QR)'}
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">
                        رقم الواتساب لاستقبال الطلبات (دولي بدون +)
                      </label>
                      <input
                        type="text"
                        value={editableSettings.whatsappNumber}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            whatsappNumber: normalizeArabicDigits(e.target.value),
                          })
                        }
                        placeholder="9665XXXXXXXX"
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl font-mono focus:bg-white focus:border-blue-500 focus:outline-none"
                        dir="ltr"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">
                        البريد الإلكتروني لخدمة العملاء
                      </label>
                      <input
                        type="email"
                        value={editableSettings.supportEmail}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            supportEmail: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:bg-white focus:border-blue-500 focus:outline-none"
                        dir="ltr"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">
                        حساب انستقرام (اختياري)
                      </label>
                      <input
                        type="text"
                        value={editableSettings.instagramHandle || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            instagramHandle: e.target.value,
                          })
                        }
                        placeholder="@yourstore"
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl font-mono focus:bg-white focus:border-blue-500 focus:outline-none"
                        dir="ltr"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">
                        حساب تيك توك (اختياري)
                      </label>
                      <input
                        type="text"
                        value={editableSettings.tiktokHandle || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            tiktokHandle: e.target.value,
                          })
                        }
                        placeholder="@yourstore"
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl font-mono focus:bg-white focus:border-blue-500 focus:outline-none"
                        dir="ltr"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* SECTION 2: PAYMENTS & BANK TRANSFER (FLAGSHIP REDESIGN)        */}
            {/* ============================================================== */}
            {activeSection === 'payments' && (
              <div className="space-y-5 animate-in fade-in duration-150">
                {/* Header & Summary Strip */}
                <div className="bg-white p-5 sm:p-6 rounded-3xl border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base font-black text-stone-900 flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-[#2563EB]" />
                      <span>وسائل الدفع والتحويل البنكي</span>
                    </h3>
                    <p className="text-xs text-stone-500 mt-0.5">
                      فعّل طرق الدفع المناسبة لمتجرك، وأدخل رقم الآيبان أو اربط بوابة الدفع الإلكتروني (بايلينك أو ميسّر)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge
                      tone={bankStatus.tone}
                      label={`التحويل البنكي: ${bankStatus.label}`}
                    />
                    <StatusBadge
                      tone={
                        activeOnlineProvider === 'moyasar'
                          ? moyasarStatus.tone
                          : paylinkStatus.tone
                      }
                      label={`الدفع الإلكتروني (${
                        activeOnlineProvider === 'moyasar' ? 'ميسّر' : 'بايلينك'
                      }): ${
                        activeOnlineProvider === 'moyasar'
                          ? moyasarStatus.label
                          : paylinkStatus.label
                      }`}
                    />
                  </div>
                </div>

                {/* CARD 1: BANK TRANSFER / IBAN */}
                <div className="bg-white rounded-3xl border border-stone-200 overflow-hidden shadow-2xs">
                  <div className="p-5 sm:p-6 flex items-start sm:items-center justify-between gap-4 border-b border-stone-100">
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                        <Building2 className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-black text-stone-900">
                            التحويل البنكي (IBAN)
                          </h4>
                          <StatusBadge tone={bankStatus.tone} label={bankStatus.label} />
                        </div>
                        <p className="text-xs text-stone-500 mt-0.5">
                          يحوّل العميل المبلغ لحسابك البنكي مباشرة ويرفق صورة الإيصال للمراجعة والاعتماد
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={hasBank}
                      onChange={(checked) =>
                        togglePaymentOption(
                          'bank',
                          'تحويل بنكي فوري (Bank Transfer)',
                          checked
                        )
                      }
                      ariaLabel="تفعيل التحويل البنكي"
                    />
                  </div>

                  {hasBank && (
                    <div className="p-5 sm:p-6 space-y-5">
                      {/* Warning if IBAN missing or placeholder */}
                      {ibanValidation.status !== 'valid' && (
                        <div
                          className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2.5 ${
                            ibanValidation.status === 'placeholder' ||
                            ibanValidation.status === 'invalid'
                              ? 'bg-amber-50 border-amber-200 text-amber-900'
                              : 'bg-blue-50 border-blue-200 text-blue-900'
                          }`}
                        >
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                          <div className="space-y-0.5">
                            <span className="font-bold block">
                              {ibanValidation.status === 'placeholder'
                                ? 'تنبيه: رقم الآيبان الحالي افتراضي ولن يظهر للعملاء'
                                : ibanValidation.status === 'invalid'
                                ? 'تحقق من صيغة رقم الآيبان'
                                : 'أكمل بيانات حسابك البنكي ليظهر للعملاء'}
                            </span>
                            <p className="text-[11px] leading-relaxed">
                              {ibanValidation.message}
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                        {/* Left: Bank Transfer Form Fields */}
                        <div className="space-y-4 text-xs">
                          <div>
                            <label className="block font-bold text-stone-800 mb-1.5">
                              اسم البنك <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="text"
                              value={bankDetailsSafe.bankName}
                              onChange={(e) =>
                                updateBankDetails({ bankName: e.target.value })
                              }
                              placeholder="مثال: مصرف الراجحي"
                              className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:bg-white focus:border-emerald-500 focus:outline-none"
                            />
                            <div className="flex flex-wrap gap-1.5 mt-2">
                              {SAUDI_BANKS_PRESETS.map((bank) => (
                                <button
                                  key={bank}
                                  type="button"
                                  onClick={() => updateBankDetails({ bankName: bank })}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                                    bankDetailsSafe.bankName === bank
                                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                      : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                                  }`}
                                >
                                  {bank}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div>
                            <label className="block font-bold text-stone-800 mb-1.5">
                              اسم صاحب الحساب / المؤسسة <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="text"
                              value={bankDetailsSafe.accountHolder}
                              onChange={(e) =>
                                updateBankDetails({ accountHolder: e.target.value })
                              }
                              placeholder="مثال: مؤسسة متجر النور للتجارة"
                              className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:bg-white focus:border-emerald-500 focus:outline-none"
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between mb-1.5">
                              <label className="font-bold text-stone-800">
                                رقم الآيبان (IBAN) <span className="text-rose-500">*</span>
                              </label>
                              <span
                                className={`text-[10px] font-mono font-bold ${
                                  ibanValidation.status === 'valid'
                                    ? 'text-emerald-600'
                                    : ibanValidation.status === 'invalid' ||
                                      ibanValidation.status === 'placeholder'
                                    ? 'text-amber-600'
                                    : 'text-stone-400'
                                }`}
                              >
                                {ibanValidation.status === 'valid'
                                  ? 'آيبان صالح ✓'
                                  : `${ibanValidation.clean.length} / 24 خانة (SA + 22 رقماً)`}
                              </span>
                            </div>
                            <div className="relative">
                              <input
                                type="text"
                                value={bankDetailsSafe.iban}
                                onChange={(e) => {
                                  const cleaned = normalizeIban(e.target.value);
                                  updateBankDetails({ iban: cleaned });
                                }}
                                placeholder="SA0380000000608010167519"
                                maxLength={34}
                                className={`w-full px-3.5 py-2.5 bg-stone-50 border rounded-xl font-mono text-xs tracking-wider focus:bg-white focus:outline-none ${
                                  ibanValidation.status === 'valid'
                                    ? 'border-emerald-300 focus:border-emerald-500'
                                    : ibanValidation.status === 'invalid' ||
                                      ibanValidation.status === 'placeholder'
                                    ? 'border-amber-300 focus:border-amber-500'
                                    : 'border-stone-200 focus:border-blue-500'
                                }`}
                                dir="ltr"
                              />
                            </div>
                            <p className="text-[11px] text-stone-400 mt-1">
                              مثال لصيغة الآيبان السعودي:{' '}
                              <span className="font-mono" dir="ltr">
                                SA03 8000 0000 6080 1016 7519
                              </span>
                            </p>
                          </div>
                        </div>

                        {/* Right: Live Checkout Preview */}
                        <div className="rounded-2xl border border-stone-200 bg-stone-50/80 p-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-black text-stone-700 flex items-center gap-1.5">
                              <Eye className="w-3.5 h-3.5 text-blue-600" />
                              <span>معاينة ما سيراه العميل عند الدفع</span>
                            </span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-white border border-stone-200 text-stone-500 font-bold">
                              Checkout Preview
                            </span>
                          </div>

                          <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 shadow-2xs">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold text-stone-900">
                                {bankDetailsSafe.bankName.trim() || 'اسم البنك غير محدد'}
                              </span>
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                الحساب الرسمي
                              </span>
                            </div>

                            <div className="text-xs text-stone-600">
                              <span>المستفيد: </span>
                              <span className="font-bold text-stone-900">
                                {bankDetailsSafe.accountHolder.trim() ||
                                  editableSettings.storeName ||
                                  'اسم صاحب الحساب'}
                              </span>
                            </div>

                            {ibanValidation.status === 'valid' ? (
                              <div className="flex items-center justify-between gap-2 bg-stone-50 px-3 py-2.5 rounded-xl border border-stone-200">
                                <code
                                  className="text-xs font-mono font-bold text-stone-900 tracking-wide break-all"
                                  dir="ltr"
                                >
                                  {formatIbanGroups(ibanValidation.clean)}
                                </code>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopy('preview_iban', ibanValidation.clean)
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-stone-100 border border-stone-200 text-[11px] font-bold text-stone-700 flex items-center gap-1 shrink-0 cursor-pointer"
                                >
                                  {copiedKey === 'preview_iban' ? (
                                    <>
                                      <Check className="w-3 h-3 text-emerald-600" />
                                      <span>نُسخ</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>نسخ</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            ) : (
                              <div className="p-2.5 rounded-xl bg-amber-50 border border-dashed border-amber-300 text-[11px] text-amber-800 text-center font-semibold">
                                سيظهر رقم الآيبان هنا فور إدخال آيبان حقيقي صالح
                              </div>
                            )}

                            <p className="text-[10px] text-stone-400 leading-relaxed">
                              بعد التحويل يُطلب من العميل إرفاق صورة إيصال التحويل لتأكيد الطلب من لوحة التحكم.
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* ONLINE PAYMENT GATEWAYS MASTER TOGGLE & PROVIDER CARDS */}
                <div className="bg-white rounded-3xl border border-stone-200 overflow-hidden shadow-2xs">
                  <div className="p-5 sm:p-6 flex items-start sm:items-center justify-between gap-4 border-b border-stone-100">
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                        <CreditCard className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-black text-stone-900">
                            الدفع الإلكتروني (مدى · Apple Pay · Visa · Mastercard)
                          </h4>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            <ShieldCheck className="w-3 h-3" />
                            <span>SAMA 3D Secure</span>
                          </span>
                        </div>
                        <p className="text-xs text-stone-500 mt-0.5">
                          اختر بوابة الدفع المعتمدة لمتجرك (بايلينك أو ميسّر) وأدخل مفاتيح الربط البرمجي
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={hasCard}
                      accent="blue"
                      onChange={(checked) =>
                        togglePaymentOption(
                          'card',
                          'بطاقات مدى / فيزا / Apple Pay',
                          checked
                        )
                      }
                      ariaLabel="تفعيل الدفع الإلكتروني"
                    />
                  </div>

                  {hasCard && (
                    <div className="p-5 sm:p-6 space-y-5">
                      {/* Active Provider Selector */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => selectOnlineGateway('paylink')}
                          className={`p-4 rounded-2xl border-2 text-right transition-all cursor-pointer flex items-start justify-between gap-3 ${
                            activeOnlineProvider === 'paylink'
                              ? 'border-blue-600 bg-blue-50/40 shadow-2xs'
                              : 'border-stone-200 bg-stone-50/60 hover:bg-white'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-black text-sm text-stone-900">
                                بايلينك (Paylink)
                              </span>
                              <StatusBadge
                                tone={paylinkStatus.tone}
                                label={paylinkStatus.label}
                              />
                            </div>
                            <p className="text-[11px] text-stone-500 leading-relaxed">
                              فواتير دفع فورية، مدى و Apple Pay، بدون رسوم شهرية
                            </p>
                          </div>
                          <span
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                              activeOnlineProvider === 'paylink'
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : 'border-stone-300 bg-white'
                            }`}
                          >
                            {activeOnlineProvider === 'paylink' && (
                              <Check className="w-3 h-3" />
                            )}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => selectOnlineGateway('moyasar')}
                          className={`p-4 rounded-2xl border-2 text-right transition-all cursor-pointer flex items-start justify-between gap-3 ${
                            activeOnlineProvider === 'moyasar'
                              ? 'border-blue-600 bg-blue-50/40 shadow-2xs'
                              : 'border-stone-200 bg-stone-50/60 hover:bg-white'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-black text-sm text-stone-900">
                                ميسّر (Moyasar)
                              </span>
                              <StatusBadge
                                tone={moyasarStatus.tone}
                                label={moyasarStatus.label}
                              />
                            </div>
                            <p className="text-[11px] text-stone-500 leading-relaxed">
                              نموذج دفع مدمج داخل المتجر لمدى و Apple Pay و STC Pay
                            </p>
                          </div>
                          <span
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                              activeOnlineProvider === 'moyasar'
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : 'border-stone-300 bg-white'
                            }`}
                          >
                            {activeOnlineProvider === 'moyasar' && (
                              <Check className="w-3 h-3" />
                            )}
                          </span>
                        </button>
                      </div>

                      {/* PAYLINK CONFIGURATION PANEL */}
                      {activeOnlineProvider === 'paylink' && (
                        <div className="rounded-2xl border border-stone-200 bg-stone-50/60 p-4 sm:p-5 space-y-4 text-xs">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200/70 pb-3">
                            <div>
                              <h5 className="font-black text-stone-900 text-sm">
                                إعدادات بوابة بايلينك (Paylink.sa)
                              </h5>
                              <p className="text-[11px] text-stone-500">
                                اختر بيئة التشغيل (مباشر أو تجريبي) وأدخل مفاتيح API من حسابك
                              </p>
                            </div>

                            {/* Explicit Live vs Sandbox Mode Toggle (Fixes P0 #5) */}
                            <div className="inline-flex items-center bg-white p-1 rounded-xl border border-stone-200 self-start sm:self-auto">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditableSettings({
                                    ...editableSettings,
                                    paylinkTestMode: true,
                                  });
                                  setPaylinkVerifyStatus(null);
                                }}
                                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                                  paylinkIsTest
                                    ? 'bg-blue-600 text-white shadow-2xs'
                                    : 'text-stone-600 hover:bg-stone-50'
                                }`}
                              >
                                تجريبي (Sandbox)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditableSettings({
                                    ...editableSettings,
                                    paylinkTestMode: false,
                                  });
                                  setPaylinkVerifyStatus(null);
                                }}
                                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                                  !paylinkIsTest
                                    ? 'bg-emerald-600 text-white shadow-2xs'
                                    : 'text-stone-600 hover:bg-stone-50'
                                }`}
                              >
                                مباشر (Live)
                              </button>
                            </div>
                          </div>

                          {/* Collapsible Step-by-Step Guide */}
                          <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setShowPaylinkGuide(!showPaylinkGuide)}
                              className="w-full px-4 py-3 flex items-center justify-between text-right font-bold text-stone-800 hover:bg-stone-50 transition-colors cursor-pointer"
                            >
                              <span className="flex items-center gap-2">
                                <KeyRound className="w-3.5 h-3.5 text-blue-600" />
                                <span>خطوات الحصول على مفاتيح الربط من بايلينك</span>
                              </span>
                              {showPaylinkGuide ? (
                                <ChevronUp className="w-4 h-4 text-stone-400" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-stone-400" />
                              )}
                            </button>
                            {showPaylinkGuide && (
                              <div className="px-4 pb-4 pt-1 border-t border-stone-100 text-stone-600 space-y-2 text-[11px] leading-relaxed">
                                <div className="flex items-start gap-2">
                                  <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center shrink-0">
                                    1
                                  </span>
                                  <span>
                                    افتح حساب تاجر في{' '}
                                    <a
                                      href="https://paylink.sa"
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-blue-600 font-bold underline inline-flex items-center gap-0.5"
                                    >
                                      <span>paylink.sa</span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  </span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center shrink-0">
                                    2
                                  </span>
                                  <span>
                                    انتقل إلى <strong>إعدادات الحساب</strong> ثم{' '}
                                    <strong>مفاتيح API (API Settings)</strong> وانسخ{' '}
                                    <strong>API ID</strong> و <strong>Secret Key</strong>.
                                  </span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center shrink-0">
                                    3
                                  </span>
                                  <span>
                                    أضف رابط Webhook الموضح أدناه في إعدادات الإشعارات لدى بايلينك ثم اضغط{' '}
                                    <strong>حفظ التغييرات</strong>.
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Paylink Keys */}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <label className="block font-bold text-stone-700 mb-1.5">
                                معرف التطبيق (Paylink API ID)
                              </label>
                              <input
                                type="text"
                                placeholder="APP_ID_..."
                                value={editableSettings.paylinkApiId || ''}
                                onChange={(e) => {
                                  setEditableSettings({
                                    ...editableSettings,
                                    paylinkApiId: e.target.value.trim(),
                                  });
                                  setPaylinkVerifyStatus(null);
                                }}
                                className="w-full px-3.5 py-2.5 bg-white border border-stone-200 rounded-xl font-mono text-xs focus:border-blue-500 focus:outline-none"
                                dir="ltr"
                              />
                            </div>

                            <div>
                              <label className="block font-bold text-stone-700 mb-1.5">
                                المفتاح السري (Paylink Secret Key)
                              </label>
                              <div className="relative">
                                <input
                                  type={showPaylinkSecret ? 'text' : 'password'}
                                  placeholder="••••••••••••••••••••••••"
                                  value={editableSettings.paylinkSecretKey || ''}
                                  onChange={(e) => {
                                    setEditableSettings({
                                      ...editableSettings,
                                      paylinkSecretKey: e.target.value.trim(),
                                    });
                                    setPaylinkVerifyStatus(null);
                                  }}
                                  className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-stone-200 rounded-xl font-mono text-xs focus:border-blue-500 focus:outline-none"
                                  dir="ltr"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowPaylinkSecret(!showPaylinkSecret)}
                                  className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
                                  title={showPaylinkSecret ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
                                >
                                  {showPaylinkSecret ? (
                                    <EyeOff className="w-4 h-4" />
                                  ) : (
                                    <Eye className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Paylink Webhook URL */}
                          <div className="bg-white p-3.5 rounded-2xl border border-stone-200 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-stone-700 flex items-center gap-1.5">
                                <Webhook className="w-3.5 h-3.5 text-blue-600" />
                                <span>رابط إشعارات الدفع (Paylink Webhook URL)</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopy('paylink_wh', paylinkWebhookUrl)}
                                className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                {copiedKey === 'paylink_wh' ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-600" />
                                    <span>تم النسخ</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>نسخ الرابط</span>
                                  </>
                                )}
                              </button>
                            </div>
                            <code
                              className="block text-[11px] font-mono text-stone-600 bg-stone-50 px-3 py-2 rounded-xl border border-stone-200/80 break-all"
                              dir="ltr"
                            >
                              {paylinkWebhookUrl}
                            </code>
                          </div>

                          {/* Actions: Verify Keys + One-Click Sandbox */}
                          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                            <button
                              type="button"
                              onClick={handleVerifyPaylinkKeys}
                              className="px-4 py-2 bg-[#0F172A] hover:bg-stone-800 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
                              <span>التحقق من صحة المفاتيح</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                const nextMethods = ensureCardMethodInList(
                                  currentMethods,
                                  true
                                );
                                setEditableSettings({
                                  ...editableSettings,
                                  enableOnlinePayments: true,
                                  paymentLinkProvider: 'paylink',
                                  paymentMethods: nextMethods,
                                  paylinkTestMode: true,
                                  paylinkApiId: 'APP_ID_1123453311',
                                  paylinkSecretKey:
                                    '0662abb5-13c7-38ab-cd12-236e58f43766',
                                });
                                setPaylinkVerifyStatus({
                                  type: 'success',
                                  message:
                                    'تم تعبئة مفاتيح بايلينك التجريبية (Sandbox) وتفعيل الدفع الإلكتروني. اضغط "حفظ التغييرات" لاعتمادها.',
                                });
                              }}
                              className="px-3.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>تعبئة مفاتيح الاختبار السريع (Sandbox)</span>
                            </button>
                          </div>

                          {paylinkVerifyStatus && (
                            <div
                              className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                                paylinkVerifyStatus.type === 'success'
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                  : paylinkVerifyStatus.type === 'warning'
                                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                                  : 'bg-rose-50 border-rose-200 text-rose-800'
                              }`}
                            >
                              {paylinkVerifyStatus.type === 'success' ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                              ) : (
                                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                              )}
                              <span>{paylinkVerifyStatus.message}</span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* MOYASAR CONFIGURATION PANEL */}
                      {activeOnlineProvider === 'moyasar' && (
                        <div className="rounded-2xl border border-stone-200 bg-stone-50/60 p-4 sm:p-5 space-y-4 text-xs">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200/70 pb-3">
                            <div>
                              <h5 className="font-black text-stone-900 text-sm">
                                إعدادات بوابة ميسّر (Moyasar)
                              </h5>
                              <p className="text-[11px] text-stone-500">
                                اختر بيئة التشغيل وأدخل المفتاح العام والمفتاح السري من لوحة تحكم ميسّر
                              </p>
                            </div>

                            {/* Explicit Live vs Sandbox Toggle */}
                            <div className="inline-flex items-center bg-white p-1 rounded-xl border border-stone-200 self-start sm:self-auto">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditableSettings({
                                    ...editableSettings,
                                    moyasarTestMode: true,
                                  });
                                  setMoyasarVerifyStatus(null);
                                }}
                                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                                  moyasarIsTest
                                    ? 'bg-blue-600 text-white shadow-2xs'
                                    : 'text-stone-600 hover:bg-stone-50'
                                }`}
                              >
                                تجريبي (Test)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditableSettings({
                                    ...editableSettings,
                                    moyasarTestMode: false,
                                  });
                                  setMoyasarVerifyStatus(null);
                                }}
                                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                                  !moyasarIsTest
                                    ? 'bg-emerald-600 text-white shadow-2xs'
                                    : 'text-stone-600 hover:bg-stone-50'
                                }`}
                              >
                                مباشر (Live)
                              </button>
                            </div>
                          </div>

                          {/* Collapsible Step-by-Step Guide */}
                          <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setShowMoyasarGuide(!showMoyasarGuide)}
                              className="w-full px-4 py-3 flex items-center justify-between text-right font-bold text-stone-800 hover:bg-stone-50 transition-colors cursor-pointer"
                            >
                              <span className="flex items-center gap-2">
                                <KeyRound className="w-3.5 h-3.5 text-blue-600" />
                                <span>خطوات الحصول على مفاتيح الربط من ميسّر</span>
                              </span>
                              {showMoyasarGuide ? (
                                <ChevronUp className="w-4 h-4 text-stone-400" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-stone-400" />
                              )}
                            </button>
                            {showMoyasarGuide && (
                              <div className="px-4 pb-4 pt-1 border-t border-stone-100 text-stone-600 space-y-2 text-[11px] leading-relaxed">
                                <div className="flex items-start gap-2">
                                  <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center shrink-0">
                                    1
                                  </span>
                                  <span>
                                    سجل الدخول في{' '}
                                    <a
                                      href="https://dashboard.moyasar.com"
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-blue-600 font-bold underline inline-flex items-center gap-0.5"
                                    >
                                      <span>لوحة تحكم ميسّر (dashboard.moyasar.com)</span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  </span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center shrink-0">
                                    2
                                  </span>
                                  <span>
                                    انتقل إلى <strong>Settings → API Keys</strong> وانسخ{' '}
                                    <strong>Publishable Key</strong> (يبدأ بـ{' '}
                                    <code dir="ltr">pk_</code>) و{' '}
                                    <strong>Secret Key</strong> (يبدأ بـ{' '}
                                    <code dir="ltr">sk_</code>).
                                  </span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center shrink-0">
                                    3
                                  </span>
                                  <span>
                                    من قسم <strong>Webhooks</strong> أضف رابط Webhook الموضح أدناه لتحديث حالة الطلبات تلقائياً.
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Moyasar Keys */}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <label className="block font-bold text-stone-700 mb-1.5">
                                المفتاح العام (Publishable Key)
                              </label>
                              <input
                                type="text"
                                placeholder={
                                  moyasarIsTest ? 'pk_test_...' : 'pk_live_...'
                                }
                                value={editableSettings.moyasarPublishableKey || ''}
                                onChange={(e) => {
                                  setEditableSettings({
                                    ...editableSettings,
                                    moyasarPublishableKey: e.target.value.trim(),
                                  });
                                  setMoyasarVerifyStatus(null);
                                }}
                                className="w-full px-3.5 py-2.5 bg-white border border-stone-200 rounded-xl font-mono text-xs focus:border-blue-500 focus:outline-none"
                                dir="ltr"
                              />
                            </div>

                            <div>
                              <label className="block font-bold text-stone-700 mb-1.5">
                                المفتاح السري (Secret Key)
                              </label>
                              <div className="relative">
                                <input
                                  type={showMoyasarSecret ? 'text' : 'password'}
                                  placeholder={
                                    moyasarIsTest ? 'sk_test_...' : 'sk_live_...'
                                  }
                                  value={editableSettings.moyasarSecretKey || ''}
                                  onChange={(e) => {
                                    setEditableSettings({
                                      ...editableSettings,
                                      moyasarSecretKey: e.target.value.trim(),
                                    });
                                    setMoyasarVerifyStatus(null);
                                  }}
                                  className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-stone-200 rounded-xl font-mono text-xs focus:border-blue-500 focus:outline-none"
                                  dir="ltr"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowMoyasarSecret(!showMoyasarSecret)}
                                  className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
                                  title={showMoyasarSecret ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
                                >
                                  {showMoyasarSecret ? (
                                    <EyeOff className="w-4 h-4" />
                                  ) : (
                                    <Eye className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Moyasar Webhook URL */}
                          <div className="bg-white p-3.5 rounded-2xl border border-stone-200 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-stone-700 flex items-center gap-1.5">
                                <Webhook className="w-3.5 h-3.5 text-blue-600" />
                                <span>رابط إشعارات الدفع (Moyasar Webhook URL)</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopy('moyasar_wh', moyasarWebhookUrl)}
                                className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                {copiedKey === 'moyasar_wh' ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-600" />
                                    <span>تم النسخ</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>نسخ الرابط</span>
                                  </>
                                )}
                              </button>
                            </div>
                            <code
                              className="block text-[11px] font-mono text-stone-600 bg-stone-50 px-3 py-2 rounded-xl border border-stone-200/80 break-all"
                              dir="ltr"
                            >
                              {moyasarWebhookUrl}
                            </code>
                          </div>

                          {/* Verify Keys Action */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <button
                              type="button"
                              onClick={handleVerifyMoyasarKeys}
                              className="px-4 py-2 bg-[#0F172A] hover:bg-stone-800 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
                              <span>التحقق من صحة مفاتيح ميسّر</span>
                            </button>
                          </div>

                          {moyasarVerifyStatus && (
                            <div
                              className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                                moyasarVerifyStatus.type === 'success'
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                  : moyasarVerifyStatus.type === 'warning'
                                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                                  : 'bg-rose-50 border-rose-200 text-rose-800'
                              }`}
                            >
                              {moyasarVerifyStatus.type === 'success' ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                              ) : (
                                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                              )}
                              <span>{moyasarVerifyStatus.message}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* CARD 3: CASH ON DELIVERY (COD) */}
                <div className="bg-white rounded-3xl border border-stone-200 overflow-hidden shadow-2xs">
                  <div className="p-5 sm:p-6 flex items-start sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                        <Banknote className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-black text-stone-900">
                            الدفع عند الاستلام (Cash on Delivery)
                          </h4>
                          <StatusBadge
                            tone={hasCod ? 'connected' : 'disabled'}
                            label={hasCod ? 'مفعّل' : 'معطّل'}
                          />
                        </div>
                        <p className="text-xs text-stone-500 mt-0.5">
                          يدفع العميل نقداً أو بالشبكة للمندوب لحظة استلام الطلب
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={hasCod}
                      onChange={(checked) =>
                        togglePaymentOption(
                          'cod',
                          'الدفع عند الاستلام (Cash on Delivery)',
                          checked
                        )
                      }
                      ariaLabel="تفعيل الدفع عند الاستلام"
                    />
                  </div>

                  {hasCod && (
                    <div className="px-5 sm:px-6 pb-5 pt-2 border-t border-stone-100">
                      <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200/80 flex items-start justify-between gap-4">
                        <div className="space-y-1 text-xs">
                          <span className="font-bold text-stone-900 block">
                            حصر الدفع عند الاستلام داخل مدينة المتجر فقط ({editableSettings.city || editableSettings.geoCity || 'الرياض'})
                          </span>
                          <p className="text-[11px] text-stone-600 leading-relaxed">
                            يُخفي خيار الدفع عند الاستلام تلقائياً للطلبات من خارج مدينتك لتقليل المرتجعات وإلزام العميل بالدفع المسبق.
                          </p>
                        </div>
                        <ToggleSwitch
                          checked={Boolean(editableSettings.restrictCodToStoreCity)}
                          accent="amber"
                          onChange={(checked) =>
                            setEditableSettings({
                              ...editableSettings,
                              restrictCodToStoreCity: checked,
                            })
                          }
                          ariaLabel="حصر الدفع عند الاستلام داخل مدينة المتجر"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Calm SAMA / Security Note */}
                <div className="px-4 py-3 rounded-2xl bg-stone-50 border border-stone-200 flex items-start gap-2.5 text-[11px] text-stone-500 leading-relaxed">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <p>
                    تتم عمليات الدفع الإلكتروني مباشرة بين العميل وبوابة الدفع المرخصة من البنك المركزي السعودي (SAMA)، ولا يتم تخزين أي بيانات بطاقات ائتمانية على خوادم المتجر.
                  </p>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* SECTION 3: DELIVERY, SHIPPING & PICKUP                         */}
            {/* ============================================================== */}
            {activeSection === 'shipping' && (
              <div className="space-y-5 animate-in fade-in duration-150">
                {/* Shipping Rates & Estimation */}
                <div className="bg-white p-6 rounded-3xl border border-stone-200 space-y-4">
                  <div className="border-b border-stone-100 pb-3">
                    <h3 className="text-base font-black text-stone-900 flex items-center gap-2">
                      <Truck className="w-4 h-4 text-[#2563EB]" />
                      <span>أسعار ومدة الشحن</span>
                    </h3>
                    <p className="text-xs text-stone-500 mt-0.5">
                      حدد رسوم التوصيل الافتراضية وحد الشحن المجاني لتحفيز السلة
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">
                        رسوم الشحن العادية ({editableSettings.currency})
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        dir="ltr"
                        value={editableSettings.standardShippingRate}
                        onChange={(e) => {
                          const norm = normalizeArabicDigits(e.target.value);
                          setEditableSettings({
                            ...editableSettings,
                            standardShippingRate: norm === '' ? 0 : Number(norm),
                          });
                        }}
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl font-mono focus:bg-white focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">
                        الحد الأدنى للشحن المجاني ({editableSettings.currency})
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        dir="ltr"
                        value={editableSettings.freeShippingThreshold}
                        onChange={(e) => {
                          const norm = normalizeArabicDigits(e.target.value);
                          setEditableSettings({
                            ...editableSettings,
                            freeShippingThreshold: norm === '' ? 0 : Number(norm),
                          });
                        }}
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl font-mono focus:bg-white focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">
                        مدة التوصيل المتوقعة
                      </label>
                      <input
                        type="text"
                        value={editableSettings.deliveryEstimationDays || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            deliveryEstimationDays: e.target.value,
                          })
                        }
                        placeholder="1 إلى 3 أيام عمل"
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:bg-white focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Store Pickup */}
                <div className="bg-white p-6 rounded-3xl border border-stone-200 space-y-4">
                  <div className="flex items-start sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-black text-stone-900">
                          الاستلام من الفرع / المتجر (Store Pickup)
                        </h4>
                        <StatusBadge
                          tone={editableSettings.enableStorePickup ? 'connected' : 'disabled'}
                          label={editableSettings.enableStorePickup ? 'مفعّل' : 'معطّل'}
                        />
                      </div>
                      <p className="text-xs text-stone-500 mt-0.5">
                        السماح للمتسوقين باختيار استلام الطلب من موقعك بدون رسوم توصيل
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={Boolean(editableSettings.enableStorePickup)}
                      onChange={(checked) =>
                        setEditableSettings({
                          ...editableSettings,
                          enableStorePickup: checked,
                        })
                      }
                      ariaLabel="تفعيل الاستلام من الفرع"
                    />
                  </div>

                  {editableSettings.enableStorePickup && (
                    <div className="pt-3 border-t border-stone-100 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <label className="font-bold text-stone-700">
                          عنوان الاستلام المباشر للعميل
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setStoreLocationPickerTarget('pickup');
                            setShowStoreLocationPicker(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors cursor-pointer"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          <span>تحديد بالخريطة</span>
                        </button>
                      </div>
                      <input
                        type="text"
                        value={editableSettings.storePickupAddress || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            storePickupAddress: e.target.value,
                          })
                        }
                        placeholder="مثال: الرياض - طريق الملك فهد - المعرض 4"
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:bg-white focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                {/* Delivery Zone Safeguard */}
                <div className="bg-white p-6 rounded-3xl border border-stone-200 space-y-4 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-100 pb-3">
                    <div>
                      <h4 className="text-sm font-black text-stone-900">
                        نطاق التغطية الجغرافية (Delivery Zone)
                      </h4>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        حدد المسافة أو المدن المسموح باستقبال طلبات التوصيل منها
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-stone-100 text-stone-700 self-start sm:self-auto">
                      {(editableSettings.deliveryZoneType || 'anywhere') === 'anywhere'
                        ? 'كافة المناطق'
                        : editableSettings.deliveryZoneType === 'radius'
                        ? `نطاق ${editableSettings.maxDeliveryRadiusKm || 30} كم`
                        : `داخل ${editableSettings.city || 'مدينة المتجر'} فقط`}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setEditableSettings({
                          ...editableSettings,
                          deliveryZoneType: 'anywhere',
                        })
                      }
                      className={`p-3 rounded-2xl border text-xs font-bold text-center transition-all cursor-pointer ${
                        (editableSettings.deliveryZoneType || 'anywhere') === 'anywhere'
                          ? 'border-blue-600 bg-blue-50/50 text-blue-900'
                          : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-white'
                      }`}
                    >
                      كافة المناطق (بدون تقييد)
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setEditableSettings({
                          ...editableSettings,
                          deliveryZoneType: 'radius',
                          maxDeliveryRadiusKm: editableSettings.maxDeliveryRadiusKm || 30,
                        })
                      }
                      className={`p-3 rounded-2xl border text-xs font-bold text-center transition-all cursor-pointer ${
                        editableSettings.deliveryZoneType === 'radius'
                          ? 'border-amber-500 bg-amber-50/60 text-amber-950'
                          : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-white'
                      }`}
                    >
                      نطاق دائري بالكيلومتر
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setEditableSettings({
                          ...editableSettings,
                          deliveryZoneType: 'city_only',
                        })
                      }
                      className={`p-3 rounded-2xl border text-xs font-bold text-center transition-all cursor-pointer ${
                        editableSettings.deliveryZoneType === 'city_only'
                          ? 'border-emerald-600 bg-emerald-50/60 text-emerald-950'
                          : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-white'
                      }`}
                    >
                      داخل {editableSettings.city || editableSettings.geoCity || 'المدينة'} فقط
                    </button>
                  </div>

                  {editableSettings.deliveryZoneType === 'radius' && (
                    <div className="p-4 rounded-2xl bg-amber-50/40 border border-amber-200 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="font-bold text-stone-800">
                          أقصى مسافة توصيل من موقع المتجر (كم):
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="1"
                            max="500"
                            value={editableSettings.maxDeliveryRadiusKm ?? 30}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10);
                              setEditableSettings({
                                ...editableSettings,
                                maxDeliveryRadiusKm: isNaN(val) ? 30 : Math.max(1, val),
                              });
                            }}
                            className="w-20 px-2.5 py-1.5 bg-white border border-amber-300 rounded-xl font-mono font-bold text-center"
                            dir="ltr"
                          />
                          <span className="font-bold text-stone-600">كم</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[15, 25, 30, 45, 60, 100].map((km) => (
                          <button
                            key={km}
                            type="button"
                            onClick={() =>
                              setEditableSettings({
                                ...editableSettings,
                                maxDeliveryRadiusKm: km,
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg border font-mono font-bold transition-colors cursor-pointer ${
                              (editableSettings.maxDeliveryRadiusKm ?? 30) === km
                                ? 'bg-amber-500 text-white border-amber-600'
                                : 'bg-white hover:bg-stone-50 text-stone-700 border-stone-200'
                            }`}
                          >
                            {km} كم
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {(editableSettings.deliveryZoneType === 'radius' ||
                    editableSettings.deliveryZoneType === 'city_only') && (
                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">
                        رسالة التنبيه للمتسوق خارج النطاق (اختياري)
                      </label>
                      <input
                        type="text"
                        value={editableSettings.customDeliveryOutOfZoneMessage || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            customDeliveryOutOfZoneMessage: e.target.value,
                          })
                        }
                        placeholder="عذراً، موقعك خارج نطاق التوصيل المتاح حالياً..."
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:bg-white focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                {/* Local Freelance Driver */}
                <div className="bg-white p-6 rounded-3xl border border-stone-200 space-y-4">
                  <div className="border-b border-stone-100 pb-3">
                    <h4 className="text-sm font-black text-stone-900">
                      المندوب المحلي وموقع المستودع
                    </h4>
                    <p className="text-xs text-stone-500 mt-0.5">
                      بيانات مندوبك الافتراضي لإسناد الشحنات بضغطة زر وحساب التصفية اليومية
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">
                        اسم المندوب المحلي
                      </label>
                      <input
                        type="text"
                        value={editableSettings.driverName || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            driverName: e.target.value,
                          })
                        }
                        placeholder="مثال: كابتن أحمد"
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:bg-white focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">
                        رقم واتساب المندوب
                      </label>
                      <input
                        type="text"
                        value={editableSettings.driverPhone || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            driverPhone: normalizeArabicDigits(e.target.value),
                          })
                        }
                        placeholder="9665XXXXXXXX"
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl font-mono focus:bg-white focus:border-blue-500 focus:outline-none"
                        dir="ltr"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">
                        أجرة المندوب لكل طلب ({editableSettings.currency})
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        dir="ltr"
                        value={editableSettings.driverFee ?? 15}
                        onChange={(e) => {
                          const norm = normalizeArabicDigits(e.target.value);
                          setEditableSettings({
                            ...editableSettings,
                            driverFee: norm === '' ? 0 : Number(norm),
                          });
                        }}
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl font-mono focus:bg-white focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="font-bold text-stone-700">
                          موقع المحل / المستودع (Google Maps)
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setStoreLocationPickerTarget('warehouse');
                            setShowStoreLocationPicker(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer"
                        >
                          <MapPin className="w-3 h-3" />
                          <span>تثبيت بالخريطة</span>
                        </button>
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="url"
                          value={editableSettings.storeLocationUrl || ''}
                          onChange={(e) =>
                            setEditableSettings({
                              ...editableSettings,
                              storeLocationUrl: e.target.value,
                            })
                          }
                          placeholder="https://maps.app.goo.gl/..."
                          className="flex-1 px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl font-mono focus:bg-white focus:border-blue-500 focus:outline-none"
                          dir="ltr"
                        />
                        {editableSettings.storeLocationUrl && (
                          <a
                            href={editableSettings.storeLocationUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl font-bold flex items-center gap-1 shrink-0"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>فتح</span>
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Verified Captains Directory */}
                <MerchantCaptainsDirectory
                  settings={editableSettings}
                  storeSlug={storeSlug}
                  isPlatformOwner={Boolean(isPlatformOwner)}
                  onOpenPlatformOwnerPortal={isPlatformOwner ? onOpenPlatformOwnerPortal : undefined}
                />
              </div>
            )}

            {/* ============================================================== */}
            {/* SECTION 4: WHATSAPP & NOTIFICATIONS                            */}
            {/* ============================================================== */}
            {activeSection === 'notifications' && (
              <div className="space-y-5 animate-in fade-in duration-150">
                {/* Off-Platform Order Alerts (FCM Push + Email) */}
                <div className="bg-white p-6 rounded-3xl border border-stone-200 space-y-4 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-3">
                    <div>
                      <h3 className="text-base font-black text-stone-900 flex items-center gap-2">
                        <Smartphone className="w-4 h-4 text-[#2563EB]" />
                        <span>إشعارات الطلبات خارج المنصة (Push & البريد)</span>
                      </h3>
                      <p className="text-xs text-stone-500 mt-0.5">
                        تصل إليك تنبيهات الطلبات الجديدة والمدفوعات فوراً حتى عند إغلاق المتصفح أو التطبيق
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={offPlatformTestLoading}
                      onClick={handleSendOffPlatformTest}
                      className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0 transition-colors"
                    >
                      {offPlatformTestLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5 text-emerald-400" />
                      )}
                      <span>{offPlatformTestLoading ? 'جاري الإرسال...' : 'إرسال إشعار تجريبي'}</span>
                    </button>
                  </div>

                  {offPlatformTestStatus && (
                    <div
                      className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                        offPlatformTestStatus.type === 'success'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-rose-50 text-rose-800 border border-rose-200'
                      }`}
                    >
                      {offPlatformTestStatus.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      )}
                      <span>{offPlatformTestStatus.message}</span>
                    </div>
                  )}

                  {/* 1-Tap Push Opt-in / Disable */}
                  <div className="p-4 rounded-2xl bg-blue-50/50 border border-blue-200/70 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className="p-2 rounded-xl bg-blue-600 text-white shrink-0">
                          <Bell className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-stone-900">
                              إشعارات الدفع الفورية لهذا الجهاز (Push Notifications)
                            </span>
                            <StatusBadge
                              tone={
                                pushStatus?.registered
                                  ? 'connected'
                                  : pushStatus?.permission === 'denied' || pushStatus?.supported === false
                                  ? 'disabled'
                                  : 'incomplete'
                              }
                              label={
                                pushStatus?.registered
                                  ? 'مفعّل'
                                  : pushStatus?.supported === false
                                  ? 'غير مدعوم'
                                  : pushStatus?.permission === 'denied'
                                  ? 'محظور'
                                  : 'غير مفعّل'
                              }
                            />
                          </div>
                          <span className="text-stone-600 text-[11px] block mt-0.5">
                            استقبل رنيناً وتنبيهاً فورياً على شاشة القفل (Android / سطح المكتب) فور وصول أي طلب جديد
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={pushActionLoading || pushStatus?.supported === false}
                        onClick={handleToggleMerchantPush}
                        className={`self-end sm:self-auto px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0 transition-colors ${
                          pushStatus?.registered
                            ? 'bg-white border border-rose-200 text-rose-700 hover:bg-rose-50'
                            : 'bg-[#2563EB] hover:bg-blue-700 text-white shadow-2xs'
                        }`}
                      >
                        {pushActionLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Bell className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {pushActionLoading
                            ? 'جاري التحديث...'
                            : pushStatus?.registered
                            ? 'إيقاف إشعارات الجهاز'
                            : 'تفعيل الإشعارات الفورية'}
                        </span>
                      </button>
                    </div>

                    {pushFeedback && (
                      <div
                        className={`p-2.5 rounded-xl text-xs flex items-center gap-2 ${
                          pushFeedback.type === 'success'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border border-rose-200'
                        }`}
                      >
                        {pushFeedback.type === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        )}
                        <span>{pushFeedback.message}</span>
                      </div>
                    )}
                  </div>

                  {/* Email Notification Toggle & Address */}
                  <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 shrink-0">
                          <Mail className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="font-bold text-stone-900 block">
                            تنبيهات البريد الإلكتروني للطلبات الجديدة
                          </span>
                          <span className="text-stone-500 text-[11px]">
                            نسخة فورية بتفاصيل الطلب والمنتجات إلى بريدك الإلكتروني كقناة احتياطية موثوقة
                          </span>
                        </div>
                      </div>
                      <div className="self-end sm:self-auto">
                        <ToggleSwitch
                          checked={editableSettings.enableEmailNotifications !== false}
                          accent="emerald"
                          onChange={(checked) =>
                            setEditableSettings({
                              ...editableSettings,
                              enableEmailNotifications: checked,
                            })
                          }
                          ariaLabel="تفعيل تنبيهات البريد الإلكتروني"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1">
                        البريد الإلكتروني لاستقبال إشعارات الطلبات
                      </label>
                      <input
                        type="email"
                        value={editableSettings.orderNotificationEmail || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            orderNotificationEmail: e.target.value.trim(),
                          })
                        }
                        placeholder="orders@yourstore.com"
                        className="w-full px-3.5 py-2.5 bg-white border border-stone-200 rounded-xl font-mono text-xs"
                        dir="ltr"
                      />
                    </div>
                  </div>
                </div>

                {/* WhatsApp Background Bridge Card */}
                {onOpenWhatsAppConnect && (
                  <div className="bg-white p-6 rounded-3xl border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                        <MessageCircle className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-black text-stone-900">
                            ربط واتساب المتجر (الإرسال التلقائي عبر QR)
                          </h3>
                          <StatusBadge
                            tone={isWhatsAppConnected ? 'connected' : 'disabled'}
                            label={isWhatsAppConnected ? 'متصل' : 'غير متصل'}
                          />
                        </div>
                        <p className="text-xs text-stone-500 mt-0.5">
                          إرسال تفاصيل الطلبات للمناديب والعملاء في الخلفية مباشرة من رقم متجرك
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenWhatsAppConnect}
                      className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>{isWhatsAppConnected ? 'إدارة اتصال واتساب' : 'ربط واتساب الآن'}</span>
                    </button>
                  </div>
                )}

                {/* Real-time Notification Channels */}
                <div className="bg-white p-6 rounded-3xl border border-stone-200 space-y-4 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-100 pb-3">
                    <div>
                      <h3 className="text-base font-black text-stone-900 flex items-center gap-2">
                        <Bell className="w-4 h-4 text-amber-600" />
                        <span>تنبيهات الطلبات الفورية</span>
                      </h3>
                      <p className="text-xs text-stone-500 mt-0.5">
                        استقبل إشعاراً فورياً لحظة وصول أي طلب جديد عبر الصوت، المتصفح، تليجرام أو Webhook
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold self-start sm:self-auto">
                      <Radio className="w-3 h-3 text-emerald-500 animate-pulse" />
                      <span>تنبيه مباشر</span>
                    </span>
                  </div>

                  {/* Audio Chime */}
                  <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-xl bg-blue-50 text-blue-600 shrink-0">
                        <Volume2 className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="font-bold text-stone-900 block">
                          رنين التنبيه الصوتي
                        </span>
                        <span className="text-stone-500 text-[11px]">
                          تشغيل نغمة فورية عند تسجيل طلب جديد في لوحة التحكم
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={onTestSound}
                        className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                          testSoundPlayed
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-100'
                        }`}
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>{testSoundPlayed ? 'تم الرنين ✓' : 'تجربة'}</span>
                      </button>
                      <ToggleSwitch
                        checked={editableSettings.enableAudioNotifications !== false}
                        accent="blue"
                        onChange={(checked) =>
                          setEditableSettings({
                            ...editableSettings,
                            enableAudioNotifications: checked,
                          })
                        }
                        ariaLabel="تفعيل التنبيه الصوتي"
                      />
                    </div>
                  </div>

                  {/* Desktop Notifications */}
                  <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-xl bg-purple-50 text-purple-600 shrink-0">
                        <Bell className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-stone-900">
                            إشعارات المتصفح وسطح المكتب
                          </span>
                          <StatusBadge
                            tone={
                              desktopPermission === 'granted'
                                ? 'connected'
                                : desktopPermission === 'denied'
                                ? 'disabled'
                                : 'incomplete'
                            }
                            label={
                              desktopPermission === 'granted'
                                ? 'مسموح'
                                : desktopPermission === 'denied'
                                ? 'محظور'
                                : 'يحتاج إذن'
                            }
                          />
                        </div>
                        <span className="text-stone-500 text-[11px] block mt-0.5">
                          إشعار فوري باسم العميل وقيمة الطلب على شاشة جهازك
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 self-end sm:self-auto">
                      {desktopPermission !== 'granted' && (
                        <button
                          type="button"
                          onClick={onRequestDesktopPermission}
                          className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs cursor-pointer"
                        >
                          تفعيل الإذن
                        </button>
                      )}
                      <ToggleSwitch
                        checked={editableSettings.enableDesktopNotifications !== false}
                        accent="blue"
                        onChange={(checked) =>
                          setEditableSettings({
                            ...editableSettings,
                            enableDesktopNotifications: checked,
                          })
                        }
                        ariaLabel="تفعيل إشعارات سطح المكتب"
                      />
                    </div>
                  </div>

                  {/* Telegram Bot */}
                  <div className="p-4 rounded-2xl bg-sky-50/50 border border-sky-100 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <div className="p-2 rounded-xl bg-sky-500 text-white shrink-0">
                          <Send className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <span className="font-bold text-stone-900 block">
                            تنبيهات تليجرام (Telegram Bot)
                          </span>
                          <span className="text-stone-500 text-[11px]">
                            إرسال تفاصيل الفاتورة والعنوان لحظياً إلى محادثتك أو قروب المتجر
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={testTelegramLoading}
                        onClick={onTestTelegram}
                        className="self-end sm:self-auto px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        {testTelegramLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>{testTelegramLoading ? 'جاري الإرسال...' : 'إرسال تجريبي'}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">
                          توكن البوت (Bot Token)
                        </label>
                        <div className="relative">
                          <input
                            type={showTelegramToken ? 'text' : 'password'}
                            value={editableSettings.telegramBotToken || ''}
                            onChange={(e) =>
                              setEditableSettings({
                                ...editableSettings,
                                telegramBotToken: e.target.value.trim(),
                              })
                            }
                            placeholder="123456789:ABCdef..."
                            className="w-full pl-9 pr-3 py-2 bg-white border border-stone-200 rounded-xl font-mono text-xs"
                            dir="ltr"
                          />
                          <button
                            type="button"
                            onClick={() => setShowTelegramToken(!showTelegramToken)}
                            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
                          >
                            {showTelegramToken ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">
                          معرّف المحادثة (Chat ID)
                        </label>
                        <input
                          type="text"
                          value={editableSettings.telegramChatId || ''}
                          onChange={(e) =>
                            setEditableSettings({
                              ...editableSettings,
                              telegramChatId: e.target.value.trim(),
                            })
                          }
                          placeholder="987654321"
                          className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl font-mono text-xs"
                          dir="ltr"
                        />
                      </div>
                    </div>

                    {testTelegramStatus && (
                      <div
                        className={`p-2.5 rounded-xl text-xs flex items-center gap-2 ${
                          testTelegramStatus.type === 'success'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border border-rose-200'
                        }`}
                      >
                        {testTelegramStatus.type === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        )}
                        <span>{testTelegramStatus.message}</span>
                      </div>
                    )}
                  </div>

                  {/* Webhook */}
                  <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <div className="p-2 rounded-xl bg-stone-800 text-white shrink-0">
                          <Link2 className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <span className="font-bold text-stone-900 block">
                            رابط الويب هوك (Webhook / Discord / Zapier / Make)
                          </span>
                          <span className="text-stone-500 text-[11px]">
                            إرسال بيانات كل طلب جديد بصيغة JSON تلقائياً إلى أنظمتك الخارجية
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={testWebhookLoading}
                        onClick={onTestWebhook}
                        className="self-end sm:self-auto px-3.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-900 text-white font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        {testWebhookLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        <span>{testWebhookLoading ? 'جاري الاختبار...' : 'اختبار الرابط'}</span>
                      </button>
                    </div>

                    <input
                      type="url"
                      value={editableSettings.notificationWebhookUrl || ''}
                      onChange={(e) =>
                        setEditableSettings({
                          ...editableSettings,
                          notificationWebhookUrl: e.target.value.trim(),
                        })
                      }
                      placeholder="https://discord.com/api/webhooks/... أو https://hook.make.com/..."
                      className="w-full px-3.5 py-2.5 bg-white border border-stone-200 rounded-xl font-mono text-xs"
                      dir="ltr"
                    />

                    {testWebhookStatus && (
                      <div
                        className={`p-2.5 rounded-xl text-xs flex items-center gap-2 ${
                          testWebhookStatus.type === 'success'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border border-rose-200'
                        }`}
                      >
                        {testWebhookStatus.type === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        )}
                        <span>{testWebhookStatus.message}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* SECTION 5: POLICIES, LEGAL & ZATCA                             */}
            {/* ============================================================== */}
            {activeSection === 'policies' && (
              <div className="space-y-5 animate-in fade-in duration-150">
                {/* ZATCA & Legal Registration */}
                <div className="bg-white p-6 rounded-3xl border border-stone-200 space-y-4 text-xs">
                  <div className="border-b border-stone-100 pb-3">
                    <h3 className="text-base font-black text-stone-900 flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      <span>الامتثال الضريبي (ZATCA) والتوثيق التجاري</span>
                    </h3>
                    <p className="text-xs text-stone-500 mt-0.5">
                      حدد وضعك الضريبي وأرقام التوثيق لإصدار فواتير متوافقة مع هيئة الزكاة والضريبة
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setEditableSettings({
                          ...editableSettings,
                          zatcaComplianceType: 'non_registered',
                        })
                      }
                      className={`p-3.5 rounded-2xl border text-right transition-all cursor-pointer ${
                        (editableSettings.zatcaComplianceType ||
                          (!editableSettings.vatNumber ? 'non_registered' : 'phase_1')) ===
                        'non_registered'
                          ? 'border-amber-500 bg-amber-50/70 ring-1 ring-amber-400'
                          : 'border-stone-200 bg-stone-50 hover:bg-white'
                      }`}
                    >
                      <p className="font-bold text-stone-900">غير مسجل بالضريبة</p>
                      <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                        وثيقة عمل حر أو دون حد التسجيل — فواتير مبيعات بدون 15% ضريبة
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setEditableSettings({
                          ...editableSettings,
                          zatcaComplianceType: 'phase_1',
                        })
                      }
                      className={`p-3.5 rounded-2xl border text-right transition-all cursor-pointer ${
                        editableSettings.zatcaComplianceType === 'phase_1' ||
                        (!editableSettings.zatcaComplianceType &&
                          editableSettings.vatNumber)
                          ? 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-500'
                          : 'border-stone-200 bg-stone-50 hover:bg-white'
                      }`}
                    >
                      <p className="font-bold text-stone-900">المرحلة 1 (فواتير QR)</p>
                      <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                        منشأة مسجلة بالضريبة مع فواتير ضريبية مبسطة ورمز QR مشفر
                      </p>
                    </button>

                    <button
                      type="button"
                      disabled
                      title="المرحلة الثانية (الربط المباشر مع فاتورة) قيد الاعتماد النظامي — استخدم المرحلة 1 حالياً"
                      className="p-3.5 rounded-2xl border border-stone-200 bg-stone-100/80 text-right opacity-70 cursor-not-allowed"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-stone-700">المرحلة 2 (الربط والتكامل)</p>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                          قريباً — قيد الاعتماد
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                        الربط المعتمد مع منصة فاتورة (FATOORA) قيد التفعيل؛ استخدم المرحلة 1 للفواتير الضريبية المبسطة (QR) حالياً.
                      </p>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                    {editableSettings.zatcaComplianceType !== 'non_registered' && (
                      <div>
                        <label className="block font-bold text-stone-700 mb-1.5">
                          الرقم الضريبي (15 رقماً)
                        </label>
                        <input
                          type="text"
                          value={editableSettings.vatNumber || ''}
                          onChange={(e) =>
                            setEditableSettings({
                              ...editableSettings,
                              vatNumber: normalizeArabicDigits(e.target.value),
                            })
                          }
                          placeholder="300000000000003"
                          className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl font-mono"
                          dir="ltr"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">
                        السجل التجاري (CR)
                      </label>
                      <input
                        type="text"
                        value={editableSettings.commercialRegister || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            commercialRegister: normalizeArabicDigits(e.target.value),
                          })
                        }
                        placeholder="1010XXXXXX"
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl font-mono"
                        dir="ltr"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">
                        وثيقة العمل الحر
                      </label>
                      <input
                        type="text"
                        value={editableSettings.freelanceCertificate || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            freelanceCertificate: e.target.value,
                          })
                        }
                        placeholder="FL-XXXXXXXX"
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl font-mono"
                        dir="ltr"
                      />
                    </div>
                  </div>

                  {editableSettings.zatcaComplianceType !== 'non_registered' && (
                    <div className="flex items-center justify-between p-3.5 rounded-2xl bg-stone-50 border border-stone-200">
                      <span className="font-bold text-stone-800">
                        الأسعار المعروضة في المتجر شاملة لضريبة القيمة المضافة 15%
                      </span>
                      <ToggleSwitch
                        checked={editableSettings.pricesIncludeVat ?? true}
                        accent="blue"
                        onChange={(checked) =>
                          setEditableSettings({
                            ...editableSettings,
                            pricesIncludeVat: checked,
                          })
                        }
                        ariaLabel="الأسعار شاملة الضريبة"
                      />
                    </div>
                  )}
                </div>

                {/* Store Policies Editor */}
                <div className="bg-white p-6 rounded-3xl border border-stone-200 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-3">
                    <div>
                      <h3 className="text-base font-black text-stone-900 flex items-center gap-2">
                        <FileText className="w-4 h-4 text-[#2563EB]" />
                        <span>سياسات المتجر والضمان</span>
                      </h3>
                      <p className="text-xs text-stone-500 mt-0.5">
                        أضف أو عدّل سياسات الاستبدال والاسترجاع والشحن والخصوصية التي تظهر في متجرك
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const newId = `policy-${Date.now()}`;
                        setEditablePolicies([
                          ...editablePolicies,
                          {
                            id: newId,
                            title: 'سياسة جديدة',
                            icon: 'ShieldCheck',
                            content: 'اكتب تفاصيل وشروط هذه السياسة هنا...',
                          },
                        ]);
                      }}
                      className="px-3.5 py-2 bg-blue-50 hover:bg-blue-100 text-[#2563EB] border border-blue-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إضافة سياسة</span>
                    </button>
                  </div>

                  {editablePolicies.length === 0 ? (
                    <div className="p-6 text-center rounded-2xl bg-stone-50 border border-dashed border-stone-200 space-y-1.5">
                      <p className="text-xs font-bold text-stone-600">
                        لا توجد سياسات مضافة حالياً
                      </p>
                      <p className="text-[11px] text-stone-400">
                        اضغط على "إضافة سياسة" لإضافة بنود الاستبدال والضمان.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3.5">
                      {editablePolicies.map((pol, idx) => (
                        <div
                          key={pol.id}
                          className="p-4 bg-stone-50/80 rounded-2xl border border-stone-200 space-y-3"
                        >
                          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
                            <div className="flex-1 flex items-center gap-2 min-w-0">
                              <span className="w-6 h-6 rounded-lg bg-white border border-stone-200 text-stone-600 flex items-center justify-center text-xs font-bold shrink-0">
                                {idx + 1}
                              </span>
                              <input
                                type="text"
                                value={pol.title}
                                placeholder="عنوان السياسة"
                                onChange={(e) => {
                                  const updated = [...editablePolicies];
                                  updated[idx] = { ...pol, title: e.target.value };
                                  setEditablePolicies(updated);
                                }}
                                className="w-full px-3 py-1.5 text-xs font-bold bg-white border border-stone-200 rounded-xl text-stone-900 focus:outline-none focus:border-blue-500"
                              />
                            </div>

                            <div className="flex items-center gap-2">
                              <select
                                value={pol.icon || 'ShieldCheck'}
                                onChange={(e) => {
                                  const updated = [...editablePolicies];
                                  updated[idx] = { ...pol, icon: e.target.value };
                                  setEditablePolicies(updated);
                                }}
                                className="px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-xl text-stone-700 cursor-pointer"
                              >
                                <option value="Truck">شحن وتوصيل</option>
                                <option value="RefreshCw">استرجاع واستبدال</option>
                                <option value="ShieldCheck">ضمان وجودة</option>
                                <option value="Sparkles">ميزات خاصة</option>
                                <option value="CreditCard">دفع وأمان</option>
                                <option value="Lock">خصوصية وسرية</option>
                                <option value="Clock">ساعات العمل</option>
                                <option value="Package">استلام وتغليف</option>
                                <option value="MessageCircle">خدمة العملاء</option>
                                <option value="FileText">شروط وأحكام</option>
                              </select>

                              <button
                                type="button"
                                onClick={() =>
                                  setEditablePolicies(
                                    editablePolicies.filter((_, i) => i !== idx)
                                  )
                                }
                                className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                title="حذف السياسة"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          <textarea
                            rows={3}
                            value={pol.content}
                            placeholder="اكتب تفاصيل هذه السياسة هنا..."
                            onChange={(e) => {
                              const updated = [...editablePolicies];
                              updated[idx] = { ...pol, content: e.target.value };
                              setEditablePolicies(updated);
                            }}
                            className="w-full p-3 text-xs bg-white border border-stone-200 rounded-xl leading-relaxed text-stone-800 focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={onSavePolicies}
                      className="px-5 py-2.5 bg-[#0F172A] hover:bg-stone-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
                    >
                      <Save className="w-4 h-4 text-[#86EFAC]" />
                      <span>حفظ السياسات</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* SECTION 6: DOMAIN, SEO, COUPONS, MARKETING & BACKUP            */}
            {/* ============================================================== */}
            {activeSection === 'advanced' && (
              <div className="space-y-5 animate-in fade-in duration-150">
                {/* Store URL & Custom Domain */}
                <div className="bg-white p-6 rounded-3xl border border-stone-200 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-100 pb-3">
                    <div>
                      <h3 className="text-base font-black text-stone-900 flex items-center gap-2">
                        <Globe className="w-4 h-4 text-[#2563EB]" />
                        <span>رابط المتجر والنطاق المخصص (Custom Domain)</span>
                      </h3>
                      <p className="text-xs text-stone-500 mt-0.5">
                        خصص رابط متجرك الفريد أو اربط دومينك الخاص مع شهادة SSL تلقائية
                      </p>
                    </div>
                  </div>

                  {/* Store Slug */}
                  <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <label className="font-bold text-stone-800 flex items-center gap-1.5">
                        <Link2 className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>معرف المتجر (Store Slug)</span>
                      </label>
                      <div className="flex items-center gap-2">
                        {storeSlug !== 'aurora' &&
                          derivedSlugFromName &&
                          derivedSlugFromName !== storeSlug &&
                          onSyncSlugFromName && (
                            <button
                              type="button"
                              onClick={onSyncSlugFromName}
                              disabled={isSavingSlug}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 font-bold text-[10px] transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Wand2 className="w-3 h-3" />
                              <span>توليد من اسم المتجر</span>
                            </button>
                          )}
                        <span className="text-[10px] text-stone-500 font-mono">
                          a-z, 0-9, -
                        </span>
                      </div>
                    </div>
                    <p className="text-[11px] text-stone-500">
                      يتحدث هذا الرابط تلقائياً عند تغيير اسم المتجر، ويمكنك تخصيصه يدوياً في أي وقت.
                    </p>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <div
                        className="flex-1 flex items-center bg-white border border-stone-200 rounded-xl px-3 py-2 text-xs font-mono text-stone-500 focus-within:border-[#2563EB] overflow-x-auto"
                        dir="ltr"
                      >
                        <span className="text-stone-400 select-none whitespace-nowrap">
                          {appOrigin}/?store=
                        </span>
                        <input
                          type="text"
                          value={customSlugInput}
                          onChange={(e) => {
                            const val = e.target.value
                              .toLowerCase()
                              .replace(/[^a-z0-9-]/g, '');
                            setCustomSlugInput(val);
                            setSlugFeedback({ status: 'idle' });
                          }}
                          placeholder="my-brand"
                          className="flex-1 min-w-[90px] bg-transparent border-0 outline-hidden text-stone-900 font-bold p-0 ml-0.5"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={onSaveCustomSlug}
                        disabled={isSavingSlug || customSlugInput === storeSlug}
                        className="px-4 py-2 bg-[#0F172A] hover:bg-stone-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                      >
                        {isSavingSlug ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        <span>{isSavingSlug ? 'جاري الحفظ...' : 'تحديث الرابط'}</span>
                      </button>
                    </div>

                    {slugFeedback.message && (
                      <div
                        className={`text-xs font-semibold px-3 py-2 rounded-xl flex items-center gap-1.5 ${
                          slugFeedback.status === 'valid'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {slugFeedback.status === 'valid' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        )}
                        <span>{slugFeedback.message}</span>
                      </div>
                    )}
                  </div>

                  {/* Custom Domain */}
                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="block font-bold text-stone-800 mb-1.5">
                        النطاق الخاص (Custom Domain)
                      </label>
                      <input
                        type="text"
                        value={editableSettings.customDomain || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            customDomain: e.target.value
                              .toLowerCase()
                              .trim()
                              .replace(/^https?:\/\//, '')
                              .replace(/\/$/, ''),
                          })
                        }
                        placeholder="shop.mybrand.sa"
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl font-mono focus:bg-white focus:border-blue-500 focus:outline-none"
                        dir="ltr"
                      />
                    </div>

                    {editableSettings.customDomain && (
                      <div className="p-4 bg-blue-50/50 rounded-2xl border border-blue-100 space-y-3">
                        <span className="font-bold text-blue-950 block">
                          سجلات DNS المطلوبة في مزود نطاقك:
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-[11px]">
                          <div className="p-3 bg-white rounded-xl border border-blue-100 space-y-1.5">
                            <span className="font-sans font-bold text-stone-800 block">
                              CNAME Record (نطاق فرعي)
                            </span>
                            <div className="flex items-center justify-between bg-stone-50 px-2.5 py-1.5 rounded-lg">
                              <span>
                                Host:{' '}
                                <b>
                                  {editableSettings.customDomain.split('.')[0] || 'shop'}
                                </b>
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopy(
                                    'cname_host',
                                    editableSettings.customDomain?.split('.')[0] || 'shop'
                                  )
                                }
                                className="text-blue-600 cursor-pointer"
                              >
                                {copiedKey === 'cname_host' ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                            <div className="flex items-center justify-between bg-stone-50 px-2.5 py-1.5 rounded-lg">
                              <span className="truncate">
                                Target: <b>{appHost}</b>
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopy('cname_val', appHost)}
                                className="text-blue-600 cursor-pointer shrink-0"
                              >
                                {copiedKey === 'cname_val' ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>

                          <div className="p-3 bg-white rounded-xl border border-blue-100 space-y-1.5">
                            <span className="font-sans font-bold text-stone-800 block">
                              A Record (نطاق رئيسي @)
                            </span>
                            <div className="flex items-center justify-between bg-stone-50 px-2.5 py-1.5 rounded-lg">
                              <span>
                                Host: <b>@</b>
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopy('a_host', '@')}
                                className="text-blue-600 cursor-pointer"
                              >
                                {copiedKey === 'a_host' ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                            <div className="flex items-center justify-between bg-stone-50 px-2.5 py-1.5 rounded-lg">
                              <span>
                                IP: <b>76.76.21.21</b>
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopy('a_val', '76.76.21.21')}
                                className="text-blue-600 cursor-pointer"
                              >
                                {copiedKey === 'a_val' ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Promo Codes / Coupons Manager */}
                <div className="bg-white p-6 rounded-3xl border border-stone-200 space-y-4">
                  <div className="border-b border-stone-100 pb-3">
                    <h4 className="text-sm font-black text-stone-900 flex items-center gap-2">
                      <Percent className="w-4 h-4 text-[#2563EB]" />
                      <span>أكواد الخصم والكوبونات</span>
                    </h4>
                    <p className="text-xs text-stone-500 mt-0.5">
                      أنشئ كوبونات خصم (نسبة مئوية أو مبلغ ثابت) لتحفيز عملائك على الشراء
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs items-end bg-stone-50 p-3.5 rounded-2xl border border-stone-200">
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">الكود</label>
                      <input
                        type="text"
                        value={newPromoCode}
                        onChange={(e) => setNewPromoCode(e.target.value.toUpperCase())}
                        placeholder="WELCOME10"
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl font-mono uppercase"
                        dir="ltr"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">النوع</label>
                      <select
                        value={newPromoType}
                        onChange={(e) =>
                          setNewPromoType(e.target.value as 'percentage' | 'fixed')
                        }
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl"
                      >
                        <option value="percentage">نسبة مئوية (%)</option>
                        <option value="fixed">
                          مبلغ ثابت ({editableSettings.currency})
                        </option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">القيمة</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        dir="ltr"
                        value={newPromoValue}
                        onChange={(e) => {
                          const norm = normalizeArabicDigits(e.target.value);
                          setNewPromoValue(norm === '' ? 0 : Number(norm));
                        }}
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl font-mono"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleInternalAddPromo}
                      className="px-4 py-2 bg-[#0F172A] hover:bg-stone-800 text-white rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer h-[38px]"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#86EFAC]" />
                      <span>إضافة</span>
                    </button>
                  </div>

                  {(editableSettings.promoCodes || []).length > 0 && (
                    <div className="space-y-2">
                      {(editableSettings.promoCodes || []).map((promo: PromoCode) => (
                        <div
                          key={promo.code}
                          className="flex items-center justify-between p-3 rounded-xl border border-stone-200 bg-white text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono font-black text-sm px-2.5 py-1 rounded-lg bg-blue-50 text-[#2563EB]">
                              {promo.code}
                            </span>
                            <span className="font-bold text-stone-800">
                              خصم{' '}
                              {promo.type === 'percentage'
                                ? `${promo.value}%`
                                : `${promo.value} ${editableSettings.currency}`}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onTogglePromoCode(promo.code)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                                promo.active
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-stone-100 text-stone-500'
                              }`}
                            >
                              {promo.active ? 'مفعّل' : 'معطّل'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeletePromoCode(promo.code)}
                              className="p-1.5 text-stone-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* SEO & Saudi GEO */}
                <div className="bg-white p-6 rounded-3xl border border-stone-200 space-y-5 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-3">
                    <div>
                      <h4 className="text-sm font-black text-stone-900 flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-amber-500" />
                        <span>تحسين محركات البحث (SEO & GEO)</span>
                      </h4>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        تخصيص ظهور متجرك في نتائج بحث قوقل وبطاقات المشاركة على واتساب
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onAiOptimizeSeo}
                      disabled={isAiOptimizingSeo}
                      className="px-3.5 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-xs cursor-pointer self-start sm:self-auto"
                    >
                      {isAiOptimizingSeo ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5 text-amber-300" />
                      )}
                      <span>
                        {isAiOptimizingSeo ? 'جاري التحسين...' : 'تحسين ذكي بالذكاء الاصطناعي'}
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-bold text-stone-700">
                          عنوان الصفحة (Meta Title)
                        </label>
                        <span
                          className={`text-[10px] font-mono ${
                            (editableSettings.metaTitle?.length || 0) > 60
                              ? 'text-rose-500 font-bold'
                              : 'text-stone-400'
                          }`}
                        >
                          {editableSettings.metaTitle?.length || 0} / 60
                        </span>
                      </div>
                      <input
                        type="text"
                        value={editableSettings.metaTitle || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            metaTitle: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-bold text-stone-700">
                          وصف المتجر (Meta Description)
                        </label>
                        <span
                          className={`text-[10px] font-mono ${
                            (editableSettings.metaDescription?.length || 0) > 160
                              ? 'text-rose-500 font-bold'
                              : 'text-stone-400'
                          }`}
                        >
                          {editableSettings.metaDescription?.length || 0} / 160
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        value={editableSettings.metaDescription || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            metaDescription: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl resize-none"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1">
                        المدينة المستهدفة (GEO)
                      </label>
                      <SaudiCityPickerField
                        value={editableSettings.geoCity ?? editableSettings.city ?? 'الرياض'}
                        onChange={(nextCity) =>
                          setEditableSettings((prev) => ({
                            ...prev,
                            city: nextCity,
                            geoCity: nextCity,
                          }))
                        }
                        showEnglishLabel
                        compact
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1">
                        الكلمات المفتاحية (مفصولة بفاصلة)
                      </label>
                      <input
                        type="text"
                        value={
                          Array.isArray(editableSettings.metaKeywords)
                            ? editableSettings.metaKeywords.join(', ')
                            : ''
                        }
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            metaKeywords: e.target.value
                              .split(',')
                              .map((k) => k.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="متجر عطور, تسوق أونلاين"
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl"
                      />
                    </div>
                  </div>

                  {/* Live SEO Preview */}
                  <div className="pt-3 border-t border-stone-100 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-stone-800">معاينة الظهور:</span>
                      <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-xl font-bold">
                        <button
                          type="button"
                          onClick={() => setPreviewModeTab('google')}
                          className={`px-3 py-1 rounded-lg cursor-pointer flex items-center gap-1.5 ${
                            previewModeTab === 'google'
                              ? 'bg-white text-stone-900 shadow-2xs'
                              : 'text-stone-500'
                          }`}
                        >
                          <Search className="w-3 h-3 text-[#2563EB]" />
                          <span>قوقل</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewModeTab('whatsapp')}
                          className={`px-3 py-1 rounded-lg cursor-pointer flex items-center gap-1.5 ${
                            previewModeTab === 'whatsapp'
                              ? 'bg-white text-stone-900 shadow-2xs'
                              : 'text-stone-500'
                          }`}
                        >
                          <MessageCircle className="w-3 h-3 text-emerald-600" />
                          <span>واتساب</span>
                        </button>
                      </div>
                    </div>

                    {previewModeTab === 'google' ? (
                      <div
                        className="p-4 bg-white rounded-2xl border border-stone-200 space-y-1 text-right"
                        dir="rtl"
                      >
                        <span
                          className="text-stone-400 font-mono text-[10px] block"
                          dir="ltr"
                        >
                          {editableSettings.customDomain
                            ? `https://${editableSettings.customDomain}`
                            : `${appOrigin}/?store=${customSlugInput}`}
                        </span>
                        <div className="text-sm text-[#1a0dab] font-semibold line-clamp-1">
                          {editableSettings.metaTitle ||
                            `${editableSettings.storeName} | ${
                              editableSettings.geoCity || 'السعودية'
                            }`}
                        </div>
                        <p className="text-xs text-[#4d5156] line-clamp-2">
                          {editableSettings.metaDescription || editableSettings.tagline}
                        </p>
                      </div>
                    ) : (
                      <div className="p-3.5 bg-[#DCF8C6]/70 rounded-2xl border border-emerald-200/50 max-w-md space-y-1">
                        <h5 className="font-bold text-stone-900 text-xs">
                          {editableSettings.metaTitle || editableSettings.storeName}
                        </h5>
                        <p className="text-[11px] text-stone-600 line-clamp-2">
                          {editableSettings.metaDescription || editableSettings.tagline}
                        </p>
                        <span
                          className="text-[10px] text-stone-400 font-mono block"
                          dir="ltr"
                        >
                          {editableSettings.customDomain || appHost}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Marketing Pixels */}
                <div className="bg-white p-6 rounded-3xl border border-stone-200 space-y-4 text-xs">
                  <div className="border-b border-stone-100 pb-3">
                    <h4 className="text-sm font-black text-stone-900 flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-emerald-600" />
                      <span>بكسلات التتبع والحملات الإعلانية (Pixels & GA4)</span>
                    </h4>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">
                        Google Analytics 4
                      </label>
                      <input
                        type="text"
                        value={editableSettings.googleAnalyticsId || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            googleAnalyticsId: e.target.value,
                          })
                        }
                        placeholder="G-XXXXXXXXXX"
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl font-mono"
                        dir="ltr"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">
                        Meta Pixel ID
                      </label>
                      <input
                        type="text"
                        value={editableSettings.facebookPixelId || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            facebookPixelId: e.target.value,
                          })
                        }
                        placeholder="123456789012345"
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl font-mono"
                        dir="ltr"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">
                        TikTok Pixel ID
                      </label>
                      <input
                        type="text"
                        value={editableSettings.tiktokPixelId || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            tiktokPixelId: e.target.value,
                          })
                        }
                        placeholder="CXXXXXXXXXXXXXXXXXXX"
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl font-mono"
                        dir="ltr"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1.5">
                        Snapchat Pixel ID
                      </label>
                      <input
                        type="text"
                        value={editableSettings.snapchatPixelId || ''}
                        onChange={(e) =>
                          setEditableSettings({
                            ...editableSettings,
                            snapchatPixelId: e.target.value,
                          })
                        }
                        placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                        className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl font-mono"
                        dir="ltr"
                      />
                    </div>
                  </div>
                </div>

                {/* Backup & Export */}
                {(onDownloadBackupJson || onOpenRestoreBackupModal || onExportCSV) && (
                  <div className="bg-white p-6 rounded-3xl border border-stone-200 space-y-4">
                    <div className="border-b border-stone-100 pb-3">
                      <h4 className="text-sm font-black text-stone-900 flex items-center gap-2">
                        <HardDrive className="w-4 h-4 text-[#2563EB]" />
                        <span>النسخ الاحتياطي وتصدير البيانات</span>
                      </h4>
                      <p className="text-xs text-stone-500 mt-0.5">
                        صدّر نسخة احتياطية كاملة من بيانات متجرك أو استعدها في أي وقت
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {onDownloadBackupJson && (
                        <button
                          type="button"
                          onClick={onDownloadBackupJson}
                          className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <FileJson className="w-4 h-4 text-emerald-400" />
                          <span>تحميل نسخة احتياطية (JSON)</span>
                        </button>
                      )}

                      {onOpenRestoreBackupModal && (
                        <button
                          type="button"
                          onClick={onOpenRestoreBackupModal}
                          className="px-4 py-2.5 bg-blue-50 hover:bg-blue-100 text-[#2563EB] font-bold rounded-xl text-xs flex items-center gap-2 transition-colors cursor-pointer border border-blue-200"
                        >
                          <Upload className="w-4 h-4" />
                          <span>استعادة نسخة احتياطية</span>
                        </button>
                      )}

                      {onExportCSV && (
                        <button
                          type="button"
                          onClick={onExportCSV}
                          className="px-4 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold rounded-xl text-xs flex items-center gap-2 transition-colors cursor-pointer border border-emerald-200"
                        >
                          <Download className="w-4 h-4" />
                          <span>تصدير المنتجات CSV</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Consistent Bottom Save Bar for Every Settings Section */}
            <div className="bg-white p-4 rounded-2xl border border-stone-200 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-stone-500">
                تأكد من حفظ التعديلات ليتم تحديث متجرك فوراً للعملاء.
              </p>
              <button
                type="submit"
                className="px-6 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>حفظ إعدادات المتجر</span>
              </button>
            </div>
          </form>
        </div>

      {/* Interactive Store Location Pinning Modal */}
      <LocationPickerModal
        isOpen={showStoreLocationPicker}
        onClose={() => setShowStoreLocationPicker(false)}
        city={editableSettings.city || editableSettings.geoCity || 'الرياض'}
        initialAddress={
          storeLocationPickerTarget === 'pickup'
            ? editableSettings.storePickupAddress
            : undefined
        }
        onConfirm={(locationData) => {
          const updated = { ...editableSettings };
          if (locationData.googleMapsUrl) {
            updated.storeLocationUrl = locationData.googleMapsUrl;
          }
          if (storeLocationPickerTarget === 'pickup' || !updated.storePickupAddress) {
            updated.storePickupAddress = locationData.address;
          }
          if (storeLocationPickerTarget === 'pickup') {
            updated.enableStorePickup = true;
          }
          setEditableSettings(updated);
          setShowStoreLocationPicker(false);
        }}
      />
    </div>
  );
};
