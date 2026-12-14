import { DEMO_PLATFORM_ACTIVITY_SERIES } from '@/src/data/demoData';
import type { AuditLogEntry, ServiceResult } from '@/src/types';
import { activationsService } from './activationsService';
import { auditLogsService } from './auditLogsService';
import { cardsService } from './cardsService';
import { servicesService } from './servicesService';
import { usersService } from './usersService';
import { visitorProtectionService } from './visitorProtectionService';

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
  activitySeries: typeof DEMO_PLATFORM_ACTIVITY_SERIES;
  serviceBreakdown: Array<{
    id: string;
    nameAr: string;
    nameEn: string;
    count: number;
    activeCount: number;
  }>;
}

const delay = (ms = 180) => new Promise((resolve) => setTimeout(resolve, ms));

export const dashboardService = {
  async getSummary(): Promise<ServiceResult<DashboardSummary>> {
    await delay();
    const cards = cardsService.getSnapshot();
    const users = usersService.getSnapshot();
    const activations = activationsService.getSnapshot();
    const protection = visitorProtectionService.getSnapshot();
    const auditLogs = auditLogsService.getSnapshot();
    const services = servicesService.getSnapshot();

    const serviceBreakdown = services.map((srv) => {
      const matching = cards.filter((c) => c.serviceId === srv.id);
      return {
        id: srv.id,
        nameAr: srv.nameAr,
        nameEn: srv.nameEn,
        count: matching.length,
        activeCount: matching.filter((c) => c.status === 'active').length,
      };
    });

    return {
      data: {
        totalCards: cards.length,
        availableCards: cards.filter((c) => c.status === 'available').length,
        activeCards: cards.filter((c) => c.status === 'active').length,
        suspendedCards: cards.filter((c) => c.status === 'suspended' || c.status === 'blocked').length,
        totalUsers: users.length,
        activeUsers: users.filter((u) => u.status === 'active').length,
        activationsCount: activations.length,
        newReportsCount: protection.reports.filter((r) => r.status === 'new').length,
        unblockRequestsCount: protection.unblockRequests.filter((u) => u.status === 'pending').length,
        recentAuditLogs: auditLogs.slice(0, 5),
        activitySeries: DEMO_PLATFORM_ACTIVITY_SERIES,
        serviceBreakdown,
      },
      isDemoData: true,
    };
  },
};
