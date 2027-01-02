import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Lock,
  RotateCcw,
  Search,
  Wallet,
  XCircle,
} from 'lucide-react';
import { StatCard } from '@/src/components/StatCard';
import { StatusTag } from '@/src/components/StatusTag';
import {
  getInstaPayStatusMeta,
  InstaPayPaymentDetailsView,
} from '@/src/components/subscriptions/InstaPayPaymentDetailsView';
import { createInstaPayDesignPreview } from '@/src/data/instaPayDesignPreview';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import type {
  InstaPayPaymentFilterState,
  InstaPayPaymentRequestPreview,
  InstaPayPaymentStatus,
} from '@/src/types/subscriptionPaymentReview';
import {
  computePaymentSummary,
  filterPaymentRequests,
  findDuplicateInstaPayReferences,
  formatConfirmedTotalsText,
} from '@/src/types/subscriptionPaymentReview';
import { formatDateTime, formatNumber } from '@/src/utils/formatters';

const DEFAULT_FILTERS: InstaPayPaymentFilterState = {
  search: '',
  status: 'all',
  dateFrom: '',
  dateTo: '',
};

export function SubscriptionPaymentsPage() {
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const { currentAdmin, hasPermission } = useCurrentAdmin();
  const { pushToast } = useToast();

  // Strictly reuse existing subscriptions.manage permission — never infer from restaurants.manage.
  const canManageSubscriptions = hasPermission('subscriptions.manage');

  const [showPreviewData, setShowPreviewData] = useState(true);
  const [requests, setRequests] = useState<InstaPayPaymentRequestPreview[]>(() =>
    createInstaPayDesignPreview(),
  );
  const [filters, setFilters] = useState<InstaPayPaymentFilterState>(DEFAULT_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const reviewerDisplayName = currentAdmin?.fullName || (isAr ? 'مسؤول النظام' : 'Admin');

  const activeDataset = useMemo(
    () => (showPreviewData ? requests : []),
    [requests, showPreviewData],
  );

  const summary = useMemo(() => computePaymentSummary(activeDataset), [activeDataset]);

  const filteredRequests = useMemo(
    () => filterPaymentRequests(activeDataset, filters),
    [activeDataset, filters],
  );

  const selectedRequest = useMemo(
    () => activeDataset.find((r) => r.id === selectedId) ?? null,
    [activeDataset, selectedId],
  );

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
            ? 'قسم مدفوعات الاشتراكات متاح فقط للمسؤول المخوّل بصلاحية subscriptions.manage المستقلة.'
            : 'Subscription Payments is restricted to administrators holding subscriptions.manage.'}
        </p>
      </div>
    );
  }

  const handleResetPreview = () => {
    setRequests(createInstaPayDesignPreview());
    setSelectedId(null);
    setFilters(DEFAULT_FILTERS);
    pushToast({
      variant: 'info',
      title: isAr ? 'تمت إعادة ضبط معاينة التصميم.' : 'Design preview reset.',
    });
  };

  const handleConfirmPreview = (requestId: string) => {
    const nowIso = new Date().toISOString();
    setRequests((prev) =>
      prev.map((item) => {
        if (item.id !== requestId) return item;
        return {
          ...item,
          status: 'confirmed',
          reviewerName: reviewerDisplayName,
          reviewedAt: nowIso,
          rejectionReason: null,
          auditHistory: [
            ...item.auditHistory,
            {
              id: `aud-${Date.now()}`,
              decision: 'confirmed',
              reviewedBy: reviewerDisplayName,
              reviewedAt: nowIso,
              rejectionReason: null,
              verifiedFundsManually: true,
              note: isAr
                ? 'قرار معاينة واجهة فقط (لم يُحفظ في Supabase ولم يُفعّل أي اشتراك).'
                : 'UI-only preview decision (not saved to Supabase).',
            },
          ],
        };
      }),
    );
    pushToast({
      variant: 'success',
      title: isAr
        ? 'تم تسجيل تأكيد الدفع في المعاينة فقط (غير محفوظ في قاعدة البيانات).'
        : 'Payment confirmation simulated in preview only.',
    });
  };

  const handleRejectPreview = (requestId: string, reason: string) => {
    const nowIso = new Date().toISOString();
    setRequests((prev) =>
      prev.map((item) => {
        if (item.id !== requestId) return item;
        return {
          ...item,
          status: 'rejected',
          reviewerName: reviewerDisplayName,
          reviewedAt: nowIso,
          rejectionReason: reason,
          auditHistory: [
            ...item.auditHistory,
            {
              id: `aud-${Date.now()}`,
              decision: 'rejected',
              reviewedBy: reviewerDisplayName,
              reviewedAt: nowIso,
              rejectionReason: reason,
              verifiedFundsManually: false,
              note: isAr
                ? 'قرار رفض معاينة واجهة فقط (لم يُحفظ في Supabase).'
                : 'UI-only preview rejection (not saved to Supabase).',
            },
          ],
        };
      }),
    );
    pushToast({
      variant: 'info',
      title: isAr
        ? 'تم تسجيل الرفض مع السبب في المعاينة فقط.'
        : 'Rejection with reason recorded in preview only.',
    });
  };

  if (selectedRequest) {
    return (
      <InstaPayPaymentDetailsView
        request={selectedRequest}
        duplicateRequests={findDuplicateInstaPayReferences(activeDataset, selectedRequest)}
        language={language}
        reviewerDisplayName={reviewerDisplayName}
        onBack={() => setSelectedId(null)}
        onConfirmPreview={handleConfirmPreview}
        onRejectPreview={handleRejectPreview}
      />
    );
  }

  const hasActiveFilters =
    Boolean(filters.search.trim()) ||
    filters.status !== 'all' ||
    Boolean(filters.dateFrom) ||
    Boolean(filters.dateTo);

  const confirmedTotalDisplay = formatConfirmedTotalsText(
    summary.confirmedTotalsByCurrency,
    isAr ? '0' : '0',
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">
            {isAr ? 'مدفوعات الاشتراكات' : 'Subscription Payments'}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isAr
              ? 'مراجعة وتأكيد تحويلات اشتراكات المطاعم عبر InstaPay بعد التحقق اليدوي من وصول الأموال.'
              : 'Review and verify restaurant InstaPay transfers manually before confirming.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setShowPreviewData((v) => !v);
              setSelectedId(null);
            }}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/35 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-[#D4AF37]/10 dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-[#E2C15A]"
          >
            {showPreviewData ? (
              <EyeOff className="h-3.5 w-3.5" />
            ) : (
              <Eye className="h-3.5 w-3.5" />
            )}
            <span>
              {showPreviewData
                ? isAr
                  ? 'عرض الحالة الفارغة'
                  : 'Show Empty State'
                : isAr
                  ? 'عرض معاينة تصميمية'
                  : 'Show Design Preview'}
            </span>
          </button>
          {showPreviewData && (
            <button
              type="button"
              onClick={handleResetPreview}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{isAr ? 'إعادة ضبط المعاينة' : 'Reset'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Explicit UI-only banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/80 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/35 dark:text-amber-200">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <div className="space-y-0.5 leading-relaxed">
          <p className="font-bold">
            {isAr
              ? 'مرحلة تصميم الواجهة فقط (UI Preview) — غير متصل بقاعدة بيانات Supabase'
              : 'UI Design Phase Only — Not Connected to Supabase'}
          </p>
          <p className="text-[11px]">
            {isAr
              ? 'الطلبات المعروضة أدناه نماذج معاينة تصميمية فقط وليست مدفوعات أو طلبات حقيقية. لا يُحفظ أي قرار في قاعدة البيانات ولا يُفعّل أي اشتراك.'
              : 'Items shown below are synthetic design preview records only — nothing is persisted or activated.'}
          </p>
        </div>
      </div>

      {/* 4 Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
        <StatCard
          label={isAr ? 'طلبات تنتظر المراجعة' : 'Pending Review'}
          value={formatNumber(summary.pendingCount, language)}
          icon={<Clock className="h-4 w-4 text-amber-600 dark:text-[#E2C15A]" />}
          onClick={() => setFilters((f) => ({ ...f, status: 'pending_review' }))}
        />
        <StatCard
          label={isAr ? 'مدفوعات تم تأكيدها' : 'Confirmed Payments'}
          value={formatNumber(summary.confirmedCount, language)}
          icon={<CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />}
          onClick={() => setFilters((f) => ({ ...f, status: 'confirmed' }))}
        />
        <StatCard
          label={isAr ? 'طلبات مرفوضة' : 'Rejected Requests'}
          value={formatNumber(summary.rejectedCount, language)}
          icon={<XCircle className="h-4 w-4 text-red-600 dark:text-red-400" />}
          onClick={() => setFilters((f) => ({ ...f, status: 'rejected' }))}
        />
        <StatCard
          label={isAr ? 'إجمالي المبالغ المؤكدة' : 'Confirmed Total'}
          value={confirmedTotalDisplay}
          subtext={isAr ? 'من قرارات المعاينة المؤكدة' : 'From confirmed items'}
          icon={<Wallet className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />}
        />
      </div>

      {/* Search & Filters */}
      <div className="rounded-xl border border-[#b89024]/30 bg-white p-3.5 sm:p-4 dark:border-[#D4AF37]/25 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
              placeholder={
                isAr
                  ? 'ابحث باسم المطعم أو رقم الطلب أو رقم العملية...'
                  : 'Search restaurant, request ref, or InstaPay ref...'
              }
              className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white py-2 pe-3 ps-9 text-xs text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={filters.status}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  status: e.target.value as InstaPayPaymentStatus | 'all',
                }))
              }
              aria-label={isAr ? 'تصفية حسب الحالة' : 'Filter by status'}
              className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="all">{isAr ? 'جميع الحالات' : 'All Statuses'}</option>
              <option value="pending_review">
                {isAr ? 'في انتظار المراجعة' : 'Pending Review'}
              </option>
              <option value="confirmed">
                {isAr ? 'تم تأكيد الدفع' : 'Payment Confirmed'}
              </option>
              <option value="rejected">{isAr ? 'مرفوض' : 'Rejected'}</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2 md:col-span-4">
            <input
              type="date"
              value={filters.dateFrom}
              onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
              aria-label={isAr ? 'من تاريخ' : 'Date from'}
              className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <input
              type="date"
              value={filters.dateTo}
              onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
              aria-label={isAr ? 'إلى تاريخ' : 'Date to'}
              className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>

        {hasActiveFilters && (
          <div className="mt-2.5 flex justify-end">
            <button
              type="button"
              onClick={() => setFilters(DEFAULT_FILTERS)}
              className="text-xs font-medium text-[#9f7b16] hover:underline dark:text-[#E2C15A]"
            >
              {isAr ? 'مسح الفلاتر' : 'Clear filters'}
            </button>
          </div>
        )}
      </div>

      {/* Empty State vs Responsive Cards/Table */}
      {filteredRequests.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-[#b89024]/25 bg-white px-6 py-12 text-center dark:border-[#D4AF37]/20 dark:bg-slate-900">
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#b89024]/25 bg-slate-100 text-[#9f7b16] dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-[#E2C15A]">
            <Banknote className="h-5 w-5" />
          </div>
          <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-[#F5E9C6]">
            {showPreviewData
              ? isAr
                ? 'لا توجد طلبات مطابقة لمعايير البحث'
                : 'No requests match the current filters'
              : isAr
                ? 'لا توجد طلبات دفع مسجّلة حاليًا'
                : 'No payment requests recorded yet'}
          </h3>
          <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            {showPreviewData
              ? isAr
                ? 'جرّب تعديل كلمات البحث أو الفلاتر لعرض طلبات المعاينة.'
                : 'Try adjusting your search or filter criteria.'
              : isAr
                ? 'هذه الصفحة في مرحلة تصميم الواجهة فقط ولم يتم ربطها بعد بطلبات الدفع الحقيقية في Supabase.'
                : 'This screen is in UI-design mode and is not yet linked to live Supabase payment requests.'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Cards (Android-first) */}
          <div className="space-y-3 lg:hidden">
            {filteredRequests.map((req) => {
              const meta = getInstaPayStatusMeta(req.status, isAr);
              const dupCount = findDuplicateInstaPayReferences(activeDataset, req).length;
              return (
                <button
                  key={req.id}
                  type="button"
                  onClick={() => setSelectedId(req.id)}
                  className="block w-full rounded-xl border border-[#b89024]/30 bg-white p-4 text-start transition-colors hover:border-[#b89024]/70 hover:bg-[#D4AF37]/5 active:scale-[0.99] dark:border-[#D4AF37]/25 dark:bg-slate-900"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-[#F5E9C6]">
                        {req.restaurantName}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {req.planName} · {isAr ? req.durationLabelAr : req.durationLabelEn}
                      </p>
                    </div>
                    <StatusTag label={meta.label} tone={meta.tone} />
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-800/70">
                    <div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isAr ? 'المبلغ المطلوب' : 'Amount'}
                      </span>
                      <p className="font-mono font-bold text-slate-900 tabular-nums dark:text-[#F5E9C6]">
                        {formatNumber(req.expectedAmount, language)} {req.currencyCode}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isAr ? 'رقم الطلب المرجعي' : 'Request Ref.'}
                      </span>
                      <p className="truncate font-mono text-[11px] text-slate-700 dark:text-slate-200" dir="ltr">
                        {req.referenceNumber}
                      </p>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-slate-600 dark:text-slate-300" dir="ltr">
                      InstaPay: {req.instapayReference}
                    </span>
                    <span className="text-slate-400 tabular-nums">
                      {formatDateTime(req.submittedAt, language)}
                    </span>
                  </div>

                  {dupCount > 0 && (
                    <div className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {isAr
                          ? 'تحذير: رقم العملية مكرر مع طلب آخر'
                          : 'Warning: duplicate transaction ref'}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-xl border border-[#b89024]/30 bg-white lg:block dark:border-[#D4AF37]/25 dark:bg-slate-900">
            <table className="min-w-full divide-y divide-[#b89024]/15 text-start text-xs dark:divide-[#D4AF37]/15">
              <thead className="bg-slate-50 text-[11px] font-semibold text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 text-start">{isAr ? 'المطعم' : 'Restaurant'}</th>
                  <th className="px-4 py-3 text-start">
                    {isAr ? 'الخطة والمدة' : 'Plan & Duration'}
                  </th>
                  <th className="px-4 py-3 text-start">
                    {isAr ? 'المبلغ والعملة' : 'Amount'}
                  </th>
                  <th className="px-4 py-3 text-start">
                    {isAr ? 'رقم الطلب المرجعي' : 'Request Ref.'}
                  </th>
                  <th className="px-4 py-3 text-start">
                    {isAr ? 'رقم عملية InstaPay' : 'InstaPay Ref.'}
                  </th>
                  <th className="px-4 py-3 text-start">
                    {isAr ? 'تاريخ الإرسال' : 'Submitted At'}
                  </th>
                  <th className="px-4 py-3 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                  <th className="px-4 py-3 text-end">{isAr ? 'إجراء' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#b89024]/10 dark:divide-[#D4AF37]/10">
                {filteredRequests.map((req) => {
                  const meta = getInstaPayStatusMeta(req.status, isAr);
                  const dupCount = findDuplicateInstaPayReferences(activeDataset, req).length;
                  return (
                    <tr
                      key={req.id}
                      onClick={() => setSelectedId(req.id)}
                      className="cursor-pointer transition-colors hover:bg-[#D4AF37]/5"
                    >
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900 dark:text-[#F5E9C6]">
                            {req.restaurantName}
                          </span>
                          <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
                            {isAr ? 'معاينة' : 'Preview'}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-200">
                        <div>{req.planName}</div>
                        <div className="text-[11px] text-slate-400">
                          {isAr ? req.durationLabelAr : req.durationLabelEn}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-slate-900 tabular-nums dark:text-[#F5E9C6]">
                        {formatNumber(req.expectedAmount, language)} {req.currencyCode}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-700 dark:text-slate-300" dir="ltr">
                        {req.referenceNumber}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200" dir="ltr">
                            {req.instapayReference}
                          </span>
                          {dupCount > 0 && (
                            <AlertTriangle
                              className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400"
                              aria-label={isAr ? 'رقم عملية مكرر' : 'Duplicate reference'}
                            />
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {formatDateTime(req.submittedAt, language)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusTag label={meta.label} tone={meta.tone} />
                      </td>
                      <td className="px-4 py-3 text-end">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedId(req.id);
                          }}
                          className="inline-flex min-h-[34px] items-center rounded-lg border border-[#b89024]/35 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-[#D4AF37]/10 dark:border-[#D4AF37]/30 dark:text-[#E2C15A]"
                        >
                          {isAr ? 'مراجعة' : 'Review'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
