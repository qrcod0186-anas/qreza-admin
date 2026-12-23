import type {
  ActivationStatus,
  AdminRole,
  AlertStatus,
  ArchiveDeletionStatus,
  CardStatus,
  ReportStatus,
  RestaurantRegistrationStatus,
  UnblockRequestStatus,
  UserAccountStatus,
  VisitorDeviceStatus,
  VisitorRiskLevel,
} from '@/src/types';

export type ToneVariant = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

export function getArchiveDeletionStatusTone(status: ArchiveDeletionStatus): ToneVariant {
  switch (status) {
    case 'auth_deleted':
      return 'success';
    case 'auth_deletion_failed':
      return 'danger';
    case 'cards_suspended':
    case 'archiving':
      return 'warning';
    case 'pending':
      return 'info';
  }
}

export function getCardStatusTone(status: CardStatus): ToneVariant {
  switch (status) {
    case 'active':
      return 'success';
    case 'available':
      return 'info';
    case 'reserved':
      return 'warning';
    case 'suspended':
      return 'warning';
    case 'blocked':
      return 'danger';
    case 'retired':
      return 'neutral';
  }
}

export function getUserStatusTone(status: UserAccountStatus): ToneVariant {
  switch (status) {
    case 'active':
      return 'success';
    case 'suspended':
      return 'danger';
    case 'pending_verification':
      return 'warning';
  }
}

export function getActivationStatusTone(status: ActivationStatus): ToneVariant {
  switch (status) {
    case 'active':
      return 'success';
    case 'revoked':
      return 'danger';
    case 'expired':
      return 'neutral';
  }
}

export function getRiskTone(risk: VisitorRiskLevel): ToneVariant {
  switch (risk) {
    case 'low':
      return 'success';
    case 'medium':
      return 'info';
    case 'high':
      return 'warning';
    case 'critical':
      return 'danger';
  }
}

export function getDeviceStatusTone(status: VisitorDeviceStatus): ToneVariant {
  switch (status) {
    case 'trusted':
      return 'success';
    case 'monitored':
      return 'warning';
    case 'card_blocked':
    case 'globally_blocked':
      return 'danger';
  }
}

export function getReportStatusTone(status: ReportStatus): ToneVariant {
  switch (status) {
    case 'new':
      return 'danger';
    case 'under_review':
      return 'warning';
    case 'resolved':
      return 'success';
    case 'dismissed':
      return 'neutral';
  }
}

export function getUnblockStatusTone(status: UnblockRequestStatus): ToneVariant {
  switch (status) {
    case 'pending':
      return 'warning';
    case 'approved':
      return 'success';
    case 'rejected':
      return 'danger';
  }
}

export function getRestaurantStatusTone(status: RestaurantRegistrationStatus): ToneVariant {
  switch (status) {
    case 'pending':
      return 'warning';
    case 'approved':
      return 'success';
    case 'rejected':
      return 'danger';
    case 'suspended':
      return 'neutral';
  }
}

export function getAlertStatusTone(status: AlertStatus): ToneVariant {
  switch (status) {
    case 'unread':
      return 'info';
    case 'acknowledged':
      return 'neutral';
    case 'resolved':
      return 'success';
    case 'escalated':
      return 'danger';
  }
}

export function getAdminRoleTone(role: AdminRole): ToneVariant {
  switch (role) {
    case 'super_admin':
      return 'info';
    case 'admin':
      return 'success';
    case 'operator':
      return 'warning';
    case 'support':
      return 'neutral';
  }
}

export const TONE_CLASSES: Record<ToneVariant, string> = {
  neutral:
    'bg-[#efe9d8] text-[#4a463d] border-[#b89024]/30 dark:bg-[#161511] dark:text-[#cfc5af] dark:border-[#d4af37]/25',
  success:
    'bg-emerald-50 text-emerald-800 border-emerald-300/70 dark:bg-emerald-950/55 dark:text-emerald-300 dark:border-emerald-700/50',
  warning:
    'bg-amber-50 text-amber-800 border-amber-300/70 dark:bg-amber-950/55 dark:text-[#e8c668] dark:border-[#d4af37]/40',
  danger:
    'bg-red-50 text-red-700 border-red-300/70 dark:bg-red-950/55 dark:text-red-300 dark:border-red-700/50',
  info:
    'bg-[#fbf6e6] text-[#8a680d] border-[#c29a24]/40 dark:bg-[#1d180b] dark:text-[#e8c668] dark:border-[#d4af37]/45',
};
