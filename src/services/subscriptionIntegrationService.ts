import { requireSupabase, SupabaseIntegrationError } from '@/src/lib/supabase';
import type {
  AllowedSubscriptionTable,
  CreateAdminGrantInput,
  RestaurantDirectoryMinimal,
  RestaurantSubscriptionGrantRecord,
  RestaurantSubscriptionOverview,
  RestaurantSubscriptionRecord,
  SubscriptionDashboardCounts,
  SubscriptionDurationUnit,
  SubscriptionErrorCategory,
  SubscriptionEventRecord,
  SubscriptionGrantType,
  SubscriptionIntegrationSnapshot,
  SubscriptionPaymentRecord,
  SubscriptionPlanRecord,
  SubscriptionsManageContext,
  SubscriptionTableStatus,
  UpsertSubscriptionPlanInput,
} from '@/src/types/subscriptionIntegration';
import {
  ALLOWED_SUBSCRIPTION_TABLES,
  FORBIDDEN_OPERATIONAL_TABLES,
} from '@/src/types/subscriptionIntegration';
import {
  asRecord,
  pickBoolean,
  pickNullableString,
  pickString,
  type DbRecord,
} from '@/src/utils/mappers';

export const SUPABASE_PROJECT_REF = 'upelseojppxdafoahudi';
export const REQUIRED_SUBSCRIPTION_PERMISSION = 'subscriptions.manage' as const;
export const RESTAURANT_MINIMAL_PROJECTION = 'id, restaurant_name, registration_status' as const;

export interface SupabaseQueryErrorLike {
  message?: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
}

export interface SupabaseQueryResultLike {
  data: unknown;
  error: SupabaseQueryErrorLike | null;
}

export interface SupabaseTableBuilderLike {
  select: (columns: string) => PromiseLike<SupabaseQueryResultLike> & {
    order?: (column: string, opts?: { ascending?: boolean }) => PromiseLike<SupabaseQueryResultLike>;
  };
  insert: (payload: Record<string, unknown>) => {
    select: (columns?: string) => PromiseLike<SupabaseQueryResultLike> & {
      single?: () => PromiseLike<SupabaseQueryResultLike>;
    };
  };
  update: (payload: Record<string, unknown>) => {
    eq: (column: string, value: string) => {
      select: (columns?: string) => PromiseLike<SupabaseQueryResultLike> & {
        single?: () => PromiseLike<SupabaseQueryResultLike>;
      };
    };
  };
}

export interface SupabaseClientLike {
  from: (table: string) => SupabaseTableBuilderLike;
}

export class SubscriptionIntegrationError extends SupabaseIntegrationError {
  readonly category: SubscriptionErrorCategory;
  readonly table?: string;

  constructor(
    message: string,
    category: SubscriptionErrorCategory,
    code?: string,
    table?: string,
  ) {
    super(message, code);
    this.name = 'SubscriptionIntegrationError';
    this.category = category;
    this.table = table;
  }
}

export function classifySupabaseError(
  error: SupabaseQueryErrorLike | null | undefined,
): SubscriptionErrorCategory {
  if (!error) return 'unknown';
  const code = (error.code ?? '').toUpperCase();
  const msg = (error.message ?? '').toLowerCase();

  if (
    code === '42501' ||
    code === 'PGRST301' ||
    msg.includes('permission denied') ||
    msg.includes('row-level security') ||
    msg.includes('not authorized') ||
    msg.includes('forbidden')
  ) {
    return 'permission_denied';
  }
  if (
    code === '42703' ||
    code === 'PGRST204' ||
    (msg.includes('column') && (msg.includes('not find') || msg.includes('does not exist')))
  ) {
    return 'column_mismatch';
  }
  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('relation') && msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  ) {
    return 'missing_table';
  }
  if (code === '23505' || msg.includes('duplicate key') || msg.includes('unique constraint')) {
    return 'unique_constraint';
  }
  if (code === '23514' || msg.includes('check constraint')) {
    return 'check_constraint';
  }
  if (code === 'SUPABASE_NOT_CONFIGURED') {
    return 'not_configured';
  }
  return 'unknown';
}

export function hasSubscriptionsManagePermission(
  ctx: SubscriptionsManageContext | null | undefined,
): boolean {
  if (!ctx || !ctx.isActiveAdmin) return false;
  return ctx.permissions.includes(REQUIRED_SUBSCRIPTION_PERMISSION);
}

/**
 * Strictly enforces `subscriptions.manage` only.
 * Never grants access to users holding only `restaurants.manage`.
 */
