export type UserAccountStatus = 'active' | 'suspended' | 'pending_verification';

export interface UserOwnedCardSummary {
  cardId: string;
  serialNumber: string;
  serviceNameAr: string;
  serviceNameEn: string;
  status: string;
  activatedAt: string;
}

export interface UserOwnershipHistoryItem {
  id: string;
  serialNumber: string;
  serviceNameAr: string;
  serviceNameEn: string;
  eventType: 'activated' | 'transferred' | 'deactivated';
  occurredAt: string;
}

export interface PlatformUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  status: UserAccountStatus;
  ownedCardsCount: number;
  enabledServices: Array<{
    id: string;
    nameAr: string;
    nameEn: string;
  }>;
  ownedCards: UserOwnedCardSummary[];
  ownershipHistory: UserOwnershipHistoryItem[];
  joinedAt: string;
  lastActiveAt: string | null;
  city: string;
}

export interface UserFilterParams {
  search?: string;
  status?: UserAccountStatus | 'all';
}
