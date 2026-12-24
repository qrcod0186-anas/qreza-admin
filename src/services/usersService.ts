import {
  callAdminRpc,
  callListRpc,
  getEdgeFunctionUrl,
  requireSupabase,
} from '@/src/lib/supabase';
import type {
  AuthLookupStatus,
  CardActivation,
  PlatformService,
  PlatformUser,
  QRCard,
  ServiceResult,
  UserAccountStatus,
  UserActivationHistoryItem,
  UserFilterParams,
  UserOwnedCardSummary,
  UserOwnershipHistoryItem,
  UsersDirectoryData,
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
import { activationsService } from './activationsService';
import { cardsService } from './cardsService';
import { servicesService } from './servicesService';

export const ADMIN_LIST_AUTH_USERS_ENDPOINT = 'admin-list-auth-users';

interface AuthUserMetadataRow {
  user_id: string;
  email: string | null;
  phone: string | null;
  full_name: string | null;
  email_confirmed_at: string | null;
  created_at: string | null;
  last_sign_in_at: string | null;
  banned_until: string | null;
}

function isFutureDate(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) && ms > Date.now();
}

function normalizeUserStatus(
  rec: DbRecord,
  authInfo?: AuthUserMetadataRow,
): UserAccountStatus {
  const rawStatus = pickString(rec, ['status', 'account_status', 'profile_status'], '').toLowerCase();
  if (rawStatus === 'suspended' || rawStatus === 'blocked' || rawStatus === 'disabled' || rawStatus === 'banned') {
    return 'suspended';
  }
  if (rawStatus === 'pending_verification' || rawStatus === 'pending') {
    return 'pending_verification';
  }
  if (rawStatus === 'active') {
    return authInfo && isFutureDate(authInfo.banned_until) ? 'suspended' : 'active';
  }

  if (pickBoolean(rec, ['is_suspended', 'is_blocked'], false)) {
    return 'suspended';
  }

  if (authInfo && isFutureDate(authInfo.banned_until)) {
    return 'suspended';
  }

  const isActive = pickBoolean(rec, ['is_active', 'isActive', 'active'], true);
  return isActive ? 'active' : 'suspended';
}

function mapInlineOwnedCards(raw: unknown): UserOwnedCardSummary[] {
  return asRecordArray(raw, ['cards', 'owned_cards']).map((c) => ({
    cardId: pickString(c, ['card_id', 'cardId', 'id']),
    serialNumber: pickString(c, ['serial_number', 'serialNumber']),
    batchCode: pickNullableString(c, ['batch_code', 'batchCode']),
    serviceId: pickString(c, ['service_id', 'serviceId']),
    serviceNameAr: pickString(c, ['service_name_ar', 'serviceNameAr', 'service_name'], ''),
    serviceNameEn: pickString(c, ['service_name_en', 'serviceNameEn', 'service_name'], ''),
    status: pickString(c, ['status'], 'active'),
    scanCount: pickNumber(c, ['scan_count', 'scanCount', 'total_scans'], 0),
    activatedAt: pickNullableString(c, ['activated_at', 'activatedAt']),
    createdAt: pickString(c, ['created_at', 'createdAt']),
    lastScanAt: pickNullableString(c, ['last_scan_at', 'lastScanAt']),
  }));
}

function mapInlineOwnershipHistory(raw: unknown): UserOwnershipHistoryItem[] {
  return asRecordArray(raw, ['ownership_history', 'history']).map((item, idx) => {
    const evt = pickString(item, ['event_type', 'eventType'], 'activated').toLowerCase();
    const normalizedEvt: UserOwnershipHistoryItem['eventType'] =
      evt === 'transferred' || evt === 'deactivated' || evt === 'assigned' ? evt : 'activated';
    return {
      id: pickString(item, ['id'], `rpc_hist_${idx}`),
      cardId: pickString(item, ['card_id', 'cardId']),
      serialNumber: pickString(item, ['serial_number', 'serialNumber']),
      serviceId: pickString(item, ['service_id', 'serviceId']),
      serviceNameAr: pickString(item, ['service_name_ar', 'serviceNameAr', 'service_name'], ''),
      serviceNameEn: pickString(item, ['service_name_en', 'serviceNameEn', 'service_name'], ''),
      cardStatus: pickString(item, ['status', 'card_status'], ''),
      eventType: normalizedEvt,
      occurredAt: pickString(item, ['occurred_at', 'occurredAt', 'created_at']),
      source: 'rpc',
    };
  });
}

