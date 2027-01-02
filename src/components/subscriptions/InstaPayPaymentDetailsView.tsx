import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  History,
  ReceiptText,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Modal } from '@/src/components/Modal';
import { StatusTag } from '@/src/components/StatusTag';
import type {
  InstaPayPaymentRequestPreview,
  InstaPayPaymentStatus,
} from '@/src/types/subscriptionPaymentReview';
import { validatePaymentRejectionReason } from '@/src/types/subscriptionPaymentReview';
import { formatDateTime, formatNumber } from '@/src/utils/formatters';
import type { ToneVariant } from '@/src/utils/statusHelpers';

interface InstaPayPaymentDetailsViewProps {
  request: InstaPayPaymentRequestPreview;
  duplicateRequests: InstaPayPaymentRequestPreview[];
  language: 'ar' | 'en';
  reviewerDisplayName: string;
  onBack: () => void;
  onConfirmPreview: (requestId: string) => void;
  onRejectPreview: (requestId: string, reason: string) => void;
}

export function getInstaPayStatusMeta(
  status: InstaPayPaymentStatus,
  isAr: boolean,
): { label: string; tone: ToneVariant } {
  switch (status) {
    case 'pending_review':
      return {
        label: isAr ? 'في انتظار المراجعة' : 'Pending Review',
        tone: 'warning',
      };
    case 'confirmed':
      return {
        label: isAr ? 'تم تأكيد الدفع' : 'Payment Confirmed',
        tone: 'success',
      };
    case 'rejected':
      return {
        label: isAr ? 'مرفوض' : 'Rejected',
        tone: 'danger',
      };
  }
}

