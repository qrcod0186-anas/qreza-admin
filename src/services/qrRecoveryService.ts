import { callAdminRpc, callListRpc, SupabaseIntegrationError } from '@/src/lib/supabase';
import type {
  AutoCreateBatchResult,
  CardStatus,
  PlatformService,
  QrRecoveryBatch,
  QrRecoveryBatchResult,
  QrRecoveryCardResult,
  QrRecoveryCardSearchItem,
  QrRecoveryHistoryEntry,
  QrRecoveryStatusCounts,
  QrScanCardInfo,
  QrScanResult,
  QrScanState,
  RecoverableCardStatus,
  RecoveredQrCard,
  ServiceResult,
} from '@/src/types';
import {
  asRecord,
  asRecordArray,
  pickBoolean,
  pickNullableString,
  pickNumber,
  pickString,
  pickStringArray,
  type DbRecord,
} from '@/src/utils/mappers';

export const RECOVERABLE_CARD_STATUSES: readonly RecoverableCardStatus[] = [
  'active',
  'reserved',
  'available',
] as const;

export const DEFAULT_BATCH_RECOVERY_STATUSES: readonly RecoverableCardStatus[] = [
  'active',
  'reserved',
] as const;

export const KNOWN_CARD_STATUSES: readonly CardStatus[] = [
  'available',
  'reserved',
  'active',
  'suspended',
  'blocked',
  'retired',
] as const;

export function isRecoverableCardStatus(status: string): status is RecoverableCardStatus {
  return (RECOVERABLE_CARD_STATUSES as readonly string[]).includes(status);
}

/**
 * Normalizes and strictly validates statuses passed to admin_recover_qr_batch.
 * Rejects empty lists and any non-recoverable status such as suspended, blocked, or retired.
 */
export function normalizeRecoverableStatuses(statuses: readonly string[]): RecoverableCardStatus[] {
  const unique = new Set<RecoverableCardStatus>();
  for (const raw of statuses) {
    const normalized = raw.trim().toLowerCase();
    if (!isRecoverableCardStatus(normalized)) {
      throw new SupabaseIntegrationError(
        `Status "${raw}" is not eligible for QR recovery.`,
        'VALIDATION_ERROR',
      );
    }
    unique.add(normalized);
  }
  const result = Array.from(unique);
  if (result.length === 0) {
    throw new SupabaseIntegrationError(
      'Select at least one recoverable card status (active, reserved, or available).',
      'VALIDATION_ERROR',
    );
  }
  return result;
}

function normalizeOptionalCardStatus(raw: string | null): CardStatus | null {
  if (!raw) return null;
  const lower = raw.trim().toLowerCase();
  if ((KNOWN_CARD_STATUSES as readonly string[]).includes(lower)) {
    return lower as CardStatus;
  }
  return null;
}

function normalizeCardStatusStrict(raw: string): CardStatus {
  return normalizeOptionalCardStatus(raw) ?? 'available';
}

function parseStatusCounts(raw: unknown): QrRecoveryStatusCounts {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const counts: QrRecoveryStatusCounts = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const normalizedKey = key.trim().toLowerCase();
    if (!normalizedKey) continue;
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      counts[normalizedKey] = Math.floor(value);
    } else if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
      const parsed = Number.parseInt(value.trim(), 10);
      if (Number.isSafeInteger(parsed) && parsed >= 0) {
        counts[normalizedKey] = parsed;
      }
    }
  }
  return counts;
}

function normalizePagination(limit?: number, offset?: number): { p_limit: number; p_offset: number } {
  const safeLimit =
    typeof limit === 'number' && Number.isFinite(limit)
      ? Math.min(200, Math.max(1, Math.floor(limit)))
      : 50;
  const safeOffset =
    typeof offset === 'number' && Number.isFinite(offset)
      ? Math.max(0, Math.floor(offset))
      : 0;
  return { p_limit: safeLimit, p_offset: safeOffset };
}

function unwrapSinglePayload(raw: unknown, rpcKey: string): DbRecord {
  const first = Array.isArray(raw) ? raw[0] : raw;
  const outer = asRecord(first);
  const nestedFn = outer[rpcKey];
  if (nestedFn && typeof nestedFn === 'object' && !Array.isArray(nestedFn)) {
    return asRecord(nestedFn);
  }
  const nestedData = outer.data;
  if (nestedData && typeof nestedData === 'object' && !Array.isArray(nestedData)) {
    return asRecord(nestedData);
  }
  return outer;
}