export function classifyAuthLookupHttpError(
  status: number,
  body: DbRecord,
): Exclude<AuthLookupStatus, 'connected' | 'rpc_provided'> {
  const code = pickString(body, ['code'], '').trim().toUpperCase();

  if (status === 404) {
    return 'edge_function_not_deployed';
  }
  if (status === 401) {
    return 'auth_required';
  }
  if (code === 'ORIGIN_NOT_ALLOWED' || code === 'ALLOWED_ORIGIN_NOT_CONFIGURED') {
    return 'cors_blocked';
  }
  if (status === 403) {
    return 'permission_denied';
  }
  if (status === 503 || code === 'SERVER_CONFIG_MISSING') {
    return 'server_misconfigured';
  }
  return 'unavailable';
}

interface AuthUsersFetchOutcome {
  status: AuthLookupStatus;
  truncated: boolean;
  map: Map<string, AuthUserMetadataRow>;
}

async function fetchAuthUsersMap(): Promise<AuthUsersFetchOutcome> {
  try {
    const client = requireSupabase();
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    const token = sessionData.session?.access_token;
    if (sessionError || !token) {
      return { status: 'auth_required', truncated: false, map: new Map() };
    }

    const { url, anonKey } = getEdgeFunctionUrl(ADMIN_LIST_AUTH_USERS_ENDPOINT);
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });

    if (!response.ok) {
      const errorBody = asRecord(await response.json().catch(() => ({})));
      return {
        status: classifyAuthLookupHttpError(response.status, errorBody),
        truncated: false,
        map: new Map(),
      };
    }

    const payload = asRecord(await response.json().catch(() => ({})));
    const rows = asRecordArray(payload, ['users']);
    const truncated = pickBoolean(payload, ['truncated'], false);
    const map = new Map<string, AuthUserMetadataRow>();

    for (const row of rows) {
      const userId = pickString(row, ['user_id', 'id']).trim();
      if (!userId) continue;
      map.set(userId, {
        user_id: userId,
        email: pickNullableString(row, ['email']),
        phone: pickNullableString(row, ['phone']),
        full_name: pickNullableString(row, ['full_name', 'name']),
        email_confirmed_at: pickNullableString(row, ['email_confirmed_at']),
        created_at: pickNullableString(row, ['created_at']),
        last_sign_in_at: pickNullableString(row, ['last_sign_in_at']),
        banned_until: pickNullableString(row, ['banned_until']),
      });
    }

    return { status: 'connected', truncated, map };
  } catch {
    return { status: 'unavailable', truncated: false, map: new Map() };
  }
}

