import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CreditCard,
  ShieldBan,
  SlidersHorizontal,
  Sparkles,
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
  restaurantPlanAssignmentService,
} from '@/src/services/subscriptions';
import type {
  CustomPlanAssignmentInput,
  GlobalSubscriptionPlan,
  RestaurantPlanViewRow,
  SubscriptionDurationMonths,
  SubscriptionExpirationStatus,
  SubscriptionPlanCode,
} from '@/src/types/subscription';
import { formatDateOnly, formatNumber } from '@/src/utils/formatters';
import type { ToneVariant } from '@/src/utils/statusHelpers';

interface SubscriptionPlansTabProps {
  globalCatalog: readonly GlobalSubscriptionPlan[];
  rows: RestaurantPlanViewRow[];
  canManage: boolean;
  onAssignCustomPlan: (input: CustomPlanAssignmentInput) => void;
  onToggleAdminCardSuspension: (restaurantId: string, cardId: string) => void;
}

function expirationBadge(
  status: SubscriptionExpirationStatus,
  isAr: boolean,
): { label: string; tone: ToneVariant } {
  switch (status) {
    case 'active':
      return { label: isAr ? 'نشط' : 'Active', tone: 'success' };
    case 'expiring_this_month':
      return { label: isAr ? 'ينتهي هذا الشهر' : 'Expiring this month', tone: 'warning' };
    case 'grace_period':
      return { label: isAr ? 'داخل مهلة السماح' : 'In grace period', tone: 'warning' };
    case 'grace_expired':
      return { label: isAr ? 'انتهت مهلة السماح' : 'Grace expired', tone: 'danger' };
    case 'suspended':
      return { label: isAr ? 'خدمة موقوفة' : 'Suspended', tone: 'danger' };
  }
}

