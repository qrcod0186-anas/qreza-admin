import { callAdminRpc, callListRpc, SupabaseIntegrationError } from '@/src/lib/supabase';
import type {
  AutoCreateBatchCardsInput,
  AutoCreateBatchResult,
  CardFilterParams,
  CardStatus,
  CreatedBatchCardItem,
  QRCard,
  ServiceResult,
} from '@/src/types';
import {
  asRecord,
  asRecordArray,
  pickNullableString,
  pickNumber,
  pickString,
  type DbRecord,
} from '@/src/utils/mappers';

const VALID_CARD_STATUSES: CardStatus[] = [
  'available',
  'reserved',
  'active',
  'suspended',
  'blocked',
  'retired',
];

function normalizeCardStatus(raw: string): CardStatus {
  const lower = raw.toLowerCase();
  if (VALID_CARD_STATUSES.includes(lower as CardStatus)) {
    return lower as CardStatus;
  }
  return 'available';
}

function mapCardRow(rec: DbRecord): QRCard {
  const status = normalizeCardStatus(pickString(rec, ['status'], 'available'));
  const activatedAt = pickNullableString(rec, ['activated_at', 'activatedAt']);

  return {
    id: pickString(rec, ['id', 'card_id', 'cardId']),
    serialNumber: pickString(rec, ['serial_number', 'serialNumber']),
    batchId: pickNullableString(rec, ['batch_id', 'batchId']),
    batchCode: pickNullableString(rec, ['batch_code', 'batchCode', 'batch_name', 'batchName']),
    serviceId: pickString(rec, ['service_id', 'serviceId']),
    serviceNameAr: pickString(rec, ['service_name_ar', 'serviceNameAr', 'service_name', 'serviceName'], ''),
    serviceNameEn: pickString(rec, ['service_name_en', 'serviceNameEn', 'service_name', 'serviceName'], ''),
    status,
    ownerId: pickNullableString(rec, ['owner_user_id', 'owner_id', 'ownerId', 'user_id', 'userId']),
    ownerName: pickNullableString(rec, ['owner_display_name', 'owner_name', 'ownerName', 'full_name', 'fullName']),
    ownerPhone: pickNullableString(rec, ['owner_phone', 'ownerPhone', 'phone']),
    // Never read, cache, or expose raw QR tokens from admin_list_cards.
    tokenIssuanceStatus: activatedAt || status === 'active' ? 'issued_server_only' : 'backend_pending',
    scanCount: pickNumber(rec, ['scan_count', 'scanCount', 'total_scans'], 0),
    createdAt: pickString(rec, ['created_at', 'createdAt']),
    activatedAt,
    lastScanAt: pickNullableString(rec, ['last_scan_at', 'lastScanAt', 'last_scanned_at']),
    notes: pickNullableString(rec, ['notes', 'admin_notes']) ?? undefined,
  };
}

function extractBatchPayload(raw: unknown): DbRecord {
  const first = Array.isArray(raw) ? raw[0] : raw;
  const outer = asRecord(first);

  if (
    outer.cards !== undefined ||
    outer.batch_id !== undefined ||
    outer.batch_code !== undefined ||
    outer.created_count !== undefined
  ) {
    return outer;
  }

  const nestedFn = outer.admin_create_card_batch_auto;
  if (nestedFn && typeof nestedFn === 'object' && !Array.isArray(nestedFn)) {
    return asRecord(nestedFn);
  }

  const nestedData = outer.data;
  if (nestedData && typeof nestedData === 'object' && !Array.isArray(nestedData)) {
    return asRecord(nestedData);
  }

  return outer;
}

function mapCreatedBatchCard(rec: DbRecord): CreatedBatchCardItem {
  return {
    id: pickString(rec, ['id', 'card_id', 'cardId']),
    serialNumber: pickString(rec, ['serial_number', 'serialNumber']),
    qrToken: pickString(rec, ['qr_token', 'qrToken']),
    publicUrl: pickString(rec, ['public_url', 'publicUrl']),
  };
}

