import { callAdminRpc, callListRpc } from '@/src/lib/supabase';
import type {
  ActivationFilterParams,
  ActivationStatus,
  CardActivation,
  ServiceResult,
} from '@/src/types';
import {
  asRecord,
  asRecordArray,
  pickNullableString,
  pickString,
  type DbRecord,
} from '@/src/utils/mappers';

function normalizeActivationStatus(raw: string): ActivationStatus {
  const lower = raw.toLowerCase();
  if (lower === 'revoked' || lower === 'deactivated' || lower === 'cancelled') return 'revoked';
  if (lower === 'expired') return 'expired';
  return 'active';
}

function mapActivationRow(rec: DbRecord): CardActivation {
  const initiatedRaw = pickString(rec, ['initiated_by', 'initiatedBy'], 'owner').toLowerCase();
  return {
    id: pickString(rec, ['id', 'activation_id']),
    cardId: pickString(rec, ['card_id', 'cardId']),
    serialNumber: pickString(rec, ['serial_number', 'serialNumber', 'card_serial']),
    userId: pickString(rec, ['user_id', 'userId', 'owner_id']),
    userName: pickString(rec, ['user_name', 'userName', 'owner_name', 'full_name'], '—'),
    userPhone: pickString(rec, ['user_phone', 'userPhone', 'owner_phone', 'phone'], '—'),
    serviceId: pickString(rec, ['service_id', 'serviceId']),
    serviceNameAr: pickString(rec, ['service_name_ar', 'serviceNameAr', 'service_name'], '—'),
    serviceNameEn: pickString(rec, ['service_name_en', 'serviceNameEn', 'service_name'], '—'),
    status: normalizeActivationStatus(pickString(rec, ['status'], 'active')),
    activatedAt: pickString(rec, ['activated_at', 'activatedAt', 'created_at']),
    deactivatedAt: pickNullableString(rec, ['deactivated_at', 'deactivatedAt', 'revoked_at']),
    deactivationReasonAr:
      pickNullableString(rec, ['deactivation_reason_ar', 'deactivation_reason', 'revoke_reason']) ??
      undefined,
    deactivationReasonEn:
      pickNullableString(rec, ['deactivation_reason_en', 'deactivation_reason', 'revoke_reason']) ??
      undefined,
    initiatedBy: initiatedRaw === 'admin' ? 'admin' : 'owner',
  };
}

export const activationsService = {
  async listActivations(
    filters: ActivationFilterParams = {},
  ): Promise<ServiceResult<CardActivation[]>> {
    const rpcPayload: Record<string, unknown> = {};
    if (filters.search?.trim()) rpcPayload.p_search = filters.search.trim();
    if (filters.serviceId && filters.serviceId !== 'all') rpcPayload.p_service_id = filters.serviceId;
    if (filters.status && filters.status !== 'all') rpcPayload.p_status = filters.status;

    const raw = await callListRpc<unknown>('admin_list_activations', rpcPayload);
    const mapped = asRecordArray(raw).map(mapActivationRow);

    const query = filters.search?.trim().toLowerCase() ?? '';
    const filtered = mapped.filter((item) => {
      if (query) {
        const matches =
          item.serialNumber.toLowerCase().includes(query) ||
          item.userName.toLowerCase().includes(query) ||
          item.userPhone.toLowerCase().includes(query) ||
          item.id.toLowerCase().includes(query);
        if (!matches) return false;
      }
      if (filters.serviceId && filters.serviceId !== 'all' && item.serviceId !== filters.serviceId) {
        return false;
      }
      if (filters.status && filters.status !== 'all' && item.status !== filters.status) {
        return false;
      }
      return true;
    });

    return { data: filtered, isDemoData: false };
  },

  async revokeActivation(
    activationId: string,
    reason: string,
  ): Promise<ServiceResult<CardActivation | null>> {
    const raw = await callAdminRpc<unknown>('admin_revoke_activation', {
      p_activation_id: activationId,
      p_reason: reason.trim(),
    });
    const rec = asRecord(raw);
    const hasId = Boolean(pickNullableString(rec, ['id', 'activation_id']));
    return {
      data: hasId ? mapActivationRow(rec) : null,
      isDemoData: false,
    };
  },
};
