import { useCallback, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Clock,
  CreditCard,
  RotateCcw,
} from 'lucide-react';
import { SubscriptionApprovalsTab } from '@/src/components/subscriptions/SubscriptionApprovalsTab';
import { SubscriptionExpiringTab } from '@/src/components/subscriptions/SubscriptionExpiringTab';
import { SubscriptionPlansTab } from '@/src/components/subscriptions/SubscriptionPlansTab';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import {
  adminSubscriptionService,
  restaurantPlanAssignmentService,
  subscriptionApprovalService,
  subscriptionExpirationService,
  subscriptionNotificationService,
  subscriptionRenewalService,
} from '@/src/services/subscriptions';
import type {
  AccountApprovalDecision,
  CustomPlanAssignmentInput,
  DifferentPlanRenewalInput,
  PlanApprovalDecision,
  RestaurantPlanViewRow,
  SubscriptionAdminContext,
} from '@/src/types/subscription';
import { formatNumber } from '@/src/utils/formatters';

type SubscriptionTabId = 'approvals' | 'plans' | 'expiring';

export function RestaurantSubscriptionsPage() {
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const { currentAdmin, hasPermission } = useCurrentAdmin();
  const { pushToast } = useToast();

  const canManage = hasPermission('restaurants.manage');
  const adminCtx: SubscriptionAdminContext = {
    adminName: currentAdmin?.fullName ?? 'Admin',
    canManageRestaurants: canManage,
  };

  const [activeTab, setActiveTab] = useState<SubscriptionTabId>('approvals');
  const [tick, setTick] = useState(0);

  const refreshView = useCallback(() => {
    setTick((n) => n + 1);
  }, []);

  // Read fresh snapshot from isolated Mock Repository via AdminSubscriptionService
  void tick;
  const globalCatalog = adminSubscriptionService.getGlobalCatalog();
  const requests = adminSubscriptionService.getApprovalRequests();
  const planRows = adminSubscriptionService.getRestaurantPlansView();
  const expiringRows = adminSubscriptionService.getExpiringSubscriptions();
  const notifications = adminSubscriptionService.getNotifications();
  const summary = adminSubscriptionService.getDashboardSummary();

  const handleAction = (fn: () => string) => {
    try {
      const msg = fn();
      refreshView();
      pushToast({ variant: 'success', title: msg });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: isAr ? 'تعذر تنفيذ الإجراء' : 'Action failed',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleDecideAccount = (
    requestId: string,
    decision: Exclude<AccountApprovalDecision, 'pending'>,
  ) => {
    handleAction(() => {
      const res = subscriptionApprovalService.decideAccount(requestId, decision, adminCtx);
      if (res.request.effectiveOutcome === 'account_rejected_blocked') {
        return isAr
          ? 'تم رفض الحساب — لم يُفعّل الحساب ولا أي خطة (محاكاة).'
          : 'Account rejected — neither account nor plan activated (Mock).';
      }
      if (res.request.effectiveOutcome === 'account_approved_free_fallback') {
        return isAr
          ? 'تم اعتماد الحساب وتفعيل الخطة المجانية تلقائيًا (4 بطاقات/شهر).'
          : 'Account approved and Free plan auto-activated (4 cards/1 mo).';
      }
      if (res.request.effectiveOutcome === 'account_and_paid_activated') {
        return isAr
          ? 'تم اعتماد الحساب وتفعيل الخطة المدفوعة بنجاح (محاكاة).'
          : 'Account approved and paid plan activated (Mock).';
      }
      return isAr
        ? 'تم تسجيل قرار اعتماد الحساب (بانتظار قرار الخطة).'
        : 'Account decision recorded (awaiting plan decision).';
    });
  };

  const handleDecidePlan = (
    requestId: string,
    decision: Exclude<PlanApprovalDecision, 'pending'>,
  ) => {
    handleAction(() => {
      const res = subscriptionApprovalService.decidePlan(requestId, decision, adminCtx);
      if (res.request.effectiveOutcome === 'account_rejected_blocked') {
        return isAr
          ? 'تم تسجيل قرار الخطة فقط؛ الحساب مرفوض لذا لم يُفعّل شيء.'
          : 'Plan decision logged; account is rejected so nothing was activated.';
      }
      if (res.request.effectiveOutcome === 'account_approved_free_fallback') {
        return isAr
          ? 'تم رفض الخطة وتفعيل الخطة المجانية تلقائيًا (4 بطاقات/شهر).'
          : 'Plan rejected; Free plan auto-activated (4 cards/1 mo).';
      }
      if (res.request.effectiveOutcome === 'account_and_paid_activated') {
        return isAr
          ? 'تم اعتماد الخطة المدفوعة وتفعيل الاشتراك (محاكاة).'
          : 'Paid plan approved and subscription activated (Mock).';
      }
      return isAr
        ? 'تم تسجيل قرار الخطة (بانتظار قرار الحساب).'
        : 'Plan decision recorded (awaiting account decision).';
    });
  };

  const handleDispatchPrepared = (notificationId: string, simulateFailure: boolean) => {
    handleAction(() => {
      subscriptionNotificationService.dispatchMockNotification(
        notificationId,
        simulateFailure,
        adminCtx,
      );
      return simulateFailure
        ? isAr
          ? 'تم تسجيل فشل إرسال تجريبي فقط.'
          : 'Simulated mock delivery failure recorded.'
        : isAr
          ? 'تم تسجيل إرسال تجريبي فقط (لم يُرسل لتطبيق المطعم).'
          : 'Simulated mock delivery recorded.';
    });
  };

  const handleAssignCustomPlan = (input: CustomPlanAssignmentInput) => {
    handleAction(() => {
      restaurantPlanAssignmentService.assignCustomPlan(input, adminCtx);
      return isAr
        ? 'تم حفظ التخصيص الإداري وتحديث محاكاة البطاقات (لم تتغير الأسعار العامة).'
        : 'Custom override saved & card simulation updated (global prices unchanged).';
    });
  };

  const handleToggleAdminCardSuspension = (restaurantId: string, cardId: string) => {
    handleAction(() => {
      subscriptionExpirationService.toggleAdminCardSuspension(restaurantId, cardId, adminCtx);
      return isAr
        ? 'تم تحديث حالة الإيقاف الإداري التجريبي للبطاقة.'
        : 'Mock admin card suspension toggled.';
    });
  };

  const handleSendExpiringNotification = (
    row: RestaurantPlanViewRow,
    simulateMode: 'sent_mock' | 'failed_mock',
  ) => {
    handleAction(() => {
      subscriptionNotificationService.sendOwnerNotification(
        {
          restaurantId: row.subscription.restaurantId,
          restaurantName: row.subscription.restaurantName,
          ownerEmail: row.subscription.ownerEmail,
          type:
            row.expirationStatus === 'grace_period' || row.expirationStatus === 'grace_expired'
              ? 'grace_period_warning'
              : 'expiring_reminder',
          titleAr: `تذكير باشتراك ${row.subscription.restaurantName}`,
          titleEn: `Subscription reminder for ${row.subscription.restaurantName}`,
          bodyAr: `يرجى مراجعة وتجديد اشتراك مطعم ${row.subscription.restaurantName} قبل انتهاء المهلة.`,
          bodyEn: `Please renew the subscription for ${row.subscription.restaurantName}.`,
          simulateMode,
        },
        adminCtx,
      );
      return isAr
        ? 'تم إعداد وإرسال التنبيه تجريبيًا فقط (لم يصل فعليًا لتطبيق Restaurant).'
        : 'Notification simulated only (not delivered to Restaurant app).';
    });
  };

  const handleRenewSamePlan = (restaurantId: string) => {
    handleAction(() => {
      subscriptionRenewalService.renewSamePlan(restaurantId, adminCtx);
      return isAr
        ? 'تم تجديد نفس الخطة مع الحفاظ على التخصيص الإداري (محاكاة).'
        : 'Same plan renewed preserving custom override (Mock).';
    });
  };

  const handleRenewDifferentPlan = (input: DifferentPlanRenewalInput) => {
    handleAction(() => {
      subscriptionRenewalService.renewWithDifferentPlan(input, adminCtx);
      return isAr
        ? 'تم التجديد بالخطة الجديدة وإعادة تشغيل الخدمة إن كانت موقوفة (محاكاة).'
        : 'Renewed on different plan & restored service if suspended (Mock).';
    });
  };

  const handleSuspendService = (restaurantId: string) => {
    handleAction(() => {
      subscriptionExpirationService.suspendServiceForRestaurant(restaurantId, adminCtx);
      return isAr
        ? 'تم إيقاف خدمة المنيو تجريبيًا مع حفظ كافة بيانات QR والطاولات والطلبات والفواتير.'
        : 'Menu service suspended (Mock); all QR/tables/orders/invoices preserved.';
    });
  };

  const handleResetMock = () => {
    adminSubscriptionService.resetMockData();
    refreshView();
    pushToast({
      variant: 'info',
      title: isAr ? 'تمت إعادة ضبط البيانات التجريبية.' : 'Mock subscription data reset.',
    });
  };

  const tabs: Array<{ id: SubscriptionTabId; label: string; count: number; icon: typeof Bell }> = [
    {
      id: 'approvals',
      label: isAr ? 'التنبيهات والطلبات' : 'Alerts & Requests',
      count: summary.pendingRequestsCount,
      icon: Bell,
    },
    {
      id: 'plans',
      label: isAr ? 'خطط المطاعم' : 'Restaurant Plans',
      count: planRows.length,
      icon: CreditCard,
    },
    {
      id: 'expiring',
      label: isAr ? 'الاشتراكات التي تنتهي' : 'Expiring Subscriptions',
      count: expiringRows.length,
      icon: Clock,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">
            {isAr ? 'اشتراكات المطاعم' : 'Restaurant Subscriptions'}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isAr
              ? 'إدارة خطط المطاعم والتخصيصات الإدارية واعتماد الطلبات ومهل السماح (المرحلة الثانية — بيئة تجريبية Mock).'
              : 'Manage restaurant plans, custom overrides, dual approvals, and grace periods (Phase 2 — Mock Mode).'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleResetMock}
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 self-start rounded-lg border border-[#b89024]/35 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-[#D4AF37]/10 sm:self-auto dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-[#E2C15A]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>{isAr ? 'إعادة ضبط البيانات التجريبية' : 'Reset Mock Data'}</span>
        </button>
      </div>

      {/* Explicit Honest Mock Mode Banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/80 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/35 dark:text-amber-200">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <div>
          <span className="font-bold">
            {isAr ? 'وضع تجريبي (Mock Data) — غير متصل بقاعدة بيانات Supabase: ' : 'Mock / Experimental Mode — Not connected to Supabase: '}
          </span>
          {isAr
            ? 'جميع البيانات والإشعارات وقرارات الاشتراكات في هذا القسم محلية ومستقلة تمامًا ولا تعدّل جداول أو طلبات اعتماد المطاعم الفعلية.'
            : 'All records, decisions, card simulations, and notifications here are strictly local mock state and do not modify Supabase or live restaurant approvals.'}
        </div>
      </div>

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

      {activeTab === 'approvals' && (
        <SubscriptionApprovalsTab
          requests={requests}
          notifications={notifications}
          canManage={canManage}
          onDecideAccount={handleDecideAccount}
          onDecidePlan={handleDecidePlan}
          onDispatchPrepared={handleDispatchPrepared}
        />
      )}

      {activeTab === 'plans' && (
        <SubscriptionPlansTab
          globalCatalog={globalCatalog}
          rows={planRows}
          canManage={canManage}
          onAssignCustomPlan={handleAssignCustomPlan}
          onToggleAdminCardSuspension={handleToggleAdminCardSuspension}
        />
      )}

      {activeTab === 'expiring' && (
        <SubscriptionExpiringTab
          globalCatalog={globalCatalog}
          rows={expiringRows}
          canManage={canManage}
          onSendNotification={handleSendExpiringNotification}
          onRenewSamePlan={handleRenewSamePlan}
          onRenewDifferentPlan={handleRenewDifferentPlan}
          onSuspendService={handleSuspendService}
        />
      )}
    </div>
  );
}
