import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  History,
  Layers,
  Loader2,
  Lock,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { Modal } from '@/src/components/Modal';
import { Pagination } from '@/src/components/Pagination';
import { QrCameraScanner } from '@/src/components/QrCameraScanner';
import { QrCodeGraphic } from '@/src/components/QrCodeGraphic';
import { StatusTag } from '@/src/components/StatusTag';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { qrRecoveryService, servicesService } from '@/src/services';
import {
  DEFAULT_BATCH_RECOVERY_STATUSES,
  KNOWN_CARD_STATUSES,
  RECOVERABLE_CARD_STATUSES,
  buildUnifiedRecoveryTimeline,
  isRecoverableCardStatus,
  toPdfExportBatch,
} from '@/src/services/qrRecoveryService';
import type {
  CardStatus,
  PlatformService,
  QrRecoveryBatch,
  QrRecoveryCardSearchItem,
  QrRecoveryHistoryEntry,
  QrScanResult,
  RecoverableCardStatus,
  RecoveredQrCard,
} from '@/src/types';
import { formatDateTime, formatNumber } from '@/src/utils/formatters';
import {
  generateCardsPdf,
  isNativePdfShareMode,
  isPdfExportError,
  validateBatchForExport,
  type PdfGenerationProgress,
} from '@/src/utils/personalCardsPdf';
import { getCardStatusTone } from '@/src/utils/statusHelpers';

type RecoveryTab = 'batches' | 'singleCard' | 'scanner' | 'history';

const BATCH_PAGE_SIZE = 50;
const HISTORY_PAGE_SIZE = 50;
const PREVIEW_PAGE_SIZE = 24;

interface EphemeralRecoverySession {
  mode: 'batch' | 'single';
  operationId: string;
  batchId: string;
  batchCode: string;
  serviceCode: string;
  serviceNameAr: string;
  serviceNameEn: string;
  reissuedCount: number;
  cards: RecoveredQrCard[];
}

function sanitizeShareErrorDetail(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/https?:\/\/|file:\/\//i.test(trimmed)) return null;
  return trimmed.length > 140 ? `${trimmed.slice(0, 140)}…` : trimmed;
}

function isKnownCardStatus(status: string): status is CardStatus {
  return (KNOWN_CARD_STATUSES as readonly string[]).includes(status);
}

