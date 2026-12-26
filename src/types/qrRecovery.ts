import type { CardStatus } from './card';

/** Card statuses eligible for QR token reissuance. */
export type RecoverableCardStatus = 'active' | 'reserved' | 'available';

/** Full status count map returned by recovery batch & history RPCs (includes non-recoverable statuses). */
export type QrRecoveryStatusCounts = Record<string, number>;

export interface QrRecoveryBatch {
  batchId: string;
  batchCode: string;
  serviceId: string;
  serviceCode: string;
  serviceNameAr: string;
  serviceNameEn: string;
  totalCards: number;
  actualCardCount: number;
  createdAt: string;
  statusCounts: QrRecoveryStatusCounts;
}

/**
 * Ephemeral in-memory recovered card payload returned strictly by
 * admin_recover_qr_batch or admin_recover_qr_card.
 * Never store in localStorage/sessionStorage or log to console.
 */
export interface RecoveredQrCard {
  cardId: string;
  serialNumber: string;
  status: CardStatus;
  /** Ephemeral raw token — never rendered as text in UI or logs. */
  qrToken: string;
  /** Ephemeral visitor URL encoded inside the QR image and PDF. */
  publicUrl: string;
}

export interface QrRecoveryBatchResult {
  operationId: string;
  batchId: string;
  reissuedCount: number;
  cards: RecoveredQrCard[];
}

export interface QrRecoveryCardResult {
  operationId: string;
  cardId: string;
  serialNumber: string;
  status: CardStatus;
  /** Ephemeral raw token — never rendered as text in UI or logs. */
  qrToken: string;
  /** Ephemeral visitor URL encoded inside the QR image and PDF. */
  publicUrl: string;
}

export type QrScanState = 'current' | 'expired' | 'unknown';

export interface QrScanCardInfo {
  cardId: string | null;
  serialNumber: string;
  status: CardStatus | null;
  serviceId: string | null;
  serviceCode: string;
  serviceNameAr: string;
  serviceNameEn: string;
  batchId: string | null;
  batchCode: string | null;
  tokenIssuedAt: string | null;
  activatedAt: string | null;
  ownerName: string | null;
  reservedBy: string | null;
  reservedUntil: string | null;
  reservationId: string | null;
}

/** Safe scan result — explicitly excludes qr_token and token_hash. */
export interface QrScanResult {
  found: boolean;
  qrState: QrScanState;
  qrValid: boolean;
  card: QrScanCardInfo | null;
}

/** Safe recovery history record — explicitly excludes owner names, raw tokens, and token hashes. */
export interface QrRecoveryHistoryEntry {
  operationId: string;
  operationType: string;
  batchId: string | null;
  batchCode: string | null;
  cardId: string | null;
  serialNumber: string | null;
  selectedStatuses: string[];
  selectedCount: number;
  statusCounts: QrRecoveryStatusCounts;
  actorAdminId: string | null;
  createdAt: string;
  /** True only when synthesized client-side from batch creation records for unified timeline display. */
  isOriginalBatchCreation?: boolean;
}

/** Safe single-card lookup item for the pre-recovery verification panel. */
export interface QrRecoveryCardSearchItem {
  cardId: string;
  serialNumber: string;
  status: CardStatus;
  serviceId: string;
  serviceCode: string;
  serviceNameAr: string;
  serviceNameEn: string;
  batchId: string | null;
  batchCode: string | null;
  activatedAt: string | null;
  ownerName: string | null;
  reservedBy: string | null;
  reservedUntil: string | null;
  reservationId: string | null;
}