export function assertSubscriptionsManagePermission(
  ctx: SubscriptionsManageContext | null | undefined,
): void {
  if (!hasSubscriptionsManagePermission(ctx)) {
    throw new SubscriptionIntegrationError(
      'Missing required permission: subscriptions.manage. Having restaurants.manage alone does not grant access to subscriptions.',
      'permission_denied',
      '42501',
    );
  }
}

const FORBIDDEN_SUBSTRINGS = [
  'invoice',
  'order',
  'customer_session',
  'waiter_call',
  'table_activity',
  'restaurant_tables',
];

/**
 * Hard security boundary blocking any read/write against operational restaurant tables.
 */
export function assertAllowedSubscriptionTable(
  tableName: string,
): asserts tableName is AllowedSubscriptionTable {
  const normalized = tableName.trim().toLowerCase();

  if (
    (FORBIDDEN_OPERATIONAL_TABLES as readonly string[]).includes(normalized) ||
    FORBIDDEN_SUBSTRINGS.some((fragment) => normalized.includes(fragment))
  ) {
    throw new SubscriptionIntegrationError(
      `Security boundary violation: access to operational table "${tableName}" is forbidden in subscription management.`,
      'forbidden_table',
      'FORBIDDEN_TABLE',
      tableName,
    );
  }

  if (!(ALLOWED_SUBSCRIPTION_TABLES as readonly string[]).includes(normalized)) {
    throw new SubscriptionIntegrationError(
      `Disallowed table "${tableName}". Only approved subscription tables and minimal restaurant identity fields may be accessed.`,
      'forbidden_table',
      'FORBIDDEN_TABLE',
      tableName,
    );
  }
}

function parseNullableNumber(rec: DbRecord, keys: string[]): number | null {
  for (const key of keys) {
    const val = rec[key];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

function parseFeatures(rec: DbRecord): string[] {
  const raw = rec.features ?? rec.plan_features ?? rec.included_features;
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          return String(obj.label ?? obj.name ?? obj.key ?? JSON.stringify(obj));
        }
        return String(item);
      })
      .filter((s) => s.length > 0);
  }
  if (raw && typeof raw === 'object') {
    return Object.entries(raw as Record<string, unknown>)
      .filter(([, value]) => Boolean(value))
      .map(([key, value]) => (value === true ? key : `${key}: ${String(value)}`));
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.map((v) => String(v).trim()).filter(Boolean);
      }
    } catch {
      return raw
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function parseLimits(rec: DbRecord): Record<string, unknown> {
  const raw = rec.limits ?? rec.plan_limits ?? rec.quotas;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return { ...(raw as Record<string, unknown>) };
  }
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  const derived: Record<string, unknown> = {};
  for (const key of [
    'max_cards',
    'max_tables',
    'max_menu_items',
    'max_branches',
    'max_staff',
  ]) {
    if (key in rec && rec[key] !== undefined && rec[key] !== null) {
      derived[key] = rec[key];
    }
  }
  return derived;
}

function parseDuration(rec: DbRecord): {
  value: number | null;
  unit: SubscriptionDurationUnit;
  label: string;
} {
  const explicitUnit = pickNullableString(rec, [
    'duration_unit',
    'billing_interval',
    'interval',
    'billing_cycle',
  ])?.toLowerCase();

  const days = parseNullableNumber(rec, ['duration_days', 'period_days', 'trial_days']);
  if (days !== null) {
    if (days % 365 === 0 && days >= 365) {
      return { value: days / 365, unit: 'years', label: `${days / 365}y (${days}d)` };
    }
    return { value: days, unit: 'days', label: `${days}d` };
  }

  const months = parseNullableNumber(rec, ['duration_months', 'period_months', 'interval_months']);
  if (months !== null) {
    return { value: months, unit: 'months', label: `${months}m` };
  }

  const years = parseNullableNumber(rec, ['duration_years']);
  if (years !== null) {
    return { value: years, unit: 'years', label: `${years}y` };
  }

  const genericValue = parseNullableNumber(rec, ['duration_value', 'interval_count', 'duration']);
  if (explicitUnit === 'day' || explicitUnit === 'days' || explicitUnit === 'daily') {
    return {
      value: genericValue ?? 1,
      unit: 'days',
      label: `${genericValue ?? 1}d`,
    };
  }
  if (explicitUnit === 'year' || explicitUnit === 'years' || explicitUnit === 'yearly' || explicitUnit === 'annual') {
    return {
      value: genericValue ?? 1,
      unit: 'years',
      label: `${genericValue ?? 1}y`,
    };
  }
  if (explicitUnit === 'month' || explicitUnit === 'months' || explicitUnit === 'monthly') {
    return {
      value: genericValue ?? 1,
      unit: 'months',
      label: `${genericValue ?? 1}m`,
    };
  }
  if (genericValue !== null) {
    return { value: genericValue, unit: 'months', label: `${genericValue}m` };
  }
  return { value: null, unit: 'months', label: '—' };
}

