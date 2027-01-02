import { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Ban,
  RefreshCw,
  Repeat,
} from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { Modal } from '@/src/components/Modal';
import { StatusTag } from '@/src/components/StatusTag';
import { useLanguage } from '@/src/i18n/LanguageContext';
import {
  addMonthsIso,
  ALLOWED_DURATIONS,
  getGlobalPlan,
  getGlobalPlanPrice,
  getTodayIso,
} from '@/src/services/subscriptions';
import type {
  DifferentPlanRenewalInput,
  GlobalSubscriptionPlan,
  RestaurantPlanViewRow,
  SubscriptionDurationMonths,
  SubscriptionPlanCode,
} from '@/src/types/subscription';
import { formatDateOnly, formatNumber } from '@/src/utils/formatters';
import type { ToneVariant } from '@/src/utils/statusHelpers';

interface SubscriptionExpiringTabProps {
  globalCatalog: readonly GlobalSubscriptionPlan[];
  rows: RestaurantPlanViewRow[];
  canManage: boolean;
  onSendNotification: (row: RestaurantPlanViewRow, simulateMode: 'sent_mock' | 'failed_mock') => void;
  onRenewSamePlan: (restaurantId: string) => void;
  onRenewDifferentPlan: (input: DifferentPlanRenewalInput) => void;
  onSuspendService: (restaurantId: string) => void;
}

