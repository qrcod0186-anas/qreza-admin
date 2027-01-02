import { useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  Power,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Modal } from '@/src/components/Modal';
import {
  buildFeaturesObject,
  formatDurationLabel,
  PLAN_CODE_PATTERN,
} from '@/src/services/subscriptionIntegrationService';
import type {
  SubscriptionBillingIntervalUnit,
  SubscriptionPlanRecord,
  SubscriptionTableStatus,
  UpsertSubscriptionPlanInput,
} from '@/src/types/subscriptionIntegration';
import { formatDateTime, formatNumber } from '@/src/utils/formatters';

interface LiveSubscriptionPlansTabProps {
  plans: SubscriptionPlanRecord[];
  tableStatus?: SubscriptionTableStatus;
  language: 'ar' | 'en';
  busy: boolean;
  onCreatePlan: (input: UpsertSubscriptionPlanInput) => Promise<void>;
  onUpdatePlan: (input: UpsertSubscriptionPlanInput) => Promise<void>;
  onToggleActive: (plan: SubscriptionPlanRecord, nextActive: boolean) => Promise<void>;
  onToggleVisibility: (plan: SubscriptionPlanRecord, nextPublic: boolean) => Promise<void>;
}

interface PlanFormState {
  planCode: string;
  nameAr: string;
  nameEn: string;
  description: string;
  priceAmount: string;
  currencyCode: string;
  billingIntervalCount: string;
  billingIntervalUnit: SubscriptionBillingIntervalUnit;
  featureItems: string[];
  newFeatureInput: string;
  limitsText: string;
  isActive: boolean;
  isPublic: boolean;
}

const EMPTY_FORM: PlanFormState = {
  planCode: '',
  nameAr: '',
  nameEn: '',
  description: '',
  priceAmount: '',
  currencyCode: 'USD',
  billingIntervalCount: '1',
  billingIntervalUnit: 'month',
  featureItems: [],
  newFeatureInput: '',
  limitsText: '{}',
  isActive: true,
  isPublic: true,
};

function toFormState(plan: SubscriptionPlanRecord): PlanFormState {
  return {
    planCode: plan.planCode,
    nameAr: plan.nameAr,
    nameEn: plan.nameEn ?? '',
    description: plan.description,
    priceAmount: plan.priceAmount !== null ? String(plan.priceAmount) : '',
    currencyCode: plan.currencyCode ?? '',
    billingIntervalCount: String(plan.billingIntervalCount),
    billingIntervalUnit: plan.billingIntervalUnit,
    featureItems: [...plan.featureItems],
    newFeatureInput: '',
    limitsText: JSON.stringify(plan.limits ?? {}, null, 2),
    isActive: plan.isActive,
    isPublic: plan.isPublic,
  };
}

