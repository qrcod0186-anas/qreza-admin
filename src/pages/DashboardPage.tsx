import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  Building2,
  CheckCircle2,
  CircleDashed,
  ClipboardList,
  Clock,
  CreditCard,
  LayoutGrid,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Store,
  Unlock,
  UserCheck,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { ActivityChart } from '@/src/components/ActivityChart';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { StatCard } from '@/src/components/StatCard';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useLanguage } from '@/src/i18n/LanguageContext';
import {
  dashboardService,
  restaurantsService,
  subscriptionIntegrationService,
} from '@/src/services';
import type { NavSectionId } from '@/src/types';
import type { SubscriptionDashboardCounts } from '@/src/types/subscriptionIntegration';
import { formatDateTime, formatNumber } from '@/src/utils/formatters';

interface DashboardPageProps {
  onNavigate: (section: NavSectionId) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { language, dir, t } = useLanguage();
  const { currentAdmin, hasPermission } = useCurrentAdmin();
  const ArrowIcon = dir === 'rtl' ? ArrowLeft : ArrowRight;
  const canManageRestaurants = hasPermission('restaurants.manage');
  const canManageSubscriptions = hasPermission('subscriptions.manage');

  const [restaurantStats, setRestaurantStats] = useState<{
    pendingCount: number;
    totalCount: number;
  } | null>(null);
  const [subCounts, setSubCounts] = useState<SubscriptionDashboardCounts | null>(null);
  const [subError, setSubError] = useState<string | null>(null);

  const { data, loading, error, isPermissionError, reload } = useAsyncData(
    () => dashboardService.getSummary(),
    [],
  );

  const loadSubscriptionCounts = () => {
    if (!canManageSubscriptions || !currentAdmin) {
      setSubCounts(null);
      setSubError(null);
      return;
    }
    subscriptionIntegrationService
      .getDashboardCounts({
        isActiveAdmin: currentAdmin.isActive,
        adminId: currentAdmin.userId ?? currentAdmin.id,
        adminName: currentAdmin.fullName,
        permissions: currentAdmin.permissions,
      })
      .then((counts) => {
        setSubCounts(counts);
        setSubError(null);
      })
      .catch((err) => {
        setSubCounts(null);
        setSubError(err instanceof Error ? err.message : String(err));
      });
  };

  useEffect(() => {
    if (!canManageRestaurants) {
      setRestaurantStats(null);
      return;
    }

    let cancelled = false;
    restaurantsService
      .listRegistrationRequests()
      .then((res) => {
        if (cancelled) return;
        const rows = res.data;
        setRestaurantStats({
          totalCount: rows.length,
          pendingCount: rows.filter((r) => r.registrationStatus === 'pending').length,
        });
      })
      .catch(() => {
        if (!cancelled) setRestaurantStats(null);
      });

    return () => {
      cancelled = true;
    };
  }, [canManageRestaurants]);

  useEffect(() => {
    loadSubscriptionCounts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManageSubscriptions, currentAdmin?.id, currentAdmin?.isActive]);

  const handleRefresh = async () => {
    await reload();
    loadSubscriptionCounts();
    if (canManageRestaurants) {
      restaurantsService
        .listRegistrationRequests()
        .then((res) => {
          const rows = res.data;
          setRestaurantStats({
            totalCount: rows.length,
            pendingCount: rows.filter((r) => r.registrationStatus === 'pending').length,
          });
        })
        .catch(() => {
          setRestaurantStats(null);
        });
    }
  };

