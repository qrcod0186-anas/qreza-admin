import { callAdminRpc, callListRpc } from '@/src/lib/supabase';
import type {
  PlatformUser,
  ServiceResult,
  UserAccountStatus,
  UserFilterParams,
  UserOwnedCardSummary,
  UserOwnershipHistoryItem,
} from '@/src/types';
import {
  asRecord,
  asRecordArray,
  pickBoolean,
  pickNullableString,
  pickNumber,
  pickString,
  type DbRecord,
} from '@/src/utils/mappers';

function normalizeUserStatus(rec: DbRecord): UserAccountStatus {
  const rawStatus = pickString(rec, ['status', 'account_status'], '').toLowerCase();
  if (rawStatus === 'suspended' || rawStatus === 'blocked' || rawStatus === 'disabled') {
    return 'suspended';
  }
  if (rawStatus === 'pending_verification' || rawStatus === 'pending') {
    return 'pending_verification';
  }
  if (rawStatus === 'active') return 'active';

  const isActive = pickBoolean(rec, ['is_active', 'isActive'], true);
  return isActive ? 'active' : 'suspended';
}

function mapOwnedCards(raw: unknown): UserOwnedCardSummary[] {
  return asRecordArray(raw).map((c) => ({
    cardId: pickString(c, ['card_id', 'cardId', 'id']),
    serialNumber: pickString(c, ['serial_number', 'serialNumber']),
    serviceNameAr: pickString(c, ['service_name_ar', 'serviceNameAr', 'service_name'], '—'),
    serviceNameEn: pickString(c, ['service_name_en', 'serviceNameEn', 'service_name'], '—'),
    status: pickString(c, ['status'], 'active'),
    activatedAt: pickString(c, ['activated_at', 'activatedAt']),
  }));
}

function mapOwnershipHistory(raw: unknown): UserOwnershipHistoryItem[] {
  return asRecordArray(raw).map((item, idx) => {
    const evt = pickString(item, ['event_type', 'eventType'], 'activated');
    const normalizedEvt: 'activated' | 'transferred' | 'deactivated' =
      evt === 'transferred' || evt === 'deactivated' ? evt : 'activated';
    return {
      id: pickString(item, ['id'], `hist_${idx}`),
      serialNumber: pickString(item, ['serial_number', 'serialNumber']),
      serviceNameAr: pickString(item, ['service_name_ar', 'serviceNameAr'], '—'),
      serviceNameEn: pickString(item, ['service_name_en', 'serviceNameEn'], '—'),
      eventType: normalizedEvt,
      occurredAt: pickString(item, ['occurred_at', 'occurredAt', 'created_at']),
    };
  });
}

function mapUserRow(rec: DbRecord): PlatformUser {
  const enabledServicesRaw = asRecordArray(rec.enabled_services ?? rec.services);
  const ownedCards = mapOwnedCards(rec.owned_cards ?? rec.cards);
  const activeCount = pickNumber(
    rec,
    ['active_cards_count', 'owned_cards_count', 'cards_count'],
    ownedCards.length,
  );

  return {
    id: pickString(rec, ['id', 'user_id', 'profile_id']),
    fullName: pickString(rec, ['full_name', 'fullName', 'display_name', 'name'], '—'),
    email: pickString(rec, ['email'], '—'),
    phone: pickString(rec, ['phone', 'phone_number', 'mobile'], '—'),
    status: normalizeUserStatus(rec),
    ownedCardsCount: activeCount,
    enabledServices: enabledServicesRaw.map((srv) => ({
      id: pickString(srv, ['id', 'service_id']),
      nameAr: pickString(srv, ['name_ar', 'nameAr', 'name'], '—'),
      nameEn: pickString(srv, ['name_en', 'nameEn', 'name'], '—'),
    })),
    ownedCards,
    ownershipHistory: mapOwnershipHistory(rec.ownership_history ?? rec.activation_history),
    joinedAt: pickString(rec, ['created_at', 'joined_at', 'joinedAt']),
    lastActiveAt: pickNullableString(rec, ['last_active_at', 'lastActiveAt', 'updated_at']),
    city: pickString(rec, ['city', 'location'], '—'),
  };
}

export const usersService = {
  async listUsers(filters: UserFilterParams = {}): Promise<ServiceResult<PlatformUser[]>> {
    const rpcPayload: Record<string, unknown> = {};
    if (filters.search?.trim()) rpcPayload.p_search = filters.search.trim();
    if (filters.status && filters.status !== 'all') rpcPayload.p_status = filters.status;

    const raw = await callListRpc<unknown>('admin_list_users', rpcPayload);
    const mapped = asRecordArray(raw).map(mapUserRow);

    const query = filters.search?.trim().toLowerCase() ?? '';
    const filtered = mapped.filter((user) => {
      if (query) {
        const matches =
          user.id.toLowerCase().includes(query) ||
          user.fullName.toLowerCase().includes(query) ||
          user.email.toLowerCase().includes(query) ||
          user.phone.toLowerCase().includes(query);
        if (!matches) return false;
      }
      if (filters.status && filters.status !== 'all' && user.status !== filters.status) {
        return false;
      }
      return true;
    });

    return { data: filtered, isDemoData: false };
  },

  async updateUserStatus(
    userId: string,
    status: UserAccountStatus,
    reason?: string,
  ): Promise<ServiceResult<PlatformUser | null>> {
    const raw = await callAdminRpc<unknown>('admin_set_user_status', {
      p_user_id: userId,
      p_status: status,
      p_reason: reason?.trim() || null,
    });
    const rec = asRecord(raw);
    const hasId = Boolean(pickNullableString(rec, ['id', 'user_id', 'profile_id']));
    return {
      data: hasId ? mapUserRow(rec) : null,
      isDemoData: false,
    };
  },
};
