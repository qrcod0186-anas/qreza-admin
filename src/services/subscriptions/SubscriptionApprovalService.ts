import { subscriptionMockRepository } from '@/src/repositories/subscriptionMockRepository';
import type {
  AccountApprovalDecision,
  ApprovalEffectiveOutcome,
  PlanApprovalDecision,
  RestaurantSubscription,
  SubscriptionAdminContext,
  SubscriptionApprovalRequest,
  SubscriptionNotificationRecord,
} from '@/src/types/subscription';
import {
  addMonthsIso,
  getGlobalPlan,
  getTodayIso,
  GRACE_PERIOD_DAYS,
} from './subscriptionCatalog';
import {
  assertSubscriptionAdminPermission,
  subscriptionNotificationService,
} from './SubscriptionNotificationService';

export interface ApprovalDecisionResult {
  request: SubscriptionApprovalRequest;
  activatedSubscription: RestaurantSubscription | null;
  notification?: SubscriptionNotificationRecord;
  isMockData: true;
}

function computeOutcome(
  accountDecision: AccountApprovalDecision,
  planDecision: PlanApprovalDecision,
): ApprovalEffectiveOutcome {
  // Case 3: Account rejected ALWAYS blocks account & plan activation (even if planDecision === 'approved')
  if (accountDecision === 'rejected') {
    return 'account_rejected_blocked';
  }
  if (accountDecision === 'approved' && planDecision === 'approved') {
    return 'account_and_paid_activated';
  }
  if (accountDecision === 'approved' && planDecision === 'rejected') {
    return 'account_approved_free_fallback';
  }
  return 'pending';
}

/**
 * Independent Subscription Approval Service (Mock Only).
 * Strictly separates Account Approval from Plan Approval and enforces:
 * - Case 1: Account approved + Plan approved -> account approved + paid plan activated with start/end dates.
 * - Case 2: Account approved + Plan rejected -> account approved + Free plan (4 cards, 1 month, 0 EGP) auto-activated.
 * - Case 3: Account rejected -> NO account activation & NO plan activation (plan approval alone never activates).
 */
export class SubscriptionApprovalService {
  listRequests(): SubscriptionApprovalRequest[] {
    return subscriptionMockRepository.listRequests();
  }

  decideAccount(
    requestId: string,
    decision: Exclude<AccountApprovalDecision, 'pending'>,
    ctx: SubscriptionAdminContext,
    options?: { notes?: string; referenceDate?: Date },
  ): ApprovalDecisionResult {
    assertSubscriptionAdminPermission(ctx);
    const req = subscriptionMockRepository.getRequestById(requestId);
    if (!req) {
      throw new Error(`Approval request not found: ${requestId}`);
    }
    const nowDate = options?.referenceDate ?? new Date();
    const nowIso = nowDate.toISOString();

    const updated: SubscriptionApprovalRequest = {
      ...req,
      accountDecision: decision,
      accountDecidedAt: nowIso,
      decidedByAdmin: ctx.adminName,
      notes: options?.notes?.trim() || req.notes,
      effectiveOutcome: computeOutcome(decision, req.planDecision),
    };

    return this.applyEffectiveOutcome(updated, nowDate, ctx);
  }

  decidePlan(
    requestId: string,
    decision: Exclude<PlanApprovalDecision, 'pending'>,
    ctx: SubscriptionAdminContext,
    options?: { notes?: string; referenceDate?: Date },
  ): ApprovalDecisionResult {
    assertSubscriptionAdminPermission(ctx);
    const req = subscriptionMockRepository.getRequestById(requestId);
    if (!req) {
      throw new Error(`Approval request not found: ${requestId}`);
    }
    const nowDate = options?.referenceDate ?? new Date();
    const nowIso = nowDate.toISOString();

    const updated: SubscriptionApprovalRequest = {
      ...req,
      planDecision: decision,
      planDecidedAt: nowIso,
      decidedByAdmin: ctx.adminName,
      notes: options?.notes?.trim() || req.notes,
      effectiveOutcome: computeOutcome(req.accountDecision, decision),
    };

    return this.applyEffectiveOutcome(updated, nowDate, ctx);
  }