function buildUserRecord(params: {
  rec: DbRecord;
  authMap: Map<string, AuthUserMetadataRow>;
  cardsByUser: Map<string, QRCard[]>;
  activationsByUser: Map<string, CardActivation[]>;
  serviceById: Map<string, PlatformService>;
}): { user: PlatformUser; hadInlineOwnershipHistory: boolean } {
  const { rec, authMap, cardsByUser, activationsByUser, serviceById } = params;

  // Prefer canonical user_id (auth user UUID) before generic profile id
  const userId = pickString(rec, ['user_id', 'auth_user_id', 'id', 'profile_id']).trim();
  const rawRowId = pickNullableString(rec, ['profile_id', 'id'])?.trim() ?? null;
  const profileId = rawRowId && rawRowId !== userId ? rawRowId : null;

  // Always match Auth records strictly by canonical auth user_id (never profileId).
  const authInfo = userId ? authMap.get(userId) : undefined;

  const fullName =
    pickString(rec, ['full_name', 'fullName', 'display_name', 'name', 'username'], '') ||
    (authInfo?.full_name ?? '');
  const email =
    pickString(rec, ['email', 'auth_email', 'user_email'], '') ||
    (authInfo?.email ?? '');
  const phone =
    pickString(rec, ['phone', 'phone_number', 'mobile', 'contact_phone'], '') ||
    (authInfo?.phone ?? '');
  const city = pickString(rec, ['city', 'location', 'region', 'country'], '');
  const joinedAt =
    pickString(rec, ['created_at', 'joined_at', 'joinedAt', 'registered_at'], '') ||
    (authInfo?.created_at ?? '');
  const lastActiveAt =
    pickNullableString(rec, ['last_active_at', 'lastActiveAt', 'last_sign_in_at', 'updated_at']) ??
    authInfo?.last_sign_in_at ??
    null;

  // Combine inline owned_cards + admin_list_cards matched by user_id (or profileId fallback)
  const cardByKey = new Map<string, UserOwnedCardSummary>();
  for (const inlineCard of mapInlineOwnedCards(rec.owned_cards ?? rec.cards)) {
    const srv = inlineCard.serviceId ? serviceById.get(inlineCard.serviceId) : undefined;
    const key = inlineCard.cardId || inlineCard.serialNumber;
    if (!key) continue;
    cardByKey.set(key, {
      ...inlineCard,
      serviceNameAr: inlineCard.serviceNameAr || srv?.nameAr || '',
      serviceNameEn: inlineCard.serviceNameEn || srv?.nameEn || '',
    });
  }

  const relatedCards = [
    ...(cardsByUser.get(userId) ?? []),
    ...(profileId ? (cardsByUser.get(profileId) ?? []) : []),
  ];
  for (const card of relatedCards) {
    const srv = card.serviceId ? serviceById.get(card.serviceId) : undefined;
    const key = card.id || card.serialNumber;
    if (!key) continue;
    cardByKey.set(key, {
      cardId: card.id,
      serialNumber: card.serialNumber,
      batchCode: card.batchCode,
      serviceId: card.serviceId,
      serviceNameAr: card.serviceNameAr || srv?.nameAr || '',
      serviceNameEn: card.serviceNameEn || srv?.nameEn || '',
      status: card.status,
      scanCount: card.scanCount,
      activatedAt: card.activatedAt,
      createdAt: card.createdAt,
      lastScanAt: card.lastScanAt,
    });
  }
  const ownedCards = Array.from(cardByKey.values());

  // Activation & deactivation history from admin_list_activations linked by user_id
  const relatedActivations = [
    ...(activationsByUser.get(userId) ?? []),
    ...(profileId ? (activationsByUser.get(profileId) ?? []) : []),
  ];
  const actByKey = new Map<string, UserActivationHistoryItem>();
  for (const act of relatedActivations) {
    const srv = act.serviceId ? serviceById.get(act.serviceId) : undefined;
    const key = act.id || `${act.cardId}:${act.activatedAt}`;
    const resolvedAr = act.serviceNameAr && act.serviceNameAr !== '—' ? act.serviceNameAr : srv?.nameAr || '';
    const resolvedEn = act.serviceNameEn && act.serviceNameEn !== '—' ? act.serviceNameEn : srv?.nameEn || '';
    const reason = act.deactivationReasonAr || act.deactivationReasonEn || null;

    actByKey.set(key, {
      id: act.id,
      cardId: act.cardId,
      serialNumber: act.serialNumber,
      serviceId: act.serviceId,
      serviceNameAr: resolvedAr,
      serviceNameEn: resolvedEn,
      status: act.status,
      activatedAt: act.activatedAt,
      deactivatedAt: act.deactivatedAt ?? null,
      deactivationReason: reason,
      initiatedBy: act.initiatedBy,
    });
  }
  const activationHistory = Array.from(actByKey.values()).sort((a, b) =>
    b.activatedAt.localeCompare(a.activatedAt),
  );

  // Derive linked services from inline enabled_services + ownedCards + activationHistory
  const servicesMap = new Map<
    string,
    { id: string; serviceCode?: string; nameAr: string; nameEn: string }
  >();
  for (const srvRaw of asRecordArray(rec.enabled_services ?? rec.services)) {
    const sId = pickString(srvRaw, ['id', 'service_id']);
    const ref = sId ? serviceById.get(sId) : undefined;
    const nameAr =
      pickString(srvRaw, ['service_name_ar', 'name_ar', 'nameAr', 'name'], '') || ref?.nameAr || '';
    const nameEn =
      pickString(srvRaw, ['service_name_en', 'name_en', 'nameEn', 'name'], '') || ref?.nameEn || '';
    const key = sId || nameEn || nameAr;
    if (!key) continue;
    servicesMap.set(key, {
      id: sId || key,
      serviceCode: ref?.serviceCode,
      nameAr,
      nameEn,
    });
  }

  for (const card of ownedCards) {
    const srv = card.serviceId ? serviceById.get(card.serviceId) : undefined;
    const key = card.serviceId || card.serviceNameEn || card.serviceNameAr;
    if (!key) continue;
    if (!servicesMap.has(key)) {
      servicesMap.set(key, {
        id: card.serviceId || key,
        serviceCode: srv?.serviceCode,
        nameAr: card.serviceNameAr || srv?.nameAr || '',
        nameEn: card.serviceNameEn || srv?.nameEn || '',
      });
    }
  }

  for (const act of activationHistory) {
    const srv = act.serviceId ? serviceById.get(act.serviceId) : undefined;
    const key = act.serviceId || act.serviceNameEn || act.serviceNameAr;
    if (!key) continue;
    if (!servicesMap.has(key)) {
      servicesMap.set(key, {
        id: act.serviceId || key,
        serviceCode: srv?.serviceCode,
        nameAr: act.serviceNameAr || srv?.nameAr || '',
        nameEn: act.serviceNameEn || srv?.nameEn || '',
      });
    }
  }

  // Ownership history: prefer explicit RPC records, supplemented with derived card/activation lifecycle
  const inlineHistory = mapInlineOwnershipHistory(rec.ownership_history ?? rec.activation_history);
  const hadInlineOwnershipHistory = inlineHistory.length > 0;
  const ownershipByKey = new Map<string, UserOwnershipHistoryItem>();

  for (const item of inlineHistory) {
    const srv = item.serviceId ? serviceById.get(item.serviceId) : undefined;
    const cardStatus =
      item.cardStatus ||
      ownedCards.find((c) => c.serialNumber === item.serialNumber)?.status ||
      '';
    const key = `${item.serialNumber}|${item.eventType}|${item.occurredAt}`;
    ownershipByKey.set(key, {
      ...item,
      cardStatus,
      serviceNameAr: item.serviceNameAr || srv?.nameAr || '',
      serviceNameEn: item.serviceNameEn || srv?.nameEn || '',
      source: 'rpc',
    });
  }

  for (const act of activationHistory) {
    const cardStatus = ownedCards.find((c) => c.cardId === act.cardId || c.serialNumber === act.serialNumber)?.status ?? act.status;
    if (act.activatedAt) {
      const k = `${act.serialNumber}|activated|${act.activatedAt}`;
      if (!ownershipByKey.has(k)) {
        ownershipByKey.set(k, {
          id: `derived_act_${act.id}`,
          cardId: act.cardId,
          serialNumber: act.serialNumber,
          serviceId: act.serviceId,
          serviceNameAr: act.serviceNameAr,
          serviceNameEn: act.serviceNameEn,
          cardStatus,
          eventType: 'activated',
          occurredAt: act.activatedAt,
          source: 'derived',
        });
      }
    }
    if (act.deactivatedAt || act.status === 'revoked') {
      const ts = act.deactivatedAt || act.activatedAt;
      const k = `${act.serialNumber}|deactivated|${ts}`;
      if (!ownershipByKey.has(k)) {
        ownershipByKey.set(k, {
          id: `derived_deact_${act.id}`,
          cardId: act.cardId,
          serialNumber: act.serialNumber,
          serviceId: act.serviceId,
          serviceNameAr: act.serviceNameAr,
          serviceNameEn: act.serviceNameEn,
          cardStatus,
          eventType: 'deactivated',
          occurredAt: ts,
          source: 'derived',
        });
      }
    }
  }

  for (const card of ownedCards) {
    const hasEntry = Array.from(ownershipByKey.values()).some(
      (h) => h.serialNumber === card.serialNumber,
    );
    if (!hasEntry) {
      const ts = card.activatedAt || card.createdAt || '';
      const k = `${card.serialNumber}|assigned|${ts}`;
      ownershipByKey.set(k, {
        id: `derived_own_${card.cardId}`,
        cardId: card.cardId,
        serialNumber: card.serialNumber,
        serviceId: card.serviceId,
        serviceNameAr: card.serviceNameAr,
        serviceNameEn: card.serviceNameEn,
        cardStatus: card.status,
        eventType: card.activatedAt ? 'activated' : 'assigned',
        occurredAt: ts,
        source: 'derived',
      });
    }
  }

  const ownershipHistory = Array.from(ownershipByKey.values()).sort((a, b) =>
    b.occurredAt.localeCompare(a.occurredAt),
  );

  const ownedCardsCount = Math.max(
    ownedCards.length,
    pickNumber(rec, ['active_cards_count', 'owned_cards_count', 'cards_count'], ownedCards.length),
  );

  return {
    hadInlineOwnershipHistory,
    user: {
      id: userId,
      profileId,
      fullName,
      email,
      emailConfirmedAt: authInfo?.email_confirmed_at ?? null,
      phone,
      status: normalizeUserStatus(rec, authInfo),
      ownedCardsCount,
      enabledServices: Array.from(servicesMap.values()),
      ownedCards,
      ownershipHistory,
      activationHistory,
      joinedAt,
      lastActiveAt,
      city,
    },
  };
}