export function normalizeGrantType(raw: string): SubscriptionGrantType {
  const lower = raw.trim().toLowerCase();
  if (lower.includes('transitional') || lower.includes('launch')) {
    return 'transitional';
  }
  if (lower.includes('future') || lower === 'free_grant' || lower === 'one_time_free' || lower === 'free_once') {
    return 'free_future';
  }
  return 'admin_manual';
}

export function mapPlanRow(rawInput: unknown): SubscriptionPlanRecord {
  const raw = asRecord(rawInput);
  const duration = parseDuration(raw);

  return {
    id: pickString(raw, ['id', 'plan_id']),
    name: pickString(raw, ['name', 'plan_name', 'name_ar', 'title'], ''),
    description: pickString(raw, ['description', 'description_ar', 'summary'], ''),
    price: parseNullableNumber(raw, ['price', 'monthly_price', 'amount', 'price_amount']),
    currency: pickString(raw, ['currency', 'currency_code'], 'USD'),
    durationValue: duration.value,
    durationUnit: duration.unit,
    durationLabel: duration.label,
    features: parseFeatures(raw),
    limits: parseLimits(raw),
    isActive: pickBoolean(raw, ['is_active', 'active', 'enabled'], true),
    isVisibleToRestaurants: pickBoolean(
      raw,
      ['is_visible_to_restaurants', 'visible_to_restaurants', 'is_visible', 'is_public', 'public'],
      true,
    ),
    createdAt: pickNullableString(raw, ['created_at', 'createdAt']),
    updatedAt: pickNullableString(raw, ['updated_at', 'updatedAt']),
    raw,
  };
}

export function mapRestaurantMinimalRow(rawInput: unknown): RestaurantDirectoryMinimal {
  const raw = asRecord(rawInput);
  return {
    id: pickString(raw, ['id']),
    restaurantName: pickString(raw, ['restaurant_name'], '—'),
    registrationStatus: pickString(raw, ['registration_status'], 'unknown'),
  };
}

export function mapRestaurantSubscriptionRow(rawInput: unknown): RestaurantSubscriptionRecord {
  const raw = asRecord(rawInput);
  return {
    id: pickString(raw, ['id', 'subscription_id']),
    restaurantId: pickString(raw, ['restaurant_id']),
    planId: pickNullableString(raw, ['plan_id', 'subscription_plan_id']),
    planName: pickNullableString(raw, ['plan_name']),
    status: pickString(raw, ['status', 'subscription_status'], 'unknown'),
    subscriptionType: pickString(
      raw,
      ['subscription_type', 'source_type', 'type', 'billing_type', 'source'],
      'unknown',
    ),
    startsAt: pickNullableString(raw, ['starts_at', 'start_date', 'started_at', 'current_period_start']),
    endsAt: pickNullableString(raw, ['ends_at', 'end_date', 'expires_at', 'current_period_end']),
    renewedAt: pickNullableString(raw, ['renewed_at', 'last_renewed_at']),
    createdAt: pickNullableString(raw, ['created_at', 'createdAt']),
    updatedAt: pickNullableString(raw, ['updated_at', 'updatedAt']),
    raw,
  };
}

export function mapGrantRow(rawInput: unknown): RestaurantSubscriptionGrantRecord {
  const raw = asRecord(rawInput);
  const rawGrantType = pickString(raw, ['grant_type', 'type', 'kind', 'source_type'], 'admin_manual');
  return {
    id: pickString(raw, ['id', 'grant_id']),
    restaurantId: pickString(raw, ['restaurant_id']),
    planId: pickNullableString(raw, ['plan_id', 'subscription_plan_id']),
    grantType: normalizeGrantType(rawGrantType),
    rawGrantType,
    reason: pickString(raw, ['reason', 'note', 'notes', 'description'], ''),
    startsAt: pickNullableString(raw, ['starts_at', 'start_date', 'started_at']),
    endsAt: pickNullableString(raw, ['ends_at', 'end_date', 'expires_at']),
    durationMonths: parseNullableNumber(raw, ['duration_months', 'months']),
    grantedBy: pickNullableString(raw, ['granted_by', 'created_by', 'admin_id', 'actor_id']),
    createdAt: pickNullableString(raw, ['created_at', 'createdAt']),
    raw,
  };
}