export function InstaPayPaymentDetailsView({
  request,
  duplicateRequests,
  language,
  reviewerDisplayName,
  onBack,
  onConfirmPreview,
  onRejectPreview,
}: InstaPayPaymentDetailsViewProps) {
  const isAr = language === 'ar';
  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const statusMeta = getInstaPayStatusMeta(request.status, isAr);

  const [checks, setChecks] = useState({
    fundsReceived: false,
    amountMatched: false,
    referenceValid: false,
    referenceUnique: false,
  });

  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [explicitFundsVerified, setExplicitFundsVerified] = useState(false);

  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  const isPending = request.status === 'pending_review';
  const hasDuplicates = duplicateRequests.length > 0;
  const formattedAmount = `${formatNumber(request.expectedAmount, language)} ${request.currencyCode}`;

  const openConfirmModal = () => {
    setExplicitFundsVerified(false);
    setConfirmModalOpen(true);
  };

  const handleConfirmSubmit = () => {
    if (!explicitFundsVerified) return;
    onConfirmPreview(request.id);
    setConfirmModalOpen(false);
  };

  const openRejectModal = () => {
    setRejectionReason('');
    setRejectError(null);
    setRejectModalOpen(true);
  };

  const handleRejectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errCode = validatePaymentRejectionReason(rejectionReason);
    if (errCode === 'EMPTY') {
      setRejectError(
        isAr
          ? 'سبب الرفض إلزامي. لا يمكن إتمام الرفض دون توضيح السبب.'
          : 'Rejection reason is required.',
      );
      return;
    }
    if (errCode === 'TOO_SHORT') {
      setRejectError(
        isAr
          ? 'يرجى كتابة سبب رفض واضح (5 أحرف على الأقل).'
          : 'Please enter a clear reason (at least 5 characters).',
      );
      return;
    }
    onRejectPreview(request.id, rejectionReason.trim());
    setRejectModalOpen(false);
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header & Back Action */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/35 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-[#D4AF37]/10 dark:border-[#D4AF37]/25 dark:bg-slate-900 dark:text-[#E2C15A]"
          >
            <BackIcon className="h-4 w-4" />
            <span>{isAr ? 'العودة للطلبات' : 'Back to List'}</span>
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900 sm:text-xl dark:text-[#F5E9C6]">
                {isAr ? 'تفاصيل طلب الدفع' : 'Payment Request Details'}
              </h2>
              <span className="rounded border border-amber-400/70 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200">
                {isAr ? 'معاينة واجهة فقط' : 'UI Preview Only'}
              </span>
            </div>
            <p className="mt-0.5 font-mono text-xs text-slate-500 break-all dark:text-slate-400" dir="ltr">
              {request.referenceNumber}
            </p>
          </div>
        </div>
        <div className="self-start sm:self-auto">
          <StatusTag label={statusMeta.label} tone={statusMeta.tone} />
        </div>
      </div>

      {/* Anti-fraud notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/80 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/35 dark:text-amber-200">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <p className="leading-relaxed">
          {isAr
            ? 'تنبيه أمني: إدخال رقم عملية InstaPay أو إرفاق لقطة شاشة لا يُعد دليلًا على الدفع. يجب التحقق فعليًا من وصول المبلغ داخل حساب استقبال InstaPay الخاص بـ QREZA خارج النظام قبل أي تأكيد. القرارات هنا محلية للمعاينة فقط ولا تُحفظ في Supabase.'
            : 'Security notice: Submitting an InstaPay reference or screenshot is NOT proof of payment. Verify actual funds received in QREZA’s InstaPay account externally before confirming. Actions here are UI-only preview.'}
        </p>
      </div>

      {hasDuplicates && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-300/80 bg-red-50/95 px-4 py-3 text-xs text-red-900 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          <div>
            <p className="font-bold">
              {isAr
                ? 'تحذير: رقم عملية InstaPay متطابق مع طلب آخر!'
                : 'Warning: Duplicate InstaPay reference detected!'}
            </p>
            <p className="mt-0.5">
              {isAr
                ? `نفس رقم العملية (${request.instapayReference}) مستخدم أيضًا في: `
                : `Same reference (${request.instapayReference}) is also used in: `}
              <span className="font-mono font-semibold" dir="ltr">
                {duplicateRequests.map((d) => d.referenceNumber).join(', ')}
              </span>
            </p>
          </div>
        </div>
      )}

      {/* 4 Structured Information Groups */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* 1. Restaurant Info */}
        <section className="rounded-xl border border-[#b89024]/30 bg-white p-4 dark:border-[#D4AF37]/25 dark:bg-slate-900">
          <div className="mb-3 flex items-center gap-2 border-b border-[#b89024]/15 pb-2.5 dark:border-[#D4AF37]/15">
            <Building2 className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F5E9C6]">
              {isAr ? '1. بيانات المطعم' : '1. Restaurant Information'}
            </h3>
          </div>
          <dl className="space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">
                {isAr ? 'اسم المطعم' : 'Restaurant Name'}
              </dt>
              <dd className="font-semibold text-slate-900 dark:text-slate-100">
                {request.restaurantName}
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">
                {isAr ? 'معرّف المطعم' : 'Restaurant ID'}
              </dt>
              <dd className="font-mono text-[11px] text-slate-700 break-all dark:text-slate-300" dir="ltr">
                {request.restaurantId}
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">
                {isAr ? 'بيانات الحساب المرتبطة' : 'Linked Account Info'}
              </dt>
              <dd className="text-slate-700 dark:text-slate-300">
                {request.accountLabel || (isAr ? 'غير متوفرة' : 'Unavailable')}
              </dd>
            </div>
          </dl>
        </section>

        {/* 2. Subscription Info */}
        <section className="rounded-xl border border-[#b89024]/30 bg-white p-4 dark:border-[#D4AF37]/25 dark:bg-slate-900">
          <div className="mb-3 flex items-center gap-2 border-b border-[#b89024]/15 pb-2.5 dark:border-[#D4AF37]/15">
            <CreditCard className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F5E9C6]">
              {isAr ? '2. بيانات الاشتراك' : '2. Subscription Information'}
            </h3>
          </div>
          <dl className="space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">
                {isAr ? 'اسم الخطة' : 'Plan Name'}
              </dt>
              <dd className="font-semibold text-slate-900 dark:text-slate-100">
                {request.planName}
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">
                {isAr ? 'المبلغ المطلوب والعملة' : 'Expected Amount'}
              </dt>
              <dd className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-[#F5E9C6]">
                {formattedAmount}
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">
                {isAr ? 'مدة الاشتراك' : 'Duration'}
              </dt>
              <dd className="font-medium text-slate-800 dark:text-slate-200">
                {isAr ? request.durationLabelAr : request.durationLabelEn}
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">
                {isAr ? 'تاريخ إرسال الطلب' : 'Submitted At'}
              </dt>
              <dd className="tabular-nums text-slate-700 dark:text-slate-300">
                {formatDateTime(request.submittedAt, language)}
              </dd>
            </div>
          </dl>
        </section>

        {/* 3. Transfer Info */}
        <section className="rounded-xl border border-[#b89024]/30 bg-white p-4 dark:border-[#D4AF37]/25 dark:bg-slate-900">
          <div className="mb-3 flex items-center gap-2 border-b border-[#b89024]/15 pb-2.5 dark:border-[#D4AF37]/15">
            <ReceiptText className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F5E9C6]">
              {isAr ? '3. بيانات التحويل (InstaPay)' : '3. InstaPay Transfer Details'}
            </h3>
          </div>
          <dl className="space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">
                {isAr ? 'رقم عملية InstaPay' : 'InstaPay Reference'}
              </dt>
              <dd
                dir="ltr"
                className="rounded border border-[#b89024]/30 bg-slate-50 px-2 py-0.5 font-mono text-xs font-bold text-slate-900 break-all dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-[#F5E9C6]"
              >
                {request.instapayReference}
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">
                {isAr ? 'المبلغ المتوقع' : 'Expected Amount'}
              </dt>
              <dd className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {formattedAmount}
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">
                {isAr ? 'رقم الطلب المرجعي' : 'Request Reference'}
              </dt>
              <dd className="font-mono text-[11px] text-slate-700 break-all dark:text-slate-300" dir="ltr">
                {request.referenceNumber}
              </dd>
            </div>
          </dl>
        </section>

        {/* 4. Review Status Info */}
        <section className="rounded-xl border border-[#b89024]/30 bg-white p-4 dark:border-[#D4AF37]/25 dark:bg-slate-900">
          <div className="mb-3 flex items-center gap-2 border-b border-[#b89024]/15 pb-2.5 dark:border-[#D4AF37]/15">
            <ClipboardCheck className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F5E9C6]">
              {isAr ? '4. بيانات المراجعة' : '4. Review Information'}
            </h3>
          </div>
          <dl className="space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">
                {isAr ? 'حالة المراجعة' : 'Review Status'}
              </dt>
              <dd>
                <StatusTag label={statusMeta.label} tone={statusMeta.tone} />
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">
                {isAr ? 'المسؤول المراجع' : 'Reviewed By'}
              </dt>
              <dd className="font-medium text-slate-800 dark:text-slate-200">
                {request.reviewerName || (isAr ? 'لم تتم المراجعة بعد' : 'Not reviewed yet')}
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">
                {isAr ? 'تاريخ المراجعة' : 'Reviewed At'}
              </dt>
              <dd className="tabular-nums text-slate-700 dark:text-slate-300">
                {request.reviewedAt
                  ? formatDateTime(request.reviewedAt, language)
                  : '—'}
              </dd>
            </div>
            {request.rejectionReason && (
              <div className="rounded-lg border border-red-200 bg-red-50/80 p-2.5 text-red-900 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-200">
                <p className="font-semibold">{isAr ? 'سبب الرفض:' : 'Rejection Reason:'}</p>
                <p className="mt-1 leading-relaxed">{request.rejectionReason}</p>
              </div>
            )}
          </dl>
        </section>
      </div>

      {/* Verification Checklist + Clear Decision Buttons */}
      <section className="rounded-xl border border-[#b89024]/30 bg-white p-4 sm:p-5 dark:border-[#D4AF37]/25 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F5E9C6]">
            {isAr
              ? 'قائمة التحقق اليدوي قبل اتخاذ القرار'
              : 'Manual Verification Checklist'}
          </h3>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {isAr
            ? 'تحقق خارج النظام من حساب استقبال InstaPay الخاص بـ QREZA قبل تأكيد أو رفض الطلب:'
            : 'Verify externally in QREZA’s InstaPay receiving account before deciding:'}
        </p>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {[
            {
              key: 'fundsReceived' as const,
              label: isAr
                ? 'وصلت الأموال فعليًا إلى حساب QREZA'
                : 'Funds actually received in QREZA account',
            },
            {
              key: 'amountMatched' as const,
              label: isAr
                ? `المبلغ المحوّل يطابق المطلوب (${formattedAmount})`
                : `Amount matches expected (${formattedAmount})`,
            },
            {
              key: 'referenceValid' as const,
              label: isAr
                ? 'رقم عملية InstaPay صحيح ومطابق لكشف الحساب'
                : 'InstaPay reference verified against statement',
            },
            {
              key: 'referenceUnique' as const,
              label: isAr
                ? 'رقم العملية غير مستخدم في أي طلب اشتراك آخر'
                : 'Reference not reused in another request',
            },
          ].map((item) => (
            <label
              key={item.key}
              className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs transition-colors ${
                checks[item.key]
                  ? 'border-emerald-300 bg-emerald-50/70 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/35 dark:text-emerald-200'
                  : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-200'
              }`}
            >
              <input
                type="checkbox"
                disabled={!isPending}
                checked={checks[item.key]}
                onChange={(e) =>
                  setChecks((prev) => ({ ...prev, [item.key]: e.target.checked }))
                }
                className="h-4 w-4 shrink-0 rounded accent-emerald-600 disabled:opacity-50"
              />
              <span>{item.label}</span>
            </label>
          ))}
        </div>

        {/* Distinct Confirm / Reject Controls */}
        <div className="mt-4 flex flex-col gap-2.5 border-t border-[#b89024]/15 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#D4AF37]/15">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isPending
              ? isAr
                ? 'معاينة فقط: لن يؤدي أي زر إلى تعديل قاعدة البيانات أو تفعيل اشتراك فعلي.'
                : 'Preview only: no button modifies Supabase or activates a subscription.'
              : isAr
                ? 'تم تسجيل قرار المعاينة لهذا الطلب مسبقًا (يمكنك إعادة ضبط المعاينة من الصفحة الرئيسية).'
                : 'A preview decision has already been recorded for this item.'}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              disabled={!isPending}
              onClick={openRejectModal}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-red-300 bg-red-50 px-5 py-2 text-xs font-bold text-red-700 transition-colors hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-[40px] dark:border-red-800 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950/80"
            >
              <XCircle className="h-4 w-4" />
              <span>{isAr ? 'رفض الطلب' : 'Reject Request'}</span>
            </button>
            <button
              type="button"
              disabled={!isPending}
              onClick={openConfirmModal}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-[40px]"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{isAr ? 'تأكيد الدفع' : 'Confirm Payment'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Audit History Timeline */}
      <section className="rounded-xl border border-[#b89024]/30 bg-white p-4 sm:p-5 dark:border-[#D4AF37]/25 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2">
          <History className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F5E9C6]">
            {isAr ? 'سجل المراجعات والتدقيق' : 'Review Audit Log'}
          </h3>
        </div>
        <div className="space-y-3">
          {request.auditHistory.map((entry) => {
            const meta = getInstaPayStatusMeta(entry.decision, isAr);
            return (
              <div
                key={entry.id}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/60"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StatusTag label={meta.label} tone={meta.tone} />
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {formatDateTime(entry.reviewedAt, language)}
                  </span>
                </div>
                <p className="mt-2 text-slate-700 dark:text-slate-200">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isAr ? 'المسؤول: ' : 'Reviewer: '}
                  </span>
                  <span className="font-semibold">
                    {entry.reviewedBy ?? (isAr ? 'النظام / بانتظار المراجعة' : 'System / Pending')}
                  </span>
                </p>
                {entry.rejectionReason && (
                  <p className="mt-1 text-red-700 dark:text-red-300">
                    <span className="font-semibold">{isAr ? 'سبب الرفض: ' : 'Reason: '}</span>
                    {entry.rejectionReason}
                  </p>
                )}
                {entry.note && (
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {entry.note}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Final Confirmation Modal */}
      <Modal
        open={confirmModalOpen}
        onClose={() => setConfirmModalOpen(false)}
        title={isAr ? 'مراجعة نهائية قبل تأكيد الدفع' : 'Final Payment Confirmation'}
        subtitle={
          isAr
            ? 'معاينة واجهة فقط — لن يُفعّل أي اشتراك ولن تُرسل بيانات إلى Supabase.'
            : 'UI preview only — no subscription is activated and nothing is sent to Supabase.'
        }
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4 text-xs">
          <dl className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-400">
                {isAr ? 'المطعم' : 'Restaurant'}
              </dt>
              <dd className="font-bold text-slate-900 dark:text-slate-100">
                {request.restaurantName}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-400">
                {isAr ? 'الخطة' : 'Plan'}
              </dt>
              <dd className="font-semibold text-slate-900 dark:text-slate-100">
                {request.planName}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-400">
                {isAr ? 'المبلغ' : 'Amount'}
              </dt>
              <dd className="font-mono text-sm font-bold text-emerald-800 tabular-nums dark:text-emerald-300">
                {formattedAmount}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-400">
                {isAr ? 'رقم العملية' : 'InstaPay Ref.'}
              </dt>
              <dd className="font-mono font-bold text-slate-900 dark:text-slate-100" dir="ltr">
                {request.instapayReference}
              </dd>
            </div>
          </dl>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50/80 p-3 text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
            <input
              type="checkbox"
              checked={explicitFundsVerified}
              onChange={(e) => setExplicitFundsVerified(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded accent-emerald-600"
            />
            <span className="leading-relaxed font-medium">
              {isAr
                ? `أقرّ أنا (${reviewerDisplayName}) بأنني تحققت بنفسي من وصول المبلغ فعليًا إلى حساب InstaPay الخاص بـ QREZA ومطابقة رقم العملية والمبلغ، وعدم استخدامه في طلب آخر.`
                : `I (${reviewerDisplayName}) confirm I manually verified actual funds received in QREZA's InstaPay account and checked amount and reference uniqueness.`}
            </span>
          </label>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setConfirmModalOpen(false)}
              className="min-h-[40px] rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={!explicitFundsVerified}
              onClick={handleConfirmSubmit}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{isAr ? 'تأكيد الدفع (معاينة)' : 'Confirm (Preview)'}</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Rejection Modal (Reason mandatory) */}
      <Modal
        open={rejectModalOpen}
        onClose={() => setRejectModalOpen(false)}
        title={isAr ? 'رفض طلب الدفع' : 'Reject Payment Request'}
        subtitle={`${request.restaurantName} · ${request.referenceNumber}`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleRejectSubmit} className="space-y-4">
          {rejectError && (
            <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
              {rejectError}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {isAr ? 'سبب الرفض * (إلزامي)' : 'Rejection Reason * (required)'}
            </label>
            <textarea
              rows={4}
              value={rejectionReason}
              onChange={(e) => {
                setRejectionReason(e.target.value);
                if (rejectError) setRejectError(null);
              }}
              placeholder={
                isAr
                  ? 'مثال: لم يصل المبلغ إلى حساب InstaPay، أو المبلغ غير مطابق، أو رقم العملية مكرر...'
                  : 'Explain why this request is rejected...'
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-red-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {isAr
                ? 'لا يمكن إتمام الرفض دون توثيق السبب في سجل المراجعات.'
                : 'Cannot complete rejection without recording a reason.'}
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setRejectModalOpen(false)}
              className="min-h-[40px] rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
            >
              <XCircle className="h-4 w-4" />
              <span>{isAr ? 'تأكيد الرفض (معاينة)' : 'Confirm Rejection (Preview)'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