function filterUsers(users: PlatformUser[], filters: UserFilterParams): PlatformUser[] {
  const query = filters.search?.trim().toLowerCase() ?? '';
  return users.filter((user) => {
    if (query) {
      const matchesId = user.id.toLowerCase().includes(query);
      const matchesProfileId = (user.profileId ?? '').toLowerCase().includes(query);
      const matchesName = user.fullName.toLowerCase().includes(query);
      const matchesEmail = user.email.toLowerCase().includes(query);
      const matchesPhone = user.phone.toLowerCase().includes(query);
      if (!matchesId && !matchesProfileId && !matchesName && !matchesEmail && !matchesPhone) {
        return false;
      }
    }
    if (filters.status && filters.status !== 'all' && user.status !== filters.status) {
      return false;
    }
    return true;
  });
}

export const usersService = {
  async getUsersDirectory(
    filters: UserFilterParams = {},
  ): Promise<ServiceResult<UsersDirectoryData>> {
    // Load base profiles without p_search so searches by Auth email or user_id never drop rows prematurely.
    const [usersRaw, cardsOutcome, activationsOutcome, servicesOutcome, authOutcome] =
      await Promise.all([
        callListRpc<unknown>('admin_list_users'),
        cardsService
          .listCards()
          .then((res) => ({ ok: true as const, data: res.data }))
          .catch(() => ({ ok: false as const, data: [] as QRCard[] })),
        activationsService
          .listActivations()
          .then((res) => ({ ok: true as const, data: res.data }))
          .catch(() => ({ ok: false as const, data: [] as CardActivation[] })),
        servicesService
          .listServices()
          .then((res) => ({ ok: true as const, data: res.data }))
          .catch(() => ({ ok: false as const, data: [] as PlatformService[] })),
        fetchAuthUsersMap(),
      ]);

    const serviceById = new Map<string, PlatformService>();
    for (const srv of servicesOutcome.data) {
      if (srv.id) serviceById.set(srv.id, srv);
    }

    const cardsByUser = new Map<string, QRCard[]>();
    for (const card of cardsOutcome.data) {
      if (!card.ownerId) continue;
      const list = cardsByUser.get(card.ownerId) ?? [];
      list.push(card);
      cardsByUser.set(card.ownerId, list);
    }

    const activationsByUser = new Map<string, CardActivation[]>();
    for (const act of activationsOutcome.data) {
      if (!act.userId) continue;
      const list = activationsByUser.get(act.userId) ?? [];
      list.push(act);
      activationsByUser.set(act.userId, list);
    }

    const rawRecords = asRecordArray(usersRaw, ['users', 'profiles']);
    let hasExplicitOwnershipHistory = false;
    let hasRpcEmail = false;

    const enrichedUsers = rawRecords.map((rec) => {
      if (pickNullableString(rec, ['email', 'auth_email', 'user_email'])) {
        hasRpcEmail = true;
      }
      const { user, hadInlineOwnershipHistory } = buildUserRecord({
        rec,
        authMap: authOutcome.map,
        cardsByUser,
        activationsByUser,
        serviceById,
      });
      if (hadInlineOwnershipHistory) {
        hasExplicitOwnershipHistory = true;
      }
      return user;
    });

    const filteredUsers = filterUsers(enrichedUsers, filters);

    // Never hide an Edge Function failure just because profiles returned some emails.
    const authLookupStatus: AuthLookupStatus = authOutcome.status;

    return {
      data: {
        users: filteredUsers,
        authLookupStatus,
        authLookupTruncated: authOutcome.truncated,
        hasRpcEmailFallback: hasRpcEmail,
        cardsLookupOk: cardsOutcome.ok,
        activationsLookupOk: activationsOutcome.ok,
        servicesLookupOk: servicesOutcome.ok,
        hasExplicitOwnershipHistory,
      },
      isDemoData: false,
    };
  },

  async listUsers(filters: UserFilterParams = {}): Promise<ServiceResult<PlatformUser[]>> {
    const dir = await usersService.getUsersDirectory(filters);
    return {
      data: dir.data.users,
      isDemoData: false,
    };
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
    const hasId = Boolean(pickNullableString(rec, ['user_id', 'auth_user_id', 'id', 'profile_id']));
    if (!hasId) {
      return { data: null, isDemoData: false };
    }
    const { user } = buildUserRecord({
      rec,
      authMap: new Map(),
      cardsByUser: new Map(),
      activationsByUser: new Map(),
      serviceById: new Map(),
    });
    return {
      data: user,
      isDemoData: false,
    };
  },
};
