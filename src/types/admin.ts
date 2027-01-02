export type AdminRole = 'super_admin' | 'admin' | 'operator' | 'support';

export type AdminPermission =
  | 'cards.manage'
  | 'users.manage'
  | 'services.manage'
  | 'activations.view'
  | 'protection.manage'
  | 'alerts.manage'
  | 'audit.view'
  | 'admins.manage'
  | 'settings.manage'
  | 'restaurants.manage'
  | 'subscriptions.manage';

export interface AdminAccount {
  id: string;
  userId?: string;
  fullName: string;
  email: string;
  role: AdminRole;
  isActive: boolean;
  permissions: AdminPermission[];
  lastLoginAt: string | null;
  createdAt: string;
}

export interface CreateAdminInput {
  fullName: string;
  email: string;
  role: AdminRole;
}