export function QrRecoveryPage() {
  const { language, t } = useLanguage();
  const { hasPermission } = useCurrentAdmin();
  const { pushToast } = useToast();
  const canManageCards = hasPermission('cards.manage');

  const [activeTab, setActiveTab] = useState<RecoveryTab>('batches');

  // Services map for enrichment
  const [servicesList, setServicesList] = useState<PlatformService[]>([]);
  const serviceById = useMemo(() => {
    const map = new Map<string, PlatformService>();
    for (const srv of servicesList) {
      map.set(srv.id, srv);
    }
    return map;
  }, [servicesList]);

  useEffect(() => {
    if (!canManageCards) return;
    let active = true;
    void servicesService
      .listServices()
      .then((res) => {
        if (active) setServicesList(res.data);
      })
      .catch(() => {
        // Non-fatal: RPC rows already carry service names when available.
      });
    return () => {
      active = false;
    };
  }, [canManageCards]);

  // Ephemeral in-memory recovered result (NEVER persisted to web storage or logged).
  const [recoverySession, setRecoverySession] = useState<EphemeralRecoverySession | null>(null);
  const [previewPage, setPreviewPage] = useState(1);
  const [confirmCloseSessionOpen, setConfirmCloseSessionOpen] = useState(false);

  // PDF state (shared for the active ephemeral session)
  const isNativeShare = isNativePdfShareMode();
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [pdfProgress, setPdfProgress] = useState<PdfGenerationProgress | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  // Ensure ephemeral recovered QR tokens are cleared from component state on unmount.
  useEffect(() => {
    return () => {
      setRecoverySession(null);
    };
  }, []);

  // Batches state
  const [batches, setBatches] = useState<QrRecoveryBatch[]>([]);
  const [batchesLoading, setBatchesLoading] = useState(false);
  const [batchesLoadingMore, setBatchesLoadingMore] = useState(false);
  const [batchesError, setBatchesError] = useState<string | null>(null);
  const [batchesPermissionError, setBatchesPermissionError] = useState(false);
  const [batchesHasMore, setBatchesHasMore] = useState(false);

  // Batch recovery modal state
  const [selectedBatch, setSelectedBatch] = useState<QrRecoveryBatch | null>(null);
  const [selectedStatuses, setSelectedStatuses] = useState<RecoverableCardStatus[]>([
    ...DEFAULT_BATCH_RECOVERY_STATUSES,
  ]);
  const [batchModalStep, setBatchModalStep] = useState<'select' | 'confirm'>('select');
  const [recoveringBatch, setRecoveringBatch] = useState(false);
  const [batchModalError, setBatchModalError] = useState<string | null>(null);

  // Single card recovery state
  const [cardSearchQuery, setCardSearchQuery] = useState('');
  const [cardSearching, setCardSearching] = useState(false);
  const [cardSearchError, setCardSearchError] = useState<string | null>(null);
  const [cardSearchExecuted, setCardSearchExecuted] = useState(false);
  const [cardSearchResults, setCardSearchResults] = useState<QrRecoveryCardSearchItem[]>([]);
  const [selectedSingleCard, setSelectedSingleCard] = useState<QrRecoveryCardSearchItem | null>(null);
  const [recoveringSingleCard, setRecoveringSingleCard] = useState(false);
  const [singleCardError, setSingleCardError] = useState<string | null>(null);

  // Camera scan verification state (stores ONLY sanitized server result, never raw scanned payload)
  const [scanValidating, setScanValidating] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<QrScanResult | null>(null);
  const [scannerResetKey, setScannerResetKey] = useState(0);

  // History state
  const [historyFilterBatchId, setHistoryFilterBatchId] = useState<string>('all');
  const [historyEntries, setHistoryEntries] = useState<QrRecoveryHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyLoadingMore, setHistoryLoadingMore] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyPermissionError, setHistoryPermissionError] = useState(false);
  const [historyHasMore, setHistoryHasMore] = useState(false);

  const loadBatches = useCallback(
    async (offset = 0, append = false) => {
      if (!canManageCards) return;
      if (append) {
        setBatchesLoadingMore(true);
      } else {
        setBatchesLoading(true);
        setBatchesError(null);
        setBatchesPermissionError(false);
      }
      try {
        const res = await qrRecoveryService.listBatches({ limit: BATCH_PAGE_SIZE, offset });
        setBatches((prev) => {
          if (!append) return res.data;
          const seen = new Set(prev.map((item) => item.batchId));
          const merged = [...prev];
          for (const item of res.data) {
            if (!seen.has(item.batchId)) merged.push(item);
          }
          return merged;
        });
        setBatchesHasMore(res.data.length === BATCH_PAGE_SIZE);
      } catch (err) {
        const message = err instanceof Error ? err.message : t.common.errorDescription;
        setBatchesError(message);
        const maybePerm =
          err && typeof err === 'object' && 'isPermissionError' in err
            ? Boolean((err as { isPermissionError?: boolean }).isPermissionError)
            : false;
        setBatchesPermissionError(maybePerm);
      } finally {
        setBatchesLoading(false);
        setBatchesLoadingMore(false);
      }
    },
    [canManageCards, t.common.errorDescription],
  );

  const loadHistory = useCallback(
    async (batchIdFilter: string, offset = 0, append = false) => {
      if (!canManageCards) return;
      if (append) {
        setHistoryLoadingMore(true);
      } else {
        setHistoryLoading(true);
        setHistoryError(null);
        setHistoryPermissionError(false);
      }
      try {
        const res = await qrRecoveryService.listHistory({
          batchId: batchIdFilter === 'all' ? null : batchIdFilter,
          limit: HISTORY_PAGE_SIZE,
          offset,
        });
        setHistoryEntries((prev) => {
          if (!append) return res.data;
          const seen = new Set(prev.map((item) => item.operationId));
          const merged = [...prev];
          for (const item of res.data) {
            if (!seen.has(item.operationId)) merged.push(item);
          }
          return merged;
        });
        setHistoryHasMore(res.data.length === HISTORY_PAGE_SIZE);
      } catch (err) {
        const message = err instanceof Error ? err.message : t.common.errorDescription;
        setHistoryError(message);
        const maybePerm =
          err && typeof err === 'object' && 'isPermissionError' in err
            ? Boolean((err as { isPermissionError?: boolean }).isPermissionError)
            : false;
        setHistoryPermissionError(maybePerm);
      } finally {
        setHistoryLoading(false);
        setHistoryLoadingMore(false);
      }
    },
    [canManageCards, t.common.errorDescription],
  );

  useEffect(() => {
    if (!canManageCards) return;
    void loadBatches(0, false);
  }, [canManageCards, loadBatches]);

  useEffect(() => {
    if (!canManageCards || activeTab !== 'history') return;
    void loadHistory(historyFilterBatchId, 0, false);
  }, [activeTab, canManageCards, historyFilterBatchId, loadHistory]);

  const getServiceLabel = useCallback(
    (item: {
      serviceId?: string | null;
      serviceCode?: string;
      serviceNameAr?: string;
      serviceNameEn?: string;
    }) => {
      const fallback = item.serviceId ? serviceById.get(item.serviceId) : undefined;
      if (language === 'ar') {
        return (
          item.serviceNameAr ||
          item.serviceNameEn ||
          fallback?.nameAr ||
          fallback?.nameEn ||
          item.serviceCode ||
          fallback?.serviceCode ||
          '—'
        );
      }
      return (
        item.serviceNameEn ||
        item.serviceNameAr ||
        fallback?.nameEn ||
        fallback?.nameAr ||
        item.serviceCode ||
        fallback?.serviceCode ||
        '—'
      );
    },
    [language, serviceById],
  );

  const getStatusLabel = useCallback(
    (status: string) => {
      const normalized = status.trim().toLowerCase();
      if (isKnownCardStatus(normalized)) {
        return t.statuses.card[normalized];
      }
      return status;
    },
    [t.statuses.card],
  );

  // Batch modal status rows (shows ALL known statuses + any extra status returned by DB)
  const batchModalStatusRows = useMemo(() => {
    if (!selectedBatch) return [];
    const seen = new Set<string>();
    const rows: { status: string; count: number; recoverable: boolean }[] = [];
    for (const status of RECOVERABLE_CARD_STATUSES) {
      seen.add(status);
      rows.push({
        status,
        count: selectedBatch.statusCounts[status] ?? 0,
        recoverable: true,
      });
    }
    for (const status of KNOWN_CARD_STATUSES) {
      if (seen.has(status)) continue;
      seen.add(status);
      rows.push({
        status,
        count: selectedBatch.statusCounts[status] ?? 0,
        recoverable: isRecoverableCardStatus(status),
      });
    }
    for (const [status, count] of Object.entries(selectedBatch.statusCounts)) {
      if (seen.has(status)) continue;
      seen.add(status);
      rows.push({
        status,
        count,
        recoverable: isRecoverableCardStatus(status),
      });
    }
    return rows;
  }, [selectedBatch]);

  const selectedBatchCardTotal = useMemo(() => {
    if (!selectedBatch) return 0;
    return selectedStatuses.reduce((sum, status) => sum + (selectedBatch.statusCounts[status] ?? 0), 0);
  }, [selectedBatch, selectedStatuses]);

  const openBatchRecoveryModal = (batch: QrRecoveryBatch) => {
    setSelectedBatch(batch);
    // Strict default selection: active & reserved checked, available unchecked.
    setSelectedStatuses([...DEFAULT_BATCH_RECOVERY_STATUSES]);
    setBatchModalStep('select');
    setBatchModalError(null);
  };

  const closeBatchRecoveryModal = () => {
    if (recoveringBatch) return;
    setSelectedBatch(null);
    setBatchModalError(null);
    setBatchModalStep('select');
  };

  const toggleBatchStatus = (status: RecoverableCardStatus) => {
    setSelectedStatuses((prev) =>
      prev.includes(status) ? prev.filter((item) => item !== status) : [...prev, status],
    );
    setBatchModalError(null);
  };

  const handleConfirmBatchRecovery = async () => {
    if (!selectedBatch || recoveringBatch || selectedStatuses.length === 0) return;
    setRecoveringBatch(true);
    setBatchModalError(null);

    try {
      // Single RPC call for the selected batch & statuses (never loops per card).
      const res = await qrRecoveryService.recoverBatch(selectedBatch.batchId, selectedStatuses);
      const fallbackService = selectedBatch.serviceId
        ? serviceById.get(selectedBatch.serviceId)
        : undefined;

      setPdfError(null);
      setPdfNotice(null);
      setPdfProgress(null);
      setPreviewPage(1);
      setRecoverySession({
        mode: 'batch',
        operationId: res.data.operationId,
        batchId: res.data.batchId || selectedBatch.batchId,
        batchCode: selectedBatch.batchCode,
        serviceCode: selectedBatch.serviceCode || fallbackService?.serviceCode || '',
        serviceNameAr:
          selectedBatch.serviceNameAr || fallbackService?.nameAr || selectedBatch.serviceCode || 'QREZA',
        serviceNameEn:
          selectedBatch.serviceNameEn || fallbackService?.nameEn || selectedBatch.serviceCode || 'QREZA',
        reissuedCount: res.data.reissuedCount,
        cards: res.data.cards,
      });

      setSelectedBatch(null);
      setBatchModalStep('select');
      pushToast({
        variant: 'success',
        title: t.qrRecovery.batchModal.successTitle,
        description: `${selectedBatch.batchCode} (${formatNumber(res.data.reissuedCount, language)})`,
      });

      await loadBatches(0, false);
      if (activeTab === 'history') {
        await loadHistory(historyFilterBatchId, 0, false);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.operationFailed;
      setBatchModalError(msg);
      pushToast({ variant: 'error', title: t.common.operationFailed, description: msg });
    } finally {
      setRecoveringBatch(false);
    }
  };

  // Single card search & recovery
  const handleSearchSingleCard = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = cardSearchQuery.trim();
    if (!query || cardSearching) return;

    setCardSearching(true);
    setCardSearchError(null);
    setSingleCardError(null);
    setCardSearchExecuted(true);
    setSelectedSingleCard(null);
    try {
      const res = await qrRecoveryService.searchCardBySerial(query, serviceById);
      setCardSearchResults(res.data);
      const exactMatch = res.data.find(
        (item) => item.serialNumber.toLowerCase() === query.toLowerCase(),
      );
      if (exactMatch) {
        setSelectedSingleCard(exactMatch);
      } else if (res.data.length === 1) {
        setSelectedSingleCard(res.data[0]);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.errorDescription;
      setCardSearchError(msg);
      setCardSearchResults([]);
    } finally {
      setCardSearching(false);
    }
  };

  const handleConfirmSingleCardRecovery = async () => {
    if (!selectedSingleCard || recoveringSingleCard) return;
    if (!isRecoverableCardStatus(selectedSingleCard.status)) return;

    setRecoveringSingleCard(true);
    setSingleCardError(null);
    try {
      const res = await qrRecoveryService.recoverCard(selectedSingleCard.cardId);
      const fallbackService = selectedSingleCard.serviceId
        ? serviceById.get(selectedSingleCard.serviceId)
        : undefined;

      const recoveredCard: RecoveredQrCard = {
        cardId: res.data.cardId || selectedSingleCard.cardId,
        serialNumber: res.data.serialNumber || selectedSingleCard.serialNumber,
        status: res.data.status || selectedSingleCard.status,
        qrToken: res.data.qrToken,
        publicUrl: res.data.publicUrl,
      };

      setPdfError(null);
      setPdfNotice(null);
      setPdfProgress(null);
      setPreviewPage(1);
      setRecoverySession({
        mode: 'single',
        operationId: res.data.operationId,
        batchId: selectedSingleCard.batchId ?? '',
        batchCode: selectedSingleCard.batchCode || recoveredCard.serialNumber,
        serviceCode: selectedSingleCard.serviceCode || fallbackService?.serviceCode || '',
        serviceNameAr:
          selectedSingleCard.serviceNameAr ||
          fallbackService?.nameAr ||
          selectedSingleCard.serviceCode ||
          'QREZA',
        serviceNameEn:
          selectedSingleCard.serviceNameEn ||
          fallbackService?.nameEn ||
          selectedSingleCard.serviceCode ||
          'QREZA',
        reissuedCount: 1,
        cards: [recoveredCard],
      });

      setSelectedSingleCard(null);
      pushToast({
        variant: 'success',
        title: t.qrRecovery.singleCard.successTitle,
        description: recoveredCard.serialNumber,
      });

      if (activeTab === 'history') {
        await loadHistory(historyFilterBatchId, 0, false);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.operationFailed;
      setSingleCardError(msg);
      pushToast({ variant: 'error', title: t.common.operationFailed, description: msg });
    } finally {
      setRecoveringSingleCard(false);
    }
  };

  // Camera scan handler — never logs or persists rawQrPayload.
  const handleQrDecoded = useCallback(
    async (rawQrPayload: string) => {
      setScanValidating(true);
      setScanError(null);
      setScanResult(null);
      try {
        const res = await qrRecoveryService.scanQrCard(rawQrPayload);
        setScanResult(res.data);
      } catch (err) {
        const msg = err instanceof Error ? err.message : t.common.errorDescription;
        setScanError(msg);
      } finally {
        setScanValidating(false);
      }
    },
    [t.common.errorDescription],
  );

  const handleResetScanner = () => {
    setScanResult(null);
    setScanError(null);
    setScannerResetKey((prev) => prev + 1);
  };

  // PDF generation & delivery from ephemeral in-memory recovery session
  const pdfExportBatch = useMemo(() => {
    if (!recoverySession || recoverySession.cards.length === 0) return null;
    return toPdfExportBatch({
      batchId: recoverySession.batchId || recoverySession.operationId,
      batchCode: recoverySession.batchCode || recoverySession.cards[0].serialNumber,
      cards: recoverySession.cards,
    });
  }, [recoverySession]);

  const pdfValidation = useMemo(() => {
    if (!pdfExportBatch) return null;
    return validateBatchForExport(pdfExportBatch);
  }, [pdfExportBatch]);

  const handleExportRecoveredPdf = async () => {
    if (!recoverySession || !pdfExportBatch || generatingPdf) return;
    const validation = validateBatchForExport(pdfExportBatch);
    if (!validation.valid) {
      setPdfError(t.qrRecovery.resultPanel.pdfValidationError);
      pushToast({
        variant: 'error',
        title: t.qrRecovery.resultPanel.pdfGenericError,
        description: t.qrRecovery.resultPanel.pdfValidationError,
      });
      return;
    }

    const serviceLabel =
      language === 'ar'
        ? recoverySession.serviceNameAr || recoverySession.serviceCode || 'QREZA'
        : recoverySession.serviceNameEn || recoverySession.serviceCode || 'QREZA';

    setGeneratingPdf(true);
    setPdfError(null);
    setPdfNotice(null);
    setPdfProgress({
      processed: 0,
      total: pdfExportBatch.cards.length,
      percent: 0,
    });

    try {
      const result = await generateCardsPdf({
        batch: pdfExportBatch,
        serviceCode: recoverySession.serviceCode,
        serviceName: serviceLabel,
        language,
        onProgress: setPdfProgress,
        download: true,
      });

      if (!result.pdfGenerated) {
        throw new Error(t.qrRecovery.resultPanel.pdfGenericError);
      }

      // IMPORTANT: Never auto-clear recovered tokens here and never treat Android share sheet open as saved.
      // Admin keeps data in memory to retry PDF export/share until explicit close confirmation.
      if (result.deliveryMethod === 'native_share') {
        if (result.deliveryStatus === 'share_canceled') {
          setPdfNotice(t.qrRecovery.resultPanel.pdfShareCanceled);
          pushToast({
            variant: 'warning',
            title: t.qrRecovery.resultPanel.pdfShareCanceled,
            description: result.filename,
          });
          return;
        }
        if (result.deliveryStatus !== 'share_completed' || !result.shareCompleted) {
          setPdfError(t.qrRecovery.resultPanel.pdfShareError);
          pushToast({
            variant: 'error',
            title: t.qrRecovery.resultPanel.pdfShareError,
            description: result.filename,
          });
          return;
        }
        setPdfNotice(t.qrRecovery.resultPanel.pdfShareOpened);
        pushToast({
          variant: 'info',
          title: t.qrRecovery.resultPanel.pdfShareOpened,
          description: result.filename,
        });
        return;
      }

      if (
        result.deliveryMethod !== 'browser_download' ||
        result.deliveryStatus !== 'download_initiated' ||
        !result.downloadInitiated
      ) {
        throw new Error(t.qrRecovery.resultPanel.pdfDownloadHandoffError);
      }

      setPdfNotice(t.qrRecovery.resultPanel.pdfDownloadInitiated);
      pushToast({
        variant: 'info',
        title: t.qrRecovery.resultPanel.pdfDownloadInitiated,
        description: result.filename,
      });
    } catch (err) {
      let msg = t.qrRecovery.resultPanel.pdfGenericError;
      if (isPdfExportError(err)) {
        if (err.phase === 'share') {
          const base =
            err.nativeStage === 'cache_write'
              ? t.qrRecovery.resultPanel.pdfShareCacheError
              : t.qrRecovery.resultPanel.pdfShareError;
          const detail = sanitizeShareErrorDetail(err.message);
          msg = detail ? `${base} (${detail})` : base;
        } else if (err.phase === 'download') {
          msg = t.qrRecovery.resultPanel.pdfDownloadHandoffError;
        } else if (err.phase === 'validation') {
          msg = t.qrRecovery.resultPanel.pdfValidationError;
        } else if (err.message.trim()) {
          msg = err.message;
        }
      } else if (err instanceof Error && err.message.trim()) {
        msg = err.message;
      }

      setPdfError(msg);
      pushToast({
        variant: 'error',
        title: t.qrRecovery.resultPanel.pdfGenericError,
        description: msg,
      });
    } finally {
      setGeneratingPdf(false);
      setPdfProgress(null);
    }
  };

  const handlePrintSession = () => {
    if (!recoverySession || recoverySession.cards.length === 0) return;
    window.print();
  };

  const handleClearRecoverySession = () => {
    setRecoverySession(null);
    setPreviewPage(1);
    setPdfError(null);
    setPdfNotice(null);
    setPdfProgress(null);
    setConfirmCloseSessionOpen(false);
  };

  // Unified chronological timeline combining batch creation + recovery operations
  const unifiedHistory = useMemo(
    () =>
      buildUnifiedRecoveryTimeline(
        historyEntries,
        batches,
        historyFilterBatchId === 'all' ? null : historyFilterBatchId,
      ),
    [batches, historyEntries, historyFilterBatchId],
  );

  const getOperationTypeLabel = (entry: QrRecoveryHistoryEntry): string => {
    if (entry.isOriginalBatchCreation) return t.qrRecovery.history.originalCreationLabel;
    const lower = entry.operationType.toLowerCase();
    if (lower.includes('batch_creat') || lower === 'created' || lower === 'original_batch') {
      return t.qrRecovery.history.originalCreationLabel;
    }
    if (lower.includes('batch')) return t.qrRecovery.history.batchRecoveryLabel;
    if (lower.includes('card') || lower.includes('single')) {
      return t.qrRecovery.history.cardRecoveryLabel;
    }
    return entry.operationType;
  };

  const previewCards = recoverySession?.cards ?? [];
  const previewTotalPages = Math.max(1, Math.ceil(previewCards.length / PREVIEW_PAGE_SIZE));
  const paginatedPreviewCards = previewCards.slice(
    (previewPage - 1) * PREVIEW_PAGE_SIZE,
    previewPage * PREVIEW_PAGE_SIZE,
  );

  if (!canManageCards) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-red-300/60 bg-white px-6 py-12 text-center dark:border-red-900/60 dark:bg-slate-900">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-[#F5E9C6]">
          {t.qrRecovery.accessDeniedTitle}
        </h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          {t.qrRecovery.accessDeniedDesc}
        </p>
      </div>
    );
  }

  return (
    <>
      <div className={recoverySession ? 'space-y-5 print:hidden' : 'space-y-5'}>
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">
              {t.qrRecovery.title}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {t.qrRecovery.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (activeTab === 'batches') void loadBatches(0, false);
              if (activeTab === 'history') {
                void loadBatches(0, false);
                void loadHistory(historyFilterBatchId, 0, false);
              }
            }}
            disabled={activeTab === 'singleCard' || activeTab === 'scanner' || batchesLoading || historyLoading}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${(batchesLoading || historyLoading) ? 'animate-spin' : ''}`} />
            <span>{t.common.refresh}</span>
          </button>
        </div>

        {/* Security Notice */}
        <div className="flex items-start gap-2.5 rounded-xl border border-[#b89024]/30 bg-white px-4 py-3 text-xs text-slate-600 dark:border-[#D4AF37]/24 dark:bg-slate-900 dark:text-slate-300">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
          <span>{t.qrRecovery.securityNotice}</span>
        </div>

        {/* Ephemeral Recovered Result & PDF Export Panel */}
        {recoverySession && (
          <section className="space-y-4 rounded-xl border border-emerald-300/70 bg-white p-4 shadow-sm sm:p-5 dark:border-emerald-800/70 dark:bg-slate-900">
            <div className="flex flex-col gap-3 border-b border-[#b89024]/30 pb-4 sm:flex-row sm:items-start sm:justify-between dark:border-[#D4AF37]/24">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 dark:text-[#F5E9C6]">
                    {t.qrRecovery.resultPanel.title}
                  </h3>
                  <p dir="ltr" className="mt-0.5 break-all font-mono text-xs text-slate-500 dark:text-slate-400">
                    {recoverySession.batchCode || recoverySession.operationId}
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <button
                  type="button"
                  onClick={() => void handleExportRecoveredPdf()}
                  disabled={generatingPdf || !pdfValidation?.valid}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#070709] transition-colors hover:bg-[#E2C15A] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0"
                >
                  {generatingPdf ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {generatingPdf
                      ? t.qrRecovery.resultPanel.generatingPdf
                      : pdfError || pdfNotice
                        ? isNativeShare
                          ? t.qrRecovery.resultPanel.retrySharePdf
                          : t.qrRecovery.resultPanel.retryDownloadPdf
                        : isNativeShare
                          ? t.qrRecovery.resultPanel.sharePdf
                          : t.qrRecovery.resultPanel.downloadPdf}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintSession}
                  disabled={generatingPdf || previewCards.length === 0}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:min-h-0 dark:border-[#D4AF37]/28 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>{t.qrRecovery.resultPanel.printButton}</span>
                </button>
                <button
                  type="button"
                  disabled={generatingPdf}
                  onClick={() => setConfirmCloseSessionOpen(true)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-red-300/70 bg-red-50/70 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-100/80 disabled:opacity-50 sm:min-h-0 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>{t.qrRecovery.resultPanel.closeAndClear}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#b89024]/30 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-4 dark:border-[#D4AF37]/24 dark:bg-slate-800/40">
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  {t.qrRecovery.resultPanel.operationId}
                </div>
                <div dir="ltr" className="mt-1 break-all font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {recoverySession.operationId || '—'}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  {t.qrRecovery.resultPanel.batchCode}
                </div>
                <div dir="ltr" className="mt-1 break-all font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {recoverySession.batchCode || '—'}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  {t.qrRecovery.resultPanel.service}
                </div>
                <div className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                  {language === 'ar' ? recoverySession.serviceNameAr : recoverySession.serviceNameEn}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  {t.qrRecovery.resultPanel.reissuedCount}
                </div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatNumber(recoverySession.reissuedCount, language)}
                </div>
              </div>
            </div>

            {generatingPdf && pdfProgress && (
              <div className="space-y-2 rounded-lg border border-[#b89024]/35 bg-[#fbf6e6] px-3.5 py-3 text-xs dark:border-[#D4AF37]/30 dark:bg-[#161309]">
                <div className="flex items-center justify-between gap-2 font-medium text-[#61480a] dark:text-[#F5E9C6]">
                  <span className="flex items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>{t.qrRecovery.resultPanel.pdfProgressLabel}</span>
                  </span>
                  <span className="font-mono tabular-nums">
                    {formatNumber(pdfProgress.processed, language)} /{' '}
                    {formatNumber(pdfProgress.total, language)} ({pdfProgress.percent}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#b89024]/20 dark:bg-[#D4AF37]/18">
                  <div
                    className="h-full rounded-full bg-[#D4AF37] transition-all duration-150"
                    style={{ width: `${pdfProgress.percent}%` }}
                  />
                </div>
              </div>
            )}

            {pdfNotice && !pdfError && (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                <span>{pdfNotice}</span>
              </div>
            )}

            {pdfError && (
              <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{pdfError}</span>
              </div>
            )}

            <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/60 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/25 dark:text-amber-100">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                <span>{t.qrRecovery.resultPanel.ephemeralNotice}</span>
              </div>
              {isNativeShare && (
                <div className="flex items-start gap-2 border-t border-amber-300/40 pt-2 dark:border-amber-800/40">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                  <span>{t.qrRecovery.resultPanel.shareNotice}</span>
                </div>
              )}
            </div>

            {previewCards.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                    <QrCode className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />
                    <span>{formatNumber(previewCards.length, language)}</span>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t.qrRecovery.resultPanel.noRawTokenNote}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                  {paginatedPreviewCards.map((item) => {
                    const qrPayload = item.publicUrl.trim() || item.qrToken.trim();
                    return (
                      <div
                        key={item.cardId || item.serialNumber}
                        className="flex flex-col items-center rounded-xl border border-[#b89024]/30 bg-slate-50/50 p-3 text-center dark:border-[#D4AF37]/24 dark:bg-slate-800/30"
                      >
                        <div className="rounded-lg border border-[#b89024]/30 bg-white p-2 dark:border-[#D4AF37]/28">
                          <QrCodeGraphic
                            payload={qrPayload}
                            serialNumber={item.serialNumber}
                            size={120}
                          />
                        </div>
                        <div
                          dir="ltr"
                          className="mt-2.5 break-all font-mono text-[11px] font-semibold text-slate-900 tabular-nums dark:text-slate-100"
                        >
                          {item.serialNumber}
                        </div>
                        <div className="mt-1.5">
                          <StatusTag
                            label={getStatusLabel(item.status)}
                            tone={getCardStatusTone(item.status)}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {previewTotalPages > 1 && (
                  <Pagination
                    page={previewPage}
                    totalPages={previewTotalPages}
                    totalItems={previewCards.length}
                    onPageChange={setPreviewPage}
                  />
                )}
              </div>
            )}
          </section>
        )}

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-2 rounded-xl border border-[#b89024]/30 bg-white p-2 dark:border-[#D4AF37]/24 dark:bg-slate-900">
          {(
            [
              { id: 'batches', label: t.qrRecovery.tabs.batches, icon: Layers },
              { id: 'singleCard', label: t.qrRecovery.tabs.singleCard, icon: QrCode },
              { id: 'scanner', label: t.qrRecovery.tabs.scanner, icon: Camera },
              { id: 'history', label: t.qrRecovery.tabs.history, icon: History },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:min-h-0 sm:flex-none ${
                  active
                    ? 'bg-[#D4AF37] text-[#070709]'
                    : 'text-slate-600 hover:bg-[#D4AF37]/10 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#D4AF37]/12 dark:hover:text-[#F5E9C6]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab 1: Batches & Recovery */}
        {activeTab === 'batches' && (
          <div className="space-y-4">
            <div className="flex flex-col gap-1">
              <h3 className="text-base font-bold text-slate-900 dark:text-[#F5E9C6]">
                {t.qrRecovery.batches.title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.qrRecovery.batches.subtitle}
              </p>
            </div>

            <DataStateWrapper
              loading={batchesLoading}
              error={batchesError}
              isPermissionError={batchesPermissionError}
              isEmpty={batches.length === 0}
              onRetry={() => void loadBatches(0, false)}
            >
              <div className="overflow-hidden rounded-xl border border-[#b89024]/30 bg-white dark:border-[#D4AF37]/24 dark:bg-slate-900">
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-start text-xs">
                    <thead className="border-b border-[#b89024]/30 bg-slate-50/80 text-slate-500 dark:border-[#D4AF37]/24 dark:bg-slate-800/60 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.qrRecovery.batches.createdAt}
                        </th>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.qrRecovery.batches.batchCode}
                        </th>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.qrRecovery.batches.service}
                        </th>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.qrRecovery.batches.actualCount}
                        </th>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.qrRecovery.batches.statusDistribution}
                        </th>
                        <th className="px-4 py-3 text-end font-medium">{t.common.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#b89024]/18 dark:divide-[#D4AF37]/18">
                      {batches.map((batch) => {
                        const statusEntries = Object.entries(batch.statusCounts).filter(
                          ([, count]) => count > 0,
                        );
                        const hasMismatch = batch.actualCardCount !== batch.totalCards;
                        return (
                          <tr
                            key={batch.batchId}
                            className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="px-4 py-3 whitespace-nowrap text-slate-600 tabular-nums dark:text-slate-300">
                              {formatDateTime(batch.createdAt, language)}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                dir="ltr"
                                className="font-mono font-semibold text-slate-900 dark:text-slate-100"
                              >
                                {batch.batchCode || batch.batchId}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                              {getServiceLabel(batch)}
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                {formatNumber(batch.actualCardCount, language)}
                              </div>
                              {hasMismatch && (
                                <div
                                  className="mt-0.5 text-[10px] text-amber-700 dark:text-amber-300"
                                  title={t.qrRecovery.batches.countMismatchNote}
                                >
                                  {t.qrRecovery.batches.recordedTotal}:{' '}
                                  {formatNumber(batch.totalCards, language)}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1.5">
                                {statusEntries.length > 0 ? (
                                  statusEntries.map(([status, count]) => (
                                    <StatusTag
                                      key={status}
                                      label={`${getStatusLabel(status)}: ${formatNumber(count, language)}`}
                                      tone={
                                        isKnownCardStatus(status)
                                          ? getCardStatusTone(status)
                                          : 'neutral'
                                      }
                                    />
                                  ))
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setHistoryFilterBatchId(batch.batchId);
                                    setActiveTab('history');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#b89024]/30 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#D4AF37]/28 dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  <History className="h-3.5 w-3.5" />
                                  <span>{t.qrRecovery.batches.filterHistoryButton}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openBatchRecoveryModal(batch)}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1.5 text-[11px] font-semibold text-[#070709] hover:bg-[#E2C15A]"
                                >
                                  <RefreshCw className="h-3.5 w-3.5" />
                                  <span>{t.qrRecovery.batches.recoverButton}</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="divide-y divide-[#b89024]/25 md:hidden dark:divide-[#D4AF37]/18">
                  {batches.map((batch) => {
                    const statusEntries = Object.entries(batch.statusCounts).filter(
                      ([, count]) => count > 0,
                    );
                    const hasMismatch = batch.actualCardCount !== batch.totalCards;
                    return (
                      <div key={batch.batchId} className="space-y-3 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div
                              dir="ltr"
                              className="break-all font-mono text-sm font-semibold text-slate-900 dark:text-slate-100"
                            >
                              {batch.batchCode || batch.batchId}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {getServiceLabel(batch)} · {formatDateTime(batch.createdAt, language)}
                            </div>
                          </div>
                          <div className="shrink-0 text-end">
                            <div className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-[#F5E9C6]">
                              {formatNumber(batch.actualCardCount, language)}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              {t.qrRecovery.batches.actualCount}
                            </div>
                          </div>
                        </div>

                        {hasMismatch && (
                          <div className="text-[11px] text-amber-700 dark:text-amber-300">
                            {t.qrRecovery.batches.countMismatchNote} (
                            {t.qrRecovery.batches.recordedTotal}:{' '}
                            {formatNumber(batch.totalCards, language)})
                          </div>
                        )}

                        <div className="flex flex-wrap gap-1.5">
                          {statusEntries.map(([status, count]) => (
                            <StatusTag
                              key={status}
                              label={`${getStatusLabel(status)}: ${formatNumber(count, language)}`}
                              tone={
                                isKnownCardStatus(status) ? getCardStatusTone(status) : 'neutral'
                              }
                            />
                          ))}
                        </div>

                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => openBatchRecoveryModal(batch)}
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-2 text-xs font-semibold text-[#070709] hover:bg-[#E2C15A]"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>{t.qrRecovery.batches.recoverButton}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setHistoryFilterBatchId(batch.batchId);
                              setActiveTab('history');
                            }}
                            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-3 py-2 text-xs font-medium text-slate-700 dark:border-[#D4AF37]/28 dark:text-slate-200"
                          >
                            <History className="h-3.5 w-3.5" />
                            <span>{t.qrRecovery.batches.filterHistoryButton}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {batchesHasMore && (
                  <div className="border-t border-[#b89024]/25 p-3 text-center dark:border-[#D4AF37]/20">
                    <button
                      type="button"
                      disabled={batchesLoadingMore}
                      onClick={() => void loadBatches(batches.length, true)}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-[#D4AF37]/28 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {batchesLoadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>{t.qrRecovery.batches.loadMore}</span>
                    </button>
                  </div>
                )}
              </div>
            </DataStateWrapper>
          </div>
        )}

        {/* Tab 2: Single Card Recovery */}
        {activeTab === 'singleCard' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#b89024]/30 bg-white p-4 sm:p-5 dark:border-[#D4AF37]/24 dark:bg-slate-900">
              <h3 className="text-base font-bold text-slate-900 dark:text-[#F5E9C6]">
                {t.qrRecovery.singleCard.title}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t.qrRecovery.singleCard.subtitle}
              </p>

              <form onSubmit={(e) => void handleSearchSingleCard(e)} className="mt-4 flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 start-3" />
                  <input
                    type="search"
                    dir="ltr"
                    value={cardSearchQuery}
                    onChange={(e) => setCardSearchQuery(e.target.value)}
                    placeholder={t.qrRecovery.singleCard.searchPlaceholder}
                    className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-slate-50 py-2 ps-9 pe-3 font-mono text-xs text-slate-900 focus:border-[#D4AF37] focus:bg-white focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <button
                  type="submit"
                  disabled={cardSearching || !cardSearchQuery.trim()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#070709] hover:bg-[#E2C15A] disabled:opacity-50 sm:min-h-0"
                >
                  {cardSearching ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {cardSearching
                      ? t.qrRecovery.singleCard.searching
                      : t.qrRecovery.singleCard.searchButton}
                  </span>
                </button>
              </form>

              {cardSearchError && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{cardSearchError}</span>
                </div>
              )}

              {cardSearchExecuted && !cardSearching && !cardSearchError && cardSearchResults.length === 0 && (
                <div className="mt-4 rounded-lg border border-[#b89024]/25 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500 dark:border-[#D4AF37]/20 dark:bg-slate-800/40 dark:text-slate-400">
                  {t.qrRecovery.singleCard.noResults}
                </div>
              )}

              {cardSearchResults.length > 0 && !selectedSingleCard && (
                <div className="mt-4 space-y-2">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t.qrRecovery.singleCard.selectCardHint}
                  </p>
                  <div className="divide-y divide-[#b89024]/20 overflow-hidden rounded-lg border border-[#b89024]/30 dark:divide-[#D4AF37]/18 dark:border-[#D4AF37]/24">
                    {cardSearchResults.map((item) => (
                      <button
                        key={item.cardId}
                        type="button"
                        onClick={() => {
                          setSelectedSingleCard(item);
                          setSingleCardError(null);
                        }}
                        className="flex w-full items-center justify-between gap-3 bg-white px-4 py-3 text-start text-xs transition-colors hover:bg-[#D4AF37]/8 dark:bg-slate-900 dark:hover:bg-[#D4AF37]/10"
                      >
                        <div className="min-w-0">
                          <div dir="ltr" className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {item.serialNumber}
                          </div>
                          <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                            {getServiceLabel(item)}
                            {item.batchCode ? ` · ${item.batchCode}` : ''}
                          </div>
                        </div>
                        <StatusTag
                          label={getStatusLabel(item.status)}
                          tone={getCardStatusTone(item.status)}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Selected single card details & confirmation */}
              {selectedSingleCard && (
                <div className="mt-4 space-y-4 rounded-xl border border-[#b89024]/35 bg-slate-50/70 p-4 dark:border-[#D4AF37]/30 dark:bg-slate-800/40">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#b89024]/25 pb-3 dark:border-[#D4AF37]/20">
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {t.qrRecovery.singleCard.serialNumber}
                      </div>
                      <div
                        dir="ltr"
                        className="mt-0.5 font-mono text-base font-bold text-slate-900 dark:text-[#F5E9C6]"
                      >
                        {selectedSingleCard.serialNumber}
                      </div>
                    </div>
                    <StatusTag
                      label={getStatusLabel(selectedSingleCard.status)}
                      tone={getCardStatusTone(selectedSingleCard.status)}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {t.qrRecovery.singleCard.service}
                      </div>
                      <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                        {getServiceLabel(selectedSingleCard)}
                      </div>
                    </div>

                    {selectedSingleCard.batchCode && (
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {t.qrRecovery.singleCard.batchCode}
                        </div>
                        <div dir="ltr" className="mt-0.5 font-mono font-medium text-slate-800 dark:text-slate-200">
                          {selectedSingleCard.batchCode}
                        </div>
                      </div>
                    )}

                    {selectedSingleCard.status === 'active' && (
                      <>
                        <div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {t.qrRecovery.singleCard.activatedAt}
                          </div>
                          <div className="mt-0.5 font-medium text-slate-900 tabular-nums dark:text-slate-100">
                            {formatDateTime(selectedSingleCard.activatedAt, language)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {t.qrRecovery.singleCard.ownerName}
                          </div>
                          <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                            {selectedSingleCard.ownerName || '—'}
                          </div>
                        </div>
                      </>
                    )}

                    {selectedSingleCard.status === 'reserved' && (
                      <>
                        <div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {t.qrRecovery.singleCard.reservedBy}
                          </div>
                          <div className="mt-0.5 break-all font-mono font-medium text-slate-900 dark:text-slate-100">
                            {selectedSingleCard.reservedBy || '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {t.qrRecovery.singleCard.reservedUntil}
                          </div>
                          <div className="mt-0.5 font-medium text-slate-900 tabular-nums dark:text-slate-100">
                            {formatDateTime(selectedSingleCard.reservedUntil, language)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {t.qrRecovery.singleCard.reservationId}
                          </div>
                          <div className="mt-0.5 break-all font-mono font-medium text-slate-900 dark:text-slate-100">
                            {selectedSingleCard.reservationId || '—'}
                          </div>
                        </div>
                        {!selectedSingleCard.reservedBy &&
                          !selectedSingleCard.reservedUntil &&
                          !selectedSingleCard.reservationId && (
                            <div className="text-slate-500 sm:col-span-2 lg:col-span-3 dark:text-slate-400">
                              {t.qrRecovery.singleCard.noReservationDetails}
                            </div>
                          )}
                      </>
                    )}
                  </div>

                  {isRecoverableCardStatus(selectedSingleCard.status) ? (
                    <div className="flex items-start gap-2.5 rounded-lg border border-amber-300/70 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/35 dark:text-amber-100">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                      <span>{t.qrRecovery.singleCard.warningText}</span>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2.5 rounded-lg border border-red-300/70 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-200">
                      <ShieldX className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{t.qrRecovery.singleCard.notRecoverableNotice}</span>
                    </div>
                  )}

                  {singleCardError && (
                    <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{singleCardError}</span>
                    </div>
                  )}

                  <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <button
                      type="button"
                      disabled={recoveringSingleCard}
                      onClick={() => {
                        setSelectedSingleCard(null);
                        setSingleCardError(null);
                      }}
                      className="min-h-[44px] rounded-lg border border-[#b89024]/30 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {t.qrRecovery.singleCard.backButton}
                    </button>
                    {isRecoverableCardStatus(selectedSingleCard.status) && (
                      <button
                        type="button"
                        disabled={recoveringSingleCard}
                        onClick={() => void handleConfirmSingleCardRecovery()}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#070709] hover:bg-[#E2C15A] disabled:opacity-50 sm:min-h-0"
                      >
                        {recoveringSingleCard ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {recoveringSingleCard
                            ? t.qrRecovery.singleCard.executing
                            : t.qrRecovery.singleCard.confirmButton}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 3: Camera Scan Verification */}
        {activeTab === 'scanner' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-[#b89024]/30 bg-white p-4 sm:p-5 dark:border-[#D4AF37]/24 dark:bg-slate-900">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-[#F5E9C6]">
                  {t.qrRecovery.scanner.title}
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {t.qrRecovery.scanner.subtitle}
                </p>
              </div>

              <QrCameraScanner
                key={scannerResetKey}
                disabled={scanValidating}
                onDecoded={handleQrDecoded}
                labels={t.qrRecovery.scanner.labels}
              />

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.qrRecovery.scanner.securityNote}
              </p>
            </div>

            <div className="space-y-4 rounded-xl border border-[#b89024]/30 bg-white p-4 sm:p-5 dark:border-[#D4AF37]/24 dark:bg-slate-900">
              {scanValidating && (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs text-slate-600 dark:text-slate-300">
                  <Loader2 className="h-6 w-6 animate-spin text-[#D4AF37]" />
                  <span>{t.qrRecovery.scanner.validating}</span>
                </div>
              )}

              {scanError && !scanValidating && (
                <div className="space-y-3">
                  <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{scanError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetScanner}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#D4AF37]/28 dark:text-slate-200"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>{t.qrRecovery.scanner.rescanButton}</span>
                  </button>
                </div>
              )}

              {!scanValidating && !scanError && !scanResult && (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  <QrCode className="h-10 w-10 text-[#D4AF37]/60" />
                  <span>{t.qrRecovery.scanner.labels.scanningHint}</span>
                </div>
              )}

              {scanResult && !scanValidating && (
                <div className="space-y-4">
                  {/* State Banner */}
                  {scanResult.qrState === 'current' ? (
                    <div className="flex items-start gap-2.5 rounded-xl border border-emerald-300/70 bg-emerald-50 p-3.5 text-emerald-950 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-100">
                      <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <div>
                        <div className="text-sm font-bold">
                          {t.qrRecovery.scanner.stateCurrentTitle}
                        </div>
                        <p className="mt-0.5 text-xs opacity-90">
                          {t.qrRecovery.scanner.stateCurrentDesc}
                        </p>
                      </div>
                    </div>
                  ) : scanResult.qrState === 'expired' ? (
                    <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/80 bg-amber-50 p-3.5 text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-100">
                      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" />
                      <div>
                        <div className="text-sm font-bold">
                          {t.qrRecovery.scanner.stateExpiredTitle}
                        </div>
                        <p className="mt-0.5 text-xs opacity-90">
                          {t.qrRecovery.scanner.stateExpiredDesc}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2.5 rounded-xl border border-red-300/70 bg-red-50 p-3.5 text-red-900 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-100">
                      <ShieldX className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                      <div>
                        <div className="text-sm font-bold">
                          {t.qrRecovery.scanner.stateUnknownTitle}
                        </div>
                        <p className="mt-0.5 text-xs opacity-90">
                          {t.qrRecovery.scanner.stateUnknownDesc}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between rounded-lg border border-[#b89024]/25 bg-slate-50/70 px-3.5 py-2.5 text-xs dark:border-[#D4AF37]/20 dark:bg-slate-800/40">
                    <span className="text-slate-500 dark:text-slate-400">
                      {t.qrRecovery.scanner.cardValidFlagLabel}
                    </span>
                    <StatusTag
                      label={
                        scanResult.qrValid
                          ? t.qrRecovery.scanner.validYes
                          : t.qrRecovery.scanner.validNo
                      }
                      tone={scanResult.qrValid ? 'success' : 'danger'}
                    />
                  </div>

                  {scanResult.card && (
                    <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#b89024]/25 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-2 dark:border-[#D4AF37]/20 dark:bg-slate-800/40">
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {t.qrRecovery.scanner.serialNumber}
                        </div>
                        <div dir="ltr" className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {scanResult.card.serialNumber || '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {t.qrRecovery.scanner.status}
                        </div>
                        <div className="mt-1">
                          {scanResult.card.status ? (
                            <StatusTag
                              label={getStatusLabel(scanResult.card.status)}
                              tone={getCardStatusTone(scanResult.card.status)}
                            />
                          ) : (
                            '—'
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {t.qrRecovery.scanner.service}
                        </div>
                        <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                          {getServiceLabel(scanResult.card)}
                        </div>
                      </div>
                      {scanResult.card.batchCode && (
                        <div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {t.qrRecovery.scanner.batchCode}
                          </div>
                          <div dir="ltr" className="mt-0.5 font-mono font-medium text-slate-800 dark:text-slate-200">
                            {scanResult.card.batchCode}
                          </div>
                        </div>
                      )}
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {t.qrRecovery.scanner.tokenIssuedAt}
                        </div>
                        <div className="mt-0.5 font-medium text-slate-900 tabular-nums dark:text-slate-100">
                          {formatDateTime(scanResult.card.tokenIssuedAt, language)}
                        </div>
                      </div>
                      {scanResult.card.activatedAt && (
                        <div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {t.qrRecovery.scanner.activatedAt}
                          </div>
                          <div className="mt-0.5 font-medium text-slate-900 tabular-nums dark:text-slate-100">
                            {formatDateTime(scanResult.card.activatedAt, language)}
                          </div>
                        </div>
                      )}
                      {scanResult.card.status === 'active' && scanResult.card.ownerName && (
                        <div className="sm:col-span-2">
                          <div className="text-slate-500 dark:text-slate-400">
                            {t.qrRecovery.scanner.ownerName}
                          </div>
                          <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                            {scanResult.card.ownerName}
                          </div>
                        </div>
                      )}
                      {scanResult.card.status === 'reserved' && (
                        <>
                          {scanResult.card.reservedBy && (
                            <div>
                              <div className="text-slate-500 dark:text-slate-400">
                                {t.qrRecovery.scanner.reservedBy}
                              </div>
                              <div className="mt-0.5 break-all font-mono font-medium text-slate-900 dark:text-slate-100">
                                {scanResult.card.reservedBy}
                              </div>
                            </div>
                          )}
                          {scanResult.card.reservedUntil && (
                            <div>
                              <div className="text-slate-500 dark:text-slate-400">
                                {t.qrRecovery.scanner.reservedUntil}
                              </div>
                              <div className="mt-0.5 font-medium text-slate-900 tabular-nums dark:text-slate-100">
                                {formatDateTime(scanResult.card.reservedUntil, language)}
                              </div>
                            </div>
                          )}
                          {scanResult.card.reservationId && (
                            <div className="sm:col-span-2">
                              <div className="text-slate-500 dark:text-slate-400">
                                {t.qrRecovery.scanner.reservationId}
                              </div>
                              <div className="mt-0.5 break-all font-mono font-medium text-slate-900 dark:text-slate-100">
                                {scanResult.card.reservationId}
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleResetScanner}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#070709] hover:bg-[#E2C15A] sm:min-h-0"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>{t.qrRecovery.scanner.rescanButton}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 4: Recovery History */}
        {activeTab === 'history' && (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-[#F5E9C6]">
                  {t.qrRecovery.history.title}
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {t.qrRecovery.history.subtitle}
                </p>
              </div>

              <div className="w-full sm:w-72">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {t.qrRecovery.history.filterBatchLabel}
                </label>
                <select
                  value={historyFilterBatchId}
                  onChange={(e) => setHistoryFilterBatchId(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="all">{t.qrRecovery.history.allBatches}</option>
                  {batches.map((batch) => (
                    <option key={batch.batchId} value={batch.batchId}>
                      {batch.batchCode || batch.batchId}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-lg border border-[#b89024]/25 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600 dark:border-[#D4AF37]/20 dark:bg-slate-900/70 dark:text-slate-300">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
              <span>{t.qrRecovery.history.privacyNote}</span>
            </div>

            <DataStateWrapper
              loading={historyLoading}
              error={historyError}
              isPermissionError={historyPermissionError}
              isEmpty={unifiedHistory.length === 0}
              onRetry={() => void loadHistory(historyFilterBatchId, 0, false)}
            >
              <div className="overflow-hidden rounded-xl border border-[#b89024]/30 bg-white dark:border-[#D4AF37]/24 dark:bg-slate-900">
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-start text-xs">
                    <thead className="border-b border-[#b89024]/30 bg-slate-50/80 text-slate-500 dark:border-[#D4AF37]/24 dark:bg-slate-800/60 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.qrRecovery.history.date}
                        </th>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.qrRecovery.history.operationType}
                        </th>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.qrRecovery.history.batchCode}
                        </th>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.qrRecovery.history.serialNumber}
                        </th>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.qrRecovery.history.selectedStatuses}
                        </th>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.qrRecovery.history.selectedCount}
                        </th>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.qrRecovery.history.statusDistribution}
                        </th>
                        <th className="px-4 py-3 text-start font-medium">
                          {t.qrRecovery.history.actorAdminId}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#b89024]/18 dark:divide-[#D4AF37]/18">
                      {unifiedHistory.map((entry) => {
                        const counts = Object.entries(entry.statusCounts).filter(
                          ([, count]) => count > 0,
                        );
                        return (
                          <tr
                            key={entry.operationId}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="px-4 py-3 whitespace-nowrap text-slate-600 tabular-nums dark:text-slate-300">
                              {formatDateTime(entry.createdAt, language)}
                            </td>
                            <td className="px-4 py-3">
                              <StatusTag
                                label={getOperationTypeLabel(entry)}
                                tone={entry.isOriginalBatchCreation ? 'info' : 'warning'}
                              />
                            </td>
                            <td className="px-4 py-3">
                              <span dir="ltr" className="font-mono text-slate-800 dark:text-slate-200">
                                {entry.batchCode || '—'}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <span dir="ltr" className="font-mono text-slate-800 dark:text-slate-200">
                                {entry.serialNumber || '—'}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1">
                                {entry.selectedStatuses.length > 0 ? (
                                  entry.selectedStatuses.map((status) => (
                                    <StatusTag
                                      key={status}
                                      label={getStatusLabel(status)}
                                      tone={
                                        isKnownCardStatus(status)
                                          ? getCardStatusTone(status)
                                          : 'neutral'
                                      }
                                    />
                                  ))
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                              {formatNumber(entry.selectedCount, language)}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1">
                                {counts.length > 0 ? (
                                  counts.map(([status, count]) => (
                                    <span
                                      key={status}
                                      className="rounded border border-[#b89024]/25 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 tabular-nums dark:border-[#D4AF37]/20 dark:bg-slate-800 dark:text-slate-200"
                                    >
                                      {getStatusLabel(status)}: {formatNumber(count, language)}
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                dir="ltr"
                                className="break-all font-mono text-[11px] text-slate-500 dark:text-slate-400"
                              >
                                {entry.actorAdminId || '—'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="divide-y divide-[#b89024]/25 md:hidden dark:divide-[#D4AF37]/18">
                  {unifiedHistory.map((entry) => {
                    const counts = Object.entries(entry.statusCounts).filter(
                      ([, count]) => count > 0,
                    );
                    return (
                      <div key={entry.operationId} className="space-y-2 p-4 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <StatusTag
                            label={getOperationTypeLabel(entry)}
                            tone={entry.isOriginalBatchCreation ? 'info' : 'warning'}
                          />
                          <span className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            {formatDateTime(entry.createdAt, language)}
                          </span>
                        </div>
                        {entry.batchCode && (
                          <div dir="ltr" className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {entry.batchCode}
                          </div>
                        )}
                        {entry.serialNumber && (
                          <div dir="ltr" className="font-mono text-slate-700 dark:text-slate-200">
                            {entry.serialNumber}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-300">
                          <span>
                            {t.qrRecovery.history.selectedCount}:{' '}
                            <strong className="font-mono tabular-nums">
                              {formatNumber(entry.selectedCount, language)}
                            </strong>
                          </span>
                          {entry.selectedStatuses.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {entry.selectedStatuses.map((status) => (
                                <StatusTag
                                  key={status}
                                  label={getStatusLabel(status)}
                                  tone={
                                    isKnownCardStatus(status)
                                      ? getCardStatusTone(status)
                                      : 'neutral'
                                  }
                                />
                              ))}
                            </div>
                          )}
                        </div>
                        {counts.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {counts.map(([status, count]) => (
                              <span
                                key={status}
                                className="rounded border border-[#b89024]/25 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 tabular-nums dark:border-[#D4AF37]/20 dark:bg-slate-800 dark:text-slate-200"
                              >
                                {getStatusLabel(status)}: {formatNumber(count, language)}
                              </span>
                            ))}
                          </div>
                        )}
                        {entry.actorAdminId && (
                          <div dir="ltr" className="break-all font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            {t.qrRecovery.history.actorAdminId}: {entry.actorAdminId}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {historyHasMore && (
                  <div className="border-t border-[#b89024]/25 p-3 text-center dark:border-[#D4AF37]/20">
                    <button
                      type="button"
                      disabled={historyLoadingMore}
                      onClick={() =>
                        void loadHistory(historyFilterBatchId, historyEntries.length, true)
                      }
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-[#D4AF37]/28 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {historyLoadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>{t.qrRecovery.history.loadMore}</span>
                    </button>
                  </div>
                )}
              </div>
            </DataStateWrapper>
          </div>
        )}

        {/* Batch Recovery Modal */}
        <Modal
          open={Boolean(selectedBatch)}
          onClose={closeBatchRecoveryModal}
          title={
            batchModalStep === 'select'
              ? t.qrRecovery.batchModal.title
              : t.qrRecovery.batchModal.confirmTitle
          }
          subtitle={
            selectedBatch
              ? `${selectedBatch.batchCode || selectedBatch.batchId} · ${getServiceLabel(selectedBatch)}`
              : undefined
          }
          maxWidthClass="max-w-xl"
        >
          {selectedBatch && batchModalStep === 'select' && (
            <div className="space-y-4 text-xs">
              <p className="text-slate-600 dark:text-slate-300">
                {t.qrRecovery.batchModal.subtitle}
              </p>

              <p className="rounded-lg border border-[#b89024]/25 bg-[#fbf6e6] px-3 py-2 text-[#61480a] dark:border-[#D4AF37]/25 dark:bg-[#161309] dark:text-[#F5E9C6]">
                {t.qrRecovery.batchModal.defaultSelectionHint}
              </p>

              <div className="divide-y divide-[#b89024]/20 overflow-hidden rounded-lg border border-[#b89024]/30 dark:divide-[#D4AF37]/18 dark:border-[#D4AF37]/24">
                {batchModalStatusRows.map((row) => {
                  const checked =
                    row.recoverable && selectedStatuses.includes(row.status as RecoverableCardStatus);
                  return (
                    <label
                      key={row.status}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 ${
                        row.recoverable
                          ? 'cursor-pointer bg-white hover:bg-[#D4AF37]/8 dark:bg-slate-900 dark:hover:bg-[#D4AF37]/10'
                          : 'cursor-not-allowed bg-slate-50 opacity-75 dark:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          disabled={!row.recoverable}
                          checked={checked}
                          onChange={() => {
                            if (row.recoverable) {
                              toggleBatchStatus(row.status as RecoverableCardStatus);
                            }
                          }}
                          className="h-4 w-4 rounded border-[#b89024]/50 accent-[#D4AF37]"
                        />
                        <StatusTag
                          label={getStatusLabel(row.status)}
                          tone={
                            isKnownCardStatus(row.status)
                              ? getCardStatusTone(row.status)
                              : 'neutral'
                          }
                        />
                        {!row.recoverable && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {t.qrRecovery.batchModal.disabledBadge}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatNumber(row.count, language)}
                      </span>
                    </label>
                  );
                })}
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.qrRecovery.batchModal.disabledExplanation}
              </p>

              <div className="flex items-center justify-between rounded-lg border border-[#b89024]/30 bg-slate-50 px-3.5 py-2.5 dark:border-[#D4AF37]/24 dark:bg-slate-800/40">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {t.qrRecovery.batchModal.selectedTotalLabel}
                </span>
                <span className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-[#F5E9C6]">
                  {formatNumber(selectedBatchCardTotal, language)}
                </span>
              </div>

              {selectedStatuses.length === 0 || selectedBatchCardTotal === 0 ? (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{t.qrRecovery.batchModal.noRecoverableCards}</span>
                </div>
              ) : null}

              <div className="flex flex-col-reverse gap-2 border-t border-[#b89024]/25 pt-3 sm:flex-row sm:justify-end dark:border-[#D4AF37]/20">
                <button
                  type="button"
                  onClick={closeBatchRecoveryModal}
                  className="min-h-[44px] rounded-lg border border-[#b89024]/30 px-4 py-2 font-medium text-slate-700 sm:min-h-0 dark:border-[#D4AF37]/28 dark:text-slate-200"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  disabled={selectedStatuses.length === 0 || selectedBatchCardTotal === 0}
                  onClick={() => setBatchModalStep('confirm')}
                  className="min-h-[44px] rounded-lg bg-[#D4AF37] px-4 py-2 font-semibold text-[#070709] hover:bg-[#E2C15A] disabled:opacity-50 sm:min-h-0"
                >
                  {t.qrRecovery.batchModal.continueToConfirm}
                </button>
              </div>
            </div>
          )}

          {selectedBatch && batchModalStep === 'confirm' && (
            <div className="space-y-4 text-xs">
              <div className="rounded-lg border border-[#b89024]/30 bg-slate-50/70 p-3.5 dark:border-[#D4AF37]/24 dark:bg-slate-800/40">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.qrRecovery.batches.batchCode}
                </div>
                <div dir="ltr" className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-[#F5E9C6]">
                  {selectedBatch.batchCode || selectedBatch.batchId}
                </div>

                <div className="mt-3 space-y-1.5 border-t border-[#b89024]/20 pt-2.5 dark:border-[#D4AF37]/18">
                  {selectedStatuses.map((status) => (
                    <div key={status} className="flex items-center justify-between">
                      <StatusTag
                        label={getStatusLabel(status)}
                        tone={getCardStatusTone(status)}
                      />
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatNumber(selectedBatch.statusCounts[status] ?? 0, language)}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between border-t border-[#b89024]/20 pt-2 font-bold text-slate-900 dark:border-[#D4AF37]/18 dark:text-[#F5E9C6]">
                    <span>{t.qrRecovery.batchModal.selectedTotalLabel}</span>
                    <span className="font-mono text-sm tabular-nums">
                      {formatNumber(selectedBatchCardTotal, language)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-lg border border-amber-300/80 bg-amber-50 px-3.5 py-2.5 text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/35 dark:text-amber-100">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                <span>{t.qrRecovery.batchModal.confirmWarning}</span>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.qrRecovery.batchModal.noOwnersInBatchNote}
              </p>

              {batchModalError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{batchModalError}</span>
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 border-t border-[#b89024]/25 pt-3 sm:flex-row sm:justify-end dark:border-[#D4AF37]/20">
                <button
                  type="button"
                  disabled={recoveringBatch}
                  onClick={() => setBatchModalStep('select')}
                  className="min-h-[44px] rounded-lg border border-[#b89024]/30 px-4 py-2 font-medium text-slate-700 disabled:opacity-50 sm:min-h-0 dark:border-[#D4AF37]/28 dark:text-slate-200"
                >
                  {t.qrRecovery.batchModal.backToSelection}
                </button>
                <button
                  type="button"
                  disabled={recoveringBatch}
                  onClick={() => void handleConfirmBatchRecovery()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 font-semibold text-[#070709] hover:bg-[#E2C15A] disabled:opacity-50 sm:min-h-0"
                >
                  {recoveringBatch ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {recoveringBatch
                      ? t.qrRecovery.batchModal.executing
                      : t.qrRecovery.batchModal.confirmExecute}
                  </span>
                </button>
              </div>
            </div>
          )}
        </Modal>

        {/* Confirm Clear Ephemeral Recovery Session */}
        <ConfirmDialog
          open={confirmCloseSessionOpen}
          onClose={() => setConfirmCloseSessionOpen(false)}
          onConfirm={handleClearRecoverySession}
          title={t.qrRecovery.resultPanel.confirmCloseTitle}
          description={t.qrRecovery.resultPanel.confirmCloseDesc}
          targetLabel={recoverySession?.batchCode || recoverySession?.operationId}
          confirmLabel={t.qrRecovery.resultPanel.confirmCloseButton}
          danger
        />
      </div>

      {/* Print Sheet (renders QR graphic + serial number only; never raw token text) */}
      {recoverySession && recoverySession.cards.length > 0 && (
        <section className="hidden bg-white text-slate-900 print:block">
          <div className="mb-4 flex items-center justify-between border-b border-slate-300 pb-2 text-xs">
            <div>
              <div className="text-sm font-bold">{t.qrRecovery.resultPanel.printHeader}</div>
              <div>
                {language === 'ar'
                  ? recoverySession.serviceNameAr
                  : recoverySession.serviceNameEn}{' '}
                · <span className="font-mono">{recoverySession.batchCode}</span>
              </div>
            </div>
            <div className="font-mono tabular-nums">
              {t.qrRecovery.resultPanel.reissuedCount}: {recoverySession.reissuedCount}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {recoverySession.cards.map((item) => {
              const qrPayload = item.publicUrl.trim() || item.qrToken.trim();
              return (
                <div
                  key={item.cardId || item.serialNumber}
                  className="flex break-inside-avoid flex-col items-center rounded-lg border border-slate-300 bg-white p-3 text-center"
                >
                  <div className="mb-1 text-[10px] font-bold tracking-wide text-slate-700">
                    QREZA
                  </div>
                  <QrCodeGraphic
                    payload={qrPayload}
                    serialNumber={item.serialNumber}
                    size={124}
                  />
                  <div
                    dir="ltr"
                    className="mt-2 break-all font-mono text-[11px] font-bold text-slate-900"
                  >
                    {item.serialNumber}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
