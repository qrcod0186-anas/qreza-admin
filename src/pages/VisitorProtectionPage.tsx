import React, { useState } from 'react';
import { Ban, Check, Info, ShieldAlert, Unlock, X } from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { Modal } from '@/src/components/Modal';
import { StatusTag } from '@/src/components/StatusTag';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { SupabaseIntegrationError } from '@/src/lib/supabase';
import { visitorProtectionService } from '@/src/services';
import type { OwnerReport, UnblockRequest, VisitorBanRecord, VisitorDevice } from '@/src/types';
import { formatDateTime, formatNumber } from '@/src/utils/formatters';
import {
  getDeviceStatusTone,
  getReportStatusTone,
  getRiskTone,
  getUnblockStatusTone,
} from '@/src/utils/statusHelpers';

type ProtectionTab = 'devices' | 'bans' | 'reports' | 'unblockRequests' | 'decisions';

export function VisitorProtectionPage() {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();

  const [activeTab, setActiveTab] = useState<ProtectionTab>('devices');

  // Global Ban Modal State
  const [banModalDevice, setBanModalDevice] = useState<VisitorDevice | null>(null);
  const [banReason, setBanReason] = useState('');
  const [submittingBan, setSubmittingBan] = useState(false);

  // Confirm Dialogs
  const [confirmLiftBan, setConfirmLiftBan] = useState<VisitorBanRecord | null>(null);
  const [confirmReportAction, setConfirmReportAction] = useState<{
    report: OwnerReport;
    status: 'resolved' | 'dismissed';
  } | null>(null);
  const [confirmUnblockAction, setConfirmUnblockAction] = useState<{
    req: UnblockRequest;
    decision: 'approved' | 'rejected';
  } | null>(null);

  const { data, loading, error, isPermissionError, reload } = useAsyncData(
    () => visitorProtectionService.fetchProtectionData(),
    [],
  );

  const handleApplyGlobalBan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!banModalDevice || !banReason.trim()) return;
    setSubmittingBan(true);
    try {
      await visitorProtectionService.applyGlobalBan(banModalDevice.id, banReason);
      setBanModalDevice(null);
      setBanReason('');
      await reload();
      pushToast({
        variant: 'success',
        title: t.common.savedSuccess,
        description: banModalDevice.deviceFingerprint,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: t.common.operationFailed,
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmittingBan(false);
    }
  };

  const executeLiftGlobalBan = async () => {
    if (!confirmLiftBan) return;
    try {
      await visitorProtectionService.liftGlobalBan(confirmLiftBan.id, 'Lifted by administrator');
      await reload();
      pushToast({
        variant: 'success',
        title: t.common.savedSuccess,
        description: confirmLiftBan.deviceFingerprint,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: t.common.operationFailed,
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const executeReportAction = async () => {
    if (!confirmReportAction) return;
    try {
      await visitorProtectionService.reviewReport(
        confirmReportAction.report.id,
        confirmReportAction.status,
      );
      await reload();
      pushToast({
        variant: 'success',
        title: t.common.savedSuccess,
        description: confirmReportAction.report.cardSerialNumber,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: t.common.operationFailed,
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const executeUnblockAction = async () => {
    if (!confirmUnblockAction) return;
    const { req, decision } = confirmUnblockAction;
    try {
      await visitorProtectionService.reviewUnblockRequest(req.id, decision);
      await reload();
      pushToast({
        variant: 'success',
        title: t.common.savedSuccess,
        description: req.deviceFingerprint,
      });
    } catch (err) {
      const isMissingRpc =
        err instanceof SupabaseIntegrationError && err.code === 'UNBLOCK_RPC_NOT_AVAILABLE';
      pushToast({
        variant: 'error',
        title: isMissingRpc
          ? t.visitorProtection.unblockRpcUnavailableTitle
          : t.common.operationFailed,
        description: isMissingRpc
          ? t.visitorProtection.unblockRpcUnavailableDesc
          : err instanceof Error
            ? err.message
            : undefined,
      });
    }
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
        <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">
          {t.visitorProtection.title}
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {t.visitorProtection.subtitle}
        </p>
      </div>

      {/* Explicit notice about unavailable card-specific admin ban RPC */}
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
        <span>{t.visitorProtection.cardBanUnavailableNotice}</span>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex gap-1.5 overflow-x-auto rounded-xl border border-[#b89024]/30 bg-white p-1.5 sm:flex-wrap dark:border-[#D4AF37]/24 dark:bg-slate-900">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap sm:min-h-0 ${
              activeTab === tab.id
                ? 'bg-[#D4AF37] text-[#070709] font-semibold'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  activeTab === tab.id ? 'text-[#070709]/80' : 'text-slate-400'
                }`}
              >
                ({formatNumber(tab.count, language)})
              </span>
            )}
          </button>
        ))}
      </div>

      <DataStateWrapper
        loading={loading}
        error={error}
        isPermissionError={isPermissionError}
        isEmpty={!data}
        onRetry={reload}
      >
        {data && (
          <div className="overflow-hidden rounded-xl border border-[#b89024]/30 bg-white dark:border-[#D4AF37]/24 dark:bg-slate-900">
            {/* Tab 1: Visitor Devices */}
            {activeTab === 'devices' && (
              data.devices.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">{t.common.emptyTitle}</p>
              ) : (
                <>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-start text-xs">
                      <thead className="border-b border-[#b89024]/30 bg-slate-50/80 text-slate-500 dark:border-[#D4AF37]/24 dark:bg-slate-800/60 dark:text-slate-400">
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
                      <tbody className="divide-y divide-[#b89024]/18 dark:divide-[#D4AF37]/18">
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
                                  disabled
                                  title={t.visitorProtection.cardBanUnavailableNotice}
                                  className="cursor-not-allowed rounded-md border border-[#b89024]/30 bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-400 dark:border-[#D4AF37]/24 dark:bg-slate-800 dark:text-slate-500"
                                >
                                  {t.visitorProtection.cardBanUnavailable}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setBanModalDevice(dev)}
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

                  <div className="divide-y divide-[#b89024]/25 md:hidden dark:divide-[#D4AF37]/18">
                    {data.devices.map((dev) => (
                      <div key={dev.id} className="space-y-3 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="break-all font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {dev.deviceFingerprint}
                            </div>
                            <div className="text-xs text-slate-500">
                              {dev.deviceLabel} · <span className="font-mono">{dev.ipMasked}</span>
                            </div>
                          </div>
                          <StatusTag label={t.statuses.risk[dev.riskLevel]} tone={getRiskTone(dev.riskLevel)} />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          <StatusTag label={t.statuses.device[dev.status]} tone={getDeviceStatusTone(dev.status)} />
                          <span>
                            {t.visitorProtection.totalScans}: {formatNumber(dev.totalScans, language)}
                          </span>
                          <span>·</span>
                          <span>
                            {t.visitorProtection.reportsCount}: {formatNumber(dev.reportsCount, language)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          {t.visitorProtection.lastSeen}: {formatDateTime(dev.lastSeenAt, language)}
                        </div>
                        <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                          <button
                            type="button"
                            disabled
                            title={t.visitorProtection.cardBanUnavailableNotice}
                            className="min-h-[44px] w-full cursor-not-allowed rounded-lg border border-[#b89024]/30 bg-slate-100 px-3 py-2 text-xs font-medium text-slate-400 sm:w-auto dark:border-[#D4AF37]/24 dark:bg-slate-800 dark:text-slate-500"
                          >
                            {t.visitorProtection.cardBanUnavailable}
                          </button>
                          <button
                            type="button"
                            onClick={() => setBanModalDevice(dev)}
                            className="min-h-[44px] w-full rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700 sm:w-auto"
                          >
                            {t.visitorProtection.applyGlobalBan}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )
            )}

            {/* Tab 2: Ban Registry */}
            {activeTab === 'bans' && (
              data.bans.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">{t.common.emptyTitle}</p>
              ) : (
                <div className="divide-y divide-[#b89024]/18 dark:divide-[#D4AF37]/18">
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
                              : `${t.visitorProtection.cardScope}: ${ban.cardSerialNumber ?? '—'}`}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {language === 'ar' ? ban.reasonAr : ban.reasonEn}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5 text-xs shrink-0">
                        <StatusTag
                          label={ban.isActive ? t.statuses.user.active : t.statuses.activation.revoked}
                          tone={ban.isActive ? 'danger' : 'neutral'}
                        />
                        {ban.scope === 'global' && ban.isActive && (
                          <button
                            type="button"
                            onClick={() => setConfirmLiftBan(ban)}
                            className="min-h-[44px] rounded-lg border border-[#b89024]/30 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:min-h-0 dark:border-[#D4AF37]/28 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            {t.visitorProtection.liftGlobalBan}
                          </button>
                        )}
                        <span className="tabular-nums text-slate-400">
                          {formatDateTime(ban.createdAt, language)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}

            {/* Tab 3: Owner Reports */}
            {activeTab === 'reports' && (
              data.reports.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">{t.common.emptyTitle}</p>
              ) : (
                <div className="divide-y divide-[#b89024]/18 dark:divide-[#D4AF37]/18">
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

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <StatusTag
                          label={t.statuses.report[rep.status]}
                          tone={getReportStatusTone(rep.status)}
                        />
                        {(rep.status === 'new' || rep.status === 'under_review') && (
                          <div className="flex w-full flex-wrap gap-2.5 sm:w-auto">
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmReportAction({ report: rep, status: 'resolved' })
                              }
                              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 sm:min-h-0 sm:flex-initial"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>{t.visitorProtection.markResolved}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmReportAction({ report: rep, status: 'dismissed' })
                              }
                              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg border border-[#b89024]/30 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:flex-initial dark:border-[#D4AF37]/28 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              <X className="h-3.5 w-3.5" />
                              <span>{t.visitorProtection.dismissReport}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}

            {/* Tab 4: Unblock Requests */}
            {activeTab === 'unblockRequests' && (
              data.unblockRequests.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">{t.common.emptyTitle}</p>
              ) : (
                <div className="divide-y divide-[#b89024]/18 dark:divide-[#D4AF37]/18">
                  {data.unblockRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <Unlock className="h-3.5 w-3.5 text-[#9f7b16] dark:text-[#E2C15A]" />
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {req.deviceFingerprint}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600 dark:text-slate-300">
                            {req.banScope === 'global'
                              ? t.visitorProtection.globalScope
                              : `${t.visitorProtection.cardScope}: ${req.cardSerialNumber ?? '—'}`}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {language === 'ar' ? req.requesterNoteAr : req.requesterNoteEn}
                        </p>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          {formatDateTime(req.submittedAt, language)}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <StatusTag
                          label={t.statuses.unblock[req.status]}
                          tone={getUnblockStatusTone(req.status)}
                        />
                        {req.status === 'pending' && (
                          <div className="flex w-full flex-wrap gap-2.5 sm:w-auto">
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmUnblockAction({ req, decision: 'approved' })
                              }
                              className="min-h-[44px] flex-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 sm:min-h-0 sm:flex-initial"
                            >
                              {t.visitorProtection.approveUnblock}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmUnblockAction({ req, decision: 'rejected' })
                              }
                              className="min-h-[44px] flex-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 sm:min-h-0 sm:flex-initial"
                            >
                              {t.visitorProtection.rejectUnblock}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}

            {/* Tab 5: Admin Decisions from admin_audit_logs */}
            {activeTab === 'decisions' && (
              data.decisions.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">{t.common.emptyTitle}</p>
              ) : (
                <div className="divide-y divide-[#b89024]/18 dark:divide-[#D4AF37]/18">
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
                          <span className="font-mono text-[#9f7b16] dark:text-[#E2C15A]">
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
              )
            )}
          </div>
        )}
      </DataStateWrapper>

      {/* Apply Global Ban Modal */}
      <Modal
        open={Boolean(banModalDevice)}
        onClose={() => setBanModalDevice(null)}
        title={t.visitorProtection.applyGlobalBan}
        subtitle={banModalDevice?.deviceFingerprint}
      >
        <form onSubmit={handleApplyGlobalBan} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
              {t.visitorProtection.banReason}
            </label>
            <textarea
              rows={3}
              required
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              className="w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-slate-900 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-col-reverse gap-2.5 border-t border-[#b89024]/30 pt-3 sm:flex-row sm:justify-end sm:gap-2 dark:border-[#D4AF37]/24">
            <button
              type="button"
              onClick={() => setBanModalDevice(null)}
              className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 px-4 py-2 font-medium text-slate-700 sm:min-h-0 sm:w-auto dark:border-[#D4AF37]/28 dark:text-slate-200"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submittingBan}
              className="min-h-[44px] w-full rounded-lg bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700 disabled:opacity-50 sm:min-h-0 sm:w-auto"
            >
              {t.common.confirm}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmLiftBan)}
        onClose={() => setConfirmLiftBan(null)}
        onConfirm={executeLiftGlobalBan}
        title={t.visitorProtection.liftGlobalBan}
        description={t.visitorProtection.confirmActionDesc}
        targetLabel={confirmLiftBan?.deviceFingerprint}
        danger={false}
      />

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
