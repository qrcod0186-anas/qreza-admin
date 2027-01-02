import { subscriptionMockRepository } from '@/src/repositories/subscriptionMockRepository';
import type {
  RestaurantPlanViewRow,
  RestaurantSubscription,
  SubscriptionActionResult,
  SubscriptionAdminContext,
  SubscriptionExpirationStatus,
} from '@/src/types/subscription';
import {
  addDaysIso,
  diffDaysIso,
  getGlobalPlan,
  getTodayIso,
  GRACE_PERIOD_DAYS,
} from './subscriptionCatalog';
import {
  assertSubscriptionAdminPermission,
  subscriptionNotificationService,
} from './SubscriptionNotificationService';

export interface ExpirationEvaluation {
  expirationStatus: SubscriptionExpirationStatus;
  graceEndsAt: string;
  daysRemaining: number;
  daysPastExpiry: number;
  recommendedServiceStatus: RestaurantSubscription['serviceStatus'];
}

export function evaluateSubscriptionExpiration(
  subscription: RestaurantSubscription,
  referenceDate: Date = new Date(),
): ExpirationEvaluation {
  const today = getTodayIso(referenceDate);
  const graceEndsAt = addDaysIso(
    subscription.endDate,
    subscription.gracePeriodDays || GRACE_PERIOD_DAYS,
  );
  const daysRemaining = diffDaysIso(today, subscription.endDate);
  const daysPastExpiry = daysRemaining < 0 ? Math.abs(daysRemaining) : 0;

  if (subscription.serviceStatus === 'suspended') {
    return {
      expirationStatus: 'suspended',
      graceEndsAt,
      daysRemaining,
      daysPastExpiry,
      recommendedServiceStatus: 'suspended',
    };
  }

  if (daysRemaining >= 0) {
    return {
      expirationStatus: daysRemaining <= 30 ? 'expiring_this_month' : 'active',
      graceEndsAt,
      daysRemaining,
      daysPastExpiry: 0,
      recommendedServiceStatus: 'active',
    };
  }

  if (daysPastExpiry <= (subscription.gracePeriodDays || GRACE_PERIOD_DAYS)) {
    return {
      expirationStatus: 'grace_period',
      graceEndsAt,
      daysRemaining,
      daysPastExpiry,
      recommendedServiceStatus: 'grace_active',
    };
  }

  return {
    expirationStatus: 'grace_expired',
    graceEndsAt,
    daysRemaining,
    daysPastExpiry,
    recommendedServiceStatus: 'suspended',
  };
}

export function buildRestaurantPlanViewRow(
  subscription: RestaurantSubscription,
  referenceDate: Date = new Date(),
): RestaurantPlanViewRow {
  const globalPlan = getGlobalPlan(subscription.nominalPlanCode);
  const override = subscription.overrideId
    ? subscriptionMockRepository.getOverrideByRestaurant(subscription.restaurantId)
    : null;
  const cards = subscriptionMockRepository.listCardsByRestaurant(subscription.restaurantId);
  const evalResult = evaluateSubscriptionExpiration(subscription, referenceDate);

  const activeCardsCount = cards.filter((c) => c.status === 'active').length;
  const subscriptionSuspendedCardsCount = cards.filter(
    (c) => c.status === 'suspended_subscription',
  ).length;
  const adminSuspendedCardsCount = cards.filter((c) => c.status === 'suspended_admin').length;

  return {
    subscription,
    globalPlan,
    override,
    isCustomized: Boolean(override),
    expirationStatus: evalResult.expirationStatus,
    graceEndsAt: evalResult.graceEndsAt,
    daysRemaining: evalResult.daysRemaining,
    daysPastExpiry: evalResult.daysPastExpiry,
    activeCardsCount,
    subscriptionSuspendedCardsCount,
    adminSuspendedCardsCount,
    totalLinkedCardsCount: cards.length,
    cards,
  };
}

/**
 * Independent Expiration & Grace Period Service (3 days grace after expiry).
 * Suspending service stops menu access ONLY — NEVER deletes QR codes, tables, orders, or invoices.
 */
export class SubscriptionExpirationService {
  evaluate(
    subscription: RestaurantSubscription,
    referenceDate: Date = new Date(),
  ): ExpirationEvaluation {
    return evaluateSubscriptionExpiration(subscription, referenceDate);
  }

