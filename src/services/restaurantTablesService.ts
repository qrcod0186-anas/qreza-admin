import type { SupabaseClient } from '@supabase/supabase-js';
import { requireSupabase, SupabaseIntegrationError } from '@/src/lib/supabase';
import { fetchCardsPageWithRpc } from '@/src/services/cardsService';
import { toRestaurantIntegrationError } from '@/src/services/restaurantsService';
import type {
  AssignableQrCard,
  CardsPageResult,
  RestaurantRegistrationStatus,
  RestaurantTableFormInput,
  RestaurantTablePermissionContext,
  RestaurantTableRecord,
  RestaurantTableValidationErrorCode,
  ServiceResult,
  TableRestaurantOption,
} from '@/src/types';
import {
  asRecord,
  pickBoolean,
  pickNullableString,
  pickNumber,
  pickString,
  type DbRecord,
} from '@/src/utils/mappers';

/**
 * Explicit column projections for Phase 4 Restaurant Tables.
 * ZERO select('*') usage and ZERO direct queries against public.qr_cards.
 */
export const TABLE_RESTAURANT_SELECT_COLUMNS = [
  'id',
  'restaurant_name',
  'legal_name',
  'registration_status',
  'service_id',
  'created_at',
].join(', ');

export const RESTAURANT_TABLE_SELECT_COLUMNS = [
  'id',
  'restaurant_id',
  'table_number',
  'table_name',
  'seats',
  'qr_card_id',
  'sort_order',
  'is_active',
  'archived_at',
  'created_at',
  'updated_at',
].join(', ');

export const ASSIGNED_QR_LINKS_SELECT_COLUMNS = 'id, qr_card_id';

export const QR_PICKER_PAGE_SIZE = 50;

const VALID_STATUSES: RestaurantRegistrationStatus[] = [
  'pending',
  'approved',
  'rejected',
  'suspended',
];

function normalizeStatus(raw: string): RestaurantRegistrationStatus {
  const lower = raw.trim().toLowerCase();
  if (VALID_STATUSES.includes(lower as RestaurantRegistrationStatus)) {
    return lower as RestaurantRegistrationStatus;
  }
  return 'pending';
}

function normalizeOptionalText(value?: string | null): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseStrictInteger(raw: number | string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const str = typeof raw === 'number' ? String(raw) : raw.trim();
  if (!str || !/^-?\d+$/.test(str)) return null;
  const num = Number(str);
  if (!Number.isSafeInteger(num)) return null;
  return num;
}

function filterRecordArray(raw: unknown): DbRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is DbRecord => Boolean(item && typeof item === 'object' && !Array.isArray(item)),
  );
}

function assertRestaurantsPermission(perms?: RestaurantTablePermissionContext): void {
  if (perms && !perms.canManageRestaurants) {
    throw new SupabaseIntegrationError(
      'Permission denied: restaurants.manage is required to manage restaurant tables.',
      '42501',
    );
  }
}

function assertQrAssignmentPermissions(perms?: RestaurantTablePermissionContext): void {
  if (perms && (!perms.canManageRestaurants || !perms.canManageCards)) {
    throw new SupabaseIntegrationError(
      'Permission denied: both restaurants.manage and cards.manage are required to assign or unlink QR cards.',
      '42501',
    );
  }
}

/**
 * Normalizes Postgres, RLS, UNIQUE, FK, and custom trigger errors into safe,
 * user-friendly messages without exposing raw SQL internals.
 */
