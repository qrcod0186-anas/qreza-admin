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
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { cardsService, servicesService } from '@/src/services';
import type { CardStatus, QRCard } from '@/src/types';
import {
  formatDateOnly,
  formatDateTime,
  formatNumber,
  parseSerialNumbersText,
} from '@/src/utils/formatters';
import { getCardStatusTone } from '@/src/utils/statusHelpers';

const ALL_STATUSES: CardStatus[] = [
  'available',
  'reserved',
  'active',
  'suspended',
  'blocked',
  'retired',
];

export function CardsPage() {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();

  const [search, setSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<CardStatus | 'all'>('all');
  const [batchFilter, setBatchFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [selectedCard, setSelectedCard] = useState<QRCard | null>(null);
  const [batchModalOpen, setBatchModalOpen] = useState(false);

  const [batchCode, setBatchCode] = useState('');
  const [batchServiceId, setBatchServiceId] = useState('');
  const [batchInitialStatus, setBatchInitialStatus] = useState<'available' | 'reserved'>('available');
  const [batchSerialText, setBatchSerialText] = useState('');
  const [submittingBatch, setSubmittingBatch] = useState(false);

  const [pendingStatusAction, setPendingStatusAction] = useState<{
    card: QRCard;
    nextStatus: CardStatus;
  } | null>(null);

  const { data: servicesData } = useAsyncData(() => servicesService.listServices(), []);
  const servicesList = servicesData ?? [];

  const { data: cards, loading, error, isPermissionError, reload } = useAsyncData(
    () =>
      cardsService.listCards({
        search,
        serviceId: serviceFilter,
        status: statusFilter,
        batchCode: batchFilter,
      }),
    [search, serviceFilter, statusFilter, batchFilter],
  );

  const rows = cards ?? [];
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const paginatedRows = rows.slice((page - 1) * pageSize, page * pageSize);

  const parsedBatchSerials = useMemo(() => parseSerialNumbersText(batchSerialText), [batchSerialText]);

  const handleResetFilters = () => {
    setSearch('');
    setServiceFilter('all');
    setStatusFilter('all');
    setBatchFilter('');
    setPage(1);
  };

  const openBatchModal = () => {
    if (!batchServiceId && servicesList.length > 0) {
      setBatchServiceId(servicesList[0].id);
    }
    setBatchModalOpen(true);
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedBatchSerials.length === 0 || !batchServiceId) return;
    setSubmittingBatch(true);
    try {
      await cardsService.createBatchCards({
        serialNumbers: parsedBatchSerials,
        serviceId: batchServiceId,
        batchCode,
        initialStatus: batchInitialStatus,
      });
      setBatchSerialText('');
      setBatchCode('');
      setBatchModalOpen(false);
      await reload();
      pushToast({
        variant: 'success',
        title: t.common.savedSuccess,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: t.common.operationFailed,
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmittingBatch(false);
    }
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
    try {
      const res = await cardsService.updateCardStatus(card.id, nextStatus);
      await reload();
      if (selectedCard?.id === card.id) {
        setSelectedCard(res.data ?? { ...card, status: nextStatus });
      }
      pushToast({
        variant: 'success',
        title: t.common.savedSuccess,
        description: `${card.serialNumber} → ${t.statuses.card[nextStatus]}`,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: t.common.operationFailed,
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Header + Primary Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">{t.cards.title}</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.cards.subtitle}</p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center shrink-0">
          <button
            type="button"
            disabled
            title={t.common.backendRequiredNotice}
            className="inline-flex min-h-[44px] w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-medium text-slate-400 sm:min-h-0 sm:w-auto dark:border-slate-800 dark:bg-slate-900 dark:text-slate-500"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t.cards.exportRawTokensDisabled}</span>
          </button>
          <button
            type="button"
            onClick={openBatchModal}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 sm:min-h-0 sm:w-auto"
          >
            <Layers className="h-3.5 w-3.5" />
            <span>{t.cards.createBatch}</span>
          </button>
        </div>
      </div>

      {/* Token Security Policy Notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
        <span>{t.cards.tokenWarning}</span>
      </div>

      {/* Filters Toolbar */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:grid-cols-2 sm:p-4 lg:grid-cols-5 dark:border-slate-800 dark:bg-slate-900">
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
            className="min-h-[44px] w-full rounded-lg border border-slate-200 bg-slate-50 py-2 ps-9 pe-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none sm:min-h-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        <select
          value={serviceFilter}
          onChange={(e) => {
            setServiceFilter(e.target.value);
            setPage(1);
          }}
          aria-label={t.cards.filterService}
          className="min-h-[44px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none sm:min-h-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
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
          className="min-h-[44px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none sm:min-h-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        >
          <option value="all">{t.cards.filterStatus}: {t.common.all}</option>
          {ALL_STATUSES.map((st) => (
            <option key={st} value={st}>
              {t.statuses.card[st]}
            </option>
          ))}
        </select>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="text"
            value={batchFilter}
            onChange={(e) => {
              setBatchFilter(e.target.value);
              setPage(1);
            }}
            placeholder={t.cards.filterBatchPlaceholder}
            className="min-h-[44px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none sm:min-h-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          {(search || serviceFilter !== 'all' || statusFilter !== 'all' || batchFilter) && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="min-h-[44px] rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap sm:min-h-0 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {t.common.resetFilters}
            </button>
          )}
        </div>
      </div>

      {/* Data View */}
      <DataStateWrapper
        loading={loading}
        error={error}
        isPermissionError={isPermissionError}
        isEmpty={rows.length === 0}
        onRetry={reload}
        onResetFilters={handleResetFilters}
      >
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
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
                          {card.ownerPhone && (
                            <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                              {card.ownerPhone}
                            </div>
                          )}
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

          <div className="divide-y divide-slate-200 md:hidden dark:divide-slate-800">
            {paginatedRows.map((card) => (
              <div key={card.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="break-all font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {card.serialNumber}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {language === 'ar' ? card.serviceNameAr : card.serviceNameEn}
                      {card.batchCode ? ` · ${card.batchCode}` : ''}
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
                  <span>·</span>
                  <span className="tabular-nums">{formatDateOnly(card.createdAt, language)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedCard(card)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>{t.common.details}</span>
                  </button>
                  {card.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => setPendingStatusAction({ card, nextStatus: 'suspended' })}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
                    >
                      <PauseCircle className="h-3.5 w-3.5" />
                      <span>{t.cards.suspendCard}</span>
                    </button>
                  )}
                  {(card.status === 'suspended' || card.status === 'blocked') && (
                    <button
                      type="button"
                      onClick={() => setPendingStatusAction({ card, nextStatus: 'active' })}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{t.cards.reactivateCard}</span>
                    </button>
                  )}
                  {card.status !== 'blocked' && card.status !== 'retired' && (
                    <button
                      type="button"
                      onClick={() => setPendingStatusAction({ card, nextStatus: 'blocked' })}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50/70 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      <span>{t.cards.blockCard}</span>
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

            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-800/40">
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
                  {selectedCard.ownerPhone && <div className="font-mono">{selectedCard.ownerPhone}</div>}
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

            <div className="flex flex-wrap gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
              {selectedCard.status !== 'active' && selectedCard.status !== 'retired' && (
                <button
                  type="button"
                  onClick={() =>
                    setPendingStatusAction({ card: selectedCard, nextStatus: 'active' })
                  }
                  className="min-h-[44px] flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-700 sm:min-h-0 sm:flex-initial"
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
                  className="min-h-[44px] flex-1 rounded-lg bg-amber-600 px-3 py-2 text-xs font-medium text-white hover:bg-amber-700 sm:min-h-0 sm:flex-initial"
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
                  className="min-h-[44px] flex-1 rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700 sm:min-h-0 sm:flex-initial"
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
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:flex-initial dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Ban className="h-3.5 w-3.5" />
                  <span>{t.cards.retireCard}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </SlideOverDrawer>

      {/* Batch Creation Modal (via admin_create_card_batch) */}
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
                placeholder="BATCH-2026-01"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.cards.service}
              </label>
              <select
                required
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
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label className="font-medium text-slate-700 dark:text-slate-300">
                {t.cards.batchInputLabel}
              </label>
              <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 sm:min-h-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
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
              placeholder={'QRZ-2026-002001\nQRZ-2026-002002'}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <div className="mt-1 text-slate-500 tabular-nums dark:text-slate-400">
              {t.cards.parsedCount}: <span className="font-semibold">{parsedBatchSerials.length}</span>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2.5 border-t border-slate-200 pt-3 sm:flex-row sm:justify-end sm:gap-2 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setBatchModalOpen(false)}
              className="min-h-[44px] w-full rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-700 sm:min-h-0 sm:w-auto dark:border-slate-700 dark:text-slate-200"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={parsedBatchSerials.length === 0 || submittingBatch || !batchServiceId}
              className="min-h-[44px] w-full rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50 sm:min-h-0 sm:w-auto"
            >
              {t.common.create} ({parsedBatchSerials.length})
            </button>
          </div>
        </form>
      </Modal>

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
