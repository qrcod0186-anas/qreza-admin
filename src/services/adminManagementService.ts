import { callAdminRpc, callListRpc } from '@/src/lib/supabase';
import type { AdminAccount, AdminPermission, AdminRole, ServiceResult } from '@/src/types';
import {
  asRecord,
  asRecordArray,
  pickBoolean,
  pickNullableString,
  pickString,
  pickStringArray,
  type DbRecord,
} from '@/src/utils/mappers';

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

const ALL_PERMISSIONS: AdminPermission[] = [
  'cards.manage',
  'users.manage',
  'services.manage',
  'activations.view',
  'protection.manage',
  'alerts.manage',
  'audit.view',
  'admins.manage',
  'settings.manage',
  'restaurants.manage',
];

export function normalizeAdminRole(raw: string): AdminRole {
  const lower = raw.toLowerCase();
  if (lower === 'super_admin' || lower === 'admin' || lower === 'operator' || lower === 'support') {
    return lower;
  }
  return 'support';
}

export function normalizePermissions(rawList: string[], role: AdminRole): AdminPermission[] {
  const filtered = rawList.filter((item): item is AdminPermission =>
    ALL_PERMISSIONS.includes(item as AdminPermission),
  );
  return filtered.length > 0 ? filtered : ROLE_PERMISSIONS_MAP[role];
}

export function extractPermissions(rawPermissions: unknown, role: AdminRole): AdminPermission[] {
  if (Array.isArray(rawPermissions)) {
    const filtered = rawPermissions.filter(
      (item): item is AdminPermission =>
        typeof item === 'string' && ALL_PERMISSIONS.includes(item as AdminPermission),
    );
    return filtered;
  }

  if (rawPermissions && typeof rawPermissions === 'object') {
    const map = rawPermissions as Record<string, unknown>;
    return ALL_PERMISSIONS.filter((perm) => {
      const val = map[perm];
      return val === true || val === 'true' || val === 1;
    });
  }

  return ROLE_PERMISSIONS_MAP[role];
}

function mapAdminRow(rec: DbRecord): AdminAccount {
  const role = normalizeAdminRole(pickString(rec, ['role'], 'support'));
  const rawPerms = rec.permissions;
  const permissions =
    rawPerms === null || rawPerms === undefined
      ? ROLE_PERMISSIONS_MAP[role]
      : Array.isArray(rawPerms)
        ? normalizePermissions(pickStringArray(rec, ['permissions']), role)
        : extractPermissions(rawPerms, role);

  return {
    id: pickString(rec, ['id', 'admin_id', 'user_id']),
    userId: pickNullableString(rec, ['user_id', 'auth_user_id', 'id']) ?? undefined,
    fullName: pickString(rec, ['full_name', 'fullName', 'name'], '—'),
    email: pickString(rec, ['email'], '—'),
    role,
    isActive: pickBoolean(rec, ['is_active', 'isActive', 'active'], false),
    permissions,
    lastLoginAt: pickNullableString(rec, ['last_login_at', 'lastLoginAt', 'last_sign_in_at']),
    createdAt: pickString(rec, ['created_at', 'createdAt']),
  };
}

export const adminManagementService = {
  async listAdmins(): Promise<ServiceResult<AdminAccount[]>> {
    const raw = await callListRpc<unknown>('admin_list_admin_users');
    return {
      data: asRecordArray(raw).map(mapAdminRow),
      isDemoData: false,
    };
  },

  async setAdminAccess(params: {
    targetAdminId: string;
    role: AdminRole;
    permissions: AdminPermission[];
    isActive: boolean;
  }): Promise<ServiceResult<AdminAccount | null>> {
    const raw = await callAdminRpc<unknown>('admin_set_admin_access', {
      p_admin_id: params.targetAdminId,
      p_role: params.role,
      p_permissions: params.permissions,
      p_is_active: params.isActive,
    });
    const rec = asRecord(raw);
    const hasId = Boolean(pickNullableString(rec, ['id', 'admin_id', 'user_id']));
    return {
      data: hasId ? mapAdminRow(rec) : null,
      isDemoData: false,
    };
  },
};
