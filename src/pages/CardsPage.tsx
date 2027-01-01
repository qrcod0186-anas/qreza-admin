import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Download,
  Eye,
  Filter,
  Layers,
  Loader2,
  Lock,
  PauseCircle,
  Printer,
  QrCode,
  Search,
  Share2,
  ShieldAlert,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { Modal } from '@/src/components/Modal';
import { Pagination } from '@/src/components/Pagination';
import { QrCodeGraphic } from '@/src/components/QrCodeGraphic';
import { SlideOverDrawer } from '@/src/components/SlideOverDrawer';
import { StatusTag } from '@/src/components/StatusTag';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { cardsService, servicesService } from '@/src/services';
import type { AutoCreateBatchResult, CardStatus, PlatformService, QRCard } from '@/src/types';
import { formatDateOnly, formatDateTime, formatNumber } from '@/src/utils/formatters';
import {
  generateCarCardsPdf,
  isCarNativePdfSaveMode,
  isCarPdfExportError,
  isCarServiceCode,
  validateCarBatchForExport,
  type CarPdfDeliveryMode,
} from '@/src/utils/carCardsPdf';
import {
  generateCardsPdf,
  isNativePdfShareMode,
  isPdfExportError,
  validateBatchForExport,
  type PdfDeliveryMethod,
  type PdfGenerationProgress,
} from '@/src/utils/personalCardsPdf';
import { getCardStatusTone } from '@/src/utils/statusHelpers';

const ALL_STATUSES: CardStatus[] = [
  'available',
  'reserved',
  'active',
  'suspended',
  'blocked',
  'retired',
];

function sanitizeShareErrorDetail(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/https?:\/\/|file:\/\//i.test(trimmed)) return null;
  return trimmed.length > 140 ? `${trimmed.slice(0, 140)}…` : trimmed;
}

interface CreatedBatchSession {
  result: AutoCreateBatchResult;
  serviceCode: string;
  serviceNameAr: string;
  serviceNameEn: string;
  initialStatus: 'available' | 'reserved';
  pdfDownloaded?: boolean;
  sessionCleared?: boolean;
  deliveryMethod?: PdfDeliveryMethod | 'native_saf_save';
  savedDisplayName?: string;
}

