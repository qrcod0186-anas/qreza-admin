import { subscriptionMockRepository } from '@/src/repositories/subscriptionMockRepository';
import type {
  AdminPlanOverride,
  CardLimitSimulationResult,
  CustomPlanAssignmentInput,
  RestaurantSubscription,
  SubscriptionActionResult,
  SubscriptionAdminContext,
} from '@/src/types/subscription';
import {
  getGlobalPlan,
  simulateCardLimitChange,
} from './subscriptionCatalog';
import { buildRestaurantPlanViewRow } from './SubscriptionExpirationService';
import {
  assertSubscriptionAdminPermission,
  subscriptionNotificationService,
} from './SubscriptionNotificationService';

export function applySimulatedCardLimit(
  restaurantId: string,
  previousLimit: number,
  newLimit: number,
  nowIso: string,
): CardLimitSimulationResult {
  const cards = subscriptionMockRepository.listCardsByRestaurant(restaurantId);
  const impact = simulateCardLimitChange(restaurantId, cards, previousLimit, newLimit);
  const suspendSet = new Set(impact.cardsToSuspendIds);
  const reactivateSet = new Set(impact.cardsToReactivateIds);

  if (suspendSet.size > 0 || reactivateSet.size > 0) {
    const updated = cards.map((card) => {
      if (card.status === 'suspended_admin') {
        // NEVER touch admin-suspended cards during downgrade or upgrade!
        return card;
      }
      if (suspendSet.has(card.id)) {
        return { ...card, status: 'suspended_subscription' as const, updatedAt: nowIso };
      }
      if (reactivateSet.has(card.id)) {
        return { ...card, status: 'active' as const, updatedAt: nowIso };
      }
      return card;
    });
    subscriptionMockRepository.replaceRestaurantCards(restaurantId, updated);
  }

  return impact;
}

/**
 * Independent Restaurant Plan Assignment Service (Mock Only).
 * Strictly separates Global Plan, Admin Override, and Effective Subscription.
 * Customizing a restaurant NEVER modifies GLOBAL_SUBSCRIPTION_PLANS.
 */
export class RestaurantPlanAssignmentService {
  previewCardImpact(restaurantId: string, nextLimit: number): CardLimitSimulationResult {
    const sub = subscriptionMockRepository.getSubscriptionByRestaurant(restaurantId);
    if (!sub) {
      throw new Error(`Restaurant subscription not found: ${restaurantId}`);
    }
    const cards = subscriptionMockRepository.listCardsByRestaurant(restaurantId);
    return simulateCardLimitChange(restaurantId, cards, sub.effectiveCardLimit, nextLimit);
  }

  assignCustomPlan(
    input: CustomPlanAssignmentInput,
    ctx: SubscriptionAdminContext,
    referenceDate: Date = new Date(),
  ): SubscriptionActionResult {
    assertSubscriptionAdminPermission(ctx);

    const sub = subscriptionMockRepository.getSubscriptionByRestaurant(input.restaurantId);
    if (!sub) {
      throw new Error(`Restaurant subscription not found: ${input.restaurantId}`);
    }

    if (!Number.isInteger(input.customCardLimit) || input.customCardLimit < 1 || input.customCardLimit > 500) {
      throw new Error('حد البطاقات المخصص يجب أن يكون رقمًا صحيحًا بين 1 و500.');
    }
    if (!Number.isFinite(input.customTotalPriceEgp) || input.customTotalPriceEgp < 0) {
      throw new Error('السعر الإجمالي يجب أن يكون صفرًا أو قيمة موجبة.');
    }
    if (!input.startDate || !input.endDate || input.endDate < input.startDate) {
      throw new Error('تاريخ الانتهاء يجب أن يكون مساويًا أو لاحقًا لتاريخ البداية.');
    }

    const globalPlan = getGlobalPlan(input.nominalPlanCode);
    const nowIso = referenceDate.toISOString();

    const override: AdminPlanOverride = {
      id: subscriptionMockRepository.nextId('ovr'),
      restaurantId: input.restaurantId,
      nominalPlanCode: globalPlan.code,
      customCardLimit: input.customCardLimit,
      durationMonths: input.durationMonths,
      customTotalPriceEgp: Math.round(input.customTotalPriceEgp * 100) / 100,
      startDate: input.startDate,
      endDate: input.endDate,
      notes: input.notes?.trim() || undefined,
      assignedByAdmin: ctx.adminName,
      assignedAt: nowIso,
    };

    subscriptionMockRepository.upsertOverride(override);

    const cardImpact = applySimulatedCardLimit(
      input.restaurantId,
      sub.effectiveCardLimit,
      input.customCardLimit,
      nowIso,
    );

    const updatedSub: RestaurantSubscription = {
      ...sub,
      nominalPlanCode: globalPlan.code,
      overrideId: override.id,
      baseCardLimit: globalPlan.baseCardLimit,
      effectiveCardLimit: input.customCardLimit,
      durationMonths: input.durationMonths,
      totalPriceEgp: override.customTotalPriceEgp,
      startDate: input.startDate,
      endDate: input.endDate,
      updatedAt: nowIso,
    };
    subscriptionMockRepository.upsertSubscription(updatedSub);

    const notification = subscriptionNotificationService.sendOwnerNotification(
      {
        restaurantId: sub.restaurantId,
        restaurantName: sub.restaurantName,
        ownerEmail: sub.ownerEmail,
        type: 'plan_customized',
        titleAr: `تحديث تخصيص اشتراك ${sub.restaurantName}`,
        titleEn: `Custom subscription updated for ${sub.restaurantName}`,
        bodyAr: `الخطة الاسمية: ${globalPlan.nameAr} — حد البطاقات: ${input.customCardLimit} — المدة: ${input.durationMonths} شهر — السعر الإجمالي: ${override.customTotalPriceEgp} جنيه.`,
        bodyEn: `Nominal plan: ${globalPlan.nameEn} — Limit: ${input.customCardLimit} cards — Duration: ${input.durationMonths} mo — Total: ${override.customTotalPriceEgp} EGP.`,
      },
      ctx,
    );

    const refreshed = subscriptionMockRepository.getSubscriptionByRestaurant(input.restaurantId)!;
    return {
      data: buildRestaurantPlanViewRow(refreshed, referenceDate),
      cardImpact,
      notification,
      isMockData: true,
    };
  }
}

export const restaurantPlanAssignmentService = new RestaurantPlanAssignmentService();
