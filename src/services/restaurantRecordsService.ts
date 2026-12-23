import type { SupabaseClient } from '@supabase/supabase-js';
import { requireSupabase, SupabaseIntegrationError } from '@/src/lib/supabase';
import {
  getSafeImageUrl,
  toRestaurantIntegrationError,
} from '@/src/services/restaurantsService';
import type {
  RestaurantFilterParams,
  RestaurantProfileFieldKey,
  RestaurantProfileUpdateInput,
  RestaurantProfileUpdatePayload,
  RestaurantRecord,
  RestaurantRecordAllowedNextStatus,
  RestaurantRegistrationStatus,
  ServiceResult,
} from '@/src/types';
import {
  asRecord,
  pickNullableString,
  pickString,
  type DbRecord,
} from '@/src/utils/mappers';

/**
 * Explicit column projection for Phase 2 Restaurant Records management.
 * Excludes owner_user_id, service_id, approved_by, and non-existent owner_name.
 */
export const RESTAURANT_RECORD_SELECT_COLUMNS = [
  'id',
  'restaurant_name',
  'legal_name',
  'description',
  'phone',
  'email',
  'address',
  'logo_url',
  'banner_url',
  'registration_status',
  'admin_notes',
  'approved_at',
  'created_at',
  'updated_at',
].join(', ');

/**
 * Strictly the 8 columns allowed when editing restaurant profile details in Phase 2.
 */
export const EDITABLE_RESTAURANT_COLUMNS: ReadonlyArray<keyof RestaurantProfileUpdatePayload> = [
  'restaurant_name',
  'legal_name',
  'description',
  'phone',
  'email',
  'address',
  'logo_url',
  'banner_url',
];

const VALID_STATUSES: RestaurantRegistrationStatus[] = [
  'pending',
  'approved',
  'rejected',
  'suspended',
];

const PHONE_RE = /^[+\d\s()\-]{6,30}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeStatus(raw: string): RestaurantRegistrationStatus {
  const lower = raw.trim().toLowerCase();
  if (VALID_STATUSES.includes(lower as RestaurantRegistrationStatus)) {
    return lower as RestaurantRegistrationStatus;
  }
  return 'pending';
}

export function mapRestaurantRecordRow(rec: DbRecord): RestaurantRecord {
  return {
    id: pickString(rec, ['id']),
    restaurantName: pickString(rec, ['restaurant_name'], ''),
    legalName: pickNullableString(rec, ['legal_name']),
    description: pickNullableString(rec, ['description']),
    phone: pickNullableString(rec, ['phone']),
    email: pickNullableString(rec, ['email']),
    address: pickNullableString(rec, ['address']),
    logoUrl: pickNullableString(rec, ['logo_url']),
    bannerUrl: pickNullableString(rec, ['banner_url']),
    registrationStatus: normalizeStatus(pickString(rec, ['registration_status'], 'pending')),
    adminNotes: pickNullableString(rec, ['admin_notes']),
    approvedAt: pickNullableString(rec, ['approved_at']),
    createdAt: pickString(rec, ['created_at'], ''),
    updatedAt: pickNullableString(rec, ['updated_at']),
  };
}

export type RestaurantProfileValidationErrorCode =
  | 'required'
  | 'too_long'
  | 'invalid_phone'
  | 'invalid_email'
  | 'invalid_url';

export interface RestaurantProfileValidationResult {
  valid: boolean;
  errors: Partial<Record<RestaurantProfileFieldKey, RestaurantProfileValidationErrorCode>>;
  payload: RestaurantProfileUpdatePayload;
}

function normalizeOptionalText(value?: string | null): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Validates and builds the strict 8-field update payload for Phase 2 restaurant editing.
 * Never includes registration_status, owner_user_id, service_id, approved_by, approved_at, or admin_notes.
 */
