import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  ShieldCheck,
  ShieldX,
  XCircle,
} from 'lucide-react';
import { StatusTag } from '@/src/components/StatusTag';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { getGlobalPlan } from '@/src/services/subscriptions';
import type {
  AccountApprovalDecision,
  ApprovalEffectiveOutcome,
  PlanApprovalDecision,
  SubscriptionApprovalRequest,
  SubscriptionNotificationRecord,
  SubscriptionNotificationStatus,
} from '@/src/types/subscription';
import { formatDateOnly, formatDateTime, formatNumber } from '@/src/utils/formatters';
import type { ToneVariant } from '@/src/utils/statusHelpers';

interface SubscriptionApprovalsTabProps {
  requests: SubscriptionApprovalRequest[];
  notifications: SubscriptionNotificationRecord[];
  canManage: boolean;
  onDecideAccount: (requestId: string, decision: Exclude<AccountApprovalDecision, 'pending'>) => void;
  onDecidePlan: (requestId: string, decision: Exclude<PlanApprovalDecision, 'pending'>) => void;
  onDispatchPrepared: (notificationId: string, simulateFailure: boolean) => void;
}

function decisionTone(d: AccountApprovalDecision | PlanApprovalDecision): ToneVariant {
  if (d === 'approved') return 'success';
  if (d === 'rejected') return 'danger';
  return 'warning';
}

function outcomeTone(outcome: ApprovalEffectiveOutcome): ToneVariant {
  switch (outcome) {
    case 'account_and_paid_activated':
      return 'success';
    case 'account_approved_free_fallback':
      return 'warning';
    case 'account_rejected_blocked':
      return 'danger';
    default:
      return 'neutral';
  }
}

function notificationTone(status: SubscriptionNotificationStatus): ToneVariant {
  if (status === 'sent_mock') return 'success';
  if (status === 'failed_mock') return 'danger';
  return 'warning';
}