export function toTableIntegrationError(
  error: unknown,
  fallback = 'Restaurant table operation failed.',
): SupabaseIntegrationError {
  if (error instanceof SupabaseIntegrationError) return error;

  const rec = asRecord(error);
  const code = pickNullableString(rec, ['code']) ?? undefined;
  const rawMessage = pickNullableString(rec, ['message', 'details', 'hint']) ?? fallback;
  const lower = rawMessage.toLowerCase();

  if (lower.includes('qr_card_assignment_requires_cards_manage')) {
    return new SupabaseIntegrationError(
      'Assigning or unlinking a QR card requires both restaurants.manage and cards.manage permissions.',
      'QR_PERMISSION_REQUIRED',
    );
  }

  if (
    lower.includes('restaurant_table_qr_card_validate') ||
    lower.includes('invalid qr card') ||
    lower.includes('wrong service') ||
    lower.includes('card service') ||
    lower.includes('card status')
  ) {
    return new SupabaseIntegrationError(
      'The selected QR card is not valid for this restaurant service or status.',
      'QR_CARD_INVALID',
    );
  }

  if (code === '23505') {
    return new SupabaseIntegrationError(
      'This QR card is already linked to another table. Please reload the available cards list and choose a different card.',
      '23505',
    );
  }

  if (code === '23503') {
    return new SupabaseIntegrationError(
      'The referenced restaurant or QR card could not be validated by database constraints.',
      '23503',
    );
  }

  if (code === '42501' || code === 'PGRST301') {
    return new SupabaseIntegrationError(
      'Database permissions or RLS policy denied this action. No changes were applied.',
      code,
    );
  }

  return toRestaurantIntegrationError({ message: fallback, code });
}

// ---------- Mappers ----------

export function mapTableRestaurantOption(rec: DbRecord): TableRestaurantOption {
  return {
    id: pickString(rec, ['id']),
    restaurantName: pickString(rec, ['restaurant_name'], ''),
    legalName: pickNullableString(rec, ['legal_name']),
    registrationStatus: normalizeStatus(pickString(rec, ['registration_status'], 'pending')),
    serviceId: pickNullableString(rec, ['service_id']),
    createdAt: pickString(rec, ['created_at'], ''),
  };
}

export function mapRestaurantTableRow(rec: DbRecord): RestaurantTableRecord {
  return {
    id: pickString(rec, ['id']),
    restaurantId: pickString(rec, ['restaurant_id']),
    tableNumber: pickString(rec, ['table_number'], ''),
    tableName: pickNullableString(rec, ['table_name']),
    seats: pickNumber(rec, ['seats'], 2),
    qrCardId: pickNullableString(rec, ['qr_card_id']),
    sortOrder: pickNumber(rec, ['sort_order'], 0),
    isActive: pickBoolean(rec, ['is_active'], true),
    archivedAt: pickNullableString(rec, ['archived_at']),
    createdAt: pickString(rec, ['created_at'], ''),
    updatedAt: pickString(rec, ['updated_at'], ''),
  };
}

// ---------- Validation ----------

export interface TableValidationResult {
  valid: boolean;
  errors: Partial<
    Record<'tableNumber' | 'tableName' | 'seats' | 'sortOrder', RestaurantTableValidationErrorCode>
  >;
  payload: {
    table_number: string;
    table_name: string | null;
    seats: number;
    sort_order: number;
    is_active: boolean;
  };
}

/**
 * Validates and builds strictly the 5 general editable fields for public.restaurant_tables.
 * Never includes id, restaurant_id, created_at, updated_at, or qr_card_id.
 */
export function validateRestaurantTableForm(
  input: RestaurantTableFormInput,
): TableValidationResult {
  const errors: TableValidationResult['errors'] = {};

  const tableNumber = (input.tableNumber ?? '').trim();
  if (!tableNumber) {
    errors.tableNumber = 'required';
  } else if (tableNumber.length > 32) {
    errors.tableNumber = 'invalid_table_number_length';
  }

  const tableName = normalizeOptionalText(input.tableName);
  if (tableName && tableName.length > 160) {
    errors.tableName = 'too_long';
  }

  const seats = parseStrictInteger(input.seats);
  if (seats === null || seats < 1 || seats > 100) {
    errors.seats = 'invalid_seats';
  }

  const sortOrder = parseStrictInteger(input.sortOrder);
  if (sortOrder === null || sortOrder < 0) {
    errors.sortOrder = 'invalid_integer';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    payload: {
      table_number: tableNumber,
      table_name: tableName,
      seats: seats ?? 2,
      sort_order: sortOrder ?? 0,
      is_active: Boolean(input.isActive),
    },
  };
}

