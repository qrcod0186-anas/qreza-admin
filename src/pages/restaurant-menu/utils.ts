import { SupabaseIntegrationError } from '@/src/lib/supabase';
import type { TranslationDictionary } from '@/src/i18n/ar';

export function formatMenuActionError(
  err: unknown,
  t: TranslationDictionary,
  fallback: string,
): string {
  if (err instanceof SupabaseIntegrationError) {
    if (err.code === 'CONCURRENCY_CONFLICT') {
      return `${t.restaurantMenu.common.conflictHint} (${err.message})`;
    }
    if (err.isPermissionError) {
      return `${t.restaurantMenu.common.rlsHint} (${err.message})`;
    }
    return err.message;
  }
  return err instanceof Error ? err.message : fallback;
}

export function formatCurrencyAmount(value: number, language: 'ar' | 'en'): string {
  try {
    return new Intl.NumberFormat(language === 'ar' ? 'ar-SA' : 'en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number.isFinite(value) ? value : 0);
  } catch {
    return (Number.isFinite(value) ? value : 0).toFixed(2);
  }
}

export const menuInputClass =
  'w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#D4AF37] focus:outline-none dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-slate-100';

export const menuPrimaryBtnClass =
  'inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#070709] transition-colors hover:bg-[#E2C15A] disabled:cursor-not-allowed disabled:opacity-60';

export const menuSecondaryBtnClass =
  'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-[#D4AF37]/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-[#D4AF37]/12';

export const menuDangerBtnClass =
  'inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-red-300/70 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-red-950/40';
