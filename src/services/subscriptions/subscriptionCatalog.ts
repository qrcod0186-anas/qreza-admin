import type {
  CardLimitSimulationResult,
  GlobalSubscriptionPlan,
  MockRestaurantCard,
  SubscriptionDurationMonths,
  SubscriptionPlanCode,
} from '@/src/types/subscription';

export const GRACE_PERIOD_DAYS = 3;

export const ALLOWED_DURATIONS: readonly SubscriptionDurationMonths[] = Object.freeze([1, 3, 6, 12]);

function freezePlan(plan: GlobalSubscriptionPlan): GlobalSubscriptionPlan {
  return Object.freeze({
    ...plan,
    pricesEgp: Object.freeze({ ...plan.pricesEgp }),
  });
}

/**
 * Immutable Global Subscription Catalog matching QREZA Restaurant pricing (EGP).
 * Restaurant-specific customizations NEVER alter these definitions.
 */
export const GLOBAL_SUBSCRIPTION_PLANS: readonly GlobalSubscriptionPlan[] = Object.freeze([
  freezePlan({
    code: 'free',
    nameAr: 'المجانية',
    nameEn: 'Free',
    baseCardLimit: 4,
    pricesEgp: { 1: 0, 3: null, 6: null, 12: null },
    isFree: true,
  }),
  freezePlan({
    code: 'plan_1',
    nameAr: 'الأولى',
    nameEn: 'Plan 1',
    baseCardLimit: 4,
    pricesEgp: { 1: 40, 3: 110, 6: 200, 12: 350 },
    isFree: false,
  }),
  freezePlan({
    code: 'plan_2',
    nameAr: 'الثانية',
    nameEn: 'Plan 2',
    baseCardLimit: 8,
    pricesEgp: { 1: 60, 3: 150, 6: 250, 12: 450 },
    isFree: false,
  }),
  freezePlan({
    code: 'plan_3',
    nameAr: 'الثالثة',
    nameEn: 'Plan 3',
    baseCardLimit: 16,
    pricesEgp: { 1: 100, 3: 250, 6: 450, 12: 850 },
    isFree: false,
  }),
  freezePlan({
    code: 'plan_4',
    nameAr: 'الرابعة',
    nameEn: 'Plan 4',
    baseCardLimit: 32,
    pricesEgp: { 1: 150, 3: 400, 6: 750, 12: 1400 },
    isFree: false,
  }),
]);

export function getGlobalPlan(code: SubscriptionPlanCode): GlobalSubscriptionPlan {
  const found = GLOBAL_SUBSCRIPTION_PLANS.find((p) => p.code === code);
  if (!found) {
    throw new Error(`Unknown global subscription plan code: ${code}`);
  }
  return found;
}

export function getGlobalPlanPrice(
  code: SubscriptionPlanCode,
  duration: SubscriptionDurationMonths,
): number | null {
  return getGlobalPlan(code).pricesEgp[duration];
}

export function toIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoDate(isoDate: string): Date {
  const clean = isoDate.slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function addDaysIso(isoDate: string, days: number): string {
  const dt = parseIsoDate(isoDate);
  dt.setUTCDate(dt.getUTCDate() + days);
  return toIsoDate(dt);
}

export function addMonthsIso(isoDate: string, months: number): string {
  const dt = parseIsoDate(isoDate);
  const day = dt.getUTCDate();
  dt.setUTCMonth(dt.getUTCMonth() + months);
  // Clamp month-end rollover (e.g., Jan 31 + 1 month -> Feb 28/29)
  if (dt.getUTCDate() !== day) {
    dt.setUTCDate(0);
  }
  return toIsoDate(dt);
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const a = parseIsoDate(fromIso).getTime();
  const b = parseIsoDate(toIso).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function getTodayIso(referenceDate: Date = new Date()): string {
  return toIsoDate(referenceDate);
}

/**
 * Simulates card limit downgrade/upgrade strictly obeying business rules:
 * - Downgrade: Keep all cards linked; immediately suspend highest table numbers first.
 *   Never delete or unlink. Never touch admin-suspended cards.
 * - Upgrade: Reactivate ONLY subscription-suspended cards ordered by ascending table number.
 *   Never reactivate admin-suspended cards.
 */
export function simulateCardLimitChange(
  restaurantId: string,
  cards: MockRestaurantCard[],
  previousLimit: number,
  newLimit: number,
): CardLimitSimulationResult {
  const adminSuspended = cards.filter((c) => c.status === 'suspended_admin');
  const activeSortedDesc = cards
    .filter((c) => c.status === 'active')
    .sort((a, b) => b.tableNumber - a.tableNumber);
  const subSuspendedSortedAsc = cards
    .filter((c) => c.status === 'suspended_subscription')
    .sort((a, b) => a.tableNumber - b.tableNumber);

  const cardsToSuspend: MockRestaurantCard[] = [];
  const cardsToReactivate: MockRestaurantCard[] = [];

  if (activeSortedDesc.length > newLimit) {
    const excess = activeSortedDesc.length - Math.max(0, newLimit);
    cardsToSuspend.push(...activeSortedDesc.slice(0, excess));
  } else if (newLimit > activeSortedDesc.length && subSuspendedSortedAsc.length > 0) {
    const availableSlots = newLimit - activeSortedDesc.length;
    cardsToReactivate.push(...subSuspendedSortedAsc.slice(0, availableSlots));
  }

  const direction: CardLimitSimulationResult['direction'] =
    newLimit < previousLimit
      ? 'downgrade'
      : newLimit > previousLimit
        ? 'upgrade'
        : 'unchanged';

  return {
    restaurantId,
    previousLimit,
    newLimit,
    direction,
    cardsToSuspendIds: cardsToSuspend.map((c) => c.id),
    cardsToSuspendTables: cardsToSuspend.map((c) => c.tableNumber),
    cardsToReactivateIds: cardsToReactivate.map((c) => c.id),
    cardsToReactivateTables: cardsToReactivate.map((c) => c.tableNumber),
    adminSuspendedUntouchedIds: adminSuspended.map((c) => c.id),
    adminSuspendedUntouchedTables: adminSuspended.map((c) => c.tableNumber),
    resultingActiveCount:
      activeSortedDesc.length - cardsToSuspend.length + cardsToReactivate.length,
    resultingSubscriptionSuspendedCount:
      subSuspendedSortedAsc.length + cardsToSuspend.length - cardsToReactivate.length,
    resultingAdminSuspendedCount: adminSuspended.length,
  };
}