export function validateAndBuildRestaurantProfileUpdate(
  input: RestaurantProfileUpdateInput,
): RestaurantProfileValidationResult {
  const errors: Partial<Record<RestaurantProfileFieldKey, RestaurantProfileValidationErrorCode>> = {};

  const restaurantName = (input.restaurantName ?? '').trim();
  if (!restaurantName) {
    errors.restaurantName = 'required';
  } else if (restaurantName.length > 160) {
    errors.restaurantName = 'too_long';
  }

  const legalName = normalizeOptionalText(input.legalName);
  if (legalName && legalName.length > 200) {
    errors.legalName = 'too_long';
  }

  const description = normalizeOptionalText(input.description);
  if (description && description.length > 2000) {
    errors.description = 'too_long';
  }

  const phone = normalizeOptionalText(input.phone);
  if (phone && !PHONE_RE.test(phone)) {
    errors.phone = 'invalid_phone';
  }

  const email = normalizeOptionalText(input.email);
  if (email && (email.length > 254 || !EMAIL_RE.test(email))) {
    errors.email = 'invalid_email';
  }

  const address = normalizeOptionalText(input.address);
  if (address && address.length > 500) {
    errors.address = 'too_long';
  }

  const rawLogoUrl = normalizeOptionalText(input.logoUrl);
  let logoUrl: string | null = null;
  if (rawLogoUrl) {
    const safeLogo = getSafeImageUrl(rawLogoUrl);
    if (!safeLogo) {
      errors.logoUrl = 'invalid_url';
    } else {
      logoUrl = safeLogo;
    }
  }

  const rawBannerUrl = normalizeOptionalText(input.bannerUrl);
  let bannerUrl: string | null = null;
  if (rawBannerUrl) {
    const safeBanner = getSafeImageUrl(rawBannerUrl);
    if (!safeBanner) {
      errors.bannerUrl = 'invalid_url';
    } else {
      bannerUrl = safeBanner;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    payload: {
      restaurant_name: restaurantName,
      legal_name: legalName,
      description,
      phone,
      email,
      address,
      logo_url: logoUrl,
      banner_url: bannerUrl,
    },
  };
}

/**
 * Phase 2 allows ONLY approved <-> suspended transitions.
 * Approving/rejecting pending requests stays strictly inside Phase 1 (Registration Requests).
 */
export function canTransitionRestaurantRecordStatus(
  currentStatus: RestaurantRegistrationStatus,
  nextStatus: RestaurantRegistrationStatus,
): boolean {
  if (currentStatus === 'approved' && nextStatus === 'suspended') {
    return true;
  }
  if (currentStatus === 'suspended' && nextStatus === 'approved') {
    return true;
  }
  return false;
}

export function filterRestaurantRecordsLocally(
  rows: RestaurantRecord[],
  filters: RestaurantFilterParams,
): RestaurantRecord[] {
  const query = filters.search?.trim().toLowerCase() ?? '';
  const statusFilter = filters.status ?? 'all';

  return rows.filter((row) => {
    if (statusFilter !== 'all' && row.registrationStatus !== statusFilter) {
      return false;
    }
    if (query && !row.restaurantName.toLowerCase().includes(query)) {
      return false;
    }
    return true;
  });
}

function assertPayloadHasOnlyEditableColumns(payload: Record<string, unknown>): void {
  const allowed = new Set<string>(EDITABLE_RESTAURANT_COLUMNS);
  for (const key of Object.keys(payload)) {
    if (!allowed.has(key)) {
      throw new SupabaseIntegrationError(
        `Blocked attempt to modify protected restaurant field: ${key}`,
        'PROTECTED_FIELD_ERROR',
      );
    }
  }
}

function matchesPersistedProfile(
  verified: RestaurantRecord,
  payload: RestaurantProfileUpdatePayload,
): boolean {
  return (
    verified.restaurantName === payload.restaurant_name &&
    (verified.legalName ?? null) === payload.legal_name &&
    (verified.description ?? null) === payload.description &&
    (verified.phone ?? null) === payload.phone &&
    (verified.email ?? null) === payload.email &&
    (verified.address ?? null) === payload.address &&
    (verified.logoUrl ?? null) === payload.logo_url &&
    (verified.bannerUrl ?? null) === payload.banner_url
  );
}

/**
 * Pure execution helpers accepting a SupabaseClient so automated tests can verify
 * exact queries, protected-field guards, status transitions, and post-write checks
 * without touching any real database record.
 */
export async function fetchRestaurantRecordByIdWithClient(
  client: SupabaseClient,
  id: string,
): Promise<RestaurantRecord | null> {
  const cleanId = id.trim();
  if (!cleanId) return null;

  const { data, error } = await client
    .from('restaurants')
    .select(RESTAURANT_RECORD_SELECT_COLUMNS)
    .eq('id', cleanId)
    .maybeSingle();

  if (error) {
    throw toRestaurantIntegrationError(error);
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return null;
  }

  return mapRestaurantRecordRow(asRecord(data));
}

export async function updateRestaurantProfileWithClient(
  client: SupabaseClient,
  id: string,
  input: RestaurantProfileUpdateInput,
  expectedStatus?: RestaurantRegistrationStatus,
): Promise<RestaurantRecord> {
  const cleanId = id.trim();
  if (!cleanId) {
    throw new SupabaseIntegrationError('Restaurant ID is required.', 'VALIDATION_ERROR');
  }

  const validation = validateAndBuildRestaurantProfileUpdate(input);
  if (!validation.valid) {
    throw new SupabaseIntegrationError(
      'Please fix invalid restaurant profile fields before saving.',
      'VALIDATION_ERROR',
    );
  }

  const payload = validation.payload;
  assertPayloadHasOnlyEditableColumns(payload as unknown as Record<string, unknown>);

  let updateQuery = client
    .from('restaurants')
    .update(payload)
    .eq('id', cleanId);

  if (expectedStatus) {
    updateQuery = updateQuery.eq('registration_status', expectedStatus);
  }

  const { data: updated, error: updateError } = await updateQuery
    .select(RESTAURANT_RECORD_SELECT_COLUMNS)
    .maybeSingle();

  if (updateError) {
    throw toRestaurantIntegrationError(updateError);
  }

  if (!updated) {
    throw new SupabaseIntegrationError(
      expectedStatus
        ? 'Update affected 0 rows. The restaurant status may have changed concurrently or the update was denied by database access policies (RLS). Please reload the record and try again.'
        : 'Update affected 0 rows. Your current RLS policy or permissions may not allow editing this restaurant. Please reload the record and try again.',
      expectedStatus ? 'STATUS_CONFLICT' : '42501',
    );
  }

  // Always re-read from database and verify all edited fields + unchanged status.
  const verified = await fetchRestaurantRecordByIdWithClient(client, cleanId);
  if (!verified) {
    throw new SupabaseIntegrationError(
      'Updated restaurant record could not be verified after reloading.',
      'VERIFICATION_FAILED',
    );
  }
  if (expectedStatus && verified.registrationStatus !== expectedStatus) {
    throw new SupabaseIntegrationError(
      'Unexpected registration_status change detected after editing restaurant details.',
      'VERIFICATION_FAILED',
    );
  }
  if (!matchesPersistedProfile(verified, payload)) {
    throw new SupabaseIntegrationError(
      'Saved restaurant fields did not match after reloading from the database.',
      'VERIFICATION_FAILED',
    );
  }

  return verified;
}

export async function transitionRestaurantStatusWithClient(
  client: SupabaseClient,
  id: string,
  currentStatus: RestaurantRegistrationStatus,
  nextStatus: RestaurantRecordAllowedNextStatus,
): Promise<RestaurantRecord> {
  const cleanId = id.trim();
  if (!cleanId) {
    throw new SupabaseIntegrationError('Restaurant ID is required.', 'VALIDATION_ERROR');
  }

  if (!canTransitionRestaurantRecordStatus(currentStatus, nextStatus)) {
    throw new SupabaseIntegrationError(
      `Invalid status transition in Restaurant Records: ${currentStatus} -> ${nextStatus}. Only approved <-> suspended is allowed here.`,
      'INVALID_STATUS_TRANSITION',
    );
  }

  // Strictly updates registration_status only; preserves admin_notes and all protected fields.
  const { data: updated, error: updateError } = await client
    .from('restaurants')
    .update({ registration_status: nextStatus })
    .eq('id', cleanId)
    .eq('registration_status', currentStatus)
    .select(RESTAURANT_RECORD_SELECT_COLUMNS)
    .maybeSingle();

  if (updateError) {
    throw toRestaurantIntegrationError(updateError);
  }

  if (!updated) {
    throw new SupabaseIntegrationError(
      'Update affected 0 rows. The record status may have changed or RLS denied this action.',
      '42501',
    );
  }

  const verified = await fetchRestaurantRecordByIdWithClient(client, cleanId);
  if (!verified || verified.registrationStatus !== nextStatus) {
    throw new SupabaseIntegrationError(
      `Restaurant status could not be verified as ${nextStatus} after reloading.`,
      'VERIFICATION_FAILED',
    );
  }

  return verified;
}

export const restaurantRecordsService = {
  async listRestaurantRecords(
    filters: RestaurantFilterParams = {},
  ): Promise<ServiceResult<RestaurantRecord[]>> {
    const client = requireSupabase();

    let query = client
      .from('restaurants')
      .select(RESTAURANT_RECORD_SELECT_COLUMNS)
      .order('created_at', { ascending: false });

    if (filters.status && filters.status !== 'all') {
      query = query.eq('registration_status', filters.status);
    }

    const { data, error } = await query;
    if (error) {
      throw toRestaurantIntegrationError(error);
    }

    const rawRows: unknown = data;
    const rows = Array.isArray(rawRows)
      ? rawRows
          .filter((item): item is DbRecord => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
          .map(mapRestaurantRecordRow)
      : [];

    return {
      data: filterRestaurantRecordsLocally(rows, { search: filters.search, status: 'all' }),
      isDemoData: false,
    };
  },

  async getRestaurantRecordById(id: string): Promise<RestaurantRecord | null> {
    return fetchRestaurantRecordByIdWithClient(requireSupabase(), id);
  },

  async updateRestaurantDetails(
    id: string,
    input: RestaurantProfileUpdateInput,
    expectedStatus?: RestaurantRegistrationStatus,
  ): Promise<RestaurantRecord> {
    return updateRestaurantProfileWithClient(requireSupabase(), id, input, expectedStatus);
  },

  async suspendRestaurant(
    id: string,
    currentStatus: RestaurantRegistrationStatus,
  ): Promise<RestaurantRecord> {
    return transitionRestaurantStatusWithClient(requireSupabase(), id, currentStatus, 'suspended');
  },

  async reactivateRestaurant(
    id: string,
    currentStatus: RestaurantRegistrationStatus,
  ): Promise<RestaurantRecord> {
    return transitionRestaurantStatusWithClient(requireSupabase(), id, currentStatus, 'approved');
  },
};
