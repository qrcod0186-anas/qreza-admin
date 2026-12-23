import { requireSupabase, SupabaseIntegrationError } from '@/src/lib/supabase';
import type {
  RestaurantFilterParams,
  RestaurantRegistrationStatus,
  RestaurantRequest,
  ServiceResult,
} from '@/src/types';
import {
  asRecord,
  pickNullableString,
  pickString,
  type DbRecord,
} from '@/src/utils/mappers';

/**
 * Explicit projection of verified Phase 1 columns from public.restaurants.
 * Deliberately excludes owner_name (does not exist) and unrequested/sensitive columns.
 */
export const RESTAURANT_SELECT_COLUMNS = [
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
  'approved_by',
  'approved_at',
  'created_at',
].join(', ');

const VALID_REGISTRATION_STATUSES: RestaurantRegistrationStatus[] = [
  'pending',
  'approved',
  'rejected',
  'suspended',
];

function normalizeRegistrationStatus(raw: string): RestaurantRegistrationStatus {
  const lower = raw.trim().toLowerCase();
  if (VALID_REGISTRATION_STATUSES.includes(lower as RestaurantRegistrationStatus)) {
    return lower as RestaurantRegistrationStatus;
  }
  return 'pending';
}

export function mapRestaurantRow(rec: DbRecord): RestaurantRequest {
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
    registrationStatus: normalizeRegistrationStatus(
      pickString(rec, ['registration_status'], 'pending'),
    ),
    adminNotes: pickNullableString(rec, ['admin_notes']),
    approvedBy: pickNullableString(rec, ['approved_by']),
    approvedAt: pickNullableString(rec, ['approved_at']),
    createdAt: pickString(rec, ['created_at'], ''),
  };
}

