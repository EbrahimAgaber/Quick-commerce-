import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  MessageCircle,
  X,
  Phone,
  Mail,
  Send,
  Copy,
  Check,
  Sparkles,
} from 'lucide-react';
import type { StoreSettings } from '../../types/store';
import {
  getMerchantContactChannels,
  buildMerchantInquiryLinks,
  QUICK_INQUIRY_PROMPTS,
} from '../../utils/merchantInquiry';

interface QuickReachMerchantButtonProps {
  settings: StoreSettings;
  searchQuery?: string;
  activeCategory?: string;
  hidden?: boolean;
  /** External trigger counter (e.g. from ProductGrid empty-state CTA) to open the inquiry sheet */
  openTrigger?: number;
}

export const QuickReachMerchantButton: React.FC<QuickReachMerchantButtonProps> = ({
  settings,
  searchQuery = '',
  activeCategory = 'all',
  hidden = false,
  openTrigger = 0,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [customMessage, setCustomMessage] = useState('');
  const [copiedMessage, setCopiedMessage] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastTriggerRef = useRef<number>(openTrigger);

  const brand = settings.brandTheme || {
    primaryColor: '#0F172A',
    accentColor: '#2563EB',
  };

  const channels = useMemo(() => getMerchantContactChannels(settings), [settings]);

  // Open automatically when triggered externally (e.g. from "اسأل التاجر عن «...»" empty search CTA)
  useEffect(() => {
    if (openTrigger > lastTriggerRef.current) {
      lastTriggerRef.current = openTrigger;
      const trimmedSearch = searchQuery.trim();
      if (trimmedSearch) {
        setCustomMessage(`أبحث عن «${trimmedSearch}» ولم أجده في المتجر، هل يتوفر لديكم؟`);
      }
      setIsOpen(true);
    }
  }, [openTrigger, searchQuery]);

  // Pre-fill unfound search query if user opens the sheet manually while searching
  const handleToggleOpen = () => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next && !customMessage.trim() && searchQuery.trim()) {
        setCustomMessage(`أبحث عن «${searchQuery.trim()}» ولم أجده في المتجر، هل يتوفر لديكم؟`);
      }
      return next;
    });
  };

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Close if hidden becomes true (another modal/drawer opened)
  useEffect(() => {
    if (hidden && isOpen) {
      setIsOpen(false);
    }
  }, [hidden, isOpen]);

  const inquiryLinks = useMemo(
    () =>
      buildMerchantInquiryLinks(settings, {
        storeName: settings.storeName,
        searchQuery,
        activeCategory,
        customMessage,
      }),
    [settings, searchQuery, activeCategory, customMessage]
  );

  const handleCopyInquiry = () => {
    const text = inquiryLinks.message;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => {
          setCopiedMessage(true);
          setTimeout(() => setCopiedMessage(false), 2000);
        })
        .catch(() => {});
    }
  };

  if (hidden || !channels.hasAnyDirectChannel) {
    return null;
  }

  return (
    <>
      {/* Backdrop when sheet is open */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-[1px] sm:bg-slate-950/20"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Quick-Reach Inquiry Popover / Sheet */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-reach-merchant-title"
          data-testid="quick-reach-merchant-sheet"
          className="fixed z-50 end-3 start-3 sm:start-auto sm:end-6 bottom-[calc(8.75rem+env(safe-area-inset-bottom,0px))] sm:bottom-24 sm:w-[370px] max-h-[72vh] overflow-y-auto bg-white rounded-3xl shadow-2xl border border-slate-200/90 animate-in slide-in-from-bottom-4 fade-in duration-200"
        >
          {/* Header */}
          <div
            className="px-4 py-3.5 text-white flex items-center justify-between gap-3 rounded-t-3xl"
            style={{ backgroundColor: brand.primaryColor }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                <MessageCircle className="w-5 h-5 text-emerald-300" />
              </div>
              <div className="min-w-0">
                <h3 id="quick-reach-merchant-title" className="text-sm font-black truncate">
                  لم تجد ما تبحث عنه؟
                </h3>
                <p className="text-[11px] text-white/80 truncate">
                  تواصل مباشرة مع {settings.storeName}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              aria-label="إغلاق نافذة التواصل"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-4 space-y-3.5">
            {/* Quick Suggestion Chips */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>اختر استفساراً سريعاً أو اكتب سؤالك:</span>
              </div>
              <div className="flex flex-col gap-1.5">
                {QUICK_INQUIRY_PROMPTS.map((prompt) => {
                  const isActive = customMessage.trim() === prompt;
                  return (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => {
                        setCustomMessage(prompt);
                        textareaRef.current?.focus();
                      }}
                      className={`text-start text-xs px-3 py-2 rounded-xl border transition-all cursor-pointer leading-relaxed ${
                        isActive
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-bold'
                          : 'bg-slate-50/90 hover:bg-slate-100 border-slate-200/80 text-slate-700 font-medium'
                      }`}
                    >
                      {prompt}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Question Input */}
            <div className="space-y-1">
              <label htmlFor="merchant-inquiry-input" className="block text-xs font-bold text-slate-700">
                رسالتك للتاجر
              </label>
              <textarea
                id="merchant-inquiry-input"
                ref={textareaRef}
                rows={3}
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
                placeholder="اكتب اسم المنتج أو المقاس أو الاستفسار الذي تبحث عنه..."
                className="w-full px-3 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-2xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-300 focus:ring-2 focus:ring-emerald-500/20 resize-none leading-relaxed"
              />
            </div>

            {/* Primary WhatsApp Direct CTA */}
            {inquiryLinks.whatsappUrl && (
              <a
                href={inquiryLinks.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setIsOpen(false)}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-sm transition-transform active:scale-[0.98]"
              >
                <Send className="w-4 h-4 shrink-0" />
                <span>إرسال السؤال عبر واتساب الآن</span>
              </a>
            )}

            {/* Secondary Contact Channels (Phone, Email, Copy) */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {inquiryLinks.telUrl && (
                <a
                  href={inquiryLinks.telUrl}
                  className="flex-1 min-h-[38px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Phone className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                  <span>اتصال مباشر</span>
                </a>
              )}

              {inquiryLinks.mailtoUrl && (
                <a
                  href={inquiryLinks.mailtoUrl}
                  className="flex-1 min-h-[38px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Mail className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                  <span>بريد إلكتروني</span>
                </a>
              )}

              <button
                type="button"
                onClick={handleCopyInquiry}
                className="min-h-[38px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                title="نسخ نص الرسالة"
              >
                {copiedMessage ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-700">تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-slate-500" />
                    <span>نسخ</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Quick-Reach Trigger Button — Positioned cleanly above MobileBottomNav */}
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-expanded={isOpen}
        aria-label="اسأل التاجر — تواصل سريع مع المتجر"
        data-testid="quick-reach-merchant-fab"
        className="fixed z-40 end-4 sm:end-6 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] sm:bottom-6 h-12 px-4 rounded-full bg-[#16A34A] hover:bg-[#15803D] text-white shadow-[0_8px_24px_rgba(22,163,74,0.35)] ring-2 ring-white/90 flex items-center gap-2 text-xs sm:text-sm font-black transition-all duration-200 hover:scale-[1.02] active:scale-95 cursor-pointer"
      >
        {isOpen ? (
          <>
            <X className="w-4 h-4 shrink-0" />
            <span>إغلاق</span>
          </>
        ) : (
          <>
            <MessageCircle className="w-4.5 h-4.5 shrink-0" />
            <span>اسأل التاجر</span>
          </>
        )}
      </button>
    </>
  );
};
