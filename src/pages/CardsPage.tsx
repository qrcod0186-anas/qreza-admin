import React, { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Download,
  Eye,
  FileUp,
  Layers,
  Lock,
  PauseCircle,
  Plus,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { Modal } from '@/src/components/Modal';
import { Pagination } from '@/src/components/Pagination';
import { SlideOverDrawer } from '@/src/components/SlideOverDrawer';
import { StatusTag } from '@/src/components/StatusTag';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { auditLogsService, cardsService, servicesService } from '@/src/services';
import type { CardStatus, QRCard, ViewLoadMode } from '@/src/types';
import { formatDateOnly, formatDateTime, formatNumber, parseSerialNumbersText } from '@/src/utils/formatters';
import { getCardStatusTone } from '@/src/utils/statusHelpers';

interface CardsPageProps {
  loadMode: ViewLoadMode;
  resetKey: number;
}

const ALL_STATUSES: CardStatus[] = [
  'available',
  'reserved',
  'active',
  'suspended',
  'blocked',
  'retired',
];

export function CardsPage({ loadMode, resetKey }: CardsPageProps) {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();
  const { currentAdmin } = useCurrentAdmin();

  const [search, setSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<CardStatus | 'all'>('all');
  const [createdFrom, setCreatedFrom] = useState('');
  const [activatedFrom, setActivatedFrom] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [selectedCard, setSelectedCard] = useState<QRCard | null>(null);
  const [singleModalOpen, setSingleModalOpen] = useState(false);
  const [batchModalOpen, setBatchModalOpen] = useState(false);

  // Single create form
  const [newSerial, setNewSerial] = useState('');
  const [newServiceId, setNewServiceId] = useState('srv_vehicle');
  const [newInitialStatus, setNewInitialStatus] = useState<'available' | 'reserved'>('available');
  const [newNotes, setNewNotes] = useState('');

  // Batch create form
  const [batchCode, setBatchCode] = useState('BATCH-26-D4');
  const [batchServiceId, setBatchServiceId] = useState('srv_vehicle');
  const [batchInitialStatus, setBatchInitialStatus] = useState<'available' | 'reserved'>('available');
  const [batchSerialText, setBatchSerialText] = useState('');

  // Confirm status dialog
  const [pendingStatusAction, setPendingStatusAction] = useState<{
    card: QRCard;
    nextStatus: CardStatus;
  } | null>(null);

  const { data: servicesData } = useAsyncData(() => servicesService.listServices(), [resetKey]);
  const servicesList = servicesData ?? [];

  const { data: cards, loading, error, reload } = useAsyncData(
    () =>
      cardsService.listCards({
        search,
        serviceId: serviceFilter,
        status: statusFilter,
        createdFrom: createdFrom || undefined,
        activatedFrom: activatedFrom || undefined,
      }),
    [search, serviceFilter, statusFilter, createdFrom, activatedFrom, resetKey],
  );

  const effectiveLoading = loadMode === 'loading' || loading;
  const effectiveError = loadMode === 'error' ? 'SIMULATED_ERROR' : error;
  const rows = cards ?? [];
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const paginatedRows = rows.slice((page - 1) * pageSize, page * pageSize);

  const parsedBatchSerials = useMemo(() => parseSerialNumbersText(batchSerialText), [batchSerialText]);

  const handleResetFilters = () => {
    setSearch('');
    setServiceFilter('all');
    setStatusFilter('all');
    setCreatedFrom('');
    setActivatedFrom('');
    setPage(1);
  };

  const handleCreateSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSerial.trim()) return;
    const res = await cardsService.createCard({
      serialNumber: newSerial,
      serviceId: newServiceId,
      initialStatus: newInitialStatus,
      notes: newNotes,
    });
    auditLogsService.appendPreviewLog({
      adminId: currentAdmin.id,
      adminName: currentAdmin.fullName,
      adminRole: currentAdmin.role,
      actionType: 'card_created',
      entityType: 'qr_card',
      entityLabel: res.data.serialNumber,
      summaryAr: `إنشاء بطاقة جديدة (${res.data.serialNumber}) في المعاينة دون توليد Token.`,
      summaryEn: `Created preview card (${res.data.serialNumber}) without client-side token issuance.`,
      metadata: { status: res.data.status, serviceId: res.data.serviceId },
    });
    setNewSerial('');
    setNewNotes('');
    setSingleModalOpen(false);
    await reload();
    pushToast({
      variant: 'success',
      title: `${t.common.demoToastPrefix} ${res.data.serialNumber}`,
      description: t.common.demoToastNotSaved,
    });
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedBatchSerials.length === 0) return;
    const res = await cardsService.createBatchCards({
      serialNumbers: parsedBatchSerials,
      serviceId: batchServiceId,
      batchCode,
      initialStatus: batchInitialStatus,
    });
    auditLogsService.appendPreviewLog({
      adminId: currentAdmin.id,
      adminName: currentAdmin.fullName,
      adminRole: currentAdmin.role,
      actionType: 'card_batch_created',
      entityType: 'batch',
      entityLabel: batchCode,
      summaryAr: `إنشاء مجموعة بطاقات تجريبية (${res.data.length}) تحت الدفعة ${batchCode}.`,
      summaryEn: `Created preview batch of ${res.data.length} cards under ${batchCode}.`,
      metadata: { count: res.data.length, serviceId: batchServiceId },
    });
    setBatchSerialText('');
    setBatchModalOpen(false);
    await reload();
    pushToast({
      variant: 'success',
      title: `${t.common.demoToastPrefix} +${res.data.length}`,
      description: t.common.demoToastNotSaved,
    });
  };

  const handleImportBatchFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setBatchSerialText((prev) => (prev ? `${prev}\n${content}` : content));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const executeStatusChange = async () => {
    if (!pendingStatusAction) return;
    const { card, nextStatus } = pendingStatusAction;
    const res = await cardsService.updateCardStatus(card.id, nextStatus);
    auditLogsService.appendPreviewLog({
      adminId: currentAdmin.id,
      adminName: currentAdmin.fullName,
      adminRole: currentAdmin.role,
      actionType: 'card_status_changed',
      entityType: 'qr_card',
      entityLabel: card.serialNumber,
      summaryAr: `تغيير حالة البطاقة ${card.serialNumber} إلى ${t.statuses.card[nextStatus]} (معاينة).`,
      summaryEn: `Changed card ${card.serialNumber} status to ${nextStatus} (preview).`,
      metadata: { from: card.status, to: nextStatus },
    });
    if (selectedCard?.id === card.id) {
      setSelectedCard(res.data);
    }
    await reload();
    pushToast({
      variant: 'info',
      title: `${t.common.demoToastPrefix} ${card.serialNumber}`,
      description: t.common.demoToastNotSaved,
    });
  };

  return (
    <div className="space-y-5">
      {/* Header + Primary Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">{t.cards.title}</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.cards.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled
            title={t.common.backendRequiredNotice}
            className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-medium text-slate-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-500"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t.cards.exportRawTokensDisabled}</span>
          </button>
          <button
            type="button"
            onClick={() => setBatchModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Layers className="h-3.5 w-3.5" />
            <span>{t.cards.createBatch}</span>
          </button>
          <button
            type="button"
            onClick={() => setSingleModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t.cards.createSingle}</span>
          </button>
        </div>
      </div>

      {/* Token Security Policy Notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
        <span>{t.cards.tokenWarning}</span>
      </div>

      {/* Filters Toolbar */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 start-3" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t.cards.searchPlaceholder}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 ps-9 pe-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        <select
          value={serviceFilter}
          onChange={(e) => {
            setServiceFilter(e.target.value);
            setPage(1);
          }}
          aria-label={t.cards.filterService}
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        >
          <option value="all">{t.cards.filterService}: {t.common.all}</option>
          {servicesList.map((srv) => (
            <option key={srv.id} value={srv.id}>
              {language === 'ar' ? srv.nameAr : srv.nameEn}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as CardStatus | 'all');
            setPage(1);
          }}
          aria-label={t.cards.filterStatus}
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        >
          <option value="all">{t.cards.filterStatus}: {t.common.all}</option>
          {ALL_STATUSES.map((st) => (
            <option key={st} value={st}>
              {t.statuses.card[st]}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-2">
          <input
            type="date"
            value={createdFrom}
            onChange={(e) => {
              setCreatedFrom(e.target.value);
              setPage(1);
            }}
            title={t.cards.createdRange}
            aria-label={t.cards.createdRange}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          {(search || serviceFilter !== 'all' || statusFilter !== 'all' || createdFrom || activatedFrom) && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {t.common.resetFilters}
            </button>
          )}
        </div>
      </div>

      {/* Data View */}
      <DataStateWrapper
        loading={effectiveLoading}
        error={effectiveError}
        isEmpty={rows.length === 0}
        onRetry={reload}
        onResetFilters={handleResetFilters}
      >
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">{t.cards.serialNumber}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.cards.service}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.common.status}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.cards.owner}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.cards.scans}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.common.createdAt}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.common.activatedAt}</th>
                  <th className="px-4 py-3 text-end font-medium">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedRows.map((card) => (
                  <tr
                    key={card.id}
                    className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                        {card.serialNumber}
                      </div>
                      {card.batchCode && (
                        <div className="font-mono text-[11px] text-slate-400">{card.batchCode}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {language === 'ar' ? card.serviceNameAr : card.serviceNameEn}
                    </td>
                    <td className="px-4 py-3">
                      <StatusTag
                        label={t.statuses.card[card.status]}
                        tone={getCardStatusTone(card.status)}
                      />
                    </td>
                    <td className="px-4 py-3">
                      {card.ownerName ? (
                        <div>
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {card.ownerName}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {card.ownerPhone}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">{t.cards.unassigned}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatNumber(card.scanCount, language)}
                    </td>
                    <td className="px-4 py-3 text-slate-500 tabular-nums dark:text-slate-400">
                      {formatDateOnly(card.createdAt, language)}
                    </td>
                    <td className="px-4 py-3 text-slate-500 tabular-nums dark:text-slate-400">
                      {formatDateOnly(card.activatedAt, language)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedCard(card)}
                          title={t.common.details}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {card.status === 'active' && (
                          <button
                            type="button"
                            onClick={() =>
                              setPendingStatusAction({ card, nextStatus: 'suspended' })
                            }
                            title={t.cards.suspendCard}
                            className="rounded-md p-1.5 text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/50"
                          >
                            <PauseCircle className="h-4 w-4" />
                          </button>
                        )}
                        {(card.status === 'suspended' || card.status === 'blocked') && (
                          <button
                            type="button"
                            onClick={() => setPendingStatusAction({ card, nextStatus: 'active' })}
                            title={t.cards.reactivateCard}
                            className="rounded-md p-1.5 text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </button>
                        )}
                        {card.status !== 'blocked' && card.status !== 'retired' && (
                          <button
                            type="button"
                            onClick={() => setPendingStatusAction({ card, nextStatus: 'blocked' })}
                            title={t.cards.blockCard}
                            className="rounded-md p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50"
                          >
                            <ShieldAlert className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Responsive Cards */}
          <div className="divide-y divide-slate-200 md:hidden dark:divide-slate-800">
            {paginatedRows.map((card) => (
              <div key={card.id} className="space-y-2.5 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {card.serialNumber}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {language === 'ar' ? card.serviceNameAr : card.serviceNameEn}
                    </div>
                  </div>
                  <StatusTag
                    label={t.statuses.card[card.status]}
                    tone={getCardStatusTone(card.status)}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span>{card.ownerName ?? t.cards.unassigned}</span>
                  <span>·</span>
                  <span className="tabular-nums">
                    {t.cards.scans}: {formatNumber(card.scanCount, language)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedCard(card)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                  >
                    {t.common.details}
                  </button>
                  {card.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => setPendingStatusAction({ card, nextStatus: 'suspended' })}
                      className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                    >
                      {t.cards.suspendCard}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={rows.length}
            onPageChange={setPage}
          />
        </div>
      </DataStateWrapper>

      {/* Card Details Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedCard)}
        onClose={() => setSelectedCard(null)}
        title={selectedCard?.serialNumber ?? ''}
        subtitle={
          selectedCard
            ? language === 'ar'
              ? selectedCard.serviceNameAr
              : selectedCard.serviceNameEn
            : undefined
        }
      >
        {selectedCard && (
          <div className="space-y-5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400">{t.common.status}</span>
              <StatusTag
                label={t.statuses.card[selectedCard.status]}
                tone={getCardStatusTone(selectedCard.status)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs dark:border-slate-800 dark:bg-slate-800/40">
              <div>
                <div className="text-slate-500 dark:text-slate-400">{t.cards.batchCode}</div>
                <div className="mt-1 font-mono font-medium text-slate-900 dark:text-slate-100">
                  {selectedCard.batchCode ?? t.common.none}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">{t.cards.scans}</div>
                <div className="mt-1 font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                  {formatNumber(selectedCard.scanCount, language)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">{t.common.createdAt}</div>
                <div className="mt-1 tabular-nums text-slate-800 dark:text-slate-200">
                  {formatDateTime(selectedCard.createdAt, language)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">{t.common.activatedAt}</div>
                <div className="mt-1 tabular-nums text-slate-800 dark:text-slate-200">
                  {formatDateTime(selectedCard.activatedAt, language)}
                </div>
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-800">
              <div className="font-semibold text-slate-900 dark:text-slate-100">{t.cards.owner}</div>
              {selectedCard.ownerName ? (
                <div className="space-y-1 text-slate-600 dark:text-slate-300">
                  <div>{selectedCard.ownerName}</div>
                  <div className="font-mono">{selectedCard.ownerPhone}</div>
                </div>
              ) : (
                <p className="text-slate-500 dark:text-slate-400">{t.cards.unassigned}</p>
              )}
            </div>

            <div className="space-y-1.5 rounded-xl border border-blue-200 bg-blue-50/60 p-4 text-xs dark:border-blue-900/60 dark:bg-blue-950/30">
              <div className="flex items-center gap-1.5 font-semibold text-blue-900 dark:text-blue-200">
                <Lock className="h-3.5 w-3.5" />
                <span>{t.cards.tokenSecurityNote}</span>
              </div>
              <p className="text-blue-800/90 dark:text-blue-300">
                {selectedCard.tokenIssuanceStatus === 'backend_pending'
                  ? t.cards.tokenBackendPending
                  : t.cards.tokenIssuedServerOnly}
              </p>
            </div>

            {selectedCard.notes && (
              <div className="space-y-1 text-xs">
                <div className="font-medium text-slate-500 dark:text-slate-400">{t.common.notes}</div>
                <p className="text-slate-800 dark:text-slate-200">{selectedCard.notes}</p>
              </div>
            )}

            <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              {selectedCard.status !== 'active' && selectedCard.status !== 'retired' && (
                <button
                  type="button"
                  onClick={() =>
                    setPendingStatusAction({ card: selectedCard, nextStatus: 'active' })
                  }
                  className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-700"
                >
                  {t.cards.reactivateCard}
                </button>
              )}
              {selectedCard.status === 'active' && (
                <button
                  type="button"
                  onClick={() =>
                    setPendingStatusAction({ card: selectedCard, nextStatus: 'suspended' })
                  }
                  className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-medium text-white hover:bg-amber-700"
                >
                  {t.cards.suspendCard}
                </button>
              )}
              {selectedCard.status !== 'blocked' && selectedCard.status !== 'retired' && (
                <button
                  type="button"
                  onClick={() =>
                    setPendingStatusAction({ card: selectedCard, nextStatus: 'blocked' })
                  }
                  className="rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700"
                >
                  {t.cards.blockCard}
                </button>
              )}
              {selectedCard.status !== 'retired' && (
                <button
                  type="button"
                  onClick={() =>
                    setPendingStatusAction({ card: selectedCard, nextStatus: 'retired' })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Ban className="h-3.5 w-3.5" />
                  <span>{t.cards.retireCard}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </SlideOverDrawer>

      {/* Single Card Create Modal */}
      <Modal
        open={singleModalOpen}
        onClose={() => setSingleModalOpen(false)}
        title={t.cards.createSingle}
        subtitle={t.cards.tokenWarning}
      >
        <form onSubmit={handleCreateSingle} className="space-y-4 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
              {t.cards.serialNumber}
            </label>
            <input
              type="text"
              required
              value={newSerial}
              onChange={(e) => setNewSerial(e.target.value)}
              placeholder="QRZ-2026-001099"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.cards.service}
              </label>
              <select
                value={newServiceId}
                onChange={(e) => setNewServiceId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {servicesList.map((srv) => (
                  <option key={srv.id} value={srv.id}>
                    {language === 'ar' ? srv.nameAr : srv.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.cards.initialStatusLabel}
              </label>
              <select
                value={newInitialStatus}
                onChange={(e) => setNewInitialStatus(e.target.value as 'available' | 'reserved')}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="available">{t.statuses.card.available}</option>
                <option value="reserved">{t.statuses.card.reserved}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
              {t.common.notes}
            </label>
            <textarea
              rows={2}
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setSingleModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700"
            >
              {t.common.create}
            </button>
          </div>
        </form>
      </Modal>

      {/* Batch Creation Modal */}
      <Modal
        open={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        title={t.cards.createBatch}
        subtitle={t.cards.tokenWarning}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleCreateBatch} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.cards.batchCodeLabel}
              </label>
              <input
                type="text"
                required
                value={batchCode}
                onChange={(e) => setBatchCode(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.cards.service}
              </label>
              <select
                value={batchServiceId}
                onChange={(e) => setBatchServiceId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {servicesList.map((srv) => (
                  <option key={srv.id} value={srv.id}>
                    {language === 'ar' ? srv.nameAr : srv.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.cards.initialStatusLabel}
              </label>
              <select
                value={batchInitialStatus}
                onChange={(e) => setBatchInitialStatus(e.target.value as 'available' | 'reserved')}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="available">{t.statuses.card.available}</option>
                <option value="reserved">{t.statuses.card.reserved}</option>
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="font-medium text-slate-700 dark:text-slate-300">
                {t.cards.batchInputLabel}
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <FileUp className="h-3.5 w-3.5" />
                <span>{t.cards.batchImportCsv}</span>
                <input
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleImportBatchFile}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              rows={5}
              required
              value={batchSerialText}
              onChange={(e) => setBatchSerialText(e.target.value)}
              placeholder={'QRZ-2026-002001\nQRZ-2026-002002\nQRZ-2026-002003'}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <div className="mt-1 text-slate-500 tabular-nums dark:text-slate-400">
              {t.cards.parsedCount}: <span className="font-semibold">{parsedBatchSerials.length}</span>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setBatchModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={parsedBatchSerials.length === 0}
              className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {t.common.create} ({parsedBatchSerials.length})
            </button>
          </div>
        </form>
      </Modal>

      {/* Sensitive Status Transition Confirmation */}
      <ConfirmDialog
        open={Boolean(pendingStatusAction)}
        onClose={() => setPendingStatusAction(null)}
        onConfirm={executeStatusChange}
        title={t.cards.confirmStatusTitle}
        description={t.cards.confirmStatusDesc}
        targetLabel={
          pendingStatusAction
            ? `${pendingStatusAction.card.serialNumber} → ${t.statuses.card[pendingStatusAction.nextStatus]}`
            : undefined
        }
        danger={
          pendingStatusAction?.nextStatus === 'blocked' ||
          pendingStatusAction?.nextStatus === 'retired'
        }
      />
    </div>
  );
}