export function SubscriptionApprovalsTab({
  requests,
  notifications,
  canManage,
  onDecideAccount,
  onDecidePlan,
  onDispatchPrepared,
}: SubscriptionApprovalsTabProps) {
  const { language, t } = useLanguage();
  const isAr = language === 'ar';

  const decisionLabel = (d: AccountApprovalDecision | PlanApprovalDecision) => {
    if (d === 'approved') return isAr ? 'موافقة' : 'Approved';
    if (d === 'rejected') return isAr ? 'رفض' : 'Rejected';
    return isAr ? 'بانتظار القرار' : 'Pending';
  };

  const outcomeLabel = (o: ApprovalEffectiveOutcome) => {
    switch (o) {
      case 'account_and_paid_activated':
        return isAr
          ? 'تم اعتماد الحساب وتفعيل الخطة المدفوعة'
          : 'Account approved & paid plan activated';
      case 'account_approved_free_fallback':
        return isAr
          ? 'تم اعتماد الحساب وتفعيل المجانية تلقائيًا (4 بطاقات/شهر)'
          : 'Account approved; Free plan auto-activated (4 cards/1 mo)';
      case 'account_rejected_blocked':
        return isAr
          ? 'مرفوض: لم يُفعّل الحساب ولا أي خطة'
          : 'Blocked: account & plan not activated';
      default:
        return isAr ? 'بانتظار استكمال القرارين' : 'Awaiting both decisions';
    }
  };

  const notifStatusLabel = (status: SubscriptionNotificationStatus) => {
    switch (status) {
      case 'prepared':
        return isAr ? 'تم إعداد التنبيه' : 'Prepared (Mock)';
      case 'sent_mock':
        return isAr ? 'تم إرساله تجريبيًا' : 'Sent (Mock)';
      case 'failed_mock':
        return isAr ? 'فشل الإرسال التجريبي' : 'Failed (Mock)';
    }
  };

  return (
    <div className="space-y-6">
      {/* Decision Rules Reminder */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-emerald-300/60 bg-emerald-50/70 p-3.5 text-xs text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-200">
          <div className="font-semibold">
            {isAr ? '1) موافقة الحساب + موافقة الخطة' : '1) Account Approved + Plan Approved'}
          </div>
          <p className="mt-1 opacity-90">
            {isAr
              ? 'يُعتمد الحساب وتُفعّل الخطة المدفوعة مع تسجيل تاريخ البداية وحساب الانتهاء.'
              : 'Account is approved and paid plan activates with start and calculated end dates.'}
          </p>
        </div>
        <div className="rounded-xl border border-amber-300/60 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="font-semibold">
            {isAr ? '2) موافقة الحساب + رفض الخطة' : '2) Account Approved + Plan Rejected'}
          </div>
          <p className="mt-1 opacity-90">
            {isAr
              ? 'يُعتمد الحساب وتُفعّل الخطة المجانية تلقائيًا (4 بطاقات لمدة شهر) مع تسجيل رفض الخطة مستقلًا.'
              : 'Account is approved and Free plan (4 cards, 1 month) auto-activates; plan rejection is logged separately.'}
          </p>
        </div>
        <div className="rounded-xl border border-red-300/60 bg-red-50/70 p-3.5 text-xs text-red-900 dark:border-red-800/60 dark:bg-red-950/30 dark:text-red-200">
          <div className="font-semibold">
            {isAr ? '3) رفض الحساب' : '3) Account Rejected'}
          </div>
          <p className="mt-1 opacity-90">
            {isAr
              ? 'لا يُفعّل الحساب ولا أي خطة. موافقة الخطة وحدها لا يمكن أن تفعّل الحساب مطلقًا.'
              : 'Neither account nor any plan activates. Approving the plan alone can never activate the account.'}
          </p>
        </div>
      </div>

      {/* Registration & Paid Plan Requests */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
          {isAr
            ? `طلبات تسجيل المطاعم والخطط المدفوعة (${formatNumber(requests.length, language)})`
            : `Restaurant Registration & Plan Requests (${formatNumber(requests.length, language)})`}
        </h3>

        <div className="grid grid-cols-1 gap-4">
          {requests.map((req) => {
            const plan = getGlobalPlan(req.requestedPlanCode);
            const accountRejected = req.accountDecision === 'rejected';
            return (
              <div
                key={req.id}
                className="relative overflow-hidden rounded-xl border border-[#b89024]/30 bg-white p-4 dark:border-[#D4AF37]/25 dark:bg-slate-900"
              >
                <div
                  className="gold-hairline-top pointer-events-none absolute inset-x-0 top-0 h-px opacity-70"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  {/* Details */}
                  <div className="min-w-0 flex-1 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-[#F5E9C6]">
                        {req.restaurantName}
                      </h4>
                      <StatusTag
                        label={outcomeLabel(req.effectiveOutcome)}
                        tone={outcomeTone(req.effectiveOutcome)}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-4">
                      <div>
                        <div className="text-slate-400">{isAr ? 'اسم المالك' : 'Owner'}</div>
                        <div className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                          {req.ownerName}
                        </div>
                      </div>
                      <div className="col-span-2 sm:col-span-1">
                        <div className="text-slate-400">{isAr ? 'البريد الإلكتروني' : 'Email'}</div>
                        <div className="mt-0.5 break-all font-mono text-[11px] text-slate-700 dark:text-slate-300">
                          {req.ownerEmail}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">{isAr ? 'تاريخ تقديم الطلب' : 'Submitted'}</div>
                        <div className="mt-0.5 tabular-nums text-slate-700 dark:text-slate-300">
                          {formatDateOnly(req.submittedAt, language)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">{isAr ? 'الخطة المختارة' : 'Selected Plan'}</div>
                        <div className="mt-0.5 font-semibold text-[#8a680d] dark:text-[#E2C15A]">
                          {isAr ? plan.nameAr : plan.nameEn}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">{isAr ? 'عدد البطاقات' : 'Cards'}</div>
                        <div className="mt-0.5 font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                          {formatNumber(req.requestedCardLimit, language)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">{isAr ? 'مدة الاشتراك' : 'Duration'}</div>
                        <div className="mt-0.5 tabular-nums text-slate-800 dark:text-slate-200">
                          {formatNumber(req.requestedDurationMonths, language)}{' '}
                          {isAr ? 'شهر' : 'mo'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">{isAr ? 'السعر' : 'Price'}</div>
                        <div className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatNumber(req.requestedPriceEgp, language)} {isAr ? 'جنيه' : 'EGP'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">{isAr ? 'المعرّف' : 'Request ID'}</div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                          {req.id}
                        </div>
                      </div>
                    </div>

                    {req.notes && (
                      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                        {req.notes}
                      </p>
                    )}

                    {accountRejected && req.planDecision === 'approved' && (
                      <div className="flex items-start gap-2 rounded-lg border border-red-300/70 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-200">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          {isAr
                            ? 'تم رفض الحساب — لن تُفعّل الخطة أو الحساب رغم وجود موافقة مستقلة على الخطة.'
                            : 'Account rejected — neither the account nor the plan will be activated even though the plan was approved independently.'}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Two Independent Decisions */}
                  <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 lg:w-[390px] lg:shrink-0">
                    {/* Decision 1: Account Approval */}
                    <div className="space-y-2 rounded-lg border border-[#b89024]/25 bg-slate-50/70 p-3 dark:border-[#D4AF37]/20 dark:bg-slate-800/40">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          {isAr ? '1. اعتماد الحساب' : '1. Account Approval'}
                        </span>
                        <StatusTag
                          label={decisionLabel(req.accountDecision)}
                          tone={decisionTone(req.accountDecision)}
                        />
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={!canManage}
                          onClick={() => onDecideAccount(req.id, 'approved')}
                          className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          <span>{isAr ? 'موافقة' : 'Approve'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={!canManage}
                          onClick={() => onDecideAccount(req.id, 'rejected')}
                          className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <ShieldX className="h-3.5 w-3.5" />
                          <span>{isAr ? 'رفض' : 'Reject'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Decision 2: Plan Approval */}
                    <div className="space-y-2 rounded-lg border border-[#b89024]/25 bg-slate-50/70 p-3 dark:border-[#D4AF37]/20 dark:bg-slate-800/40">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          {isAr ? '2. اعتماد الخطة' : '2. Plan Approval'}
                        </span>
                        <StatusTag
                          label={decisionLabel(req.planDecision)}
                          tone={decisionTone(req.planDecision)}
                        />
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={!canManage}
                          onClick={() => onDecidePlan(req.id, 'approved')}
                          className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-lg bg-[#D4AF37] px-2.5 py-1.5 text-[11px] font-semibold text-[#070709] hover:bg-[#E2C15A] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{isAr ? 'موافقة' : 'Approve'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={!canManage}
                          onClick={() => onDecidePlan(req.id, 'rejected')}
                          className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>{isAr ? 'رفض' : 'Reject'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Mock Notifications Feed */}
      <section className="overflow-hidden rounded-xl border border-[#b89024]/30 bg-white dark:border-[#D4AF37]/25 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2 border-b border-[#b89024]/25 px-4 py-3 dark:border-[#D4AF37]/20">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
              {isAr ? 'سجل التنبيهات التجريبية (Mock)' : 'Mock Notification Log'}
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">
            {isAr
              ? 'محاكاة داخلية فقط — لم تُرسل لتطبيق المطعم'
              : 'Simulation only — never sent to QREZA Restaurant'}
          </span>
        </div>

        <div className="divide-y divide-[#b89024]/15 dark:divide-[#D4AF37]/15">
          {notifications.length === 0 ? (
            <p className="p-4 text-xs text-slate-500">{t.common.emptyTitle}</p>
          ) : (
            notifications.slice(0, 12).map((n) => (
              <div
                key={n.id}
                className="flex flex-col gap-2 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {n.restaurantName}
                    </span>
                    <StatusTag label={notifStatusLabel(n.status)} tone={notificationTone(n.status)} />
                  </div>
                  <div className="font-medium text-slate-700 dark:text-slate-300">
                    {isAr ? n.titleAr : n.titleEn}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isAr ? n.bodyAr : n.bodyEn} — {n.mockDeliveryNote}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {n.status === 'prepared' && canManage && (
                    <>
                      <button
                        type="button"
                        onClick={() => onDispatchPrepared(n.id, false)}
                        className="rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                      >
                        {isAr ? 'محاكاة إرسال ناجح' : 'Mock Send'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDispatchPrepared(n.id, true)}
                        className="rounded-md border border-red-300 bg-red-50 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
                      >
                        {isAr ? 'محاكاة فشل' : 'Mock Fail'}
                      </button>
                    </>
                  )}
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 tabular-nums">
                    <Clock className="h-3 w-3" />
                    {formatDateTime(n.updatedAt, language)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