export function mapPaymentRow(rawInput: unknown): SubscriptionPaymentRecord {
  const raw = asRecord(rawInput);
  return {
    id: pickString(raw, ['id', 'payment_id']),
    restaurantId: pickNullableString(raw, ['restaurant_id']),
    subscriptionId: pickNullableString(raw, ['subscription_id', 'restaurant_subscription_id']),
    amount: parseNullableNumber(raw, ['amount', 'total_amount', 'price']),
    currency: pickString(raw, ['currency', 'currency_code'], ''),
    status: pickString(raw, ['status', 'payment_status'], 'unknown'),
    provider: pickNullableString(raw, ['provider', 'payment_provider', 'gateway']),
    reference: pickNullableString(raw, ['provider_reference', 'reference', 'transaction_ref', 'external_id']),
    paidAt: pickNullableString(raw, ['paid_at', 'confirmed_at']),
    createdAt: pickNullableString(raw, ['created_at', 'createdAt']),
    raw,
  };
}

export function mapEventRow(rawInput: unknown): SubscriptionEventRecord {
  const raw = asRecord(rawInput);
  const rawPayload = raw.payload ?? raw.metadata ?? raw.details ?? raw.data;
  const payload =
    rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)
      ? (rawPayload as Record<string, unknown>)
      : null;

  return {
    id: pickString(raw, ['id', 'event_id']),
    eventType: pickString(raw, ['event_type', 'action', 'type', 'operation_type'], 'unknown'),
    restaurantId: pickNullableString(raw, ['restaurant_id']),
    subscriptionId: pickNullableString(raw, ['subscription_id', 'restaurant_subscription_id']),
    planId: pickNullableString(raw, ['plan_id', 'subscription_plan_id']),
    actorId: pickNullableString(raw, ['actor_id', 'created_by', 'admin_id', 'performed_by']),
    actorLabel: pickNullableString(raw, ['actor_name', 'actor_email', 'performed_by_name']),
    payload,
    createdAt: pickNullableString(raw, ['created_at', 'occurred_at', 'event_at', 'timestamp']),
    raw,
  };
}

function durationToDays(value: number, unit: SubscriptionDurationUnit): number {
  if (unit === 'days') return Math.round(value);
  if (unit === 'months') return Math.round(value * 30);
  return Math.round(value * 365);
}

function durationToMonths(value: number, unit: SubscriptionDurationUnit): number {
  if (unit === 'months') return Math.round(value);
  if (unit === 'years') return Math.round(value * 12);
  return Math.max(1, Math.round(value / 30));
}

function validatePlanInput(input: UpsertSubscriptionPlanInput): void {
  if (!input.name.trim()) {
    throw new SubscriptionIntegrationError('Plan name is required.', 'validation', 'VALIDATION');
  }
  if (!Number.isFinite(input.price) || input.price < 0) {
    throw new SubscriptionIntegrationError(
      'Plan price must be a non-negative number.',
      'validation',
      'VALIDATION',
    );
  }
  if (!input.currency.trim()) {
    throw new SubscriptionIntegrationError(
      'Plan currency is required.',
      'validation',
      'VALIDATION',
    );
  }
  if (!Number.isFinite(input.durationValue) || input.durationValue <= 0) {
    throw new SubscriptionIntegrationError(
      'Plan duration must be greater than zero.',
      'validation',
      'VALIDATION',
    );
  }
}

/**
 * Builds a plan write payload without inventing columns when an existing row snapshot
 * reveals the live table's actual column keys.
 */
