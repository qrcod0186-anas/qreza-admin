import type {
  ActivationStatus,
  AdminRole,
  AlertStatus,
  ArchiveDeletionStatus,
  CardStatus,
  ReportStatus,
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
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  success:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
  warning:
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
  danger:
    'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800/70',
  info:
    'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/70',
};
