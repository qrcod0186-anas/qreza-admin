import { DEMO_AUDIT_LOGS } from '@/src/data/demoData';
import type { AuditLogEntry, AuditLogFilterParams, ServiceResult } from '@/src/types';

let auditLogsStore: AuditLogEntry[] = structuredClone(DEMO_AUDIT_LOGS);

const delay = (ms = 140) => new Promise((resolve) => setTimeout(resolve, ms));

export const auditLogsService = {
  async listAuditLogs(filters: AuditLogFilterParams = {}): Promise<ServiceResult<AuditLogEntry[]>> {
    await delay();
    const query = filters.search?.trim().toLowerCase() ?? '';
    const filtered = auditLogsStore.filter((entry) => {
      if (query) {
        const matches =
          entry.adminName.toLowerCase().includes(query) ||
          entry.entityLabel.toLowerCase().includes(query) ||
          entry.summaryAr.toLowerCase().includes(query) ||
          entry.summaryEn.toLowerCase().includes(query);
        if (!matches) return false;
      }
      if (filters.actionType && filters.actionType !== 'all' && entry.actionType !== filters.actionType) {
        return false;
      }
      return true;
    });
    return { data: filtered, isDemoData: true };
  },

  appendPreviewLog(entry: Omit<AuditLogEntry, 'id' | 'executedAt'>): void {
    const newEntry: AuditLogEntry = {
      ...entry,
      id: `aud_preview_${Date.now()}`,
      executedAt: new Date().toISOString(),
    };
    auditLogsStore = [newEntry, ...auditLogsStore];
  },

  resetDemo(): void {
    auditLogsStore = structuredClone(DEMO_AUDIT_LOGS);
  },

  getSnapshot(): AuditLogEntry[] {
    return auditLogsStore;
  },
};
