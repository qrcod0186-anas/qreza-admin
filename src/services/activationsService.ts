import { callAdminRpc, callListRpc } from '@/src/lib/supabase';
import type {
  ActivationFilterParams,
  ActivationStatus,
  CardActivation,
  PlatformService,
  QRCard,
  ServiceResult,
} from '@/src/types';
import {
  asRecord,
  asRecordArray,
  pickNullableString,
  pickString,
  type DbRecord,
} from '@/src/utils/mappers';
import { cardsService } from './cardsService';
import { servicesService } from './servicesService';

function normalizeActivationStatus(raw: string): ActivationStatus {
  const lower = raw.toLowerCase();
  if (lower === 'revoked' || lower === 'deactivated' || lower === 'cancelled') return 'revoked';
  if (lower === 'expired') return 'expired';
  return 'active';
}

function cleanDisplayValue(value: string): string {
  const trimmed = value.trim();
  return trimmed === '—' ? '' : trimmed;
}

export interface ActivationUserLookupEntry {
  userId: string;
  fullName: string;
  phone: string;
}

function mapUserLookupRow(rec: DbRecord): ActivationUserLookupEntry | null {
  // Strictly prefer canonical Auth user_id; never conflate separate profile row id with user_id.
  const userId = pickString(rec, ['user_id', 'auth_user_id'], '').trim() ||
    (!pickNullableString(rec, ['profile_id']) ? pickString(rec, ['id'], '').trim() : '');
  if (!userId) return null;
  const fullName = cleanDisplayValue(
    pickString(rec, ['full_name', 'fullName', 'display_name', 'name', 'username'], ''),
  );
  const phone = cleanDisplayValue(
    pickString(rec, ['phone', 'phone_number', 'mobile', 'contact_phone'], ''),
  );
  return { userId, fullName, phone };
}

