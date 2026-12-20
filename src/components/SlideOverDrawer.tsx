import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { useLanguage } from '@/src/i18n/LanguageContext';

interface SlideOverDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export function SlideOverDrawer({
  open,
  onClose,
  title,
  subtitle,
  children,
}: SlideOverDrawerProps) {
  const { dir } = useLanguage();

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex bg-slate-950/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className={`relative flex h-full w-full max-w-full flex-col border-[#b89024]/35 bg-white shadow-2xl sm:max-w-xl dark:border-[#D4AF37]/30 dark:bg-slate-900 ${
          dir === 'rtl' ? 'mr-auto border-r' : 'ml-auto border-l'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="gold-hairline-top pointer-events-none absolute inset-x-0 top-0 h-px" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3 border-b border-[#b89024]/25 px-4 py-3.5 sm:px-5 sm:py-4 dark:border-[#D4AF37]/20">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-slate-900 dark:text-[#F5E9C6]">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-[#D4AF37]/10 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] sm:h-8 sm:w-8 dark:text-slate-400 dark:hover:bg-[#D4AF37]/15 dark:hover:text-[#F5E9C6]"
            aria-label="Close drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
      </div>
    </div>
  );
}
