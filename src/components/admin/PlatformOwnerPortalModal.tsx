import React, { useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  X,
  UserPlus,
  Trash2,
  KeyRound,
  Copy,
  Check,
  MessageCircle,
  RefreshCw,
  Search,
  Ban,
  CheckCircle2,
  Pencil,
  Car,
  Bike,
  Truck,
  MapPin,
  Phone,
  AlertCircle,
  Loader2,
  Sparkles,
  CheckSquare,
  Square,
  ChevronRight,
  Link2,
} from 'lucide-react';
import { StoreSettings, MerchantUser } from '../../types/store';
import { DeliveryCaptain } from '../../types/captain';
import { CaptainService } from '../../services/captainService';
import { isPlatformSuperOwner } from '../../utils/security';
import { ALL_SAUDI_CITIES } from '../../utils/cityUtils';

interface PlatformOwnerPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: StoreSettings;
  storeSlug?: string;
  currentUser?: MerchantUser | null;
  initialMode?: 'list' | 'create';
}

const CUSTOM_CITY_OPTION = '__custom__';
const FEE_PRESETS = [1.0, 1.5, 2.0, 2.5];

type FilterTab = 'all' | 'active' | 'pending' | 'suspended';

interface DriverFormState {
  mode: 'create' | 'edit';
  captainId?: string;
  name: string;
  phone: string;
  city: string;
  vehicleType: 'car' | 'motorcycle' | 'van';
  platformFeePercent: number;
  activationCode: string;
  status: 'active' | 'pending_activation' | 'suspended';
}

