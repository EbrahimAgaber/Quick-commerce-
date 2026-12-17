import React from 'react';
import { StoreSettings } from '../../types/store';
import { Sparkles } from 'lucide-react';

interface AnnouncementBarProps {
  settings: StoreSettings;
}

export const AnnouncementBar: React.FC<AnnouncementBarProps> = ({ settings }) => {
  if (!settings.announcementText?.trim()) return null;

  const primaryColor = settings.brandTheme?.primaryColor || '#0F172A';
  const highlightColor = settings.brandTheme?.highlightColor || '#86EFAC';

  return (
    <div
      className="text-white/95 text-xs sm:text-[13px] py-2 px-4 border-b border-white/10 transition-colors"
      style={{ backgroundColor: primaryColor }}
    >
      <div className="max-w-7xl mx-auto flex items-center justify-center gap-2 text-center font-semibold leading-snug">
        <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: highlightColor }} />
        <span className="truncate sm:whitespace-normal">{settings.announcementText}</span>
      </div>
    </div>
  );
};
