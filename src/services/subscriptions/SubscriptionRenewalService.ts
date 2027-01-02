import { subscriptionMockRepository } from '@/src/repositories/subscriptionMockRepository';
import type {
  DifferentPlanRenewalInput,
  RestaurantSubscription,
  SubscriptionActionResult,
  SubscriptionAdminContext,
} from '@/src/types/subscription';
import {
  addDaysIso,
  addMonthsIso,
  getGlobalPlan,
  getTodayIso,
} from './subscriptionCatalog';
import { applySimulatedCardLimit } from './RestaurantPlanAssignmentService';
import { buildRestaurantPlanViewRow } from './SubscriptionExpirationService';
import {
  assertSubscriptionAdminPermission,
  subscriptionNotificationService,
} from './SubscriptionNotificationService';

/**
 * Independent Subscription Renewal Service (Mock Only).
 * Supports:
 * 1. Renewing the exact same plan (preserving plan, card limit, price, and any custom override).
 * 2. Renewing with a different plan (specifying plan, allowed limit, duration, total price, start/end dates).
 * Restores suspended service safely without deleting QR/tables/orders/invoices.
 */
export class SubscriptionRenewalService {
  renewSamePlan(
    restaurantId: string,
    ctx: SubscriptionAdminContext,
    referenceDate: Date = new Date(),
  ): SubscriptionActionResult {
    assertSubscriptionAdminPermission(ctx);
    const sub = subscriptionMockRepository.getSubscriptionByRestaurant(restaurantId);
    if (!sub) {
      throw new Error(`Restaurant subscription not found: ${restaurantId}`);
    }

    const today = getTodayIso(referenceDate);
    const nowIso = referenceDate.toISOString();
    // If still active/not expired yet, extend starting from endDate + 1 day; otherwise start today.
    const nextStartDate = sub.endDate >= today ? addDaysIso(sub.endDate, 1) : today;
    const nextEndDate = addMonthsIso(nextStartDate, sub.durationMonths);
    const wasSuspended = sub.serviceStatus === 'suspended';

    // Preserve admin override unchanged (only update dates on the active subscription)
    const existingOverride = sub.overrideId
      ? subscriptionMockRepository.getOverrideByRestaurant(restaurantId)
      : null;
    if (existingOverride) {
      subscriptionMockRepository.upsertOverride({
        ...existingOverride,
        startDate: nextStartDate,
        endDate: nextEndDate,
      });
    }

    const updatedSub: RestaurantSubscription = {
      ...sub,
      startDate: nextStartDate,
      endDate: nextEndDate,
      serviceStatus: 'active',
      suspendedReason: null,
      updatedAt: nowIso,
    };
    subscriptionMockRepository.upsertSubscription(updatedSub);

    const cardImpact = applySimulatedCardLimit(
      restaurantId,
      sub.effectiveCardLimit,
      sub.effectiveCardLimit,
      nowIso,
    );

    const notification = subscriptionNotificationService.sendOwnerNotification(
      {
        restaurantId: sub.restaurantId,
        restaurantName: sub.restaurantName,
        ownerEmail: sub.ownerEmail,
        type: wasSuspended ? 'service_restored' : 'renewed',
        titleAr: wasSuspended
          ? `تم تجديد الاشتراك وإعادة تشغيل خدمة ${sub.restaurantName}`
          : `تم تجديد نفس خطة ${sub.restaurantName}`,
        titleEn: wasSuspended
          ? `Subscription renewed & service restored for ${sub.restaurantName}`
          : `Same plan renewed for ${sub.restaurantName}`,
        bodyAr: `تم تمديد الاشتراك لمدة ${sub.durationMonths} شهر حتى ${nextEndDate} بنفس حد البطاقات (${sub.effectiveCardLimit}) والسعر (${sub.totalPriceEgp} جنيه).`,
        bodyEn: `Extended for ${sub.durationMonths} mo until ${nextEndDate} (${sub.effectiveCardLimit} cards, ${sub.totalPriceEgp} EGP).`,
      },
      ctx,
    );

    const refreshed = subscriptionMockRepository.getSubscriptionByRestaurant(restaurantId)!;
    return {
      data: buildRestaurantPlanViewRow(refreshed, referenceDate),
      cardImpact,
      notification,
      isMockData: true,
    };
  }

