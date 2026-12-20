import { callAdminRpc, callListRpc } from '@/src/lib/supabase';
import type { AuditLogEntry, CardActivation, PlatformService, QRCard, ServiceResult } from '@/src/types';
import {
  asRecord,
  asRecordArray,
  pickBoolean,
  pickNumber,
  pickString,
  type DbRecord,
} from '@/src/utils/mappers';
import { activationsService } from './activationsService';
import { auditLogsService } from './auditLogsService';
import { cardsService } from './cardsService';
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
  inactiveCards: number;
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

function unwrapSummaryPayload(raw: unknown): DbRecord {
  const first = Array.isArray(raw) ? raw[0] : raw;
  const outer = asRecord(first);

  for (const wrapperKey of [
    'admin_dashboard_summary',
    'summary',
    'dashboard',
    'stats',
    'data',
    'result',
  ]) {
    const candidate = outer[wrapperKey];
    if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
      return asRecord(candidate);
    }
  }

  return outer;
}

function pickFromSources(sources: DbRecord[], keys: string[]): number {
  for (const src of sources) {
    for (const key of keys) {
      const val = src[key];
      if (typeof val === 'number' && Number.isFinite(val)) return val;
      if (typeof val === 'string' && val.trim() !== '') {
        const parsed = Number(val);
        if (Number.isFinite(parsed)) return parsed;
      }
    }
  }
  return 0;
}

function isUserRowActive(rec: DbRecord): boolean {
  const rawStatus = pickString(rec, ['status', 'account_status', 'profile_status'], '').toLowerCase();
  if (rawStatus === 'active') return true;
  if (
    rawStatus === 'suspended' ||
    rawStatus === 'blocked' ||
    rawStatus === 'disabled' ||
    rawStatus === 'banned' ||
    rawStatus === 'pending' ||
    rawStatus === 'pending_verification'
  ) {
    return false;
  }
  return pickBoolean(rec, ['is_active', 'isActive', 'active'], true);
}

