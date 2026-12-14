export type AlertType =
  | 'new_scan'
  | 'urgent_contact'
  | 'parking_notice'
  | 'lost_found_ping'
  | 'suspicious_scan';

export type AlertStatus = 'unread' | 'acknowledged' | 'resolved' | 'escalated';

export interface VisitorAlert {
  id: string;
  type: AlertType;
  cardId: string;
  cardSerialNumber: string;
  ownerId: string;
  ownerName: string;
  serviceNameAr: string;
  serviceNameEn: string;
  status: AlertStatus;
  createdAt: string;
  summaryAr: string;
  summaryEn: string;
  details?: {
    visitorIpMasked?: string;
    city?: string;
    visitorMessage?: string;
    deviceType?: string;
  };
}

export interface AlertFilterParams {
  search?: string;
  type?: AlertType | 'all';
  status?: AlertStatus | 'all';
  dateFrom?: string;
  dateTo?: string;
}