// ---------- Ownership & Conflict Helpers ----------

async function assertTableBelongsToRestaurant(
  client: SupabaseClient,
  tableId: string,
  restaurantId: string,
): Promise<DbRecord> {
  const { data, error } = await client
    .from('restaurant_tables')
    .select(RESTAURANT_TABLE_SELECT_COLUMNS)
    .eq('id', tableId)
    .eq('restaurant_id', restaurantId)
    .maybeSingle();

  if (error) throw toTableIntegrationError(error, 'Failed to verify restaurant table.');
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new SupabaseIntegrationError(
      'Table was not found under the selected restaurant.',
      'OWNERSHIP_MISMATCH',
    );
  }
  return asRecord(data);
}

function throwTableConflict(expectedUpdatedAt?: string | null): never {
  throw new SupabaseIntegrationError(
    expectedUpdatedAt
      ? 'Update affected 0 rows. This table may have been modified concurrently or denied by RLS policies. Please reload and try again.'
      : 'Update affected 0 rows. The table may not belong to this restaurant or RLS policies denied this update. Please reload and try again.',
    expectedUpdatedAt ? 'CONCURRENCY_CONFLICT' : '42501',
  );
}

// ---------- Pure *WithClient Execution Helpers ----------

export async function listTableRestaurantsWithClient(
  client: SupabaseClient,
  perms?: RestaurantTablePermissionContext,
): Promise<TableRestaurantOption[]> {
  assertRestaurantsPermission(perms);

  const { data, error } = await client
    .from('restaurants')
    .select(TABLE_RESTAURANT_SELECT_COLUMNS)
    .order('created_at', { ascending: false });

  if (error) throw toTableIntegrationError(error, 'Failed to load restaurants.');
  return filterRecordArray(data).map(mapTableRestaurantOption);
}

export async function listRestaurantTablesWithClient(
  client: SupabaseClient,
  restaurantId: string,
  perms?: RestaurantTablePermissionContext,
): Promise<RestaurantTableRecord[]> {
  assertRestaurantsPermission(perms);
  const cleanRestaurantId = restaurantId.trim();
  if (!cleanRestaurantId) {
    throw new SupabaseIntegrationError('A restaurant must be selected first.', 'VALIDATION_ERROR');
  }

  const { data, error } = await client
    .from('restaurant_tables')
    .select(RESTAURANT_TABLE_SELECT_COLUMNS)
    .eq('restaurant_id', cleanRestaurantId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) throw toTableIntegrationError(error, 'Failed to load restaurant tables.');
  return filterRecordArray(data).map(mapRestaurantTableRow);
}

/**
 * Fetches all qr_card_id values currently assigned across public.restaurant_tables
 * so the QR picker excludes cards already linked to any table.
 * Never queries public.qr_cards directly.
 */
export async function listAssignedQrCardIdsWithClient(
  client: SupabaseClient,
  perms?: RestaurantTablePermissionContext,
): Promise<Set<string>> {
  assertQrAssignmentPermissions(perms);

  const { data, error } = await client
    .from('restaurant_tables')
    .select(ASSIGNED_QR_LINKS_SELECT_COLUMNS)
    .not('qr_card_id', 'is', null);

  if (error) throw toTableIntegrationError(error, 'Failed to check currently assigned QR cards.');
  const set = new Set<string>();
  for (const rec of filterRecordArray(data)) {
    const cardId = pickNullableString(rec, ['qr_card_id']);
    if (cardId) set.add(cardId);
  }
  return set;
}