function mapActivationRow(rec: DbRecord): CardActivation {
  const initiatedRaw = pickString(rec, ['initiated_by', 'initiatedBy'], 'owner').toLowerCase();
  return {
    id: pickString(rec, ['id', 'activation_id']),
    cardId: pickString(rec, ['card_id', 'cardId']),
    serialNumber: pickString(rec, ['serial_number', 'serialNumber', 'card_serial']),
    userId: pickString(rec, ['user_id', 'userId', 'owner_id', 'auth_user_id']).trim(),
    userName: cleanDisplayValue(
      pickString(
        rec,
        ['user_name', 'userName', 'owner_name', 'ownerName', 'full_name', 'fullName', 'display_name'],
        '',
      ),
    ),
    userPhone: cleanDisplayValue(
      pickString(rec, ['user_phone', 'userPhone', 'owner_phone', 'ownerPhone', 'phone', 'mobile'], ''),
    ),
    serviceId: pickString(rec, ['service_id', 'serviceId']).trim(),
    serviceNameAr: cleanDisplayValue(
      pickString(rec, ['service_name_ar', 'serviceNameAr', 'service_name', 'serviceName'], ''),
    ),
    serviceNameEn: cleanDisplayValue(
      pickString(rec, ['service_name_en', 'serviceNameEn', 'service_name', 'serviceName'], ''),
    ),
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

export function enrichActivationsWithLookups(
  rows: CardActivation[],
  lookups: {
    servicesById: Map<string, PlatformService>;
    usersByUserId: Map<string, ActivationUserLookupEntry>;
    cardsById: Map<string, QRCard>;
    cardsBySerial: Map<string, QRCard>;
  },
): CardActivation[] {
  const { servicesById, usersByUserId, cardsById, cardsBySerial } = lookups;

  return rows.map((row) => {
    const matchedCard =
      (row.cardId ? cardsById.get(row.cardId) : undefined) ??
      (row.serialNumber ? cardsBySerial.get(row.serialNumber) : undefined);

    const resolvedUserId = row.userId || matchedCard?.ownerId?.trim() || '';
    const matchedUser = resolvedUserId ? usersByUserId.get(resolvedUserId) : undefined;

    const cardOwnerMatches =
      Boolean(matchedCard) &&
      (!resolvedUserId || !matchedCard?.ownerId || matchedCard.ownerId.trim() === resolvedUserId);

    const resolvedServiceId = row.serviceId || matchedCard?.serviceId?.trim() || '';
    const matchedService = resolvedServiceId ? servicesById.get(resolvedServiceId) : undefined;

    const userName =
      row.userName ||
      matchedUser?.fullName ||
      (cardOwnerMatches ? cleanDisplayValue(matchedCard?.ownerName ?? '') : '');
    const userPhone =
      row.userPhone ||
      matchedUser?.phone ||
      (cardOwnerMatches ? cleanDisplayValue(matchedCard?.ownerPhone ?? '') : '');
    const serviceNameAr =
      row.serviceNameAr ||
      cleanDisplayValue(matchedService?.nameAr ?? '') ||
      cleanDisplayValue(matchedCard?.serviceNameAr ?? '');
    const serviceNameEn =
      row.serviceNameEn ||
      cleanDisplayValue(matchedService?.nameEn ?? '') ||
      cleanDisplayValue(matchedCard?.serviceNameEn ?? '');

    return {
      ...row,
      userId: resolvedUserId,
      userName,
      userPhone,
      serviceId: resolvedServiceId,
      serviceNameAr,
      serviceNameEn,
    };
  });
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

    const needsOwnerLookup = mapped.some((item) => !item.userName || !item.userPhone);
    const needsServiceLookup = mapped.some((item) => !item.serviceNameAr || !item.serviceNameEn);
    const needsCardLookup = mapped.some((item) => !item.serviceId || !item.userId || !item.userName || !item.serviceNameAr);

    let enriched = mapped;
    if (mapped.length > 0 && (needsOwnerLookup || needsServiceLookup || needsCardLookup)) {
      const [servicesResult, usersResult, cardsResult] = await Promise.all([
        needsServiceLookup || needsCardLookup
          ? servicesService
              .listServices()
              .then((res) => res.data)
              .catch(() => [] as PlatformService[])
          : Promise.resolve([] as PlatformService[]),
        needsOwnerLookup
          ? callListRpc<unknown>('admin_list_users')
              .then((res) => asRecordArray(res, ['users', 'profiles']))
              .catch(() => [] as DbRecord[])
          : Promise.resolve([] as DbRecord[]),
        needsCardLookup
          ? cardsService
              .listCards()
              .then((res) => res.data)
              .catch(() => [] as QRCard[])
          : Promise.resolve([] as QRCard[]),
      ]);

      const servicesById = new Map<string, PlatformService>();
      for (const srv of servicesResult) {
        if (srv.id) servicesById.set(srv.id.trim(), srv);
      }

      const usersByUserId = new Map<string, ActivationUserLookupEntry>();
      for (const uRec of usersResult) {
        const entry = mapUserLookupRow(uRec);
        if (entry) usersByUserId.set(entry.userId, entry);
      }

      const cardsById = new Map<string, QRCard>();
      const cardsBySerial = new Map<string, QRCard>();
      for (const card of cardsResult) {
        if (card.id) cardsById.set(card.id.trim(), card);
        if (card.serialNumber) cardsBySerial.set(card.serialNumber.trim(), card);
      }

      enriched = enrichActivationsWithLookups(mapped, {
        servicesById,
        usersByUserId,
        cardsById,
        cardsBySerial,
      });
    }

    const query = filters.search?.trim().toLowerCase() ?? '';
    const filtered = enriched.filter((item) => {
      if (query) {
        const matches =
          item.serialNumber.toLowerCase().includes(query) ||
          item.userName.toLowerCase().includes(query) ||
          item.userPhone.toLowerCase().includes(query) ||
          item.userId.toLowerCase().includes(query) ||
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
