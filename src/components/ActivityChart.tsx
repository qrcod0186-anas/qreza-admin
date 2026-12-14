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
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const maxScans = Math.max(...data.map((d) => d.scans), 1);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.dashboard.activityChartTitle}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t.dashboard.activityChartSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-blue-600" />
            <span>{t.dashboard.scansSeries}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
            <span>{t.dashboard.activationsSeries}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
            <span>{t.dashboard.reportsSeries}</span>
          </span>
        </div>
      </div>

      {data.length === 0 ? (
        <div className="mt-6 flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          {t.dashboard.noActivitySeries}
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-7 items-end gap-2 sm:gap-4 h-52 pt-4">
          {data.map((point, idx) => {
            const scansHeightPct = Math.max((point.scans / maxScans) * 100, 8);
            const activationsHeightPct = Math.max((point.activations / maxScans) * 100 * 3, 6);
            const isHovered = hoveredIndex === idx;

            return (
              <div
                key={`${point.dayEn}_${idx}`}
                className="group relative flex h-full flex-col items-center justify-end gap-2"
                onMouseEnter={() => setHoveredIndex(idx)}
                onMouseLeave={() => setHoveredIndex(null)}
              >
                {isHovered && (
                  <div className="absolute -top-2 z-10 w-32 rounded-lg border border-slate-200 bg-white p-2 text-[11px] shadow-md dark:border-slate-700 dark:bg-slate-800">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {language === 'ar' ? point.dayAr : point.dayEn}
                    </div>
                    <div className="mt-1 flex justify-between text-slate-600 tabular-nums dark:text-slate-300">
                      <span>{t.dashboard.scansSeries}:</span>
                      <span className="font-mono font-medium">{formatNumber(point.scans, language)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-700 tabular-nums dark:text-emerald-300">
                      <span>{t.dashboard.activationsSeries}:</span>
                      <span className="font-mono font-medium">
                        {formatNumber(point.activations, language)}
                      </span>
                    </div>
                    <div className="flex justify-between text-amber-700 tabular-nums dark:text-amber-300">
                      <span>{t.dashboard.reportsSeries}:</span>
                      <span className="font-mono font-medium">{formatNumber(point.reports, language)}</span>
                    </div>
                  </div>
                )}

                <div className="flex h-36 w-full items-end justify-center gap-1">
                  <div
                    className="w-2.5 sm:w-4 rounded-t bg-blue-600/85 transition-opacity group-hover:bg-blue-600"
                    style={{ height: `${scansHeightPct}%` }}
                  />
                  <div
                    className="w-2 sm:w-3 rounded-t bg-emerald-500/85 transition-opacity group-hover:bg-emerald-500"
                    style={{ height: `${Math.min(activationsHeightPct, 100)}%` }}
                  />
                  {point.reports > 0 && (
                    <div
                      className="w-1.5 sm:w-2 rounded-t bg-amber-500"
                      style={{ height: `${Math.min(point.reports * 12, 48)}%` }}
                    />
                  )}
                </div>

                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {language === 'ar' ? point.dayAr : point.dayEn}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