export function CardsPage() {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();

  const [search, setSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<CardStatus | 'all'>('all');
  const [batchFilter, setBatchFilter] = useState('');
  const [batchIdFilter, setBatchIdFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [selectedCard, setSelectedCard] = useState<QRCard | null>(null);
  const [batchModalOpen, setBatchModalOpen] = useState(false);

  // Auto batch creation form state (no manual batch_code, serial numbers, or CSV upload)
  const [batchServiceId, setBatchServiceId] = useState('');
  const [batchCardCountInput, setBatchCardCountInput] = useState('10');
  const [batchInitialStatus, setBatchInitialStatus] = useState<'available' | 'reserved'>('available');
  const [batchNotes, setBatchNotes] = useState('');
  const [batchFormError, setBatchFormError] = useState<string | null>(null);
  const [submittingBatch, setSubmittingBatch] = useState(false);

  // Ephemeral in-memory batch creation session for one-time QR preview, print, and Personal Card PDF download.
  // Never persisted to localStorage/sessionStorage and never logged.
  const [createdBatchSession, setCreatedBatchSession] = useState<CreatedBatchSession | null>(null);
  const [previewPage, setPreviewPage] = useState(1);
  const previewPageSize = 24;
  const [confirmCloseBatchOpen, setConfirmCloseBatchOpen] = useState(false);

  // PDF export state
  const isNativeShare = isNativePdfShareMode();
  const isAndroidSafSave = isCarNativePdfSaveMode();
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [pdfProgress, setPdfProgress] = useState<PdfGenerationProgress | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  const [pendingStatusAction, setPendingStatusAction] = useState<{
    card: QRCard;
    nextStatus: CardStatus;
  } | null>(null);

  // Ensure any ephemeral batch QR tokens/URLs are wiped from memory on unmount.
  useEffect(() => {
    return () => {
      setCreatedBatchSession(null);
    };
  }, []);

  const { data: servicesData } = useAsyncData(() => servicesService.listServices(), []);
  const servicesList = useMemo(() => servicesData ?? [], [servicesData]);
  const activeServices = useMemo(() => servicesList.filter((srv) => srv.isActive), [servicesList]);
  const serviceById = useMemo(() => {
    const map = new Map<string, PlatformService>();
    for (const srv of servicesList) {
      map.set(srv.id, srv);
    }
    return map;
  }, [servicesList]);

  const getCardServiceLabel = (card: QRCard): string => {
    const fallback = card.serviceId ? serviceById.get(card.serviceId) : undefined;
    if (language === 'ar') {
      return (
        card.serviceNameAr ||
        card.serviceNameEn ||
        fallback?.nameAr ||
        fallback?.nameEn ||
        fallback?.serviceCode ||
        '—'
      );
    }
    return (
      card.serviceNameEn ||
      card.serviceNameAr ||
      fallback?.nameEn ||
      fallback?.nameAr ||
      fallback?.serviceCode ||
      '—'
    );
  };

  const { data: cards, loading, error, isPermissionError, reload } = useAsyncData(
    () =>
      cardsService.listCards({
        search,
        serviceId: serviceFilter,
        status: statusFilter,
        batchId: batchIdFilter || undefined,
        batchCode: batchIdFilter ? undefined : batchFilter,
      }),
    [search, serviceFilter, statusFilter, batchIdFilter, batchFilter],
  );

  const rows = cards ?? [];
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const paginatedRows = rows.slice((page - 1) * pageSize, page * pageSize);

  const parsedCardCount = useMemo(() => {
    const trimmed = batchCardCountInput.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const num = Number.parseInt(trimmed, 10);
    if (!Number.isInteger(num) || num < 1 || num > 5000) return null;
    return num;
  }, [batchCardCountInput]);

  const previewCards = createdBatchSession?.result.cards ?? [];
  const previewTotalPages = Math.max(1, Math.ceil(previewCards.length / previewPageSize));
  const paginatedPreviewCards = previewCards.slice(
    (previewPage - 1) * previewPageSize,
    previewPage * previewPageSize,
  );
  const isCarBatch = useMemo(
    () => isCarServiceCode(createdBatchSession?.serviceCode),
    [createdBatchSession?.serviceCode],
  );
  // Aggregate flags/counts only — never stores raw qrToken, publicUrl, or payload arrays.
  const batchValidation = useMemo(() => {
    if (!createdBatchSession || createdBatchSession.sessionCleared) {
      return null;
    }
    return isCarBatch
      ? validateCarBatchForExport(createdBatchSession.result)
      : validateBatchForExport(createdBatchSession.result);
  }, [createdBatchSession, isCarBatch]);

  const handleResetFilters = () => {
    setSearch('');
    setServiceFilter('all');
    setStatusFilter('all');
    setBatchFilter('');
    setBatchIdFilter('');
    setPage(1);
  };

  const openBatchModal = () => {
    setBatchFormError(null);
    if (
      (!batchServiceId || !activeServices.some((s) => s.id === batchServiceId)) &&
      activeServices.length > 0
    ) {
      setBatchServiceId(activeServices[0].id);
    }
    setBatchModalOpen(true);
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setBatchFormError(null);

    if (!batchServiceId) {
      setBatchFormError(t.cards.noActiveServices);
      return;
    }
    if (parsedCardCount === null) {
      setBatchFormError(t.cards.invalidCardCount);
      return;
    }

    const selectedService = activeServices.find((srv) => srv.id === batchServiceId);
    const serviceCode = selectedService?.serviceCode ?? '';
    setSubmittingBatch(true);
    try {
      const result = await cardsService.createBatchCardsAuto({
        serviceId: batchServiceId,
        cardCount: parsedCardCount,
        initialStatus: batchInitialStatus,
        notes: batchNotes,
      });

      const validation = validateBatchForExport(result.data);

      setPdfError(null);
      setPdfNotice(null);
      setPdfProgress(null);
      setCreatedBatchSession({
        result: result.data,
        serviceCode,
        serviceNameAr: selectedService?.nameAr || selectedService?.serviceCode || '—',
        serviceNameEn: selectedService?.nameEn || selectedService?.serviceCode || '—',
        initialStatus: batchInitialStatus,
        pdfDownloaded: false,
        sessionCleared: false,
        deliveryMethod: 'none',
      });
      setPreviewPage(1);
      setBatchCardCountInput('10');
      setBatchNotes('');
      setBatchModalOpen(false);
      await reload();

      if (validation && !validation.valid) {
        const validationMessage = validation.countMismatch || validation.emptyBatch
          ? t.cards.personalBatchCountMismatchError
          : t.cards.personalBatchInvalidQrError;
        setPdfError(validationMessage);
        pushToast({
          variant: 'error',
          title: t.cards.pdfDownloadError,
          description: validationMessage,
        });
      } else {
        pushToast({
          variant: 'success',
          title: t.cards.batchResultTitle,
          description: result.data.batchCode
            ? `${result.data.batchCode} (${formatNumber(result.data.createdCount, language)})`
            : undefined,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.errorDescription;
      setBatchFormError(msg);
      pushToast({
        variant: 'error',
        title: t.common.operationFailed,
        description: msg,
      });
    } finally {
      setSubmittingBatch(false);
    }
  };

  const handleDownloadBatchPdf = async (deliveryMode: CarPdfDeliveryMode = 'auto') => {
    if (!createdBatchSession || createdBatchSession.sessionCleared || generatingPdf) {
      return;
    }

    const validation = isCarBatch
      ? validateCarBatchForExport(createdBatchSession.result)
      : validateBatchForExport(createdBatchSession.result);
    if (!validation.valid) {
      const validationMessage = validation.countMismatch || validation.emptyBatch
        ? t.cards.personalBatchCountMismatchError
        : t.cards.personalBatchInvalidQrError;
      setPdfError(validationMessage);
      pushToast({
        variant: 'error',
        title: t.cards.pdfDownloadError,
        description: validationMessage,
      });
      return;
    }

    const targetBatch = createdBatchSession.result;
    const serviceLabel =
      language === 'ar'
        ? createdBatchSession.serviceNameAr || createdBatchSession.serviceCode || 'QREZA'
        : createdBatchSession.serviceNameEn || createdBatchSession.serviceCode || 'QREZA';

    setGeneratingPdf(true);
    setPdfError(null);
    setPdfNotice(null);
    setPdfProgress({
      processed: 0,
      total: targetBatch.cards.length,
      percent: 0,
    });

    try {
      const pdfResult = isCarBatch
        ? await generateCarCardsPdf({
            batch: targetBatch,
            serviceCode: createdBatchSession.serviceCode,
            serviceName: serviceLabel,
            language,
            onProgress: setPdfProgress,
            download: true,
            deliveryMode,
          })
        : await generateCardsPdf({
            batch: targetBatch,
            serviceCode: createdBatchSession.serviceCode,
            serviceName: serviceLabel,
            language,
            onProgress: setPdfProgress,
            download: true,
          });

      if (!pdfResult.pdfGenerated) {
        throw new Error(t.cards.pdfDownloadError);
      }

      if (pdfResult.deliveryMethod === 'native_saf_save') {
        if (pdfResult.deliveryStatus === 'save_canceled') {
          // User canceled the Android save dialog: NEVER claim saved; keep batch ready for retry.
          setPdfNotice(t.cards.carTemplateSaveCanceled);
          pushToast({
            variant: 'warning',
            title: t.cards.carTemplateSaveCanceled,
            description: pdfResult.filename,
          });
          return;
        }

        if (pdfResult.deliveryStatus !== 'saved_to_device' || !pdfResult.savedToDevice) {
          setPdfError(t.cards.carTemplateSaveErrorVerify);
          pushToast({
            variant: 'error',
            title: t.cards.carTemplateSaveErrorVerify,
            description: pdfResult.filename,
          });
          return;
        }

        const verifiedName = pdfResult.savedDisplayName || pdfResult.filename;
        setCreatedBatchSession((prev) => {
          if (!prev || prev.result.batchId !== targetBatch.batchId) return prev;
          return {
            ...prev,
            result: {
              ...prev.result,
              cards: [],
            },
            pdfDownloaded: true,
            sessionCleared: true,
            deliveryMethod: 'native_saf_save',
            savedDisplayName: verifiedName,
          };
        });

        pushToast({
          variant: 'success',
          title: t.cards.carTemplateSaveSuccess,
          description: verifiedName,
        });
        return;
      }

      if (pdfResult.deliveryMethod === 'native_share') {
        if (pdfResult.deliveryStatus === 'share_canceled') {
          // User closed or canceled the Android share sheet: keep batch in memory for retry
          // and never claim the file was downloaded or display a browser download error.
          setPdfNotice(t.cards.pdfShareCanceled);
          pushToast({
            variant: 'warning',
            title: t.cards.pdfShareCanceled,
            description: pdfResult.filename,
          });
          return;
        }

        if (pdfResult.deliveryStatus !== 'share_completed' || !pdfResult.shareCompleted) {
          setPdfError(t.cards.pdfShareError);
          pushToast({
            variant: 'error',
            title: t.cards.pdfShareError,
            description: pdfResult.filename,
          });
          return;
        }

        setCreatedBatchSession((prev) => {
          if (!prev || prev.result.batchId !== targetBatch.batchId) return prev;
          return {
            ...prev,
            result: {
              ...prev.result,
              cards: [],
            },
            pdfDownloaded: true,
            sessionCleared: true,
            deliveryMethod: 'native_share',
          };
        });

        pushToast({
          variant: 'success',
          title: t.cards.pdfShareSuccess,
          description: pdfResult.filename,
        });
        return;
      }

      if (
        pdfResult.deliveryMethod !== 'browser_download' ||
        pdfResult.deliveryStatus !== 'download_initiated' ||
        !pdfResult.downloadInitiated
      ) {
        throw new Error(t.cards.pdfDownloadHandoffError);
      }

      // Drop UI references to batch card payloads only after PDF creation AND synchronous
      // browser download handoff complete without error. (JS GC timing cannot be forced.)
      setCreatedBatchSession((prev) => {
        if (!prev || prev.result.batchId !== targetBatch.batchId) return prev;
        return {
          ...prev,
          result: {
            ...prev.result,
            cards: [],
          },
          pdfDownloaded: true,
          sessionCleared: true,
          deliveryMethod: 'browser_download',
        };
      });

      pushToast({
        variant: 'success',
        title: t.cards.pdfDownloadSuccess,
        description: pdfResult.filename,
      });
    } catch (err) {
      let title = t.cards.pdfDownloadError;
      let msg = t.cards.pdfDownloadError;

      if (isPdfExportError(err) || isCarPdfExportError(err)) {
        if (isCarPdfExportError(err) && err.phase === 'save') {
          const baseMessage =
            err.saveStage === 'pick_destination'
              ? t.cards.carTemplateSaveErrorPick
              : err.saveStage === 'commit_verify'
                ? t.cards.carTemplateSaveErrorVerify
                : t.cards.carTemplateSaveErrorWrite;
          const safeDetail = sanitizeShareErrorDetail(err.message);
          title = baseMessage;
          msg = safeDetail ? `${baseMessage} (${safeDetail})` : baseMessage;
        } else if (err.phase === 'share') {
          const baseMessage =
            err.nativeStage === 'cache_write'
              ? t.cards.pdfShareCacheWriteError
              : t.cards.pdfShareError;
          const safeDetail = sanitizeShareErrorDetail(err.message);
          title = baseMessage;
          msg = safeDetail ? `${baseMessage} (${safeDetail})` : baseMessage;
        } else if (err.phase === 'download') {
          title = t.cards.pdfDownloadHandoffError;
          msg = t.cards.pdfDownloadHandoffError;
        } else if (err.phase === 'validation') {
          msg = t.cards.personalBatchInvalidQrError;
        } else {
          msg = err.message || t.cards.pdfDownloadError;
        }
      } else if (err instanceof Error && err.message.trim()) {
        msg = err.message;
      }

      setPdfError(msg);
      pushToast({
        variant: 'error',
        title,
        description: msg,
      });
    } finally {
      setGeneratingPdf(false);
      setPdfProgress(null);
    }
  };

  const handlePrintBatch = () => {
    if (!createdBatchSession || createdBatchSession.result.cards.length === 0) return;
    window.print();
  };

  const handleFilterListByCreatedBatch = () => {
    if (!createdBatchSession) return;
    setBatchIdFilter(createdBatchSession.result.batchId);
    setBatchFilter(createdBatchSession.result.batchCode);
    setPage(1);
  };

  const handleRequestCloseBatch = () => {
    if (!createdBatchSession) return;
    if (createdBatchSession.sessionCleared) {
      setCreatedBatchSession(null);
      setPdfError(null);
      setPdfNotice(null);
      setPdfProgress(null);
      return;
    }
    setConfirmCloseBatchOpen(true);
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
    <>
      <div className={createdBatchSession ? 'space-y-5 print:hidden' : 'space-y-5'}>
        {/* Header + Primary Actions */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">{t.cards.title}</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.cards.subtitle}</p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center shrink-0">
            <button
              type="button"
              disabled
              title={t.common.backendRequiredNotice}
              className="inline-flex min-h-[44px] w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 bg-slate-100 px-3 py-2 text-xs font-medium text-slate-400 sm:min-h-0 sm:w-auto dark:border-[#D4AF37]/24 dark:bg-slate-900 dark:text-slate-500"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.cards.exportRawTokensDisabled}</span>
            </button>
            <button
              type="button"
              onClick={openBatchModal}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-2 text-xs font-medium text-[#070709] font-semibold transition-colors hover:bg-[#E2C15A] sm:min-h-0 sm:w-auto"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>{t.cards.createBatch}</span>
            </button>
          </div>
        </div>

        {/* Ephemeral Batch Result & QR Preview/Print Panel */}
        {createdBatchSession && (
          <section className="space-y-4 rounded-xl border border-emerald-200 bg-white p-4 shadow-sm sm:p-5 dark:border-emerald-900/60 dark:bg-slate-900">
            <div className="flex flex-col gap-3 border-b border-[#b89024]/30 pb-4 sm:flex-row sm:items-start sm:justify-between dark:border-[#D4AF37]/24">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {t.cards.batchResultTitle}
                  </h3>
                  <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                    {createdBatchSession.result.batchCode}
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                {!createdBatchSession.sessionCleared && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        void handleDownloadBatchPdf(
                          isCarBatch && isAndroidSafSave ? 'save' : 'auto',
                        )
                      }
                      disabled={generatingPdf || !batchValidation?.valid}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#070709] transition-colors hover:bg-[#E2C15A] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0"
                    >
                      {generatingPdf ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {generatingPdf
                          ? t.cards.generatingPdf
                          : pdfError || pdfNotice
                            ? isCarBatch && isAndroidSafSave
                              ? t.cards.carTemplateRetrySavePdf
                              : isNativeShare
                                ? isCarBatch
                                  ? t.cards.carTemplateRetrySharePdf
                                  : t.cards.retrySharePdf
                                : isCarBatch
                                  ? t.cards.carTemplateRetryDownloadPdf
                                  : t.cards.retryDownloadPdf
                            : isCarBatch && isAndroidSafSave
                              ? t.cards.carTemplateSavePdf
                              : isNativeShare
                                ? isCarBatch
                                  ? t.cards.carTemplateSharePdf
                                  : t.cards.sharePdf
                                : isCarBatch
                                  ? t.cards.carTemplateDownloadPdf
                                  : t.cards.downloadPdf}
                      </span>
                    </button>

                    {isCarBatch && isAndroidSafSave && (
                      <button
                        type="button"
                        onClick={() => void handleDownloadBatchPdf('share')}
                        disabled={generatingPdf || !batchValidation?.valid}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/35 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0 dark:border-[#D4AF37]/30 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        <span>
                          {pdfError || pdfNotice
                            ? t.cards.carTemplateRetrySharePdf
                            : t.cards.carTemplateSharePdf}
                        </span>
                      </button>
                    )}
                  </>
                )}
                {createdBatchSession.result.cards.length > 0 && (
                  <button
                    type="button"
                    onClick={handlePrintBatch}
                    disabled={generatingPdf}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:min-h-0 dark:border-[#D4AF37]/28 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>{t.cards.printCards}</span>
                  </button>
                )}
                {createdBatchSession.result.batchId && (
                  <button
                    type="button"
                    onClick={handleFilterListByCreatedBatch}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:min-h-0 dark:border-[#D4AF37]/28 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Filter className="h-3.5 w-3.5" />
                    <span>{t.cards.filterByThisBatch}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={generatingPdf}
                  onClick={handleRequestCloseBatch}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 sm:min-h-0 dark:border-[#D4AF37]/28 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>{t.cards.closeBatchResult}</span>
                </button>
              </div>
            </div>

            {/* Batch Summary Metadata */}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#b89024]/30 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-4 dark:border-[#D4AF37]/24 dark:bg-slate-800/40">
              <div>
                <div className="text-slate-500 dark:text-slate-400">{t.cards.batchCode}</div>
                <div dir="ltr" className="mt-1 break-all font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {createdBatchSession.result.batchCode || '—'}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">{t.cards.service}</div>
                <div className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                  {language === 'ar'
                    ? createdBatchSession.serviceNameAr
                    : createdBatchSession.serviceNameEn}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">{t.cards.initialStatusLabel}</div>
                <div className="mt-1">
                  <StatusTag
                    label={t.statuses.card[createdBatchSession.initialStatus]}
                    tone={getCardStatusTone(createdBatchSession.initialStatus)}
                  />
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">{t.cards.createdCountLabel}</div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatNumber(createdBatchSession.result.createdCount, language)}
                </div>
              </div>
            </div>

            {/* Batch PDF Progress Indicator */}
            {generatingPdf && pdfProgress && (
              <div className="space-y-2 rounded-lg border border-[#b89024]/35 bg-[#fbf6e6] px-3.5 py-3 text-xs dark:border-[#D4AF37]/30 dark:bg-[#161309]">
                <div className="flex items-center justify-between gap-2 font-medium text-[#61480a] dark:text-[#F5E9C6]">
                  <span className="flex items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>{t.cards.pdfProgressLabel}</span>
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

            {/* Post-Download / Post-Share Cleared Banner */}
            {createdBatchSession.sessionCleared && (
              <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  {createdBatchSession.deliveryMethod === 'native_saf_save'
                    ? `${t.cards.carTemplateSessionClearedSaveNote}${createdBatchSession.savedDisplayName ? ` (${createdBatchSession.savedDisplayName})` : ''}`
                    : createdBatchSession.deliveryMethod === 'native_share'
                      ? t.cards.pdfSessionClearedShareNote
                      : t.cards.pdfSessionClearedNote}
                </span>
              </div>
            )}

            {/* Batch Ready Note */}
            {!createdBatchSession.sessionCleared && batchValidation?.valid && !pdfError && !pdfNotice && (
              <div className="flex items-start gap-2.5 rounded-lg border border-[#b89024]/35 bg-[#fbf6e6] px-3.5 py-2.5 text-xs text-[#61480a] dark:border-[#D4AF37]/30 dark:bg-[#161309] dark:text-[#F5E9C6]">
                <Download className="mt-0.5 h-4 w-4 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
                <span>
                  {isCarBatch
                    ? isNativeShare
                      ? t.cards.carTemplateShareReadyNote
                      : t.cards.carTemplateReadyNote
                    : isNativeShare
                      ? t.cards.pdfShareReadyNote
                      : t.cards.personalBatchReadyNote}
                </span>
              </div>
            )}

            {/* Share Canceled Notice (neutral warning; batch remains available for retry) */}
            {pdfNotice && !pdfError && (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                <span>{pdfNotice}</span>
              </div>
            )}

            {/* Validation / PDF Error Banner (batch stays in memory for retry) */}
            {pdfError && (
              <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{pdfError}</span>
              </div>
            )}

            {/* Ephemeral Session Warning (shown while QR payloads remain in memory) */}
            {!createdBatchSession.sessionCleared && (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                <span>{t.cards.batchEphemeralWarning}</span>
              </div>
            )}

            {/* Cards QR Preview Grid (hidden once Personal Card tokens are wiped post-download) */}
            {!createdBatchSession.sessionCleared && previewCards.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <QrCode className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />
                    <span>
                      {t.cards.previewCardsHeading} ({formatNumber(previewCards.length, language)})
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t.cards.noRawTokenPrintedNote}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                  {paginatedPreviewCards.map((item) => {
                    const qrPayload = item.publicUrl.trim() || item.qrToken.trim();
                    return (
                      <div
                        key={item.id || item.serialNumber}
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
                        <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                          {language === 'ar'
                            ? createdBatchSession.serviceNameAr
                            : createdBatchSession.serviceNameEn}
                        </div>
                        {createdBatchSession.result.batchCode && (
                          <div
                            dir="ltr"
                            className="mt-0.5 break-all font-mono text-[9px] text-slate-400 dark:text-slate-500"
                          >
                            {createdBatchSession.result.batchCode}
                          </div>
                        )}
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

        {/* Token Security Policy Notice */}
        <div className="flex items-start gap-2.5 rounded-xl border border-[#b89024]/30 bg-white px-4 py-3 text-xs text-slate-600 dark:border-[#D4AF37]/24 dark:bg-slate-900 dark:text-slate-300">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
          <span>{t.cards.tokenWarning}</span>
        </div>

        {/* Filters Toolbar */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#b89024]/30 bg-white p-3.5 sm:grid-cols-2 sm:p-4 lg:grid-cols-5 dark:border-[#D4AF37]/24 dark:bg-slate-900">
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
              className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-slate-50 py-2 ps-9 pe-3 text-xs text-slate-900 focus:border-[#D4AF37] focus:bg-white focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <select
            value={serviceFilter}
            onChange={(e) => {
              setServiceFilter(e.target.value);
              setPage(1);
            }}
            aria-label={t.cards.filterService}
            className="min-h-[44px] rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="all">
              {t.cards.filterService}: {t.common.all}
            </option>
            {servicesList.map((srv) => (
              <option key={srv.id} value={srv.id}>
                {language === 'ar'
                  ? srv.nameAr || srv.nameEn || srv.serviceCode
                  : srv.nameEn || srv.nameAr || srv.serviceCode}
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
            className="min-h-[44px] rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="all">
              {t.cards.filterStatus}: {t.common.all}
            </option>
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
                setBatchIdFilter('');
                setBatchFilter(e.target.value);
                setPage(1);
              }}
              placeholder={t.cards.filterBatchPlaceholder}
              className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
            />
            {(search || serviceFilter !== 'all' || statusFilter !== 'all' || batchFilter || batchIdFilter) && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="min-h-[44px] rounded-lg border border-[#b89024]/30 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap sm:min-h-0 dark:border-[#D4AF37]/28 dark:text-slate-300 dark:hover:bg-slate-800"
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
          <div className="overflow-hidden rounded-xl border border-[#b89024]/30 bg-white dark:border-[#D4AF37]/24 dark:bg-slate-900">
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-start text-xs">
                <thead className="border-b border-[#b89024]/30 bg-slate-50/80 text-slate-500 dark:border-[#D4AF37]/24 dark:bg-slate-800/60 dark:text-slate-400">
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
                <tbody className="divide-y divide-[#b89024]/18 dark:divide-[#D4AF37]/18">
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
                          <button
                            type="button"
                            onClick={() => {
                              if (card.batchId) setBatchIdFilter(card.batchId);
                              setBatchFilter(card.batchCode ?? '');
                              setPage(1);
                            }}
                            className="font-mono text-[11px] text-slate-400 hover:text-[#9f7b16] hover:underline dark:hover:text-[#E2C15A]"
                          >
                            {card.batchCode}
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {getCardServiceLabel(card)}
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

            <div className="divide-y divide-[#b89024]/25 md:hidden dark:divide-[#D4AF37]/18">
              {paginatedRows.map((card) => (
                <div key={card.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="break-all font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {card.serialNumber}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {getCardServiceLabel(card)}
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
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#D4AF37]/28 dark:text-slate-200"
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
          subtitle={selectedCard ? getCardServiceLabel(selectedCard) : undefined}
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

              <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#b89024]/30 bg-slate-50/70 p-4 text-xs sm:grid-cols-2 dark:border-[#D4AF37]/24 dark:bg-slate-800/40">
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

              <div className="space-y-2 rounded-xl border border-[#b89024]/30 p-4 text-xs dark:border-[#D4AF37]/24">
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

              <div className="space-y-1.5 rounded-xl border border-[#b89024]/35 bg-[#fbf6e6] p-4 text-xs dark:border-[#D4AF37]/30 dark:bg-[#161309]">
                <div className="flex items-center gap-1.5 font-semibold text-[#61480a] dark:text-[#F5E9C6]">
                  <Lock className="h-3.5 w-3.5" />
                  <span>{t.cards.tokenSecurityNote}</span>
                </div>
                <p className="text-[#785b0f] dark:text-[#F5E9C6]">
                  {selectedCard.tokenIssuanceStatus === 'backend_pending'
                    ? t.cards.tokenBackendPending
                    : t.cards.tokenIssuedServerOnly}
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5 border-t border-[#b89024]/30 pt-4 dark:border-[#D4AF37]/24">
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
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg border border-[#b89024]/30 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:flex-initial dark:border-[#D4AF37]/28 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    <span>{t.cards.retireCard}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </SlideOverDrawer>

        {/* Simplified Auto Batch Creation Modal (via admin_create_card_batch_auto) */}
        <Modal
          open={batchModalOpen}
          onClose={() => setBatchModalOpen(false)}
          title={t.cards.createBatch}
          subtitle={t.cards.autoBatchNote}
          maxWidthClass="max-w-lg"
        >
          <form onSubmit={handleCreateBatch} className="space-y-4 text-xs">
            {activeServices.length === 0 ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{t.cards.noActiveServices}</span>
              </div>
            ) : (
              <>
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    {t.cards.service}
                  </label>
                  <select
                    required
                    value={batchServiceId}
                    onChange={(e) => setBatchServiceId(e.target.value)}
                    disabled={submittingBatch}
                    className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-slate-900 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {activeServices.map((srv) => (
                      <option key={srv.id} value={srv.id}>
                        {language === 'ar'
                          ? srv.nameAr || srv.nameEn || srv.serviceCode
                          : srv.nameEn || srv.nameAr || srv.serviceCode}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      {t.cards.cardCountLabel}
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      max={5000}
                      step={1}
                      dir="ltr"
                      disabled={submittingBatch}
                      value={batchCardCountInput}
                      onChange={(e) => setBatchCardCountInput(e.target.value)}
                      className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 font-mono text-slate-900 tabular-nums focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      {t.cards.initialStatusLabel}
                    </label>
                    <select
                      value={batchInitialStatus}
                      disabled={submittingBatch}
                      onChange={(e) =>
                        setBatchInitialStatus(e.target.value as 'available' | 'reserved')
                      }
                      className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-slate-900 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="available">{t.statuses.card.available}</option>
                      <option value="reserved">{t.statuses.card.reserved}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    {t.cards.notesOptionalLabel}
                  </label>
                  <textarea
                    rows={3}
                    disabled={submittingBatch}
                    value={batchNotes}
                    onChange={(e) => setBatchNotes(e.target.value)}
                    placeholder={t.cards.notesPlaceholder}
                    className="w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </>
            )}

            {batchFormError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="break-words">{batchFormError}</span>
              </div>
            )}

            <div className="flex flex-col-reverse gap-2.5 border-t border-[#b89024]/30 pt-3 sm:flex-row sm:justify-end sm:gap-2 dark:border-[#D4AF37]/24">
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 px-4 py-2 font-medium text-slate-700 sm:min-h-0 sm:w-auto dark:border-[#D4AF37]/28 dark:text-slate-200"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={
                  activeServices.length === 0 ||
                  parsedCardCount === null ||
                  submittingBatch ||
                  !batchServiceId
                }
                className="min-h-[44px] w-full rounded-lg bg-[#D4AF37] px-4 py-2 font-medium text-[#070709] font-semibold hover:bg-[#E2C15A] disabled:opacity-50 sm:min-h-0 sm:w-auto"
              >
                {submittingBatch
                  ? t.common.saving
                  : `${t.common.create}${parsedCardCount ? ` (${parsedCardCount})` : ''}`}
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

        <ConfirmDialog
          open={confirmCloseBatchOpen}
          onClose={() => setConfirmCloseBatchOpen(false)}
          onConfirm={() => {
            setCreatedBatchSession(null);
            setPdfError(null);
            setPdfProgress(null);
            setConfirmCloseBatchOpen(false);
          }}
          title={t.cards.confirmCloseBatchTitle}
          description={t.cards.confirmCloseBatchDesc}
          targetLabel={createdBatchSession?.result.batchCode}
          danger
        />
      </div>

      {/* Print Sheet (Visible strictly during print; renders QR graphic + serial number only) */}
      {createdBatchSession && createdBatchSession.result.cards.length > 0 && (
        <section className="hidden bg-white text-slate-900 print:block">
          <div className="mb-4 flex items-center justify-between border-b border-slate-300 pb-2 text-xs">
            <div>
              <div className="text-sm font-bold">{t.cards.printSheetHeader}</div>
              <div>
                {language === 'ar'
                  ? createdBatchSession.serviceNameAr
                  : createdBatchSession.serviceNameEn}{' '}
                · <span className="font-mono">{createdBatchSession.result.batchCode}</span>
              </div>
            </div>
            <div className="font-mono tabular-nums">
              {t.cards.createdCountLabel}: {createdBatchSession.result.createdCount}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {createdBatchSession.result.cards.map((item) => {
              const qrPayload = item.publicUrl.trim() || item.qrToken.trim();
              return (
                <div
                  key={item.id || item.serialNumber}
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
                  <div className="mt-0.5 text-[9px] text-slate-600">
                    {language === 'ar'
                      ? createdBatchSession.serviceNameAr
                      : createdBatchSession.serviceNameEn}
                  </div>
                  {createdBatchSession.result.batchCode && (
                    <div dir="ltr" className="mt-0.5 break-all font-mono text-[8px] text-slate-500">
                      {createdBatchSession.result.batchCode}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
