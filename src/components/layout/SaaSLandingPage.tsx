import React from 'react';
import { MerchantUser, StoreInstance } from '../../types/store';
import {
  Store,
  Zap,
  ShieldCheck,
  MessageCircle,
  Palette,
  ArrowLeft,
  LogIn,
  LayoutDashboard,
  CheckCircle2,
  Globe,
  ShoppingBag,
  Smartphone,
  Truck,
  CreditCard,
  Receipt,
} from 'lucide-react';

interface SaaSLandingPageProps {
  currentUser: MerchantUser | null;
  merchantStores: StoreInstance[];
  onStartCreateStore: () => void;
  onOpenAuth: () => void;
  onOpenDashboard: () => void;
  onPreviewDemoStore: () => void;
  onOpenCaptainPortal?: () => void;
}

export const SaaSLandingPage: React.FC<SaaSLandingPageProps> = ({
  currentUser,
  merchantStores,
  onStartCreateStore,
  onOpenAuth,
  onOpenDashboard,
  onPreviewDemoStore,
  onOpenCaptainPortal,
}) => {
  return (
    <div className="min-h-screen bg-[#FAF9F7] text-[#0F172A] flex flex-col font-sans" dir="rtl">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Zone 1: Single-line Brand Wordmark */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-[#0F172A] text-white flex items-center justify-center">
              <Zap className="w-4.5 h-4.5 text-[#86EFAC]" />
            </div>
            <span className="text-base sm:text-lg font-black tracking-tight text-[#0F172A] whitespace-nowrap">
              Quick E-Commerce
            </span>
          </div>

          {/* Zone 2: Concise Navigation Links (Desktop) */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-semibold text-slate-600">
            <a href="#how-it-works" className="hover:text-slate-950 transition-colors">
              كيف يعمل
            </a>
            <a href="#features" className="hover:text-slate-950 transition-colors">
              المميزات والمدفوعات
            </a>
            <button
              type="button"
              onClick={onPreviewDemoStore}
              className="hover:text-slate-950 transition-colors cursor-pointer"
            >
              معاينة المتجر
            </button>
          </nav>

          {/* Zone 3: Minimal Action Cluster */}
          <div className="flex items-center gap-2 shrink-0">
            {currentUser ? (
              <button
                type="button"
                onClick={onOpenDashboard}
                className="flex items-center gap-2 px-4 py-2.5 bg-[#0F172A] hover:bg-slate-800 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer"
              >
                <LayoutDashboard className="w-4 h-4" />
                <span>لوحة التحكم</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  <LogIn className="w-4 h-4 text-slate-500" />
                  <span>دخول التجار</span>
                </button>
                <button
                  type="button"
                  onClick={onStartCreateStore}
                  className="flex items-center gap-1.5 px-4 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                >
                  <span>ابدأ مجاناً</span>
                  <ArrowLeft className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Asymmetric Editorial Hero */}
        <section className="py-12 sm:py-20 px-4 sm:px-6 lg:px-8 border-b border-slate-200/80 bg-white">
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Right Column: Copy & Primary CTA */}
            <div className="lg:col-span-7 space-y-6 text-right">
              <p className="text-xs sm:text-sm font-bold text-[#2563EB] tracking-wide">
                منصة التجارة السريعة للتجار في السعودية
              </p>

              <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-[#0F172A] leading-[1.18] [text-wrap:balance]">
                متجرك الإلكتروني المتكامل{' '}
                <span className="text-[#2563EB]">جاهز للبيع والتحصيل</span> خلال دقائق
              </h1>

              <p className="text-sm sm:text-base text-slate-600 max-w-xl leading-relaxed">
                أطلق متجراً مستقلاً بهويتك التجارية مع دفع إلكتروني فوري عبر مدى و Apple Pay، فواتير ضريبية متوافقة مع ZATCA، ولوحة إدارة موحدة للطلبات والمدفوعات والشحن.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onStartCreateStore}
                  className="px-7 py-3.5 bg-[#0F172A] hover:bg-slate-800 text-white rounded-xl text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Store className="w-4.5 h-4.5" />
                  <span>
                    {currentUser && merchantStores.length > 0
                      ? 'إنشاء متجر جديد'
                      : 'أنشئ متجرك الإلكتروني الآن'}
                  </span>
                  <ArrowLeft className="w-4 h-4" />
                </button>

                {currentUser && merchantStores.length > 0 ? (
                  <button
                    type="button"
                    onClick={onOpenDashboard}
                    className="px-6 py-3.5 bg-white hover:bg-slate-50 text-[#0F172A] border border-slate-300 rounded-xl text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <LayoutDashboard className="w-4.5 h-4.5 text-[#2563EB]" />
                    <span>إدارة {merchantStores[0].settings.storeName}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onPreviewDemoStore}
                    className="px-6 py-3.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-xl text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <ShoppingBag className="w-4.5 h-4.5 text-[#2563EB]" />
                    <span>معاينة المتجر النموذجي</span>
                  </button>
                )}
              </div>

              {/* Clean Unboxed Trust Line */}
              <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 font-medium">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>بدون عمولة على المبيعات</span>
                </span>
                <span className="text-slate-300">·</span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>مدى · Apple Pay · تحويل بنكي · COD</span>
                </span>
                <span className="text-slate-300">·</span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>فوترة إلكترونية ZATCA</span>
                </span>
              </div>
            </div>

            {/* Left Column: Crisp Interactive Storefront & Payment Preview */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl bg-[#0F172A] text-white p-5 sm:p-6 shadow-xl border border-slate-800 space-y-5">
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <div>
                    <span className="text-[11px] text-slate-400 block">لوحة التاجر المباشرة</span>
                    <span className="text-sm font-extrabold">أورورا ريتيل · Aurora Store</span>
                  </div>
                  <span className="text-xs font-bold text-emerald-300">متجر نشط</span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1">
                    <span className="text-[11px] text-slate-400 block">التحصيل الإلكتروني</span>
                    <span className="text-lg font-black font-mono tabular-nums text-white">
                      14,820 <span className="text-xs font-sans text-slate-300">ر.س</span>
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1">
                    <span className="text-[11px] text-slate-400 block">طلبات اليوم المؤكدة</span>
                    <span className="text-lg font-black font-mono tabular-nums text-emerald-300">
                      38 طلب
                    </span>
                  </div>
                </div>

                {/* Simulated Live Order + Payment Receipt Card */}
                <div className="p-4 rounded-2xl bg-white text-slate-900 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-extrabold text-slate-900 flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-[#2563EB]" />
                      <span>دفع مؤكد · مدى mada</span>
                    </span>
                    <span className="font-mono font-bold tabular-nums text-emerald-700">
                      280.00 ر.س
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                    <span>طلب #ORD-1088 · الرياض</span>
                    <span className="font-bold text-slate-700 flex items-center gap-1">
                      <Receipt className="w-3.5 h-3.5 text-slate-400" />
                      <span>فاتورة ZATCA جاهزة</span>
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onPreviewDemoStore}
                  className="w-full py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <span>جرّب تجربة الشراء والدفع مباشرة</span>
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-10">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl sm:text-3xl font-black text-[#0F172A]">
              ثلاث خطوات لتشغيل متجرك بالكامل
            </h2>
            <p className="text-sm text-slate-600">
              صُممت المنصة لتزيل التعقيد عن التاجر وتمنح العميل مسار شراء سريعاً وموثوقاً.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-2xl bg-white border border-slate-200 space-y-3">
              <span className="text-xs font-black font-mono text-[#2563EB]">01</span>
              <h3 className="text-base font-extrabold text-[#0F172A]">اضبط هويتك ووسائل الدفع</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                اختر اسم المتجر والألوان، وفعل الدفع الإلكتروني (مدى و Apple Pay) أو التحويل البنكي والدفع عند الاستلام من مركز مدفوعات موحد.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-white border border-slate-200 space-y-3">
              <span className="text-xs font-black font-mono text-[#2563EB]">02</span>
              <h3 className="text-base font-extrabold text-[#0F172A]">أضف منتجاتك ومخزونك</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                أضف المنتجات والصور والخيارات والمخزون بسهولة، أو استوردها دفعة واحدة عبر ملف CSV مع تحديث تلقائي للكميات.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-white border border-slate-200 space-y-3">
              <span className="text-xs font-black font-mono text-[#2563EB]">03</span>
              <h3 className="text-base font-extrabold text-[#0F172A]">شارك الرابط وتابع التحصيل</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                شارك رابط متجرك النقي في حساباتك، وراجع الطلبات، اعتمد إيصالات التحويل، وأصدر الفواتير والبوليصات من شاشة واحدة.
              </p>
            </div>
          </div>
        </section>

        {/* Core Platform Capabilities */}
        <section id="features" className="py-16 bg-white border-t border-slate-200/80 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto space-y-10">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <div className="p-5 rounded-2xl bg-[#FAF9F7] border border-slate-200/80 space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center">
                  <CreditCard className="w-5 h-5" />
                </div>
                <h4 className="font-extrabold text-sm text-[#0F172A]">بوابة دفع وتحصيل موثقة</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  التحقق التلقائي من المدفوعات بالهللة، إدارة الاسترداد الجزئي والكلي، ومراجعة إيصالات التحويل البنكي بنقرة.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-[#FAF9F7] border border-slate-200/80 space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <h4 className="font-extrabold text-sm text-[#0F172A]">إشعارات وتواصل فوري</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  ملخصات طلبات جاهزة عبر الواتساب مع رمز تسليم سري للعميل وتتبع مباشر لمسار الشحنة.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-[#FAF9F7] border border-slate-200/80 space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                  <Palette className="w-5 h-5" />
                </div>
                <h4 className="font-extrabold text-sm text-[#0F172A]">استوديو هوية بصرية</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  خصص ألوان علامتك التجارية، الخطوط العربية، والشعار مع معاينة فورية لنسختي الجوال وسطح المكتب.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-[#FAF9F7] border border-slate-200/80 space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center">
                  <Smartphone className="w-5 h-5" />
                </div>
                <h4 className="font-extrabold text-sm text-[#0F172A]">مصمم لتجربة الجوال</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  تصفح سريع، سلة جانبية سلسة، وإتمام طلب في ثلاث خطوات واضحة بدون خطوات زائدة.
                </p>
              </div>
            </div>

            {/* Quiet Captain Portal Strip (Separated from main hero so merchant CTA stays focused) */}
            {onOpenCaptainPortal && (
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <Truck className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-sm text-slate-900">
                      بوابة كباتن ومناديب التوصيل
                    </h4>
                    <p className="text-xs text-slate-600">
                      استلم طلبات التوصيل من المتاجر القريبة وأكد التسليم برمز العميل مباشرة.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenCaptainPortal}
                  className="px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  <span>دخول بوابة الكباتن</span>
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-[#0F172A] text-slate-400 py-8 px-4 sm:px-6 lg:px-8 border-t border-slate-800 text-xs">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#86EFAC]" />
            <span className="font-bold text-white">Quick E-Commerce</span>
            <span>· منصة بناء وإدارة المتاجر الإلكترونية</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>حماية وتشفير المدفوعات</span>
            </span>
            <span>© {new Date().getFullYear()}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
