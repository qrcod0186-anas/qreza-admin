import { callAdminRpc, callListRpc } from '@/src/lib/supabase';
import type {
  AlertFilterParams,
  AlertStatus,
  AlertType,
  ServiceResult,
  VisitorAlert,
} from '@/src/types';
import {
  asRecord,
  asRecordArray,
  pickNullableString,
  pickString,
  type DbRecord,
} from '@/src/utils/mappers';

function normalizeAlertType(raw: string): AlertType {
  const lower = raw.toLowerCase();
  if (
    lower === 'new_scan' ||
    lower === 'urgent_contact' ||
    lower === 'parking_notice' ||
    lower === 'lost_found_ping' ||
    lower === 'suspicious_scan'
  ) {
    return lower;
  }
  return 'new_scan';
}

function normalizeAlertStatus(raw: string): AlertStatus {
  const lower = raw.toLowerCase();
  if (lower === 'acknowledged' || lower === 'read') return 'acknowledged';
  if (lower === 'resolved' || lower === 'closed') return 'resolved';
  if (lower === 'escalated') return 'escalated';
  return 'unread';
}

function mapAlertRow(rec: DbRecord): VisitorAlert {
  const ip = pickNullableString(rec, ['visitor_ip_masked', 'ip_masked', 'ip_address']) ?? undefined;
  const city = pickNullableString(rec, ['city', 'location']) ?? undefined;
  const visitorMessage =
    pickNullableString(rec, ['visitor_message', 'message', 'note']) ?? undefined;
  const deviceType =
    pickNullableString(rec, ['device_type', 'device_label', 'user_agent']) ?? undefined;

  return {
    id: pickString(rec, ['id', 'alert_id']),
    type: normalizeAlertType(pickString(rec, ['alert_type', 'type'], 'new_scan')),
    cardId: pickString(rec, ['card_id', 'qr_card_id']),
    cardSerialNumber: pickString(rec, ['card_serial_number', 'serial_number'], '—'),
    ownerId: pickString(rec, ['owner_id', 'user_id']),
    ownerName: pickString(rec, ['owner_name', 'full_name'], '—'),
    serviceNameAr: pickString(rec, ['service_name_ar', 'service_name'], '—'),
    serviceNameEn: pickString(rec, ['service_name_en', 'service_name'], '—'),
    status: normalizeAlertStatus(pickString(rec, ['status'], 'unread')),
    createdAt: pickString(rec, ['created_at', 'createdAt']),
    summaryAr: pickString(rec, ['summary_ar', 'summary', 'message', 'alert_type'], '—'),
    summaryEn: pickString(rec, ['summary_en', 'summary', 'message', 'alert_type'], '—'),
    details:
      ip || city || visitorMessage || deviceType
        ? { visitorIpMasked: ip, city, visitorMessage, deviceType }
        : undefined,
  };
}

export const alertsService = {
  async listAlerts(filters: AlertFilterParams = {}): Promise<ServiceResult<VisitorAlert[]>> {
    const pageSize = 200;
    const records: DbRecord[] = [];
    for (let offset = 0; ; offset += pageSize) {
      const raw = await callListRpc<unknown>('admin_list_alerts', {
        p_status: filters.status && filters.status !== 'all' ? filters.status : null,
        p_limit: pageSize,
        p_offset: offset,
      });
      const page = asRecordArray(raw);
      records.push(...page);
      if (page.length < pageSize) break;
    }
    const mapped = records.map(mapAlertRow);

    const query = filters.search?.trim().toLowerCase() ?? '';
    const filtered = mapped.filter((alert) => {
      if (query) {
        const matches =
          alert.cardSerialNumber.toLowerCase().includes(query) ||
          alert.ownerName.toLowerCase().includes(query) ||
          alert.summaryAr.toLowerCase().includes(query) ||
          alert.summaryEn.toLowerCase().includes(query);
        if (!matches) return false;
      }
      if (filters.type && filters.type !== 'all' && alert.type !== filters.type) {
        return false;
      }
      if (filters.status && filters.status !== 'all' && alert.status !== filters.status) {
        return false;
      }
      if (filters.dateFrom && alert.createdAt.slice(0, 10) < filters.dateFrom) {
        return false;
      }
      if (filters.dateTo && alert.createdAt.slice(0, 10) > filters.dateTo) {
        return false;
      }
      return true;
    });

    return { data: filtered, isDemoData: false };
  },

  async updateAlertStatus(
    alertId: string,
    status: AlertStatus,
  ): Promise<ServiceResult<VisitorAlert | null>> {
    const raw = await callAdminRpc<unknown>('admin_update_alert_status', {
      p_alert_id: alertId,
      p_status: status,
    });
    const rec = asRecord(raw);
    const hasId = Boolean(pickNullableString(rec, ['id', 'alert_id']));
    return {
      data: hasId ? mapAlertRow(rec) : null,
      isDemoData: false,
    };
  },
};