export function SubscriptionExpiringTab({
  globalCatalog,
  rows,
  canManage,
  onSendNotification,
  onRenewSamePlan,
  onRenewDifferentPlan,
  onSuspendService,
}: SubscriptionExpiringTabProps) {
  const { language } = useLanguage();
  const isAr = language === 'ar';

  const [samePlanTarget, setSamePlanTarget] = useState<RestaurantPlanViewRow | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<RestaurantPlanViewRow | null>(null);
  const [diffTarget, setDiffTarget] = useState<RestaurantPlanViewRow | null>(null);

  const [planCode, setPlanCode] = useState<SubscriptionPlanCode>('plan_2');
  const [allowedLimit, setAllowedLimit] = useState<string>('8');
  const [durationMonths, setDurationMonths] = useState<SubscriptionDurationMonths>(3);
  const [totalPrice, setTotalPrice] = useState<string>('150');
  const [startDate, setStartDate] = useState<string>(getTodayIso());
  const [endDate, setEndDate] = useState<string>(addMonthsIso(getTodayIso(), 3));
  const [notes, setNotes] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  const openDifferentPlanModal = (row: RestaurantPlanViewRow) => {
    const today = getTodayIso();
    setDiffTarget(row);
    setPlanCode(row.subscription.nominalPlanCode);
    setAllowedLimit(String(row.subscription.effectiveCardLimit));
    setDurationMonths(row.subscription.durationMonths);
    setTotalPrice(String(row.subscription.totalPriceEgp));
    setStartDate(today);
    setEndDate(addMonthsIso(today, row.subscription.durationMonths));
    setNotes('');
    setFormError(null);
  };

  const handlePlanChange = (nextCode: SubscriptionPlanCode) => {
    setPlanCode(nextCode);
    const plan = getGlobalPlan(nextCode);
    setAllowedLimit(String(plan.baseCardLimit));
    const std = getGlobalPlanPrice(nextCode, durationMonths);
    if (std !== null) {
      setTotalPrice(String(std));
    } else if (nextCode === 'free') {
      setDurationMonths(1);
      setTotalPrice('0');
      setEndDate(addMonthsIso(startDate, 1));
    }
  };

  const handleDurationChange = (nextDuration: SubscriptionDurationMonths) => {
    setDurationMonths(nextDuration);
    setEndDate(addMonthsIso(startDate, nextDuration));
    const std = getGlobalPlanPrice(planCode, nextDuration);
    if (std !== null) setTotalPrice(String(std));
  };

  const submitDifferentPlan = () => {
    if (!diffTarget) return;
    const lim = Number(allowedLimit);
    const price = Number(totalPrice);
    if (!Number.isInteger(lim) || lim < 1 || lim > 500) {
      setFormError(
        isAr
          ? 'الحد المسموح يجب أن يكون رقمًا صحيحًا بين 1 و500.'
          : 'Allowed card limit must be between 1 and 500.',
      );
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setFormError(isAr ? 'أدخل سعرًا صالحًا.' : 'Enter a valid total price.');
      return;
    }
    if (!startDate || !endDate || endDate < startDate) {
      setFormError(
        isAr
          ? 'تاريخ الانتهاء يجب أن يكون بعد أو مساويًا لتاريخ البداية.'
          : 'End date must be on or after start date.',
      );
      return;
    }
    onRenewDifferentPlan({
      restaurantId: diffTarget.subscription.restaurantId,
      planCode,
      allowedCardLimit: lim,
      durationMonths,
      totalPriceEgp: price,
      startDate,
      endDate,
      notes,
    });
    setDiffTarget(null);
  };

  const alertInfo = (row: RestaurantPlanViewRow): { label: string; tone: ToneVariant } => {
    switch (row.expirationStatus) {
      case 'grace_period':
        return {
          label: isAr
            ? `داخل مهلة السماح (${formatNumber(Math.max(0, 3 - row.daysPastExpiry), language)} يوم متبقٍ)`
            : `In grace period (${Math.max(0, 3 - row.daysPastExpiry)}d left)`,
          tone: 'warning',
        };
      case 'grace_expired':
        return {
          label: isAr
            ? `انتهت مهلة السماح منذ ${formatNumber(row.daysPastExpiry - 3, language)} يوم`
            : `Grace expired (${row.daysPastExpiry - 3}d ago)`,
          tone: 'danger',
        };
      case 'suspended':
        return {
          label: isAr ? 'موقوف بعد انتهاء الاشتراك' : 'Suspended after expiry',
          tone: 'danger',
        };
      default:
        return {
          label: isAr
            ? `ينتهي خلال ${formatNumber(row.daysRemaining, language)} يوم`
            : `Expires in ${row.daysRemaining}d`,
          tone: 'warning',
        };
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-300/60 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
        {isAr
          ? 'قاعدة مهلة السماح: 3 أيام بعد تاريخ انتهاء الاشتراك تستمر خلالها الخدمة. بعد انتهاء المهلة يظهر الاشتراك بعلامة حمراء لاتخاذ قرار الإيقاف أو التجديد. إيقاف الخدمة لا يحذف رموز QR أو الطاولات أو الطلبات أو الفواتير.'
          : 'Grace period rule: service continues for 3 days after expiry. Afterwards, the subscription is flagged red for admin suspension or renewal. Stopping service never deletes QR codes, tables, orders, or invoices.'}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-[#b89024]/30 bg-white p-8 text-center text-xs text-slate-500 dark:border-[#D4AF37]/25 dark:bg-slate-900">
          {isAr ? 'لا توجد اشتراكات تنتهي خلال هذا الشهر.' : 'No subscriptions expiring this month.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {rows.map((row) => {
            const sub = row.subscription;
            const alert = alertInfo(row);
            return (
              <div
                key={sub.id}
                className={`rounded-xl border p-4 ${
                  row.expirationStatus === 'grace_expired' || row.expirationStatus === 'suspended'
                    ? 'border-red-300/80 bg-red-50/30 dark:border-red-900/70 dark:bg-red-950/20'
                    : row.expirationStatus === 'grace_period'
                      ? 'border-amber-400/80 bg-amber-50/40 dark:border-amber-700/70 dark:bg-amber-950/20'
                      : 'border-[#b89024]/30 bg-white dark:border-[#D4AF37]/25 dark:bg-slate-900'
                }`}
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-[#F5E9C6]">
                        {sub.restaurantName}
                      </h4>
                      <StatusTag label={alert.label} tone={alert.tone} />
                      <StatusTag
                        label={
                          sub.serviceStatus === 'suspended'
                            ? isAr
                              ? 'الخدمة موقوفة'
                              : 'Service Suspended'
                            : sub.serviceStatus === 'grace_active'
                              ? isAr
                                ? 'الخدمة مستمرة (مهلة)'
                                : 'Service Active (Grace)'
                              : isAr
                                ? 'الخدمة تعمل'
                                : 'Service Active'
                        }
                        tone={
                          sub.serviceStatus === 'suspended'
                            ? 'danger'
                            : sub.serviceStatus === 'grace_active'
                              ? 'warning'
                              : 'success'
                        }
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-6">
                      <div>
                        <div className="text-slate-400">{isAr ? 'الخطة' : 'Plan'}</div>
                        <div className="mt-0.5 font-semibold text-[#8a680d] dark:text-[#E2C15A]">
                          {isAr ? row.globalPlan.nameAr : row.globalPlan.nameEn}
                          {row.isCustomized ? (isAr ? ' (مخصصة)' : ' (Custom)') : ''}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">{isAr ? 'البطاقات' : 'Cards'}</div>
                        <div className="mt-0.5 font-mono font-semibold tabular-nums">
                          {formatNumber(sub.effectiveCardLimit, language)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">{isAr ? 'المدة' : 'Duration'}</div>
                        <div className="mt-0.5 tabular-nums">
                          {formatNumber(sub.durationMonths, language)} {isAr ? 'شهر' : 'mo'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">{isAr ? 'السعر' : 'Price'}</div>
                        <div className="mt-0.5 font-mono font-semibold tabular-nums">
                          {formatNumber(sub.totalPriceEgp, language)} {isAr ? 'جنيه' : 'EGP'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">{isAr ? 'تاريخ الانتهاء' : 'End Date'}</div>
                        <div className="mt-0.5 tabular-nums">
                          {formatDateOnly(sub.endDate, language)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">{isAr ? 'نهاية المهلة' : 'Grace Ends'}</div>
                        <div className="mt-0.5 tabular-nums">
                          {formatDateOnly(row.graceEndsAt, language)}
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isAr
                        ? `الأصول المحفوظة: ${sub.preservedAssets.qrCodesCount} رمز QR · ${sub.preservedAssets.tablesCount} طاولة · ${sub.preservedAssets.ordersCount} طلب · ${sub.preservedAssets.invoicesCount} فاتورة`
                        : `Preserved assets: ${sub.preservedAssets.qrCodesCount} QR · ${sub.preservedAssets.tablesCount} tables · ${sub.preservedAssets.ordersCount} orders · ${sub.preservedAssets.invoicesCount} invoices`}
                    </div>
                  </div>

                  {/* 4 Actions */}
                  <div className="flex flex-wrap gap-2 lg:w-[340px] lg:justify-end">
                    <button
                      type="button"
                      disabled={!canManage}
                      onClick={() => onSendNotification(row, 'sent_mock')}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#b89024]/30 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-[#D4AF37]/10 disabled:opacity-45 dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Bell className="h-3.5 w-3.5" />
                      <span>{isAr ? 'إرسال تنبيه' : 'Notify Owner'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={!canManage}
                      onClick={() => setSamePlanTarget(row)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-45"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>{isAr ? 'تجديد نفس الخطة' : 'Renew Same'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={!canManage}
                      onClick={() => openDifferentPlanModal(row)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#D4AF37] px-2.5 py-1.5 text-[11px] font-semibold text-[#070709] hover:bg-[#E2C15A] disabled:opacity-45"
                    >
                      <Repeat className="h-3.5 w-3.5" />
                      <span>{isAr ? 'خطة مختلفة' : 'Different Plan'}</span>
                    </button>

                    {sub.serviceStatus !== 'suspended' && (
                      <button
                        type="button"
                        disabled={!canManage}
                        onClick={() => setSuspendTarget(row)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-45"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        <span>{isAr ? 'إيقاف الخدمة' : 'Suspend Service'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Renew Same Plan Confirm */}
      <ConfirmDialog
        open={Boolean(samePlanTarget)}
        onClose={() => setSamePlanTarget(null)}
        onConfirm={() => {
          if (samePlanTarget) onRenewSamePlan(samePlanTarget.subscription.restaurantId);
        }}
        danger={false}
        title={isAr ? 'تأكيد تجديد نفس الخطة' : 'Confirm Same-Plan Renewal'}
        description={
          isAr
            ? 'سيتم تمديد الاشتراك مع الاحتفاظ بنفس الخطة والحد والسعر وأي تخصيص إداري قائم، وإعادة تشغيل الخدمة إن كانت موقوفة (محاكاة محلية).'
            : 'Extends the subscription preserving plan, card limit, price, and custom override, and restores suspended service (mock).'
        }
        targetLabel={
          samePlanTarget
            ? `${samePlanTarget.subscription.restaurantName} · ${samePlanTarget.subscription.effectiveCardLimit} cards · ${samePlanTarget.subscription.durationMonths} mo · ${samePlanTarget.subscription.totalPriceEgp} EGP`
            : undefined
        }
        confirmLabel={isAr ? 'تأكيد التجديد' : 'Renew Now'}
      />

      {/* Suspend Service Confirm */}
      <ConfirmDialog
        open={Boolean(suspendTarget)}
        onClose={() => setSuspendTarget(null)}
        onConfirm={() => {
          if (suspendTarget) onSuspendService(suspendTarget.subscription.restaurantId);
        }}
        danger
        title={isAr ? 'تأكيد إيقاف خدمة المنيو (تجريبي)' : 'Confirm Service Suspension (Mock)'}
        description={
          isAr
            ? 'سيتم إيقاف السماح باستخدام المنيو وإعداد إشعار للمالك، دون حذف أي رموز QR أو طاولات أو طلبات أو فواتير. لن يُنفّذ أي تغيير في Supabase.'
            : 'Stops menu access and prepares an owner notification without deleting QR codes, tables, orders, or invoices. No Supabase changes.'
        }
        targetLabel={suspendTarget?.subscription.restaurantName}
        confirmLabel={isAr ? 'إيقاف الخدمة تجريبيًا' : 'Suspend (Mock)'}
      />

      {/* Renew Different Plan Modal */}
      <Modal
        open={Boolean(diffTarget)}
        onClose={() => setDiffTarget(null)}
        title={
          diffTarget
            ? `${isAr ? 'تجديد بخطة مختلفة' : 'Renew With Different Plan'}: ${diffTarget.subscription.restaurantName}`
            : ''
        }
        maxWidthClass="max-w-lg"
      >
        {diffTarget && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold">{isAr ? 'الخطة' : 'Plan'}</label>
                <select
                  value={planCode}
                  onChange={(e) => handlePlanChange(e.target.value as SubscriptionPlanCode)}
                  className="w-full rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 dark:border-[#D4AF37]/25 dark:bg-slate-800"
                >
                  {globalCatalog.map((p) => (
                    <option key={p.code} value={p.code}>
                      {isAr ? p.nameAr : p.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">{isAr ? 'الحد المسموح' : 'Card Limit'}</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={allowedLimit}
                  onChange={(e) => setAllowedLimit(e.target.value)}
                  className="w-full rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 font-mono dark:border-[#D4AF37]/25 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">{isAr ? 'المدة (شهور)' : 'Duration'}</label>
                <select
                  value={durationMonths}
                  onChange={(e) =>
                    handleDurationChange(Number(e.target.value) as SubscriptionDurationMonths)
                  }
                  className="w-full rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 dark:border-[#D4AF37]/25 dark:bg-slate-800"
                >
                  {ALLOWED_DURATIONS.map((dur) => (
                    <option key={dur} value={dur}>
                      {formatNumber(dur, language)} {isAr ? 'شهر' : 'mo'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">{isAr ? 'السعر الإجمالي (جنيه)' : 'Total Price (EGP)'}</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={totalPrice}
                  onChange={(e) => setTotalPrice(e.target.value)}
                  className="w-full rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 font-mono dark:border-[#D4AF37]/25 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">{isAr ? 'تاريخ البداية' : 'Start Date'}</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 dark:border-[#D4AF37]/25 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">{isAr ? 'تاريخ النهاية' : 'End Date'}</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 dark:border-[#D4AF37]/25 dark:bg-slate-800"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-semibold">{isAr ? 'ملاحظات' : 'Notes'}</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 dark:border-[#D4AF37]/25 dark:bg-slate-800"
              />
            </div>

            {formError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-red-700">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-[#b89024]/20 pt-3 dark:border-[#D4AF37]/20">
              <button
                type="button"
                onClick={() => setDiffTarget(null)}
                className="min-h-[38px] rounded-lg border border-[#b89024]/30 px-4 py-1.5"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={submitDifferentPlan}
                className="min-h-[38px] rounded-lg bg-[#D4AF37] px-4 py-1.5 font-semibold text-[#070709] hover:bg-[#E2C15A]"
              >
                {isAr ? 'تأكيد التجديد' : 'Confirm Renewal'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
