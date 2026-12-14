import { DEMO_SERVICES } from '@/src/data/demoData';
import type { PlatformService, ServiceFormInput, ServiceResult } from '@/src/types';

let servicesStore: PlatformService[] = structuredClone(DEMO_SERVICES);

const delay = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

export const servicesService = {
  async listServices(): Promise<ServiceResult<PlatformService[]>> {
    await delay();
    const sorted = [...servicesStore].sort((a, b) => a.displayOrder - b.displayOrder);
    return { data: sorted, isDemoData: true };
  },

  async createService(input: ServiceFormInput): Promise<ServiceResult<PlatformService>> {
    await delay();
    const now = new Date().toISOString();
    const created: PlatformService = {
      id: `srv_${Date.now()}`,
      slug: input.slug.trim(),
      nameAr: input.nameAr.trim(),
      nameEn: input.nameEn.trim(),
      descriptionAr: input.descriptionAr.trim(),
      descriptionEn: input.descriptionEn.trim(),
      displayOrder: input.displayOrder,
      isActive: input.isActive,
      linkedCardsCount: 0,
      activeCardsCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    servicesStore = [...servicesStore, created];
    return { data: created, isDemoData: true };
  },

  async updateService(id: string, input: Partial<ServiceFormInput>): Promise<ServiceResult<PlatformService>> {
    await delay();
    const target = servicesStore.find((s) => s.id === id);
    if (!target) {
      throw new Error('Service not found in local preview store');
    }
    const updated: PlatformService = {
      ...target,
      ...input,
      updatedAt: new Date().toISOString(),
    };
    servicesStore = servicesStore.map((s) => (s.id === id ? updated : s));
    return { data: updated, isDemoData: true };
  },

  async toggleServiceActive(id: string): Promise<ServiceResult<PlatformService>> {
    await delay();
    const target = servicesStore.find((s) => s.id === id);
    if (!target) {
      throw new Error('Service not found');
    }
    const updated: PlatformService = {
      ...target,
      isActive: !target.isActive,
      updatedAt: new Date().toISOString(),
    };
    servicesStore = servicesStore.map((s) => (s.id === id ? updated : s));
    return { data: updated, isDemoData: true };
  },

  resetDemo(): void {
    servicesStore = structuredClone(DEMO_SERVICES);
  },

  getSnapshot(): PlatformService[] {
    return servicesStore;
  },
};
