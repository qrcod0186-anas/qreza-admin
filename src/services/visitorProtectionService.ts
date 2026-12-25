import { callAdminRpc, callListRpc, SupabaseIntegrationError } from '@/src/lib/supabase';
import type {
  BanScope,
  OwnerReport,
  ProtectionDecisionLog,
  ReportStatus,
  ServiceResult,
  UnblockRequest,
  UnblockRequestStatus,
  VisitorBanRecord,
  VisitorDevice,
  VisitorDeviceStatus,
  VisitorRiskLevel,
} from '@/src/types';
import {
  asRecordArray,
  pickBoolean,
  pickNullableString,
  pickNumber,
  pickString,
  type DbRecord,
} from '@/src/utils/mappers';

export interface VisitorProtectionBundle {
  devices: VisitorDevice[];
  bans: VisitorBanRecord[];
  reports: OwnerReport[];
  unblockRequests: UnblockRequest[];
  decisions: ProtectionDecisionLog[];
}

function normalizeRisk(raw: string): VisitorRiskLevel {
  const lower = raw.toLowerCase();
  if (lower === 'critical' || lower === 'high' || lower === 'medium') return lower;
  return 'low';
}

function normalizeDeviceStatus(rec: DbRecord): VisitorDeviceStatus {
  const raw = pickString(rec, ['status'], '').toLowerCase();
  if (raw === 'globally_blocked' || raw === 'global_blocked') return 'globally_blocked';
  if (raw === 'card_blocked') return 'card_blocked';
  if (raw === 'monitored') return 'monitored';
  if (pickBoolean(rec, ['is_globally_blocked', 'globally_blocked'], false)) return 'globally_blocked';
  if (pickBoolean(rec, ['is_blocked', 'blocked'], false)) return 'card_blocked';
  return 'trusted';
}

function mapDeviceRow(rec: DbRecord): VisitorDevice {
  return {
    id: pickString(rec, ['id', 'device_id', 'visitor_device_id']),
    deviceFingerprint: pickString(rec, ['device_fingerprint', 'fingerprint', 'device_hash', 'id']),
    deviceLabel: pickString(rec, ['device_label', 'user_agent', 'platform', 'device_name'], '—'),
    ipMasked: pickString(rec, ['ip_masked', 'ip_address', 'last_ip'], '—'),
    riskLevel: normalizeRisk(pickString(rec, ['risk_level', 'riskLevel'], 'low')),
    status: normalizeDeviceStatus(rec),
    totalScans: pickNumber(rec, ['total_scans', 'scan_count', 'visits_count'], 0),
    reportsCount: pickNumber(rec, ['reports_count', 'report_count'], 0),
    lastSeenAt: pickString(rec, ['last_seen_at', 'updated_at', 'created_at']),
  };
}

function mapBlockRow(rec: DbRecord): VisitorBanRecord {
  const cardSerial = pickNullableString(rec, ['card_serial_number', 'serial_number']);
  const cardId = pickNullableString(rec, ['card_id', 'qr_card_id']);
  const scopeRaw = pickString(rec, ['scope', 'block_scope'], cardId || cardSerial ? 'card_specific' : 'global');
  const scope: BanScope = scopeRaw === 'card_specific' || scopeRaw === 'card' ? 'card_specific' : 'global';

  return {
    id: pickString(rec, ['id', 'block_id']),
    visitorDeviceId: pickString(rec, ['visitor_device_id', 'device_id']),
    deviceFingerprint: pickString(rec, ['device_fingerprint', 'fingerprint', 'visitor_device_id']),
    scope,
    cardId,
    cardSerialNumber: cardSerial,
    reasonAr: pickString(rec, ['reason_ar', 'reason', 'block_reason'], '—'),
    reasonEn: pickString(rec, ['reason_en', 'reason', 'block_reason'], '—'),
    createdByAdmin: pickString(rec, ['created_by_admin', 'admin_name', 'blocked_by'], '—'),
    createdAt: pickString(rec, ['created_at', 'blocked_at']),
    expiresAt: pickNullableString(rec, ['expires_at']),
    isActive: pickBoolean(rec, ['is_active', 'active'], true),
  };
}

