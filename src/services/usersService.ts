import { DEMO_USERS } from '@/src/data/demoData';
import type { PlatformUser, ServiceResult, UserAccountStatus, UserFilterParams } from '@/src/types';

let usersStore: PlatformUser[] = structuredClone(DEMO_USERS);

const delay = (ms = 160) => new Promise((resolve) => setTimeout(resolve, ms));

export const usersService = {
  async listUsers(filters: UserFilterParams = {}): Promise<ServiceResult<PlatformUser[]>> {
    await delay();
    const query = filters.search?.trim().toLowerCase() ?? '';
    const filtered = usersStore.filter((user) => {
      if (query) {
        const matches =
          user.id.toLowerCase().includes(query) ||
          user.fullName.toLowerCase().includes(query) ||
          user.email.toLowerCase().includes(query) ||
          user.phone.toLowerCase().includes(query);
        if (!matches) return false;
      }
      if (filters.status && filters.status !== 'all' && user.status !== filters.status) {
        return false;
      }
      return true;
    });
    return { data: filtered, isDemoData: true };
  },

  async updateUserStatus(userId: string, status: UserAccountStatus): Promise<ServiceResult<PlatformUser>> {
    await delay();
    const target = usersStore.find((u) => u.id === userId);
    if (!target) {
      throw new Error('User not found in local preview store');
    }
    const updated: PlatformUser = { ...target, status };
    usersStore = usersStore.map((u) => (u.id === userId ? updated : u));
    return { data: updated, isDemoData: true };
  },

  resetDemo(): void {
    usersStore = structuredClone(DEMO_USERS);
  },

  getSnapshot(): PlatformUser[] {
    return usersStore;
  },
};
