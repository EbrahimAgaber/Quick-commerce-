import React, { useState, useEffect } from 'react';
import { StoreSettings } from '../../types/store';
import { X } from 'lucide-react';

interface AnnouncementBarProps {
  settings: StoreSettings;
}

export const AnnouncementBar: React.FC<AnnouncementBarProps> = ({ settings }) => {
  const announcementText = settings.announcementText?.trim() || '';
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    setDismissed(false);
  }, [announcementText]);

  if (!announcementText || dismissed) return null;

  const primaryColor = settings.brandTheme?.primaryColor || '#0F172A';

  return (
    <div
      data-testid="announcement-bar"
      className="bg-slate-50/90 border-b border-slate-200/70 transition-colors"
    >
      <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 min-h-[34px] py-1.5 flex items-center justify-between gap-2">
        <div className="hidden sm:block w-7 shrink-0" aria-hidden="true" />
        <p
          dir="rtl"
          className="text-[11px] sm:text-xs font-semibold leading-snug text-start sm:text-center line-clamp-1 flex-1"
          style={{ color: primaryColor }}
        >
          {announcementText}
        </p>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="إغلاق الإعلان"
          className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
