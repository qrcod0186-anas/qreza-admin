import { DEMO_ACTIVATIONS } from '@/src/data/demoData';
import type { ActivationFilterParams, CardActivation, ServiceResult } from '@/src/types';

let activationsStore: CardActivation[] = structuredClone(DEMO_ACTIVATIONS);

const delay = (ms = 160) => new Promise((resolve) => setTimeout(resolve, ms));

export const activationsService = {
  async listActivations(filters: ActivationFilterParams = {}): Promise<ServiceResult<CardActivation[]>> {
    await delay();
    const query = filters.search?.trim().toLowerCase() ?? '';
    const filtered = activationsStore.filter((item) => {
      if (query) {
        const matches =
          item.serialNumber.toLowerCase().includes(query) ||
          item.userName.toLowerCase().includes(query) ||
          item.userPhone.toLowerCase().includes(query) ||
          item.id.toLowerCase().includes(query);
        if (!matches) return false;
      }
      if (filters.serviceId && filters.serviceId !== 'all' && item.serviceId !== filters.serviceId) {
        return false;
      }
      if (filters.status && filters.status !== 'all' && item.status !== filters.status) {
        return false;
      }
      return true;
    });
    return { data: filtered, isDemoData: true };
  },

  async revokeActivation(id: string, reasonAr: string, reasonEn: string): Promise<ServiceResult<CardActivation>> {
    await delay();
    const target = activationsStore.find((a) => a.id === id);
    if (!target) {
      throw new Error('Activation record not found');
    }
    const updated: CardActivation = {
      ...target,
      status: 'revoked',
      deactivatedAt: new Date().toISOString(),
      deactivationReasonAr: reasonAr,
      deactivationReasonEn: reasonEn,
      initiatedBy: 'admin',
    };
    activationsStore = activationsStore.map((a) => (a.id === id ? updated : a));
    return { data: updated, isDemoData: true };
  },

  resetDemo(): void {
    activationsStore = structuredClone(DEMO_ACTIVATIONS);
  },

  getSnapshot(): CardActivation[] {
    return activationsStore;
  },
};
