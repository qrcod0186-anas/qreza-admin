import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  Ban,
  CheckCircle2,
  CreditCard,
  Database,
  Eye,
  FileClock,
  History,
  Lock,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserX,
} from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { Modal } from '@/src/components/Modal';
import { Pagination } from '@/src/components/Pagination';
import { QrCodeGraphic } from '@/src/components/QrCodeGraphic';
import { SlideOverDrawer } from '@/src/components/SlideOverDrawer';
import { StatCard } from '@/src/components/StatCard';
import { StatusTag } from '@/src/components/StatusTag';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { deletedAccountsService } from '@/src/services';
import type {
  ArchiveDeletionStatus,
  CardStatus,
  DeletedAccountCardRecord,
  DeletedAccountRecord,
  ReissueDeletedCardResult,
} from '@/src/types';
import { formatDateOnly, formatDateTime, formatNumber } from '@/src/utils/formatters';
import {
  getArchiveDeletionStatusTone,
  getCardStatusTone,
} from '@/src/utils/statusHelpers';

type PageTab = 'accounts' | 'operations' | 'initialization';

const KNOWN_CARD_STATUSES = new Set<CardStatus>([
  'available',
  'reserved',
  'active',
  'suspended',
  'blocked',
  'retired',
]);

function isCardStatus(status: string): status is CardStatus {
  return KNOWN_CARD_STATUSES.has(status as CardStatus);
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatSnapshotValue(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'string' || typeof val === 'number') return String(val);
  try {
    return JSON.stringify(val);
  } catch {
    return '—';
  }
}

