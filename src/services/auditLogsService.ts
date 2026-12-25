import { callListRpc } from '@/src/lib/supabase';
import type { AuditLogEntry, AuditLogFilterParams, ServiceResult } from '@/src/types';
import { asRecord, asRecordArray, pickString, type DbRecord } from '@/src/utils/mappers';

function mapAuditRow(rec: DbRecord): AuditLogEntry {
  const actionType = pickString(rec, ['action_type', 'action'], 'operation');
  const metadataRaw = rec.metadata ?? rec.details ?? rec.payload;
  const metadata = asRecord(metadataRaw);

  return {
    id: pickString(rec, ['id', 'log_id']),
    adminId: pickString(rec, ['admin_id', 'actor_id', 'admin_user_id']),
    adminName: pickString(rec, ['admin_name', 'actor_name', 'admin_email', 'admin_id'], '—'),
    adminRole: pickString(rec, ['admin_role', 'actor_role'], '—'),
    actionType,
    entityType: pickString(rec, ['entity_type', 'target_type', 'resource_type'], '—'),
    entityLabel: pickString(
      rec,
      ['entity_label', 'target_label', 'target_id', 'entity_id'],
      '—',
    ),
    executedAt: pickString(rec, ['created_at', 'executed_at']),
    summaryAr: pickString(rec, ['summary_ar', 'summary', 'description'], actionType),
    summaryEn: pickString(rec, ['summary_en', 'summary', 'description'], actionType),
    metadata,
  };
}

export const auditLogsService = {
  async listAuditLogs(
    filters: AuditLogFilterParams = {},
  ): Promise<ServiceResult<AuditLogEntry[]>> {
    const pageSize = 200;
    const records: DbRecord[] = [];
    for (let offset = 0; ; offset += pageSize) {
      const raw = await callListRpc<unknown>('admin_list_audit_logs', {
        p_limit: pageSize,
        p_offset: offset,
      });
      const page = asRecordArray(raw);
      records.push(...page);
      if (page.length < pageSize) break;
    }
    const mapped = records.map(mapAuditRow);

    const query = filters.search?.trim().toLowerCase() ?? '';
    const filtered = mapped.filter((entry) => {
      if (query) {
        const matches =
          entry.adminName.toLowerCase().includes(query) ||
          entry.entityLabel.toLowerCase().includes(query) ||
          entry.summaryAr.toLowerCase().includes(query) ||
          entry.summaryEn.toLowerCase().includes(query) ||
          entry.actionType.toLowerCase().includes(query);
        if (!matches) return false;
      }
      if (filters.actionType && filters.actionType !== 'all' && entry.actionType !== filters.actionType) {
        return false;
      }
      return true;
    });

    return { data: filtered, isDemoData: false };
  },
};