export async function createRestaurantTableWithClient(
  client: SupabaseClient,
  restaurantId: string,
  input: RestaurantTableFormInput,
  perms?: RestaurantTablePermissionContext,
): Promise<RestaurantTableRecord> {
  assertRestaurantsPermission(perms);
  const cleanRestaurantId = restaurantId.trim();
  if (!cleanRestaurantId) {
    throw new SupabaseIntegrationError('A restaurant must be selected first.', 'VALIDATION_ERROR');
  }

  const validation = validateRestaurantTableForm(input);
  if (!validation.valid) {
    throw new SupabaseIntegrationError('Please fix invalid table fields.', 'VALIDATION_ERROR');
  }

  const { data, error } = await client
    .from('restaurant_tables')
    .insert({
      restaurant_id: cleanRestaurantId,
      ...validation.payload,
    })
    .select(RESTAURANT_TABLE_SELECT_COLUMNS)
    .single();

  if (error) throw toTableIntegrationError(error, 'Failed to create restaurant table.');
  const createdId = pickString(asRecord(data), ['id']);
  const verified = await assertTableBelongsToRestaurant(client, createdId, cleanRestaurantId);
  return mapRestaurantTableRow(verified);
}

export async function updateRestaurantTableWithClient(
  client: SupabaseClient,
  restaurantId: string,
  tableId: string,
  input: RestaurantTableFormInput,
  expectedUpdatedAt?: string | null,
  perms?: RestaurantTablePermissionContext,
): Promise<RestaurantTableRecord> {
  assertRestaurantsPermission(perms);
  const cleanRestaurantId = restaurantId.trim();
  const cleanTableId = tableId.trim();
  if (!cleanRestaurantId || !cleanTableId) {
    throw new SupabaseIntegrationError('Restaurant and table IDs are required.', 'VALIDATION_ERROR');
  }

  const validation = validateRestaurantTableForm(input);
  if (!validation.valid) {
    throw new SupabaseIntegrationError('Please fix invalid table fields.', 'VALIDATION_ERROR');
  }

  await assertTableBelongsToRestaurant(client, cleanTableId, cleanRestaurantId);

  // Strictly updates the 5 general table fields only; NEVER mutates qr_card_id.
  let query = client
    .from('restaurant_tables')
    .update(validation.payload)
    .eq('id', cleanTableId)
    .eq('restaurant_id', cleanRestaurantId);
  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }

  const { data, error } = await query.select(RESTAURANT_TABLE_SELECT_COLUMNS).maybeSingle();
  if (error) throw toTableIntegrationError(error, 'Failed to update restaurant table.');
  if (!data) throwTableConflict(expectedUpdatedAt);

  const verified = await assertTableBelongsToRestaurant(client, cleanTableId, cleanRestaurantId);
  return mapRestaurantTableRow(verified);
}

export async function toggleRestaurantTableActiveWithClient(
  client: SupabaseClient,
  restaurantId: string,
  tableId: string,
  nextIsActive: boolean,
  expectedUpdatedAt?: string | null,
  perms?: RestaurantTablePermissionContext,
): Promise<RestaurantTableRecord> {
  assertRestaurantsPermission(perms);
  const cleanRestaurantId = restaurantId.trim();
  const cleanTableId = tableId.trim();
  if (!cleanRestaurantId || !cleanTableId) {
    throw new SupabaseIntegrationError('Restaurant and table IDs are required.', 'VALIDATION_ERROR');
  }

  await assertTableBelongsToRestaurant(client, cleanTableId, cleanRestaurantId);

  let query = client
    .from('restaurant_tables')
    .update({ is_active: Boolean(nextIsActive) })
    .eq('id', cleanTableId)
    .eq('restaurant_id', cleanRestaurantId);
  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }

  const { data, error } = await query.select(RESTAURANT_TABLE_SELECT_COLUMNS).maybeSingle();
  if (error) throw toTableIntegrationError(error, 'Failed to update table active status.');
  if (!data) throwTableConflict(expectedUpdatedAt);

  const verified = await assertTableBelongsToRestaurant(client, cleanTableId, cleanRestaurantId);
  return mapRestaurantTableRow(verified);
}

