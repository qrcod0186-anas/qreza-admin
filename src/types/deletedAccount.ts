import type { AuditLogEntry } from './auditLog';

export type ArchiveDeletionStatus =
  | 'pending'
  | 'archiving'
  | 'cards_suspended'
  | 'auth_deleted'
  | 'auth_deletion_failed';

export interface DeletedAccountRecord {
  id: string;
  originalUserId: string;
  fullName: string;
  email: string;
  phone: string;
  deletionReason: string;
  archiveStatus: ArchiveDeletionStatus;
  cardsCount: number;
  requestedAt: string;
  deletedAt: string | null;
  lastError: string | null;
  profileSnapshot: Record<string, unknown>;
}

export interface DeletedAccountCardRecord {
  id: string;
  deletedAccountId: string;
  originalUserId: string;
  cardId: string;
  serialNumber: string;
  serviceId: string | null;
  serviceCode: string | null;
  serviceNameAr: string;
  serviceNameEn: string;
  previousStatus: string;
  currentStatus: string;
  activatedAt: string | null;
  deactivatedAt: string | null;
  suspensionReason: string;
  reissuedCount: number;
  printCount: number;
  lastReissuedAt: string | null;
  lastPrintedAt: string | null;
  activationSnapshot: Array<Record<string, unknown>>;
  serviceSnapshot: Record<string, unknown>;
  ownershipSnapshot: Array<Record<string, unknown>>;
}

export interface DeletedAccountCardPrintHistoryRecord {
  id: string;
  deletedAccountCardId: string;
  deletedAccountId: string;
  cardId: string;
  serialNumber: string;
  printedByAdminId: string;
  printedByName: string;
  reason: string;
  copiesCount: number;
  actionType: 'reissue_and_print' | 'reprint';
  result: 'success' | 'failed';
  createdAt: string;
}

export interface DeletedAccountsSummary {
  deletedAccountsCount: number;
  archivedCardsCount: number;
  suspendedCardsCount: number;
  reissuedCardsCount: number;
  failedAuthDeletionsCount: number;
}

export interface DeletedAccountsDirectory {
  summary: DeletedAccountsSummary;
  accounts: DeletedAccountRecord[];
  cards: DeletedAccountCardRecord[];
  printHistory: DeletedAccountCardPrintHistoryRecord[];
  auditLogs: AuditLogEntry[];
}

export interface ReissueDeletedCardResult {
  deletedAccountCardId: string;
  cardId: string;
  serialNumber: string;
  /** Held strictly in React memory for QR SVG rendering/printing. Never stored or rendered as text. */
  qrToken: string;
  publicUrl: string;
  cardStatus: string;
  reissuedAt: string;
  copiesCount: number;
  reason: string;
}

export interface DataInitializationPreview {
  candidateCategory: string;
  candidateCount: number;
  estimatedBytes: number;
  cutoffAt: string;
  preservedTables: string[];
}

export interface DataInitializationExecuteResult {
  success: boolean;
  targetCategory: string;
  deletedCount: number;
  estimatedBytesFreed: number;
  cutoffAt: string;
  preservedTables: string[];
}