export function LiveSubscriptionPlansTab({
  plans,
  tableStatus,
  language,
  busy,
  onCreatePlan,
  onUpdatePlan,
  onToggleActive,
  onToggleVisibility,
}: LiveSubscriptionPlansTabProps) {
  const isAr = language === 'ar';
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlanRecord | null>(null);
  const [form, setForm] = useState<PlanFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const openCreateModal = () => {
    setEditingPlan(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (plan: SubscriptionPlanRecord) => {
    setEditingPlan(plan);
    setForm(toFormState(plan));
    setFormError(null);
    setModalOpen(true);
  };

  const handleAddFeature = () => {
    const trimmed = form.newFeatureInput.trim();
    if (!trimmed) return;
    setForm((f) => ({
      ...f,
      featureItems: [...f.featureItems, trimmed],
      newFeatureInput: '',
    }));
  };

  const handleUpdateFeature = (index: number, value: string) => {
    setForm((f) => ({
      ...f,
      featureItems: f.featureItems.map((item, i) => (i === index ? value : item)),
    }));
  };

  const handleRemoveFeature = (index: number) => {
    setForm((f) => ({
      ...f,
      featureItems: f.featureItems.filter((_, i) => i !== index),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const planCode = form.planCode.trim();
    if (!editingPlan) {
      if (!planCode) {
        setFormError(
          isAr ? 'رمز الخطة (plan_code) مطلوب عند الإنشاء.' : 'plan_code is required.',
        );
        return;
      }
      if (!PLAN_CODE_PATTERN.test(planCode)) {
        setFormError(
          isAr
            ? 'رمز الخطة يقبل أحرفًا إنجليزية صغيرة (a-z) وأرقامًا (0-9) وشرطة (-) وشرطة سفلية (_) فقط.'
            : 'plan_code may only contain lowercase letters, digits, hyphens, and underscores.',
        );
        return;
      }
    }

    const nameAr = form.nameAr.trim();
    if (!nameAr) {
      setFormError(
        isAr ? 'اسم الخطة بالعربية (name_ar) مطلوب.' : 'Arabic plan name (name_ar) is required.',
      );
      return;
    }

    let priceAmount: number | null = null;
    const priceRaw = form.priceAmount.trim();
    if (priceRaw !== '') {
      const parsedPrice = Number(priceRaw);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        setFormError(
          isAr
            ? 'السعر (price_amount) يجب أن يكون رقمًا غير سالب (0 أو أكبر).'
            : 'Price (price_amount) must be a non-negative number.',
        );
        return;
      }
      priceAmount = parsedPrice;
    }

    const currencyCode = form.currencyCode.trim().toUpperCase();
    if (priceAmount !== null && !currencyCode) {
      setFormError(
        isAr
          ? 'رمز العملة (currency_code) مطلوب عند تحديد السعر.'
          : 'Currency code (currency_code) is required when price_amount is set.',
      );
      return;
    }

    const billingIntervalCount = Number(form.billingIntervalCount);
    if (!Number.isInteger(billingIntervalCount) || billingIntervalCount <= 0) {
      setFormError(
        isAr
          ? 'عدد مدة الاشتراك (billing_interval_count) يجب أن يكون عددًا صحيحًا أكبر من صفر.'
          : 'Duration count (billing_interval_count) must be an integer greater than zero.',
      );
      return;
    }

    let limits: Record<string, unknown> = {};
    const limitsRaw = form.limitsText.trim();
    if (limitsRaw) {
      try {
        const parsed = JSON.parse(limitsRaw) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          setFormError(
            isAr
              ? 'حقل الحدود (limits) يجب أن يكون كائن JSON (Object) وليس مصفوفة أو قيمة بدائية.'
              : 'Limits must be a valid JSON object, not an array or primitive value.',
          );
          return;
        }
        limits = parsed as Record<string, unknown>;
      } catch {
        setFormError(
          isAr ? 'صيغة JSON في حقل الحدود غير صالحة.' : 'Invalid JSON in limits field.',
        );
        return;
      }
    }

    const pendingNewFeature = form.newFeatureInput.trim();
    const combinedItems = pendingNewFeature
      ? [...form.featureItems, pendingNewFeature]
      : form.featureItems;

    // Always store features as a JSON Object (e.g. { "items": [...] }), never a raw JSON array.
    const features = buildFeaturesObject(combinedItems, editingPlan?.features);

    const payload: UpsertSubscriptionPlanInput = {
      id: editingPlan?.id,
      planCode: editingPlan ? editingPlan.planCode : planCode,
      nameAr,
      nameEn: form.nameEn.trim() || null,
      description: form.description.trim() || null,
      priceAmount,
      currencyCode: currencyCode || null,
      billingIntervalUnit: form.billingIntervalUnit,
      billingIntervalCount,
      features,
      limits,
      isActive: form.isActive,
      isPublic: form.isPublic,
    };

    setSubmitting(true);
    try {
      if (editingPlan) {
        await onUpdatePlan(payload);
      } else {
        await onCreatePlan(payload);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const previewFeaturesObject = buildFeaturesObject(
    form.newFeatureInput.trim()
      ? [...form.featureItems, form.newFeatureInput.trim()]
      : form.featureItems,
    editingPlan?.features,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-[#b89024]/30 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#D4AF37]/25 dark:bg-slate-900">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F5E9C6]">
            {isAr ? 'خطط الاشتراك (subscription_plans)' : 'Subscription Plans (subscription_plans)'}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {isAr
              ? 'إدارة الأسماء العربية والإنجليزية والأسعار والعملات والمدد والمميزات والحدود مباشرة في جدول Supabase المعتمد.'
              : 'Manage Arabic/English names, pricing, currency, billing intervals, features, and limits directly in Supabase.'}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          disabled={busy}
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#070709] hover:bg-[#E2C15A] disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          <span>{isAr ? 'إنشاء خطة جديدة' : 'Create Plan'}</span>
        </button>
      </div>

      {tableStatus && !tableStatus.ok && (
        <div className="rounded-xl border border-red-300/70 bg-red-50/90 p-4 text-xs text-red-900 dark:border-red-900/70 dark:bg-red-950/35 dark:text-red-200">
          <p className="font-semibold">
            {isAr
              ? 'تعذر قراءة جدول subscription_plans من Supabase:'
              : 'Failed to read subscription_plans from Supabase:'}
          </p>
          <p className="mt-1 font-mono break-all">
            {tableStatus.errorCode ? `[${tableStatus.errorCode}] ` : ''}
            {tableStatus.error}
          </p>
        </div>
      )}

      {(!tableStatus || tableStatus.ok) && plans.length === 0 ? (
        <div className="rounded-xl border border-[#b89024]/25 bg-white px-6 py-10 text-center text-sm text-slate-500 dark:border-[#D4AF37]/20 dark:bg-slate-900 dark:text-slate-400">
          {isAr
            ? 'لا توجد خطط مسجلة في جدول subscription_plans حاليًا.'
            : 'No plans found in subscription_plans yet.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {plans.map((plan) => (
            <div
              key={plan.id || plan.planCode}
              className="flex flex-col justify-between rounded-xl border border-[#b89024]/30 bg-white p-4 dark:border-[#D4AF37]/25 dark:bg-slate-900"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-base font-bold text-slate-900 dark:text-[#F5E9C6]">
                      {plan.nameAr || '—'}
                    </h4>
                    {plan.nameEn && (
                      <p className="text-xs font-medium text-slate-600 dark:text-slate-300" dir="ltr">
                        {plan.nameEn}
                      </p>
                    )}
                    <p className="mt-1 inline-flex rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300" dir="ltr">
                      {plan.planCode || '—'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                        plan.isActive
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {plan.isActive ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <XCircle className="h-3 w-3" />
                      )}
                      {plan.isActive
                        ? isAr
                          ? 'مفعلة'
                          : 'Active'
                        : isAr
                          ? 'معطلة'
                          : 'Inactive'}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                        plan.isPublic
                          ? 'border-[#b89024]/40 bg-[#D4AF37]/10 text-[#9f7b16] dark:border-[#D4AF37]/40 dark:text-[#E2C15A]'
                          : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {plan.isPublic ? (
                        <Eye className="h-3 w-3" />
                      ) : (
                        <EyeOff className="h-3 w-3" />
                      )}
                      {plan.isPublic
                        ? isAr
                          ? 'ظاهرة للمطاعم'
                          : 'Public'
                        : isAr
                          ? 'مخفية'
                          : 'Hidden'}
                    </span>
                  </div>
                </div>

                {plan.description && (
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {plan.description}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2.5 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/70">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">
                      {isAr ? 'السعر والعملة' : 'Price & Currency'}
                    </span>
                    <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-[#F5E9C6]">
                      {plan.priceAmount !== null
                        ? `${formatNumber(plan.priceAmount, language)} ${plan.currencyCode ?? ''}`.trim()
                        : isAr
                          ? 'غير محدد'
                          : 'Not set'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">
                      {isAr ? 'مدة الاشتراك' : 'Billing Interval'}
                    </span>
                    <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums dark:text-[#F5E9C6]">
                      {formatDurationLabel(
                        plan.billingIntervalCount,
                        plan.billingIntervalUnit,
                        language,
                      )}
                    </p>
                    <p className="font-mono text-[10px] text-slate-400" dir="ltr">
                      {plan.billingIntervalCount} / {plan.billingIntervalUnit}
                    </p>
                  </div>
                </div>

                {plan.featureItems.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {isAr ? 'المميزات:' : 'Features:'}
                    </p>
                    <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-200">
                      {plan.featureItems.map((feat, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D4AF37]" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {Object.keys(plan.limits).length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {isAr ? 'الحدود (limits):' : 'Limits:'}
                    </p>
                    <pre
                      dir="ltr"
                      className="overflow-x-auto rounded-lg bg-slate-100 p-2 font-mono text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      {JSON.stringify(plan.limits, null, 2)}
                    </pre>
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#b89024]/15 pt-3 dark:border-[#D4AF37]/15">
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {plan.updatedAt
                    ? formatDateTime(plan.updatedAt, language)
                    : plan.createdAt
                      ? formatDateTime(plan.createdAt, language)
                      : '—'}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => openEditModal(plan)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#b89024]/35 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-[#D4AF37]/10 disabled:opacity-50 dark:border-[#D4AF37]/30 dark:text-[#E2C15A]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>{isAr ? 'تعديل' : 'Edit'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onToggleVisibility(plan, !plan.isPublic)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {plan.isPublic ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {plan.isPublic
                        ? isAr
                          ? 'إخفاء'
                          : 'Hide'
                        : isAr
                          ? 'إظهار'
                          : 'Show'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onToggleActive(plan, !plan.isActive)}
                    className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium disabled:opacity-50 ${
                      plan.isActive
                        ? 'border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300'
                        : 'border-emerald-300 text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                    <span>
                      {plan.isActive
                        ? isAr
                          ? 'تعطيل'
                          : 'Deactivate'
                        : isAr
                          ? 'تفعيل'
                          : 'Activate'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => !submitting && setModalOpen(false)}
        title={
          editingPlan
            ? isAr
              ? 'تعديل خطة الاشتراك'
              : 'Edit Subscription Plan'
            : isAr
              ? 'إنشاء خطة اشتراك جديدة'
              : 'Create Subscription Plan'
        }
        subtitle={
          isAr
            ? 'تُحفظ البيانات مباشرة بالأعمدة الفعلية لجدول public.subscription_plans في Supabase.'
            : 'Saved directly using confirmed public.subscription_plans columns in Supabase.'
        }
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800 break-words dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
              {formError}
            </div>
          )}

          {/* plan_code */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {isAr ? 'رمز الخطة (plan_code) *' : 'Plan Code (plan_code) *'}
            </label>
            <input
              type="text"
              dir="ltr"
              required={!editingPlan}
              readOnly={Boolean(editingPlan)}
              disabled={Boolean(editingPlan)}
              value={form.planCode}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  planCode: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''),
                }))
              }
              placeholder="pro_monthly"
              className={`w-full rounded-lg border px-3 py-2 font-mono text-sm focus:border-[#D4AF37] focus:outline-none ${
                editingPlan
                  ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400'
                  : 'border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
              }`}
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {editingPlan
                ? isAr
                  ? 'رمز الخطة فريد ولا يمكن تغييره بعد الإنشاء (للقراءة فقط).'
                  : 'plan_code is immutable after creation (read-only).'
                : isAr
                  ? 'أحرف إنجليزية صغيرة وأرقام وشرطة (-) وشرطة سفلية (_) فقط.'
                  : 'Lowercase letters, digits, hyphens (-), and underscores (_) only.'}
            </p>
          </div>

          {/* Arabic & English names */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isAr ? 'الاسم بالعربية (name_ar) *' : 'Arabic Name (name_ar) *'}
              </label>
              <input
                type="text"
                required
                dir="rtl"
                value={form.nameAr}
                onChange={(e) => setForm((f) => ({ ...f, nameAr: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isAr ? 'الاسم بالإنجليزية (name_en — اختياري)' : 'English Name (name_en — optional)'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={form.nameEn}
                onChange={(e) => setForm((f) => ({ ...f, nameEn: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {isAr ? 'الوصف (description)' : 'Description (description)'}
            </label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {/* Price & Currency */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isAr ? 'السعر (price_amount — اختياري)' : 'Price (price_amount — optional)'}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.priceAmount}
                onChange={(e) => setForm((f) => ({ ...f, priceAmount: e.target.value }))}
                placeholder="0.00"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isAr ? 'رمز العملة (currency_code)' : 'Currency Code (currency_code)'}
                {form.priceAmount.trim() !== '' ? ' *' : ''}
              </label>
              <div className="relative">
                <input
                  type="text"
                  dir="ltr"
                  maxLength={10}
                  required={form.priceAmount.trim() !== ''}
                  value={form.currencyCode}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, currencyCode: e.target.value.toUpperCase() }))
                  }
                  placeholder="USD"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                {form.currencyCode.trim() && (
                  <span className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-200">
                    {form.currencyCode.trim().toUpperCase()}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Billing Interval */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isAr
                  ? 'عدد المدة (billing_interval_count) *'
                  : 'Interval Count (billing_interval_count) *'}
              </label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={form.billingIntervalCount}
                onChange={(e) =>
                  setForm((f) => ({ ...f, billingIntervalCount: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isAr
                  ? 'وحدة المدة (billing_interval_unit) *'
                  : 'Interval Unit (billing_interval_unit) *'}
              </label>
              <select
                value={form.billingIntervalUnit}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    billingIntervalUnit: e.target.value as SubscriptionBillingIntervalUnit,
                  }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="day">{isAr ? 'يوم (day)' : 'Day (day)'}</option>
                <option value="month">{isAr ? 'شهر (month)' : 'Month (month)'}</option>
                <option value="year">{isAr ? 'سنة (year)' : 'Year (year)'}</option>
              </select>
            </div>
          </div>

          {/* Features interactive editor (stored as JSON Object { items: [...] }) */}
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isAr
                  ? 'المميزات (features — تُحفظ كـ JSON Object)'
                  : 'Features (stored as JSON object)'}
              </label>
              <span className="font-mono text-[10px] text-slate-500" dir="ltr">
                {'{ "items": [...] }'}
              </span>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={form.newFeatureInput}
                onChange={(e) => setForm((f) => ({ ...f, newFeatureInput: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddFeature();
                  }
                }}
                placeholder={isAr ? 'أضف ميزة جديدة...' : 'Add a feature...'}
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleAddFeature}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#D4AF37] px-3 py-2 text-xs font-semibold text-[#070709] hover:bg-[#E2C15A]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isAr ? 'إضافة' : 'Add'}</span>
              </button>
            </div>

            {form.featureItems.length > 0 && (
              <div className="space-y-1.5">
                {form.featureItems.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={item}
                      onChange={(e) => handleUpdateFeature(idx, e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveFeature(idx)}
                      aria-label={isAr ? 'حذف الميزة' : 'Remove feature'}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <pre
              dir="ltr"
              className="max-h-24 overflow-auto rounded border border-slate-200 bg-white p-2 font-mono text-[10px] text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
            >
              {JSON.stringify(previewFeaturesObject, null, 2)}
            </pre>
          </div>

          {/* Limits JSON Object */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {isAr ? 'الحدود (limits — كائن JSON Object)' : 'Limits (JSON Object)'}
            </label>
            <textarea
              rows={3}
              dir="ltr"
              value={form.limitsText}
              onChange={(e) => setForm((f) => ({ ...f, limitsText: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {/* Active & Public toggles */}
          <div className="flex flex-wrap gap-5 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
                className="h-4 w-4 rounded border-slate-300 accent-[#D4AF37]"
              />
              <span>{isAr ? 'خطة مفعّلة (is_active)' : 'Active (is_active)'}</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.isPublic}
                onChange={(e) => setForm((f) => ({ ...f, isPublic: e.target.checked }))}
                className="h-4 w-4 rounded border-slate-300 accent-[#D4AF37]"
              />
              <span>
                {isAr ? 'ظاهرة للمطاعم (is_public)' : 'Visible to restaurants (is_public)'}
              </span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#070709] hover:bg-[#E2C15A] disabled:opacity-50"
            >
              {submitting
                ? isAr
                  ? 'جارٍ الحفظ...'
                  : 'Saving...'
                : editingPlan
                  ? isAr
                    ? 'حفظ التعديلات'
                    : 'Save Changes'
                  : isAr
                    ? 'إنشاء الخطة'
                    : 'Create Plan'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
