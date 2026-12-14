export type CardStatus =
  | 'available'
  | 'reserved'
  | 'active'
  | 'suspended'
  | 'blocked'
  | 'retired';

export type TokenIssuanceStatus = 'backend_pending' | 'issued_server_only';

export interface QRCard {
  id: string;
  serialNumber: string;
  batchCode: string | null;
  serviceId: string;
  serviceNameAr: string;
  serviceNameEn: string;
  status: CardStatus;
  ownerId: string | null;
  ownerName: string | null;
  ownerPhone: string | null;
  tokenIssuanceStatus: TokenIssuanceStatus;
  scanCount: number;
  createdAt: string;
  activatedAt: string | null;
  lastScanAt: string | null;
  notes?: string;
}

export interface CreateCardInput {
  serialNumber: string;
  serviceId: string;
  initialStatus: 'available' | 'reserved';
  notes?: string;
}

export interface BatchCreateCardsInput {
  serialNumbers: string[];
  serviceId: string;
  batchCode: string;
  initialStatus: 'available' | 'reserved';
}

export interface CardFilterParams {
  search?: string;
  serviceId?: string;
  status?: CardStatus | 'all';
  createdFrom?: string;
  createdTo?: string;
  activatedFrom?: string;
  activatedTo?: string;
}