export function mapRecoveryBatchRow(rec: DbRecord): QrRecoveryBatch {
  const statusCounts = parseStatusCounts(rec.status_counts ?? rec.statusCounts);
  const totalFromCounts = Object.values(statusCounts).reduce((sum, count) => sum + count, 0);
  const totalCards = pickNumber(rec, ['total_cards', 'totalCards'], 0);
  const actualCardCount = pickNumber(
    rec,
    ['actual_card_count', 'actualCardCount'],
    totalFromCounts,
  );

  return {
    batchId: pickString(rec, ['batch_id', 'batchId', 'id']),
    batchCode: pickString(rec, ['batch_code', 'batchCode']),
    serviceId: pickString(rec, ['service_id', 'serviceId']),
    serviceCode: pickString(rec, ['service_code', 'serviceCode']),
    serviceNameAr: pickString(rec, ['service_name_ar', 'serviceNameAr']),
    serviceNameEn: pickString(rec, ['service_name_en', 'serviceNameEn']),
    totalCards,
    actualCardCount,
    createdAt: pickString(rec, ['created_at', 'createdAt']),
    statusCounts,
  };
}

function mapRecoveredCard(rec: DbRecord): RecoveredQrCard {
  return {
    cardId: pickString(rec, ['card_id', 'cardId', 'id']),
    serialNumber: pickString(rec, ['serial_number', 'serialNumber']),
    status: normalizeCardStatusStrict(pickString(rec, ['status'], 'available')),
    qrToken: pickString(rec, ['qr_token', 'qrToken']),
    publicUrl: pickString(rec, ['public_url', 'publicUrl']),
  };
}

export function mapRecoveryBatchResult(raw: unknown): QrRecoveryBatchResult {
  const payload = unwrapSinglePayload(raw, 'admin_recover_qr_batch');
  const cards = asRecordArray(payload, ['cards']).map(mapRecoveredCard);
  return {
    operationId: pickString(payload, ['operation_id', 'operationId']),
    batchId: pickString(payload, ['batch_id', 'batchId']),
    reissuedCount: pickNumber(payload, ['reissued_count', 'reissuedCount'], cards.length),
    cards,
  };
}

export function mapRecoveryCardResult(raw: unknown): QrRecoveryCardResult {
  const payload = unwrapSinglePayload(raw, 'admin_recover_qr_card');
  const card = mapRecoveredCard(payload);
  return {
    operationId: pickString(payload, ['operation_id', 'operationId']),
    cardId: card.cardId,
    serialNumber: card.serialNumber,
    status: card.status,
    qrToken: card.qrToken,
    publicUrl: card.publicUrl,
  };
}

function normalizeScanState(raw: string, found: boolean, qrValid: boolean): QrScanState {
  const lower = raw.trim().toLowerCase();
  if (lower === 'current' || lower === 'expired' || lower === 'unknown') {
    return lower;
  }
  if (!found) return 'unknown';
  return qrValid ? 'current' : 'expired';
}

/**
 * Maps admin_scan_qr_card output into a safe structure.
 * Intentionally omits qr_token and token_hash so sensitive fields can never reach the UI.
 */
export function mapScanResult(raw: unknown): QrScanResult {
  const payload = unwrapSinglePayload(raw, 'admin_scan_qr_card');
  const rawCard = payload.card;
  const hasNestedCard = Boolean(rawCard && typeof rawCard === 'object' && !Array.isArray(rawCard));
  const cardRec = hasNestedCard ? asRecord(rawCard) : payload;
  const serial = pickString(cardRec, ['serial_number', 'serialNumber']);
  const found = pickBoolean(payload, ['found'], hasNestedCard || Boolean(serial));
  const hasExplicitQrValid = payload.qr_valid !== undefined || payload.qrValid !== undefined;
  const qrValid = pickBoolean(payload, ['qr_valid', 'qrValid'], false);
  const qrState = normalizeScanState(pickString(payload, ['qr_state', 'qrState']), found, qrValid);

  let card: QrScanCardInfo | null = null;
  if (found && (hasNestedCard || serial)) {
    card = {
      cardId: pickNullableString(cardRec, ['card_id', 'cardId', 'id']),
      serialNumber: serial,
      status: normalizeOptionalCardStatus(pickNullableString(cardRec, ['status'])),
      serviceId: pickNullableString(cardRec, ['service_id', 'serviceId']),
      serviceCode: pickString(cardRec, ['service_code', 'serviceCode']),
      serviceNameAr: pickString(cardRec, ['service_name_ar', 'serviceNameAr']),
      serviceNameEn: pickString(cardRec, ['service_name_en', 'serviceNameEn']),
      batchId: pickNullableString(cardRec, ['batch_id', 'batchId']),
      batchCode: pickNullableString(cardRec, ['batch_code', 'batchCode']),
      tokenIssuedAt: pickNullableString(cardRec, ['token_issued_at', 'tokenIssuedAt']),
      activatedAt: pickNullableString(cardRec, ['activated_at', 'activatedAt']),
      ownerName: pickNullableString(cardRec, ['owner_name', 'ownerName', 'full_name', 'fullName']),
      reservedBy: pickNullableString(cardRec, ['reserved_by', 'reservedBy']),
      reservedUntil: pickNullableString(cardRec, ['reserved_until', 'reservedUntil']),
      reservationId: pickNullableString(cardRec, ['reservation_id', 'reservationId']),
    };
  }

  return {
    found,
    qrState,
    qrValid: hasExplicitQrValid ? qrValid && qrState === 'current' : qrState === 'current',
    card,
  };
}

