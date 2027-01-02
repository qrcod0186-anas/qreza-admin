export type Language = 'ar' | 'en';

export type NavSectionId =
  | 'dashboard'
  | 'cards'
  | 'qr-recovery'
  | 'users'
  | 'deleted-accounts'
  | 'services'
  | 'activations'
  | 'visitor-protection'
  | 'audit-logs'
  | 'admin-management'
  | 'app-updates'
  | 'restaurant-requests'
  | 'restaurant-records'
  | 'restaurant-menu'
  | 'restaurant-tables'
  | 'restaurant-subscriptions'
  | 'subscription-payments'
  | 'subscription-payment-settings'
  | 'settings';

export interface ServiceResult<T> {
  data: T;
  isDemoData: boolean;
  message?: string;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type ViewLoadMode = 'ready' | 'loading' | 'error';

export interface BilingualText {
  ar: string;
  en: string;
}
