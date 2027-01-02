import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  ArchiveRestore,
  ArrowUpCircle,
  Banknote,
  Building2,
  ClipboardList,
  CreditCard,
  FileClock,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  QrCode,
  RefreshCw,
  Settings,
  ShieldAlert,
  Store,
  UserCog,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import type { AdminPermission, NavSectionId } from '@/src/types';

export type NavTranslationKey =
  | 'dashboard'
  | 'cards'
  | 'qrRecovery'
  | 'users'
  | 'deletedAccounts'
  | 'services'
  | 'activations'
  | 'visitorProtection'
  | 'auditLogs'
  | 'adminManagement'
  | 'appUpdates'
  | 'restaurantManagement'
  | 'restaurantRequests'
  | 'restaurantRecords'
  | 'restaurantMenu'
  | 'restaurantTables'
  | 'subscriptionsManagement'
  | 'restaurantSubscriptions'
  | 'subscriptionPayments'
  | 'instaPaySettings'
  | 'settings';

export interface NavSubItemConfig {
  id: NavSectionId;
  translationKey: NavTranslationKey;
  icon: LucideIcon;
  requiredPermission?: AdminPermission;
}

export interface NavItemConfig {
  id: NavSectionId | 'restaurant-management' | 'subscriptions-management';
  translationKey: NavTranslationKey;
  icon: LucideIcon;
  group: 'core' | 'operations' | 'governance';
  requiredPermission?: AdminPermission;
  children?: NavSubItemConfig[];
}

export const NAV_ITEMS: NavItemConfig[] = [
  { id: 'dashboard', translationKey: 'dashboard', icon: LayoutDashboard, group: 'core' },
  { id: 'cards', translationKey: 'cards', icon: QrCode, group: 'core' },
  { id: 'users', translationKey: 'users', icon: Users, group: 'core' },
  {
    id: 'restaurant-management',
    translationKey: 'restaurantManagement',
    icon: Store,
    group: 'operations',
    requiredPermission: 'restaurants.manage',
    children: [
      {
        id: 'restaurant-requests',
        translationKey: 'restaurantRequests',
        icon: ClipboardList,
        requiredPermission: 'restaurants.manage',
      },
      {
        id: 'restaurant-records',
        translationKey: 'restaurantRecords',
        icon: Building2,
        requiredPermission: 'restaurants.manage',
      },
      {
        id: 'restaurant-menu',
        translationKey: 'restaurantMenu',
        icon: UtensilsCrossed,
        requiredPermission: 'restaurants.manage',
      },
      {
        id: 'restaurant-tables',
        translationKey: 'restaurantTables',
        icon: LayoutGrid,
        requiredPermission: 'restaurants.manage',
      },
    ],
  },
  {
    id: 'subscriptions-management',
    translationKey: 'subscriptionsManagement',
    icon: CreditCard,
    group: 'operations',
    requiredPermission: 'subscriptions.manage',
    children: [
      {
        id: 'restaurant-subscriptions',
        translationKey: 'restaurantSubscriptions',
        icon: CreditCard,
        requiredPermission: 'subscriptions.manage',
      },
      {
        id: 'subscription-payments',
        translationKey: 'subscriptionPayments',
        icon: Banknote,
        requiredPermission: 'subscriptions.manage',
      },
      {
        id: 'subscription-payment-settings',
        translationKey: 'instaPaySettings',
        icon: Settings,
        requiredPermission: 'subscriptions.manage',
      },
    ],
  },
  { id: 'deleted-accounts', translationKey: 'deletedAccounts', icon: ArchiveRestore, group: 'governance' },
  { id: 'services', translationKey: 'services', icon: Layers, group: 'core' },
  {
    id: 'qr-recovery',
    translationKey: 'qrRecovery',
    icon: RefreshCw,
    group: 'operations',
    requiredPermission: 'cards.manage',
  },
  { id: 'activations', translationKey: 'activations', icon: Activity, group: 'operations' },
  { id: 'visitor-protection', translationKey: 'visitorProtection', icon: ShieldAlert, group: 'operations' },
  { id: 'audit-logs', translationKey: 'auditLogs', icon: FileClock, group: 'governance' },
  { id: 'admin-management', translationKey: 'adminManagement', icon: UserCog, group: 'governance' },
  { id: 'app-updates', translationKey: 'appUpdates', icon: ArrowUpCircle, group: 'governance' },
  { id: 'settings', translationKey: 'settings', icon: Settings, group: 'governance' },
];

export interface FlatNavLeaf {
  id: NavSectionId;
  translationKey: NavTranslationKey;
  parentTranslationKey?: NavTranslationKey;
  requiredPermission?: AdminPermission;
}

export function getFlatNavLeaves(): FlatNavLeaf[] {
  const leaves: FlatNavLeaf[] = [];
  for (const item of NAV_ITEMS) {
    if (item.children && item.children.length > 0) {
      for (const child of item.children) {
        leaves.push({
          id: child.id,
          translationKey: child.translationKey,
          parentTranslationKey: item.translationKey,
          requiredPermission: child.requiredPermission ?? item.requiredPermission,
        });
      }
    } else {
      leaves.push({
        id: item.id as NavSectionId,
        translationKey: item.translationKey,
        requiredPermission: item.requiredPermission,
      });
    }
  }
  return leaves;
}
