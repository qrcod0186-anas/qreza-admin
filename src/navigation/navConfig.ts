import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  ArchiveRestore,
  ArrowUpCircle,
  BellRing,
  FileClock,
  Layers,
  LayoutDashboard,
  QrCode,
  Settings,
  ShieldAlert,
  UserCog,
  Users,
} from 'lucide-react';
import type { NavSectionId } from '@/src/types';

export interface NavItemConfig {
  id: NavSectionId;
  translationKey:
    | 'dashboard'
    | 'cards'
    | 'users'
    | 'deletedAccounts'
    | 'services'
    | 'activations'
    | 'visitorProtection'
    | 'alerts'
    | 'auditLogs'
    | 'adminManagement'
    | 'appUpdates'
    | 'settings';
  icon: LucideIcon;
  group: 'core' | 'operations' | 'governance';
}

export const NAV_ITEMS: NavItemConfig[] = [
  { id: 'dashboard', translationKey: 'dashboard', icon: LayoutDashboard, group: 'core' },
  { id: 'cards', translationKey: 'cards', icon: QrCode, group: 'core' },
  { id: 'users', translationKey: 'users', icon: Users, group: 'core' },
  { id: 'deleted-accounts', translationKey: 'deletedAccounts', icon: ArchiveRestore, group: 'governance' },
  { id: 'services', translationKey: 'services', icon: Layers, group: 'core' },
  { id: 'activations', translationKey: 'activations', icon: Activity, group: 'operations' },
  { id: 'visitor-protection', translationKey: 'visitorProtection', icon: ShieldAlert, group: 'operations' },
  { id: 'alerts', translationKey: 'alerts', icon: BellRing, group: 'operations' },
  { id: 'audit-logs', translationKey: 'auditLogs', icon: FileClock, group: 'governance' },
  { id: 'admin-management', translationKey: 'adminManagement', icon: UserCog, group: 'governance' },
  { id: 'app-updates', translationKey: 'appUpdates', icon: ArrowUpCircle, group: 'governance' },
  { id: 'settings', translationKey: 'settings', icon: Settings, group: 'governance' },
];
