import {
  addDaysIso,
  addMonthsIso,
  getTodayIso,
  GRACE_PERIOD_DAYS,
} from '@/src/services/subscriptions/subscriptionCatalog';
import type {
  AdminPlanOverride,
  MockRestaurantCard,
  RestaurantSubscription,
  SubscriptionApprovalRequest,
  SubscriptionNotificationRecord,
} from '@/src/types/subscription';

export interface SubscriptionMockSnapshot {
  overrides: AdminPlanOverride[];
  subscriptions: RestaurantSubscription[];
  requests: SubscriptionApprovalRequest[];
  cards: MockRestaurantCard[];
  notifications: SubscriptionNotificationRecord[];
}

function buildCards(
  restaurantId: string,
  serialPrefix: string,
  count: number,
  options?: {
    subscriptionSuspendedTables?: number[];
    adminSuspendedTables?: number[];
  },
): MockRestaurantCard[] {
  const subSusp = new Set(options?.subscriptionSuspendedTables ?? []);
  const admSusp = new Set(options?.adminSuspendedTables ?? []);
  const now = new Date().toISOString();
  const list: MockRestaurantCard[] = [];
  for (let t = 1; t <= count; t += 1) {
    const status = admSusp.has(t)
      ? 'suspended_admin'
      : subSusp.has(t)
        ? 'suspended_subscription'
        : 'active';
    list.push({
      id: `mock-card-${restaurantId}-${t}`,
      restaurantId,
      tableNumber: t,
      serialNumber: `QREZA-MOCK-${serialPrefix}-${String(t).padStart(3, '0')}`,
      status,
      updatedAt: now,
    });
  }
  return list;
}

