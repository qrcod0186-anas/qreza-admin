export type AuditActionType =
  | 'card_created'
  | 'card_batch_created'
  | 'card_status_changed'
  | 'user_status_changed'
  | 'service_updated'
  | 'ban_applied'
  | 'unblock_reviewed'
  | 'admin_updated'
  | 'settings_updated';

export interface AuditLogEntry {
  id: string;
  adminId: string;
  adminName: string;
  adminRole: string;
  actionType: AuditActionType;
  entityType: string;
  entityLabel: string;
  executedAt: string;
  summaryAr: string;
  summaryEn: string;
  metadata: Record<string, string | number | boolean>;
}

export interface AuditLogFilterParams {
  search?: string;
  actionType?: AuditActionType | 'all';
  adminName?: string;
}