export const PlatformOwnerPortalModal: React.FC<PlatformOwnerPortalModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  initialMode = 'list',
}) => {
  const isOwner = isPlatformSuperOwner(currentUser);

  const [captains, setCaptains] = useState<DeliveryCaptain[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    code?: string;
    whatsAppUrl?: string;
  } | null>(null);

  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<DeliveryCaptain | null>(null);

  const [formSheet, setFormSheet] = useState<DriverFormState | null>(null);
  const [isSavingForm, setIsSavingForm] = useState(false);

  // Lock background page scroll while modal is open
  useEffect(() => {
    if (!isOpen || !isOwner || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, isOwner]);

  const loadCaptains = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    const res = await CaptainService.ownerFetchAllCaptains();
    if (res.success) {
      setCaptains(res.captains);
      setSelectedIds(new Set());
    } else {
      setCaptains([]);
      setErrorMsg(res.error || 'تعذر تحميل قائمة الكباتن من السحابة.');
    }
    setIsLoading(false);
  };

  const buildCreateFormState = (): DriverFormState => ({
    mode: 'create',
    name: '',
    phone: '',
    city: 'الرياض',
    vehicleType: 'car',
    platformFeePercent: 2.0,
    activationCode: CaptainService.generateActivationCode('CAP'),
    status: 'active',
  });

  useEffect(() => {
    if (!isOpen) {
      setFormSheet(null);
      setErrorMsg(null);
      return;
    }
    if (!isOwner) return;

    loadCaptains();
    if (initialMode === 'create') {
      setErrorMsg(null);
      setFormSheet(buildCreateFormState());
    } else {
      setFormSheet(null);
    }
  }, [isOpen, isOwner, initialMode]);

  const stats = useMemo(() => {
    let active = 0;
    let pending = 0;
    let suspended = 0;
    let totalCommission = 0;
    for (const c of captains) {
      if (c.status === 'active') active++;
      else if (c.status === 'pending_activation') pending++;
      else if (c.status === 'suspended') suspended++;
      totalCommission += c.totalPlatformCommission || 0;
    }
    return { total: captains.length, active, pending, suspended, totalCommission };
  }, [captains]);

  const filteredCaptains = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return captains.filter((c) => {
      if (filterTab === 'active' && c.status !== 'active') return false;
      if (filterTab === 'pending' && c.status !== 'pending_activation') return false;
      if (filterTab === 'suspended' && c.status !== 'suspended') return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        (c.activationCode || '').toLowerCase().includes(q)
      );
    });
  }, [captains, filterTab, searchQuery]);

  if (!isOpen || !isOwner) return null;

  const copyToClipboard = (text: string, key: string) => {
    try {
      navigator.clipboard?.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {}
  };

  const buildWhatsAppLink = (cap: DeliveryCaptain) => {
    const cleanPhone = cap.phone.replace(/\D/g, '');
    const intlPhone = cleanPhone.startsWith('966') ? cleanPhone : `966${cleanPhone.replace(/^0+/, '')}`;
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://quick-ecommerce-saas-app.web.app';
    const msg = encodeURIComponent(
      `السلام عليكم كابتن ${cap.name} 🌟\nكود التفعيل الخاص بك في منصة Quick E-Commerce:\n🔑 ${cap.activationCode || '—'}\n💰 نسبة المنصة: ${cap.platformFeePercent}%\n🚗 رابط بوابة الكباتن:\n${origin}/?view=captain`
    );
    return `https://wa.me/${intlPhone}?text=${msg}`;
  };

  const selfJoinUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?view=captain`
      : 'https://quick-ecommerce-saas-app.web.app/?view=captain';

  const openCreateSheet = () => {
    setErrorMsg(null);
    setFormSheet(buildCreateFormState());
  };

  const openEditSheet = (cap: DeliveryCaptain) => {
    setErrorMsg(null);
    setFormSheet({
      mode: 'edit',
      captainId: cap.id,
      name: cap.name,
      phone: cap.phone,
      city: cap.city || 'الرياض',
      vehicleType: cap.vehicleType || 'car',
      platformFeePercent: cap.platformFeePercent ?? 2.0,
      activationCode: cap.activationCode || CaptainService.generateActivationCode('CAP'),
      status: cap.status,
    });
  };

  const handleSaveForm = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!formSheet || isSavingForm) return;
    setErrorMsg(null);
    setIsSavingForm(true);

    if (formSheet.mode === 'create') {
      const res = await CaptainService.ownerRegisterCaptain({
        name: formSheet.name,
        phone: formSheet.phone,
        city: formSheet.city,
        vehicleType: formSheet.vehicleType,
        platformFeePercent: formSheet.platformFeePercent,
        activationCode: formSheet.activationCode.trim() || undefined,
        activateImmediately: formSheet.status === 'active',
      });
      setIsSavingForm(false);

      if (!res.success || !res.captain) {
        setErrorMsg(res.error || 'فشل تسجيل الكابتن.');
        return;
      }

      setCaptains((prev) => [res.captain!, ...prev.filter((c) => c.id !== res.captain!.id)]);
      setToast({
        message: `تم تسجيل "${res.captain.name}" وإصدار كود التفعيل بنجاح`,
        code: res.activationCode || res.captain.activationCode,
        whatsAppUrl: res.whatsAppUrl,
      });
      setFormSheet(null);
      return;
    }

    const res = await CaptainService.ownerUpdateCaptain(formSheet.captainId!, {
      name: formSheet.name,
      phone: formSheet.phone,
      city: formSheet.city,
      vehicleType: formSheet.vehicleType,
      platformFeePercent: formSheet.platformFeePercent,
      activationCode: formSheet.activationCode.trim().toUpperCase(),
      status: formSheet.status,
    });
    setIsSavingForm(false);

    if (!res.success || !res.captain) {
      setErrorMsg(res.error || 'فشل حفظ تعديلات الكابتن.');
      return;
    }

    setCaptains((prev) => prev.map((c) => (c.id === formSheet.captainId ? res.captain! : c)));
    setToast({
      message: `تم تحديث بيانات "${res.captain.name}" بنجاح`,
      code: res.captain.activationCode,
      whatsAppUrl: res.whatsAppUrl,
    });
    setFormSheet(null);
  };

  const handleQuickApprove = async (cap: DeliveryCaptain) => {
    setBusyId(cap.id);
    setErrorMsg(null);
    const res = await CaptainService.ownerActivateCaptainRemote(
      cap.id,
      cap.platformFeePercent ?? 2.0,
      cap.activationCode || undefined
    );
    setBusyId(null);

    if (!res.success || !res.captain) {
      setErrorMsg(res.error || 'فشل اعتماد الكابتن.');
      return;
    }

    setCaptains((prev) => prev.map((c) => (c.id === cap.id ? res.captain! : c)));
    setToast({
      message: `تم اعتماد وتفعيل "${res.captain.name}"`,
      code: res.activationCode || res.captain.activationCode,
      whatsAppUrl: res.whatsAppUrl,
    });
  };

  const handleConfirmSingleDelete = async () => {
    if (!confirmDeleteTarget) return;
    const target = confirmDeleteTarget;
    setConfirmDeleteTarget(null);
    setBusyId(target.id);
    setErrorMsg(null);

    const snapshot = captains;
    setCaptains((prev) => prev.filter((c) => c.id !== target.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(target.id);
      return next;
    });

    const res = await CaptainService.ownerDeleteCaptain(target.id);
    setBusyId(null);

    if (!res.success) {
      setCaptains(snapshot);
      setErrorMsg(res.error || 'تعذر حذف الكابتن.');
      return;
    }

    setToast({ message: `تم حذف "${target.name}" نهائياً` });
  };

  const handleConfirmBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setConfirmBulkDelete(false);
    setIsBulkDeleting(true);
    setErrorMsg(null);

    const snapshot = captains;
    const idSet = new Set(ids);
    setCaptains((prev) => prev.filter((c) => !idSet.has(c.id)));
    setSelectedIds(new Set());

    const res = await CaptainService.ownerBulkDeleteCaptains(ids);
    setIsBulkDeleting(false);

    if (!res.success) {
      setCaptains(snapshot);
      setErrorMsg(res.error || 'فشل الحذف الجماعي.');
      return;
    }

    setToast({ message: `تم حذف ${ids.length} كابتن نهائياً بنجاح` });
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allVisibleSelected =
    filteredCaptains.length > 0 && filteredCaptains.every((c) => selectedIds.has(c.id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredCaptains.map((c) => c.id)));
    }
  };

  const VehicleIcon = ({ type }: { type: DeliveryCaptain['vehicleType'] }) => {
    if (type === 'motorcycle') return <Bike className="w-3.5 h-3.5" />;
    if (type === 'van') return <Truck className="w-3.5 h-3.5" />;
    return <Car className="w-3.5 h-3.5" />;
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex sm:items-center sm:justify-center sm:p-6 bg-stone-950/60 backdrop-blur-xs"
      dir="rtl"
    >
      <div className="hidden sm:block fixed inset-0" onClick={onClose} aria-hidden="true" />

      {/* Full-viewport 100dvh app shell on mobile (never collides with Chrome/Safari header); sleek centered card on desktop */}
      <div className="relative z-10 w-full h-[100dvh] sm:h-auto sm:max-h-[86dvh] sm:max-w-2xl bg-stone-50 sm:rounded-3xl shadow-2xl border-0 sm:border sm:border-stone-200 flex flex-col overflow-hidden">
        {/* Sticky Top App Bar */}
        <header className="shrink-0 bg-white border-b border-stone-200 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {formSheet ? (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setFormSheet(null);
                  }}
                  className="w-10 h-10 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label="رجوع للقائمة"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              ) : (
                <div className="w-10 h-10 rounded-xl bg-stone-950 text-amber-400 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
              )}

              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-black text-stone-900 truncate">
                  {formSheet
                    ? formSheet.mode === 'create'
                      ? 'تسجيل كابتن جديد'
                      : 'تعديل بيانات الكابتن'
                    : 'إدارة الكباتن (المالك)'}
                </h2>
                <p className="text-[11px] text-stone-500 truncate">
                  {formSheet
                    ? 'يُحفظ مباشرة في السحابة ويُصدر كود التفعيل فوراً'
                    : 'حصري للمالك · مخفي تماماً عن التجار والمتسوقين'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!formSheet && (
                <button
                  type="button"
                  onClick={loadCaptains}
                  disabled={isLoading}
                  className="w-10 h-10 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 flex items-center justify-center cursor-pointer disabled:opacity-50"
                  aria-label="تحديث"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-10 h-10 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 flex items-center justify-center cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {!formSheet && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={openCreateSheet}
                className="flex-1 sm:flex-initial h-10 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition-colors whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4 shrink-0" />
                <span>تسجيل كابتن جديد</span>
              </button>
              <button
                type="button"
                onClick={() => copyToClipboard(selfJoinUrl, 'self_join_link')}
                className="h-10 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 border border-stone-200 text-stone-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                title="نسخ رابط التسجيل الذاتي للكباتن"
              >
                {copiedKey === 'self_join_link' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="text-emerald-700">تم نسخ الرابط</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                    <span>نسخ رابط التسجيل الذاتي</span>
                  </>
                )}
              </button>
            </div>
          )}
        </header>

        {/* Scrollable Content Body */}
        <main className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 space-y-4">
          {/* Error Alert */}
          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{errorMsg}</span>
              </div>
              <button type="button" onClick={() => setErrorMsg(null)} className="p-1 cursor-pointer shrink-0">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Success Toast with Quick Copy & WhatsApp */}
          {toast && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{toast.message}</span>
                </div>
                <button type="button" onClick={() => setToast(null)} className="p-1 text-emerald-700 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              {(toast.code || toast.whatsAppUrl) && (
                <div className="flex flex-wrap items-center gap-2">
                  {toast.code && (
                    <button
                      type="button"
                      onClick={() => copyToClipboard(toast.code!, 'toast')}
                      className="h-9 px-3 rounded-xl bg-white border border-emerald-300 font-mono font-black text-emerald-950 flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>{toast.code}</span>
                      {copiedKey === 'toast' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                    </button>
                  )}
                  {toast.whatsAppUrl && (
                    <a
                      href={toast.whatsAppUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>إرسال عبر واتساب</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          )}

          {/* VIEW A: Add / Edit Driver Form */}
          {formSheet ? (
            <form id="owner-driver-form" onSubmit={handleSaveForm} className="space-y-4 pb-2">
              <div className="bg-white p-4 rounded-2xl border border-stone-200 space-y-4 shadow-2xs">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">الاسم الكامل *</label>
                  <input
                    type="text"
                    required
                    value={formSheet.name}
                    onChange={(e) => setFormSheet({ ...formSheet, name: e.target.value })}
                    placeholder="مثال: عبدالله القحطاني"
                    className="w-full h-12 px-3.5 bg-stone-50 border border-stone-300 rounded-xl text-base sm:text-sm text-stone-900 focus:bg-white focus:border-stone-900 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">رقم الجوال (واتساب) *</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    value={formSheet.phone}
                    onChange={(e) => setFormSheet({ ...formSheet, phone: e.target.value })}
                    placeholder="05XXXXXXXX"
                    dir="ltr"
                    className="w-full h-12 px-3.5 bg-stone-50 border border-stone-300 rounded-xl text-base sm:text-sm font-mono text-stone-900 text-right focus:bg-white focus:border-stone-900 outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1.5">المدينة *</label>
                    <select
                      value={ALL_SAUDI_CITIES.includes(formSheet.city) ? formSheet.city : CUSTOM_CITY_OPTION}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormSheet({ ...formSheet, city: val === CUSTOM_CITY_OPTION ? '' : val });
                      }}
                      className="w-full h-12 px-3.5 bg-stone-50 border border-stone-300 rounded-xl text-base sm:text-sm text-stone-900 focus:bg-white focus:border-stone-900 outline-none"
                    >
                      {ALL_SAUDI_CITIES.map((city) => (
                        <option key={city} value={city}>
                          {city}
                        </option>
                      ))}
                      <option value={CUSTOM_CITY_OPTION}>أخرى (اكتب اسم المدينة يدوياً)...</option>
                    </select>
                    {!ALL_SAUDI_CITIES.includes(formSheet.city) && (
                      <input
                        type="text"
                        required
                        value={formSheet.city}
                        onChange={(e) => setFormSheet({ ...formSheet, city: e.target.value })}
                        placeholder="اكتب اسم المدينة أو المحافظة..."
                        className="mt-2 w-full h-11 px-3.5 bg-white border border-stone-300 rounded-xl text-base sm:text-sm text-stone-900 outline-none focus:border-stone-900"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1.5">نوع المركبة</label>
                    <select
                      value={formSheet.vehicleType}
                      onChange={(e) => setFormSheet({ ...formSheet, vehicleType: e.target.value as any })}
                      className="w-full h-12 px-3.5 bg-stone-50 border border-stone-300 rounded-xl text-base sm:text-sm text-stone-900 focus:bg-white focus:border-stone-900 outline-none"
                    >
                      <option value="car">سيارة</option>
                      <option value="motorcycle">دراجة نارية</option>
                      <option value="van">فان / شاحنة خفيفة</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-stone-200 space-y-4 shadow-2xs">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">كود التفعيل</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={formSheet.activationCode}
                      onChange={(e) =>
                        setFormSheet({ ...formSheet, activationCode: e.target.value.toUpperCase() })
                      }
                      dir="ltr"
                      placeholder="CAP-XXXX"
                      className="flex-1 h-12 px-3.5 bg-stone-50 border border-stone-300 rounded-xl text-base sm:text-sm font-mono font-bold uppercase text-stone-900"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setFormSheet({
                          ...formSheet,
                          activationCode: CaptainService.generateActivationCode('CAP'),
                        })
                      }
                      className="h-12 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Sparkles className="w-4 h-4 text-amber-600" />
                      <span>توليد</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">نسبة عمولة المنصة (%)</label>
                  <div className="grid grid-cols-4 gap-2">
                    {FEE_PRESETS.map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setFormSheet({ ...formSheet, platformFeePercent: pct })}
                        className={`h-11 rounded-xl text-xs font-black border cursor-pointer transition-colors ${
                          formSheet.platformFeePercent === pct
                            ? 'bg-stone-950 text-white border-stone-950'
                            : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">حالة الحساب</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'active', label: 'نشط ومعتمد', activeCls: 'border-emerald-600 bg-emerald-50 text-emerald-900' },
                      { id: 'pending_activation', label: 'معلق', activeCls: 'border-amber-500 bg-amber-50 text-amber-900' },
                      { id: 'suspended', label: 'موقوف', activeCls: 'border-rose-500 bg-rose-50 text-rose-900' },
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setFormSheet({ ...formSheet, status: st.id as any })}
                        className={`h-11 rounded-xl text-xs font-bold border text-center cursor-pointer ${
                          formSheet.status === st.id
                            ? st.activeCls
                            : 'border-stone-200 bg-stone-50 text-stone-600'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </form>
          ) : (
            /* VIEW B: Driver Directory */
            <>
              {/* Compact KPI Strip */}
              <div className="grid grid-cols-4 gap-2">
                <div className="p-2.5 rounded-2xl bg-white border border-stone-200 text-center shadow-2xs">
                  <p className="text-[10px] font-bold text-stone-500">الكل</p>
                  <p className="text-lg font-black text-stone-900">{stats.total}</p>
                </div>
                <div className="p-2.5 rounded-2xl bg-white border border-emerald-200 text-center shadow-2xs">
                  <p className="text-[10px] font-bold text-emerald-700">نشط</p>
                  <p className="text-lg font-black text-emerald-700">{stats.active}</p>
                </div>
                <div className="p-2.5 rounded-2xl bg-white border border-amber-200 text-center shadow-2xs">
                  <p className="text-[10px] font-bold text-amber-700">معلق</p>
                  <p className="text-lg font-black text-amber-700">{stats.pending}</p>
                </div>
                <div className="p-2.5 rounded-2xl bg-white border border-indigo-200 text-center shadow-2xs">
                  <p className="text-[10px] font-bold text-indigo-700">العمولات</p>
                  <p className="text-sm font-black text-indigo-900 font-mono mt-1">
                    {stats.totalCommission.toFixed(0)} ر.س
                  </p>
                </div>
              </div>

              {/* Search + Filter Pills */}
              <div className="space-y-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ابحث بالاسم، الجوال، المدينة، أو الكود..."
                    className="w-full h-11 pr-10 pl-4 bg-white border border-stone-200 rounded-xl text-base sm:text-xs text-stone-900 outline-none focus:border-stone-400"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    {(
                      [
                        { id: 'all', label: `الكل (${stats.total})` },
                        { id: 'pending', label: `معلق (${stats.pending})` },
                        { id: 'active', label: `نشط (${stats.active})` },
                        { id: 'suspended', label: `موقوف (${stats.suspended})` },
                      ] as { id: FilterTab; label: string }[]
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setFilterTab(t.id)}
                        className={`h-9 px-3 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                          filterTab === t.id
                            ? 'bg-stone-950 text-white'
                            : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-100'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {filteredCaptains.length > 0 && (
                    <button
                      type="button"
                      onClick={toggleSelectAllVisible}
                      className="h-9 px-3 rounded-xl bg-white border border-stone-200 hover:bg-stone-100 text-stone-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      {allVisibleSelected ? (
                        <CheckSquare className="w-4 h-4 text-stone-900" />
                      ) : (
                        <Square className="w-4 h-4 text-stone-400" />
                      )}
                      <span>{allVisibleSelected ? 'إلغاء' : 'تحديد الكل'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Bulk Delete Bar */}
              {selectedIds.size > 0 && (
                <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-rose-900">
                    تم تحديد {selectedIds.size} كابتن
                  </span>
                  <button
                    type="button"
                    disabled={isBulkDeleting}
                    onClick={() => setConfirmBulkDelete(true)}
                    className="h-9 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isBulkDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                    <span>حذف المحدد ({selectedIds.size})</span>
                  </button>
                </div>
              )}

              {/* Captains List */}
              {isLoading ? (
                <div className="py-16 text-center text-stone-500 text-xs flex flex-col items-center gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-stone-400" />
                  <span>جاري تحميل الكباتن من السحابة...</span>
                </div>
              ) : filteredCaptains.length === 0 ? (
                <div className="py-12 px-4 text-center bg-white rounded-2xl border border-dashed border-stone-300 space-y-3">
                  <Truck className="w-9 h-9 text-stone-300 mx-auto" />
                  <div>
                    <p className="text-sm font-black text-stone-800">لا يوجد كباتن مسجلون حالياً</p>
                    <p className="text-xs text-stone-500 mt-1">
                      سجّل أول كابتن وأصدر له كود التفعيل لإرساله مباشرة عبر واتساب.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openCreateSheet}
                    className="h-11 px-5 rounded-xl bg-stone-950 hover:bg-stone-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4 text-amber-400" />
                    <span>تسجيل كابتن جديد</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5 pb-4">
                  {filteredCaptains.map((cap) => {
                    const isSelected = selectedIds.has(cap.id);
                    const isBusy = busyId === cap.id;

                    return (
                      <div
                        key={cap.id}
                        className={`p-3.5 rounded-2xl bg-white border shadow-2xs transition-colors space-y-3 ${
                          isSelected ? 'border-rose-400 ring-1 ring-rose-200' : 'border-stone-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <button
                              type="button"
                              onClick={() => toggleSelect(cap.id)}
                              className="mt-0.5 p-0.5 text-stone-500 hover:text-stone-900 cursor-pointer shrink-0"
                              aria-label={`تحديد ${cap.name}`}
                            >
                              {isSelected ? (
                                <CheckSquare className="w-4 h-4 text-rose-600" />
                              ) : (
                                <Square className="w-4 h-4" />
                              )}
                            </button>

                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <h4 className="text-sm font-black text-stone-900 truncate">{cap.name}</h4>
                                {cap.status === 'active' && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                    نشط
                                  </span>
                                )}
                                {cap.status === 'pending_activation' && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                                    بانتظار الاعتماد
                                  </span>
                                )}
                                {cap.status === 'suspended' && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                                    موقوف
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
                                <span className="inline-flex items-center gap-1 font-mono" dir="ltr">
                                  <Phone className="w-3 h-3 text-stone-400" />
                                  {cap.phone}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="w-3 h-3 text-stone-400" />
                                  {cap.city}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <VehicleIcon type={cap.vehicleType} />
                                  {cap.platformFeePercent}%
                                </span>
                              </div>
                            </div>
                          </div>

                          {cap.activationCode && (
                            <button
                              type="button"
                              onClick={() => copyToClipboard(cap.activationCode!, cap.id)}
                              className="h-8 px-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 border border-stone-200 text-stone-900 font-mono text-[11px] font-black flex items-center gap-1.5 shrink-0 cursor-pointer"
                              title="نسخ كود التفعيل"
                            >
                              <KeyRound className="w-3 h-3 text-amber-600" />
                              <span>{cap.activationCode}</span>
                              {copiedKey === cap.id ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3 text-stone-400" />
                              )}
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 pt-2 border-t border-stone-100">
                          {cap.status === 'pending_activation' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleQuickApprove(cap)}
                              className="flex-1 h-10 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                              <span>اعتماد</span>
                            </button>
                          )}

                          <a
                            href={buildWhatsAppLink(cap)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 h-10 px-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>واتساب</span>
                          </a>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openEditSheet(cap)}
                            className="flex-1 h-10 px-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>تعديل</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteTarget(cap)}
                            className="h-10 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                            aria-label={`حذف ${cap.name}`}
                          >
                            {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                            <span>حذف</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </main>

        {/* Sticky Bottom Action Bar for Create/Edit Form */}
        {formSheet && (
          <footer className="shrink-0 bg-white border-t border-stone-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setFormSheet(null);
              }}
              className="flex-1 h-12 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-sm font-bold cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              form="owner-driver-form"
              disabled={isSavingForm}
              className="flex-[2] h-12 rounded-xl bg-stone-950 hover:bg-stone-800 text-white text-sm font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isSavingForm ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4 text-amber-400" />}
              <span>{formSheet.mode === 'create' ? 'حفظ وإصدار الكود' : 'حفظ التعديلات'}</span>
            </button>
          </footer>
        )}
      </div>

      {/* Single Delete Confirmation */}
      {confirmDeleteTarget && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-stone-950/75 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl border border-rose-200 space-y-4">
            <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto">
              <Ban className="w-5 h-5" />
            </div>
            <div className="text-center space-y-1">
              <h4 className="text-sm font-black text-stone-900">حذف الكابتن نهائياً؟</h4>
              <p className="text-xs text-stone-600 leading-relaxed">
                سيتم حذف <strong>{confirmDeleteTarget.name}</strong> ({confirmDeleteTarget.phone}) وإلغاء كوده نهائياً.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteTarget(null)}
                className="flex-1 h-11 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmSingleDelete}
                className="flex-1 h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>حذف نهائي</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Confirmation */}
      {confirmBulkDelete && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-stone-950/75 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl border border-rose-200 space-y-4">
            <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto">
              <Trash2 className="w-5 h-5" />
            </div>
            <div className="text-center space-y-1">
              <h4 className="text-sm font-black text-stone-900">حذف {selectedIds.size} كابتن نهائياً؟</h4>
              <p className="text-xs text-stone-600 leading-relaxed">
                سيتم مسح جميع الكباتن المحددين نهائياً من قاعدة البيانات.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmBulkDelete(false)}
                className="flex-1 h-11 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmBulkDelete}
                className="flex-1 h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>حذف الكل ({selectedIds.size})</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
