import { subscriptionMockRepository } from '@/src/repositories/subscriptionMockRepository';
import type {
  GlobalSubscriptionPlan,
  RestaurantPlanViewRow,
  SubscriptionApprovalRequest,
  SubscriptionDashboardSummary,
  SubscriptionNotificationRecord,
} from '@/src/types/subscription';
import { GLOBAL_SUBSCRIPTION_PLANS } from './subscriptionCatalog';
import {
  buildRestaurantPlanViewRow,
  subscriptionExpirationService,
} from './SubscriptionExpirationService';
import { subscriptionNotificationService } from './SubscriptionNotificationService';

/**
 * Primary Admin Subscription Facade Service (Mock Only).
 * Aggregates global catalog, approvals, restaurant plans, expirations, and dashboard metrics.
 */
export class AdminSubscriptionService {
  getGlobalCatalog(): readonly GlobalSubscriptionPlan[] {
    return GLOBAL_SUBSCRIPTION_PLANS;
  }

  getApprovalRequests(): SubscriptionApprovalRequest[] {
    return subscriptionMockRepository.listRequests();
  }

  getRestaurantPlansView(referenceDate: Date = new Date()): RestaurantPlanViewRow[] {
    return subscriptionMockRepository
      .listSubscriptions()
      .map((sub) => buildRestaurantPlanViewRow(sub, referenceDate));
  }

  getExpiringSubscriptions(referenceDate: Date = new Date()): RestaurantPlanViewRow[] {
    return subscriptionExpirationService.listExpiringAndGraceRows(referenceDate);
  }

  getNotifications(restaurantId?: string): SubscriptionNotificationRecord[] {
    return subscriptionNotificationService.listNotifications(restaurantId);
  }

  getDashboardSummary(referenceDate: Date = new Date()): SubscriptionDashboardSummary {
    const requests = subscriptionMockRepository.listRequests();
    const plansView = this.getRestaurantPlansView(referenceDate);

    const pendingRequestsCount = requests.filter(
      (r) =>
        r.effectiveOutcome === 'pending' &&
        (r.accountDecision === 'pending' || r.planDecision === 'pending'),
    ).length;

    const freePlanCount = plansView.filter(
      (row) => row.subscription.nominalPlanCode === 'free',
    ).length;

    const paidPlanCount = plansView.filter(
      (row) => row.subscription.nominalPlanCode !== 'free',
    ).length;

    const expiringThisMonthCount = plansView.filter(
      (row) => row.expirationStatus === 'expiring_this_month',
    ).length;

    const inGracePeriodCount = plansView.filter(
      (row) => row.expirationStatus === 'grace_period',
    ).length;

    const graceExpiredCount = plansView.filter(
      (row) => row.expirationStatus === 'grace_expired',
    ).length;

    const suspendedServiceCount = plansView.filter(
      (row) => row.subscription.serviceStatus === 'suspended',
    ).length;

    const needsAttentionCount =
      pendingRequestsCount + inGracePeriodCount + graceExpiredCount + expiringThisMonthCount;

    return {
      pendingRequestsCount,
      freePlanCount,
      paidPlanCount,
      expiringThisMonthCount,
      inGracePeriodCount,
      graceExpiredCount,
      suspendedServiceCount,
      needsAttentionCount,
      isMockData: true,
    };
  }

  resetMockData(referenceDate: Date = new Date()): void {
    subscriptionMockRepository.reset(referenceDate);
  }
}

export const adminSubscriptionService = new AdminSubscriptionService();
