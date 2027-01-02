import type { AdminPermission } from './admin';

export const ALLOWED_SUBSCRIPTION_TABLES = [
  'restaurants',
  'subscription_plans',
  'restaurant_subscription_grants',
  'restaurant_subscriptions',
  'subscription_payments',
  'subscription_events',
] as const;

export type AllowedSubscriptionTable = (typeof ALLOWED_SUBSCRIPTION_TABLES)[number];

export const FORBIDDEN_OPERATIONAL_TABLES = [
  'restaurant_invoices',
  'invoices',
  'orders',
  'restaurant_orders',
  'order_items',
  'customer_sessions',
  'sessions',
  'waiter_calls',
  'restaurant_tables',
  'tables',
  'table_activity',
  'live_table_activity',
] as const;

export interface SubscriptionsManageContext {
  isActiveAdmin: boolean;
  adminId?: string | null;
  adminName?: string | null;
  permissions: readonly AdminPermission[];
}

/** Exact allowed values for public.subscription_plans.billing_interval_unit */
export type SubscriptionBillingIntervalUnit = 'day' | 'month' | 'year';

/** Alias kept for compatibility with existing imports. */
export type SubscriptionDurationUnit = SubscriptionBillingIntervalUnit;

export type SubscriptionGrantType = 'transitional' | 'free_future' | 'admin_manual';

export type SubscriptionErrorCategory =
  | 'permission_denied'
  | 'forbidden_table'
  | 'missing_table'
  | 'column_mismatch'
  | 'unique_constraint'
  | 'check_constraint'
  | 'not_configured'
  | 'validation'
  | 'unknown';

export interface SubscriptionPlanRecord {
  id: string;
  planCode: string;
  nameAr: string;
  nameEn: string | null;
  /** Convenience display label derived from nameAr / nameEn / planCode (never sent to DB). */
  name: string;
  description: string;
  priceAmount: number | null;
  currencyCode: string | null;
  billingIntervalUnit: SubscriptionBillingIntervalUnit;
  billingIntervalCount: number;
  durationLabel: string;
  /** JSON object stored in public.subscription_plans.features (never an array). */
  features: Record<string, unknown>;
  /** Editable list view derived from features.items (or object entries) for the UI. */
  featureItems: string[];
  /** JSON object stored in public.subscription_plans.limits (never an array). */
  limits: Record<string, unknown>;
  isActive: boolean;
  isPublic: boolean;
  /** Convenience display alias matching isPublic (never sent to DB). */
  isVisibleToRestaurants: boolean;
  createdBy: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  raw: Record<string, unknown>;
}

export interface UpsertSubscriptionPlanInput {
  id?: string;
  planCode: string;
  nameAr: string;
  nameEn?: string | null;
  description?: string | null;
  priceAmount?: number | null;
  currencyCode?: string | null;
  billingIntervalUnit: SubscriptionBillingIntervalUnit;
  billingIntervalCount: number;
  /** Must be a plain JSON object (e.g. { items: [...] }), never an array. */
  features: Record<string, unknown>;
  /** Must be a plain JSON object, never an array or primitive. */
  limits: Record<string, unknown>;
  isActive: boolean;
  isPublic: boolean;
}

export interface RestaurantDirectoryMinimal {
  id: string;
  restaurantName: string;
  registrationStatus: string;
}

export interface RestaurantSubscriptionRecord {
  id: string;
  restaurantId: string;
  planId: string | null;
  planName: string | null;
  status: string;
  subscriptionType: string;
  startsAt: string | null;
  endsAt: string | null;
  renewedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  raw: Record<string, unknown>;
}

export interface RestaurantSubscriptionGrantRecord {
  id: string;
  restaurantId: string;
  planId: string | null;
  grantType: SubscriptionGrantType;
  rawGrantType: string;
  reason: string;
  startsAt: string | null;
  endsAt: string | null;
  durationMonths: number | null;
  grantedBy: string | null;
  createdAt: string | null;
  raw: Record<string, unknown>;
}

export interface SubscriptionPaymentRecord {
  id: string;
  restaurantId: string | null;
  subscriptionId: string | null;
  amount: number | null;
  currency: string;
  status: string;
  provider: string | null;
  reference: string | null;
  paidAt: string | null;
  createdAt: string | null;
  raw: Record<string, unknown>;
}

export interface SubscriptionEventRecord {
  id: string;
  eventType: string;
  restaurantId: string | null;
  subscriptionId: string | null;
  planId: string | null;
  actorId: string | null;
  actorLabel: string | null;
  payload: Record<string, unknown> | null;
  createdAt: string | null;
  raw: Record<string, unknown>;
}

export interface RestaurantSubscriptionOverview {
  restaurant: RestaurantDirectoryMinimal;
  currentSubscription: RestaurantSubscriptionRecord | null;
  subscriptionHistory: RestaurantSubscriptionRecord[];
  grants: RestaurantSubscriptionGrantRecord[];
  payments: SubscriptionPaymentRecord[];
  renewals: SubscriptionEventRecord[];
  hasTransitionalGrant: boolean;
  hasFutureFreeGrant: boolean;
}

export interface CreateAdminGrantInput {
  restaurantId: string;
  grantType: SubscriptionGrantType;
  reason: string;
  planId?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  durationMonths?: number | null;
  /** Must be explicitly true when manually issuing a transitional grant. */
  confirmManualTransitional?: boolean;
}

export interface SubscriptionTableStatus {
  table: AllowedSubscriptionTable;
  ok: boolean;
  rowCount: number;
  error: string | null;
  errorCode: string | null;
  errorCategory: SubscriptionErrorCategory | null;
}

export interface SubscriptionDashboardCounts {
  totalPlans: number;
  activePlans: number;
  visiblePlans: number;
  totalSubscriptions: number;
  activeSubscriptions: number;
  totalGrants: number;
  totalPayments: number;
  totalEvents: number;
  tableStatuses: SubscriptionTableStatus[];
}

export interface SubscriptionIntegrationSnapshot {
  plans: SubscriptionPlanRecord[];
  restaurants: RestaurantDirectoryMinimal[];
  subscriptions: RestaurantSubscriptionRecord[];
  grants: RestaurantSubscriptionGrantRecord[];
  payments: SubscriptionPaymentRecord[];
  events: SubscriptionEventRecord[];
  overviews: RestaurantSubscriptionOverview[];
  tableStatuses: SubscriptionTableStatus[];
}
