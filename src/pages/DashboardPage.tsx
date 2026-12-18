import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Ban,
  CheckCircle2,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Unlock,
  UserCheck,
  Users,
} from 'lucide-react';
import { ActivityChart } from '@/src/components/ActivityChart';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { StatCard } from '@/src/components/StatCard';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { dashboardService } from '@/src/services';
import type { NavSectionId } from '@/src/types';
import { formatDateTime, formatNumber } from '@/src/utils/formatters';

interface DashboardPageProps {
  onNavigate: (section: NavSectionId) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { language, dir, t } = useLanguage();
  const ArrowIcon = dir === 'rtl' ? ArrowLeft : ArrowRight;

  const { data, loading, error, isPermissionError, reload } = useAsyncData(
    () => dashboardService.getSummary(),
    [],
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">{t.dashboard.title}</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.dashboard.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => void reload()}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 self-stretch rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:self-auto dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>{t.common.refresh}</span>
        </button>
      </div>

      <DataStateWrapper
        loading={loading}
        error={error}
        isPermissionError={isPermissionError}
        isEmpty={!data}
        onRetry={reload}
        skeletonRows={6}
      >
        {data && (
          <div className="space-y-4 sm:space-y-6">
            {/* Primary KPI Grid */}
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-3 xl:grid-cols-5">
              <StatCard
                label={t.dashboard.totalCards}
                value={formatNumber(data.totalCards, language)}
                icon={<QrCode className="h-4 w-4" />}
                onClick={() => onNavigate('cards')}
                className="col-span-2 sm:col-span-1"
              />
              <StatCard
                label={t.dashboard.availableCards}
                value={formatNumber(data.availableCards, language)}
                icon={<QrCode className="h-4 w-4 text-blue-600" />}
                onClick={() => onNavigate('cards')}
              />
              <StatCard
                label={t.dashboard.activeCards}
                value={formatNumber(data.activeCards, language)}
                icon={<CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                onClick={() => onNavigate('cards')}
              />
              <StatCard
                label={t.dashboard.suspendedCards}
                value={formatNumber(data.suspendedCards, language)}
                icon={<Ban className="h-4 w-4 text-amber-600" />}
                onClick={() => onNavigate('cards')}
              />
              <StatCard
                label={t.dashboard.activationsCount}
                value={formatNumber(data.activationsCount, language)}
                icon={<Activity className="h-4 w-4 text-blue-600" />}
                onClick={() => onNavigate('activations')}
              />
            </div>

            {/* Secondary KPI Grid */}
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
              <StatCard
                label={t.dashboard.totalUsers}
                value={formatNumber(data.totalUsers, language)}
                icon={<Users className="h-4 w-4" />}
                onClick={() => onNavigate('users')}
              />
              <StatCard
                label={t.dashboard.activeUsers}
                value={formatNumber(data.activeUsers, language)}
                icon={<UserCheck className="h-4 w-4 text-emerald-600" />}
                onClick={() => onNavigate('users')}
              />
              <StatCard
                label={t.dashboard.newReportsCount}
                value={formatNumber(data.newReportsCount, language)}
                icon={<ShieldAlert className="h-4 w-4 text-red-600" />}
                onClick={() => onNavigate('visitor-protection')}
              />
              <StatCard
                label={t.dashboard.unblockRequestsCount}
                value={formatNumber(data.unblockRequestsCount, language)}
                icon={<Unlock className="h-4 w-4 text-amber-600" />}
                onClick={() => onNavigate('visitor-protection')}
              />
            </div>

            {/* Chart + Service Distribution */}
            <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-3">
              <div className="min-w-0 lg:col-span-2">
                <ActivityChart data={data.activitySeries} />
              </div>

              <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t.dashboard.serviceDistribution}
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('services')}
                    className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    <span>{t.nav.services}</span>
                    <ArrowIcon className="h-3.5 w-3.5" />
                  </button>
                </div>

                {data.serviceBreakdown.length === 0 ? (
                  <p className="mt-4 text-xs text-slate-500">{t.common.emptyTitle}</p>
                ) : (
                  <div className="mt-4 space-y-3.5">
                    {data.serviceBreakdown.map((srv) => {
                      const pct =
                        data.totalCards > 0 ? Math.round((srv.count / data.totalCards) * 100) : 0;
                      return (
                        <div key={srv.id} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                              {language === 'ar' ? srv.nameAr : srv.nameEn}
                            </span>
                            <span className="shrink-0 font-mono text-slate-500 tabular-nums dark:text-slate-400">
                              {formatNumber(srv.count, language)} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-blue-600"
                              style={{ width: `${Math.max(pct, 4)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Recent Administrative Operations */}
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 sm:px-5 sm:py-4 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.dashboard.recentOperations}
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('audit-logs')}
                  className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  <span>{t.dashboard.viewFullAudit}</span>
                  <ArrowIcon className="h-3.5 w-3.5" />
                </button>
              </div>
              {data.recentAuditLogs.length === 0 ? (
                <p className="px-4 py-4 text-xs text-slate-500 sm:px-5">{t.common.emptyTitle}</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.recentAuditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-col gap-1.5 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs sm:gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {log.adminName}
                          </span>
                          <span aria-hidden="true" className="text-slate-400">·</span>
                          <span className="break-all font-mono text-slate-600 dark:text-slate-300">
                            {log.actionType}
                          </span>
                          <span aria-hidden="true" className="text-slate-400">·</span>
                          <span className="break-all font-mono text-blue-600 dark:text-blue-400">
                            {log.entityLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 break-words text-xs text-slate-500 dark:text-slate-400">
                          {language === 'ar' ? log.summaryAr : log.summaryEn}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs text-slate-400 tabular-nums">
                        {formatDateTime(log.executedAt, language)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </DataStateWrapper>
    </div>
  );
}
