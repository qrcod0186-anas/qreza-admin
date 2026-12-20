import { useState } from 'react';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { formatNumber } from '@/src/utils/formatters';

interface ActivityPoint {
  dayAr: string;
  dayEn: string;
  activations: number;
  scans: number;
  reports: number;
}

interface ActivityChartProps {
  data: ActivityPoint[];
}

export function ActivityChart({ data }: ActivityChartProps) {
  const { language, t } = useLanguage();
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const maxScans = Math.max(...data.map((d) => d.scans), 1);
  const effectiveIndex =
    selectedIndex !== null && selectedIndex < data.length
      ? selectedIndex
      : data.length > 0
        ? data.length - 1
        : null;
  const activePoint = effectiveIndex !== null ? data[effectiveIndex] : null;

  return (
    <div className="relative overflow-hidden rounded-xl border border-[#b89024]/30 bg-white p-4 sm:p-5 dark:border-[#D4AF37]/25 dark:bg-slate-900">
      <div className="gold-hairline-top pointer-events-none absolute inset-x-0 top-0 h-px opacity-75" aria-hidden="true" />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
            {t.dashboard.activityChartTitle}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t.dashboard.activityChartSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 sm:gap-4 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#D4AF37]" />
            <span>{t.dashboard.scansSeries}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
            <span>{t.dashboard.activationsSeries}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-600" />
            <span>{t.dashboard.reportsSeries}</span>
          </span>
        </div>
      </div>

      {data.length === 0 ? (
        <div className="mt-6 flex h-44 items-center justify-center rounded-lg border border-dashed border-[#b89024]/30 px-3 text-center text-xs text-slate-500 dark:border-[#D4AF37]/25 dark:text-slate-400">
          {t.dashboard.noActivitySeries}
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          <div className="grid h-44 grid-cols-7 items-end gap-1.5 pt-2 sm:h-52 sm:gap-4">
            {data.map((point, idx) => {
              const scansHeightPct = Math.max((point.scans / maxScans) * 100, 8);
              const activationsHeightPct = Math.max((point.activations / maxScans) * 100 * 3, 6);
              const isSelected = effectiveIndex === idx;

              return (
                <button
                  key={`${point.dayEn}_${idx}`}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  aria-pressed={isSelected}
                  className={`group relative flex h-full flex-col items-center justify-end gap-1.5 rounded-lg px-0.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]/70 ${
                    isSelected
                      ? 'bg-[#D4AF37]/12 dark:bg-[#D4AF37]/12'
                      : 'hover:bg-[#D4AF37]/6 dark:hover:bg-[#D4AF37]/8'
                  }`}
                >
                  <div className="flex h-32 w-full items-end justify-center gap-0.5 sm:h-36 sm:gap-1">
                    <div
                      className="w-2 rounded-t bg-[#D4AF37]/85 transition-opacity group-hover:bg-[#E2C15A] sm:w-4"
                      style={{ height: `${scansHeightPct}%` }}
                    />
                    <div
                      className="w-1.5 rounded-t bg-emerald-500/85 transition-opacity group-hover:bg-emerald-500 sm:w-3"
                      style={{ height: `${Math.min(activationsHeightPct, 100)}%` }}
                    />
                    {point.reports > 0 && (
                      <div
                        className="w-1 rounded-t bg-amber-600 sm:w-2"
                        style={{ height: `${Math.min(point.reports * 12, 48)}%` }}
                      />
                    )}
                  </div>

                  <span
                    className={`max-w-full truncate text-[10px] font-medium sm:text-[11px] ${
                      isSelected
                        ? 'text-[#9f7b16] dark:text-[#E2C15A]'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {language === 'ar' ? point.dayAr : point.dayEn}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Non-clipping Touch & Desktop Inspector Strip */}
          {activePoint && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#b89024]/25 bg-slate-50/70 px-3 py-2 text-xs dark:border-[#D4AF37]/20 dark:bg-slate-800/50">
              <span className="font-semibold text-slate-900 dark:text-[#F5E9C6]">
                {language === 'ar' ? activePoint.dayAr : activePoint.dayEn}
              </span>
              <div className="flex flex-wrap items-center gap-3 tabular-nums">
                <span className="text-slate-700 dark:text-slate-300">
                  {t.dashboard.scansSeries}:{' '}
                  <strong className="font-mono text-[#9f7b16] dark:text-[#E2C15A]">
                    {formatNumber(activePoint.scans, language)}
                  </strong>
                </span>
                <span className="text-slate-700 dark:text-slate-300">
                  {t.dashboard.activationsSeries}:{' '}
                  <strong className="font-mono text-emerald-700 dark:text-emerald-300">
                    {formatNumber(activePoint.activations, language)}
                  </strong>
                </span>
                <span className="text-slate-700 dark:text-slate-300">
                  {t.dashboard.reportsSeries}:{' '}
                  <strong className="font-mono text-amber-700 dark:text-amber-300">
                    {formatNumber(activePoint.reports, language)}
                  </strong>
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
