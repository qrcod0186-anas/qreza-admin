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
  batchId?: string | null;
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

export interface AutoCreateBatchCardsInput {
  serviceId: string;
  cardCount: number;
  initialStatus: 'available' | 'reserved';
  notes?: string;
}

export interface CreatedBatchCardItem {
  id: string;
  serialNumber: string;
  /** Ephemeral in-memory token for one-time QR rendering during creation session only. */
  qrToken: string;
  /** Ephemeral in-memory public visitor URL for QR encoding during creation session only. */
  publicUrl: string;
}

export interface AutoCreateBatchResult {
  batchId: string;
  batchCode: string;
  createdCount: number;
  cards: CreatedBatchCardItem[];
}

export interface CardFilterParams {
  search?: string;
  serviceId?: string;
  status?: CardStatus | 'all';
  batchId?: string;
  batchCode?: string;
  createdFrom?: string;
  createdTo?: string;
  activatedFrom?: string;
  activatedTo?: string;
}