export function buildPlanWritePayload(input: UpsertSubscriptionPlanInput): Record<string, unknown> {
  validatePlanInput(input);
  const existing = input.existingRaw;
  const payload: Record<string, unknown> = {};

  if (existing && Object.keys(existing).length > 0) {
    if ('name' in existing) payload.name = input.name.trim();
    else if ('plan_name' in existing) payload.plan_name = input.name.trim();
    else if ('name_ar' in existing) payload.name_ar = input.name.trim();
    else payload.name = input.name.trim();

    if ('description' in existing) payload.description = input.description.trim();
    else if ('description_ar' in existing) payload.description_ar = input.description.trim();
    else if ('summary' in existing) payload.summary = input.description.trim();

    if ('price' in existing) payload.price = input.price;
    else if ('monthly_price' in existing) payload.monthly_price = input.price;
    else if ('amount' in existing) payload.amount = input.price;
    else if ('price_amount' in existing) payload.price_amount = input.price;

    if ('currency' in existing) payload.currency = input.currency.trim().toUpperCase();
    else if ('currency_code' in existing) payload.currency_code = input.currency.trim().toUpperCase();

    if ('duration_days' in existing) {
      payload.duration_days = durationToDays(input.durationValue, input.durationUnit);
    } else if ('period_days' in existing) {
      payload.period_days = durationToDays(input.durationValue, input.durationUnit);
    } else if ('duration_months' in existing) {
      payload.duration_months = durationToMonths(input.durationValue, input.durationUnit);
    } else if ('period_months' in existing) {
      payload.period_months = durationToMonths(input.durationValue, input.durationUnit);
    } else {
      if ('duration_value' in existing) payload.duration_value = input.durationValue;
      if ('duration_unit' in existing) payload.duration_unit = input.durationUnit;
      if ('billing_interval' in existing) payload.billing_interval = input.durationUnit;
    }

    if ('features' in existing) payload.features = input.features;
    else if ('plan_features' in existing) payload.plan_features = input.features;

    if ('limits' in existing) payload.limits = input.limits;
    else if ('plan_limits' in existing) payload.plan_limits = input.limits;
    else if ('quotas' in existing) payload.quotas = input.limits;

    if ('is_active' in existing) payload.is_active = input.isActive;
    else if ('active' in existing) payload.active = input.isActive;
    else if ('enabled' in existing) payload.enabled = input.isActive;

    if ('is_visible_to_restaurants' in existing) {
      payload.is_visible_to_restaurants = input.isVisibleToRestaurants;
    } else if ('visible_to_restaurants' in existing) {
      payload.visible_to_restaurants = input.isVisibleToRestaurants;
    } else if ('is_visible' in existing) {
      payload.is_visible = input.isVisibleToRestaurants;
    } else if ('is_public' in existing) {
      payload.is_public = input.isVisibleToRestaurants;
    }

    return payload;
  }

  return {
    name: input.name.trim(),
    description: input.description.trim(),
    price: input.price,
    currency: input.currency.trim().toUpperCase(),
    duration_value: input.durationValue,
    duration_unit: input.durationUnit,
    features: input.features,
    limits: input.limits,
    is_active: input.isActive,
    is_visible_to_restaurants: input.isVisibleToRestaurants,
  };
}

export function buildRestaurantOverviews(params: {
  restaurants: RestaurantDirectoryMinimal[];
  plans: SubscriptionPlanRecord[];
  subscriptions: RestaurantSubscriptionRecord[];
  grants: RestaurantSubscriptionGrantRecord[];
  payments: SubscriptionPaymentRecord[];
  events: SubscriptionEventRecord[];
}): RestaurantSubscriptionOverview[] {
  const planNameMap = new Map<string, string>();
  for (const plan of params.plans) {
    if (plan.id) planNameMap.set(plan.id, plan.name || plan.id);
  }

  const restaurantMap = new Map<string, RestaurantDirectoryMinimal>();
  for (const r of params.restaurants) {
    if (r.id) restaurantMap.set(r.id, r);
  }
  // Ensure restaurants referenced only in subscriptions/grants still appear with ID fallback
  for (const s of params.subscriptions) {
    if (s.restaurantId && !restaurantMap.has(s.restaurantId)) {
      restaurantMap.set(s.restaurantId, {
        id: s.restaurantId,
        restaurantName: s.restaurantId,
        registrationStatus: 'unknown',
      });
    }
  }
  for (const g of params.grants) {
    if (g.restaurantId && !restaurantMap.has(g.restaurantId)) {
      restaurantMap.set(g.restaurantId, {
        id: g.restaurantId,
        restaurantName: g.restaurantId,
        registrationStatus: 'unknown',
      });
    }
  }

  const sortByDateDesc = (a: string | null, b: string | null) =>
    (b ?? '').localeCompare(a ?? '');

  return Array.from(restaurantMap.values()).map((restaurant) => {
    const history = params.subscriptions
      .filter((s) => s.restaurantId === restaurant.id)
      .map((s) => ({
        ...s,
        planName: s.planName ?? (s.planId ? planNameMap.get(s.planId) ?? s.planId : null),
      }))
      .sort((a, b) => sortByDateDesc(a.startsAt ?? a.createdAt, b.startsAt ?? b.createdAt));

    const grants = params.grants
      .filter((g) => g.restaurantId === restaurant.id)
      .sort((a, b) => sortByDateDesc(a.createdAt ?? a.startsAt, b.createdAt ?? b.startsAt));

    const payments = params.payments
      .filter((p) => p.restaurantId === restaurant.id)
      .sort((a, b) => sortByDateDesc(a.paidAt ?? a.createdAt, b.paidAt ?? b.createdAt));

    const renewals = params.events
      .filter(
        (ev) =>
          ev.restaurantId === restaurant.id &&
          ev.eventType.toLowerCase().includes('renew'),
      )
      .sort((a, b) => sortByDateDesc(a.createdAt, b.createdAt));

    // Transitional grants MUST NEVER consume the one-time future free grant.
    const hasTransitionalGrant = grants.some((g) => g.grantType === 'transitional');
    const hasFutureFreeGrant = grants.some((g) => g.grantType === 'free_future');

    return {
      restaurant,
      currentSubscription: history[0] ?? null,
      subscriptionHistory: history,
      grants,
      payments,
      renewals,
      hasTransitionalGrant,
      hasFutureFreeGrant,
    };
  });
}

