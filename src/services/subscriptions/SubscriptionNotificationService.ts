import { subscriptionMockRepository } from '@/src/repositories/subscriptionMockRepository';
import type {
  SubscriptionAdminContext,
  SubscriptionNotificationRecord,
  SubscriptionNotificationStatus,
  SubscriptionNotificationType,
} from '@/src/types/subscription';

export function assertSubscriptionAdminPermission(ctx?: SubscriptionAdminContext): void {
  if (ctx && !ctx.canManageRestaurants) {
    throw new Error('صلاحية restaurants.manage مطلوبة لتنفيذ إجراءات اشتراكات المطاعم.');
  }
}

export interface CreateMockNotificationInput {
  restaurantId: string;
  restaurantName: string;
  ownerEmail: string;
  type: SubscriptionNotificationType;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  /** Optional deterministic simulation of mock delivery outcome */
  simulateMode?: 'prepared_only' | 'sent_mock' | 'failed_mock';
}

/**
 * Simulated Notification Service (Mock Only).
 * Explicitly tracks prepared / sent_mock / failed_mock states and NEVER claims
 * real delivery to the QREZA Restaurant application.
 */
export class SubscriptionNotificationService {
  listNotifications(restaurantId?: string): SubscriptionNotificationRecord[] {
    const all = subscriptionMockRepository.listNotifications();
    if (!restaurantId) return all;
    return all.filter((n) => n.restaurantId === restaurantId);
  }

  prepareNotification(
    input: CreateMockNotificationInput,
    ctx?: SubscriptionAdminContext,
  ): SubscriptionNotificationRecord {
    assertSubscriptionAdminPermission(ctx);
    const now = new Date().toISOString();
    const record: SubscriptionNotificationRecord = {
      id: subscriptionMockRepository.nextId('notif-mock'),
      restaurantId: input.restaurantId,
      restaurantName: input.restaurantName,
      ownerEmail: input.ownerEmail,
      type: input.type,
      titleAr: input.titleAr,
      titleEn: input.titleEn,
      bodyAr: input.bodyAr,
      bodyEn: input.bodyEn,
      status: 'prepared',
      createdAt: now,
      updatedAt: now,
      mockDeliveryNote: 'تم إعداد التنبيه تجريبيًا فقط (لم يُرسل فعليًا إلى تطبيق المطعم).',
    };
    return subscriptionMockRepository.addNotification(record);
  }

  dispatchMockNotification(
    notificationId: string,
    simulateFailure = false,
    ctx?: SubscriptionAdminContext,
  ): SubscriptionNotificationRecord {
    assertSubscriptionAdminPermission(ctx);
    const existing = subscriptionMockRepository
      .listNotifications()
      .find((n) => n.id === notificationId);
    if (!existing) {
      throw new Error(`Notification not found: ${notificationId}`);
    }

    const nextStatus: SubscriptionNotificationStatus = simulateFailure
      ? 'failed_mock'
      : 'sent_mock';
    const now = new Date().toISOString();
    const updated: SubscriptionNotificationRecord = {
      ...existing,
      status: nextStatus,
      updatedAt: now,
      mockDeliveryNote: simulateFailure
        ? 'فشل الإرسال التجريبي (محاكاة فقط — لم يُرسل إلى تطبيق المطعم).'
        : 'تم الإرسال التجريبي فقط (محاكاة — لا يعني الوصول الفعلي إلى تطبيق QREZA Restaurant).',
    };

    subscriptionMockRepository.updateNotification(updated);

    const sub = subscriptionMockRepository.getSubscriptionByRestaurant(existing.restaurantId);
    if (sub) {
      subscriptionMockRepository.upsertSubscription({
        ...sub,
        lastNotificationStatus: nextStatus,
        lastNotifiedAt: now,
        updatedAt: now,
      });
    }

    return updated;
  }

  sendOwnerNotification(
    input: CreateMockNotificationInput,
    ctx?: SubscriptionAdminContext,
  ): SubscriptionNotificationRecord {
    const prepared = this.prepareNotification(input, ctx);
    const mode = input.simulateMode ?? 'sent_mock';
    if (mode === 'prepared_only') {
      const sub = subscriptionMockRepository.getSubscriptionByRestaurant(input.restaurantId);
      if (sub) {
        subscriptionMockRepository.upsertSubscription({
          ...sub,
          lastNotificationStatus: 'prepared',
          lastNotifiedAt: prepared.updatedAt,
          updatedAt: prepared.updatedAt,
        });
      }
      return prepared;
    }
    return this.dispatchMockNotification(prepared.id, mode === 'failed_mock', ctx);
  }
}

export const subscriptionNotificationService = new SubscriptionNotificationService();