  renewWithDifferentPlan(
    input: DifferentPlanRenewalInput,
    ctx: SubscriptionAdminContext,
    referenceDate: Date = new Date(),
  ): SubscriptionActionResult {
    assertSubscriptionAdminPermission(ctx);
    const sub = subscriptionMockRepository.getSubscriptionByRestaurant(input.restaurantId);
    if (!sub) {
      throw new Error(`Restaurant subscription not found: ${input.restaurantId}`);
    }

    if (!Number.isInteger(input.allowedCardLimit) || input.allowedCardLimit < 1 || input.allowedCardLimit > 500) {
      throw new Error('الحد المسموح به للبطاقات يجب أن يكون رقمًا صحيحًا بين 1 و500.');
    }
    if (!Number.isFinite(input.totalPriceEgp) || input.totalPriceEgp < 0) {
      throw new Error('السعر الإجمالي يجب أن يكون صفرًا أو قيمة موجبة.');
    }
    if (!input.startDate || !input.endDate || input.endDate < input.startDate) {
      throw new Error('تاريخ الانتهاء يجب أن يكون مساويًا أو لاحقًا لتاريخ البداية.');
    }

    const globalPlan = getGlobalPlan(input.planCode);
    const nowIso = referenceDate.toISOString();
    const wasSuspended = sub.serviceStatus === 'suspended';
    const stdPrice = globalPlan.pricesEgp[input.durationMonths];
    const isCustom =
      input.allowedCardLimit !== globalPlan.baseCardLimit ||
      stdPrice === null ||
      Math.abs(input.totalPriceEgp - stdPrice) > 0.001;

    let overrideId: string | null = null;
    if (isCustom) {
      overrideId = subscriptionMockRepository.nextId('ovr');
      subscriptionMockRepository.upsertOverride({
        id: overrideId,
        restaurantId: input.restaurantId,
        nominalPlanCode: globalPlan.code,
        customCardLimit: input.allowedCardLimit,
        durationMonths: input.durationMonths,
        customTotalPriceEgp: Math.round(input.totalPriceEgp * 100) / 100,
        startDate: input.startDate,
        endDate: input.endDate,
        notes: input.notes?.trim() || undefined,
        assignedByAdmin: ctx.adminName,
        assignedAt: nowIso,
      });
    } else {
      subscriptionMockRepository.deleteOverrideByRestaurant(input.restaurantId);
    }

    const cardImpact = applySimulatedCardLimit(
      input.restaurantId,
      sub.effectiveCardLimit,
      input.allowedCardLimit,
      nowIso,
    );

    const updatedSub: RestaurantSubscription = {
      ...sub,
      nominalPlanCode: globalPlan.code,
      overrideId,
      baseCardLimit: globalPlan.baseCardLimit,
      effectiveCardLimit: input.allowedCardLimit,
      durationMonths: input.durationMonths,
      totalPriceEgp: Math.round(input.totalPriceEgp * 100) / 100,
      startDate: input.startDate,
      endDate: input.endDate,
      serviceStatus: 'active',
      suspendedReason: null,
      updatedAt: nowIso,
    };
    subscriptionMockRepository.upsertSubscription(updatedSub);

    const notification = subscriptionNotificationService.sendOwnerNotification(
      {
        restaurantId: sub.restaurantId,
        restaurantName: sub.restaurantName,
        ownerEmail: sub.ownerEmail,
        type: wasSuspended ? 'service_restored' : 'renewed',
        titleAr: wasSuspended
          ? `تم التجديد بخطة جديدة وإعادة تشغيل ${sub.restaurantName}`
          : `تم تجديد اشتراك ${sub.restaurantName} بخطة ${globalPlan.nameAr}`,
        titleEn: wasSuspended
          ? `Renewed on new plan & restored service for ${sub.restaurantName}`
          : `Renewed ${sub.restaurantName} on ${globalPlan.nameEn}`,
        bodyAr: `الخطة: ${globalPlan.nameAr} — حد البطاقات: ${input.allowedCardLimit} — المدة: ${input.durationMonths} شهر — السعر: ${updatedSub.totalPriceEgp} جنيه (حتى ${input.endDate}).`,
        bodyEn: `Plan: ${globalPlan.nameEn} — Limit: ${input.allowedCardLimit} cards — Duration: ${input.durationMonths} mo — Total: ${updatedSub.totalPriceEgp} EGP (until ${input.endDate}).`,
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

export const subscriptionRenewalService = new SubscriptionRenewalService();
