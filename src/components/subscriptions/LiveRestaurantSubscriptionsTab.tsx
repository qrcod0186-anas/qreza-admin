import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Gift,
  History,
  Receipt,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { Modal } from '@/src/components/Modal';
import type {
  CreateAdminGrantInput,
  RestaurantSubscriptionOverview,
  SubscriptionGrantType,
  SubscriptionPlanRecord,
  SubscriptionTableStatus,
} from '@/src/types/subscriptionIntegration';
import { formatDateTime, formatNumber } from '@/src/utils/formatters';

interface LiveRestaurantSubscriptionsTabProps {
  overviews: RestaurantSubscriptionOverview[];
  plans: SubscriptionPlanRecord[];
  tableStatuses: SubscriptionTableStatus[];
  language: 'ar' | 'en';
  busy: boolean;
  onCreateGrant: (input: CreateAdminGrantInput) => Promise<void>;
}

export function LiveRestaurantSubscriptionsTab({
  overviews,
  plans,
  tableStatuses,
  language,
  busy,
  onCreateGrant,
}: LiveRestaurantSubscriptionsTabProps) {
  const isAr = language === 'ar';
  const [search, setSearch] = useState('');
  const [selectedRestaurant, setSelectedRestaurant] =
    useState<RestaurantSubscriptionOverview | null>(null);
  const [grantTarget, setGrantTarget] = useState<RestaurantSubscriptionOverview | null>(null);

  const [grantType, setGrantType] = useState<SubscriptionGrantType>('admin_manual');
  const [grantPlanId, setGrantPlanId] = useState('');
  const [grantDurationMonths, setGrantDurationMonths] = useState('1');
  const [grantReason, setGrantReason] = useState('');
  const [confirmManualTransitional, setConfirmManualTransitional] = useState(false);
  const [grantError, setGrantError] = useState<string | null>(null);
  const [submittingGrant, setSubmittingGrant] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return overviews;
    return overviews.filter(
      (o) =>
        o.restaurant.restaurantName.toLowerCase().includes(q) ||
        o.restaurant.id.toLowerCase().includes(q) ||
        (o.currentSubscription?.planName ?? '').toLowerCase().includes(q) ||
        (o.currentSubscription?.status ?? '').toLowerCase().includes(q),
    );
  }, [overviews, search]);

  const relevantErrors = tableStatuses.filter(
    (s) =>
      !s.ok &&
      (s.table === 'restaurants' ||
        s.table === 'restaurant_subscriptions' ||
        s.table === 'restaurant_subscription_grants' ||
        s.table === 'subscription_payments'),
  );

  const openGrantModal = (overview: RestaurantSubscriptionOverview) => {
    setGrantTarget(overview);
    setGrantType('admin_manual');
    setGrantPlanId(overview.currentSubscription?.planId ?? '');
    setGrantDurationMonths('1');
    setGrantReason('');
    setConfirmManualTransitional(false);
    setGrantError(null);
  };

  const handleGrantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grantTarget) return;
    setGrantError(null);

    const reason = grantReason.trim();
    if (reason.length < 3) {
      setGrantError(
        isAr
          ? 'يرجى تسجيل سبب واضح للمنحة (3 أحرف على الأقل).'
          : 'Please enter a clear grant reason (at least 3 characters).',
      );
      return;
    }

    if (grantType === 'free_future' && grantTarget.hasFutureFreeGrant) {
      setGrantError(
        isAr
          ? 'استُهلكت المنحة المجانية المستقبلية لمرة واحدة لهذا المطعم مسبقًا.'
          : 'This restaurant has already used its one-time future free grant.',
      );
      return;
    }

    if (grantType === 'transitional' && !confirmManualTransitional) {
      setGrantError(
        isAr
          ? 'المنحة الانتقالية لا تُنفذ تلقائيًا. يرجى تأكيد التنفيذ اليدوي أولًا.'
          : 'Transitional grant requires explicit manual confirmation.',
      );
      return;
    }

    const durationMonths = Number(grantDurationMonths);

    setSubmittingGrant(true);
    try {
      await onCreateGrant({
        restaurantId: grantTarget.restaurant.id,
        grantType,
        reason,
        planId: grantPlanId || null,
        durationMonths:
          Number.isFinite(durationMonths) && durationMonths > 0 ? durationMonths : null,
        confirmManualTransitional:
          grantType === 'transitional' ? confirmManualTransitional : undefined,
      });
      setGrantTarget(null);
    } catch (err) {
      setGrantError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmittingGrant(false);
    }
  };

  const grantTypeLabel = (type: SubscriptionGrantType): string => {
    if (type === 'transitional') {
      return isAr ? 'منحة انتقالية (شهر مجاني عند الإطلاق)' : 'Transitional (launch month)';
    }
    if (type === 'free_future') {
      return isAr ? 'منحة مجانية مستقبلية (مرة واحدة)' : 'Future free (one-time)';
    }
    return isAr ? 'منحة إدارية' : 'Admin grant';
  };

  return (
    <div className="space-y-4">
      {/* Grant & Operational Isolation Rules */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#b89024]/35 bg-[#D4AF37]/5 px-4 py-3 text-xs text-slate-800 dark:border-[#D4AF37]/30 dark:bg-[#D4AF37]/10 dark:text-slate-200">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
        <div className="space-y-1">
          <p className="font-semibold">
            {isAr
              ? 'قواعد المنح والعزل الأمني:'
              : 'Grant Rules & Security Isolation:'}
          </p>
          <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
            {isAr
              ? 'المنحة الانتقالية (شهر مجاني عند الإطلاق) لا تُنفذ تلقائيًا ولا تستهلك المنحة المجانية المستقبلية التي تُمنح مرة واحدة فقط لكل restaurant_id. هذه الوحدة لا تقرأ فواتير المطعم أو الطلبات أو جلسات العملاء أو نداءات النادل أو نشاط الطاولات المباشر.'
              : 'Transitional 1-month grants are never auto-executed and never consume the one-time future free grant per restaurant_id. This module never accesses invoices, orders, customer sessions, waiter calls, or live table activity.'}
          </p>
        </div>
      </div>

      {relevantErrors.length > 0 && (
        <div className="space-y-2 rounded-xl border border-red-300/70 bg-red-50/90 p-3.5 text-xs text-red-900 dark:border-red-900/70 dark:bg-red-950/35 dark:text-red-200">
          {relevantErrors.map((err) => (
            <div key={err.table} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
              <div className="min-w-0">
                <span className="font-mono font-bold">{err.table}: </span>
                <span className="font-mono break-all">
                  {err.errorCode ? `[${err.errorCode}] ` : ''}
                  {err.error}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            isAr
              ? 'ابحث باسم المطعم أو المعرّف أو الخطة أو الحالة...'
              : 'Search by restaurant name, ID, plan, or status...'
          }
          className="w-full rounded-lg border border-[#b89024]/30 bg-white py-2.5 pe-3 ps-9 text-xs text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-[#D4AF37]/25 dark:bg-slate-900 dark:text-slate-100"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#b89024]/25 bg-white px-6 py-10 text-center text-sm text-slate-500 dark:border-[#D4AF37]/20 dark:bg-slate-900 dark:text-slate-400">
          {isAr
            ? 'لا توجد سجلات مطاعم أو اشتراكات مطابقة حاليًا.'
            : 'No matching restaurant subscription records found.'}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#b89024]/30 bg-white dark:border-[#D4AF37]/25 dark:bg-slate-900">
          <table className="min-w-full divide-y divide-[#b89024]/15 text-start text-xs dark:divide-[#D4AF37]/15">
            <thead className="bg-slate-50 text-[11px] font-semibold text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 text-start">{isAr ? 'المطعم' : 'Restaurant'}</th>
                <th className="px-4 py-3 text-start">
                  {isAr ? 'حالة الاعتماد' : 'Approval'}
                </th>
                <th className="px-4 py-3 text-start">{isAr ? 'الخطة الحالية' : 'Plan'}</th>
                <th className="px-4 py-3 text-start">
                  {isAr ? 'حالة الاشتراك' : 'Sub. Status'}
                </th>
                <th className="px-4 py-3 text-start">{isAr ? 'البداية / النهاية' : 'Dates'}</th>
                <th className="px-4 py-3 text-start">{isAr ? 'النوع' : 'Type'}</th>
                <th className="px-4 py-3 text-start">
                  {isAr ? 'المنح والمدفوعات' : 'Grants / Payments'}
                </th>
                <th className="px-4 py-3 text-end">{isAr ? 'إجراءات' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#b89024]/10 dark:divide-[#D4AF37]/10">
              {filtered.map((item) => {
                const sub = item.currentSubscription;
                return (
                  <tr
                    key={item.restaurant.id}
                    className="hover:bg-[#D4AF37]/5 dark:hover:bg-[#D4AF37]/5"
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900 dark:text-[#F5E9C6]">
                        {item.restaurant.restaurantName}
                      </p>
                      <p className="font-mono text-[10px] text-slate-400 break-all">
                        {item.restaurant.id}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        {item.restaurant.registrationStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-200">
                      {sub?.planName ?? '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-700 dark:text-slate-200">
                      {sub?.status ?? (isAr ? 'بلا اشتراك' : 'none')}
                    </td>
                    <td className="px-4 py-3 text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                      <div>
                        {isAr ? 'من:' : 'From:'}{' '}
                        {sub?.startsAt ? formatDateTime(sub.startsAt, language) : '—'}
                      </div>
                      <div>
                        {isAr ? 'إلى:' : 'To:'}{' '}
                        {sub?.endsAt ? formatDateTime(sub.endsAt, language) : '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {sub?.subscriptionType ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                      <div>
                        {isAr ? 'منح:' : 'Grants:'} {formatNumber(item.grants.length, language)}
                        {item.hasFutureFreeGrant && (
                          <span className="ms-1 text-amber-700 dark:text-amber-300">
                            ({isAr ? 'مجانية مستهلكة' : 'free used'})
                          </span>
                        )}
                      </div>
                      <div>
                        {isAr ? 'مدفوعات:' : 'Payments:'}{' '}
                        {formatNumber(item.payments.length, language)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-end">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedRestaurant(item)}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <History className="h-3.5 w-3.5" />
                          <span>{isAr ? 'السجلات' : 'Logs'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => openGrantModal(item)}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#D4AF37] px-2.5 py-1 text-[11px] font-semibold text-[#070709] hover:bg-[#E2C15A] disabled:opacity-50"
                        >
                          <Gift className="h-3.5 w-3.5" />
                          <span>{isAr ? 'منحة إدارية' : 'Grant'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Restaurant Details / Renewals / Payments / Grants Modal */}
      <Modal
        open={Boolean(selectedRestaurant)}
        onClose={() => setSelectedRestaurant(null)}
        title={selectedRestaurant?.restaurant.restaurantName ?? ''}
        subtitle={
          selectedRestaurant
            ? `${selectedRestaurant.restaurant.id} · ${selectedRestaurant.restaurant.registrationStatus}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {selectedRestaurant && (
          <div className="space-y-5 text-xs">
            {/* Grants Log */}
            <section className="space-y-2">
              <h4 className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-[#F5E9C6]">
                <Gift className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />
                <span>
                  {isAr
                    ? 'سجل المنح (restaurant_subscription_grants)'
                    : 'Grants Log (restaurant_subscription_grants)'}
                </span>
              </h4>
              {selectedRestaurant.grants.length === 0 ? (
                <p className="text-slate-500 dark:text-slate-400">
                  {isAr ? 'لا توجد منح مسجلة لهذا المطعم.' : 'No grants recorded.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedRestaurant.grants.map((g) => (
                    <div
                      key={g.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/70"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-[#F5E9C6]">
                          {grantTypeLabel(g.grantType)}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                          {g.createdAt ? formatDateTime(g.createdAt, language) : '—'}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-700 dark:text-slate-200">
                        {isAr ? 'السبب:' : 'Reason:'} {g.reason || '—'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Renewals Log */}
            <section className="space-y-2">
              <h4 className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-[#F5E9C6]">
                <History className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />
                <span>
                  {isAr
                    ? 'سجل التجديدات (من subscription_events)'
                    : 'Renewals Log (from subscription_events)'}
                </span>
              </h4>
              {selectedRestaurant.renewals.length === 0 ? (
                <p className="text-slate-500 dark:text-slate-400">
                  {isAr ? 'لا توجد أحداث تجديد مسجلة.' : 'No renewal events recorded.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedRestaurant.renewals.map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/70"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                          {ev.eventType}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                          {ev.createdAt ? formatDateTime(ev.createdAt, language) : '—'}
                        </span>
                      </div>
                      {ev.payload && (
                        <pre className="mt-1.5 overflow-x-auto rounded bg-white p-2 font-mono text-[10px] text-slate-700 dark:bg-slate-900 dark:text-slate-200">
                          {JSON.stringify(ev.payload, null, 2)}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Real Payments Log (Read-only) */}
            <section className="space-y-2">
              <h4 className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-[#F5E9C6]">
                <Receipt className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />
                <span>
                  {isAr
                    ? 'سجل المدفوعات الفعلية (subscription_payments — قراءة فقط)'
                    : 'Real Payments Log (subscription_payments — read-only)'}
                </span>
              </h4>
              {selectedRestaurant.payments.length === 0 ? (
                <p className="text-slate-500 dark:text-slate-400">
                  {isAr
                    ? 'لا توجد مدفوعات فعلية مسجلة في Supabase. لا يتم عرض مدفوعات وهمية أو غير معتمدة.'
                    : 'No real payments recorded in Supabase. No fake payments are shown.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedRestaurant.payments.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/70"
                    >
                      <div>
                        <p className="font-mono font-bold text-slate-900 tabular-nums dark:text-[#F5E9C6]">
                          {p.amount !== null
                            ? `${formatNumber(p.amount, language)} ${p.currency}`
                            : '—'}
                        </p>
                        <p className="font-mono text-[10px] text-slate-500">
                          {p.provider ?? '—'} · {p.reference ?? '—'}
                        </p>
                      </div>
                      <div className="text-end">
                        <span className="rounded border border-slate-300 px-2 py-0.5 font-mono text-[10px] dark:border-slate-600">
                          {p.status}
                        </span>
                        <p className="mt-1 font-mono text-[10px] text-slate-500 tabular-nums">
                          {p.paidAt
                            ? formatDateTime(p.paidAt, language)
                            : p.createdAt
                              ? formatDateTime(p.createdAt, language)
                              : '—'}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </Modal>

      {/* Create Admin Grant Modal */}
      <Modal
        open={Boolean(grantTarget)}
        onClose={() => !submittingGrant && setGrantTarget(null)}
        title={isAr ? 'إنشاء منحة إدارية' : 'Create Admin Grant'}
        subtitle={grantTarget?.restaurant.restaurantName}
        maxWidthClass="max-w-lg"
      >
        {grantTarget && (
          <form onSubmit={handleGrantSubmit} className="space-y-4">
            {grantError && (
              <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
                {grantError}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isAr ? 'نوع المنحة *' : 'Grant Type *'}
              </label>
              <select
                value={grantType}
                onChange={(e) => {
                  setGrantType(e.target.value as SubscriptionGrantType);
                  setConfirmManualTransitional(false);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="admin_manual">
                  {isAr ? 'منحة إدارية مخصصة (admin_manual)' : 'Admin manual grant'}
                </option>
                <option value="free_future" disabled={grantTarget.hasFutureFreeGrant}>
                  {isAr
                    ? grantTarget.hasFutureFreeGrant
                      ? 'منحة مجانية مستقبلية — مستهلكة بالفعل'
                      : 'منحة مجانية مستقبلية — مرة واحدة (free_future)'
                    : grantTarget.hasFutureFreeGrant
                      ? 'Future free grant — already consumed'
                      : 'Future free grant — once only (free_future)'}
                </option>
                <option value="transitional">
                  {isAr
                    ? 'منحة انتقالية يدوية — شهر مجاني (لا تستهلك المجانية المستقبلية)'
                    : 'Manual transitional grant — 1 month (preserves future free grant)'}
                </option>
              </select>
            </div>

            {grantType === 'transitional' && (
              <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
                <p>
                  {isAr
                    ? 'تنبيه: المنح الانتقالية لا تُنفذ تلقائيًا أبدًا، وتُمنح يدويًا فقط عند اعتماد الإطلاق. لن تستهلك هذه المنحة حق المطعم في المنحة المجانية المستقبلية.'
                    : 'Notice: Transitional grants are never executed automatically. Issuing this manually will NOT consume the restaurant’s one-time future free grant.'}
                </p>
                <label className="inline-flex cursor-pointer items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={confirmManualTransitional}
                    onChange={(e) => setConfirmManualTransitional(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#D4AF37]"
                  />
                  <span>
                    {isAr
                      ? 'أؤكد التنفيذ اليدوي للمنحة الانتقالية لهذا المطعم.'
                      : 'I confirm manual issuance of the transitional grant.'}
                  </span>
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {isAr ? 'الخطة (اختياري)' : 'Plan (optional)'}
                </label>
                <select
                  value={grantPlanId}
                  onChange={(e) => setGrantPlanId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="">{isAr ? 'بدون تحديد خطة' : 'No specific plan'}</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {(isAr ? p.nameAr || p.nameEn : p.nameEn || p.nameAr) || p.planCode || p.id}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {isAr ? 'المدة (بالأشهر)' : 'Duration (months)'}
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={grantDurationMonths}
                  onChange={(e) => setGrantDurationMonths(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isAr ? 'سبب المنحة * (إلزامي للتدقيق)' : 'Grant Reason * (required for audit)'}
              </label>
              <textarea
                rows={3}
                required
                value={grantReason}
                onChange={(e) => setGrantReason(e.target.value)}
                placeholder={
                  isAr
                    ? 'اكتب سبب منح الفترة المجانية أو الاستثناء الإداري...'
                    : 'Document why this grant is being issued...'
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <button
                type="button"
                disabled={submittingGrant}
                onClick={() => setGrantTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={submittingGrant}
                className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#070709] hover:bg-[#E2C15A] disabled:opacity-50"
              >
                {submittingGrant
                  ? isAr
                    ? 'جارٍ التسجيل...'
                    : 'Submitting...'
                  : isAr
                    ? 'تسجيل المنحة'
                    : 'Create Grant'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
