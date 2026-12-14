import { DEMO_SETTINGS } from '@/src/data/demoData';
import type { PlatformSettings, ServiceResult } from '@/src/types';

let settingsStore: PlatformSettings = structuredClone(DEMO_SETTINGS);

const delay = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms));

export const settingsService = {
  async getSettings(): Promise<ServiceResult<PlatformSettings>> {
    await delay();
    return { data: structuredClone(settingsStore), isDemoData: true };
  },

  async updateSettings(next: PlatformSettings): Promise<ServiceResult<PlatformSettings>> {
    await delay();
    settingsStore = structuredClone(next);
    return { data: structuredClone(settingsStore), isDemoData: true };
  },

  resetDemo(): PlatformSettings {
    settingsStore = structuredClone(DEMO_SETTINGS);
    return structuredClone(settingsStore);
  },
};