  listExpiringAndGraceRows(referenceDate: Date = new Date()): RestaurantPlanViewRow[] {
    const subs = subscriptionMockRepository.listSubscriptions();
    return subs
      .map((sub) => buildRestaurantPlanViewRow(sub, referenceDate))
      .filter(
        (row) =>
          row.expirationStatus === 'expiring_this_month' ||
          row.expirationStatus === 'grace_period' ||
          row.expirationStatus === 'grace_expired' ||
          row.expirationStatus === 'suspended',
      )
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
  }

  suspendServiceForRestaurant(
    restaurantId: string,
    ctx: SubscriptionAdminContext,
    options?: {
      reason?: 'subscription_expired' | 'admin_manual';
      simulateNotificationFailure?: boolean;
      referenceDate?: Date;
    },
  ): SubscriptionActionResult {
    assertSubscriptionAdminPermission(ctx);
    const sub = subscriptionMockRepository.getSubscriptionByRestaurant(restaurantId);
    if (!sub) {
      throw new Error(`Restaurant subscription not found: ${restaurantId}`);
    }

    const now = (options?.referenceDate ?? new Date()).toISOString();
    const reason = options?.reason ?? 'subscription_expired';

    // Stop menu service WITHOUT deleting QR codes, tables, orders, or invoices!
    const updatedSub: RestaurantSubscription = {
      ...sub,
      serviceStatus: 'suspended',
      suspendedReason: reason,
      updatedAt: now,
    };
    subscriptionMockRepository.upsertSubscription(updatedSub);

    const notification = subscriptionNotificationService.sendOwnerNotification(
      {
        restaurantId: sub.restaurantId,
        restaurantName: sub.restaurantName,
        ownerEmail: sub.ownerEmail,
        type: 'service_suspended',
        titleAr: 'تم إيقاف خدمة المنيو مؤقتًا (بياناتك محفوظة)',
        titleEn: 'Menu service temporarily suspended (data preserved)',
        bodyAr: `تم إيقاف خدمة المنيو لمطعم ${sub.restaurantName}. جميع رموز QR والطاولات والطلبات والفواتير محفوظة بالكامل، ويمكن إعادة التشغيل فور التجديد.`,
        bodyEn: `Menu service for ${sub.restaurantName} has been suspended. All QR codes, tables, orders, and invoices remain preserved until renewal.`,
        simulateMode: options?.simulateNotificationFailure ? 'failed_mock' : 'sent_mock',
      },
      ctx,
    );

    const refreshed = subscriptionMockRepository.getSubscriptionByRestaurant(restaurantId)!;
    return {
      data: buildRestaurantPlanViewRow(refreshed, options?.referenceDate),
      notification,
      isMockData: true,
    };
  }

  /**
   * Simulates toggling a single card's manual admin suspension flag so QA can verify
   * strict separation between admin-suspended and subscription-suspended cards.
   */
  toggleAdminCardSuspension(
    restaurantId: string,
    cardId: string,
    ctx: SubscriptionAdminContext,
    referenceDate: Date = new Date(),
  ): SubscriptionActionResult {
    assertSubscriptionAdminPermission(ctx);
    const sub = subscriptionMockRepository.getSubscriptionByRestaurant(restaurantId);
    if (!sub) {
      throw new Error(`Restaurant subscription not found: ${restaurantId}`);
    }
    const cards = subscriptionMockRepository.listCardsByRestaurant(restaurantId);
    const idx = cards.findIndex((c) => c.id === cardId);
    if (idx < 0) {
      throw new Error(`Mock card not found: ${cardId}`);
    }
    const now = referenceDate.toISOString();
    const target = cards[idx];
    cards[idx] = {
      ...target,
      status: target.status === 'suspended_admin' ? 'active' : 'suspended_admin',
      updatedAt: now,
    };
    subscriptionMockRepository.replaceRestaurantCards(restaurantId, cards);

    return {
      data: buildRestaurantPlanViewRow(sub, referenceDate),
      isMockData: true,
    };
  }
}

export const subscriptionExpirationService = new SubscriptionExpirationService();
