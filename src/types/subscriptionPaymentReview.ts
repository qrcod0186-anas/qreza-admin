export type InstaPayPaymentStatus = 'pending_review' | 'confirmed' | 'rejected';

export interface InstaPayReviewAuditEntry {
  id: string;
  decision: InstaPayPaymentStatus;
  reviewedBy: string | null;
  reviewedAt: string;
  rejectionReason: string | null;
  verifiedFundsManually: boolean;
  note?: string | null;
}

export interface InstaPayPaymentRequestPreview {
  id: string;
  /** Reference number of the subscription payment request */
  referenceNumber: string;
  restaurantId: string;
  restaurantName: string;
  /** Optional account info linked to the request when available */
  accountLabel?: string | null;
  planName: string;
  expectedAmount: number;
  currencyCode: string;
  durationLabelAr: string;
  durationLabelEn: string;
  /** Transaction reference entered by the restaurant (NOT proof of payment) */
  instapayReference: string;
  submittedAt: string;
  status: InstaPayPaymentStatus;
  reviewerName: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  auditHistory: InstaPayReviewAuditEntry[];
  /** Always true in the UI-only design phase so preview rows are never confused with real DB records */
  isDesignPreview: true;
}

export interface InstaPayReceivingSettingsDraft {
  handleOrPhone: string;
  beneficiaryName: string;
  isEnabled: boolean;
}

export interface InstaPayPaymentSummary {
  pendingCount: number;
  confirmedCount: number;
  rejectedCount: number;
  confirmedTotalsByCurrency: Record<string, number>;
}

export interface InstaPayPaymentFilterState {
  search: string;
  status: InstaPayPaymentStatus | 'all';
  dateFrom: string;
  dateTo: string;
}

export function computePaymentSummary(
  requests: readonly InstaPayPaymentRequestPreview[],
): InstaPayPaymentSummary {
  let pendingCount = 0;
  let confirmedCount = 0;
  let rejectedCount = 0;
  const confirmedTotalsByCurrency: Record<string, number> = {};

  for (const req of requests) {
    if (req.status === 'pending_review') {
      pendingCount += 1;
    } else if (req.status === 'confirmed') {
      confirmedCount += 1;
      const cur = (req.currencyCode || 'EGP').toUpperCase();
      confirmedTotalsByCurrency[cur] = (confirmedTotalsByCurrency[cur] ?? 0) + req.expectedAmount;
    } else if (req.status === 'rejected') {
      rejectedCount += 1;
    }
  }

  return {
    pendingCount,
    confirmedCount,
    rejectedCount,
    confirmedTotalsByCurrency,
  };
}

export function filterPaymentRequests(
  requests: readonly InstaPayPaymentRequestPreview[],
  filters: InstaPayPaymentFilterState,
): InstaPayPaymentRequestPreview[] {
  const q = filters.search.trim().toLowerCase();
  const fromMs = filters.dateFrom ? Date.parse(`${filters.dateFrom}T00:00:00Z`) : null;
  const toMs = filters.dateTo ? Date.parse(`${filters.dateTo}T23:59:59.999Z`) : null;

  return requests.filter((req) => {
    if (filters.status !== 'all' && req.status !== filters.status) {
      return false;
    }
    if (q) {
      const hay = [
        req.restaurantName,
        req.referenceNumber,
        req.instapayReference,
        req.restaurantId,
        req.planName,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (fromMs !== null && !Number.isNaN(fromMs)) {
      const submittedMs = Date.parse(req.submittedAt);
      if (!Number.isNaN(submittedMs) && submittedMs < fromMs) return false;
    }
    if (toMs !== null && !Number.isNaN(toMs)) {
      const submittedMs = Date.parse(req.submittedAt);
      if (!Number.isNaN(submittedMs) && submittedMs > toMs) return false;
    }
    return true;
  });
}

/**
 * Returns other request reference numbers sharing the same normalized InstaPay transaction ID.
 */
export function findDuplicateInstaPayReferences(
  requests: readonly InstaPayPaymentRequestPreview[],
  target: InstaPayPaymentRequestPreview,
): InstaPayPaymentRequestPreview[] {
  const normalized = target.instapayReference.trim().toLowerCase();
  if (!normalized) return [];
  return requests.filter(
    (other) =>
      other.id !== target.id &&
      other.instapayReference.trim().toLowerCase() === normalized,
  );
}

export function validatePaymentRejectionReason(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length === 0) {
    return 'EMPTY';
  }
  if (trimmed.length < 5) {
    return 'TOO_SHORT';
  }
  return null;
}

export function formatConfirmedTotalsText(
  totalsByCurrency: Record<string, number>,
  emptyLabel: string,
): string {
  const entries = Object.entries(totalsByCurrency);
  if (entries.length === 0) return emptyLabel;
  return entries
    .map(([currency, amount]) => `${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${currency}`)
    .join(' + ');
}

export const EMPTY_INSTAPAY_SETTINGS_DRAFT: InstaPayReceivingSettingsDraft = {
  handleOrPhone: '',
  beneficiaryName: '',
  isEnabled: false,
};
