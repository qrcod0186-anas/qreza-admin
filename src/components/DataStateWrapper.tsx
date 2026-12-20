import React from 'react';
import { AlertCircle, Inbox, Lock, RotateCcw } from 'lucide-react';
import { useLanguage } from '@/src/i18n/LanguageContext';

interface DataStateWrapperProps {
  loading: boolean;
  error: string | null;
  isPermissionError?: boolean;
  isEmpty: boolean;
  onRetry: () => void;
  onResetFilters?: () => void;
  skeletonRows?: number;
  children: React.ReactNode;
}

export function DataStateWrapper({
  loading,
  error,
  isPermissionError = false,
  isEmpty,
  onRetry,
  onResetFilters,
  skeletonRows = 5,
  children,
}: DataStateWrapperProps) {
  const { t } = useLanguage();

  if (loading) {
    return (
      <div
        className="rounded-xl border border-[#b89024]/30 bg-white p-4 dark:border-[#D4AF37]/25 dark:bg-slate-900"
        aria-busy="true"
        aria-label={t.common.loadingText}
      >
        <div className="space-y-3">
          <div className="h-9 w-full animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
          {Array.from({ length: skeletonRows }).map((_, index) => (
            <div
              key={index}
              className="h-11 w-full animate-pulse rounded-lg bg-slate-100/80 dark:bg-slate-800/70"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-red-300/60 bg-white px-6 py-12 text-center dark:border-red-900/60 dark:bg-slate-900">
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
          {isPermissionError ? <Lock className="h-5 w-5" /> : <AlertCircle className="h-5 w-5" />}
        </div>
        <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-[#F5E9C6]">
          {isPermissionError ? t.common.permissionDeniedTitle : t.common.errorTitle}
        </h3>
        <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
          {t.common.errorDescription}
        </p>
        <p className="mt-2 max-w-lg rounded-md bg-red-50 px-3 py-1.5 font-mono text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#070709] transition-colors hover:bg-[#E2C15A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
        >
          <RotateCcw className="h-4 w-4" />
          <span>{t.common.retry}</span>
        </button>
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-[#b89024]/30 bg-white px-6 py-12 text-center dark:border-[#D4AF37]/25 dark:bg-slate-900">
        <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#b89024]/25 bg-slate-100 text-[#9f7b16] dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-[#E2C15A]">
          <Inbox className="h-5 w-5" />
        </div>
        <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-[#F5E9C6]">
          {t.common.emptyTitle}
        </h3>
        <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
          {t.common.emptyDescription}
        </p>
        {onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#b89024]/35 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-[#D4AF37]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] dark:border-[#D4AF37]/30 dark:bg-slate-800 dark:text-[#F5E9C6] dark:hover:bg-[#D4AF37]/12"
          >
            <span>{t.common.resetFilters}</span>
          </button>
        )}
      </div>
    );
  }

  return <>{children}</>;
}