export async function setRestaurantTableArchiveStateWithClient(
  client: SupabaseClient,
  restaurantId: string,
  tableId: string,
  archived: boolean,
  expectedUpdatedAt?: string | null,
  perms?: RestaurantTablePermissionContext,
): Promise<RestaurantTableRecord> {
  assertRestaurantsPermission(perms);
  const cleanRestaurantId = restaurantId.trim();
  const cleanTableId = tableId.trim();
  if (!cleanRestaurantId || !cleanTableId) {
    throw new SupabaseIntegrationError('Restaurant and table IDs are required.', 'VALIDATION_ERROR');
  }

  await assertTableBelongsToRestaurant(client, cleanTableId, cleanRestaurantId);

  // Strictly updates archived_at ONLY; preserves the original is_active state.
  const payload = archived ? { archived_at: new Date().toISOString() } : { archived_at: null };

  let query = client
    .from('restaurant_tables')
    .update(payload)
    .eq('id', cleanTableId)
    .eq('restaurant_id', cleanRestaurantId);
  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }

  const { data, error } = await query.select(RESTAURANT_TABLE_SELECT_COLUMNS).maybeSingle();
  if (error) {
    throw toTableIntegrationError(
      error,
      archived ? 'Failed to archive table.' : 'Failed to restore table.',
    );
  }
  if (!data) throwTableConflict(expectedUpdatedAt);

  const verified = await assertTableBelongsToRestaurant(client, cleanTableId, cleanRestaurantId);
  return mapRestaurantTableRow(verified);
}

/**
 * Fetches paginated available restaurant-service QR cards using ONLY admin_list_cards RPC.
 * Excludes cards already assigned to any table. Never reads qr_cards directly and never exposes qr_token.
 */
export async function listAssignableQrCardsPageWithRpc(
  rpcFn: (fnName: string, params?: Record<string, unknown>) => Promise<unknown>,
  params: {
    restaurantServiceId: string;
    assignedCardIds: Set<string>;
    search?: string;
    page?: number;
    limit?: number;
  },
  perms?: RestaurantTablePermissionContext,
): Promise<CardsPageResult> {
  assertQrAssignmentPermissions(perms);

  const cleanServiceId = params.restaurantServiceId.trim();
  if (!cleanServiceId) {
    throw new SupabaseIntegrationError(
      'This restaurant does not have a linked restaurant service_id.',
      'VALIDATION_ERROR',
    );
  }

  const page = Math.max(0, Math.floor(params.page ?? 0));
  const limit = Math.min(200, Math.max(1, Math.floor(params.limit ?? QR_PICKER_PAGE_SIZE)));
  const offset = page * limit;

  const pageResult = await fetchCardsPageWithRpc(rpcFn, {
    serviceId: cleanServiceId,
    status: 'available',
    search: params.search?.trim() || undefined,
    limit,
    offset,
  });

  // Strictly project safe fields only (no qr_token, no owner info, no secret URL)
  // and exclude non-available, wrong-service, or already-assigned cards.
  const safeCards: AssignableQrCard[] = pageResult.data
    .filter(
      (card) =>
        card.status === 'available' &&
        card.serviceId === cleanServiceId &&
        !params.assignedCardIds.has(card.id),
    )
    .map((card) => ({
      id: card.id,
      serialNumber: card.serialNumber,
      serviceId: card.serviceId,
      status: card.status,
    }));

  return {
    cards: safeCards,
    page,
    limit,
    offset,
    hasMore: pageResult.hasMore,
    totalCount: pageResult.totalCount,
  };
}

