import { useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  Power,
  XCircle,
} from 'lucide-react';
import { Modal } from '@/src/components/Modal';
import type {
  SubscriptionDurationUnit,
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
  onToggleVisibility: (plan: SubscriptionPlanRecord, nextVisible: boolean) => Promise<void>;
}

interface PlanFormState {
  name: string;
  description: string;
  price: string;
  currency: string;
  durationValue: string;
  durationUnit: SubscriptionDurationUnit;
  featuresText: string;
  limitsText: string;
  isActive: boolean;
  isVisibleToRestaurants: boolean;
}

const EMPTY_FORM: PlanFormState = {
  name: '',
  description: '',
  price: '',
  currency: 'USD',
  durationValue: '1',
  durationUnit: 'months',
  featuresText: '',
  limitsText: '{}',
  isActive: true,
  isVisibleToRestaurants: true,
};

function toFormState(plan: SubscriptionPlanRecord): PlanFormState {
  return {
    name: plan.name,
    description: plan.description,
    price: plan.price !== null ? String(plan.price) : '',
    currency: plan.currency || 'USD',
    durationValue: plan.durationValue !== null ? String(plan.durationValue) : '1',
    durationUnit: plan.durationUnit,
    featuresText: plan.features.join('\n'),
    limitsText: JSON.stringify(plan.limits ?? {}, null, 2),
    isActive: plan.isActive,
    isVisibleToRestaurants: plan.isVisibleToRestaurants,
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const name = form.name.trim();
    if (!name) {
      setFormError(isAr ? 'اسم الخطة مطلوب.' : 'Plan name is required.');
      return;
    }

    const price = Number(form.price);
    if (form.price.trim() === '' || !Number.isFinite(price) || price < 0) {
      setFormError(
        isAr ? 'يرجى إدخال سعر رقمي صالح (0 أو أكبر).' : 'Please enter a valid non-negative price.',
      );
      return;
    }

    const currency = form.currency.trim().toUpperCase();
    if (!currency) {
      setFormError(isAr ? 'رمز العملة مطلوب.' : 'Currency code is required.');
      return;
    }

    const durationValue = Number(form.durationValue);
    if (!Number.isFinite(durationValue) || durationValue <= 0) {
      setFormError(
        isAr ? 'مدة الاشتراك يجب أن تكون رقمًا أكبر من صفر.' : 'Duration must be greater than zero.',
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
              ? 'حقل الحدود يجب أن يكون كائن JSON صالحًا مثل {"max_cards": 20}.'
              : 'Limits must be a valid JSON object, e.g. {"max_cards": 20}.',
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

    const features = form.featuresText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const payload: UpsertSubscriptionPlanInput = {
      id: editingPlan?.id,
      name,
      description: form.description.trim(),
      price,
      currency,
      durationValue,
      durationUnit: form.durationUnit,
      features,
      limits,
      isActive: form.isActive,
      isVisibleToRestaurants: form.isVisibleToRestaurants,
      existingRaw: editingPlan?.raw,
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

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-[#b89024]/30 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#D4AF37]/25 dark:bg-slate-900">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F5E9C6]">
            {isAr ? 'خطط الاشتراك (subscription_plans)' : 'Subscription Plans (subscription_plans)'}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {isAr
              ? 'الأسعار والمدد والمزايا والحدود قابلة للتحرير بالكامل ومربوطة مباشرة بجدول Supabase.'
              : 'Prices, durations, features, and limits are fully editable directly against Supabase.'}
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
              key={plan.id || plan.name}
              className="flex flex-col justify-between rounded-xl border border-[#b89024]/30 bg-white p-4 dark:border-[#D4AF37]/25 dark:bg-slate-900"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-base font-bold text-slate-900 dark:text-[#F5E9C6]">
                      {plan.name || '—'}
                    </h4>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-400 break-all">
                      {plan.id || '—'}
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
                        plan.isVisibleToRestaurants
                          ? 'border-[#b89024]/40 bg-[#D4AF37]/10 text-[#9f7b16] dark:border-[#D4AF37]/40 dark:text-[#E2C15A]'
                          : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {plan.isVisibleToRestaurants ? (
                        <Eye className="h-3 w-3" />
                      ) : (
                        <EyeOff className="h-3 w-3" />
                      )}
                      {plan.isVisibleToRestaurants
                        ? isAr
                          ? 'ظاهرة للمطاعم'
                          : 'Visible'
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
                      {plan.price !== null
                        ? `${formatNumber(plan.price, language)} ${plan.currency}`
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">
                      {isAr ? 'مدة الاشتراك' : 'Duration'}
                    </span>
                    <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-[#F5E9C6]">
                      {plan.durationLabel}
                    </p>
                  </div>
                </div>

                {plan.features.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {isAr ? 'المزايا:' : 'Features:'}
                    </p>
                    <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-200">
                      {plan.features.map((feat, idx) => (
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
                      {isAr ? 'الحدود:' : 'Limits:'}
                    </p>
                    <pre className="overflow-x-auto rounded-lg bg-slate-100 p-2 font-mono text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-200">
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
                    onClick={() => void onToggleVisibility(plan, !plan.isVisibleToRestaurants)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {plan.isVisibleToRestaurants ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {plan.isVisibleToRestaurants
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
            ? 'جميع الحقول تُحفظ مباشرة في جدول subscription_plans في Supabase دون قيم ثابتة.'
            : 'Saved directly to subscription_plans in Supabase with no hardcoded defaults.'
        }
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
              {formError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {isAr ? 'اسم الخطة *' : 'Plan Name *'}
            </label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {isAr ? 'الوصف' : 'Description'}
            </label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isAr ? 'السعر *' : 'Price *'}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={form.price}
                onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isAr ? 'العملة *' : 'Currency *'}
              </label>
              <input
                type="text"
                required
                maxLength={10}
                value={form.currency}
                onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))}
                placeholder="USD"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isAr ? 'مدة الاشتراك *' : 'Duration Value *'}
              </label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={form.durationValue}
                onChange={(e) => setForm((f) => ({ ...f, durationValue: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isAr ? 'وحدة المدة *' : 'Duration Unit *'}
              </label>
              <select
                value={form.durationUnit}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    durationUnit: e.target.value as SubscriptionDurationUnit,
                  }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="days">{isAr ? 'أيام (days)' : 'Days'}</option>
                <option value="months">{isAr ? 'أشهر (months)' : 'Months'}</option>
                <option value="years">{isAr ? 'سنوات (years)' : 'Years'}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {isAr ? 'المزايا (سطر لكل ميزة)' : 'Features (one per line)'}
            </label>
            <textarea
              rows={3}
              value={form.featuresText}
              onChange={(e) => setForm((f) => ({ ...f, featuresText: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {isAr ? 'الحدود (JSON)' : 'Limits (JSON Object)'}
            </label>
            <textarea
              rows={3}
              dir="ltr"
              value={form.limitsText}
              onChange={(e) => setForm((f) => ({ ...f, limitsText: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-wrap gap-5 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
                className="h-4 w-4 rounded border-slate-300 accent-[#D4AF37]"
              />
              <span>{isAr ? 'خطة مفعّلة' : 'Plan active'}</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.isVisibleToRestaurants}
                onChange={(e) =>
                  setForm((f) => ({ ...f, isVisibleToRestaurants: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 accent-[#D4AF37]"
              />
              <span>{isAr ? 'ظاهرة للمطاعم' : 'Visible to restaurants'}</span>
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