function normalizeReportStatus(raw: string): ReportStatus {
  const lower = raw.toLowerCase();
  if (lower === 'under_review' || lower === 'reviewing') return 'under_review';
  if (lower === 'resolved' || lower === 'accepted' || lower === 'actioned') return 'resolved';
  if (lower === 'dismissed' || lower === 'rejected') return 'dismissed';
  return 'new';
}

function mapReportRow(rec: DbRecord): OwnerReport {
  return {
    id: pickString(rec, ['id', 'report_id']),
    cardSerialNumber: pickString(rec, ['card_serial_number', 'serial_number'], '—'),
    ownerName: pickString(rec, ['owner_name', 'reporter_name'], '—'),
    visitorDeviceId: pickString(rec, ['visitor_device_id', 'device_id']),
    deviceFingerprint: pickString(rec, ['device_fingerprint', 'fingerprint', 'visitor_device_id']),
    reasonCategoryAr: pickString(rec, ['reason_category', 'category', 'reason'], '—'),
    reasonCategoryEn: pickString(rec, ['reason_category', 'category', 'reason'], '—'),
    detailsAr: pickString(rec, ['details', 'description', 'note', 'reason'], '—'),
    detailsEn: pickString(rec, ['details', 'description', 'note', 'reason'], '—'),
    status: normalizeReportStatus(pickString(rec, ['status'], 'new')),
    submittedAt: pickString(rec, ['created_at', 'submitted_at']),
  };
}

function normalizeUnblockStatus(raw: string): UnblockRequestStatus {
  const lower = raw.toLowerCase();
  if (lower === 'approved' || lower === 'accepted') return 'approved';
  if (lower === 'rejected' || lower === 'denied') return 'rejected';
  return 'pending';
}

function mapUnblockRow(rec: DbRecord): UnblockRequest {
  const cardSerial = pickNullableString(rec, ['card_serial_number', 'serial_number']);
  const scopeRaw = pickString(rec, ['ban_scope', 'scope'], cardSerial ? 'card_specific' : 'global');
  return {
    id: pickString(rec, ['id', 'request_id']),
    visitorDeviceId: pickString(rec, ['visitor_device_id', 'device_id']),
    deviceFingerprint: pickString(rec, ['device_fingerprint', 'fingerprint', 'visitor_device_id']),
    banScope: scopeRaw === 'card_specific' || scopeRaw === 'card' ? 'card_specific' : 'global',
    cardSerialNumber: cardSerial,
    requesterNoteAr: pickString(rec, ['requester_note', 'reason', 'message'], '—'),
    requesterNoteEn: pickString(rec, ['requester_note', 'reason', 'message'], '—'),
    status: normalizeUnblockStatus(pickString(rec, ['status'], 'pending')),
    submittedAt: pickString(rec, ['created_at', 'submitted_at']),
    reviewedBy: pickNullableString(rec, ['reviewed_by_name', 'reviewed_by']) ?? undefined,
    reviewedAt: pickNullableString(rec, ['reviewed_at']) ?? undefined,
    decisionNoteAr: pickNullableString(rec, ['decision_note', 'review_note']) ?? undefined,
    decisionNoteEn: pickNullableString(rec, ['decision_note', 'review_note']) ?? undefined,
  };
}

function mapAuditDecisionRow(rec: DbRecord): ProtectionDecisionLog {
  const action = pickString(rec, ['action_type', 'action'], 'decision');
  return {
    id: pickString(rec, ['id']),
    decisionType: action,
    targetRef: pickString(rec, ['entity_label', 'target_id', 'entity_id'], '—'),
    adminName: pickString(rec, ['admin_name', 'actor_name', 'admin_email'], '—'),
    noteAr: pickString(rec, ['summary_ar', 'summary', 'description', 'action_type'], action),
    noteEn: pickString(rec, ['summary_en', 'summary', 'description', 'action_type'], action),
    decidedAt: pickString(rec, ['created_at', 'executed_at']),
  };
}