/**
 * Maps admin_list_qr_recovery_history output into a safe audit record.
 * Intentionally omits owner names, raw tokens, and token hashes.
 */
export function mapHistoryRow(rec: DbRecord): QrRecoveryHistoryEntry {
  const statusCounts = parseStatusCounts(rec.status_counts ?? rec.statusCounts);
  const selectedStatuses = pickStringArray(rec, ['selected_statuses', 'selectedStatuses']).map((s) =>
    s.trim().toLowerCase(),
  );
  const selectedCount = pickNumber(
    rec,
    ['selected_count', 'selectedCount', 'reissued_count', 'reissuedCount'],
    Object.values(statusCounts).reduce((sum, count) => sum + count, 0),
  );

  return {
    operationId: pickString(rec, ['operation_id', 'operationId', 'id']),
    operationType: pickString(rec, ['operation_type', 'operationType'], 'unknown'),
    batchId: pickNullableString(rec, ['batch_id', 'batchId']),
    batchCode: pickNullableString(rec, ['batch_code', 'batchCode']),
    cardId: pickNullableString(rec, ['card_id', 'cardId']),
    serialNumber: pickNullableString(rec, ['serial_number', 'serialNumber']),
    selectedStatuses,
    selectedCount,
    statusCounts,
    actorAdminId: pickNullableString(rec, ['actor_admin_id', 'actorAdminId', 'created_by']),
    createdAt: pickString(rec, ['created_at', 'createdAt']),
    isOriginalBatchCreation: false,
  };
}

/**
 * Combines recovery history operations with original batch creation records chronologically
 * without mutating backend records or exposing owner names/tokens/hashes.
 */
export function buildUnifiedRecoveryTimeline(
  historyEntries: readonly QrRecoveryHistoryEntry[],
  batches: readonly QrRecoveryBatch[],
  filterBatchId?: string | null,
): QrRecoveryHistoryEntry[] {
  const normalizedFilter = filterBatchId?.trim() || null;
  const creationBatchIdsInHistory = new Set<string>();

  for (const entry of historyEntries) {
    const typeLower = entry.operationType.toLowerCase();
    if (
      entry.batchId &&
      (typeLower.includes('batch_creat') || typeLower === 'created' || typeLower === 'original_batch')
    ) {
      creationBatchIdsInHistory.add(entry.batchId);
    }
  }

  const syntheticCreations: QrRecoveryHistoryEntry[] = [];
  for (const batch of batches) {
    if (normalizedFilter && batch.batchId !== normalizedFilter) continue;
    if (creationBatchIdsInHistory.has(batch.batchId)) continue;
    syntheticCreations.push({
      operationId: `batch-created-${batch.batchId}`,
      operationType: 'batch_created',
      batchId: batch.batchId,
      batchCode: batch.batchCode || null,
      cardId: null,
      serialNumber: null,
      selectedStatuses: [],
      selectedCount: batch.actualCardCount,
      statusCounts: batch.statusCounts,
      actorAdminId: null,
      createdAt: batch.createdAt,
      isOriginalBatchCreation: true,
    });
  }

  const merged = [...historyEntries, ...syntheticCreations];
  merged.sort((a, b) => {
    const timeA = Date.parse(a.createdAt || '');
    const timeB = Date.parse(b.createdAt || '');
    if (Number.isNaN(timeA) && Number.isNaN(timeB)) return 0;
    if (Number.isNaN(timeA)) return 1;
    if (Number.isNaN(timeB)) return -1;
    return timeB - timeA;
  });
  return merged;
}

