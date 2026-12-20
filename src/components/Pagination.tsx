import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { formatNumber } from '@/src/utils/formatters';

interface PaginationProps {
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (page: number) => void;
}

export function Pagination({ page, totalPages, totalItems, onPageChange }: PaginationProps) {
  const { language, dir, t } = useLanguage();

  if (totalItems === 0) return null;

  const PrevIcon = dir === 'rtl' ? ChevronRight : ChevronLeft;
  const NextIcon = dir === 'rtl' ? ChevronLeft : ChevronRight;

  return (
    <div className="flex flex-col gap-3 border-t border-[#b89024]/25 px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-[#D4AF37]/20">
      <div className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
        {t.common.totalRecords}:{' '}
        <span className="font-semibold text-[#9f7b16] dark:text-[#E2C15A]">
          {formatNumber(totalItems, language)}
        </span>
        <span className="mx-2">·</span>
        {t.common.page} {formatNumber(page, language)} {t.common.of} {formatNumber(totalPages, language)}
      </div>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg border border-[#b89024]/30 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-[#D4AF37]/60 hover:bg-[#D4AF37]/10 disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-0 sm:flex-initial dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-[#D4AF37]/12"
        >
          <PrevIcon className="h-3.5 w-3.5" />
          <span>{t.common.previous}</span>
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg border border-[#b89024]/30 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-[#D4AF37]/60 hover:bg-[#D4AF37]/10 disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-0 sm:flex-initial dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-[#D4AF37]/12"
        >
          <span>{t.common.next}</span>
          <NextIcon className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
