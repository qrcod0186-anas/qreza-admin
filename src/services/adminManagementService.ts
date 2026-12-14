import { DEMO_ADMINS } from '@/src/data/demoData';
import type { AdminAccount, AdminPermission, AdminRole, CreateAdminInput, ServiceResult } from '@/src/types';

let adminsStore: AdminAccount[] = structuredClone(DEMO_ADMINS);

const delay = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

export const ROLE_PERMISSIONS_MAP: Record<AdminRole, AdminPermission[]> = {
  super_admin: [
    'cards.manage',
    'users.manage',
    'services.manage',
    'activations.view',
    'protection.manage',
    'alerts.manage',
    'audit.view',
    'admins.manage',
    'settings.manage',
  ],
  admin: [
    'cards.manage',
    'users.manage',
    'services.manage',
    'activations.view',
    'protection.manage',
    'alerts.manage',
    'audit.view',
  ],
  operator: ['cards.manage', 'services.manage', 'activations.view', 'alerts.manage'],
  support: ['activations.view', 'protection.manage', 'alerts.manage'],
};

export const adminManagementService = {
  async listAdmins(): Promise<ServiceResult<AdminAccount[]>> {
    await delay();
    return { data: [...adminsStore], isDemoData: true };
  },

  async createAdmin(
    input: CreateAdminInput,
    actingAdmin: AdminAccount,
  ): Promise<ServiceResult<AdminAccount>> {
    await delay();
    if (!actingAdmin.permissions.includes('admins.manage')) {
      throw new Error('Insufficient permissions to add an admin account.');
    }
    const newAdmin: AdminAccount = {
      id: `adm_${Date.now()}`,
      fullName: input.fullName.trim(),
      email: input.email.trim(),
      role: input.role,
      isActive: true,
      permissions: ROLE_PERMISSIONS_MAP[input.role],
      lastLoginAt: null,
      createdAt: new Date().toISOString(),
    };
    adminsStore = [newAdmin, ...adminsStore];
    return { data: newAdmin, isDemoData: true };
  },

  async toggleAdminActive(
    targetAdminId: string,
    actingAdmin: AdminAccount,
  ): Promise<ServiceResult<AdminAccount>> {
    await delay();
    if (!actingAdmin.permissions.includes('admins.manage')) {
      throw new Error('Insufficient permissions.');
    }
    if (targetAdminId === actingAdmin.id) {
      throw new Error('Self-deactivation is blocked.');
    }
    const target = adminsStore.find((a) => a.id === targetAdminId);
    if (!target) throw new Error('Admin not found');
    const updated: AdminAccount = { ...target, isActive: !target.isActive };
    adminsStore = adminsStore.map((a) => (a.id === targetAdminId ? updated : a));
    return { data: updated, isDemoData: true };
  },

  async updateAdminRole(
    targetAdminId: string,
    nextRole: AdminRole,
    actingAdmin: AdminAccount,
  ): Promise<ServiceResult<AdminAccount>> {
    await delay();
    if (!actingAdmin.permissions.includes('admins.manage')) {
      throw new Error('Insufficient permissions.');
    }
    if (targetAdminId === actingAdmin.id) {
      throw new Error('Self-privilege modification is blocked without external verification.');
    }
    const target = adminsStore.find((a) => a.id === targetAdminId);
    if (!target) throw new Error('Admin not found');
    const updated: AdminAccount = {
      ...target,
      role: nextRole,
      permissions: ROLE_PERMISSIONS_MAP[nextRole],
    };
    adminsStore = adminsStore.map((a) => (a.id === targetAdminId ? updated : a));
    return { data: updated, isDemoData: true };
  },

  resetDemo(): void {
    adminsStore = structuredClone(DEMO_ADMINS);
  },
};