interface PostgrestErrorLike {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

export function toRestaurantIntegrationError(error: PostgrestErrorLike): SupabaseIntegrationError {
  const code = error.code;
  const rawMessage = (error.message ?? 'Database request failed.').trim();
  const lower = rawMessage.toLowerCase();

  if (
    code === '42501' ||
    lower.includes('row-level security') ||
    lower.includes('permission denied')
  ) {
    return new SupabaseIntegrationError(
      `RLS / Permission denied (42501): ${rawMessage}`,
      code ?? '42501',
    );
  }

  if (code === 'PGRST301' || lower.includes('jwt expired') || lower.includes('invalid jwt')) {
    return new SupabaseIntegrationError(
      `Session expired or unauthorized (${code ?? 'JWT'}): ${rawMessage}`,
      code ?? 'PGRST301',
    );
  }

  if (code === '23514') {
    return new SupabaseIntegrationError(
      `Database check constraint violation (23514): ${rawMessage}`,
      code,
    );
  }

  if (code === '23505') {
    return new SupabaseIntegrationError(
      `Database unique constraint violation (23505): ${rawMessage}`,
      code,
    );
  }

  if (code === '22P02') {
    return new SupabaseIntegrationError(
      `Invalid input format (22P02): ${rawMessage}`,
      code,
    );
  }

  if (code === '42703') {
    return new SupabaseIntegrationError(
      `Missing or mismatched column (42703): ${rawMessage}`,
      code,
    );
  }

  return new SupabaseIntegrationError(rawMessage, code);
}

/**
 * Validates that an image URL is a safe http/https URL before rendering.
 */
export function getSafeImageUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function filterRestaurantsLocally(
  rows: RestaurantRequest[],
  filters: RestaurantFilterParams,
): RestaurantRequest[] {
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

export const restaurantsService = {
  async listRegistrationRequests(
    filters: RestaurantFilterParams = {},
  ): Promise<ServiceResult<RestaurantRequest[]>> {
    const client = requireSupabase();

    let query = client
      .from('restaurants')
      .select(RESTAURANT_SELECT_COLUMNS)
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
          .map(mapRestaurantRow)
      : [];

    return {
      data: filterRestaurantsLocally(rows, { search: filters.search, status: 'all' }),
      isDemoData: false,
    };
  },

  async getRegistrationRequestById(id: string): Promise<RestaurantRequest | null> {
    const cleanId = id.trim();
    if (!cleanId) return null;

    const client = requireSupabase();
    const { data, error } = await client
      .from('restaurants')
      .select(RESTAURANT_SELECT_COLUMNS)
      .eq('id', cleanId)
      .maybeSingle();

    if (error) {
      throw toRestaurantIntegrationError(error);
    }

    if (!data || typeof data !== 'object') {
      return null;
    }

    return mapRestaurantRow(asRecord(data));
  },

  /**
   * Approves an existing restaurant registration request using the current Supabase Auth user ID.
   * Never modifies owner_user_id or service_id and never retries writes automatically.
   */
  async approveRequest(id: string): Promise<RestaurantRequest> {
    const cleanId = id.trim();
    if (!cleanId) {
      throw new SupabaseIntegrationError('Restaurant ID is required.', 'VALIDATION_ERROR');
    }

    const client = requireSupabase();
    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData?.user?.id) {
      throw new SupabaseIntegrationError(
        authError?.message ?? 'Authenticated administrator session is required to approve.',
        'PGRST301',
      );
    }

    const approvedBy = authData.user.id;
    const approvedAt = new Date().toISOString();

    const { data: updated, error: updateError } = await client
      .from('restaurants')
      .update({
        registration_status: 'approved',
        approved_by: approvedBy,
        approved_at: approvedAt,
      })
      .eq('id', cleanId)
      .select(RESTAURANT_SELECT_COLUMNS)
      .maybeSingle();

    if (updateError) {
      throw toRestaurantIntegrationError(updateError);
    }

    if (!updated) {
      throw new SupabaseIntegrationError(
        'Update affected 0 rows. Your current RLS policy or permissions may not allow approving this restaurant.',
        '42501',
      );
    }

    // Re-read from database to confirm the persisted status before reporting success.
    const verified = await this.getRegistrationRequestById(cleanId);
    if (!verified || verified.registrationStatus !== 'approved') {
      throw new SupabaseIntegrationError(
        'Approval could not be verified after reloading the restaurant record.',
        'VERIFICATION_FAILED',
      );
    }

    return verified;
  },

  /**
   * Rejects a restaurant registration request with a required non-empty reason stored in admin_notes.
   * Leaves approved_by and approved_at untouched. Never retries writes automatically.
   */
  async rejectRequest(id: string, reason: string): Promise<RestaurantRequest> {
    const cleanId = id.trim();
    const trimmedReason = reason.trim();

    if (!cleanId) {
      throw new SupabaseIntegrationError('Restaurant ID is required.', 'VALIDATION_ERROR');
    }
    if (!trimmedReason) {
      throw new SupabaseIntegrationError('Rejection reason is required.', 'VALIDATION_ERROR');
    }

    const client = requireSupabase();
    const { data: updated, error: updateError } = await client
      .from('restaurants')
      .update({
        registration_status: 'rejected',
        admin_notes: trimmedReason,
      })
      .eq('id', cleanId)
      .select(RESTAURANT_SELECT_COLUMNS)
      .maybeSingle();

    if (updateError) {
      throw toRestaurantIntegrationError(updateError);
    }

    if (!updated) {
      throw new SupabaseIntegrationError(
        'Update affected 0 rows. Your current RLS policy or permissions may not allow rejecting this restaurant.',
        '42501',
      );
    }

    // Re-read from database to verify registration_status and rejection reason persisted.
    const verified = await this.getRegistrationRequestById(cleanId);
    if (
      !verified ||
      verified.registrationStatus !== 'rejected' ||
      (verified.adminNotes ?? '').trim() !== trimmedReason
    ) {
      throw new SupabaseIntegrationError(
        'Rejection could not be verified after reloading the restaurant record.',
        'VERIFICATION_FAILED',
      );
    }

    return verified;
  },

  /**
   * Updates admin_notes without changing registration_status, approved_by, or approved_at.
   * Never retries writes automatically.
   */
  async updateAdminNotes(
    id: string,
    notes: string,
    expectedStatus?: RestaurantRegistrationStatus,
  ): Promise<RestaurantRequest> {
    const cleanId = id.trim();
    if (!cleanId) {
      throw new SupabaseIntegrationError('Restaurant ID is required.', 'VALIDATION_ERROR');
    }

    const trimmedNotes = notes.trim();
    const nextNotesValue = trimmedNotes.length > 0 ? trimmedNotes : null;

    const client = requireSupabase();
    const { data: updated, error: updateError } = await client
      .from('restaurants')
      .update({
        admin_notes: nextNotesValue,
      })
      .eq('id', cleanId)
      .select(RESTAURANT_SELECT_COLUMNS)
      .maybeSingle();

    if (updateError) {
      throw toRestaurantIntegrationError(updateError);
    }

    if (!updated) {
      throw new SupabaseIntegrationError(
        'Update affected 0 rows. Your current RLS policy or permissions may not allow updating admin notes.',
        '42501',
      );
    }

    const verified = await this.getRegistrationRequestById(cleanId);
    if (!verified) {
      throw new SupabaseIntegrationError(
        'Updated notes could not be verified after reloading the restaurant record.',
        'VERIFICATION_FAILED',
      );
    }
    if (expectedStatus && verified.registrationStatus !== expectedStatus) {
      throw new SupabaseIntegrationError(
        'Unexpected status change detected after saving admin notes.',
        'VERIFICATION_FAILED',
      );
    }
    if ((verified.adminNotes ?? null) !== nextNotesValue) {
      throw new SupabaseIntegrationError(
        'Admin notes did not match the saved value after reloading.',
        'VERIFICATION_FAILED',
      );
    }

    return verified;
  },
};