export async function assignQrCardToTableWithClient(
  client: SupabaseClient,
  restaurantId: string,
  tableId: string,
  card: AssignableQrCard,
  restaurantServiceId: string,
  expectedUpdatedAt?: string | null,
  perms?: RestaurantTablePermissionContext,
): Promise<RestaurantTableRecord> {
  assertQrAssignmentPermissions(perms);

  const cleanRestaurantId = restaurantId.trim();
  const cleanTableId = tableId.trim();
  const cleanCardId = card.id.trim();
  if (!cleanRestaurantId || !cleanTableId || !cleanCardId) {
    throw new SupabaseIntegrationError('Restaurant, table, and card IDs are required.', 'VALIDATION_ERROR');
  }
  if (card.status !== 'available') {
    throw new SupabaseIntegrationError(
      'Only QR cards with status "available" can be assigned from this screen.',
      'QR_CARD_INVALID',
    );
  }
  if (card.serviceId !== restaurantServiceId.trim()) {
    throw new SupabaseIntegrationError(
      'The selected QR card does not belong to this restaurant service.',
      'QR_CARD_INVALID',
    );
  }

  await assertTableBelongsToRestaurant(client, cleanTableId, cleanRestaurantId);

  // Check uniqueness client-side before write (DB UNIQUE constraint remains final authority)
  const existingLink = await client
    .from('restaurant_tables')
    .select('id, qr_card_id')
    .eq('qr_card_id', cleanCardId)
    .maybeSingle();

  if (existingLink.error) {
    throw toTableIntegrationError(existingLink.error, 'Failed to verify QR card availability.');
  }
  if (existingLink.data) {
    throw new SupabaseIntegrationError(
      'This QR card is already linked to another table.',
      '23505',
    );
  }

  // Strictly updates qr_card_id ONLY. Never modifies qr_cards directly.
  let query = client
    .from('restaurant_tables')
    .update({ qr_card_id: cleanCardId })
    .eq('id', cleanTableId)
    .eq('restaurant_id', cleanRestaurantId);
  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }

  const { data, error } = await query.select(RESTAURANT_TABLE_SELECT_COLUMNS).maybeSingle();
  if (error) throw toTableIntegrationError(error, 'Failed to link QR card.');
  if (!data) throwTableConflict(expectedUpdatedAt);

  const verified = await assertTableBelongsToRestaurant(client, cleanTableId, cleanRestaurantId);
  const mapped = mapRestaurantTableRow(verified);
  if (mapped.qrCardId !== cleanCardId) {
    throw new SupabaseIntegrationError(
      'QR card assignment could not be verified after reloading.',
      'VERIFICATION_FAILED',
    );
  }
  return mapped;
}

export async function unlinkQrCardFromTableWithClient(
  client: SupabaseClient,
  restaurantId: string,
  tableId: string,
  expectedUpdatedAt?: string | null,
  perms?: RestaurantTablePermissionContext,
): Promise<RestaurantTableRecord> {
  assertQrAssignmentPermissions(perms);

  const cleanRestaurantId = restaurantId.trim();
  const cleanTableId = tableId.trim();
  if (!cleanRestaurantId || !cleanTableId) {
    throw new SupabaseIntegrationError('Restaurant and table IDs are required.', 'VALIDATION_ERROR');
  }

  await assertTableBelongsToRestaurant(client, cleanTableId, cleanRestaurantId);

  // Strictly sets qr_card_id = null ONLY. Never modifies qr_cards status or other table fields.
  let query = client
    .from('restaurant_tables')
    .update({ qr_card_id: null })
    .eq('id', cleanTableId)
    .eq('restaurant_id', cleanRestaurantId);
  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }

  const { data, error } = await query.select(RESTAURANT_TABLE_SELECT_COLUMNS).maybeSingle();
  if (error) throw toTableIntegrationError(error, 'Failed to unlink QR card.');
  if (!data) throwTableConflict(expectedUpdatedAt);

  const verified = await assertTableBelongsToRestaurant(client, cleanTableId, cleanRestaurantId);
  const mapped = mapRestaurantTableRow(verified);
  if (mapped.qrCardId !== null) {
    throw new SupabaseIntegrationError(
      'QR card unlink could not be verified after reloading.',
      'VERIFICATION_FAILED',
    );
  }
  return mapped;
}

// ---------- Service Facade ----------

