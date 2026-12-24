export type UserAccountStatus = 'active' | 'suspended' | 'pending_verification';

export interface UserOwnedCardSummary {
  cardId: string;
  serialNumber: string;
  batchCode?: string | null;
  serviceId?: string;
  serviceNameAr: string;
  serviceNameEn: string;
  status: string;
  scanCount?: number;
  activatedAt: string | null;
  createdAt?: string;
  lastScanAt?: string | null;
}

export interface UserActivationHistoryItem {
  id: string;
  cardId: string;
  serialNumber: string;
  serviceId: string;
  serviceNameAr: string;
  serviceNameEn: string;
  status: 'active' | 'revoked' | 'expired';
  activatedAt: string;
  deactivatedAt: string | null;
  deactivationReason: string | null;
  initiatedBy: 'owner' | 'admin';
}

export interface UserOwnershipHistoryItem {
  id: string;
  cardId?: string;
  serialNumber: string;
  serviceId?: string;
  serviceNameAr: string;
  serviceNameEn: string;
  cardStatus?: string;
  eventType: 'activated' | 'transferred' | 'deactivated' | 'assigned';
  occurredAt: string;
  source?: 'rpc' | 'derived';
}

export interface PlatformUser {
  /** Canonical auth/public user_id used to join cards, activations, and Auth account */
  id: string;
  /** Separate profile row id when public.profiles uses both id and user_id */
  profileId?: string | null;
  fullName: string;
  email: string;
  emailConfirmedAt?: string | null;
  phone: string;
  status: UserAccountStatus;
  ownedCardsCount: number;
  enabledServices: Array<{
    id: string;
    serviceCode?: string;
    nameAr: string;
    nameEn: string;
  }>;
  ownedCards: UserOwnedCardSummary[];
  ownershipHistory: UserOwnershipHistoryItem[];
  activationHistory?: UserActivationHistoryItem[];
  joinedAt: string;
  lastActiveAt: string | null;
  city: string;
}

export interface UserFilterParams {
  search?: string;
  status?: UserAccountStatus | 'all';
}

export type AuthLookupStatus =
  | 'connected'
  | 'rpc_provided'
  | 'edge_function_not_deployed'
  | 'auth_required'
  | 'permission_denied'
  | 'cors_blocked'
  | 'server_misconfigured'
  | 'unavailable';

export interface UsersDirectoryData {
  users: PlatformUser[];
  authLookupStatus: AuthLookupStatus;
  authLookupTruncated?: boolean;
  hasRpcEmailFallback?: boolean;
  cardsLookupOk: boolean;
  activationsLookupOk: boolean;
  servicesLookupOk: boolean;
  hasExplicitOwnershipHistory: boolean;
}
