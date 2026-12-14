import React, { createContext, useContext, useMemo, useState } from 'react';
import { DEMO_ADMINS } from '@/src/data/demoData';
import type { AdminAccount, AdminPermission, AdminRole } from '@/src/types';
import { ROLE_PERMISSIONS_MAP } from '@/src/services/adminManagementService';

interface CurrentAdminContextValue {
  currentAdmin: AdminAccount;
  setPreviewRole: (role: AdminRole) => void;
  hasPermission: (permission: AdminPermission) => boolean;
}

const CurrentAdminContext = createContext<CurrentAdminContextValue | undefined>(undefined);

/**
 * Provides an explicit UI-preview admin identity without auto-creating a Super Admin.
 * Defaults to a standard 'admin' account; reviewers can switch preview role to test RBAC guards.
 */
export function CurrentAdminProvider({ children }: { children: React.ReactNode }) {
  const defaultAdmin = DEMO_ADMINS.find((a) => a.role === 'admin') ?? DEMO_ADMINS[1];
  const [previewRole, setPreviewRole] = useState<AdminRole>(defaultAdmin.role);

  const currentAdmin = useMemo<AdminAccount>(() => {
    const matched = DEMO_ADMINS.find((a) => a.role === previewRole);
    if (matched) return matched;
    return {
      ...defaultAdmin,
      role: previewRole,
      permissions: ROLE_PERMISSIONS_MAP[previewRole],
    };
  }, [defaultAdmin, previewRole]);

  const hasPermission = (permission: AdminPermission) =>
    currentAdmin.permissions.includes(permission);

  return (
    <CurrentAdminContext.Provider value={{ currentAdmin, setPreviewRole, hasPermission }}>
      {children}
    </CurrentAdminContext.Provider>
  );
}

export function useCurrentAdmin(): CurrentAdminContextValue {
  const ctx = useContext(CurrentAdminContext);
  if (!ctx) throw new Error('useCurrentAdmin must be used within CurrentAdminProvider');
  return ctx;
}
