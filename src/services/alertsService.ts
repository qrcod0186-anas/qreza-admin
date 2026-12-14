import { DEMO_ALERTS } from '@/src/data/demoData';
import type { AlertFilterParams, AlertStatus, ServiceResult, VisitorAlert } from '@/src/types';

let alertsStore: VisitorAlert[] = structuredClone(DEMO_ALERTS);

const delay = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

export const alertsService = {
  async listAlerts(filters: AlertFilterParams = {}): Promise<ServiceResult<VisitorAlert[]>> {
    await delay();
    const query = filters.search?.trim().toLowerCase() ?? '';
    const filtered = alertsStore.filter((alert) => {
      if (query) {
        const matches =
          alert.cardSerialNumber.toLowerCase().includes(query) ||
          alert.ownerName.toLowerCase().includes(query) ||
          alert.summaryAr.toLowerCase().includes(query) ||
          alert.summaryEn.toLowerCase().includes(query);
        if (!matches) return false;
      }
      if (filters.type && filters.type !== 'all' && alert.type !== filters.type) {
        return false;
      }
      if (filters.status && filters.status !== 'all' && alert.status !== filters.status) {
        return false;
      }
      if (filters.dateFrom && alert.createdAt.slice(0, 10) < filters.dateFrom) {
        return false;
      }
      if (filters.dateTo && alert.createdAt.slice(0, 10) > filters.dateTo) {
        return false;
      }
      return true;
    });
    return { data: filtered, isDemoData: true };
  },

  async updateAlertStatus(alertId: string, status: AlertStatus): Promise<ServiceResult<VisitorAlert>> {
    await delay();
    const target = alertsStore.find((a) => a.id === alertId);
    if (!target) throw new Error('Alert not found');
    const updated: VisitorAlert = { ...target, status };
    alertsStore = alertsStore.map((a) => (a.id === alertId ? updated : a));
    return { data: updated, isDemoData: true };
  },

  resetDemo(): void {
    alertsStore = structuredClone(DEMO_ALERTS);
  },

  getSnapshot(): VisitorAlert[] {
    return alertsStore;
  },
};