function applyCardClientFilters(cards: QRCard[], filters: CardFilterParams): QRCard[] {
  const query = filters.search?.trim().toLowerCase() ?? '';
  const batchCodeQuery = filters.batchCode?.trim().toLowerCase() ?? '';
  const batchIdFilter = filters.batchId?.trim() ?? '';

  return cards.filter((card) => {
    if (query) {
      const matchesSerial = card.serialNumber.toLowerCase().includes(query);
      const matchesBatch = (card.batchCode ?? '').toLowerCase().includes(query);
      const matchesOwner = (card.ownerName ?? '').toLowerCase().includes(query);
      const matchesPhone = (card.ownerPhone ?? '').toLowerCase().includes(query);
      if (!matchesSerial && !matchesBatch && !matchesOwner && !matchesPhone) return false;
    }
    if (batchIdFilter && card.batchId !== batchIdFilter) {
      return false;
    }
    if (batchCodeQuery && !(card.batchCode ?? '').toLowerCase().includes(batchCodeQuery)) {
      return false;
    }
    if (filters.serviceId && filters.serviceId !== 'all' && card.serviceId !== filters.serviceId) {
      return false;
    }
    if (filters.status && filters.status !== 'all' && card.status !== filters.status) {
      return false;
    }
    if (filters.createdFrom && card.createdAt.slice(0, 10) < filters.createdFrom) {
      return false;
    }
    if (filters.createdTo && card.createdAt.slice(0, 10) > filters.createdTo) {
      return false;
    }
    if (filters.activatedFrom) {
      if (!card.activatedAt || card.activatedAt.slice(0, 10) < filters.activatedFrom) {
        return false;
      }
    }
    if (filters.activatedTo) {
      if (!card.activatedAt || card.activatedAt.slice(0, 10) > filters.activatedTo) {
        return false;
      }
    }
    return true;
  });
}

export interface CardsRpcPageParams {
  search?: string;
  serviceId?: string;
  status?: CardStatus;
  batchId?: string;
  limit?: number;
  offset?: number;
}

export interface CardsRpcPageResult {
  data: QRCard[];
  isDemoData: boolean;
  limit: number;
  offset: number;
  hasMore: boolean;
  totalCount: number | null;
}

function extractOptionalTotalCount(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const rec = asRecord(raw);
  const candidates = [rec.total_count, rec.totalCount, rec.total, rec.count];
  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= 0) {
      return Math.floor(candidate);
    }
    if (typeof candidate === 'string' && /^\d+$/.test(candidate.trim())) {
      const parsed = Number(candidate.trim());
      if (Number.isSafeInteger(parsed) && parsed >= 0) {
        return parsed;
      }
    }
  }
  return null;
}

/**
 * Fetches a single paginated page from admin_list_cards using explicit p_limit / p_offset.
 * Intentionally does NOT use callListRpc so a PGRST202 error cannot silently drop pagination/filters.
 */
export async function fetchCardsPageWithRpc(
  rpcFn: (fnName: string, params?: Record<string, unknown>) => Promise<unknown>,
  params: CardsRpcPageParams = {},
): Promise<CardsRpcPageResult> {
  const rawLimit = params.limit ?? 50;
  const limit = Number.isFinite(rawLimit)
    ? Math.min(200, Math.max(1, Math.floor(rawLimit)))
    : 50;
  const rawOffset = params.offset ?? 0;
  const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.floor(rawOffset)) : 0;

  const rpcPayload: Record<string, unknown> = {
    p_limit: limit,
    p_offset: offset,
  };
  if (params.search?.trim()) rpcPayload.p_search = params.search.trim();
  if (params.serviceId?.trim()) rpcPayload.p_service_id = params.serviceId.trim();
  if (params.status) rpcPayload.p_status = params.status;
  if (params.batchId?.trim()) rpcPayload.p_batch_id = params.batchId.trim();

  const raw = await rpcFn('admin_list_cards', rpcPayload);
  const mapped = asRecordArray(raw, ['cards']).map(mapCardRow);
  const totalCount = extractOptionalTotalCount(raw);
  const hasMore =
    totalCount !== null ? offset + mapped.length < totalCount : mapped.length === limit;

  return {
    data: mapped,
    isDemoData: false,
    limit,
    offset,
    hasMore,
    totalCount,
  };
}