/** Converts recovered cards into the shared AutoCreateBatchResult shape consumed by generateCardsPdf. */
export function toPdfExportBatch(params: {
  batchId: string;
  batchCode: string;
  cards: readonly RecoveredQrCard[];
}): AutoCreateBatchResult {
  return {
    batchId: params.batchId,
    batchCode: params.batchCode,
    createdCount: params.cards.length,
    cards: params.cards.map((card) => ({
      id: card.cardId,
      serialNumber: card.serialNumber,
      qrToken: card.qrToken,
      publicUrl: card.publicUrl,
    })),
  };
}

export function mapCardSearchRow(
  rec: DbRecord,
  serviceById?: ReadonlyMap<string, PlatformService>,
): QrRecoveryCardSearchItem {
  const serviceId = pickString(rec, ['service_id', 'serviceId']);
  const service = serviceId ? serviceById?.get(serviceId) : undefined;
  return {
    cardId: pickString(rec, ['id', 'card_id', 'cardId']),
    serialNumber: pickString(rec, ['serial_number', 'serialNumber']),
    status: normalizeCardStatusStrict(pickString(rec, ['status'], 'available')),
    serviceId,
    serviceCode: pickString(rec, ['service_code', 'serviceCode']) || service?.serviceCode || '',
    serviceNameAr:
      pickString(rec, ['service_name_ar', 'serviceNameAr', 'service_name', 'serviceName']) ||
      service?.nameAr ||
      '',
    serviceNameEn:
      pickString(rec, ['service_name_en', 'serviceNameEn', 'service_name', 'serviceName']) ||
      service?.nameEn ||
      '',
    batchId: pickNullableString(rec, ['batch_id', 'batchId']),
    batchCode: pickNullableString(rec, ['batch_code', 'batchCode', 'batch_name', 'batchName']),
    activatedAt: pickNullableString(rec, ['activated_at', 'activatedAt']),
    ownerName: pickNullableString(rec, ['owner_display_name', 'owner_name', 'ownerName', 'full_name', 'fullName']),
    reservedBy: pickNullableString(rec, ['reserved_by', 'reservedBy']),
    reservedUntil: pickNullableString(rec, ['reserved_until', 'reservedUntil']),
    reservationId: pickNullableString(rec, ['reservation_id', 'reservationId']),
  };
}

/** Ensures error messages originating from scan never echo back the raw QR payload. */
function redactPayloadFromError(err: unknown, rawPayload: string): SupabaseIntegrationError {
  const fallback = 'Failed to verify scanned QR code.';
  if (err instanceof SupabaseIntegrationError) {
    const cleaned =
      rawPayload && err.message.includes(rawPayload)
        ? fallback
        : err.message || fallback;
    return new SupabaseIntegrationError(cleaned, err.code);
  }
  if (err instanceof Error) {
    const cleaned =
      rawPayload && err.message.includes(rawPayload)
        ? fallback
        : err.message || fallback;
    return new SupabaseIntegrationError(cleaned);
  }
  return new SupabaseIntegrationError(fallback);
}

export type RpcInvoker = (fnName: string, params?: Record<string, unknown>) => Promise<unknown>;

export async function listRecoveryBatchesWithRpc(
  rpcFn: RpcInvoker,
  params: { limit?: number; offset?: number } = {},
): Promise<ServiceResult<QrRecoveryBatch[]>> {
  const pagination = normalizePagination(params.limit, params.offset);
  const raw = await rpcFn('admin_list_qr_recovery_batches', pagination);
  const mapped = asRecordArray(raw, ['batches']).map(mapRecoveryBatchRow);
  return { data: mapped, isDemoData: false };
}

export async function recoverBatchWithRpc(
  rpcFn: RpcInvoker,
  batchId: string,
  statuses: readonly string[],
): Promise<ServiceResult<QrRecoveryBatchResult>> {
  const trimmedBatchId = batchId.trim();
  if (!trimmedBatchId) {
    throw new SupabaseIntegrationError('Batch ID is required.', 'VALIDATION_ERROR');
  }
  const normalizedStatuses = normalizeRecoverableStatuses(statuses);
  const raw = await rpcFn('admin_recover_qr_batch', {
    p_batch_id: trimmedBatchId,
    p_statuses: normalizedStatuses,
  });
  return { data: mapRecoveryBatchResult(raw), isDemoData: false };
}