export const restaurantTablesService = {
  async listRestaurants(
    perms: RestaurantTablePermissionContext,
  ): Promise<ServiceResult<TableRestaurantOption[]>> {
    const data = await listTableRestaurantsWithClient(requireSupabase(), perms);
    return { data, isDemoData: false };
  },

  async listTables(
    restaurantId: string,
    perms: RestaurantTablePermissionContext,
  ): Promise<ServiceResult<RestaurantTableRecord[]>> {
    const data = await listRestaurantTablesWithClient(requireSupabase(), restaurantId, perms);
    return { data, isDemoData: false };
  },

  async listAssignedQrCardIds(perms: RestaurantTablePermissionContext): Promise<Set<string>> {
    return listAssignedQrCardIdsWithClient(requireSupabase(), perms);
  },

  async createTable(
    restaurantId: string,
    input: RestaurantTableFormInput,
    perms: RestaurantTablePermissionContext,
  ): Promise<RestaurantTableRecord> {
    return createRestaurantTableWithClient(requireSupabase(), restaurantId, input, perms);
  },

  async updateTable(
    restaurantId: string,
    tableId: string,
    input: RestaurantTableFormInput,
    expectedUpdatedAt: string | null | undefined,
    perms: RestaurantTablePermissionContext,
  ): Promise<RestaurantTableRecord> {
    return updateRestaurantTableWithClient(
      requireSupabase(),
      restaurantId,
      tableId,
      input,
      expectedUpdatedAt,
      perms,
    );
  },

  async toggleTableActive(
    restaurantId: string,
    tableId: string,
    nextIsActive: boolean,
    expectedUpdatedAt: string | null | undefined,
    perms: RestaurantTablePermissionContext,
  ): Promise<RestaurantTableRecord> {
    return toggleRestaurantTableActiveWithClient(
      requireSupabase(),
      restaurantId,
      tableId,
      nextIsActive,
      expectedUpdatedAt,
      perms,
    );
  },

  async setTableArchived(
    restaurantId: string,
    tableId: string,
    archived: boolean,
    expectedUpdatedAt: string | null | undefined,
    perms: RestaurantTablePermissionContext,
  ): Promise<RestaurantTableRecord> {
    return setRestaurantTableArchiveStateWithClient(
      requireSupabase(),
      restaurantId,
      tableId,
      archived,
      expectedUpdatedAt,
      perms,
    );
  },

  async listAssignableQrCardsPage(
    params: {
      restaurantServiceId: string;
      assignedCardIds: Set<string>;
      search?: string;
      page?: number;
      limit?: number;
    },
    perms: RestaurantTablePermissionContext,
  ): Promise<CardsPageResult> {
    assertQrAssignmentPermissions(perms);
    const client = requireSupabase();
    return listAssignableQrCardsPageWithRpc(
      async (fnName, rpcParams) => {
        const { data, error } = rpcParams
          ? await client.rpc(fnName, rpcParams)
          : await client.rpc(fnName);
        if (error) {
          throw toTableIntegrationError(error, `RPC ${fnName} failed.`);
        }
        return data;
      },
      params,
      perms,
    );
  },

  async assignQrCard(
    restaurantId: string,
    tableId: string,
    card: AssignableQrCard,
    restaurantServiceId: string,
    expectedUpdatedAt: string | null | undefined,
    perms: RestaurantTablePermissionContext,
  ): Promise<RestaurantTableRecord> {
    return assignQrCardToTableWithClient(
      requireSupabase(),
      restaurantId,
      tableId,
      card,
      restaurantServiceId,
      expectedUpdatedAt,
      perms,
    );
  },

  async unlinkQrCard(
    restaurantId: string,
    tableId: string,
    expectedUpdatedAt: string | null | undefined,
    perms: RestaurantTablePermissionContext,
  ): Promise<RestaurantTableRecord> {
    return unlinkQrCardFromTableWithClient(
      requireSupabase(),
      restaurantId,
      tableId,
      expectedUpdatedAt,
      perms,
    );
  },
};