export function SubscriptionPlansTab({
  globalCatalog,
  rows,
  canManage,
  onAssignCustomPlan,
  onToggleAdminCardSuspension,
}: SubscriptionPlansTabProps) {
  const { language } = useLanguage();
  const isAr = language === 'ar';

  const [editingRow, setEditingRow] = useState<RestaurantPlanViewRow | null>(null);
  const [cardsModalRowId, setCardsModalRowId] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [planCode, setPlanCode] = useState<SubscriptionPlanCode>('plan_1');
  const [cardLimit, setCardLimit] = useState<string>('4');
  const [durationMonths, setDurationMonths] = useState<SubscriptionDurationMonths>(3);
  const [totalPrice, setTotalPrice] = useState<string>('110');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  const cardsModalRow = useMemo(
    () => (cardsModalRowId ? rows.find((r) => r.subscription.restaurantId === cardsModalRowId) ?? null : null),
    [cardsModalRowId, rows],
  );

  const openCustomizeModal = (row: RestaurantPlanViewRow) => {
    setEditingRow(row);
    setPlanCode(row.subscription.nominalPlanCode);
    setCardLimit(String(row.subscription.effectiveCardLimit));
    setDurationMonths(row.subscription.durationMonths);
    setTotalPrice(String(row.subscription.totalPriceEgp));
    setStartDate(row.subscription.startDate);
    setEndDate(row.subscription.endDate);
    setNotes(row.override?.notes ?? '');
    setFormError(null);
  };

  const handlePlanChange = (nextCode: SubscriptionPlanCode) => {
    setPlanCode(nextCode);
    const plan = getGlobalPlan(nextCode);
    setCardLimit(String(plan.baseCardLimit));
    const std = getGlobalPlanPrice(nextCode, durationMonths);
    if (std !== null) {
      setTotalPrice(String(std));
    } else if (nextCode === 'free') {
      setDurationMonths(1);
      setTotalPrice('0');
      if (startDate) setEndDate(addMonthsIso(startDate, 1));
    }
  };

  const handleDurationChange = (nextDuration: SubscriptionDurationMonths) => {
    setDurationMonths(nextDuration);
    if (startDate) {
      setEndDate(addMonthsIso(startDate, nextDuration));
    }
    const std = getGlobalPlanPrice(planCode, nextDuration);
    if (std !== null) {
      setTotalPrice(String(std));
    }
  };

  const parsedLimit = Number(cardLimit);
  const previewImpact = useMemo(() => {
    if (!editingRow || !Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 500) {
      return null;
    }
    return restaurantPlanAssignmentService.previewCardImpact(
      editingRow.subscription.restaurantId,
      parsedLimit,
    );
  }, [editingRow, parsedLimit]);

  const validateAndRequestConfirm = () => {
    if (!editingRow) return;
    const lim = Number(cardLimit);
    const price = Number(totalPrice);
    if (!Number.isInteger(lim) || lim < 1 || lim > 500) {
      setFormError(
        isAr
          ? 'حد البطاقات المخصص يجب أن يكون رقمًا صحيحًا بين 1 و500.'
          : 'Custom card limit must be an integer between 1 and 500.',
      );
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setFormError(isAr ? 'أدخل سعرًا إجماليًا صالحًا.' : 'Enter a valid total price.');
      return;
    }
    if (!startDate || !endDate || endDate < startDate) {
      setFormError(
        isAr
          ? 'تاريخ النهاية يجب أن يكون مساويًا أو بعد تاريخ البداية.'
          : 'End date must be on or after start date.',
      );
      return;
    }
    setFormError(null);
    setConfirmOpen(true);
  };

  const handleConfirmAssignment = () => {
    if (!editingRow) return;
    onAssignCustomPlan({
      restaurantId: editingRow.subscription.restaurantId,
      nominalPlanCode: planCode,
      customCardLimit: Number(cardLimit),
      durationMonths,
      customTotalPriceEgp: Number(totalPrice),
      startDate,
      endDate,
      notes,
    });
    setConfirmOpen(false);
    setEditingRow(null);
  };

  return (
    <div className="space-y-6">
      {/* 1. Read-Only Global Plan Catalog */}
      <section className="overflow-hidden rounded-xl border border-[#b89024]/30 bg-white dark:border-[#D4AF37]/25 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#b89024]/25 px-4 py-3 dark:border-[#D4AF37]/20">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
              {isAr ? 'كتالوج الخطط العامة المعتمدة (جنيه مصري)' : 'Global Subscription Plans Catalog (EGP)'}
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {isAr
                ? 'أسعار للقراءة فقط — التخصيص الإداري لأي مطعم لا يغيّر هذه الخطط العامة أبدًا.'
                : 'Read-only global prices — per-restaurant customizations never alter this catalog.'}
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="border-b border-[#b89024]/20 bg-slate-50/80 text-slate-500 dark:border-[#D4AF37]/20 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'الخطة' : 'Plan'}</th>
                <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'البطاقات' : 'Cards'}</th>
                <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'شهر' : '1 mo'}</th>
                <th className="px-4 py-2.5 text-start font-medium">{isAr ? '3 شهور' : '3 mo'}</th>
                <th className="px-4 py-2.5 text-start font-medium">{isAr ? '6 شهور' : '6 mo'}</th>
                <th className="px-4 py-2.5 text-start font-medium">{isAr ? '12 شهر' : '12 mo'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#b89024]/15 dark:divide-[#D4AF37]/15">
              {globalCatalog.map((plan) => (
                <tr key={plan.code}>
                  <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-[#F5E9C6]">
                    {isAr ? plan.nameAr : plan.nameEn}
                  </td>
                  <td className="px-4 py-2.5 font-mono font-semibold tabular-nums">
                    {formatNumber(plan.baseCardLimit, language)}
                  </td>
                  {ALLOWED_DURATIONS.map((dur) => (
                    <td key={dur} className="px-4 py-2.5 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {plan.pricesEgp[dur] === null
                        ? '—'
                        : `${formatNumber(plan.pricesEgp[dur] as number, language)} ${isAr ? 'ج' : 'EGP'}`}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Restaurant Subscriptions List */}
      <section className="overflow-hidden rounded-xl border border-[#b89024]/30 bg-white dark:border-[#D4AF37]/25 dark:bg-slate-900">
        <div className="border-b border-[#b89024]/25 px-4 py-3 dark:border-[#D4AF37]/20">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
            {isAr
              ? `خطط المطاعم والتخصيص الإداري (${formatNumber(rows.length, language)})`
              : `Restaurant Plans & Custom Overrides (${formatNumber(rows.length, language)})`}
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1060px] text-start text-xs">
            <thead className="border-b border-[#b89024]/20 bg-slate-50/80 text-slate-500 dark:border-[#D4AF37]/20 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-3.5 py-2.5 text-start font-medium">{isAr ? 'المطعم / المالك' : 'Restaurant / Owner'}</th>
                <th className="px-3.5 py-2.5 text-start font-medium">{isAr ? 'الخطة الاسمية' : 'Nominal Plan'}</th>
                <th className="px-3.5 py-2.5 text-start font-medium">{isAr ? 'الأساسي / المخصص' : 'Base / Custom'}</th>
                <th className="px-3.5 py-2.5 text-start font-medium">{isAr ? 'مفعّلة / موقوفة (اشتراك/إداري)' : 'Active / Susp (Sub/Adm)'}</th>
                <th className="px-3.5 py-2.5 text-start font-medium">{isAr ? 'المدة / السعر' : 'Duration / Price'}</th>
                <th className="px-3.5 py-2.5 text-start font-medium">{isAr ? 'البداية / النهاية' : 'Start / End'}</th>
                <th className="px-3.5 py-2.5 text-start font-medium">{isAr ? 'الاشتراك / الخدمة' : 'Sub / Service'}</th>
                <th className="px-3.5 py-2.5 text-end font-medium">{isAr ? 'الإجراءات' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#b89024]/15 dark:divide-[#D4AF37]/15">
              {rows.map((row) => {
                const sub = row.subscription;
                const badge = expirationBadge(row.expirationStatus, isAr);
                return (
                  <tr key={sub.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/35">
                    <td className="px-3.5 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {sub.restaurantName}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">{sub.ownerName}</div>
                    </td>
                    <td className="px-3.5 py-3">
                      <div className="font-semibold text-[#8a680d] dark:text-[#E2C15A]">
                        {isAr ? row.globalPlan.nameAr : row.globalPlan.nameEn}
                      </div>
                      {row.isCustomized && (
                        <span className="mt-1 inline-flex items-center gap-1 rounded border border-[#b89024]/40 bg-[#D4AF37]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#8a680d] dark:text-[#E2C15A]">
                          <Sparkles className="h-3 w-3" />
                          {isAr ? 'تخصيص خاص' : 'Custom'}
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-3 font-mono tabular-nums">
                      <div className="text-slate-500">
                        {isAr ? 'أساسي:' : 'Base:'} {formatNumber(sub.baseCardLimit, language)}
                      </div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {isAr ? 'مخصص:' : 'Eff:'}{' '}
                        {row.isCustomized
                          ? formatNumber(sub.effectiveCardLimit, language)
                          : '—'}
                      </div>
                    </td>
                    <td className="px-3.5 py-3 font-mono tabular-nums">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                        {formatNumber(row.activeCardsCount, language)}
                      </span>
                      {' / '}
                      <span className="font-semibold text-amber-700 dark:text-amber-300">
                        {formatNumber(row.subscriptionSuspendedCardsCount, language)}
                      </span>
                      {' / '}
                      <span className="font-semibold text-red-700 dark:text-red-300">
                        {formatNumber(row.adminSuspendedCardsCount, language)}
                      </span>
                    </td>
                    <td className="px-3.5 py-3 font-mono tabular-nums">
                      <div>
                        {formatNumber(sub.durationMonths, language)} {isAr ? 'شهر' : 'mo'}
                      </div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {formatNumber(sub.totalPriceEgp, language)} {isAr ? 'جنيه' : 'EGP'}
                      </div>
                    </td>
                    <td className="px-3.5 py-3 tabular-nums text-slate-700 dark:text-slate-300">
                      <div>{formatDateOnly(sub.startDate, language)}</div>
                      <div className="text-[11px] text-slate-500">
                        {formatDateOnly(sub.endDate, language)}
                      </div>
                    </td>
                    <td className="px-3.5 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <StatusTag label={badge.label} tone={badge.tone} />
                        <StatusTag
                          label={
                            sub.serviceStatus === 'suspended'
                              ? isAr
                                ? 'الخدمة متوقفة'
                                : 'Menu off'
                              : sub.serviceStatus === 'grace_active'
                                ? isAr
                                  ? 'مستمرة (مهلة)'
                                  : 'Grace active'
                                : isAr
                                  ? 'الخدمة تعمل'
                                  : 'Menu active'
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
                    </td>
                    <td className="px-3.5 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setCardsModalRowId(sub.restaurantId)}
                          title={isAr ? 'محاكاة البطاقات' : 'Card simulation'}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#b89024]/30 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#D4AF37]/25 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          <span>{isAr ? 'البطاقات' : 'Cards'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={!canManage}
                          onClick={() => openCustomizeModal(row)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#D4AF37] px-2.5 py-1 text-[11px] font-semibold text-[#070709] hover:bg-[#E2C15A] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          <span>{isAr ? 'تخصيص' : 'Customize'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Custom Plan Modal */}
      <Modal
        open={Boolean(editingRow)}
        onClose={() => setEditingRow(null)}
        title={
          editingRow
            ? `${isAr ? 'تخصيص اشتراك' : 'Customize Plan'}: ${editingRow.subscription.restaurantName}`
            : ''
        }
        subtitle={
          isAr
            ? 'يُحفظ كتخصيص خاص بالمطعم ولا يغيّر أسعار الكتالوج العام.'
            : 'Saved as a restaurant-specific override; global plan prices stay unchanged.'
        }
        maxWidthClass="max-w-xl"
      >
        {editingRow && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                  {isAr ? 'الخطة الاسمية' : 'Nominal Plan'}
                </label>
                <select
                  value={planCode}
                  onChange={(e) => handlePlanChange(e.target.value as SubscriptionPlanCode)}
                  className="w-full rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs dark:border-[#D4AF37]/25 dark:bg-slate-800"
                >
                  {globalCatalog.map((p) => (
                    <option key={p.code} value={p.code}>
                      {isAr ? `${p.nameAr} (حد أساسي ${p.baseCardLimit})` : `${p.nameEn} (base ${p.baseCardLimit})`}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                  {isAr ? 'حد البطاقات المسموح به' : 'Allowed Card Limit'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={cardLimit}
                  onChange={(e) => setCardLimit(e.target.value)}
                  className="w-full rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs font-mono dark:border-[#D4AF37]/25 dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                  {isAr ? 'مدة الاشتراك (شهور)' : 'Duration (months)'}
                </label>
                <select
                  value={durationMonths}
                  onChange={(e) =>
                    handleDurationChange(Number(e.target.value) as SubscriptionDurationMonths)
                  }
                  className="w-full rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs dark:border-[#D4AF37]/25 dark:bg-slate-800"
                >
                  {ALLOWED_DURATIONS.map((dur) => (
                    <option key={dur} value={dur}>
                      {formatNumber(dur, language)} {isAr ? 'شهر' : 'mo'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                  {isAr ? 'السعر الإجمالي اليدوي (جنيه)' : 'Manual Total Price (EGP)'}
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={totalPrice}
                  onChange={(e) => setTotalPrice(e.target.value)}
                  className="w-full rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs font-mono dark:border-[#D4AF37]/25 dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                  {isAr ? 'تاريخ البداية' : 'Start Date'}
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs dark:border-[#D4AF37]/25 dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                  {isAr ? 'تاريخ النهاية' : 'End Date'}
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs dark:border-[#D4AF37]/25 dark:bg-slate-800"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                {isAr ? 'ملاحظات التخصيص الإداري' : 'Override Notes'}
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs dark:border-[#D4AF37]/25 dark:bg-slate-800"
              />
            </div>

            {previewImpact && (
              <div className="space-y-1 rounded-lg border border-[#b89024]/30 bg-amber-50/60 p-3 text-[11px] text-amber-950 dark:border-[#D4AF37]/25 dark:bg-amber-950/25 dark:text-amber-200">
                <div className="font-semibold">
                  {isAr ? 'معاينة أثر البطاقات (محاكاة):' : 'Card Impact Preview (Simulation):'}
                </div>
                {previewImpact.cardsToSuspendTables.length > 0 && (
                  <div>
                    {isAr
                      ? `سيتم إيقاف البطاقات ذات أرقام الطاولات الأعلى (دون حذف): ${previewImpact.cardsToSuspendTables.join(', ')}`
                      : `Will suspend highest table numbers (kept linked): ${previewImpact.cardsToSuspendTables.join(', ')}`}
                  </div>
                )}
                {previewImpact.cardsToReactivateTables.length > 0 && (
                  <div>
                    {isAr
                      ? `سيتم إعادة تفعيل البطاقات الموقوفة بسبب الاشتراك فقط (بالترتيب): ${previewImpact.cardsToReactivateTables.join(', ')}`
                      : `Will reactivate subscription-suspended tables only (ascending): ${previewImpact.cardsToReactivateTables.join(', ')}`}
                  </div>
                )}
                {previewImpact.cardsToSuspendTables.length === 0 &&
                  previewImpact.cardsToReactivateTables.length === 0 && (
                    <div>
                      {isAr ? 'لا يتطلب تغيير حالة أي بطاقة.' : 'No card status changes needed.'}
                    </div>
                  )}
                {previewImpact.adminSuspendedUntouchedTables.length > 0 && (
                  <div className="font-medium text-red-700 dark:text-red-300">
                    {isAr
                      ? `بطاقات موقوفة إداريًا لن تُمس مطلقًا: طاولة ${previewImpact.adminSuspendedUntouchedTables.join(', ')}`
                      : `Admin-suspended cards left untouched: table ${previewImpact.adminSuspendedUntouchedTables.join(', ')}`}
                  </div>
                )}
              </div>
            )}

            {formError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-[#b89024]/20 pt-3 dark:border-[#D4AF37]/20">
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="min-h-[38px] rounded-lg border border-[#b89024]/30 px-4 py-1.5 font-medium"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={validateAndRequestConfirm}
                className="min-h-[38px] rounded-lg bg-[#D4AF37] px-4 py-1.5 font-semibold text-[#070709] hover:bg-[#E2C15A]"
              >
                {isAr ? 'مراجعة وتأكيد التخصيص' : 'Review & Confirm'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirmation Dialog before committing custom assignment */}
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleConfirmAssignment}
        danger={false}
        title={isAr ? 'تأكيد اعتماد التخصيص الإداري' : 'Confirm Custom Plan Assignment'}
        description={
          isAr
            ? 'سيُطبّق هذا التخصيص على المطعم المحدد فقط (محاكاة محلية) مع إبقاء الكتالوج العام دون تغيير وتحديث حالات البطاقات وفق القواعد المعتمدة.'
            : 'This override applies only to the selected restaurant (mock simulation) without altering global plan prices.'
        }
        targetLabel={
          editingRow
            ? `${editingRow.subscription.restaurantName} · ${isAr ? getGlobalPlan(planCode).nameAr : getGlobalPlan(planCode).nameEn} · ${cardLimit} cards · ${durationMonths} mo · ${totalPrice} EGP`
            : undefined
        }
        confirmLabel={isAr ? 'اعتماد التخصيص' : 'Apply Override'}
      />

      {/* Card Simulation Modal */}
      <Modal
        open={Boolean(cardsModalRow)}
        onClose={() => setCardsModalRowId(null)}
        title={
          cardsModalRow
            ? `${isAr ? 'بطاقات المطعم (محاكاة)' : 'Restaurant Cards (Simulation)'}: ${cardsModalRow.subscription.restaurantName}`
            : ''
        }
        subtitle={
          isAr
            ? 'اختبر فصل الإيقاف الإداري عن إيقاف حد الاشتراك: الترقية تعيد فقط البطاقات الموقوفة بسبب الاشتراك.'
            : 'Verify separation of admin vs subscription suspension: upgrades only reactivate subscription-suspended cards.'
        }
        maxWidthClass="max-w-lg"
      >
        {cardsModalRow && (
          <div className="space-y-2 text-xs">
            {cardsModalRow.cards.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-[#b89024]/20 px-3 py-2 dark:border-[#D4AF37]/20"
              >
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {isAr ? `طاولة ${c.tableNumber}` : `Table ${c.tableNumber}`}
                  </span>
                  <span className="ms-2 font-mono text-[11px] text-slate-500">
                    {c.serialNumber}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <StatusTag
                    label={
                      c.status === 'active'
                        ? isAr
                          ? 'مفعّلة'
                          : 'Active'
                        : c.status === 'suspended_subscription'
                          ? isAr
                            ? 'موقوفة (اشتراك)'
                            : 'Susp (Sub)'
                          : isAr
                            ? 'موقوفة (إداري)'
                            : 'Susp (Admin)'
                    }
                    tone={
                      c.status === 'active'
                        ? 'success'
                        : c.status === 'suspended_subscription'
                          ? 'warning'
                          : 'danger'
                    }
                  />
                  {canManage && c.status !== 'suspended_subscription' && (
                    <button
                      type="button"
                      onClick={() =>
                        onToggleAdminCardSuspension(cardsModalRow.subscription.restaurantId, c.id)
                      }
                      className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[10px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <ShieldBan className="h-3 w-3" />
                      {c.status === 'suspended_admin'
                        ? isAr
                          ? 'فك الإيقاف الإداري'
                          : 'Clear admin stop'
                        : isAr
                          ? 'إيقاف إداري'
                          : 'Admin stop'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
