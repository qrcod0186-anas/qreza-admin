import React, { useState } from 'react';
import { Ban, Check, ShieldAlert, Unlock, X } from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { Modal } from '@/src/components/Modal';
import { StatusTag } from '@/src/components/StatusTag';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { auditLogsService, visitorProtectionService } from '@/src/services';
import type { BanScope, OwnerReport, UnblockRequest, ViewLoadMode, VisitorDevice } from '@/src/types';
import { formatDateTime, formatNumber } from '@/src/utils/formatters';
import {
  getDeviceStatusTone,
  getReportStatusTone,
  getRiskTone,
  getUnblockStatusTone,
} from '@/src/utils/statusHelpers';

interface VisitorProtectionPageProps {
  loadMode: ViewLoadMode;
  resetKey: number;
}

type ProtectionTab = 'devices' | 'bans' | 'reports' | 'unblockRequests' | 'decisions';

export function VisitorProtectionPage({ loadMode, resetKey }: VisitorProtectionPageProps) {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();
  const { currentAdmin } = useCurrentAdmin();

  const [activeTab, setActiveTab] = useState<ProtectionTab>('devices');

  // Ban Modal State
  const [banModalDevice, setBanModalDevice] = useState<VisitorDevice | null>(null);
  const [banScope, setBanScope] = useState<BanScope>('global');
  const [banCardSerial, setBanCardSerial] = useState('QRZ-2026-001041');
  const [banReason, setBanReason] = useState('');

  // Confirm Dialogs
  const [confirmReportAction, setConfirmReportAction] = useState<{
    report: OwnerReport;
    status: 'resolved' | 'dismissed';
  } | null>(null);
  const [confirmUnblockAction, setConfirmUnblockAction] = useState<{
    req: UnblockRequest;
    decision: 'approved' | 'rejected';
  } | null>(null);

  const { data, loading, error, reload } = useAsyncData(
    () => visitorProtectionService.fetchProtectionData(),
    [resetKey],
  );

  const effectiveLoading = loadMode === 'loading' || loading;
  const effectiveError = loadMode === 'error' ? 'SIMULATED_ERROR' : error;

  const handleApplyBan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!banModalDevice || !banReason.trim()) return;
    await visitorProtectionService.applyBan({
      deviceId: banModalDevice.id,
      scope: banScope,
      cardSerialNumber: banScope === 'card_specific' ? banCardSerial : null,
      reasonAr: banReason,
      reasonEn: banReason,
      adminName: currentAdmin.fullName,
    });
    auditLogsService.appendPreviewLog({
      adminId: currentAdmin.id,
      adminName: currentAdmin.fullName,
      adminRole: currentAdmin.role,
      actionType: 'ban_applied',
      entityType: 'visitor_device',
      entityLabel: banModalDevice.deviceFingerprint,
      summaryAr: `تطبيق ${banScope === 'global' ? 'حظر عام' : 'حظر عن بطاقة'} للجهاز ${banModalDevice.deviceFingerprint} (معاينة).`,
      summaryEn: `Applied ${banScope} ban for ${banModalDevice.deviceFingerprint} (preview).`,
      metadata: { scope: banScope, cardSerialNumber: banCardSerial || 'none' },
    });
    setBanModalDevice(null);
    setBanReason('');
    await reload();
    pushToast({
      variant: 'warning',
      title: `${t.common.demoToastPrefix} ${banModalDevice.deviceFingerprint}`,
      description: t.common.demoToastNotSaved,
    });
  };

  const executeReportAction = async () => {
    if (!confirmReportAction) return;
    await visitorProtectionService.updateReportStatus(
      confirmReportAction.report.id,
      confirmReportAction.status,
      currentAdmin.fullName,
    );
    await reload();
    pushToast({
      variant: 'info',
      title: `${t.common.demoToastPrefix} ${confirmReportAction.report.id}`,
      description: t.common.demoToastNotSaved,
    });
  };

  const executeUnblockAction = async () => {
    if (!confirmUnblockAction) return;
    const { req, decision } = confirmUnblockAction;
    await visitorProtectionService.reviewUnblockRequest(
      req.id,
      decision,
      currentAdmin.fullName,
      decision === 'approved' ? 'تمت الموافقة على رفع الحظر في المعاينة.' : 'تم رفض طلب رفع الحظر في المعاينة.',
      decision === 'approved' ? 'Unblock approved in UI preview.' : 'Unblock rejected in UI preview.',
    );
    auditLogsService.appendPreviewLog({
      adminId: currentAdmin.id,
      adminName: currentAdmin.fullName,
      adminRole: currentAdmin.role,
      actionType: 'unblock_reviewed',
      entityType: 'unblock_request',
      entityLabel: req.deviceFingerprint,
      summaryAr: `${decision === 'approved' ? 'قبول' : 'رفض'} طلب رفع الحظر عن ${req.deviceFingerprint} (معاينة).`,
      summaryEn: `${decision === 'approved' ? 'Approved' : 'Rejected'} unblock request for ${req.deviceFingerprint} (preview).`,
      metadata: { requestId: req.id, decision },
    });
    await reload();
    pushToast({
      variant: decision === 'approved' ? 'success' : 'warning',
      title: `${t.common.demoToastPrefix} ${req.deviceFingerprint}`,
      description: t.common.demoToastNotSaved,
    });
  };

  const tabs: Array<{ id: ProtectionTab; label: string; count?: number }> = [
    { id: 'devices', label: t.visitorProtection.tabs.devices, count: data?.devices.length },
    { id: 'bans', label: t.visitorProtection.tabs.bans, count: data?.bans.length },
    { id: 'reports', label: t.visitorProtection.tabs.reports, count: data?.reports.length },
    {
      id: 'unblockRequests',
      label: t.visitorProtection.tabs.unblockRequests,
      count: data?.unblockRequests.length,
    },
    { id: 'decisions', label: t.visitorProtection.tabs.decisions, count: data?.decisions.length },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">
          {t.visitorProtection.title}
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {t.visitorProtection.subtitle}
        </p>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  activeTab === tab.id ? 'text-blue-100' : 'text-slate-400'
                }`}
              >
                ({formatNumber(tab.count, language)})
              </span>
            )}
          </button>
        ))}
      </div>

      <DataStateWrapper
        loading={effectiveLoading}
        error={effectiveError}
        isEmpty={!data}
        onRetry={reload}
      >
        {data && (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {/* Tab 1: Visitor Devices */}
            {activeTab === 'devices' && (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50/80 text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3 text-start font-medium">{t.visitorProtection.fingerprint}</th>
                        <th className="px-4 py-3 text-start font-medium">{t.visitorProtection.deviceInfo}</th>
                        <th className="px-4 py-3 text-start font-medium">{t.visitorProtection.riskLevel}</th>
                        <th className="px-4 py-3 text-start font-medium">{t.common.status}</th>
                        <th className="px-4 py-3 text-start font-medium">{t.visitorProtection.totalScans}</th>
                        <th className="px-4 py-3 text-start font-medium">{t.visitorProtection.lastSeen}</th>
                        <th className="px-4 py-3 text-end font-medium">{t.common.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.devices.map((dev) => (
                        <tr key={dev.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {dev.deviceFingerprint}
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-slate-800 dark:text-slate-200">{dev.deviceLabel}</div>
                            <div className="font-mono text-[11px] text-slate-400">{dev.ipMasked}</div>
                          </td>
                          <td className="px-4 py-3">
                            <StatusTag
                              label={t.statuses.risk[dev.riskLevel]}
                              tone={getRiskTone(dev.riskLevel)}
                            />
                          </td>
                          <td className="px-4 py-3">
                            <StatusTag
                              label={t.statuses.device[dev.status]}
                              tone={getDeviceStatusTone(dev.status)}
                            />
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {formatNumber(dev.totalScans, language)} ({dev.reportsCount})
                          </td>
                          <td className="px-4 py-3 tabular-nums text-slate-500">
                            {formatDateTime(dev.lastSeenAt, language)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setBanModalDevice(dev);
                                  setBanScope('card_specific');
                                }}
                                className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                {t.visitorProtection.applyCardBan}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setBanModalDevice(dev);
                                  setBanScope('global');
                                }}
                                className="rounded-md bg-red-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-red-700"
                              >
                                {t.visitorProtection.applyGlobalBan}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="divide-y divide-slate-200 md:hidden dark:divide-slate-800">
                  {data.devices.map((dev) => (
                    <div key={dev.id} className="space-y-2.5 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-mono text-sm font-semibold">{dev.deviceFingerprint}</div>
                          <div className="text-xs text-slate-500">{dev.deviceLabel}</div>
                        </div>
                        <StatusTag label={t.statuses.risk[dev.riskLevel]} tone={getRiskTone(dev.riskLevel)} />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusTag label={t.statuses.device[dev.status]} tone={getDeviceStatusTone(dev.status)} />
                        <span className="text-xs text-slate-500 tabular-nums">
                          {t.visitorProtection.totalScans}: {formatNumber(dev.totalScans, language)}
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setBanModalDevice(dev);
                            setBanScope('global');
                          }}
                          className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white"
                        >
                          {t.visitorProtection.applyGlobalBan}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* Tab 2: Ban Registry */}
            {activeTab === 'bans' && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.bans.map((ban) => (
                  <div
                    key={ban.id}
                    className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Ban className="h-3.5 w-3.5 text-red-600" />
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {ban.deviceFingerprint}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {ban.scope === 'global'
                            ? t.visitorProtection.globalScope
                            : `${t.visitorProtection.cardScope}: ${ban.cardSerialNumber}`}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {language === 'ar' ? ban.reasonAr : ban.reasonEn}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-xs shrink-0">
                      <StatusTag
                        label={ban.isActive ? t.statuses.user.active : t.statuses.activation.revoked}
                        tone={ban.isActive ? 'danger' : 'neutral'}
                      />
                      <span className="tabular-nums text-slate-400">
                        {formatDateTime(ban.createdAt, language)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Tab 3: Owner Reports */}
            {activeTab === 'reports' && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {rep.cardSerialNumber}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-700 dark:text-slate-300">{rep.ownerName}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-500">{rep.deviceFingerprint}</span>
                      </div>
                      <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                        {language === 'ar' ? rep.reasonCategoryAr : rep.reasonCategoryEn}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {language === 'ar' ? rep.detailsAr : rep.detailsEn}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <StatusTag
                        label={t.statuses.report[rep.status]}
                        tone={getReportStatusTone(rep.status)}
                      />
                      {(rep.status === 'new' || rep.status === 'under_review') && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmReportAction({ report: rep, status: 'resolved' })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>{t.visitorProtection.markResolved}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmReportAction({ report: rep, status: 'dismissed' })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>{t.visitorProtection.dismissReport}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Tab 4: Unblock Requests */}
            {activeTab === 'unblockRequests' && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.unblockRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Unlock className="h-3.5 w-3.5 text-blue-600" />
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {req.deviceFingerprint}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-600 dark:text-slate-300">
                          {req.banScope === 'global'
                            ? t.visitorProtection.globalScope
                            : `${t.visitorProtection.cardScope}: ${req.cardSerialNumber}`}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {language === 'ar' ? req.requesterNoteAr : req.requesterNoteEn}
                      </p>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        {formatDateTime(req.submittedAt, language)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <StatusTag
                        label={t.statuses.unblock[req.status]}
                        tone={getUnblockStatusTone(req.status)}
                      />
                      {req.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmUnblockAction({ req, decision: 'approved' })
                            }
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                          >
                            {t.visitorProtection.approveUnblock}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmUnblockAction({ req, decision: 'rejected' })
                            }
                            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                          >
                            {t.visitorProtection.rejectUnblock}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Tab 5: Admin Decisions Log */}
            {activeTab === 'decisions' && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.decisions.map((dec) => (
                  <div
                    key={dec.id}
                    className="flex flex-col gap-1.5 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {dec.adminName}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-blue-600 dark:text-blue-400">
                          {dec.targetRef}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                        {language === 'ar' ? dec.noteAr : dec.noteEn}
                      </p>
                    </div>
                    <span className="text-xs text-slate-400 tabular-nums shrink-0">
                      {formatDateTime(dec.decidedAt, language)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </DataStateWrapper>

      {/* Apply Ban Modal */}
      <Modal
        open={Boolean(banModalDevice)}
        onClose={() => setBanModalDevice(null)}
        title={
          banScope === 'global'
            ? t.visitorProtection.applyGlobalBan
            : t.visitorProtection.applyCardBan
        }
        subtitle={banModalDevice?.deviceFingerprint}
      >
        <form onSubmit={handleApplyBan} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
              {t.visitorProtection.banScope}
            </label>
            <select
              value={banScope}
              onChange={(e) => setBanScope(e.target.value as BanScope)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="global">{t.visitorProtection.globalScope}</option>
              <option value="card_specific">{t.visitorProtection.cardScope}</option>
            </select>
          </div>

          {banScope === 'card_specific' && (
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.visitorProtection.targetCardSerial}
              </label>
              <input
                type="text"
                required
                value={banCardSerial}
                onChange={(e) => setBanCardSerial(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
              {t.visitorProtection.banReason}
            </label>
            <textarea
              rows={3}
              required
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setBanModalDevice(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700"
            >
              {t.common.confirm}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmReportAction)}
        onClose={() => setConfirmReportAction(null)}
        onConfirm={executeReportAction}
        title={t.visitorProtection.confirmActionTitle}
        description={t.visitorProtection.confirmActionDesc}
        targetLabel={confirmReportAction?.report.cardSerialNumber}
        danger={confirmReportAction?.status === 'dismissed'}
      />

      <ConfirmDialog
        open={Boolean(confirmUnblockAction)}
        onClose={() => setConfirmUnblockAction(null)}
        onConfirm={executeUnblockAction}
        title={t.visitorProtection.confirmActionTitle}
        description={t.visitorProtection.confirmActionDesc}
        targetLabel={confirmUnblockAction?.req.deviceFingerprint}
        danger={confirmUnblockAction?.decision === 'rejected'}
      />
    </div>
  );
}
