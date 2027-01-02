import { requireSupabase, SupabaseIntegrationError } from '@/src/lib/supabase';
import type {
  AllowedSubscriptionTable,
  CreateAdminGrantInput,
  RestaurantDirectoryMinimal,
  RestaurantSubscriptionGrantRecord,
  RestaurantSubscriptionOverview,
  RestaurantSubscriptionRecord,
  SubscriptionBillingIntervalUnit,
  SubscriptionDashboardCounts,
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

export const SUBSCRIPTION_PLAN_SELECT_COLUMNS =
  'id, plan_code, name_ar, name_en, description, price_amount, currency_code, billing_interval_unit, billing_interval_count, features, limits, is_active, is_public, created_by, created_at, updated_at' as const;

export const ALLOWED_BILLING_INTERVAL_UNITS: readonly SubscriptionBillingIntervalUnit[] = [
  'day',
  'month',
  'year',
] as const;

export const PLAN_CODE_PATTERN = /^[a-z0-9_-]+$/;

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

export function isPlainJsonObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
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
    (msg.includes('relation') && msg.includes('does not exist')) ||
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

function buildPlanMutationError(
  error: SupabaseQueryErrorLike,
  fallbackMessage: string,
): SubscriptionIntegrationError {
  const category = classifySupabaseError(error);
  const rawMessage = error.message || fallbackMessage;
  const detailsText = error.details ? ` (${error.details})` : '';

  if (category === 'unique_constraint') {
    return new SubscriptionIntegrationError(
      `Duplicate plan_code or unique constraint violation: ${rawMessage}${detailsText}`,
      category,
      error.code,
      'subscription_plans',
    );
  }
  if (category === 'permission_denied') {
    return new SubscriptionIntegrationError(
      `RLS / permission denied on subscription_plans: ${rawMessage}${detailsText}`,
      category,
      error.code,
      'subscription_plans',
    );
  }
  if (category === 'column_mismatch') {
    return new SubscriptionIntegrationError(
      `Column mismatch on subscription_plans: ${rawMessage}${detailsText}`,
      category,
      error.code,
      'subscription_plans',
    );
  }
  if (category === 'check_constraint') {
    return new SubscriptionIntegrationError(
      `Database constraint violation on subscription_plans: ${rawMessage}${detailsText}`,
      category,
      error.code,
      'subscription_plans',
    );
  }

  return new SubscriptionIntegrationError(
    `${rawMessage}${detailsText}`,
    category,
    error.code,
    'subscription_plans',
  );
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
    if (val === null || val === undefined) continue;
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

export function normalizeBillingIntervalUnit(raw: unknown): SubscriptionBillingIntervalUnit {
  const normalized = String(raw ?? '').trim().toLowerCase();
  if (normalized === 'day' || normalized === 'days') return 'day';
  if (normalized === 'year' || normalized === 'years') return 'year';
  return 'month';
}

export function formatDurationLabel(
  count: number,
  unit: SubscriptionBillingIntervalUnit,
  language: 'ar' | 'en' = 'en',
): string {
  if (language === 'ar') {
    if (unit === 'day') {
      if (count === 1) return 'يوم واحد';
      if (count === 2) return 'يومان';
      return `${count} ${count <= 10 ? 'أيام' : 'يومًا'}`;
    }
    if (unit === 'year') {
      if (count === 1) return 'سنة واحدة';
      if (count === 2) return 'سنتان';
      return `${count} ${count <= 10 ? 'سنوات' : 'سنة'}`;
    }
    if (count === 1) return 'شهر واحد';
    if (count === 2) return 'شهران';
    return `${count} ${count <= 10 ? 'أشهر' : 'شهرًا'}`;
  }
  return `${count} ${count === 1 ? unit : `${unit}s`}`;
}

export function parseDuration(rec: DbRecord): {
  billingIntervalCount: number;
  billingIntervalUnit: SubscriptionBillingIntervalUnit;
  label: string;
} {
  const billingIntervalUnit = normalizeBillingIntervalUnit(rec.billing_interval_unit);
  const rawCount = parseNullableNumber(rec, ['billing_interval_count']);
  const billingIntervalCount =
    rawCount !== null && Number.isFinite(rawCount) && rawCount > 0 ? Math.trunc(rawCount) : 1;

  return {
    billingIntervalCount,
    billingIntervalUnit,
    label: formatDurationLabel(billingIntervalCount, billingIntervalUnit, 'en'),
  };
}

function extractFeatureItems(obj: Record<string, unknown>): string[] {
  if (Array.isArray(obj.items)) {
    return obj.items
      .map((item) => (typeof item === 'string' ? item.trim() : String(item ?? '').trim()))
      .filter((s) => s.length > 0);
  }
  return Object.entries(obj)
    .filter(([, value]) => Boolean(value))
    .map(([key, value]) => (value === true ? key : `${key}: ${String(value)}`));
}

/**
 * Normalizes `public.subscription_plans.features` into a guaranteed JSON object
 * plus an array of display items for the UI.
 */
export function parseFeatures(rec: DbRecord): {
  object: Record<string, unknown>;
  items: string[];
} {
  const raw = rec.features;
  if (isPlainJsonObject(raw)) {
    const obj = { ...raw };
    return {
      object: obj,
      items: extractFeatureItems(obj),
    };
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (isPlainJsonObject(parsed)) {
        const obj = { ...parsed };
        return {
          object: obj,
          items: extractFeatureItems(obj),
        };
      }
      if (Array.isArray(parsed)) {
        const items = parsed.map((v) => String(v ?? '').trim()).filter(Boolean);
        return { object: { items }, items };
      }
    } catch {
      const items = raw
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      return { object: { items }, items };
    }
  }
  if (Array.isArray(raw)) {
    const items = raw.map((v) => String(v ?? '').trim()).filter(Boolean);
    return { object: { items }, items };
  }
  return { object: { items: [] }, items: [] };
}

/**
 * Helper used by the UI and tests to convert feature item lines into the canonical
 * JSON object stored in `public.subscription_plans.features`.
 */
export function buildFeaturesObject(
  items: readonly string[],
  existingObject?: Record<string, unknown> | null,
): Record<string, unknown> {
  const cleaned = items.map((s) => s.trim()).filter((s) => s.length > 0);
  const base: Record<string, unknown> = isPlainJsonObject(existingObject)
    ? { ...existingObject }
    : {};
  base.items = cleaned;
  return base;
}

export function parseLimits(rec: DbRecord): Record<string, unknown> {
  const raw = rec.limits;
  if (isPlainJsonObject(raw)) {
    return { ...raw };
  }
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (isPlainJsonObject(parsed)) {
        return { ...parsed };
      }
    } catch {
      return {};
    }
  }
  return {};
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
  const planCode = pickString(raw, ['plan_code'], '');
  const nameAr = pickString(raw, ['name_ar'], '');
  const nameEn = pickNullableString(raw, ['name_en']);
  const duration = parseDuration(raw);
  const parsedFeatures = parseFeatures(raw);
  const isActive = pickBoolean(raw, ['is_active'], true);
  const isPublic = pickBoolean(raw, ['is_public'], true);
  const rawCurrency = pickNullableString(raw, ['currency_code']);

  return {
    id: pickString(raw, ['id']),
    planCode,
    nameAr,
    nameEn,
    name: nameAr || nameEn || planCode,
    description: pickString(raw, ['description'], ''),
    priceAmount: parseNullableNumber(raw, ['price_amount']),
    currencyCode: rawCurrency ? rawCurrency.toUpperCase() : null,
    billingIntervalUnit: duration.billingIntervalUnit,
    billingIntervalCount: duration.billingIntervalCount,
    durationLabel: duration.label,
    features: parsedFeatures.object,
    featureItems: parsedFeatures.items,
    limits: parseLimits(raw),
    isActive,
    isPublic,
    isVisibleToRestaurants: isPublic,
    createdBy: pickNullableString(raw, ['created_by']),
    createdAt: pickNullableString(raw, ['created_at']),
    updatedAt: pickNullableString(raw, ['updated_at']),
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
  const payload = isPlainJsonObject(rawPayload) ? { ...rawPayload } : null;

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

function validatePlanCommonFields(input: UpsertSubscriptionPlanInput): {
  nameAr: string;
  nameEn: string | null;
  description: string | null;
  priceAmount: number | null;
  currencyCode: string | null;
  billingIntervalUnit: SubscriptionBillingIntervalUnit;
  billingIntervalCount: number;
  features: Record<string, unknown>;
  limits: Record<string, unknown>;
  isActive: boolean;
  isPublic: boolean;
} {
  const nameAr = (input.nameAr ?? '').trim();
  if (!nameAr) {
    throw new SubscriptionIntegrationError(
      'Arabic plan name (name_ar) is required.',
      'validation',
      'VALIDATION',
      'subscription_plans',
    );
  }

  const nameEnRaw = (input.nameEn ?? '').trim();
  const nameEn = nameEnRaw.length > 0 ? nameEnRaw : null;

  const descriptionRaw = (input.description ?? '').trim();
  const description = descriptionRaw.length > 0 ? descriptionRaw : null;

  let priceAmount: number | null = null;
  if (input.priceAmount !== null && input.priceAmount !== undefined) {
    if (typeof input.priceAmount !== 'number' || !Number.isFinite(input.priceAmount) || input.priceAmount < 0) {
      throw new SubscriptionIntegrationError(
        'Plan price (price_amount) must be a non-negative number.',
        'validation',
        'VALIDATION',
        'subscription_plans',
      );
    }
    priceAmount = input.priceAmount;
  }

  const rawCurrency = (input.currencyCode ?? '').trim().toUpperCase();
  if (priceAmount !== null && !rawCurrency) {
    throw new SubscriptionIntegrationError(
      'Currency code (currency_code) is required when price_amount is provided.',
      'validation',
      'VALIDATION',
      'subscription_plans',
    );
  }
  const currencyCode = rawCurrency.length > 0 ? rawCurrency : null;

  if (!ALLOWED_BILLING_INTERVAL_UNITS.includes(input.billingIntervalUnit)) {
    throw new SubscriptionIntegrationError(
      'Billing interval unit (billing_interval_unit) must be "day", "month", or "year".',
      'validation',
      'VALIDATION',
      'subscription_plans',
    );
  }

  if (
    typeof input.billingIntervalCount !== 'number' ||
    !Number.isInteger(input.billingIntervalCount) ||
    input.billingIntervalCount <= 0
  ) {
    throw new SubscriptionIntegrationError(
      'Billing interval count (billing_interval_count) must be an integer greater than zero.',
      'validation',
      'VALIDATION',
      'subscription_plans',
    );
  }

  if (!isPlainJsonObject(input.features)) {
    throw new SubscriptionIntegrationError(
      'Features must be a JSON object (e.g. { "items": [...] }), not an array or primitive value.',
      'validation',
      'VALIDATION',
      'subscription_plans',
    );
  }

  if (!isPlainJsonObject(input.limits)) {
    throw new SubscriptionIntegrationError(
      'Limits must be a JSON object, not an array or primitive value.',
      'validation',
      'VALIDATION',
      'subscription_plans',
    );
  }

  return {
    nameAr,
    nameEn,
    description,
    priceAmount,
    currencyCode,
    billingIntervalUnit: input.billingIntervalUnit,
    billingIntervalCount: input.billingIntervalCount,
    features: { ...input.features },
    limits: { ...input.limits },
    isActive: Boolean(input.isActive),
    isPublic: Boolean(input.isPublic),
  };
}

/**
 * Builds the exact INSERT payload for `public.subscription_plans`.
 * Never sends `id`, `created_at`, `updated_at`, or legacy column names.
 */
export function buildPlanInsertPayload(
  input: UpsertSubscriptionPlanInput,
): Record<string, unknown> {
  const planCode = (input.planCode ?? '').trim();
  if (!planCode) {
    throw new SubscriptionIntegrationError(
      'Plan code (plan_code) is required.',
      'validation',
      'VALIDATION',
      'subscription_plans',
    );
  }
  if (!PLAN_CODE_PATTERN.test(planCode)) {
    throw new SubscriptionIntegrationError(
      'plan_code may only contain lowercase English letters (a-z), digits (0-9), hyphens (-), and underscores (_).',
      'validation',
      'VALIDATION',
      'subscription_plans',
    );
  }

  const common = validatePlanCommonFields(input);

  return {
    plan_code: planCode,
    name_ar: common.nameAr,
    name_en: common.nameEn,
    description: common.description,
    price_amount: common.priceAmount,
    currency_code: common.currencyCode,
    billing_interval_unit: common.billingIntervalUnit,
    billing_interval_count: common.billingIntervalCount,
    features: common.features,
    limits: common.limits,
    is_active: common.isActive,
    is_public: common.isPublic,
  };
}

/**
 * Builds the exact UPDATE payload for `public.subscription_plans`.
 * Never changes `plan_code` and never sends `id`, `created_at`, `updated_at`, or legacy column names.
 */
export function buildPlanUpdatePayload(
  input: UpsertSubscriptionPlanInput,
): Record<string, unknown> {
  const common = validatePlanCommonFields(input);

  return {
    name_ar: common.nameAr,
    name_en: common.nameEn,
    description: common.description,
    price_amount: common.priceAmount,
    currency_code: common.currencyCode,
    billing_interval_unit: common.billingIntervalUnit,
    billing_interval_count: common.billingIntervalCount,
    features: common.features,
    limits: common.limits,
    is_active: common.isActive,
    is_public: common.isPublic,
  };
}

/**
 * Builds the strict Supabase payload for either INSERT (no `id`) or UPDATE (with `id`).
 */
export function buildPlanWritePayload(
  input: UpsertSubscriptionPlanInput,
): Record<string, unknown> {
  if (input.id?.trim()) {
    return buildPlanUpdatePayload(input);
  }
  return buildPlanInsertPayload(input);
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
    if (plan.id) {
      planNameMap.set(plan.id, plan.nameAr || plan.nameEn || plan.planCode || plan.id);
    }
  }

  const restaurantMap = new Map<string, RestaurantDirectoryMinimal>();
  for (const r of params.restaurants) {
    if (r.id) restaurantMap.set(r.id, r);
  }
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

    let safeProjection = projection;
    if (table === 'restaurants') {
      safeProjection = RESTAURANT_MINIMAL_PROJECTION;
    } else if (table === 'subscription_plans' && projection === '*') {
      safeProjection = SUBSCRIPTION_PLAN_SELECT_COLUMNS;
    }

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
        readTable(ctx, 'subscription_plans', SUBSCRIPTION_PLAN_SELECT_COLUMNS),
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
        readTable(ctx, 'subscription_plans', SUBSCRIPTION_PLAN_SELECT_COLUMNS),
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
        visiblePlans: plans.filter((p) => p.isPublic).length,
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

      const payload = buildPlanInsertPayload(input);
      const client = getClient();
      const query = client
        .from('subscription_plans')
        .insert(payload)
        .select(SUBSCRIPTION_PLAN_SELECT_COLUMNS);
      const res = query.single ? await query.single() : await query;

      if (res.error) {
        throw buildPlanMutationError(res.error, 'Failed to create subscription plan.');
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

      const planId = input.id?.trim();
      if (!planId) {
        throw new SubscriptionIntegrationError(
          'Plan ID is required to update a plan.',
          'validation',
          'VALIDATION',
          'subscription_plans',
        );
      }

      const payload = buildPlanUpdatePayload(input);
      const client = getClient();
      const query = client
        .from('subscription_plans')
        .update(payload)
        .eq('id', planId)
        .select(SUBSCRIPTION_PLAN_SELECT_COLUMNS);
      const res = query.single ? await query.single() : await query;

      if (res.error) {
        throw buildPlanMutationError(res.error, 'Failed to update subscription plan.');
      }

      const row = Array.isArray(res.data) ? res.data[0] : res.data;
      return mapPlanRow(row);
    },

    /**
     * Updates ONLY `is_active` so `is_public`, names, price, currency, duration,
     * features, and limits are never overwritten or lost.
     */
    async togglePlanActive(
      ctx: SubscriptionsManageContext,
      plan: SubscriptionPlanRecord,
      nextActive: boolean,
    ): Promise<SubscriptionPlanRecord> {
      assertSubscriptionsManagePermission(ctx);
      assertAllowedSubscriptionTable('subscription_plans');

      const planId = plan.id?.trim();
      if (!planId) {
        throw new SubscriptionIntegrationError(
          'Plan ID is required to toggle active status.',
          'validation',
          'VALIDATION',
          'subscription_plans',
        );
      }

      const client = getClient();
      const query = client
        .from('subscription_plans')
        .update({ is_active: Boolean(nextActive) })
        .eq('id', planId)
        .select(SUBSCRIPTION_PLAN_SELECT_COLUMNS);
      const res = query.single ? await query.single() : await query;

      if (res.error) {
        throw buildPlanMutationError(res.error, 'Failed to toggle plan active status.');
      }

      const row = Array.isArray(res.data) ? res.data[0] : res.data;
      return mapPlanRow(row);
    },

    /**
     * Updates ONLY `is_public` so `is_active`, names, price, currency, duration,
     * features, and limits are never overwritten or lost.
     */
    async togglePlanVisibility(
      ctx: SubscriptionsManageContext,
      plan: SubscriptionPlanRecord,
      nextPublic: boolean,
    ): Promise<SubscriptionPlanRecord> {
      assertSubscriptionsManagePermission(ctx);
      assertAllowedSubscriptionTable('subscription_plans');

      const planId = plan.id?.trim();
      if (!planId) {
        throw new SubscriptionIntegrationError(
          'Plan ID is required to toggle public visibility.',
          'validation',
          'VALIDATION',
          'subscription_plans',
        );
      }

      const client = getClient();
      const query = client
        .from('subscription_plans')
        .update({ is_public: Boolean(nextPublic) })
        .eq('id', planId)
        .select(SUBSCRIPTION_PLAN_SELECT_COLUMNS);
      const res = query.single ? await query.single() : await query;

      if (res.error) {
        throw buildPlanMutationError(res.error, 'Failed to toggle plan visibility.');
      }

      const row = Array.isArray(res.data) ? res.data[0] : res.data;
      return mapPlanRow(row);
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
