import { callAdminRpc } from '@/src/lib/supabase';
import type { AuditLogEntry, ServiceResult } from '@/src/types';
import { asRecord, asRecordArray, pickNumber, pickString } from '@/src/utils/mappers';
import { auditLogsService } from './auditLogsService';
import { servicesService } from './servicesService';

export interface ActivityPoint {
  dayAr: string;
  dayEn: string;
  activations: number;
  scans: number;
  reports: number;
}

export interface DashboardSummary {
  totalCards: number;
  availableCards: number;
  activeCards: number;
  suspendedCards: number;
  totalUsers: number;
  activeUsers: number;
  activationsCount: number;
  newReportsCount: number;
  unblockRequestsCount: number;
  recentAuditLogs: AuditLogEntry[];
  activitySeries: ActivityPoint[];
  serviceBreakdown: Array<{
    id: string;
    nameAr: string;
    nameEn: string;
    count: number;
    activeCount: number;
  }>;
}

export const dashboardService = {
  async getSummary(): Promise<ServiceResult<DashboardSummary>> {
    const raw = await callAdminRpc<unknown>('admin_dashboard_summary');
    const payload = Array.isArray(raw) ? asRecord(raw[0]) : asRecord(raw);

    const [auditRes, servicesRes] = await Promise.all([
      auditLogsService.listAuditLogs().catch(() => ({ data: [] as AuditLogEntry[], isDemoData: false })),
      servicesService.listServices().catch(() => ({ data: [], isDemoData: false })),
    ]);

    const seriesRaw = asRecordArray(
      payload.activity_series ?? payload.activitySeries ?? payload.daily_activity,
    );
    const activitySeries: ActivityPoint[] = seriesRaw.map((pt) => ({
      dayAr: pickString(pt, ['day_ar', 'dayAr', 'label', 'date'], '—'),
      dayEn: pickString(pt, ['day_en', 'dayEn', 'label', 'date'], '—'),
      activations: pickNumber(pt, ['activations', 'activations_count'], 0),
      scans: pickNumber(pt, ['scans', 'scans_count'], 0),
      reports: pickNumber(pt, ['reports', 'reports_count'], 0),
    }));

    const breakdownRaw = asRecordArray(
      payload.service_breakdown ?? payload.serviceBreakdown ?? payload.services_breakdown,
    );
    const serviceBreakdown =
      breakdownRaw.length > 0
        ? breakdownRaw.map((s) => ({
            id: pickString(s, ['id', 'service_id']),
            nameAr: pickString(s, ['name_ar', 'service_name_ar', 'name'], '—'),
            nameEn: pickString(s, ['name_en', 'service_name_en', 'name'], '—'),
            count: pickNumber(s, ['count', 'linked_cards_count', 'cards_count'], 0),
            activeCount: pickNumber(s, ['active_count', 'active_cards_count'], 0),
          }))
        : servicesRes.data.map((srv) => ({
            id: srv.id,
            nameAr: srv.nameAr,
            nameEn: srv.nameEn,
            count: srv.linkedCardsCount,
            activeCount: srv.activeCardsCount,
          }));

    return {
      data: {
        totalCards: pickNumber(payload, ['total_cards', 'totalCards'], 0),
        availableCards: pickNumber(payload, ['available_cards', 'availableCards'], 0),
        activeCards: pickNumber(payload, ['active_cards', 'activeCards'], 0),
        suspendedCards: pickNumber(
          payload,
          ['suspended_cards', 'suspendedCards', 'stopped_cards'],
          0,
        ),
        totalUsers: pickNumber(payload, ['total_users', 'totalUsers'], 0),
        activeUsers: pickNumber(payload, ['active_users', 'activeUsers'], 0),
        activationsCount: pickNumber(
          payload,
          ['activations_count', 'total_activations', 'activationsCount'],
          0,
        ),
        newReportsCount: pickNumber(
          payload,
          ['new_reports_count', 'open_reports_count', 'newReportsCount'],
          0,
        ),
        unblockRequestsCount: pickNumber(
          payload,
          ['unblock_requests_count', 'pending_unblock_requests', 'unblockRequestsCount'],
          0,
        ),
        recentAuditLogs: auditRes.data.slice(0, 5),
        activitySeries,
        serviceBreakdown,
      },
      isDemoData: false,
    };
  },
};