export const cardsService = {
  async listCards(filters: CardFilterParams = {}): Promise<ServiceResult<QRCard[]>> {
    const baseRpcPayload: Record<string, unknown> = {};
    if (filters.search?.trim()) baseRpcPayload.p_search = filters.search.trim();
    if (filters.serviceId && filters.serviceId !== 'all') baseRpcPayload.p_service_id = filters.serviceId;
    if (filters.status && filters.status !== 'all') baseRpcPayload.p_status = filters.status;

    const explicitBatchId = filters.batchId?.trim();
    if (explicitBatchId) {
      const raw = await callListRpc<unknown>('admin_list_cards', {
        ...baseRpcPayload,
        p_batch_id: explicitBatchId,
      });
      const mapped = asRecordArray(raw, ['cards']).map(mapCardRow);
      return { data: applyCardClientFilters(mapped, filters), isDemoData: false };
    }

    const batchCodeQuery = filters.batchCode?.trim().toLowerCase() ?? '';
    const initialRaw = await callListRpc<unknown>('admin_list_cards', baseRpcPayload);
    const initialMapped = asRecordArray(initialRaw, ['cards']).map(mapCardRow);

    if (batchCodeQuery) {
      // admin_list_cards accepts p_batch_id (not p_batch_code); resolve exact batch_id first if present.
      const exactBatchIds = new Set(
        initialMapped
          .filter(
            (card) =>
              card.batchId &&
              card.batchCode &&
              card.batchCode.toLowerCase() === batchCodeQuery,
          )
          .map((card) => card.batchId as string),
      );

      if (exactBatchIds.size === 1) {
        const [resolvedBatchId] = Array.from(exactBatchIds);
        const batchRaw = await callListRpc<unknown>('admin_list_cards', {
          ...baseRpcPayload,
          p_batch_id: resolvedBatchId,
        });
        const batchMapped = asRecordArray(batchRaw, ['cards']).map(mapCardRow);
        return { data: applyCardClientFilters(batchMapped, filters), isDemoData: false };
      }
    }

    return { data: applyCardClientFilters(initialMapped, filters), isDemoData: false };
  },

  async listCardsPage(params: {
    search?: string;
    serviceId?: string;
    status?: CardStatus;
    batchId?: string;
    limit?: number;
    offset?: number;
  }): Promise<{
    data: QRCard[];
    isDemoData: boolean;
    limit: number;
    offset: number;
    hasMore: boolean;
    totalCount: number | null;
  }> {
    return fetchCardsPageWithRpc(
      (fnName, rpcParams) => callAdminRpc<unknown>(fnName, rpcParams),
      params,
    );
  },

  async createBatchCardsAuto(
    input: AutoCreateBatchCardsInput,
  ): Promise<ServiceResult<AutoCreateBatchResult>> {
    if (!input.serviceId.trim()) {
      throw new SupabaseIntegrationError('Service selection is required.', 'VALIDATION_ERROR');
    }
    if (!Number.isInteger(input.cardCount) || input.cardCount < 1 || input.cardCount > 5000) {
      throw new SupabaseIntegrationError(
        'Card count must be an integer between 1 and 5000.',
        'VALIDATION_ERROR',
      );
    }

    const raw = await callAdminRpc<unknown>('admin_create_card_batch_auto', {
      p_service_id: input.serviceId,
      p_card_count: input.cardCount,
      p_initial_status: input.initialStatus,
      p_notes: input.notes?.trim() || null,
    });

    const payload = extractBatchPayload(raw);
    const cardRecords = asRecordArray(payload, ['cards']);
    const cards = cardRecords.map(mapCreatedBatchCard);

    const batchId = pickString(payload, ['batch_id', 'batchId']);
    const batchCode = pickString(payload, ['batch_code', 'batchCode']);
    const createdCount = pickNumber(payload, ['created_count', 'createdCount'], cards.length);

    return {
      data: {
        batchId,
        batchCode,
        createdCount,
        cards,
      },
      isDemoData: false,
    };
  },

  async updateCardStatus(
    cardId: string,
    nextStatus: CardStatus,
    reason?: string,
  ): Promise<ServiceResult<QRCard | null>> {
    const raw = await callAdminRpc<unknown>('admin_update_card_status', {
      p_card_id: cardId,
      p_status: nextStatus,
      p_reason: reason?.trim() || null,
    });
    const rec = asRecord(raw);
    const hasId = Boolean(pickNullableString(rec, ['id', 'card_id', 'cardId']));
    return {
      data: hasId ? mapCardRow(rec) : null,
      isDemoData: false,
    };
  },
};
