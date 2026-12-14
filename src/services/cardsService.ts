import { callAdminRpc, callListRpc } from '@/src/lib/supabase';
import type {
  BatchCreateCardsInput,
  CardFilterParams,
  CardStatus,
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
    serviceNameAr: pickString(rec, ['service_name_ar', 'serviceNameAr', 'service_name', 'serviceName'], '—'),
    serviceNameEn: pickString(rec, ['service_name_en', 'serviceNameEn', 'service_name', 'serviceName'], '—'),
    status,
    ownerId: pickNullableString(rec, ['owner_id', 'ownerId', 'user_id', 'userId']),
    ownerName: pickNullableString(rec, ['owner_name', 'ownerName', 'full_name', 'fullName']),
    ownerPhone: pickNullableString(rec, ['owner_phone', 'ownerPhone', 'phone']),
    // Never read or expose raw QR token values on the client.
    tokenIssuanceStatus: activatedAt || status === 'active' ? 'issued_server_only' : 'backend_pending',
    scanCount: pickNumber(rec, ['scan_count', 'scanCount', 'total_scans'], 0),
    createdAt: pickString(rec, ['created_at', 'createdAt']),
    activatedAt,
    lastScanAt: pickNullableString(rec, ['last_scan_at', 'lastScanAt', 'last_scanned_at']),
    notes: pickNullableString(rec, ['notes', 'admin_notes']) ?? undefined,
  };
}

export const cardsService = {
  async listCards(filters: CardFilterParams = {}): Promise<ServiceResult<QRCard[]>> {
    const rpcPayload: Record<string, unknown> = {};
    if (filters.search?.trim()) rpcPayload.p_search = filters.search.trim();
    if (filters.serviceId && filters.serviceId !== 'all') rpcPayload.p_service_id = filters.serviceId;
    if (filters.status && filters.status !== 'all') rpcPayload.p_status = filters.status;
    if (filters.batchCode?.trim()) rpcPayload.p_batch_code = filters.batchCode.trim();

    const raw = await callListRpc<unknown>('admin_list_cards', rpcPayload);
    const mapped = asRecordArray(raw).map(mapCardRow);

    const query = filters.search?.trim().toLowerCase() ?? '';
    const batchQuery = filters.batchCode?.trim().toLowerCase() ?? '';
    const filtered = mapped.filter((card) => {
      if (query) {
        const matchesSerial = card.serialNumber.toLowerCase().includes(query);
        const matchesBatch = (card.batchCode ?? '').toLowerCase().includes(query);
        const matchesOwner = (card.ownerName ?? '').toLowerCase().includes(query);
        const matchesPhone = (card.ownerPhone ?? '').toLowerCase().includes(query);
        if (!matchesSerial && !matchesBatch && !matchesOwner && !matchesPhone) return false;
      }
      if (batchQuery && !(card.batchCode ?? '').toLowerCase().includes(batchQuery)) {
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

    return { data: filtered, isDemoData: false };
  },

  async createBatchCards(input: BatchCreateCardsInput): Promise<ServiceResult<QRCard[]>> {
    const raw = await callAdminRpc<unknown>('admin_create_card_batch', {
      p_service_id: input.serviceId,
      p_serial_numbers: input.serialNumbers,
      p_batch_code: input.batchCode.trim(),
      p_initial_status: input.initialStatus,
      p_notes: input.notes?.trim() || null,
    });
    const rows = asRecordArray(raw).map(mapCardRow);
    return { data: rows, isDemoData: false };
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
