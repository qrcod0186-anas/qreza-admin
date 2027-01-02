import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CreditCard,
  Database,
  FileClock,
  Lock,
  RefreshCw,
  Store,
} from 'lucide-react';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { LiveRestaurantSubscriptionsTab } from '@/src/components/subscriptions/LiveRestaurantSubscriptionsTab';
import { LiveSubscriptionEventsTab } from '@/src/components/subscriptions/LiveSubscriptionEventsTab';
import { LiveSubscriptionPlansTab } from '@/src/components/subscriptions/LiveSubscriptionPlansTab';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import {
  SUPABASE_PROJECT_REF,
  subscriptionIntegrationService,
} from '@/src/services/subscriptionIntegrationService';
import type {
  CreateAdminGrantInput,
  SubscriptionIntegrationSnapshot,
  SubscriptionPlanRecord,
  SubscriptionsManageContext,
  UpsertSubscriptionPlanInput,
} from '@/src/types/subscriptionIntegration';
import { formatNumber } from '@/src/utils/formatters';

type SubscriptionLiveTabId = 'plans' | 'restaurants' | 'events';

export function RestaurantSubscriptionsPage() {
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const { currentAdmin, hasPermission } = useCurrentAdmin();
  const { pushToast } = useToast();

  // Strictly enforce `subscriptions.manage` — never infer from `restaurants.manage`.
  const canManageSubscriptions = hasPermission('subscriptions.manage');

  const authCtx: SubscriptionsManageContext = useMemo(
    () => ({
      isActiveAdmin: Boolean(currentAdmin?.isActive),
      adminId: currentAdmin?.userId ?? currentAdmin?.id ?? null,
      adminName: currentAdmin?.fullName ?? null,
      permissions: currentAdmin?.permissions ?? [],
    }),
    [currentAdmin],
  );

  const [activeTab, setActiveTab] = useState<SubscriptionLiveTabId>('plans');
  const [snapshot, setSnapshot] = useState<SubscriptionIntegrationSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (!canManageSubscriptions) {
      setSnapshot(null);
      setLoadError(null);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const data = await subscriptionIntegrationService.loadSnapshot(authCtx);
      setSnapshot(data);
    } catch (err) {
      setSnapshot(null);
      setLoadError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [authCtx, canManageSubscriptions]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (!canManageSubscriptions) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-red-300/60 bg-white px-6 py-12 text-center dark:border-red-900/60 dark:bg-slate-900">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-[#F5E9C6]">
          {isAr
            ? 'صلاحية subscriptions.manage مطلوبة'
            : 'subscriptions.manage Permission Required'}
        </h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          {isAr
            ? 'إدارة اشتراكات المطاعم والخطط والمنح مفصولة أمنيًا عن إدارة المطاعم. امتلاك صلاحية restaurants.manage وحدها لا يمنح الوصول إلى هذا القسم.'
            : 'Subscription management is strictly separated from restaurant management. Holding restaurants.manage alone does not grant access.'}
        </p>
      </div>
    );
  }

  const runMutation = async (fn: () => Promise<void>, successMessage: string) => {
    setBusy(true);
    try {
      await fn();
      pushToast({ variant: 'success', title: successMessage });
      await loadData();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      pushToast({
        variant: 'error',
        title: isAr ? 'تعذر تنفيذ العملية في Supabase' : 'Supabase operation failed',
        description: message,
      });
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePlan = async (input: UpsertSubscriptionPlanInput) => {
    await runMutation(
      async () => {
        await subscriptionIntegrationService.createPlan(authCtx, input);
      },
      isAr ? 'تم إنشاء الخطة في Supabase بنجاح.' : 'Plan created in Supabase.',
    );
  };

  const handleUpdatePlan = async (input: UpsertSubscriptionPlanInput) => {
    await runMutation(
      async () => {
        await subscriptionIntegrationService.updatePlan(authCtx, input);
      },
      isAr ? 'تم تحديث الخطة في Supabase بنجاح.' : 'Plan updated in Supabase.',
    );
  };

  const handleToggleActive = async (plan: SubscriptionPlanRecord, nextActive: boolean) => {
    await runMutation(
      async () => {
        await subscriptionIntegrationService.togglePlanActive(authCtx, plan, nextActive);
      },
      nextActive
        ? isAr
          ? 'تم تفعيل الخطة.'
          : 'Plan activated.'
        : isAr
          ? 'تم تعطيل الخطة.'
          : 'Plan deactivated.',
    );
  };

  const handleToggleVisibility = async (plan: SubscriptionPlanRecord, nextVisible: boolean) => {
    await runMutation(
      async () => {
        await subscriptionIntegrationService.togglePlanVisibility(authCtx, plan, nextVisible);
      },
      nextVisible
        ? isAr
          ? 'أصبحت الخطة ظاهرة للمطاعم.'
          : 'Plan is now visible to restaurants.'
        : isAr
          ? 'تم إخفاء الخطة عن المطاعم.'
          : 'Plan is now hidden from restaurants.',
    );
  };

  const handleCreateGrant = async (input: CreateAdminGrantInput) => {
    await runMutation(
      async () => {
        await subscriptionIntegrationService.createAdminGrant(
          authCtx,
          input,
          snapshot?.grants ?? [],
        );
      },
      isAr
        ? 'تم تسجيل المنحة الإدارية في Supabase بنجاح.'
        : 'Admin grant recorded in Supabase.',
    );
  };

  const tableStatuses = snapshot?.tableStatuses ?? [];
  const failingTables = tableStatuses.filter((s) => !s.ok);

  const tabs: Array<{
    id: SubscriptionLiveTabId;
    label: string;
    count: number;
    icon: typeof CreditCard;
  }> = [
    {
      id: 'plans',
      label: isAr ? 'الخطط (Plans)' : 'Plans',
      count: snapshot?.plans.length ?? 0,
      icon: CreditCard,
    },
    {
      id: 'restaurants',
      label: isAr ? 'اشتراكات المطاعم والمنح' : 'Subscriptions & Grants',
      count: snapshot?.overviews.length ?? 0,
      icon: Store,
    },
    {
      id: 'events',
      label: isAr ? 'سجل الأحداث' : 'Events Log',
      count: snapshot?.events.length ?? 0,
      icon: FileClock,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">
            {isAr ? 'إدارة اشتراكات المطاعم' : 'Restaurant Subscriptions Management'}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isAr
              ? `مربوط مباشرة بجداول الاشتراكات في Supabase (${SUPABASE_PROJECT_REF}) بصلاحية subscriptions.manage المستقلة.`
              : `Connected directly to Supabase (${SUPABASE_PROJECT_REF}) subscription tables under dedicated subscriptions.manage permission.`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading || busy}
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 self-start rounded-lg border border-[#b89024]/35 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-[#D4AF37]/10 disabled:opacity-50 sm:self-auto dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-[#E2C15A]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isAr ? 'تحديث من Supabase' : 'Refresh from Supabase'}</span>
        </button>
      </div>

      {/* Live Connection & Scope Notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#b89024]/35 bg-white px-4 py-3 text-xs text-slate-700 dark:border-[#D4AF37]/25 dark:bg-slate-900 dark:text-slate-300">
        <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
        <div className="space-y-1">
          <p>
            <span className="font-bold text-slate-900 dark:text-[#F5E9C6]">
              {isAr ? 'النطاق المعتمد فقط: ' : 'Authorized Tables Only: '}
            </span>
            <span className="font-mono text-[11px]">
              subscription_plans · restaurant_subscription_grants · restaurant_subscriptions · subscription_payments · subscription_events
            </span>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isAr
              ? 'مع قراءة الحقول التعريفية الدنيا فقط من restaurants (id, restaurant_name, registration_status). لا يتم عرض بيانات Mock أو مدفوعات وهمية، ولا تُنفذ المنحة الانتقالية تلقائيًا.'
              : 'Reads only minimal identity columns from restaurants (id, restaurant_name, registration_status). No mock data, no fake payments, and no automatic transitional grants.'}
          </p>
        </div>
      </div>

      {failingTables.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/80 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/35 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="space-y-1">
            <p className="font-bold">
              {isAr
                ? `تعذر قراءة ${formatNumber(failingTables.length, language)} من الجداول من Supabase:`
                : `${failingTables.length} table(s) returned errors from Supabase:`}
            </p>
            <ul className="space-y-0.5 font-mono text-[11px]">
              {failingTables.map((t) => (
                <li key={t.table}>
                  {t.table}: {t.errorCode ? `[${t.errorCode}] ` : ''}
                  {t.error}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#b89024]/25 pb-3 dark:border-[#D4AF37]/20">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'border-[#b89024]/70 bg-[#D4AF37] text-[#070709]'
                  : 'border-[#b89024]/25 bg-white text-slate-700 hover:bg-[#D4AF37]/10 dark:border-[#D4AF37]/20 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                  active
                    ? 'bg-black/15 text-[#070709]'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {formatNumber(tab.count, language)}
              </span>
            </button>
          );
        })}
      </div>

      <DataStateWrapper
        loading={loading && !snapshot}
        error={loadError}
        isPermissionError={Boolean(loadError?.toLowerCase().includes('subscriptions.manage'))}
        isEmpty={false}
        onRetry={() => void loadData()}
        skeletonRows={5}
      >
        {snapshot && activeTab === 'plans' && (
          <LiveSubscriptionPlansTab
            plans={snapshot.plans}
            tableStatus={tableStatuses.find((s) => s.table === 'subscription_plans')}
            language={language}
            busy={busy}
            onCreatePlan={handleCreatePlan}
            onUpdatePlan={handleUpdatePlan}
            onToggleActive={handleToggleActive}
            onToggleVisibility={handleToggleVisibility}
          />
        )}

        {snapshot && activeTab === 'restaurants' && (
          <LiveRestaurantSubscriptionsTab
            overviews={snapshot.overviews}
            plans={snapshot.plans}
            tableStatuses={tableStatuses}
            language={language}
            busy={busy}
            onCreateGrant={handleCreateGrant}
          />
        )}

        {snapshot && activeTab === 'events' && (
          <LiveSubscriptionEventsTab
            events={snapshot.events}
            tableStatus={tableStatuses.find((s) => s.table === 'subscription_events')}
            language={language}
          />
        )}
      </DataStateWrapper>
    </div>
  );
}