  const restaurantShortcuts: Array<{
    id: NavSectionId;
    title: string;
    description: string;
    icon: typeof ClipboardList;
    statText?: string;
  }> = [
    {
      id: 'restaurant-requests',
      title: t.dashboard.restaurantCards.requestsTitle,
      description: t.dashboard.restaurantCards.requestsDesc,
      icon: ClipboardList,
      statText: restaurantStats
        ? `${formatNumber(restaurantStats.pendingCount, language)} ${t.dashboard.restaurantCards.pendingBadge}`
        : undefined,
    },
    {
      id: 'restaurant-records',
      title: t.dashboard.restaurantCards.recordsTitle,
      description: t.dashboard.restaurantCards.recordsDesc,
      icon: Building2,
      statText: restaurantStats
        ? `${formatNumber(restaurantStats.totalCount, language)} ${t.dashboard.restaurantCards.totalBadge}`
        : undefined,
    },
    {
      id: 'restaurant-menu',
      title: t.dashboard.restaurantCards.menuTitle,
      description: t.dashboard.restaurantCards.menuDesc,
      icon: UtensilsCrossed,
    },
    {
      id: 'restaurant-tables',
      title: t.dashboard.restaurantCards.tablesTitle,
      description: t.dashboard.restaurantCards.tablesDesc,
      icon: LayoutGrid,
    },
  ];

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">{t.dashboard.title}</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.dashboard.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => void handleRefresh()}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 self-stretch rounded-lg border border-[#b89024]/35 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:border-[#D4AF37]/60 hover:bg-[#D4AF37]/10 sm:min-h-0 sm:self-auto dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-[#E2C15A] dark:hover:border-[#D4AF37]/55 dark:hover:bg-[#D4AF37]/12"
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
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-3 xl:grid-cols-6">
              <StatCard
                label={t.dashboard.totalCards}
                value={formatNumber(data.totalCards, language)}
                icon={<QrCode className="h-4 w-4" />}
                onClick={() => onNavigate('cards')}
              />
              <StatCard
                label={t.dashboard.activeCards}
                value={formatNumber(data.activeCards, language)}
                icon={<CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />}
                onClick={() => onNavigate('cards')}
              />
              <StatCard
                label={t.dashboard.inactiveCards}
                value={formatNumber(data.inactiveCards, language)}
                icon={<CircleDashed className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />}
                onClick={() => onNavigate('cards')}
              />
              <StatCard
                label={t.dashboard.availableCards}
                value={formatNumber(data.availableCards, language)}
                icon={<QrCode className="h-4 w-4 text-[#9f7b16] dark:text-[#D4AF37]" />}
                onClick={() => onNavigate('cards')}
              />
              <StatCard
                label={t.dashboard.suspendedCards}
                value={formatNumber(data.suspendedCards, language)}
                icon={<Ban className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
                onClick={() => onNavigate('cards')}
              />
              <StatCard
                label={t.dashboard.activationsCount}
                value={formatNumber(data.activationsCount, language)}
                icon={<Activity className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />}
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
                icon={<UserCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />}
                onClick={() => onNavigate('users')}
              />
              <StatCard
                label={t.dashboard.newReportsCount}
                value={formatNumber(data.newReportsCount, language)}
                icon={<ShieldAlert className="h-4 w-4 text-red-600 dark:text-red-400" />}
                onClick={() => onNavigate('visitor-protection')}
              />
              <StatCard
                label={t.dashboard.unblockRequestsCount}
                value={formatNumber(data.unblockRequestsCount, language)}
                icon={<Unlock className="h-4 w-4 text-amber-600 dark:text-[#E2C15A]" />}
                onClick={() => onNavigate('visitor-protection')}
              />
            </div>

            {/* Restaurant Management Shortcut Section (restaurants.manage only) */}
            {canManageRestaurants && (
              <section className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Store className="h-4 w-4 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
                        {t.dashboard.restaurantSectionTitle}
                      </h3>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {t.dashboard.restaurantSectionSubtitle}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
                  {restaurantShortcuts.map((card) => {
                    const Icon = card.icon;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => onNavigate(card.id)}
                        className="relative flex h-full min-h-[112px] w-full flex-col justify-between overflow-hidden rounded-xl border border-[#b89024]/30 bg-white p-3 text-start transition-[transform,colors,border-color] duration-150 cursor-pointer touch-manipulation hover:border-[#b89024]/70 hover:bg-[#D4AF37]/5 active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]/70 sm:min-h-[124px] sm:p-4 dark:border-[#D4AF37]/25 dark:bg-slate-900 dark:hover:border-[#D4AF37]/60 dark:hover:bg-[#D4AF37]/8"
                      >
                        <div
                          className="gold-hairline-top pointer-events-none absolute inset-x-0 top-0 h-px opacity-75"
                          aria-hidden="true"
                        />
                        <div className="space-y-1.5 sm:space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <span className="min-w-0 text-xs font-semibold leading-snug text-slate-900 sm:text-sm dark:text-[#F5E9C6]">
                              {card.title}
                            </span>
                            <span className="shrink-0 rounded-lg border border-[#b89024]/25 bg-slate-100 p-1.5 text-[#9f7b16] dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-[#E2C15A]">
                              <Icon className="h-4 w-4" />
                            </span>
                          </div>
                          <p className="line-clamp-2 text-[11px] leading-relaxed text-slate-500 sm:line-clamp-none sm:text-xs dark:text-slate-400">
                            {card.description}
                          </p>
                        </div>

                        <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-[#b89024]/15 pt-2 text-[11px] sm:mt-3 sm:gap-2 sm:pt-2.5 sm:text-xs dark:border-[#D4AF37]/15">
                          <span className="truncate font-medium text-[#9f7b16] tabular-nums dark:text-[#E2C15A]">
                            {card.statText ?? t.dashboard.restaurantCards.openSection}
                          </span>
                          <ArrowIcon className="h-3.5 w-3.5 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Restaurant Subscriptions Summary (subscriptions.manage ONLY — live Supabase data) */}
            {canManageSubscriptions && (
              <section className="space-y-3 rounded-xl border border-[#b89024]/30 bg-white p-3.5 sm:p-4 dark:border-[#D4AF37]/25 dark:bg-slate-900">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <CreditCard className="h-4 w-4 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
                        {language === 'ar'
                          ? 'ملخص اشتراكات المطاعم'
                          : 'Restaurant Subscriptions Summary'}
                      </h3>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {language === 'ar'
                        ? 'بيانات حية من جداول الاشتراكات في Supabase (صلاحية subscriptions.manage فقط).'
                        : 'Live counts from Supabase subscription tables (subscriptions.manage only).'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('restaurant-subscriptions')}
                    className="inline-flex min-h-[36px] items-center justify-center gap-1 self-start rounded-lg bg-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-[#070709] hover:bg-[#E2C15A] sm:self-auto"
                  >
                    <span>
                      {language === 'ar' ? 'فتح اشتراكات المطاعم' : 'Open Subscriptions'}
                    </span>
                    <ArrowIcon className="h-3.5 w-3.5" />
                  </button>
                </div>

                {subError && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-300/70 bg-red-50/90 px-3 py-2 text-xs text-red-900 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                    <span className="font-mono break-all">{subError}</span>
                  </div>
                )}

                {subCounts && (
                  <>
                    {subCounts.tableStatuses.some((s) => !s.ok) && (
                      <div className="flex items-start gap-2 rounded-lg border border-amber-300/70 bg-amber-50/90 px-3 py-2 text-xs text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/35 dark:text-amber-200">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        <span>
                          {language === 'ar'
                            ? `تعذر قراءة بعض جداول الاشتراكات (${subCounts.tableStatuses.filter((s) => !s.ok).map((s) => s.table).join('، ')}). افتح صفحة الاشتراكات للتفاصيل.`
                            : `Some subscription tables returned errors (${subCounts.tableStatuses.filter((s) => !s.ok).map((s) => s.table).join(', ')}).`}
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3 xl:grid-cols-6">
                      <StatCard
                        label={language === 'ar' ? 'إجمالي الخطط' : 'Total Plans'}
                        value={formatNumber(subCounts.totalPlans, language)}
                        icon={<CreditCard className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />}
                        onClick={() => onNavigate('restaurant-subscriptions')}
                      />
                      <StatCard
                        label={language === 'ar' ? 'الخطط المفعلة' : 'Active Plans'}
                        value={formatNumber(subCounts.activePlans, language)}
                        icon={<CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />}
                        onClick={() => onNavigate('restaurant-subscriptions')}
                      />
                      <StatCard
                        label={language === 'ar' ? 'اشتراكات المطاعم' : 'Subscriptions'}
                        value={formatNumber(subCounts.totalSubscriptions, language)}
                        icon={<Store className="h-4 w-4 text-slate-500" />}
                        onClick={() => onNavigate('restaurant-subscriptions')}
                      />
                      <StatCard
                        label={language === 'ar' ? 'اشتراكات نشطة' : 'Active Subs'}
                        value={formatNumber(subCounts.activeSubscriptions, language)}
                        icon={<Clock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />}
                        onClick={() => onNavigate('restaurant-subscriptions')}
                      />
                      <StatCard
                        label={language === 'ar' ? 'المنح المسجلة' : 'Grants'}
                        value={formatNumber(subCounts.totalGrants, language)}
                        icon={<ClipboardList className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />}
                        onClick={() => onNavigate('restaurant-subscriptions')}
                      />
                      <StatCard
                        label={language === 'ar' ? 'سجل الأحداث' : 'Events'}
                        value={formatNumber(subCounts.totalEvents, language)}
                        icon={<Activity className="h-4 w-4 text-slate-500" />}
                        onClick={() => onNavigate('restaurant-subscriptions')}
                      />
                    </div>
                  </>
                )}
              </section>
            )}

            {/* Chart + Service Distribution */}
            <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-3">
              <div className="min-w-0 lg:col-span-2">
                <ActivityChart data={data.activitySeries} />
              </div>

              <div className="relative min-w-0 overflow-hidden rounded-xl border border-[#b89024]/30 bg-white p-3.5 sm:p-5 dark:border-[#D4AF37]/25 dark:bg-slate-900">
                <div className="gold-hairline-top pointer-events-none absolute inset-x-0 top-0 h-px opacity-75" aria-hidden="true" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
                    {t.dashboard.serviceDistribution}
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('services')}
                    className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-[#9f7b16] hover:underline dark:text-[#E2C15A]"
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
                              className="h-full rounded-full bg-gradient-to-r from-[#B89024] to-[#E2C15A]"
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
            <div className="relative overflow-hidden rounded-xl border border-[#b89024]/30 bg-white dark:border-[#D4AF37]/25 dark:bg-slate-900">
              <div className="gold-hairline-top pointer-events-none absolute inset-x-0 top-0 h-px opacity-75" aria-hidden="true" />
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#b89024]/25 px-4 py-3.5 sm:px-5 sm:py-4 dark:border-[#D4AF37]/20">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
                  {t.dashboard.recentOperations}
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('audit-logs')}
                  className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-[#9f7b16] hover:underline dark:text-[#E2C15A]"
                >
                  <span>{t.dashboard.viewFullAudit}</span>
                  <ArrowIcon className="h-3.5 w-3.5" />
                </button>
              </div>
              {data.recentAuditLogs.length === 0 ? (
                <p className="px-4 py-4 text-xs text-slate-500 sm:px-5">{t.common.emptyTitle}</p>
              ) : (
                <div className="divide-y divide-[#b89024]/15 dark:divide-[#D4AF37]/15">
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
                          <span aria-hidden="true" className="text-[#b89024] dark:text-[#D4AF37]/60">·</span>
                          <span className="break-all font-mono text-slate-600 dark:text-slate-300">
                            {log.actionType}
                          </span>
                          <span aria-hidden="true" className="text-[#b89024] dark:text-[#D4AF37]/60">·</span>
                          <span className="break-all font-mono text-[#9f7b16] dark:text-[#E2C15A]">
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
