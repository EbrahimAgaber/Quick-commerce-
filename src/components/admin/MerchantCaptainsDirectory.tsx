import React, { useState, useEffect, useCallback } from 'react';
import {
  Truck,
  MapPin,
  Phone,
  MessageCircle,
  ShieldCheck,
  RefreshCw,
  Star,
  Loader2,
  UserPlus,
} from 'lucide-react';
import { CaptainService, CityCaptain } from '../../services/captainService';
import { StoreSettings } from '../../types/store';
import { isSameSaudiCity } from '../../utils/cityUtils';
import { toWhatsAppNumber } from '../../utils/digits';

interface MerchantCaptainsDirectoryProps {
  settings: StoreSettings;
  storeSlug?: string;
  isPlatformOwner?: boolean;
  onOpenPlatformOwnerPortal?: (mode?: 'list' | 'create') => void;
}

export const MerchantCaptainsDirectory: React.FC<MerchantCaptainsDirectoryProps> = ({
  settings,
  isPlatformOwner = false,
  onOpenPlatformOwnerPortal,
}) => {
  const storeCity = (settings.city || settings.geoCity || 'الرياض').trim() || 'الرياض';
  const [captains, setCaptains] = useState<CityCaptain[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const loadCityCaptains = useCallback(async () => {
    setIsLoading(true);
    try {
      const list = await CaptainService.fetchActiveCaptainsByCity(storeCity);
      const strictlyMatched = list.filter(
        (c) => c.status === 'active' && isSameSaudiCity(c.city, storeCity)
      );
      setCaptains(strictlyMatched);
    } catch {
      setCaptains([]);
    } finally {
      setIsLoading(false);
    }
  }, [storeCity]);

  useEffect(() => {
    void loadCityCaptains();
  }, [loadCityCaptains]);

  const handleDispatchWhatsApp = (captain: CityCaptain) => {
    const intlPhone = toWhatsAppNumber(captain.phone);
    if (!intlPhone) return;
    const text = encodeURIComponent(
      `السلام عليكم كابتن ${captain.name}، تحية طيبة من متجر ${settings.storeName}. لدينا طلبات توصيل في مدينة ${storeCity} ونود إسنادها لك. هل أنت متاح الآن؟`
    );
    window.open(`https://wa.me/${intlPhone}?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  const getVehicleLabel = (vehicleType: CityCaptain['vehicleType']) => {
    if (vehicleType === 'motorcycle') return 'دراجة نارية';
    if (vehicleType === 'van') return 'فان / بيك آب';
    return 'سيارة';
  };

  return (
    <div className="bg-white p-6 rounded-3xl border border-stone-200 space-y-5 shadow-sm">
      {/* Platform Owner Exclusive Control Banner (100% invisible to regular merchants) */}
      {isPlatformOwner && onOpenPlatformOwnerPortal && (
        <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-stone-950 text-amber-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-black text-amber-950">تحكم مالك المنصة — تسجيل وإدارة الكباتن</p>
              <p className="text-[11px] text-amber-800/90">
                حصري لمالك المنصة فقط · التجار يرون الكباتن النشطين في مدينتهم فقط
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenPlatformOwnerPortal('create')}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 text-xs font-black flex items-center gap-1.5 shadow-2xs cursor-pointer transition-colors whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>+ تسجيل كابتن جديد (المالك)</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenPlatformOwnerPortal('list')}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-amber-100/70 text-amber-950 border border-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>إدارة جميع الكباتن والأكواد</span>
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-4">
        <div className="space-y-1.5">
          <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2">
            <span className="p-1.5 rounded-xl bg-emerald-50 text-emerald-600">
              <Truck className="w-4 h-4" />
            </span>
            <span>كباتن التوصيل النشطون في مدينة: {storeCity}</span>
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-blue-50 text-blue-800 border border-blue-200 px-2.5 py-0.5 rounded-full">
              <MapPin className="w-3 h-3 text-blue-600" />
              <span>مدينة المتجر: {storeCity}</span>
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-0.5 rounded-full">
              <span>{captains.length} كابتن متاح</span>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadCityCaptains()}
          disabled={isLoading}
          className="text-xs text-stone-600 hover:text-stone-900 disabled:opacity-50 flex items-center gap-1.5 font-bold bg-stone-100 hover:bg-stone-200 px-3 py-1.5 rounded-xl cursor-pointer self-start sm:self-center transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>تحديث القائمة</span>
        </button>
      </div>

      {/* Body */}
      {isLoading ? (
        <div className="p-8 rounded-3xl bg-stone-50 border border-stone-200 text-center space-y-2">
          <Loader2 className="w-6 h-6 text-emerald-600 animate-spin mx-auto" />
          <p className="text-xs font-bold text-stone-600">
            جاري تحميل كباتن التوصيل النشطين في مدينة ({storeCity})...
          </p>
        </div>
      ) : captains.length === 0 ? (
        <div className="p-8 rounded-3xl bg-stone-50 border border-dashed border-stone-200 text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-white border border-stone-200 flex items-center justify-center mx-auto text-stone-400 shadow-xs">
            <Truck className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-bold text-stone-800">
              لا يوجد كباتن توصيل نشطون حالياً في مدينة ({storeCity})
            </p>
            <p className="text-[11px] text-stone-500 max-w-md mx-auto leading-relaxed">
              سيظهر الكباتن المعتمدون والنشطون المسجلون في مدينة <strong>{storeCity}</strong> هنا تلقائياً فور اعتمادهم من إدارة المنصة. إذا تغيرت مدينة متجرك، يمكنك تحديثها من إعدادات المتجر.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {captains.map((cap) => (
            <div
              key={cap.id}
              className="p-4 rounded-2xl border border-stone-200 hover:border-emerald-300 transition-all bg-stone-50/50 space-y-3 shadow-xs"
            >
              <div className="flex justify-between items-start gap-2">
                <div className="space-y-0.5 min-w-0">
                  <span className="font-bold text-stone-900 text-xs block truncate">
                    {cap.name}
                  </span>
                  <span className="text-[11px] text-stone-500 flex items-center gap-1 flex-wrap">
                    <MapPin className="w-3 h-3 text-stone-400 shrink-0" />
                    <span>{cap.city}</span>
                    <span>· {getVehicleLabel(cap.vehicleType)}</span>
                  </span>
                  <span className="text-[11px] text-stone-500 block font-mono" dir="ltr">
                    {cap.phone}
                  </span>
                </div>

                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full text-[10px] font-bold flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-emerald-600" />
                    <span>معتمد</span>
                  </span>
                  {typeof cap.rating === 'number' && cap.rating > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-full">
                      <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
                      <span>{cap.rating.toFixed(1)}</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-200/60 text-xs">
                <span className="text-stone-500 text-[11px]">
                  أنجز <strong>{cap.completedDeliveries}</strong> شحنة
                </span>

                <div className="flex items-center gap-1.5">
                  <a
                    href={`tel:${cap.phone}`}
                    className="px-2.5 py-1.5 bg-white hover:bg-stone-100 border border-stone-200 text-stone-700 rounded-xl text-[11px] font-bold flex items-center gap-1 transition-colors"
                    title="اتصال مباشر بالكابتن"
                  >
                    <Phone className="w-3 h-3 text-stone-500" />
                    <span>اتصال</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleDispatchWhatsApp(cap)}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[11px] font-bold flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>تواصل واتساب</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
