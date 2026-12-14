export type ActivationStatus = 'active' | 'revoked' | 'expired';

export interface CardActivation {
  id: string;
  cardId: string;
  serialNumber: string;
  userId: string;
  userName: string;
  userPhone: string;
  serviceId: string;
  serviceNameAr: string;
  serviceNameEn: string;
  status: ActivationStatus;
  activatedAt: string;
  deactivatedAt: string | null;
  deactivationReasonAr?: string;
  deactivationReasonEn?: string;
  initiatedBy: 'owner' | 'admin';
}

export interface ActivationFilterParams {
  search?: string;
  serviceId?: string;
  status?: ActivationStatus | 'all';
}
