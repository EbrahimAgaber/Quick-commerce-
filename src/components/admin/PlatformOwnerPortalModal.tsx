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
  PauseCircle,
  PlayCircle,
  Car,
  Bike,
  Truck,
  MapPin,
  Phone,
  AlertCircle,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { StoreSettings, MerchantUser } from '../../types/store';
import { DeliveryCaptain } from '../../types/captain';
import { CaptainService } from '../../services/captainService';
import { isPlatformSuperOwner } from '../../utils/security';

interface PlatformOwnerPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: StoreSettings;
  storeSlug?: string;
  currentUser?: MerchantUser | null;
}

const SAUDI_CITIES = [
  'الرياض',
  'جدة',
  'مكة المكرمة',
  'المدينة المنورة',
  'الدمام',
  'الخبر',
  'الظهران',
  'الأحساء',
  'الطائف',
  'أبها',
  'خميس مشيط',
  'تبوك',
  'بريدة',
  'حائل',
  'جازان',
  'نجران',
  'ينبع',
  'الجبيل',
];

const FEE_PRESETS = [1.0, 1.5, 2.0, 2.5];

export const PlatformOwnerPortalModal: React.FC<PlatformOwnerPortalModalProps> = ({
  isOpen,
  onClose,
  currentUser,
}) => {
  const isOwner = isPlatformSuperOwner(currentUser);

  const [captains, setCaptains] = useState<DeliveryCaptain[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<{
    message: string;
    code?: string;
    whatsAppUrl?: string;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<'all' | 'pending' | 'active' | 'suspended' | 'register'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Register new driver form state
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regCity, setRegCity] = useState('الرياض');
  const [regVehicle, setRegVehicle] = useState<'car' | 'motorcycle' | 'van'>('car');
  const [regFee, setRegFee] = useState<number>(2.0);
  const [regCode, setRegCode] = useState('');
  const [regActivateNow, setRegActivateNow] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Per-row inline controls
  const [rowFees, setRowFees] = useState<Record<string, number>>({});
  const [rowCodes, setRowCodes] = useState<Record<string, string>>({});
  const [busyCaptainId, setBusyCaptainId] = useState<string | null>(null);
  const [confirmDeleteCaptain, setConfirmDeleteCaptain] = useState<DeliveryCaptain | null>(null);

  const loadCaptains = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    const res = await CaptainService.ownerFetchAllCaptains();
    if (res.success) {
      setCaptains(res.captains);
    } else {
      setCaptains(res.captains);
      setErrorMsg(res.error || 'تعذر تحميل بيانات الكباتن من الخادم.');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    if (isOpen && isOwner) {
      loadCaptains();
    }
  }, [isOpen, isOwner]);

  const stats = useMemo(() => {
    const active = captains.filter((c) => c.status === 'active').length;
    const pending = captains.filter((c) => c.status === 'pending_activation').length;
    const suspended = captains.filter((c) => c.status === 'suspended').length;
    const totalCommission = captains.reduce((sum, c) => sum + (c.totalPlatformCommission || 0), 0);
    return { total: captains.length, active, pending, suspended, totalCommission };
  }, [captains]);

  const filteredCaptains = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return captains.filter((c) => {
      if (activeTab === 'pending' && c.status !== 'pending_activation') return false;
      if (activeTab === 'active' && c.status !== 'active') return false;
      if (activeTab === 'suspended' && c.status !== 'suspended') return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        (c.activationCode || '').toLowerCase().includes(q)
      );
    });
  }, [captains, activeTab, searchQuery]);

  if (!isOpen) return null;

  // Strict Identity Gate: completely hidden/blocked for anyone who is not the verified Platform Owner
  if (!isOwner) {
    return null;
  }

  const copyToClipboard = (text: string, key: string) => {
    try {
      navigator.clipboard?.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {}
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessBanner(null);
    setIsSubmitting(true);

    const res = await CaptainService.ownerRegisterCaptain({
      name: regName,
      phone: regPhone,
      city: regCity,
      vehicleType: regVehicle,
      platformFeePercent: regFee,
      activationCode: regCode.trim() || undefined,
      activateImmediately: regActivateNow,
    });

    setIsSubmitting(false);

    if (!res.success || !res.captain) {
      setErrorMsg(res.error || 'فشل تسجيل الكابتن.');
      return;
    }

    setCaptains((prev) => [res.captain!, ...prev.filter((c) => c.id !== res.captain!.id)]);
    setSuccessBanner({
      message: `تم تسجيل الكابتن "${res.captain.name}" بنجاح${regActivateNow ? ' وتفعيله فوراً' : ' (بانتظار التفعيل)'}.`,
      code: res.activationCode || res.captain.activationCode,
      whatsAppUrl: res.whatsAppUrl,
    });
    setRegName('');
    setRegPhone('');
    setRegCode('');
    setActiveTab('all');
  };

  const handleActivateCaptain = async (cap: DeliveryCaptain) => {
    setBusyCaptainId(cap.id);
    setErrorMsg(null);
    const fee = rowFees[cap.id] ?? cap.platformFeePercent ?? 2.0;
    const code = (rowCodes[cap.id] ?? cap.activationCode ?? '').trim() || undefined;

    const res = await CaptainService.ownerActivateCaptainRemote(cap.id, fee, code);
    setBusyCaptainId(null);

    if (!res.success || !res.captain) {
      setErrorMsg(res.error || 'فشل تفعيل الكابتن.');
      return;
    }

    setCaptains((prev) => prev.map((c) => (c.id === cap.id ? res.captain! : c)));
    setSuccessBanner({
      message: `تم اعتماد وتفعيل الكابتن "${res.captain.name}" بنسبة ${res.captain.platformFeePercent}%.`,
      code: res.activationCode || res.captain.activationCode,
      whatsAppUrl: res.whatsAppUrl,
    });
  };

  const handleSaveRowCodeAndFee = async (cap: DeliveryCaptain) => {
    setBusyCaptainId(cap.id);
    setErrorMsg(null);
    const fee = rowFees[cap.id] ?? cap.platformFeePercent ?? 2.0;
    const code = (rowCodes[cap.id] ?? cap.activationCode ?? '').trim().toUpperCase();

    const res = await CaptainService.ownerUpdateCaptain(cap.id, {
      platformFeePercent: fee,
      ...(code ? { activationCode: code } : {}),
    });
    setBusyCaptainId(null);

    if (!res.success || !res.captain) {
      setErrorMsg(res.error || 'فشل تحديث الكود والنسبة.');
      return;
    }

    setCaptains((prev) => prev.map((c) => (c.id === cap.id ? res.captain! : c)));
    setSuccessBanner({
      message: `تم تحديث كود ونسبة الكابتن "${res.captain.name}".`,
      code: res.captain.activationCode,
      whatsAppUrl: res.whatsAppUrl,
    });
  };

  const handleToggleSuspend = async (cap: DeliveryCaptain) => {
    setBusyCaptainId(cap.id);
    setErrorMsg(null);
    const nextStatus = cap.status === 'suspended' ? 'active' : 'suspended';
    const res = await CaptainService.ownerUpdateCaptain(cap.id, { status: nextStatus });
    setBusyCaptainId(null);

    if (!res.success || !res.captain) {
      setErrorMsg(res.error || 'فشل تغيير حالة الكابتن.');
      return;
    }

    setCaptains((prev) => prev.map((c) => (c.id === cap.id ? res.captain! : c)));
    setSuccessBanner({
      message:
        nextStatus === 'suspended'
          ? `تم إيقاف حساب الكابتن "${res.captain.name}" مؤقتاً.`
          : `تم إعادة تفعيل الكابتن "${res.captain.name}" بنجاح.`,
    });
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteCaptain) return;
    const target = confirmDeleteCaptain;
    setBusyCaptainId(target.id);
    setErrorMsg(null);

    const res = await CaptainService.ownerDeleteCaptain(target.id);
    setBusyCaptainId(null);
    setConfirmDeleteCaptain(null);

    if (!res.success) {
      setErrorMsg(res.error || 'فشل حذف الكابتن.');
      return;
    }

    setCaptains((prev) => prev.filter((c) => c.id !== target.id));
    setSuccessBanner({
      message: `تم حذف الكابتن "${target.name}" نهائياً من قاعدة البيانات.`,
    });
  };

  const buildWhatsAppLinkForCaptain = (cap: DeliveryCaptain) => {
    const cleanPhone = cap.phone.replace(/\D/g, '');
    const intlPhone = cleanPhone.startsWith('966') ? cleanPhone : `966${cleanPhone.replace(/^0+/, '')}`;
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://quick-ecommerce-saas-app.web.app';
    const msg = encodeURIComponent(
      `السلام عليكم كابتن ${cap.name} 🌟\nكود التفعيل الخاص بك في منصة Quick E-Commerce:\n🔑 ${cap.activationCode || '—'}\n💰 نسبة المنصة: ${cap.platformFeePercent}%\n🚗 رابط بوابة الكباتن:\n${origin}/?view=captain`
    );
    return `https://wa.me/${intlPhone}?text=${msg}`;
  };

  const VehicleIcon = ({ type }: { type: DeliveryCaptain['vehicleType'] }) => {
    if (type === 'motorcycle') return <Bike className="w-3.5 h-3.5" />;
    if (type === 'van') return <Truck className="w-3.5 h-3.5" />;
    return <Car className="w-3.5 h-3.5" />;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto bg-stone-950/80 backdrop-blur-xs"
      dir="rtl"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="relative w-full max-w-5xl bg-white rounded-3xl shadow-2xl overflow-hidden z-10 border border-stone-200 my-auto flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-stone-800 bg-stone-950 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black">لوحة مالك المنصة — إدارة الكباتن والأكواد</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  حصري للمالك فقط
                </span>
              </div>
              <p className="text-xs text-stone-400 mt-0.5">
                تسجيل الكباتن، إصدار وإرسال أكواد التفعيل، تعديل النسبة، الإيقاف والحذف النهائي (مخفية تماماً عن التجار والمتسوقين)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadCaptains}
              disabled={isLoading}
              className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">تحديث</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-300 flex items-center justify-center cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="p-3 rounded-2xl bg-stone-50 border border-stone-200">
              <p className="text-[11px] font-bold text-stone-500">إجمالي الكباتن</p>
              <p className="text-xl font-black text-stone-900 mt-0.5">{stats.total}</p>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
              <p className="text-[11px] font-bold text-emerald-700">نشط ومعتمد</p>
              <p className="text-xl font-black text-emerald-900 mt-0.5">{stats.active}</p>
            </div>
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
              <p className="text-[11px] font-bold text-amber-700">بانتظار التفعيل</p>
              <p className="text-xl font-black text-amber-900 mt-0.5">{stats.pending}</p>
            </div>
            <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200">
              <p className="text-[11px] font-bold text-rose-700">موقوف</p>
              <p className="text-xl font-black text-rose-900 mt-0.5">{stats.suspended}</p>
            </div>
            <div className="p-3 rounded-2xl bg-indigo-50 border border-indigo-200 col-span-2 sm:col-span-1">
              <p className="text-[11px] font-bold text-indigo-700">عمولات المنصة</p>
              <p className="text-lg font-black text-indigo-950 font-mono mt-0.5">
                {stats.totalCommission.toFixed(2)} ر.س
              </p>
            </div>
          </div>

          {/* Alerts */}
          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              <button type="button" onClick={() => setErrorMsg(null)} className="text-rose-500 hover:text-rose-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {successBanner && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{successBanner.message}</span>
                {successBanner.code && (
                  <span className="px-2.5 py-0.5 rounded-lg bg-white border border-emerald-300 font-mono font-black text-emerald-950">
                    {successBanner.code}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {successBanner.code && (
                  <button
                    type="button"
                    onClick={() => copyToClipboard(successBanner.code!, 'banner')}
                    className="px-2.5 py-1.5 rounded-xl bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-900 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    {copiedId === 'banner' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedId === 'banner' ? 'تم النسخ' : 'نسخ الكود'}</span>
                  </button>
                )}
                {successBanner.whatsAppUrl && (
                  <a
                    href={successBanner.whatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>إرسال الكود عبر واتساب</span>
                  </a>
                )}
                <button type="button" onClick={() => setSuccessBanner(null)} className="text-emerald-700 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Navigation Tabs & Primary Register CTA */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-stone-200 pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: `الكل (${stats.total})` },
                { id: 'pending', label: `بانتظار التفعيل (${stats.pending})` },
                { id: 'active', label: `النشطون (${stats.active})` },
                { id: 'suspended', label: `الموقوفون (${stats.suspended})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id as any)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                    activeTab === t.id
                      ? 'bg-stone-900 text-white'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'register' ? 'all' : 'register')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === 'register'
                  ? 'bg-amber-600 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span>{activeTab === 'register' ? 'عرض قائمة الكباتن' : '+ تسجيل كابتن جديد وإصدار كود'}</span>
            </button>
          </div>

          {/* Register New Driver Form */}
          {activeTab === 'register' ? (
            <form onSubmit={handleRegisterSubmit} className="p-4 sm:p-5 rounded-2xl bg-stone-50 border border-stone-200 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-black text-stone-900 flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-emerald-600" />
                  <span>تسجيل كابتن توصيل جديد مباشرة من المالك</span>
                </h4>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">اسم الكابتن الكامل *</label>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="مثال: عبدالله القحطاني"
                    className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl text-xs text-stone-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">رقم الجوال (واتساب) *</label>
                  <input
                    type="tel"
                    required
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="05XXXXXXXX"
                    dir="ltr"
                    className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl text-xs font-mono text-stone-900 text-right"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">المدينة *</label>
                  <select
                    value={regCity}
                    onChange={(e) => setRegCity(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl text-xs text-stone-900"
                  >
                    {SAUDI_CITIES.map((city) => (
                      <option key={city} value={city}>
                        {city}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">نوع المركبة</label>
                  <select
                    value={regVehicle}
                    onChange={(e) => setRegVehicle(e.target.value as any)}
                    className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl text-xs text-stone-900"
                  >
                    <option value="car">سيارة (Car)</option>
                    <option value="motorcycle">دراجة نارية (Motorcycle)</option>
                    <option value="van">فان / شاحنة خفيفة (Van)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">نسبة عمولة المنصة (%)</label>
                  <div className="flex items-center gap-1.5">
                    {FEE_PRESETS.map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setRegFee(pct)}
                        className={`px-2.5 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                          regFee === pct
                            ? 'bg-stone-900 text-white border-stone-900'
                            : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="10"
                      value={regFee}
                      onChange={(e) => setRegFee(Number(e.target.value) || 2.0)}
                      className="w-16 px-2 py-2 bg-white border border-stone-300 rounded-xl text-xs font-mono text-center"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    كود التفعيل (اتركه فارغاً للتوليد التلقائي)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={regCode}
                      onChange={(e) => setRegCode(e.target.value.toUpperCase())}
                      placeholder="CAP-XXXX"
                      dir="ltr"
                      className="flex-1 px-3.5 py-2 bg-white border border-stone-300 rounded-xl text-xs font-mono uppercase text-stone-900"
                    />
                    <button
                      type="button"
                      onClick={() => setRegCode(CaptainService.generateActivationCode('CAP'))}
                      className="px-3 py-2 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>توليد</span>
                    </button>
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={regActivateNow}
                  onChange={(e) => setRegActivateNow(e.target.checked)}
                  className="rounded border-stone-300"
                />
                <span>تفعيل الكابتن فوراً بعد التسجيل (يظهر للتجار في مدينته ويستقبل الطلبات مباشرة)</span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('all')}
                  className="px-4 py-2.5 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-800 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                  <span>حفظ الكابتن وإصدار الكود</span>
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Search bar */}
              <div className="relative">
                <Search className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث بالاسم، رقم الجوال، المدينة، أو كود التفعيل..."
                  className="w-full pr-10 pl-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900"
                />
              </div>

              {/* Captains List */}
              {isLoading ? (
                <div className="py-12 text-center text-stone-500 text-xs flex flex-col items-center gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-stone-400" />
                  <span>جاري تحميل الكباتن من السحابة...</span>
                </div>
              ) : filteredCaptains.length === 0 ? (
                <div className="py-12 text-center bg-stone-50 rounded-2xl border border-dashed border-stone-300 space-y-2">
                  <Truck className="w-8 h-8 text-stone-400 mx-auto" />
                  <p className="text-xs font-bold text-stone-700">لا يوجد كباتن مطابقون للعرض الحالي</p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('register')}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>تسجيل أول كابتن</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredCaptains.map((cap) => {
                    const isBusy = busyCaptainId === cap.id;
                    const currentFee = rowFees[cap.id] ?? cap.platformFeePercent ?? 2.0;
                    const currentCode = rowCodes[cap.id] ?? cap.activationCode ?? '';

                    return (
                      <div
                        key={cap.id}
                        className="p-4 rounded-2xl bg-white border border-stone-200 hover:border-stone-300 transition-colors space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="text-sm font-black text-stone-900">{cap.name}</h4>
                              {cap.status === 'active' && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                  نشط
                                </span>
                              )}
                              {cap.status === 'pending_activation' && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                                  بانتظار التفعيل
                                </span>
                              )}
                              {cap.status === 'suspended' && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                                  موقوف
                                </span>
                              )}
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-100 text-stone-700 inline-flex items-center gap-1">
                                <VehicleIcon type={cap.vehicleType} />
                                <span>{cap.vehicleType === 'motorcycle' ? 'دراجة' : cap.vehicleType === 'van' ? 'فان' : 'سيارة'}</span>
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-600">
                              <span className="inline-flex items-center gap-1 font-mono" dir="ltr">
                                <Phone className="w-3 h-3 text-stone-400" />
                                {cap.phone}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-stone-400" />
                                {cap.city}
                              </span>
                              <span>التوصيلات: <strong>{cap.completedDeliveries || 0}</strong></span>
                              <span>عمولة المنصة المحصلة: <strong className="font-mono">{(cap.totalPlatformCommission || 0).toFixed(2)} ر.س</strong></span>
                            </div>
                          </div>

                          {/* Top Quick Actions: WhatsApp, Suspend/Resume, Delete */}
                          <div className="flex items-center gap-1.5">
                            <a
                              href={buildWhatsAppLinkForCaptain(cap)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold flex items-center gap-1"
                              title="إرسال الكود عبر واتساب"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>واتساب</span>
                            </a>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleSuspend(cap)}
                              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                cap.status === 'suspended'
                                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                                  : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                              }`}
                            >
                              {cap.status === 'suspended' ? (
                                <>
                                  <PlayCircle className="w-3.5 h-3.5" />
                                  <span>إعادة تفعيل</span>
                                </>
                              ) : (
                                <>
                                  <PauseCircle className="w-3.5 h-3.5" />
                                  <span>إيقاف</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteCaptain(cap)}
                              className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              title="حذف الكابتن نهائياً"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>حذف</span>
                            </button>
                          </div>
                        </div>

                        {/* Code & Commission Management Row */}
                        <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 flex flex-wrap items-center justify-between gap-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-bold text-stone-700 flex items-center gap-1">
                              <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                              <span>كود التفعيل:</span>
                            </span>
                            <input
                              type="text"
                              value={currentCode}
                              onChange={(e) => setRowCodes({ ...rowCodes, [cap.id]: e.target.value.toUpperCase() })}
                              dir="ltr"
                              className="w-32 px-2.5 py-1 bg-white border border-stone-300 rounded-lg text-xs font-mono font-bold uppercase text-stone-900"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setRowCodes({ ...rowCodes, [cap.id]: CaptainService.generateActivationCode('CAP') })
                              }
                              className="px-2 py-1 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-800 text-[11px] font-bold cursor-pointer"
                            >
                              توليد جديد
                            </button>
                            {currentCode && (
                              <button
                                type="button"
                                onClick={() => copyToClipboard(currentCode, cap.id)}
                                className="px-2 py-1 rounded-lg bg-white border border-stone-300 hover:bg-stone-100 text-stone-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                {copiedId === cap.id ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                <span>{copiedId === cap.id ? 'نُسخ' : 'نسخ'}</span>
                              </button>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-bold text-stone-700">نسبة المنصة:</span>
                            <div className="flex items-center gap-1">
                              {FEE_PRESETS.map((pct) => (
                                <button
                                  key={pct}
                                  type="button"
                                  onClick={() => setRowFees({ ...rowFees, [cap.id]: pct })}
                                  className={`px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                    currentFee === pct
                                      ? 'bg-stone-900 text-white border-stone-900'
                                      : 'bg-white text-stone-700 border-stone-300'
                                  }`}
                                >
                                  {pct}%
                                </button>
                              ))}
                            </div>

                            {cap.status === 'pending_activation' ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleActivateCaptain(cap)}
                                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                                <span>اعتماد وتفعيل الآن</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleSaveRowCodeAndFee(cap)}
                                className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                <span>حفظ التعديلات</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Delete Confirmation Dialog */}
      {confirmDeleteCaptain && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-stone-950/75 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl border border-rose-200 space-y-4">
            <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto">
              <Ban className="w-5 h-5" />
            </div>
            <div className="text-center space-y-1">
              <h4 className="text-sm font-black text-stone-900">تأكيد حذف الكابتن نهائياً</h4>
              <p className="text-xs text-stone-600 leading-relaxed">
                هل أنت متأكد من حذف الكابتن <strong>{confirmDeleteCaptain.name}</strong> ({confirmDeleteCaptain.phone})؟ سيتم إلغاء كود التفعيل الخاص به وحذفه نهائياً من النظام.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteCaptain(null)}
                className="flex-1 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busyCaptainId === confirmDeleteCaptain.id}
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busyCaptainId === confirmDeleteCaptain.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span>حذف نهائي</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
