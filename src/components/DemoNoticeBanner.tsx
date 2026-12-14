import { Database, RotateCcw } from 'lucide-react';
import { useLanguage } from '@/src/i18n/LanguageContext';
import type { ViewLoadMode } from '@/src/types';

interface DemoNoticeBannerProps {
  loadMode: ViewLoadMode;
  onChangeLoadMode: (mode: ViewLoadMode) => void;
  onResetDemo: () => void;
}

export function DemoNoticeBanner({
  loadMode,
  onChangeLoadMode,
  onResetDemo,
}: DemoNoticeBannerProps) {
  const { t } = useLanguage();

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-100">
      <div className="flex items-start gap-2.5">
        <Database className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
        <div className="text-xs leading-relaxed">
          <span className="font-semibold">{t.demoBanner.title}</span>
          <span className="mx-1.5 text-amber-700/70 dark:text-amber-300/70">·</span>
          <span className="text-amber-900/85 dark:text-amber-200/85">{t.demoBanner.description}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => onChangeLoadMode(loadMode === 'loading' ? 'ready' : 'loading')}
          className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
            loadMode === 'loading'
              ? 'border-blue-600 bg-blue-600 text-white'
              : 'border-amber-300 bg-white text-amber-900 hover:bg-amber-100/70 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800'
          }`}
        >
          {t.demoBanner.simulateLoading}
        </button>
        <button
          type="button"
          onClick={() => onChangeLoadMode(loadMode === 'error' ? 'ready' : 'error')}
          className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
            loadMode === 'error'
              ? 'border-red-600 bg-red-600 text-white'
              : 'border-amber-300 bg-white text-amber-900 hover:bg-amber-100/70 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800'
          }`}
        >
          {t.demoBanner.simulateError}
        </button>
        <button
          type="button"
          onClick={onResetDemo}
          className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100/70 whitespace-nowrap dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800"
        >
          <RotateCcw className="h-3 w-3" />
          <span>{t.demoBanner.resetState}</span>
        </button>
      </div>
    </div>
  );
}