export const visitorProtectionService = {
  async fetchProtectionData(): Promise<ServiceResult<VisitorProtectionBundle>> {
    const [devicesRaw, blocksRaw, reportsRaw, unblockRaw, auditRaw] = await Promise.all([
      callListRpc<unknown>('admin_list_car_visitor_devices'),
      callListRpc<unknown>('admin_list_car_visitor_blocks'),
      callListRpc<unknown>('admin_list_car_visitor_reports'),
      callListRpc<unknown>('admin_list_car_visitor_unblock_requests'),
      callListRpc<unknown>('admin_list_audit_logs'),
    ]);

    const decisions = asRecordArray(auditRaw)
      .filter((entry) => {
        const action = pickString(entry, ['action_type', 'action'], '').toLowerCase();
        const entity = pickString(entry, ['entity_type', 'target_type'], '').toLowerCase();
        return (
          action.includes('block') ||
          action.includes('ban') ||
          action.includes('unblock') ||
          action.includes('report') ||
          entity.includes('visitor')
        );
      })
      .map(mapAuditDecisionRow);

    return {
      data: {
        devices: asRecordArray(devicesRaw).map(mapDeviceRow),
        bans: asRecordArray(blocksRaw).map(mapBlockRow),
        reports: asRecordArray(reportsRaw).map(mapReportRow),
        unblockRequests: asRecordArray(unblockRaw).map(mapUnblockRow),
        decisions,
      },
      isDemoData: false,
    };
  },

  /**
   * Global visitor block via official admin RPC.
   * Note: Card-specific admin block is intentionally NOT implemented via
   * block_car_visitor_by_card_owner because that RPC is owner-scoped.
   */
  async applyGlobalBan(deviceId: string, reason: string): Promise<ServiceResult<void>> {
    await callAdminRpc<unknown>('admin_block_car_visitor_globally', {
      p_visitor_device_id: deviceId,
      p_reason: reason.trim(),
    });
    return { data: undefined, isDemoData: false };
  },

  async liftGlobalBan(blockId: string): Promise<ServiceResult<void>> {
    // Lifting a global block is an administrative decision; the RPC accepts only the block ID.
    await callAdminRpc<unknown>('admin_lift_car_visitor_global_block', {
      p_block_id: blockId,
    });
    return { data: undefined, isDemoData: false };
  },

  async reviewReport(
    reportId: string,
    status: 'resolved' | 'dismissed',
    note?: string,
  ): Promise<ServiceResult<void>> {
    await callAdminRpc<unknown>('admin_review_car_visitor_report', {
      p_report_id: reportId,
      p_decision: status,
      p_admin_response: note?.trim() || null,
    });
    return { data: undefined, isDemoData: false };
  },

  async reviewUnblockRequest(
    requestId: string,
    decision: 'approved' | 'rejected',
    note?: string,
  ): Promise<ServiceResult<void>> {
    try {
      await callAdminRpc<unknown>('review_car_visitor_unblock_request', {
        p_request_id: requestId,
        p_decision: decision,
        p_admin_response: note?.trim() || null,
      });
      return { data: undefined, isDemoData: false };
    } catch (err) {
      if (err instanceof SupabaseIntegrationError) {
        const lower = err.message.toLowerCase();
        if (
          err.code === 'PGRST202' ||
          err.code === '42883' ||
          lower.includes('could not find the function')
        ) {
          throw new SupabaseIntegrationError(
            err.message,
            'UNBLOCK_RPC_NOT_AVAILABLE',
          );
        }
      }
      throw err;
    }
  },
};