export const dashboardService = {
  async getSummary(): Promise<ServiceResult<DashboardSummary>> {
    const [
      summaryRes,
      cardsRes,
      usersRes,
      activationsRes,
      servicesRes,
      auditRes,
      reportsRes,
      unblocksRes,
    ] = await Promise.allSettled([
      callAdminRpc<unknown>('admin_dashboard_summary'),
      cardsService.listCards(),
      callListRpc<unknown>('admin_list_users'),
      activationsService.listActivations(),
      servicesService.listServices(),
      auditLogsService.listAuditLogs(),
      callListRpc<unknown>('admin_list_car_visitor_reports'),
      callListRpc<unknown>('admin_list_car_visitor_unblock_requests'),
    ]);

    const summaryOk = summaryRes.status === 'fulfilled';
    const cardsOk = cardsRes.status === 'fulfilled';
    const usersOk = usersRes.status === 'fulfilled';
    const activationsOk = activationsRes.status === 'fulfilled';
    const servicesOk = servicesRes.status === 'fulfilled';

    // Never return empty fallback zeros when every database call failed.
    if (!summaryOk && !cardsOk && !usersOk && !activationsOk && !servicesOk) {
      throw summaryRes.reason;
    }

    const payload = summaryOk ? unwrapSummaryPayload(summaryRes.value) : {};
    const cardsNested = asRecord(payload.cards ?? payload.card_stats ?? payload.qr_cards);
    const usersNested = asRecord(payload.users ?? payload.user_stats);
    const activationsNested = asRecord(payload.activations ?? payload.activation_stats);
    const reportsNested = asRecord(payload.reports ?? payload.visitor_reports);
    const unblocksNested = asRecord(payload.unblock_requests ?? payload.unblocks);

    const cardsList: QRCard[] = cardsOk ? cardsRes.value.data : [];
    const servicesList: PlatformService[] = servicesOk ? servicesRes.value.data : [];
    const activationsList: CardActivation[] = activationsOk ? activationsRes.value.data : [];
    const userRows = usersOk ? asRecordArray(usersRes.value, ['users', 'profiles']) : [];
    const reportRows =
      reportsRes.status === 'fulfilled' ? asRecordArray(reportsRes.value) : [];
    const unblockRows =
      unblocksRes.status === 'fulfilled' ? asRecordArray(unblocksRes.value) : [];
    const recentAuditLogs =
      auditRes.status === 'fulfilled' ? auditRes.value.data.slice(0, 5) : [];

    // Aggregate real counts from live card list & services
    const listTotalCards = cardsList.length;
    const listActiveCards = cardsList.filter((card) => card.status === 'active').length;
    const listInactiveCards = cardsList.filter((card) => card.status !== 'active').length;
    const listAvailableCards = cardsList.filter((card) => card.status === 'available').length;
    const listSuspendedCards = cardsList.filter((card) => card.status === 'suspended').length;

    const servicesLinkedTotal = servicesList.reduce((sum, s) => sum + s.linkedCardsCount, 0);
    const servicesActiveTotal = servicesList.reduce((sum, s) => sum + s.activeCardsCount, 0);

    const rpcTotalCards = pickFromSources([payload, cardsNested], [
      'total_cards',
      'totalCards',
      'cards_total',
      'cards_count',
      'total_qr_cards',
      'total',
      'count',
    ]);
    const rpcAvailableCards = pickFromSources([payload, cardsNested], [
      'available_cards',
      'availableCards',
      'cards_available',
      'unused_cards',
      'unassigned_cards',
      'available',
    ]);
    const rpcActiveCards = pickFromSources([payload, cardsNested], [
      'active_cards',
      'activeCards',
      'cards_active',
      'activated_cards',
      'activatedCards',
      'active',
      'activated',
    ]);
    const rpcInactiveCards = pickFromSources([payload, cardsNested], [
      'inactive_cards',
      'inactiveCards',
      'unactivated_cards',
      'unactivatedCards',
      'non_active_cards',
      'not_activated_cards',
      'inactive',
      'unactivated',
    ]);
    const rpcSuspendedCards = pickFromSources([payload, cardsNested], [
      'suspended_cards',
      'suspendedCards',
      'stopped_cards',
      'paused_cards',
      'suspended',
      'stopped',
    ]);

    const totalCards = Math.max(rpcTotalCards, listTotalCards, servicesLinkedTotal);
    const activeCards = Math.max(rpcActiveCards, listActiveCards, servicesActiveTotal);
    const availableCards = Math.max(rpcAvailableCards, listAvailableCards);
    const suspendedCards = Math.max(rpcSuspendedCards, listSuspendedCards);
    const inactiveCards =
      cardsOk && listTotalCards === totalCards
        ? listInactiveCards
        : rpcInactiveCards > 0 && rpcInactiveCards + activeCards === totalCards
          ? rpcInactiveCards
          : Math.max(0, totalCards - activeCards);

    // Aggregate real user, activation, report, and unblock request counts
    const listTotalUsers = userRows.length;
    const listActiveUsers = userRows.filter(isUserRowActive).length;
    const rpcTotalUsers = pickFromSources([payload, usersNested], [
      'total_users',
      'totalUsers',
      'users_count',
      'users_total',
      'total',
    ]);
    const rpcActiveUsers = pickFromSources([payload, usersNested], [
      'active_users',
      'activeUsers',
      'users_active',
      'active',
    ]);

    const totalUsers = Math.max(rpcTotalUsers, listTotalUsers);
    const activeUsers = Math.max(rpcActiveUsers, listActiveUsers);

    const rpcActivationsCount = pickFromSources([payload, activationsNested], [
      'activations_count',
      'total_activations',
      'activationsCount',
      'active_activations_count',
      'total',
      'count',
    ]);
    const activationsCount = Math.max(rpcActivationsCount, activationsList.length);

    const listNewReportsCount = reportRows.filter((row) => {
      const st = pickString(row, ['status'], 'new').toLowerCase();
      return st === 'new';
    }).length;
    const rpcNewReportsCount = pickFromSources([payload, reportsNested], [
      'new_reports_count',
      'open_reports_count',
      'pending_reports_count',
      'newReportsCount',
      'new',
      'open',
    ]);
    const newReportsCount = Math.max(rpcNewReportsCount, listNewReportsCount);

    const listPendingUnblocksCount = unblockRows.filter((row) => {
      const st = pickString(row, ['status'], 'pending').toLowerCase();
      return st === 'pending';
    }).length;
    const rpcUnblockRequestsCount = pickFromSources([payload, unblocksNested], [
      'unblock_requests_count',
      'pending_unblock_requests',
      'pending_unblock_requests_count',
      'unblockRequestsCount',
      'pending',
    ]);
    const unblockRequestsCount = Math.max(rpcUnblockRequestsCount, listPendingUnblocksCount);

    // Activity series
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

    // Service breakdown enriched from live cards list when needed
    const cardsByServiceId = new Map<
      string,
      { total: number; active: number; nameAr: string; nameEn: string }
    >();
    for (const card of cardsList) {
      const srvId = card.serviceId || card.serviceNameEn || card.serviceNameAr || 'unknown';
      const current = cardsByServiceId.get(srvId) ?? {
        total: 0,
        active: 0,
        nameAr: card.serviceNameAr || '—',
        nameEn: card.serviceNameEn || '—',
      };
      current.total += 1;
      if (card.status === 'active') current.active += 1;
      cardsByServiceId.set(srvId, current);
    }

    const breakdownRaw = asRecordArray(
      payload.service_breakdown ?? payload.serviceBreakdown ?? payload.services_breakdown,
    );
    const mappedBreakdown = breakdownRaw.map((s) => ({
      id: pickString(s, ['id', 'service_id']),
      nameAr: pickString(s, ['name_ar', 'service_name_ar', 'name'], '—'),
      nameEn: pickString(s, ['name_en', 'service_name_en', 'name'], '—'),
      count: pickNumber(s, ['count', 'linked_cards_count', 'cards_count'], 0),
      activeCount: pickNumber(s, ['active_count', 'active_cards_count'], 0),
    }));
    const breakdownHasCounts = mappedBreakdown.some((item) => item.count > 0 || item.activeCount > 0);

    const serviceBreakdown = breakdownHasCounts
      ? mappedBreakdown
      : servicesList.length > 0
        ? servicesList.map((srv) => {
            const liveCounts = cardsByServiceId.get(srv.id);
            return {
              id: srv.id,
              nameAr: srv.nameAr || liveCounts?.nameAr || '—',
              nameEn: srv.nameEn || liveCounts?.nameEn || '—',
              count: Math.max(srv.linkedCardsCount, liveCounts?.total ?? 0),
              activeCount: Math.max(srv.activeCardsCount, liveCounts?.active ?? 0),
            };
          })
        : Array.from(cardsByServiceId.entries()).map(([id, entry]) => ({
            id,
            nameAr: entry.nameAr,
            nameEn: entry.nameEn,
            count: entry.total,
            activeCount: entry.active,
          }));

    return {
      data: {
        totalCards,
        availableCards,
        activeCards,
        inactiveCards,
        suspendedCards,
        totalUsers,
        activeUsers,
        activationsCount,
        newReportsCount,
        unblockRequestsCount,
        recentAuditLogs,
        activitySeries,
        serviceBreakdown,
      },
      isDemoData: false,
    };
  },
};
