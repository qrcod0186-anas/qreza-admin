export type SubscriptionPlanCode = 'free' | 'plan_1' | 'plan_2' | 'plan_3' | 'plan_4';

export type SubscriptionDurationMonths = 1 | 3 | 6 | 12;

export type AccountApprovalDecision = 'pending' | 'approved' | 'rejected';

export type PlanApprovalDecision = 'pending' | 'approved' | 'rejected';

export type ApprovalEffectiveOutcome =
  | 'pending'
  | 'account_and_paid_activated'
  | 'account_approved_free_fallback'
  | 'account_rejected_blocked';

export type SubscriptionExpirationStatus =
  | 'active'
  | 'expiring_this_month'
  | 'grace_period'
  | 'grace_expired'
  | 'suspended';

export type RestaurantServiceStatus = 'active' | 'grace_active' | 'suspended';

export type ServiceSuspensionReason = 'subscription_expired' | 'admin_manual' | null;

export type MockCardStatus = 'active' | 'suspended_subscription' | 'suspended_admin';

export type SubscriptionNotificationStatus = 'prepared' | 'sent_mock' | 'failed_mock';

export type SubscriptionNotificationType =
  | 'expiring_reminder'
  | 'grace_period_warning'
  | 'service_suspended'
  | 'service_restored'
  | 'plan_approved'
  | 'plan_rejected_free_assigned'
  | 'plan_customized'
  | 'renewed';

/**
 * 1) Global Plan Catalog (immutable public pricing in EGP).
 * Never mutated by per-restaurant customizations.
 */
export interface GlobalSubscriptionPlan {
  readonly code: SubscriptionPlanCode;
  readonly nameAr: string;
  readonly nameEn: string;
  readonly baseCardLimit: number;
  readonly pricesEgp: Readonly<Record<SubscriptionDurationMonths, number | null>>;
  readonly isFree: boolean;
}

/**
 * 2) Independent per-restaurant Admin Override / Custom Offer.
 * Does not modify the global plan catalog.
 */
export interface AdminPlanOverride {
  id: string;
  restaurantId: string;
  nominalPlanCode: SubscriptionPlanCode;
  customCardLimit: number;
  durationMonths: SubscriptionDurationMonths;
  customTotalPriceEgp: number;
  startDate: string;
  endDate: string;
  notes?: string;
  assignedByAdmin: string;
  assignedAt: string;
}

/**
 * 3) Effective Restaurant Subscription (computed/linked state).
 */
export interface RestaurantSubscription {
  id: string;
  restaurantId: string;
  restaurantName: string;
  ownerName: string;
  ownerEmail: string;
  nominalPlanCode: SubscriptionPlanCode;
  overrideId: string | null;
  baseCardLimit: number;
  effectiveCardLimit: number;
  durationMonths: SubscriptionDurationMonths;
  totalPriceEgp: number;
  startDate: string;
  endDate: string;
  gracePeriodDays: number;
  serviceStatus: RestaurantServiceStatus;
  suspendedReason: ServiceSuspensionReason;
  /** Preserved asset counters to demonstrate zero deletion on service stop */
  preservedAssets: {
    qrCodesCount: number;
    tablesCount: number;
    ordersCount: number;
    invoicesCount: number;
  };
  lastNotificationStatus: SubscriptionNotificationStatus | null;
  lastNotifiedAt: string | null;
  updatedAt: string;
}

export interface MockRestaurantCard {
  id: string;
  restaurantId: string;
  tableNumber: number;
  serialNumber: string;
  status: MockCardStatus;
  updatedAt: string;
}

export interface CardLimitSimulationResult {
  restaurantId: string;
  previousLimit: number;
  newLimit: number;
  direction: 'downgrade' | 'upgrade' | 'unchanged';
  cardsToSuspendIds: string[];
  cardsToSuspendTables: number[];
  cardsToReactivateIds: string[];
  cardsToReactivateTables: number[];
  adminSuspendedUntouchedIds: string[];
  adminSuspendedUntouchedTables: number[];
  resultingActiveCount: number;
  resultingSubscriptionSuspendedCount: number;
  resultingAdminSuspendedCount: number;
}

export interface SubscriptionApprovalRequest {
  id: string;
  restaurantId: string;
  restaurantName: string;
  ownerName: string;
  ownerEmail: string;
  submittedAt: string;
  requestedPlanCode: SubscriptionPlanCode;
  requestedCardLimit: number;
  requestedDurationMonths: SubscriptionDurationMonths;
  requestedPriceEgp: number;
  accountDecision: AccountApprovalDecision;
  planDecision: PlanApprovalDecision;
  effectiveOutcome: ApprovalEffectiveOutcome;
  accountDecidedAt: string | null;
  planDecidedAt: string | null;
  decidedByAdmin: string | null;
  notes?: string;
}

export interface SubscriptionNotificationRecord {
  id: string;
  restaurantId: string;
  restaurantName: string;
  ownerEmail: string;
  type: SubscriptionNotificationType;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  status: SubscriptionNotificationStatus;
  createdAt: string;
  updatedAt: string;
  mockDeliveryNote: string;
}

export interface RestaurantPlanViewRow {
  subscription: RestaurantSubscription;
  globalPlan: GlobalSubscriptionPlan;
  override: AdminPlanOverride | null;
  isCustomized: boolean;
  expirationStatus: SubscriptionExpirationStatus;
  graceEndsAt: string;
  daysRemaining: number;
  daysPastExpiry: number;
  activeCardsCount: number;
  subscriptionSuspendedCardsCount: number;
  adminSuspendedCardsCount: number;
  totalLinkedCardsCount: number;
  cards: MockRestaurantCard[];
}

export interface SubscriptionDashboardSummary {
  pendingRequestsCount: number;
  freePlanCount: number;
  paidPlanCount: number;
  expiringThisMonthCount: number;
  inGracePeriodCount: number;
  graceExpiredCount: number;
  suspendedServiceCount: number;
  needsAttentionCount: number;
  isMockData: true;
}

export interface SubscriptionAdminContext {
  adminName: string;
  canManageRestaurants: boolean;
}

export interface CustomPlanAssignmentInput {
  restaurantId: string;
  nominalPlanCode: SubscriptionPlanCode;
  customCardLimit: number;
  durationMonths: SubscriptionDurationMonths;
  customTotalPriceEgp: number;
  startDate: string;
  endDate: string;
  notes?: string;
}

export interface DifferentPlanRenewalInput {
  restaurantId: string;
  planCode: SubscriptionPlanCode;
  allowedCardLimit: number;
  durationMonths: SubscriptionDurationMonths;
  totalPriceEgp: number;
  startDate: string;
  endDate: string;
  notes?: string;
}

export interface SubscriptionActionResult<T = RestaurantPlanViewRow> {
  data: T;
  cardImpact?: CardLimitSimulationResult;
  notification?: SubscriptionNotificationRecord;
  isMockData: true;
}