  private applyEffectiveOutcome(
    req: SubscriptionApprovalRequest,
    nowDate: Date,
    ctx: SubscriptionAdminContext,
  ): ApprovalDecisionResult {
    const savedReq = subscriptionMockRepository.updateRequest(req);
    const today = getTodayIso(nowDate);
    const nowIso = nowDate.toISOString();

    // Case 3: Account rejected -> NEVER activate account or any plan.
    if (savedReq.effectiveOutcome === 'account_rejected_blocked') {
      return {
        request: savedReq,
        activatedSubscription: null,
        isMockData: true,
      };
    }

    // Case 1: Account approved AND Plan approved -> Activate requested paid plan.
    if (savedReq.effectiveOutcome === 'account_and_paid_activated') {
      const plan = getGlobalPlan(savedReq.requestedPlanCode);
      const startDate = today;
      const endDate = addMonthsIso(startDate, savedReq.requestedDurationMonths);
      const subscription: RestaurantSubscription = {
        id: subscriptionMockRepository.nextId('sub'),
        restaurantId: savedReq.restaurantId,
        restaurantName: savedReq.restaurantName,
        ownerName: savedReq.ownerName,
        ownerEmail: savedReq.ownerEmail,
        nominalPlanCode: plan.code,
        overrideId: null,
        baseCardLimit: plan.baseCardLimit,
        effectiveCardLimit: savedReq.requestedCardLimit,
        durationMonths: savedReq.requestedDurationMonths,
        totalPriceEgp: savedReq.requestedPriceEgp,
        startDate,
        endDate,
        gracePeriodDays: GRACE_PERIOD_DAYS,
        serviceStatus: 'active',
        suspendedReason: null,
        preservedAssets: {
          qrCodesCount: savedReq.requestedCardLimit,
          tablesCount: savedReq.requestedCardLimit,
          ordersCount: 0,
          invoicesCount: 0,
        },
        lastNotificationStatus: null,
        lastNotifiedAt: null,
        updatedAt: nowIso,
      };
      subscriptionMockRepository.upsertSubscription(subscription);
      subscriptionMockRepository.seedCardsForNewRestaurant(
        savedReq.restaurantId,
        savedReq.requestedCardLimit,
      );

      const notification = subscriptionNotificationService.sendOwnerNotification(
        {
          restaurantId: savedReq.restaurantId,
          restaurantName: savedReq.restaurantName,
          ownerEmail: savedReq.ownerEmail,
          type: 'plan_approved',
          titleAr: `تم اعتماد حساب ${savedReq.restaurantName} والخطة ${plan.nameAr}`,
          titleEn: `Account and ${plan.nameEn} approved for ${savedReq.restaurantName}`,
          bodyAr: `بدأ اشتراكك من ${startDate} حتى ${endDate} بحد ${savedReq.requestedCardLimit} بطاقة.`,
          bodyEn: `Your subscription is active from ${startDate} to ${endDate} (${savedReq.requestedCardLimit} cards).`,
        },
        ctx,
      );

      return {
        request: savedReq,
        activatedSubscription:
          subscriptionMockRepository.getSubscriptionByRestaurant(savedReq.restaurantId) ??
          subscription,
        notification,
        isMockData: true,
      };
    }

    // Case 2: Account approved AND Plan rejected -> Activate Free Plan automatically (4 cards, 1 month, 0 EGP).
    if (savedReq.effectiveOutcome === 'account_approved_free_fallback') {
      const freePlan = getGlobalPlan('free');
      const startDate = today;
      const endDate = addMonthsIso(startDate, 1);
      const subscription: RestaurantSubscription = {
        id: subscriptionMockRepository.nextId('sub'),
        restaurantId: savedReq.restaurantId,
        restaurantName: savedReq.restaurantName,
        ownerName: savedReq.ownerName,
        ownerEmail: savedReq.ownerEmail,
        nominalPlanCode: freePlan.code,
        overrideId: null,
        baseCardLimit: freePlan.baseCardLimit,
        effectiveCardLimit: freePlan.baseCardLimit,
        durationMonths: 1,
        totalPriceEgp: 0,
        startDate,
        endDate,
        gracePeriodDays: GRACE_PERIOD_DAYS,
        serviceStatus: 'active',
        suspendedReason: null,
        preservedAssets: {
          qrCodesCount: freePlan.baseCardLimit,
          tablesCount: freePlan.baseCardLimit,
          ordersCount: 0,
          invoicesCount: 0,
        },
        lastNotificationStatus: null,
        lastNotifiedAt: null,
        updatedAt: nowIso,
      };
      subscriptionMockRepository.upsertSubscription(subscription);
      subscriptionMockRepository.seedCardsForNewRestaurant(
        savedReq.restaurantId,
        freePlan.baseCardLimit,
      );

      const notification = subscriptionNotificationService.sendOwnerNotification(
        {
          restaurantId: savedReq.restaurantId,
          restaurantName: savedReq.restaurantName,
          ownerEmail: savedReq.ownerEmail,
          type: 'plan_rejected_free_assigned',
          titleAr: `تم اعتماد حساب ${savedReq.restaurantName} وتفعيل الخطة المجانية`,
          titleEn: `Account approved with Free plan assigned for ${savedReq.restaurantName}`,
          bodyAr: `تم رفض الخطة المدفوعة المطلوبة بشكل مستقل، وتم تفعيل الخطة المجانية تلقائيًا (4 بطاقات لمدة شهر) من ${startDate} حتى ${endDate}.`,
          bodyEn: `The requested paid plan was rejected; the Free plan (4 cards for 1 month) was activated automatically.`,
        },
        ctx,
      );

      return {
        request: savedReq,
        activatedSubscription:
          subscriptionMockRepository.getSubscriptionByRestaurant(savedReq.restaurantId) ??
          subscription,
        notification,
        isMockData: true,
      };
    }

    return {
      request: savedReq,
      activatedSubscription: null,
      isMockData: true,
    };
  }
}

export const subscriptionApprovalService = new SubscriptionApprovalService();
