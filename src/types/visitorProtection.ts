export type VisitorRiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type VisitorDeviceStatus = 'trusted' | 'monitored' | 'card_blocked' | 'globally_blocked';
export type BanScope = 'global' | 'card_specific';
export type ReportStatus = 'new' | 'under_review' | 'resolved' | 'dismissed';
export type UnblockRequestStatus = 'pending' | 'approved' | 'rejected';

export interface VisitorDevice {
  id: string;
  deviceFingerprint: string;
  deviceLabel: string;
  ipMasked: string;
  riskLevel: VisitorRiskLevel;
  status: VisitorDeviceStatus;
  totalScans: number;
  reportsCount: number;
  lastSeenAt: string;
}

export interface VisitorBanRecord {
  id: string;
  visitorDeviceId: string;
  deviceFingerprint: string;
  scope: BanScope;
  cardSerialNumber: string | null;
  reasonAr: string;
  reasonEn: string;
  createdByAdmin: string;
  createdAt: string;
  expiresAt: string | null;
  isActive: boolean;
}

export interface OwnerReport {
  id: string;
  cardSerialNumber: string;
  ownerName: string;
  visitorDeviceId: string;
  deviceFingerprint: string;
  reasonCategoryAr: string;
  reasonCategoryEn: string;
  detailsAr: string;
  detailsEn: string;
  status: ReportStatus;
  submittedAt: string;
}

export interface UnblockRequest {
  id: string;
  visitorDeviceId: string;
  deviceFingerprint: string;
  banScope: BanScope;
  cardSerialNumber: string | null;
  requesterNoteAr: string;
  requesterNoteEn: string;
  status: UnblockRequestStatus;
  submittedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  decisionNoteAr?: string;
  decisionNoteEn?: string;
}

export interface ProtectionDecisionLog {
  id: string;
  decisionType: 'global_ban' | 'card_ban' | 'unblock_approved' | 'unblock_rejected' | 'report_resolved' | 'report_dismissed';
  targetRef: string;
  adminName: string;
  noteAr: string;
  noteEn: string;
  decidedAt: string;
}