function getDefaultClient(): SupabaseClientLike {
  try {
    return requireSupabase() as unknown as SupabaseClientLike;
  } catch (err) {
    if (err instanceof SupabaseIntegrationError) {
      throw new SubscriptionIntegrationError(
        err.message,
        classifySupabaseError({ code: err.code, message: err.message }),
        err.code,
      );
    }
    throw new SubscriptionIntegrationError(
      err instanceof Error ? err.message : 'Supabase client is not configured.',
      'not_configured',
      'SUPABASE_NOT_CONFIGURED',
    );
  }
}

export function createSubscriptionIntegrationService(
  getClient: () => SupabaseClientLike = getDefaultClient,
) {
  async function readTable(
    ctx: SubscriptionsManageContext,
    table: AllowedSubscriptionTable,
    projection = '*',
  ): Promise<{ rows: unknown[]; status: SubscriptionTableStatus }> {
    assertSubscriptionsManagePermission(ctx);
    assertAllowedSubscriptionTable(table);

    // Enforce minimal identity-only projection on restaurants
    const safeProjection = table === 'restaurants' ? RESTAURANT_MINIMAL_PROJECTION : projection;

    let client: SupabaseClientLike;
    try {
      client = getClient();
    } catch (err) {
      const typed =
        err instanceof SubscriptionIntegrationError
          ? err
          : new SubscriptionIntegrationError(
              err instanceof Error ? err.message : 'Supabase not configured',
              'not_configured',
              'SUPABASE_NOT_CONFIGURED',
              table,
            );
      return {
        rows: [],
        status: {
          table,
          ok: false,
          rowCount: 0,
          error: typed.message,
          errorCode: typed.code ?? null,
          errorCategory: typed.category,
        },
      };
    }

    const res = await client.from(table).select(safeProjection);
    if (res.error) {
      return {
        rows: [],
        status: {
          table,
          ok: false,
          rowCount: 0,
          error: res.error.message || `Failed to read ${table}`,
          errorCode: res.error.code ?? null,
          errorCategory: classifySupabaseError(res.error),
        },
      };
    }

    const rows = Array.isArray(res.data) ? res.data : [];
    return {
      rows,
      status: {
        table,
        ok: true,
        rowCount: rows.length,
        error: null,
        errorCode: null,
        errorCategory: null,
      },
    };
  }

  return {
    /**
     * Explicit guard exposed for auditing and testing that operational tables can never be accessed.
     */
    assertTableAllowed(tableName: string): void {
      assertAllowedSubscriptionTable(tableName);
    },

    async readTableRows(
      ctx: SubscriptionsManageContext,
      tableName: string,
    ): Promise<unknown[]> {
      assertSubscriptionsManagePermission(ctx);
      assertAllowedSubscriptionTable(tableName);
      const { rows, status } = await readTable(ctx, tableName);
      if (!status.ok) {
        throw new SubscriptionIntegrationError(
          status.error ?? `Failed to read ${tableName}`,
          status.errorCategory ?? 'unknown',
          status.errorCode ?? undefined,
          tableName,
        );
      }
      return rows;
    },

    async loadSnapshot(
      ctx: SubscriptionsManageContext,
    ): Promise<SubscriptionIntegrationSnapshot> {
      assertSubscriptionsManagePermission(ctx);

      const [
        restaurantsRes,
        plansRes,
        subscriptionsRes,
        grantsRes,
        paymentsRes,
        eventsRes,
      ] = await Promise.all([
        readTable(ctx, 'restaurants', RESTAURANT_MINIMAL_PROJECTION),
        readTable(ctx, 'subscription_plans'),
        readTable(ctx, 'restaurant_subscriptions'),
        readTable(ctx, 'restaurant_subscription_grants'),
        readTable(ctx, 'subscription_payments'),
        readTable(ctx, 'subscription_events'),
      ]);

      const restaurants = restaurantsRes.rows.map(mapRestaurantMinimalRow);
      const plans = plansRes.rows.map(mapPlanRow);
      const subscriptions = subscriptionsRes.rows.map(mapRestaurantSubscriptionRow);
      const grants = grantsRes.rows.map(mapGrantRow);
      const payments = paymentsRes.rows.map(mapPaymentRow);
      const events = eventsRes.rows
        .map(mapEventRow)
        .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));

      const overviews = buildRestaurantOverviews({
        restaurants,
        plans,
        subscriptions,
        grants,
        payments,
        events,
      });

      return {
        plans,
        restaurants,
        subscriptions,
        grants,
        payments,
        events,
        overviews,
        tableStatuses: [
          restaurantsRes.status,
          plansRes.status,
          subscriptionsRes.status,
          grantsRes.status,
          paymentsRes.status,
          eventsRes.status,
        ],
      };
    },

    async getDashboardCounts(
      ctx: SubscriptionsManageContext,
    ): Promise<SubscriptionDashboardCounts> {
      assertSubscriptionsManagePermission(ctx);

      const [plansRes, subsRes, grantsRes, paymentsRes, eventsRes] = await Promise.all([
        readTable(ctx, 'subscription_plans'),
        readTable(ctx, 'restaurant_subscriptions'),
        readTable(ctx, 'restaurant_subscription_grants'),
        readTable(ctx, 'subscription_payments'),
        readTable(ctx, 'subscription_events'),
      ]);

      const plans = plansRes.rows.map(mapPlanRow);
      const subs = subsRes.rows.map(mapRestaurantSubscriptionRow);

      return {
        totalPlans: plans.length,
        activePlans: plans.filter((p) => p.isActive).length,
        visiblePlans: plans.filter((p) => p.isVisibleToRestaurants).length,
        totalSubscriptions: subs.length,
        activeSubscriptions: subs.filter((s) =>
          ['active', 'trial', 'trialing', 'granted'].includes(s.status.toLowerCase()),
        ).length,
        totalGrants: grantsRes.rows.length,
        totalPayments: paymentsRes.rows.length,
        totalEvents: eventsRes.rows.length,
        tableStatuses: [
          plansRes.status,
          subsRes.status,
          grantsRes.status,
          paymentsRes.status,
          eventsRes.status,
        ],
      };
    },

    async createPlan(
      ctx: SubscriptionsManageContext,
      input: UpsertSubscriptionPlanInput,
    ): Promise<SubscriptionPlanRecord> {
      assertSubscriptionsManagePermission(ctx);
      assertAllowedSubscriptionTable('subscription_plans');

      const payload = buildPlanWritePayload({ ...input, existingRaw: undefined });
      const client = getClient();
      const query = client.from('subscription_plans').insert(payload).select('*');
      const res = query.single ? await query.single() : await query;

      if (res.error) {
        throw new SubscriptionIntegrationError(
          res.error.message || 'Failed to create subscription plan.',
          classifySupabaseError(res.error),
          res.error.code,
          'subscription_plans',
        );
      }

      const row = Array.isArray(res.data) ? res.data[0] : res.data;
      return mapPlanRow(row);
    },

    async updatePlan(
      ctx: SubscriptionsManageContext,
      input: UpsertSubscriptionPlanInput,
    ): Promise<SubscriptionPlanRecord> {
      assertSubscriptionsManagePermission(ctx);
      assertAllowedSubscriptionTable('subscription_plans');

      if (!input.id?.trim()) {
        throw new SubscriptionIntegrationError(
          'Plan ID is required to update a plan.',
          'validation',
          'VALIDATION',
          'subscription_plans',
        );
      }

      const payload = buildPlanWritePayload(input);
      const client = getClient();
      const query = client
        .from('subscription_plans')
        .update(payload)
        .eq('id', input.id)
        .select('*');
      const res = query.single ? await query.single() : await query;

      if (res.error) {
        throw new SubscriptionIntegrationError(
          res.error.message || 'Failed to update subscription plan.',
          classifySupabaseError(res.error),
          res.error.code,
          'subscription_plans',
        );
      }

      const row = Array.isArray(res.data) ? res.data[0] : res.data;
      return mapPlanRow(row);
    },

    async togglePlanActive(
      ctx: SubscriptionsManageContext,
      plan: SubscriptionPlanRecord,
      nextActive: boolean,
    ): Promise<SubscriptionPlanRecord> {
      return this.updatePlan(ctx, {
        id: plan.id,
        name: plan.name,
        description: plan.description,
        price: plan.price ?? 0,
        currency: plan.currency || 'USD',
        durationValue: plan.durationValue ?? 1,
        durationUnit: plan.durationUnit,
        features: plan.features,
        limits: plan.limits,
        isActive: nextActive,
        isVisibleToRestaurants: plan.isVisibleToRestaurants,
        existingRaw: plan.raw,
      });
    },

    async togglePlanVisibility(
      ctx: SubscriptionsManageContext,
      plan: SubscriptionPlanRecord,
      nextVisible: boolean,
    ): Promise<SubscriptionPlanRecord> {
      return this.updatePlan(ctx, {
        id: plan.id,
        name: plan.name,
        description: plan.description,
        price: plan.price ?? 0,
        currency: plan.currency || 'USD',
        durationValue: plan.durationValue ?? 1,
        durationUnit: plan.durationUnit,
        features: plan.features,
        limits: plan.limits,
        isActive: plan.isActive,
        isVisibleToRestaurants: nextVisible,
        existingRaw: plan.raw,
      });
    },

    /**
     * Creates an admin grant in `restaurant_subscription_grants`.
     * Rules enforced:
     * - Requires `subscriptions.manage`.
     * - Requires recorded non-empty reason.
     * - `transitional` grants are NEVER auto-executed and require explicit manual confirmation.
     * - `transitional` grants do NOT consume the one-time `free_future` grant.
     * - `free_future` grants are strictly allowed once per `restaurant_id`.
     */
    async createAdminGrant(
      ctx: SubscriptionsManageContext,
      input: CreateAdminGrantInput,
      existingGrants: readonly RestaurantSubscriptionGrantRecord[],
    ): Promise<RestaurantSubscriptionGrantRecord> {
      assertSubscriptionsManagePermission(ctx);
      assertAllowedSubscriptionTable('restaurant_subscription_grants');

      const restaurantId = input.restaurantId.trim();
      const reason = input.reason.trim();

      if (!restaurantId) {
        throw new SubscriptionIntegrationError(
          'restaurant_id is required.',
          'validation',
          'VALIDATION',
          'restaurant_subscription_grants',
        );
      }
      if (reason.length < 3) {
        throw new SubscriptionIntegrationError(
          'A clear grant reason (at least 3 characters) is required.',
          'validation',
          'VALIDATION',
          'restaurant_subscription_grants',
        );
      }

      if (input.grantType === 'transitional' && !input.confirmManualTransitional) {
        throw new SubscriptionIntegrationError(
          'Transitional 1-month grants are never executed automatically. Explicit manual confirmation is required.',
          'validation',
          'MANUAL_CONFIRMATION_REQUIRED',
          'restaurant_subscription_grants',
        );
      }

      if (input.grantType === 'free_future') {
        const alreadyGranted = existingGrants.some(
          (g) => g.restaurantId === restaurantId && g.grantType === 'free_future',
        );
        if (alreadyGranted) {
          throw new SubscriptionIntegrationError(
            'This restaurant has already consumed its one-time future free grant.',
            'unique_constraint',
            '23505',
            'restaurant_subscription_grants',
          );
        }
      }

      const payload: Record<string, unknown> = {
        restaurant_id: restaurantId,
        grant_type: input.grantType,
        reason,
      };
      if (input.planId?.trim()) payload.plan_id = input.planId.trim();
      if (input.startsAt?.trim()) payload.starts_at = input.startsAt.trim();
      if (input.endsAt?.trim()) payload.ends_at = input.endsAt.trim();
      if (input.durationMonths && Number.isFinite(input.durationMonths)) {
        payload.duration_months = input.durationMonths;
      }
      if (ctx.adminId?.trim()) {
        payload.granted_by = ctx.adminId.trim();
      }

      const client = getClient();
      const query = client
        .from('restaurant_subscription_grants')
        .insert(payload)
        .select('*');
      const res = query.single ? await query.single() : await query;

      if (res.error) {
        throw new SubscriptionIntegrationError(
          res.error.message || 'Failed to create restaurant subscription grant.',
          classifySupabaseError(res.error),
          res.error.code,
          'restaurant_subscription_grants',
        );
      }

      const row = Array.isArray(res.data) ? res.data[0] : res.data;
      return mapGrantRow(row);
    },
  };
}

export const subscriptionIntegrationService = createSubscriptionIntegrationService();