export function DeletedAccountsPage() {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();
  const { hasPermission } = useCurrentAdmin();

  const canManageUsers = hasPermission('users.manage');
  const canManageCards = hasPermission('cards.manage');
  const canInitializeData =
    hasPermission('admins.manage') || hasPermission('settings.manage');

  const [activeTab, setActiveTab] = useState<PageTab>('accounts');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ArchiveDeletionStatus | 'all'>('all');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [opFilter, setOpFilter] = useState<string>('all');
  const [opSearch, setOpSearch] = useState('');

  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [pendingCompleteAccount, setPendingCompleteAccount] =
    useState<DeletedAccountRecord | null>(null);

  // Reissue + Ephemeral In-Memory QR State (never persisted or rendered as text)
  const [reissueTarget, setReissueTarget] = useState<DeletedAccountCardRecord | null>(null);
  const [reissueReason, setReissueReason] = useState('');
  const [reissueCopies, setReissueCopies] = useState('1');
  const [reissueSubmitting, setReissueSubmitting] = useState(false);
  const [reissueError, setReissueError] = useState<string | null>(null);
  const [ephemeralQrResult, setEphemeralQrResult] =
    useState<ReissueDeletedCardResult | null>(null);

  // Data Initialization Form State
  const [initAck, setInitAck] = useState(false);
  const [initPhrase, setInitPhrase] = useState('');
  const [initReason, setInitReason] = useState('');
  const [initExecuting, setInitExecuting] = useState(false);

  const {
    data: directory,
    loading,
    error,
    isPermissionError,
    reload,
  } = useAsyncData(() => deletedAccountsService.getArchiveDirectory(), []);

  const {
    data: initPreview,
    loading: initPreviewLoading,
    error: initPreviewError,
    reload: reloadInitPreview,
  } = useAsyncData(
    () =>
      activeTab === 'initialization' && canInitializeData
        ? deletedAccountsService.previewDataInitialization()
        : Promise.resolve({ data: null, isDemoData: false }),
    [activeTab, canInitializeData],
  );

  const accounts = directory?.accounts ?? [];
  const allCards = directory?.cards ?? [];
  const allPrintHistory = directory?.printHistory ?? [];
  const auditLogs = directory?.auditLogs ?? [];

  const summary = directory?.summary ?? {
    deletedAccountsCount: 0,
    archivedCardsCount: 0,
    suspendedCardsCount: 0,
    reissuedCardsCount: 0,
    failedAuthDeletionsCount: 0,
  };

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (q) {
        const hit =
          acc.fullName.toLowerCase().includes(q) ||
          acc.email.toLowerCase().includes(q) ||
          acc.phone.toLowerCase().includes(q) ||
          acc.originalUserId.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (statusFilter !== 'all' && acc.archiveStatus !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [accounts, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredAccounts.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedAccounts = filteredAccounts.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  const selectedAccount = useMemo(
    () => (selectedAccountId ? accounts.find((a) => a.id === selectedAccountId) ?? null : null),
    [accounts, selectedAccountId],
  );

  const selectedAccountCards = useMemo(() => {
    if (!selectedAccount) return [];
    return allCards.filter(
      (c) =>
        c.deletedAccountId === selectedAccount.id ||
        c.originalUserId === selectedAccount.originalUserId,
    );
  }, [allCards, selectedAccount]);

  const selectedAccountPrints = useMemo(() => {
    if (!selectedAccount) return [];
    const cardIds = new Set(selectedAccountCards.map((c) => c.id));
    return allPrintHistory.filter(
      (p) =>
        p.deletedAccountId === selectedAccount.id ||
        cardIds.has(p.deletedAccountCardId),
    );
  }, [allPrintHistory, selectedAccount, selectedAccountCards]);

  // Unified Operations Timeline (audit logs + print history)
  const combinedOperations = useMemo(() => {
    const auditEntries = auditLogs.map((log) => ({
      id: `audit_${log.id}`,
      actionType: log.actionType,
      actor: log.adminName,
      target: log.entityLabel,
      summary: language === 'ar' ? log.summaryAr : log.summaryEn,
      occurredAt: log.executedAt,
      source: 'audit_log' as const,
      meta: log.metadata,
    }));

    const printEntries = allPrintHistory.map((p) => ({
      id: `print_${p.id}`,
      actionType:
        p.actionType === 'reissue_and_print'
          ? 'deleted_card_qr_reissued'
          : 'deleted_card_reprinted',
      actor: p.printedByName || p.printedByAdminId,
      target: p.serialNumber,
      summary: `${
        p.actionType === 'reissue_and_print'
          ? t.deletedAccounts.printActionReissue
          : t.deletedAccounts.printActionReprint
      } (${p.copiesCount}) — ${p.reason}`,
      occurredAt: p.createdAt,
      source: 'print_history' as const,
      meta: { result: p.result, copies_count: p.copiesCount },
    }));

    const merged = [...auditEntries, ...printEntries].sort((a, b) =>
      b.occurredAt.localeCompare(a.occurredAt),
    );

    const q = opSearch.trim().toLowerCase();
    return merged.filter((item) => {
      if (opFilter !== 'all' && item.actionType !== opFilter) {
        return false;
      }
      if (q) {
        const hit =
          item.target.toLowerCase().includes(q) ||
          item.actor.toLowerCase().includes(q) ||
          item.summary.toLowerCase().includes(q) ||
          item.actionType.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [auditLogs, allPrintHistory, language, opFilter, opSearch, t.deletedAccounts]);

  const handleCompleteAuthDeletion = async () => {
    if (!pendingCompleteAccount) return;
    try {
      await deletedAccountsService.completeAuthDeletion(pendingCompleteAccount.id);
      await reload();
      pushToast({
        variant: 'success',
        title: t.deletedAccounts.completeSuccess,
        description: pendingCompleteAccount.email || pendingCompleteAccount.originalUserId,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: t.common.operationFailed,
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const openReissueModal = (card: DeletedAccountCardRecord) => {
    setReissueTarget(card);
    setReissueReason('');
    setReissueCopies('1');
    setReissueError(null);
    setEphemeralQrResult(null);
  };

  const closeReissueModal = () => {
    setReissueTarget(null);
    setReissueReason('');
    setReissueCopies('1');
    setReissueError(null);
    // Wipe in-memory token immediately upon close
    setEphemeralQrResult(null);
  };

  const handleReissueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reissueTarget) return;

    const copiesNum = Number(reissueCopies);
    if (reissueReason.trim().length < 3) {
      setReissueError(t.deletedAccounts.reissueReasonLabel);
      return;
    }
    if (!Number.isInteger(copiesNum) || copiesNum < 1 || copiesNum > 100) {
      setReissueError(t.deletedAccounts.copiesCountLabel);
      return;
    }

    setReissueSubmitting(true);
    setReissueError(null);
    try {
      const res = await deletedAccountsService.reissueAndLogCardQr({
        deletedAccountCardId: reissueTarget.id,
        cardId: reissueTarget.cardId,
        serialNumber: reissueTarget.serialNumber,
        reason: reissueReason,
        copiesCount: copiesNum,
      });
      setEphemeralQrResult(res.data);
      await reload();
      pushToast({
        variant: 'success',
        title: t.common.savedSuccess,
        description: `${res.data.serialNumber} (${t.statuses.card.suspended})`,
      });
    } catch (err) {
      setReissueError(err instanceof Error ? err.message : t.common.operationFailed);
    } finally {
      setReissueSubmitting(false);
    }
  };

  const handleExecuteInit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!initPreview || initPreview.candidateCount === 0) return;
    if (!initAck || initPhrase.trim() !== 'INITIALIZE' || initReason.trim().length < 3) {
      return;
    }

    setInitExecuting(true);
    try {
      const res = await deletedAccountsService.executeDataInitialization({
        targetCategory: initPreview.candidateCategory,
        confirmPhrase: initPhrase.trim(),
        reason: initReason.trim(),
      });
      setInitAck(false);
      setInitPhrase('');
      setInitReason('');
      await Promise.all([reloadInitPreview(), reload()]);
      pushToast({
        variant: 'success',
        title: t.deletedAccounts.initSuccessTitle,
        description: `${res.data.deletedCount} (${formatBytes(res.data.estimatedBytesFreed)})`,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: t.common.operationFailed,
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setInitExecuting(false);
    }
  };

  const renderCardStatusBadge = (status: string) => {
    if (isCardStatus(status)) {
      return <StatusTag label={t.statuses.card[status]} tone={getCardStatusTone(status)} />;
    }
    return <StatusTag label={status || '—'} tone="neutral" />;
  };

  return (
    <>
      <div className="space-y-5 print:hidden">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">
              {t.deletedAccounts.title}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {t.deletedAccounts.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void reload();
              if (activeTab === 'initialization' && canInitializeData) {
                void reloadInitPreview();
              }
            }}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 self-stretch rounded-lg border border-[#b89024]/30 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:self-auto dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{t.common.refresh}</span>
          </button>
        </div>

        {/* Security Note */}
        <div className="flex items-start gap-2.5 rounded-xl border border-[#b89024]/30 bg-white px-4 py-3 text-xs text-slate-600 dark:border-[#D4AF37]/24 dark:bg-slate-900 dark:text-slate-300">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
          <span>{t.deletedAccounts.securityNote}</span>
        </div>

        {/* 5 KPI Summary Cards */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-5">
          <StatCard
            label={t.deletedAccounts.kpiDeletedAccounts}
            value={formatNumber(summary.deletedAccountsCount, language)}
            icon={<UserX className="h-4 w-4" />}
            className="col-span-2 lg:col-span-1"
          />
          <StatCard
            label={t.deletedAccounts.kpiArchivedCards}
            value={formatNumber(summary.archivedCardsCount, language)}
            icon={<CreditCard className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />}
          />
          <StatCard
            label={t.deletedAccounts.kpiSuspendedCards}
            value={formatNumber(summary.suspendedCardsCount, language)}
            icon={<Ban className="h-4 w-4 text-amber-600" />}
          />
          <StatCard
            label={t.deletedAccounts.kpiReissuedCards}
            value={formatNumber(summary.reissuedCardsCount, language)}
            icon={<QrCode className="h-4 w-4 text-emerald-600" />}
          />
          <StatCard
            label={t.deletedAccounts.kpiFailedAuth}
            value={formatNumber(summary.failedAuthDeletionsCount, language)}
            icon={<AlertTriangle className="h-4 w-4 text-red-600" />}
            onClick={() => {
              setActiveTab('accounts');
              setStatusFilter('auth_deletion_failed');
              setPage(1);
            }}
          />
        </div>

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#b89024]/30 bg-white p-1.5 dark:border-[#D4AF37]/24 dark:bg-slate-900">
          {(
            [
              { id: 'accounts', label: t.deletedAccounts.tabAccounts, icon: ArchiveRestore },
              { id: 'operations', label: t.deletedAccounts.tabOperations, icon: FileClock },
              { id: 'initialization', label: t.deletedAccounts.tabInitialization, icon: Database },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors sm:flex-initial ${
                  isActive
                    ? 'bg-[#D4AF37] text-[#070709] font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: Deleted Accounts Directory */}
        {activeTab === 'accounts' && (
          <>
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#b89024]/30 bg-white p-3.5 sm:grid-cols-3 sm:p-4 dark:border-[#D4AF37]/24 dark:bg-slate-900">
              <div className="relative sm:col-span-2">
                <Search className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 start-3" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder={t.deletedAccounts.searchPlaceholder}
                  className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-slate-50 py-2 ps-9 pe-3 text-xs text-slate-900 focus:border-[#D4AF37] focus:bg-white focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as ArchiveDeletionStatus | 'all');
                  setPage(1);
                }}
                aria-label={t.deletedAccounts.colArchiveStatus}
                className="min-h-[44px] rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="all">
                  {t.deletedAccounts.colArchiveStatus}: {t.common.all}
                </option>
                <option value="auth_deleted">{t.statuses.archiveDeletion.auth_deleted}</option>
                <option value="auth_deletion_failed">
                  {t.statuses.archiveDeletion.auth_deletion_failed}
                </option>
                <option value="cards_suspended">
                  {t.statuses.archiveDeletion.cards_suspended}
                </option>
                <option value="archiving">{t.statuses.archiveDeletion.archiving}</option>
                <option value="pending">{t.statuses.archiveDeletion.pending}</option>
              </select>
            </div>

            <DataStateWrapper
              loading={loading}
              error={error}
              isPermissionError={isPermissionError}
              isEmpty={filteredAccounts.length === 0}
              onRetry={reload}
              onResetFilters={() => {
                setSearch('');
                setStatusFilter('all');
                setPage(1);
              }}
            >
              <div className="overflow-hidden rounded-xl border border-[#b89024]/30 bg-white dark:border-[#D4AF37]/24 dark:bg-slate-900">
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-start text-xs">
                    <thead className="border-b border-[#b89024]/30 bg-slate-50/80 text-slate-500 dark:border-[#D4AF37]/24 dark:bg-slate-800/60 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.deletedAccounts.colUserName}
                        </th>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.deletedAccounts.colEmail}
                        </th>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.deletedAccounts.colPhone}
                        </th>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.deletedAccounts.colDeletedAt}
                        </th>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.deletedAccounts.colCardsCount}
                        </th>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.deletedAccounts.colArchiveStatus}
                        </th>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.deletedAccounts.colReason}
                        </th>
                        <th className="px-4 py-3 text-end font-medium">{t.common.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#b89024]/18 dark:divide-[#D4AF37]/18">
                      {paginatedAccounts.map((acc) => (
                        <tr
                          key={acc.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                        >
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {acc.fullName || '—'}
                            </div>
                            <div
                              className="max-w-[150px] truncate font-mono text-[11px] text-slate-400"
                              title={acc.originalUserId}
                            >
                              {acc.originalUserId}
                            </div>
                          </td>
                          <td className="px-4 py-3 break-all text-slate-800 dark:text-slate-200">
                            {acc.email || '—'}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-700 tabular-nums dark:text-slate-300">
                            {acc.phone || '—'}
                          </td>
                          <td className="px-4 py-3 text-slate-500 tabular-nums dark:text-slate-400">
                            {formatDateTime(acc.deletedAt || acc.requestedAt, language)}
                          </td>
                          <td className="px-4 py-3 font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                            {formatNumber(acc.cardsCount, language)}
                          </td>
                          <td className="px-4 py-3">
                            <StatusTag
                              label={t.statuses.archiveDeletion[acc.archiveStatus]}
                              tone={getArchiveDeletionStatusTone(acc.archiveStatus)}
                            />
                          </td>
                          <td className="max-w-[180px] truncate px-4 py-3 text-slate-600 dark:text-slate-300">
                            {acc.deletionReason || '—'}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedAccountId(acc.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#b89024]/30 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-[#D4AF37]/28 dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>{t.common.details}</span>
                              </button>
                              {acc.archiveStatus !== 'auth_deleted' && canManageUsers && (
                                <button
                                  type="button"
                                  onClick={() => setPendingCompleteAccount(acc)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-red-700"
                                >
                                  <ShieldOff className="h-3.5 w-3.5" />
                                  <span>{t.deletedAccounts.completeAuthBtn}</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="divide-y divide-[#b89024]/25 md:hidden dark:divide-[#D4AF37]/18">
                  {paginatedAccounts.map((acc) => (
                    <div key={acc.id} className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {acc.fullName || acc.originalUserId}
                          </div>
                          <div className="mt-0.5 break-all text-xs text-slate-600 dark:text-slate-300">
                            {acc.email || '—'}
                          </div>
                        </div>
                        <StatusTag
                          label={t.statuses.archiveDeletion[acc.archiveStatus]}
                          tone={getArchiveDeletionStatusTone(acc.archiveStatus)}
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2.5 text-[11px] dark:bg-slate-800/60">
                        <div>
                          <div className="text-slate-400">{t.deletedAccounts.colPhone}</div>
                          <div className="mt-0.5 font-mono text-slate-800 tabular-nums dark:text-slate-200">
                            {acc.phone || '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">{t.deletedAccounts.colCardsCount}</div>
                          <div className="mt-0.5 font-mono font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                            {formatNumber(acc.cardsCount, language)}
                          </div>
                        </div>
                        <div className="col-span-2">
                          <div className="text-slate-400">{t.deletedAccounts.colDeletedAt}</div>
                          <div className="mt-0.5 text-slate-700 tabular-nums dark:text-slate-300">
                            {formatDateTime(acc.deletedAt || acc.requestedAt, language)}
                          </div>
                        </div>
                        <div className="col-span-2">
                          <div className="text-slate-400">{t.deletedAccounts.colReason}</div>
                          <div className="mt-0.5 break-words text-slate-700 dark:text-slate-300">
                            {acc.deletionReason || '—'}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedAccountId(acc.id)}
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#D4AF37]/28 dark:text-slate-200"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>{t.common.details}</span>
                        </button>
                        {acc.archiveStatus !== 'auth_deleted' && canManageUsers && (
                          <button
                            type="button"
                            onClick={() => setPendingCompleteAccount(acc)}
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700"
                          >
                            <ShieldOff className="h-3.5 w-3.5" />
                            <span>{t.deletedAccounts.completeAuthBtn}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <Pagination
                  page={safePage}
                  totalPages={totalPages}
                  totalItems={filteredAccounts.length}
                  onPageChange={setPage}
                />
              </div>
            </DataStateWrapper>
          </>
        )}

        {/* TAB 2: Archive & Card Operations Log */}
        {activeTab === 'operations' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#b89024]/30 bg-white p-3.5 sm:grid-cols-3 sm:p-4 dark:border-[#D4AF37]/24 dark:bg-slate-900">
              <div className="relative sm:col-span-2">
                <Search className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 start-3" />
                <input
                  type="search"
                  value={opSearch}
                  onChange={(e) => setOpSearch(e.target.value)}
                  placeholder={t.common.search}
                  className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-slate-50 py-2 ps-9 pe-3 text-xs text-slate-900 focus:border-[#D4AF37] focus:bg-white focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <select
                value={opFilter}
                onChange={(e) => setOpFilter(e.target.value)}
                aria-label={t.common.actions}
                className="min-h-[44px] rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="all">{t.deletedAccounts.operationsFilterAll}</option>
                <option value="account_archived">{t.deletedAccounts.operationsActionArchive}</option>
                <option value="card_suspended_on_account_deletion">
                  {t.deletedAccounts.operationsActionSuspend}
                </option>
                <option value="deleted_card_qr_reissued">
                  {t.deletedAccounts.operationsActionReissue}
                </option>
                <option value="deleted_card_reprinted">
                  {t.deletedAccounts.operationsActionReprint}
                </option>
                <option value="auth_deletion_failed">
                  {t.deletedAccounts.operationsActionAuthFail}
                </option>
                <option value="account_deletion_completed">
                  {t.deletedAccounts.operationsActionAuthComplete}
                </option>
                <option value="data_initialization_executed">
                  {t.deletedAccounts.operationsActionDataInit}
                </option>
              </select>
            </div>

            <DataStateWrapper
              loading={loading}
              error={error}
              isPermissionError={isPermissionError}
              isEmpty={combinedOperations.length === 0}
              onRetry={reload}
              onResetFilters={() => {
                setOpFilter('all');
                setOpSearch('');
              }}
            >
              <div className="divide-y divide-[#b89024]/18 rounded-xl border border-[#b89024]/30 bg-white dark:divide-[#D4AF37]/18 dark:border-[#D4AF37]/24 dark:bg-slate-900">
                {combinedOperations.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-1.5 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-[#9f7b16] dark:text-[#E2C15A]">
                          {item.actionType}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-800 dark:text-slate-200">
                          {item.target}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500">{item.actor}</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{item.summary}</p>
                    </div>
                    <span className="shrink-0 text-[11px] text-slate-400 tabular-nums">
                      {formatDateTime(item.occurredAt, language)}
                    </span>
                  </div>
                ))}
              </div>
            </DataStateWrapper>
          </div>
        )}

        {/* TAB 3: Data Initialization (Scoped Safe Maintenance) */}
        {activeTab === 'initialization' && (
          <div className="space-y-4">
            {!canInitializeData ? (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
                <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{t.deletedAccounts.initNoPermission}</span>
              </div>
            ) : (
              <DataStateWrapper
                loading={initPreviewLoading}
                error={initPreviewError}
                isEmpty={!initPreview}
                onRetry={reloadInitPreview}
              >
                {initPreview && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-[#b89024]/30 bg-white p-4 sm:p-5 dark:border-[#D4AF37]/24 dark:bg-slate-900">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {t.deletedAccounts.initTitle}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {t.deletedAccounts.initSubtitle}
                      </p>

                      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="rounded-lg border border-[#b89024]/30 bg-slate-50/70 p-3 dark:border-[#D4AF37]/24 dark:bg-slate-800/40">
                          <div className="text-[11px] text-slate-500">
                            {t.deletedAccounts.initCandidatesLabel}
                          </div>
                          <div className="mt-1 text-lg font-bold text-slate-900 tabular-nums dark:text-slate-100">
                            {formatNumber(initPreview.candidateCount, language)}
                          </div>
                        </div>

                        <div className="rounded-lg border border-[#b89024]/30 bg-slate-50/70 p-3 dark:border-[#D4AF37]/24 dark:bg-slate-800/40">
                          <div className="text-[11px] text-slate-500">
                            {t.deletedAccounts.initEstimatedSizeLabel}
                          </div>
                          <div className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-100">
                            {formatBytes(initPreview.estimatedBytes)}
                          </div>
                        </div>

                        <div className="rounded-lg border border-[#b89024]/30 bg-slate-50/70 p-3 sm:col-span-2 dark:border-[#D4AF37]/24 dark:bg-slate-800/40">
                          <div className="text-[11px] text-slate-500">
                            {t.deletedAccounts.initCutoffLabel}
                          </div>
                          <div className="mt-1 text-xs font-medium text-slate-800 tabular-nums dark:text-slate-200">
                            {formatDateTime(initPreview.cutoffAt, language)}
                          </div>
                          <div className="mt-1 text-[11px] text-slate-500">
                            {t.deletedAccounts.initDataTypeLabel}:{' '}
                            {t.deletedAccounts.initDataTypeValue}
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
                        <div className="flex items-center gap-1.5 font-semibold text-emerald-900 dark:text-emerald-200">
                          <ShieldCheck className="h-4 w-4 shrink-0" />
                          <span>{t.deletedAccounts.initPreservedTitle}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2 font-mono text-[11px] text-emerald-800 dark:text-emerald-300">
                          {initPreview.preservedTables.map((tbl) => (
                            <span key={tbl} className="inline-flex items-center gap-1">
                              <Lock className="h-3 w-3 shrink-0" />
                              <span>{tbl}</span>
                            </span>
                          ))}
                        </div>
                      </div>

                      {initPreview.candidateCount === 0 ? (
                        <p className="mt-4 rounded-lg bg-slate-50 px-3.5 py-3 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                          {t.deletedAccounts.initNoCandidatesNote}
                        </p>
                      ) : (
                        <form onSubmit={handleExecuteInit} className="mt-5 space-y-4 text-xs">
                          <label className="flex items-start gap-2.5 text-slate-700 dark:text-slate-300">
                            <input
                              type="checkbox"
                              checked={initAck}
                              onChange={(e) => setInitAck(e.target.checked)}
                              className="mt-0.5 h-4 w-4 rounded border-slate-300"
                            />
                            <span>{t.deletedAccounts.initAckCheckbox}</span>
                          </label>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                                {t.deletedAccounts.initConfirmPhraseLabel}
                              </label>
                              <input
                                type="text"
                                dir="ltr"
                                required
                                value={initPhrase}
                                onChange={(e) => setInitPhrase(e.target.value)}
                                placeholder="INITIALIZE"
                                className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 font-mono text-slate-900 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                                {t.deletedAccounts.initReasonLabel}
                              </label>
                              <input
                                type="text"
                                required
                                value={initReason}
                                onChange={(e) => setInitReason(e.target.value)}
                                placeholder={t.deletedAccounts.initReasonPlaceholder}
                                className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-slate-900 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
                              />
                            </div>
                          </div>

                          <button
                            type="submit"
                            disabled={
                              initExecuting ||
                              !initAck ||
                              initPhrase.trim() !== 'INITIALIZE' ||
                              initReason.trim().length < 3
                            }
                            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-0"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>
                              {initExecuting ? t.common.saving : t.deletedAccounts.initExecuteBtn}
                            </span>
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                )}
              </DataStateWrapper>
            )}
          </div>
        )}

        {/* Account Archive Details Drawer */}
        <SlideOverDrawer
          open={Boolean(selectedAccount)}
          onClose={() => setSelectedAccountId(null)}
          title={selectedAccount ? selectedAccount.fullName || selectedAccount.originalUserId : ''}
          subtitle={
            selectedAccount
              ? `${selectedAccount.email || '—'} · ${selectedAccount.originalUserId}`
              : undefined
          }
        >
          {selectedAccount && (
            <div className="space-y-6 text-xs">
              {/* 1. Archived Account Metadata */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                    {t.deletedAccounts.drawerAccountSection}
                  </h4>
                  <StatusTag
                    label={t.statuses.archiveDeletion[selectedAccount.archiveStatus]}
                    tone={getArchiveDeletionStatusTone(selectedAccount.archiveStatus)}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#b89024]/30 bg-slate-50/70 p-4 sm:grid-cols-2 dark:border-[#D4AF37]/24 dark:bg-slate-800/40">
                  <div className="sm:col-span-2">
                    <div className="text-slate-500">{t.deletedAccounts.originalUserId}</div>
                    <div className="mt-1 break-all font-mono font-medium text-slate-900 dark:text-slate-100">
                      {selectedAccount.originalUserId}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">{t.deletedAccounts.colEmail}</div>
                    <div className="mt-1 break-all font-medium text-slate-900 dark:text-slate-100">
                      {selectedAccount.email || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">{t.deletedAccounts.colPhone}</div>
                    <div className="mt-1 font-mono font-medium text-slate-900 tabular-nums dark:text-slate-100">
                      {selectedAccount.phone || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">{t.deletedAccounts.requestedAt}</div>
                    <div className="mt-1 tabular-nums text-slate-800 dark:text-slate-200">
                      {formatDateTime(selectedAccount.requestedAt, language)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">{t.deletedAccounts.completedAt}</div>
                    <div className="mt-1 tabular-nums text-slate-800 dark:text-slate-200">
                      {formatDateTime(selectedAccount.deletedAt, language)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">{t.deletedAccounts.colCardsCount}</div>
                    <div className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatNumber(selectedAccount.cardsCount, language)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">{t.deletedAccounts.colReason}</div>
                    <div className="mt-1 break-words text-slate-800 dark:text-slate-200">
                      {selectedAccount.deletionReason || '—'}
                    </div>
                  </div>
                </div>

                {selectedAccount.lastError && (
                  <div className="rounded-lg border border-red-200 bg-red-50/70 px-3 py-2.5 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                    <span className="font-semibold">{t.deletedAccounts.lastErrorLabel}: </span>
                    <span className="font-mono break-all">{selectedAccount.lastError}</span>
                  </div>
                )}

                {selectedAccount.archiveStatus !== 'auth_deleted' && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 dark:border-amber-800/60 dark:bg-amber-950/30">
                    <span className="text-amber-900 dark:text-amber-200">
                      {t.deletedAccounts.reissueBlockedNotDeleted}
                    </span>
                    {canManageUsers && (
                      <button
                        type="button"
                        onClick={() => setPendingCompleteAccount(selectedAccount)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 font-medium text-white hover:bg-red-700"
                      >
                        <ShieldOff className="h-3.5 w-3.5" />
                        <span>{t.deletedAccounts.completeAuthBtn}</span>
                      </button>
                    )}
                  </div>
                )}
              </section>

              {/* 2. Archived Cards & Service / Vehicle / Ownership Snapshots */}
              <section className="space-y-3">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                  {t.deletedAccounts.drawerCardsSection} (
                  {formatNumber(selectedAccountCards.length, language)})
                </h4>

                {selectedAccountCards.length === 0 ? (
                  <p className="text-slate-500">{t.deletedAccounts.noCardsForAccount}</p>
                ) : (
                  <div className="space-y-3">
                    {selectedAccountCards.map((card) => {
                      const carProfilesRaw = Array.isArray(card.serviceSnapshot.car_vehicle_profiles)
                        ? (card.serviceSnapshot.car_vehicle_profiles as Array<Record<string, unknown>>)
                        : [];
                      const canReissueCard =
                        selectedAccount.archiveStatus === 'auth_deleted' &&
                        canManageCards &&
                        card.currentStatus === 'suspended';

                      return (
                        <div
                          key={card.id}
                          className="space-y-3 rounded-xl border border-[#b89024]/30 p-4 dark:border-[#D4AF37]/24"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div
                                dir="ltr"
                                className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100"
                              >
                                {card.serialNumber}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {language === 'ar'
                                  ? card.serviceNameAr || card.serviceNameEn || card.serviceCode || '—'
                                  : card.serviceNameEn || card.serviceNameAr || card.serviceCode || '—'}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {renderCardStatusBadge(card.currentStatus)}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5 rounded-lg bg-slate-50 p-3 text-[11px] dark:bg-slate-800/50">
                            <div>
                              <div className="text-slate-400">
                                {t.deletedAccounts.previousStatusLabel}
                              </div>
                              <div className="mt-0.5 font-mono text-slate-800 dark:text-slate-200">
                                {card.previousStatus}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-400">
                                {t.deletedAccounts.currentStatusLabel}
                              </div>
                              <div className="mt-0.5 font-mono font-semibold text-amber-700 dark:text-amber-300">
                                {card.currentStatus}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-400">
                                {t.deletedAccounts.activatedAtLabel}
                              </div>
                              <div className="mt-0.5 tabular-nums text-slate-700 dark:text-slate-300">
                                {formatDateTime(card.activatedAt, language)}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-400">
                                {t.deletedAccounts.deactivatedAtLabel}
                              </div>
                              <div className="mt-0.5 tabular-nums text-slate-700 dark:text-slate-300">
                                {formatDateTime(card.deactivatedAt, language)}
                              </div>
                            </div>
                            <div className="col-span-2">
                              <div className="text-slate-400">
                                {t.deletedAccounts.suspensionReasonLabel}
                              </div>
                              <div className="mt-0.5 break-words text-slate-800 dark:text-slate-200">
                                {card.suspensionReason || '—'}
                              </div>
                            </div>
                          </div>

                          {/* Archived Service & Car Vehicle Profile Snapshot */}
                          {carProfilesRaw.length > 0 && (
                            <div className="space-y-1.5 rounded-lg border border-[#b89024]/30 p-3 text-[11px] dark:border-[#D4AF37]/24">
                              <div className="font-semibold text-slate-800 dark:text-slate-200">
                                {t.deletedAccounts.serviceSnapshotLabel}
                              </div>
                              {carProfilesRaw.map((cp, idx) => {
                                const displayEntries = Object.entries(cp).filter(
                                  ([key]) =>
                                    key.startsWith('show_') ||
                                    key.startsWith('display_') ||
                                    key.startsWith('allow_') ||
                                    key.startsWith('is_visible'),
                                );
                                const infoEntries = Object.entries(cp).filter(
                                  ([key]) =>
                                    !key.startsWith('show_') &&
                                    !key.startsWith('display_') &&
                                    !key.startsWith('allow_') &&
                                    !key.startsWith('is_visible'),
                                );
                                return (
                                  <div key={idx} className="space-y-1.5">
                                    <div className="grid grid-cols-2 gap-1.5 text-slate-600 dark:text-slate-300">
                                      {infoEntries.map(([k, v]) => (
                                        <div key={k} className="truncate">
                                          <span className="font-mono text-slate-400">{k}: </span>
                                          <span>{formatSnapshotValue(v)}</span>
                                        </div>
                                      ))}
                                    </div>
                                    {displayEntries.length > 0 && (
                                      <div>
                                        <div className="text-slate-400">
                                          {t.deletedAccounts.carDisplayFlagsLabel}
                                        </div>
                                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 font-mono text-slate-700 dark:text-slate-300">
                                          {displayEntries.map(([k, v]) => (
                                            <span key={k}>
                                              {k}={formatSnapshotValue(v)}
                                            </span>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Ownership & Activation History Snapshot */}
                          {card.ownershipSnapshot.length > 0 && (
                            <div className="space-y-1.5 rounded-lg border border-[#b89024]/30 p-3 text-[11px] dark:border-[#D4AF37]/24">
                              <div className="font-semibold text-slate-800 dark:text-slate-200">
                                {t.deletedAccounts.ownershipHistoryLabel}
                              </div>
                              <div className="divide-y divide-[#b89024]/18 dark:divide-[#D4AF37]/18">
                                {card.ownershipSnapshot.map((own, idx) => (
                                  <div
                                    key={idx}
                                    className="flex items-center justify-between gap-2 py-1"
                                  >
                                    <span className="font-mono text-slate-700 dark:text-slate-300">
                                      {formatSnapshotValue(
                                        own.event_type ?? own.action ?? own.status,
                                      )}
                                    </span>
                                    <span className="tabular-nums text-slate-400">
                                      {formatDateTime(
                                        String(own.occurred_at ?? own.created_at ?? ''),
                                        language,
                                      )}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="text-[11px] text-slate-500 tabular-nums">
                              {t.deletedAccounts.kpiReissuedCards}: {formatNumber(card.reissuedCount, language)}
                            </div>
                            <button
                              type="button"
                              disabled={!canReissueCard}
                              title={
                                selectedAccount.archiveStatus !== 'auth_deleted'
                                  ? t.deletedAccounts.reissueBlockedNotDeleted
                                  : !canManageCards
                                    ? t.common.permissionDeniedTitle
                                    : undefined
                              }
                              onClick={() => openReissueModal(card)}
                              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-[#070709] font-semibold hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#D4AF37] dark:hover:bg-[#E2C15A]"
                            >
                              <QrCode className="h-3.5 w-3.5" />
                              <span>{t.deletedAccounts.reissueQrBtn}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* 3. Print & Reissue History for this Account */}
              <section className="space-y-2">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                  <History className="h-3.5 w-3.5 text-slate-500" />
                  <h4>
                    {t.deletedAccounts.drawerPrintSection} (
                    {formatNumber(selectedAccountPrints.length, language)})
                  </h4>
                </div>
                {selectedAccountPrints.length === 0 ? (
                  <p className="text-slate-500">{t.common.none}</p>
                ) : (
                  <div className="divide-y divide-[#b89024]/18 rounded-xl border border-[#b89024]/30 dark:divide-[#D4AF37]/18 dark:border-[#D4AF37]/24">
                    {selectedAccountPrints.map((p) => (
                      <div key={p.id} className="space-y-1 px-3.5 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {p.serialNumber} ·{' '}
                            {p.actionType === 'reissue_and_print'
                              ? t.deletedAccounts.printActionReissue
                              : t.deletedAccounts.printActionReprint}
                          </span>
                          <StatusTag
                            label={
                              p.result === 'success'
                                ? t.deletedAccounts.resultSuccess
                                : t.deletedAccounts.resultFailed
                            }
                            tone={p.result === 'success' ? 'success' : 'danger'}
                          />
                        </div>
                        <div className="text-slate-600 dark:text-slate-300">{p.reason}</div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 tabular-nums">
                          <span>
                            {t.deletedAccounts.printedByLabel}: {p.printedByName || p.printedByAdminId}{' '}
                            · {t.deletedAccounts.copiesLabel}: {p.copiesCount}
                          </span>
                          <span>{formatDateTime(p.createdAt, language)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </SlideOverDrawer>

        {/* Reissue & Ephemeral QR Modal */}
        <Modal
          open={Boolean(reissueTarget)}
          onClose={closeReissueModal}
          title={t.deletedAccounts.reissueModalTitle}
          subtitle={t.deletedAccounts.reissueModalSubtitle}
          maxWidthClass="max-w-lg"
        >
          {reissueTarget && !ephemeralQrResult && (
            <form onSubmit={handleReissueSubmit} className="space-y-4 text-xs">
              <div className="rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2.5 dark:border-[#D4AF37]/24 dark:bg-slate-800/60">
                <span className="text-slate-500">{t.cards.serialNumber}: </span>
                <span dir="ltr" className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {reissueTarget.serialNumber}
                </span>
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2.5 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{t.deletedAccounts.reissueSecurityRule}</span>
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  {t.deletedAccounts.reissueReasonLabel}
                </label>
                <textarea
                  rows={3}
                  required
                  disabled={reissueSubmitting}
                  value={reissueReason}
                  onChange={(e) => setReissueReason(e.target.value)}
                  placeholder={t.deletedAccounts.reissueReasonPlaceholder}
                  className="w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  {t.deletedAccounts.copiesCountLabel}
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  dir="ltr"
                  disabled={reissueSubmitting}
                  value={reissueCopies}
                  onChange={(e) => setReissueCopies(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 font-mono text-slate-900 tabular-nums focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              {reissueError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                  {reissueError}
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 border-t border-[#b89024]/30 pt-3 sm:flex-row sm:justify-end dark:border-[#D4AF37]/24">
                <button
                  type="button"
                  onClick={closeReissueModal}
                  className="min-h-[44px] rounded-lg border border-[#b89024]/30 px-4 py-2 font-medium text-slate-700 sm:min-h-0 dark:border-[#D4AF37]/28 dark:text-slate-200"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={reissueSubmitting || reissueReason.trim().length < 3}
                  className="min-h-[44px] rounded-lg bg-[#D4AF37] px-4 py-2 font-medium text-[#070709] font-semibold hover:bg-[#E2C15A] disabled:opacity-50 sm:min-h-0"
                >
                  {reissueSubmitting ? t.common.saving : t.deletedAccounts.reissueConfirmBtn}
                </button>
              </div>
            </form>
          )}

          {reissueTarget && ephemeralQrResult && (
            <div className="space-y-4 text-xs">
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <div className="font-semibold">{t.deletedAccounts.reissuePreviewTitle}</div>
                  <p className="mt-0.5">{t.deletedAccounts.reissuePreviewDesc}</p>
                </div>
              </div>

              <div className="flex flex-col items-center rounded-xl border border-[#b89024]/30 bg-white p-5 text-center dark:border-[#D4AF37]/28 dark:bg-slate-950">
                <QrCodeGraphic
                  payload={ephemeralQrResult.publicUrl.trim() || ephemeralQrResult.qrToken.trim()}
                  serialNumber={ephemeralQrResult.serialNumber}
                  size={168}
                />
                <div
                  dir="ltr"
                  className="mt-3 font-mono text-sm font-bold text-slate-900 dark:text-slate-100"
                >
                  {ephemeralQrResult.serialNumber}
                </div>
                <div className="mt-1.5">
                  {renderCardStatusBadge(ephemeralQrResult.cardStatus)}
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeReissueModal}
                  className="min-h-[44px] rounded-lg border border-[#b89024]/30 px-4 py-2 font-medium text-slate-700 sm:min-h-0 dark:border-[#D4AF37]/28 dark:text-slate-200"
                >
                  {t.deletedAccounts.closeAndClearBtn}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 font-medium text-[#070709] font-semibold hover:bg-slate-800 sm:min-h-0 dark:bg-[#D4AF37] dark:hover:bg-[#E2C15A]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>{t.deletedAccounts.printNowBtn}</span>
                </button>
              </div>
            </div>
          )}
        </Modal>

        <ConfirmDialog
          open={Boolean(pendingCompleteAccount)}
          onClose={() => setPendingCompleteAccount(null)}
          onConfirm={handleCompleteAuthDeletion}
          title={t.deletedAccounts.confirmCompleteTitle}
          description={t.deletedAccounts.confirmCompleteDesc}
          targetLabel={
            pendingCompleteAccount
              ? `${pendingCompleteAccount.email || pendingCompleteAccount.originalUserId}`
              : undefined
          }
          danger
        />
      </div>

      {/* Print Sheet: QR graphic + serial_number only (ZERO raw token text) */}
      {ephemeralQrResult && (
        <section className="hidden bg-white text-slate-900 print:block">
          <div className="mb-4 flex items-center justify-between border-b border-slate-300 pb-2 text-xs">
            <div className="font-bold">{t.deletedAccounts.printSheetHeader}</div>
            <div className="font-mono tabular-nums">
              {formatDateOnly(ephemeralQrResult.reissuedAt, language)} ·{' '}
              {t.deletedAccounts.copiesLabel}: {ephemeralQrResult.copiesCount}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            {Array.from({ length: ephemeralQrResult.copiesCount }).map((_, idx) => (
              <div
                key={idx}
                className="flex break-inside-avoid flex-col items-center rounded-lg border border-slate-300 bg-white p-3 text-center"
              >
                <div className="mb-1 text-[10px] font-bold tracking-wide text-slate-700">
                  QREZA · {t.statuses.card.suspended}
                </div>
                <QrCodeGraphic
                  payload={ephemeralQrResult.publicUrl.trim() || ephemeralQrResult.qrToken.trim()}
                  serialNumber={ephemeralQrResult.serialNumber}
                  size={124}
                />
                <div
                  dir="ltr"
                  className="mt-2 font-mono text-[11px] font-bold text-slate-900"
                >
                  {ephemeralQrResult.serialNumber}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
