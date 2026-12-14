import {
  DEMO_BANS,
  DEMO_PROTECTION_DECISIONS,
  DEMO_REPORTS,
  DEMO_UNBLOCK_REQUESTS,
  DEMO_VISITOR_DEVICES,
} from '@/src/data/demoData';
import type {
  BanScope,
  OwnerReport,
  ProtectionDecisionLog,
  ReportStatus,
  ServiceResult,
  UnblockRequest,
  VisitorBanRecord,
  VisitorDevice,
} from '@/src/types';

let devicesStore: VisitorDevice[] = structuredClone(DEMO_VISITOR_DEVICES);
let bansStore: VisitorBanRecord[] = structuredClone(DEMO_BANS);
let reportsStore: OwnerReport[] = structuredClone(DEMO_REPORTS);
let unblockStore: UnblockRequest[] = structuredClone(DEMO_UNBLOCK_REQUESTS);
let decisionsStore: ProtectionDecisionLog[] = structuredClone(DEMO_PROTECTION_DECISIONS);

const delay = (ms = 170) => new Promise((resolve) => setTimeout(resolve, ms));

export interface VisitorProtectionBundle {
  devices: VisitorDevice[];
  bans: VisitorBanRecord[];
  reports: OwnerReport[];
  unblockRequests: UnblockRequest[];
  decisions: ProtectionDecisionLog[];
}

export const visitorProtectionService = {
  async fetchProtectionData(): Promise<ServiceResult<VisitorProtectionBundle>> {
    await delay();
    return {
      data: {
        devices: [...devicesStore],
        bans: [...bansStore],
        reports: [...reportsStore],
        unblockRequests: [...unblockStore],
        decisions: [...decisionsStore],
      },
      isDemoData: true,
    };
  },

  async applyBan(params: {
    deviceId: string;
    scope: BanScope;
    cardSerialNumber: string | null;
    reasonAr: string;
    reasonEn: string;
    adminName: string;
  }): Promise<ServiceResult<VisitorBanRecord>> {
    await delay();
    const device = devicesStore.find((d) => d.id === params.deviceId);
    if (!device) throw new Error('Device not found');

    const newBan: VisitorBanRecord = {
      id: `ban_${Date.now()}`,
      visitorDeviceId: device.id,
      deviceFingerprint: device.deviceFingerprint,
      scope: params.scope,
      cardSerialNumber: params.scope === 'card_specific' ? params.cardSerialNumber : null,
      reasonAr: params.reasonAr,
      reasonEn: params.reasonEn,
      createdByAdmin: params.adminName,
      createdAt: new Date().toISOString(),
      expiresAt: null,
      isActive: true,
    };
    bansStore = [newBan, ...bansStore];
    devicesStore = devicesStore.map((d) =>
      d.id === device.id
        ? {
            ...d,
            status: params.scope === 'global' ? 'globally_blocked' : 'card_blocked',
          }
        : d,
    );
    decisionsStore = [
      {
        id: `pdl_${Date.now()}`,
        decisionType: params.scope === 'global' ? 'global_ban' : 'card_ban',
        targetRef:
          params.scope === 'card_specific' && params.cardSerialNumber
            ? `${device.deviceFingerprint} · ${params.cardSerialNumber}`
            : device.deviceFingerprint,
        adminName: params.adminName,
        noteAr: params.reasonAr,
        noteEn: params.reasonEn,
        decidedAt: new Date().toISOString(),
      },
      ...decisionsStore,
    ];
    return { data: newBan, isDemoData: true };
  },

  async updateReportStatus(
    reportId: string,
    status: ReportStatus,
    adminName: string,
  ): Promise<ServiceResult<OwnerReport>> {
    await delay();
    const target = reportsStore.find((r) => r.id === reportId);
    if (!target) throw new Error('Report not found');
    const updated: OwnerReport = { ...target, status };
    reportsStore = reportsStore.map((r) => (r.id === reportId ? updated : r));
    if (status === 'resolved' || status === 'dismissed') {
      decisionsStore = [
        {
          id: `pdl_${Date.now()}`,
          decisionType: status === 'resolved' ? 'report_resolved' : 'report_dismissed',
          targetRef: `${target.cardSerialNumber} (${target.deviceFingerprint})`,
          adminName,
          noteAr: status === 'resolved' ? 'تمت معالجة البلاغ من قبل الإدارة.' : 'تم رفض البلاغ لعدم كفاية الأدلة.',
          noteEn: status === 'resolved' ? 'Owner report resolved by admin.' : 'Owner report dismissed after review.',
          decidedAt: new Date().toISOString(),
        },
        ...decisionsStore,
      ];
    }
    return { data: updated, isDemoData: true };
  },

  async reviewUnblockRequest(
    requestId: string,
    decision: 'approved' | 'rejected',
    adminName: string,
    noteAr: string,
    noteEn: string,
  ): Promise<ServiceResult<UnblockRequest>> {
    await delay();
    const target = unblockStore.find((u) => u.id === requestId);
    if (!target) throw new Error('Unblock request not found');
    const now = new Date().toISOString();
    const updated: UnblockRequest = {
      ...target,
      status: decision,
      reviewedBy: adminName,
      reviewedAt: now,
      decisionNoteAr: noteAr,
      decisionNoteEn: noteEn,
    };
    unblockStore = unblockStore.map((u) => (u.id === requestId ? updated : u));
    if (decision === 'approved') {
      bansStore = bansStore.map((b) =>
        b.visitorDeviceId === target.visitorDeviceId && b.scope === target.banScope
          ? { ...b, isActive: false }
          : b,
      );
      devicesStore = devicesStore.map((d) =>
        d.id === target.visitorDeviceId ? { ...d, status: 'monitored' } : d,
      );
    }
    decisionsStore = [
      {
        id: `pdl_${Date.now()}`,
        decisionType: decision === 'approved' ? 'unblock_approved' : 'unblock_rejected',
        targetRef: target.deviceFingerprint,
        adminName,
        noteAr,
        noteEn,
        decidedAt: now,
      },
      ...decisionsStore,
    ];
    return { data: updated, isDemoData: true };
  },

  resetDemo(): void {
    devicesStore = structuredClone(DEMO_VISITOR_DEVICES);
    bansStore = structuredClone(DEMO_BANS);
    reportsStore = structuredClone(DEMO_REPORTS);
    unblockStore = structuredClone(DEMO_UNBLOCK_REQUESTS);
    decisionsStore = structuredClone(DEMO_PROTECTION_DECISIONS);
  },

  getSnapshot(): VisitorProtectionBundle {
    return {
      devices: devicesStore,
      bans: bansStore,
      reports: reportsStore,
      unblockRequests: unblockStore,
      decisions: decisionsStore,
    };
  },
};