export async function recoverCardWithRpc(
  rpcFn: RpcInvoker,
  cardId: string,
): Promise<ServiceResult<QrRecoveryCardResult>> {
  const trimmedCardId = cardId.trim();
  if (!trimmedCardId) {
    throw new SupabaseIntegrationError('Card ID is required.', 'VALIDATION_ERROR');
  }
  const raw = await rpcFn('admin_recover_qr_card', {
    p_card_id: trimmedCardId,
  });
  return { data: mapRecoveryCardResult(raw), isDemoData: false };
}

export async function scanQrCardWithRpc(
  rpcFn: RpcInvoker,
  rawQrPayload: string,
): Promise<ServiceResult<QrScanResult>> {
  const payload = rawQrPayload.trim();
  if (!payload) {
    throw new SupabaseIntegrationError('Empty QR payload.', 'VALIDATION_ERROR');
  }
  try {
    const raw = await rpcFn('admin_scan_qr_card', {
      p_qr_payload: payload,
    });
    return { data: mapScanResult(raw), isDemoData: false };
  } catch (err) {
    throw redactPayloadFromError(err, payload);
  }
}

export async function listRecoveryHistoryWithRpc(
  rpcFn: RpcInvoker,
  params: { batchId?: string | null; limit?: number; offset?: number } = {},
): Promise<ServiceResult<QrRecoveryHistoryEntry[]>> {
  const pagination = normalizePagination(params.limit, params.offset);
  const trimmedBatchId = params.batchId?.trim() || null;
  const raw = await rpcFn('admin_list_qr_recovery_history', {
    p_batch_id: trimmedBatchId,
    ...pagination,
  });
  const mapped = asRecordArray(raw, ['history', 'operations']).map(mapHistoryRow);
  return { data: mapped, isDemoData: false };
}

export const qrRecoveryService = {
  async listBatches(
    params: { limit?: number; offset?: number } = {},
  ): Promise<ServiceResult<QrRecoveryBatch[]>> {
    return listRecoveryBatchesWithRpc(
      (fnName, rpcParams) => callListRpc<unknown>(fnName, rpcParams),
      params,
    );
  },

  async recoverBatch(
    batchId: string,
    statuses: readonly RecoverableCardStatus[],
  ): Promise<ServiceResult<QrRecoveryBatchResult>> {
    return recoverBatchWithRpc(
      (fnName, rpcParams) => callAdminRpc<unknown>(fnName, rpcParams),
      batchId,
      statuses,
    );
  },

  async recoverCard(cardId: string): Promise<ServiceResult<QrRecoveryCardResult>> {
    return recoverCardWithRpc(
      (fnName, rpcParams) => callAdminRpc<unknown>(fnName, rpcParams),
      cardId,
    );
  },

  async scanQrCard(rawQrPayload: string): Promise<ServiceResult<QrScanResult>> {
    return scanQrCardWithRpc(
      (fnName, rpcParams) => callAdminRpc<unknown>(fnName, rpcParams),
      rawQrPayload,
    );
  },

  async listHistory(
    params: { batchId?: string | null; limit?: number; offset?: number } = {},
  ): Promise<ServiceResult<QrRecoveryHistoryEntry[]>> {
    return listRecoveryHistoryWithRpc(
      (fnName, rpcParams) => callListRpc<unknown>(fnName, rpcParams),
      params,
    );
  },

  /**
   * Searches cards safely via the existing admin_list_cards RPC (never queries private.* or token hashes).
   * Preserves reservation fields if returned by the RPC and enriches service names from servicesService map.
   */
  async searchCardBySerial(
    serialNumber: string,
    serviceById?: ReadonlyMap<string, PlatformService>,
  ): Promise<ServiceResult<QrRecoveryCardSearchItem[]>> {
    const query = serialNumber.trim();
    if (!query) {
      return { data: [], isDemoData: false };
    }
    const raw = await callAdminRpc<unknown>('admin_list_cards', {
      p_search: query,
      p_limit: 20,
      p_offset: 0,
    });
    const rows = asRecordArray(raw, ['cards']).map((rec) => mapCardSearchRow(rec, serviceById));
    // Prioritize exact serial matches first.
    const lowered = query.toLowerCase();
    rows.sort((a, b) => {
      const aExact = a.serialNumber.toLowerCase() === lowered ? 0 : 1;
      const bExact = b.serialNumber.toLowerCase() === lowered ? 0 : 1;
      return aExact - bExact;
    });
    return { data: rows, isDemoData: false };
  },
};