function createSeedSnapshot(referenceDate: Date = new Date()): SubscriptionMockSnapshot {
  const today = getTodayIso(referenceDate);
  const nowIso = referenceDate.toISOString();

  // Example explicitly requested: مطعم البركة — nominal Plan 1, custom 8 cards, 3 months, 120 EGP
  const barakaOverride: AdminPlanOverride = {
    id: 'ovr-baraka-001',
    restaurantId: 'rest-baraka',
    nominalPlanCode: 'plan_1',
    customCardLimit: 8,
    durationMonths: 3,
    customTotalPriceEgp: 120,
    startDate: addMonthsIso(today, -1),
    endDate: addMonthsIso(today, 2),
    notes: 'تخصيص إداري تجريبي لعميل قديم (لا يؤثر على أسعار الخطة الأولى العامة).',
    assignedByAdmin: 'مدير النظام (Mock)',
    assignedAt: nowIso,
  };

  const subscriptions: RestaurantSubscription[] = [
    {
      id: 'sub-baraka',
      restaurantId: 'rest-baraka',
      restaurantName: 'مطعم البركة',
      ownerName: 'أحمد محمود',
      ownerEmail: 'baraka.mock@example.local',
      nominalPlanCode: 'plan_1',
      overrideId: barakaOverride.id,
      baseCardLimit: 4,
      effectiveCardLimit: 8,
      durationMonths: 3,
      totalPriceEgp: 120,
      startDate: barakaOverride.startDate,
      endDate: barakaOverride.endDate,
      gracePeriodDays: GRACE_PERIOD_DAYS,
      serviceStatus: 'active',
      suspendedReason: null,
      preservedAssets: { qrCodesCount: 8, tablesCount: 8, ordersCount: 142, invoicesCount: 118 },
      lastNotificationStatus: null,
      lastNotifiedAt: null,
      updatedAt: nowIso,
    },
    {
      id: 'sub-nile',
      restaurantId: 'rest-nile',
      restaurantName: 'مشويات النيل',
      ownerName: 'كريم حسن',
      ownerEmail: 'nile.mock@example.local',
      nominalPlanCode: 'free',
      overrideId: null,
      baseCardLimit: 4,
      effectiveCardLimit: 4,
      durationMonths: 1,
      totalPriceEgp: 0,
      startDate: addDaysIso(today, -20),
      endDate: addDaysIso(today, 10),
      gracePeriodDays: GRACE_PERIOD_DAYS,
      serviceStatus: 'active',
      suspendedReason: null,
      preservedAssets: { qrCodesCount: 4, tablesCount: 4, ordersCount: 53, invoicesCount: 41 },
      lastNotificationStatus: null,
      lastNotifiedAt: null,
      updatedAt: nowIso,
    },
    {
      id: 'sub-yasmin',
      restaurantId: 'rest-yasmin',
      restaurantName: 'كافيه الياسمين',
      ownerName: 'سارة علي',
      ownerEmail: 'yasmin.mock@example.local',
      nominalPlanCode: 'plan_2',
      overrideId: null,
      baseCardLimit: 8,
      effectiveCardLimit: 8,
      durationMonths: 3,
      totalPriceEgp: 150,
      startDate: addDaysIso(today, -83),
      endDate: addDaysIso(today, 7),
      gracePeriodDays: GRACE_PERIOD_DAYS,
      serviceStatus: 'active',
      suspendedReason: null,
      preservedAssets: { qrCodesCount: 8, tablesCount: 8, ordersCount: 214, invoicesCount: 190 },
      lastNotificationStatus: 'prepared',
      lastNotifiedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sub-sultan',
      restaurantId: 'rest-sultan',
      restaurantName: 'بيتزا السلطان',
      ownerName: 'يوسف إبراهيم',
      ownerEmail: 'sultan.mock@example.local',
      nominalPlanCode: 'plan_3',
      overrideId: null,
      baseCardLimit: 16,
      effectiveCardLimit: 16,
      durationMonths: 6,
      totalPriceEgp: 450,
      // Expired 2 days ago -> inside 3-day grace period!
      startDate: addMonthsIso(addDaysIso(today, -2), -6),
      endDate: addDaysIso(today, -2),
      gracePeriodDays: GRACE_PERIOD_DAYS,
      serviceStatus: 'grace_active',
      suspendedReason: null,
      preservedAssets: { qrCodesCount: 14, tablesCount: 14, ordersCount: 688, invoicesCount: 640 },
      lastNotificationStatus: 'sent_mock',
      lastNotifiedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sub-shams',
      restaurantId: 'rest-shams',
      restaurantName: 'مأكولات الشمس',
      ownerName: 'خالد ناصر',
      ownerEmail: 'shams.mock@example.local',
      nominalPlanCode: 'plan_2',
      overrideId: null,
      baseCardLimit: 8,
      effectiveCardLimit: 8,
      durationMonths: 1,
      totalPriceEgp: 60,
      // Expired 5 days ago -> grace period (3 days) already expired!
      startDate: addDaysIso(today, -35),
      endDate: addDaysIso(today, -5),
      gracePeriodDays: GRACE_PERIOD_DAYS,
      serviceStatus: 'active',
      suspendedReason: null,
      preservedAssets: { qrCodesCount: 8, tablesCount: 8, ordersCount: 95, invoicesCount: 82 },
      lastNotificationStatus: 'failed_mock',
      lastNotifiedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sub-palms',
      restaurantId: 'rest-palms',
      restaurantName: 'مطعم النخيل الذهبي',
      ownerName: 'منى سعيد',
      ownerEmail: 'palms.mock@example.local',
      nominalPlanCode: 'plan_4',
      overrideId: null,
      baseCardLimit: 32,
      effectiveCardLimit: 32,
      durationMonths: 12,
      totalPriceEgp: 1400,
      // Suspended service due to expired subscription, assets kept intact
      startDate: addMonthsIso(addDaysIso(today, -12), -12),
      endDate: addDaysIso(today, -12),
      gracePeriodDays: GRACE_PERIOD_DAYS,
      serviceStatus: 'suspended',
      suspendedReason: 'subscription_expired',
      preservedAssets: { qrCodesCount: 20, tablesCount: 20, ordersCount: 1250, invoicesCount: 1180 },
      lastNotificationStatus: 'sent_mock',
      lastNotifiedAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const requests: SubscriptionApprovalRequest[] = [
    {
      id: 'req-sub-001',
      restaurantId: 'rest-req-orient',
      restaurantName: 'مذاق الشرق',
      ownerName: 'عمر طارق',
      ownerEmail: 'orient.mock@example.local',
      submittedAt: addDaysIso(today, -1),
      requestedPlanCode: 'plan_2',
      requestedCardLimit: 8,
      requestedDurationMonths: 3,
      requestedPriceEgp: 150,
      accountDecision: 'pending',
      planDecision: 'pending',
      effectiveOutcome: 'pending',
      accountDecidedAt: null,
      planDecidedAt: null,
      decidedByAdmin: null,
      notes: 'طلب جديد: حساب مطعم + الخطة الثانية لمدة 3 شهور.',
    },
    {
      id: 'req-sub-002',
      restaurantId: 'rest-req-sea',
      restaurantName: 'أسماك البحر الأحمر',
      ownerName: 'ماجد عادل',
      ownerEmail: 'redsea.mock@example.local',
      submittedAt: addDaysIso(today, -2),
      requestedPlanCode: 'plan_3',
      requestedCardLimit: 16,
      requestedDurationMonths: 6,
      requestedPriceEgp: 450,
      accountDecision: 'pending',
      planDecision: 'pending',
      effectiveOutcome: 'pending',
      accountDecidedAt: null,
      planDecidedAt: null,
      decidedByAdmin: null,
      notes: 'طلب جديد: يطلب الخطة الثالثة لمدة 6 شهور.',
    },
    {
      id: 'req-sub-003',
      restaurantId: 'rest-req-roast',
      restaurantName: 'محمصة الواحة',
      ownerName: 'ليلى فؤاد',
      ownerEmail: 'oasis.mock@example.local',
      submittedAt: addDaysIso(today, -3),
      requestedPlanCode: 'plan_1',
      requestedCardLimit: 4,
      requestedDurationMonths: 12,
      requestedPriceEgp: 350,
      accountDecision: 'approved',
      planDecision: 'pending',
      effectiveOutcome: 'pending',
      accountDecidedAt: nowIso,
      planDecidedAt: null,
      decidedByAdmin: 'مدير النظام (Mock)',
      notes: 'تم اعتماد الحساب وبانتظار قرار الخطة المدفوعة.',
    },
  ];

  const cards: MockRestaurantCard[] = [
    ...buildCards('rest-baraka', 'BRK', 8, { adminSuspendedTables: [8] }),
    ...buildCards('rest-nile', 'NIL', 4),
    ...buildCards('rest-yasmin', 'YSM', 8, { subscriptionSuspendedTables: [7, 8] }),
    ...buildCards('rest-sultan', 'SLT', 14, { adminSuspendedTables: [14] }),
    ...buildCards('rest-shams', 'SHM', 8),
    ...buildCards('rest-palms', 'PLM', 20, {
      subscriptionSuspendedTables: [15, 16, 17, 18, 19, 20],
      adminSuspendedTables: [13],
    }),
  ];

  const notifications: SubscriptionNotificationRecord[] = [
    {
      id: 'notif-mock-001',
      restaurantId: 'rest-sultan',
      restaurantName: 'بيتزا السلطان',
      ownerEmail: 'sultan.mock@example.local',
      type: 'grace_period_warning',
      titleAr: 'تنبيه: اشتراكك داخل مهلة السماح (3 أيام)',
      titleEn: 'Notice: Subscription is in 3-day grace period',
      bodyAr: 'انتهى اشتراك مطعم بيتزا السلطان وتبقى يوم واحد قبل انتهاء مهلة السماح.',
      bodyEn: 'Subscription expired; 1 day left before the 3-day grace period ends.',
      status: 'sent_mock',
      createdAt: nowIso,
      updatedAt: nowIso,
      mockDeliveryNote: 'محاكاة فقط — لم يُرسل إلى تطبيق QREZA Restaurant.',
    },
    {
      id: 'notif-mock-002',
      restaurantId: 'rest-shams',
      restaurantName: 'مأكولات الشمس',
      ownerEmail: 'shams.mock@example.local',
      type: 'grace_period_warning',
      titleAr: 'تنبيه: انتهت مهلة السماح للاشتراك',
      titleEn: 'Notice: Subscription grace period expired',
      bodyAr: 'انتهت مهلة السماح لمطعم مأكولات الشمس ويُرجى التجديد لتفادي إيقاف الخدمة.',
      bodyEn: 'Grace period expired. Renew to avoid service suspension.',
      status: 'failed_mock',
      createdAt: nowIso,
      updatedAt: nowIso,
      mockDeliveryNote: 'محاكاة فشل إرسال تجريبي فقط.',
    },
    {
      id: 'notif-mock-003',
      restaurantId: 'rest-yasmin',
      restaurantName: 'كافيه الياسمين',
      ownerEmail: 'yasmin.mock@example.local',
      type: 'expiring_reminder',
      titleAr: 'تذكير بقرب انتهاء الاشتراك',
      titleEn: 'Upcoming subscription expiration reminder',
      bodyAr: 'ينتهي اشتراك كافيه الياسمين خلال 7 أيام.',
      bodyEn: 'Subscription expires in 7 days.',
      status: 'prepared',
      createdAt: nowIso,
      updatedAt: nowIso,
      mockDeliveryNote: 'تم إعداد التنبيه تجريبيًا فقط.',
    },
  ];

  return {
    overrides: [barakaOverride],
    subscriptions,
    requests,
    cards,
    notifications,
  };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Isolated in-memory Mock Repository for Phase 2 Subscription Management.
 * ZERO Supabase reads/writes. Resets deterministically via reset().
 */
class SubscriptionMockRepository {
  private state: SubscriptionMockSnapshot = createSeedSnapshot();
  private seq = 100;

  nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}-${Date.now()}-${this.seq}`;
  }

  reset(referenceDate: Date = new Date()): void {
    this.state = createSeedSnapshot(referenceDate);
    this.seq = 100;
  }

  getSnapshot(): SubscriptionMockSnapshot {
    return clone(this.state);
  }

  listOverrides(): AdminPlanOverride[] {
    return clone(this.state.overrides);
  }

  getOverrideByRestaurant(restaurantId: string): AdminPlanOverride | null {
    const found = this.state.overrides.find((o) => o.restaurantId === restaurantId);
    return found ? clone(found) : null;
  }

  upsertOverride(override: AdminPlanOverride): AdminPlanOverride {
    const idx = this.state.overrides.findIndex((o) => o.restaurantId === override.restaurantId);
    if (idx >= 0) {
      this.state.overrides[idx] = clone(override);
    } else {
      this.state.overrides.unshift(clone(override));
    }
    return clone(override);
  }

  deleteOverrideByRestaurant(restaurantId: string): void {
    this.state.overrides = this.state.overrides.filter((o) => o.restaurantId !== restaurantId);
  }

  listSubscriptions(): RestaurantSubscription[] {
    return clone(this.state.subscriptions);
  }

  getSubscriptionByRestaurant(restaurantId: string): RestaurantSubscription | null {
    const found = this.state.subscriptions.find((s) => s.restaurantId === restaurantId);
    return found ? clone(found) : null;
  }

  upsertSubscription(sub: RestaurantSubscription): RestaurantSubscription {
    const idx = this.state.subscriptions.findIndex((s) => s.restaurantId === sub.restaurantId);
    if (idx >= 0) {
      this.state.subscriptions[idx] = clone(sub);
    } else {
      this.state.subscriptions.unshift(clone(sub));
    }
    return clone(sub);
  }

  listRequests(): SubscriptionApprovalRequest[] {
    return clone(this.state.requests);
  }

  getRequestById(requestId: string): SubscriptionApprovalRequest | null {
    const found = this.state.requests.find((r) => r.id === requestId);
    return found ? clone(found) : null;
  }

  updateRequest(req: SubscriptionApprovalRequest): SubscriptionApprovalRequest {
    const idx = this.state.requests.findIndex((r) => r.id === req.id);
    if (idx >= 0) {
      this.state.requests[idx] = clone(req);
    }
    return clone(req);
  }

  listCardsByRestaurant(restaurantId: string): MockRestaurantCard[] {
    return clone(
      this.state.cards
        .filter((c) => c.restaurantId === restaurantId)
        .sort((a, b) => a.tableNumber - b.tableNumber),
    );
  }

  replaceRestaurantCards(restaurantId: string, updated: MockRestaurantCard[]): void {
    const others = this.state.cards.filter((c) => c.restaurantId !== restaurantId);
    this.state.cards = [...others, ...clone(updated)];
  }

  seedCardsForNewRestaurant(restaurantId: string, count: number): MockRestaurantCard[] {
    const existing = this.listCardsByRestaurant(restaurantId);
    if (existing.length > 0) return existing;
    const prefix = restaurantId.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase() || 'NEW';
    const created = buildCards(restaurantId, prefix, count);
    this.state.cards.push(...clone(created));
    return clone(created);
  }

  listNotifications(): SubscriptionNotificationRecord[] {
    return clone(this.state.notifications);
  }

  addNotification(record: SubscriptionNotificationRecord): SubscriptionNotificationRecord {
    this.state.notifications.unshift(clone(record));
    return clone(record);
  }

  updateNotification(record: SubscriptionNotificationRecord): SubscriptionNotificationRecord {
    const idx = this.state.notifications.findIndex((n) => n.id === record.id);
    if (idx >= 0) {
      this.state.notifications[idx] = clone(record);
    }
    return clone(record);
  }
}

export const subscriptionMockRepository = new SubscriptionMockRepository();
