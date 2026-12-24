import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  LayoutGrid,
  Link2,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Power,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Store,
  Unlink,
} from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { Modal } from '@/src/components/Modal';
import { QrCameraScanner } from '@/src/components/QrCameraScanner';
import { StatusTag } from '@/src/components/StatusTag';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useToast } from '@/src/hooks/useToast';
import type { TranslationDictionary } from '@/src/i18n/ar';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { SupabaseIntegrationError } from '@/src/lib/supabase';
import {
  QR_PICKER_PAGE_SIZE,
  restaurantTablesService,
  validateRestaurantTableForm,
} from '@/src/services/restaurantTablesService';
import type {
  AssignableQrCard,
  RestaurantRegistrationStatus,
  RestaurantTableArchiveFilter,
  RestaurantTableFormInput,
  RestaurantTablePermissionContext,
  RestaurantTableRecord,
  RestaurantTableValidationErrorCode,
  TableRestaurantOption,
  ValidatedScannedQrCard,
} from '@/src/types';
import { formatNumber } from '@/src/utils/formatters';
import { getRestaurantStatusTone } from '@/src/utils/statusHelpers';

const ALL_STATUSES: RestaurantRegistrationStatus[] = [
  'approved',
  'suspended',
  'pending',
  'rejected',
];

const inputClass =
  'w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#D4AF37] focus:outline-none dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-slate-100';

const primaryBtnClass =
  'inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#070709] transition-colors hover:bg-[#E2C15A] disabled:cursor-not-allowed disabled:opacity-60';

const secondaryBtnClass =
  'inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-[#D4AF37]/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-[#D4AF37]/12';

const dangerBtnClass =
  'inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-red-300/70 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-red-950/40';

type FormFieldErrors = Partial<
  Record<'tableNumber' | 'tableName' | 'sortOrder', RestaurantTableValidationErrorCode>
>;

type PendingTableConfirm =
  | { type: 'archive'; table: RestaurantTableRecord }
  | { type: 'restore'; table: RestaurantTableRecord }
  | { type: 'toggle'; table: RestaurantTableRecord; nextIsActive: boolean }
  | { type: 'unlinkQr'; table: RestaurantTableRecord }
  | null;

function createEmptyTableForm(defaultSortOrder = 0): RestaurantTableFormInput {
  return {
    tableNumber: '',
    tableName: '',
    sortOrder: defaultSortOrder,
    isActive: true,
  };
}

function formatTableActionError(err: unknown, t: TranslationDictionary): string {
  if (err instanceof SupabaseIntegrationError) {
    switch (err.code) {
      case 'QR_PERMISSION_REQUIRED':
        return t.restaurantTables.messages.qrPermissionHint;
      case 'QR_SCAN_REQUIRED':
        return t.restaurantTables.messages.qrScanRequiredHint;
      case 'QR_FORMAT_INVALID':
        return t.restaurantTables.messages.qrFormatInvalidHint;
      case 'QR_CARD_NOT_FOUND':
        return t.restaurantTables.messages.qrNotFoundHint;
      case 'QR_CARD_WRONG_SERVICE':
        return t.restaurantTables.messages.qrWrongServiceHint;
      case 'QR_CARD_UNAVAILABLE':
        return t.restaurantTables.messages.qrUnavailableHint;
      case 'QR_CARD_INVALID':
        return t.restaurantTables.messages.qrInvalidHint;
      case '23505':
        return t.restaurantTables.messages.qrDuplicateHint;
      case 'CONCURRENCY_CONFLICT':
        return t.restaurantTables.messages.conflictHint;
      case 'VALIDATION_ERROR':
        return t.restaurantTables.messages.actionError;
      default:
        if (err.isPermissionError) {
          return t.restaurantTables.messages.rlsHint;
        }
        return err.message;
    }
  }
  return err instanceof Error ? err.message : t.restaurantTables.messages.actionError;
}

export function RestaurantTablesPage() {
  const { language, t } = useLanguage();
  const { hasPermission } = useCurrentAdmin();
  const { pushToast } = useToast();

  const notify = useCallback(
    (title: string, variant: 'success' | 'error' | 'info' | 'warning') => {
      pushToast({ title, variant });
    },
    [pushToast],
  );

  const canManageRestaurants = hasPermission('restaurants.manage');
  const canManageCards = canManageRestaurants && hasPermission('cards.manage');

  const perms = useMemo<RestaurantTablePermissionContext>(
    () => ({
      canManageRestaurants,
      canManageCards,
    }),
    [canManageRestaurants, canManageCards],
  );

  // Restaurant selector state
  const [restaurants, setRestaurants] = useState<TableRestaurantOption[]>([]);
  const [restaurantsLoading, setRestaurantsLoading] = useState(canManageRestaurants);
  const [restaurantsError, setRestaurantsError] = useState<string | null>(null);
  const [restaurantsPermError, setRestaurantsPermError] = useState(false);

  const [restaurantSearch, setRestaurantSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<RestaurantRegistrationStatus | 'all'>('approved');
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string | null>(null);

  // Tables list state
  const [tables, setTables] = useState<RestaurantTableRecord[]>([]);
  const [tablesLoading, setTablesLoading] = useState(false);
  const [tablesError, setTablesError] = useState<string | null>(null);
  const [tablesPermError, setTablesPermError] = useState(false);

  const [tableSearch, setTableSearch] = useState('');
  const [archiveFilter, setArchiveFilter] = useState<RestaurantTableArchiveFilter>('active');

  // Create/Edit Table Modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<RestaurantTableRecord | null>(null);
  const [formState, setFormState] = useState<RestaurantTableFormInput>(createEmptyTableForm(0));
  const [formErrors, setFormErrors] = useState<FormFieldErrors>({});
  const [formSubmitError, setFormSubmitError] = useState<string | null>(null);
  const [formSaving, setFormSaving] = useState(false);

  // Mandatory QR Scan state for Create Table (holds ONLY cardId, serialNumber, status — never raw QR payload)
  const [scannedCard, setScannedCard] = useState<ValidatedScannedQrCard | null>(null);
  const [scanValidating, setScanValidating] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  // Confirmation dialog state
  const [pendingConfirm, setPendingConfirm] = useState<PendingTableConfirm>(null);

  // QR Card Picker Modal state (for changing/linking QR on existing tables; requires canManageCards)
  const [qrPickerTable, setQrPickerTable] = useState<RestaurantTableRecord | null>(null);
  const [assignedCardIds, setAssignedCardIds] = useState<Set<string>>(() => new Set());
  const [qrSearchDraft, setQrSearchDraft] = useState('');
  const [qrSearchApplied, setQrSearchApplied] = useState('');
  const [qrPage, setQrPage] = useState(0);
  const [qrCards, setQrCards] = useState<AssignableQrCard[]>([]);
  const [qrHasMore, setQrHasMore] = useState(false);
  const [qrTotalCount, setQrTotalCount] = useState<number | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrPermError, setQrPermError] = useState(false);
  const [cardPendingLink, setCardPendingLink] = useState<AssignableQrCard | null>(null);
  const [qrLinking, setQrLinking] = useState(false);

  // Monotonic sequence counters to guard against stale responses
  const tablesSeqRef = useRef(0);
  const qrPickerSeqRef = useRef(0);
  const scanSeqRef = useRef(0);

  const selectedRestaurant = useMemo(
    () => restaurants.find((r) => r.id === selectedRestaurantId) ?? null,
    [restaurants, selectedRestaurantId],
  );

  const restaurantStatusLabel = useCallback(
    (status: RestaurantRegistrationStatus) => t.statuses.restaurant[status],
    [t.statuses.restaurant],
  );

  const resetScanState = useCallback(() => {
    scanSeqRef.current += 1;
    setScannedCard(null);
    setScanValidating(false);
    setScanError(null);
  }, []);

  const closeFormModal = useCallback(() => {
    resetScanState();
    setFormOpen(false);
    setEditingTable(null);
    setFormErrors({});
    setFormSubmitError(null);
  }, [resetScanState]);

  const loadRestaurants = useCallback(async () => {
    if (!canManageRestaurants) {
      setRestaurants([]);
      setRestaurantsLoading(false);
      return;
    }

    setRestaurantsLoading(true);
    setRestaurantsError(null);
    setRestaurantsPermError(false);
    try {
      const res = await restaurantTablesService.listRestaurants(perms);
      setRestaurants(res.data);
    } catch (err) {
      setRestaurantsError(formatTableActionError(err, t));
      setRestaurantsPermError(
        err instanceof SupabaseIntegrationError ? err.isPermissionError : false,
      );
    } finally {
      setRestaurantsLoading(false);
    }
  }, [canManageRestaurants, perms, t]);

  useEffect(() => {
    void loadRestaurants();
  }, [loadRestaurants]);

  const loadTablesForRestaurant = useCallback(
    async (restaurantId: string) => {
      if (!canManageRestaurants) return;
      const seq = ++tablesSeqRef.current;
      setTablesLoading(true);
      setTablesError(null);
      setTablesPermError(false);
      try {
        const res = await restaurantTablesService.listTables(restaurantId, perms);
        if (seq !== tablesSeqRef.current) return;
        setTables(res.data);
      } catch (err) {
        if (seq !== tablesSeqRef.current) return;
        setTablesError(formatTableActionError(err, t));
        setTablesPermError(
          err instanceof SupabaseIntegrationError ? err.isPermissionError : false,
        );
      } finally {
        if (seq === tablesSeqRef.current) {
          setTablesLoading(false);
        }
      }
    },
    [canManageRestaurants, perms, t],
  );

  const closeQrPicker = useCallback(() => {
    qrPickerSeqRef.current += 1;
    setQrPickerTable(null);
    setCardPendingLink(null);
    setQrSearchDraft('');
    setQrSearchApplied('');
    setQrPage(0);
    setQrCards([]);
    setQrHasMore(false);
    setQrTotalCount(null);
    setQrError(null);
    setQrPermError(false);
    setQrLoading(false);
  }, []);

  const handleSelectRestaurant = (restaurantId: string) => {
    if (restaurantId === selectedRestaurantId) return;
    tablesSeqRef.current += 1;
    setSelectedRestaurantId(restaurantId);
    setTables([]);
    setTablesError(null);
    setTablesPermError(false);
    setTableSearch('');
    setArchiveFilter('active');
    closeFormModal();
    setFormState(createEmptyTableForm(0));
    setPendingConfirm(null);
    setAssignedCardIds(new Set());
    closeQrPicker();
    void loadTablesForRestaurant(restaurantId);
  };

  // Filtered restaurants
  const filteredRestaurants = useMemo(() => {
    const q = restaurantSearch.trim().toLowerCase();
    return restaurants.filter((rest) => {
      if (statusFilter !== 'all' && rest.registrationStatus !== statusFilter) {
        return false;
      }
      if (q) {
        const nameMatch = rest.restaurantName.toLowerCase().includes(q);
        const legalMatch = (rest.legalName ?? '').toLowerCase().includes(q);
        if (!nameMatch && !legalMatch) return false;
      }
      return true;
    });
  }, [restaurants, restaurantSearch, statusFilter]);

  // Stats
  const stats = useMemo(() => {
    let active = 0;
    let archived = 0;
    let linked = 0;
    for (const row of tables) {
      if (row.archivedAt) {
        archived += 1;
      } else if (row.isActive) {
        active += 1;
      }
      if (row.qrCardId) {
        linked += 1;
      }
    }
    return {
      total: tables.length,
      active,
      archived,
      linked,
      unlinked: tables.length - linked,
    };
  }, [tables]);

  // Filtered tables
  const filteredTables = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return tables.filter((row) => {
      if (archiveFilter === 'active' && row.archivedAt) return false;
      if (archiveFilter === 'archived' && !row.archivedAt) return false;
      if (q) {
        const numMatch = row.tableNumber.toLowerCase().includes(q);
        const nameMatch = (row.tableName ?? '').toLowerCase().includes(q);
        if (!numMatch && !nameMatch) return false;
      }
      return true;
    });
  }, [tables, tableSearch, archiveFilter]);

  // Create/Edit modal openers
  const openCreateModal = () => {
    if (!selectedRestaurantId || !canManageCards) return;
    const nextSortOrder =
      tables.length > 0 ? Math.max(...tables.map((row) => row.sortOrder)) + 1 : 0;
    setEditingTable(null);
    setFormState(createEmptyTableForm(nextSortOrder));
    setFormErrors({});
    setFormSubmitError(null);
    resetScanState();
    setFormOpen(true);
  };

  const openEditModal = (table: RestaurantTableRecord) => {
    setEditingTable(table);
    setFormState({
      tableNumber: table.tableNumber,
      tableName: table.tableName ?? '',
      sortOrder: table.sortOrder,
      isActive: table.isActive,
    });
    setFormErrors({});
    setFormSubmitError(null);
    resetScanState();
    setFormOpen(true);
  };

  // Validate scanned QR code via public.admin_validate_restaurant_table_qr_scan
  const handleQrDecoded = useCallback(
    async (rawQrPayload: string) => {
      if (!canManageCards) {
        setScanError(t.restaurantTables.messages.qrPermissionHint);
        return;
      }

      const seq = ++scanSeqRef.current;
      setScanValidating(true);
      setScanError(null);
      setScannedCard(null);

      // Copy into a local variable only for the RPC call; never log, cache, or persist it.
      let payloadToVerify: string | null = rawQrPayload;
      try {
        const verified = await restaurantTablesService.validateQrScan(payloadToVerify, perms);
        if (seq !== scanSeqRef.current) return;
        setScannedCard(verified);
      } catch (err) {
        if (seq !== scanSeqRef.current) return;
        setScannedCard(null);
        setScanError(formatTableActionError(err, t));
      } finally {
        // Clear raw QR payload reference immediately after validation completes.
        payloadToVerify = null;
        if (seq === scanSeqRef.current) {
          setScanValidating(false);
        }
      }
    },
    [canManageCards, perms, t],
  );

  const handleSaveTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRestaurantId || formSaving) return;

    const validation = validateRestaurantTableForm(formState);
    if (!validation.valid) {
      setFormErrors(validation.errors);
      setFormSubmitError(null);
      return;
    }

    setFormErrors({});
    setFormSubmitError(null);

    if (!editingTable) {
      if (!canManageCards) {
        setFormSubmitError(t.restaurantTables.messages.qrPermissionHint);
        return;
      }
      if (!scannedCard?.cardId) {
        setFormSubmitError(t.restaurantTables.messages.qrScanRequiredHint);
        return;
      }
    }

    setFormSaving(true);
    try {
      if (editingTable) {
        await restaurantTablesService.updateTable(
          selectedRestaurantId,
          editingTable.id,
          formState,
          editingTable.updatedAt,
          perms,
        );
        notify(t.restaurantTables.messages.updateSuccess, 'success');
      } else {
        await restaurantTablesService.createTable(
          selectedRestaurantId,
          formState,
          scannedCard!.cardId,
          perms,
        );
        notify(t.restaurantTables.messages.createSuccess, 'success');
      }
      closeFormModal();
      await loadTablesForRestaurant(selectedRestaurantId);
    } catch (err) {
      // Keep modal open on failure; if duplicate/invalid QR during INSERT, require rescan.
      setFormSubmitError(formatTableActionError(err, t));
      if (
        !editingTable &&
        err instanceof SupabaseIntegrationError &&
        (err.code === '23505' ||
          err.code === 'QR_CARD_INVALID' ||
          err.code === 'QR_CARD_UNAVAILABLE' ||
          err.code === 'QR_CARD_WRONG_SERVICE' ||
          err.code === 'QR_CARD_NOT_FOUND')
      ) {
        setScannedCard(null);
      }
    } finally {
      setFormSaving(false);
    }
  };

  // Toggle active, Archive/Restore, Unlink QR confirmed handlers
  const executePendingConfirm = async () => {
    if (!pendingConfirm || !selectedRestaurantId) return;
    const action = pendingConfirm;

    try {
      if (action.type === 'archive') {
        await restaurantTablesService.setTableArchived(
          selectedRestaurantId,
          action.table.id,
          true,
          action.table.updatedAt,
          perms,
        );
        notify(t.restaurantTables.messages.archiveSuccess, 'success');
      } else if (action.type === 'restore') {
        await restaurantTablesService.setTableArchived(
          selectedRestaurantId,
          action.table.id,
          false,
          action.table.updatedAt,
          perms,
        );
        notify(t.restaurantTables.messages.restoreSuccess, 'success');
      } else if (action.type === 'toggle') {
        await restaurantTablesService.toggleTableActive(
          selectedRestaurantId,
          action.table.id,
          action.nextIsActive,
          action.table.updatedAt,
          perms,
        );
        notify(t.restaurantTables.messages.toggleSuccess, 'success');
      } else if (action.type === 'unlinkQr') {
        if (!canManageCards) {
          notify(t.restaurantTables.messages.qrPermissionHint, 'error');
          return;
        }
        await restaurantTablesService.unlinkQrCard(
          selectedRestaurantId,
          action.table.id,
          action.table.updatedAt,
          perms,
        );
        notify(t.restaurantTables.messages.unlinkSuccess, 'success');
      }
      await loadTablesForRestaurant(selectedRestaurantId);
    } catch (err) {
      notify(formatTableActionError(err, t), 'error');
    }
  };

  // QR Picker loader for existing tables (strictly guarded by canManageCards)
  const loadQrCardsPage = useCallback(
    async (restaurantServiceId: string, page: number, search: string) => {
      if (!canManageCards) return;
      const seq = ++qrPickerSeqRef.current;
      setQrLoading(true);
      setQrError(null);
      setQrPermError(false);

      try {
        const assignedSet = await restaurantTablesService.listAssignedQrCardIds(perms);
        if (seq !== qrPickerSeqRef.current) return;
        setAssignedCardIds(assignedSet);

        const pageRes = await restaurantTablesService.listAssignableQrCardsPage(
          {
            restaurantServiceId,
            assignedCardIds: assignedSet,
            search: search.trim() || undefined,
            page,
            limit: QR_PICKER_PAGE_SIZE,
          },
          perms,
        );
        if (seq !== qrPickerSeqRef.current) return;

        setQrCards(pageRes.cards);
        setQrPage(pageRes.page);
        setQrHasMore(pageRes.hasMore);
        setQrTotalCount(pageRes.totalCount);
      } catch (err) {
        if (seq !== qrPickerSeqRef.current) return;
        setQrError(formatTableActionError(err, t));
        setQrPermError(
          err instanceof SupabaseIntegrationError
            ? err.isPermissionError || err.code === 'QR_PERMISSION_REQUIRED'
            : false,
        );
      } finally {
        if (seq === qrPickerSeqRef.current) {
          setQrLoading(false);
        }
      }
    },
    [canManageCards, perms, t],
  );

  const openQrPicker = (table: RestaurantTableRecord) => {
    if (!canManageCards || !selectedRestaurant?.serviceId) return;
    setQrPickerTable(table);
    setCardPendingLink(null);
    setQrSearchDraft('');
    setQrSearchApplied('');
    setQrPage(0);
    setQrCards([]);
    setQrHasMore(false);
    setQrTotalCount(null);
    setQrError(null);
    setQrPermError(false);
    void loadQrCardsPage(selectedRestaurant.serviceId, 0, '');
  };

  const handleQrSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageCards || !selectedRestaurant?.serviceId) return;
    const nextSearch = qrSearchDraft.trim();
    setQrSearchApplied(nextSearch);
    void loadQrCardsPage(selectedRestaurant.serviceId, 0, nextSearch);
  };

  const handleQrPageChange = (nextPage: number) => {
    if (!canManageCards || !selectedRestaurant?.serviceId || nextPage < 0) return;
    void loadQrCardsPage(selectedRestaurant.serviceId, nextPage, qrSearchApplied);
  };

  const handleConfirmLinkQr = async () => {
    if (
      !canManageCards ||
      !selectedRestaurant ||
      !selectedRestaurant.serviceId ||
      !qrPickerTable ||
      !cardPendingLink ||
      qrLinking
    ) {
      return;
    }

    setQrLinking(true);
    try {
      await restaurantTablesService.assignQrCard(
        selectedRestaurant.id,
        qrPickerTable.id,
        cardPendingLink,
        selectedRestaurant.serviceId,
        qrPickerTable.updatedAt,
        perms,
      );
      notify(t.restaurantTables.messages.linkSuccess, 'success');
      setCardPendingLink(null);
      closeQrPicker();
      await loadTablesForRestaurant(selectedRestaurant.id);
    } catch (err) {
      notify(formatTableActionError(err, t), 'error');
      setCardPendingLink(null);
      await loadQrCardsPage(selectedRestaurant.serviceId, qrPage, qrSearchApplied);
      await loadTablesForRestaurant(selectedRestaurant.id);
    } finally {
      setQrLinking(false);
    }
  };

  // Hard permission gate
  if (!canManageRestaurants) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-red-300/60 bg-white px-6 py-12 text-center dark:border-red-900/60 dark:bg-slate-900">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-[#F5E9C6]">
          {t.restaurantTables.accessDeniedTitle}
        </h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          {t.restaurantTables.accessDeniedDesc}
        </p>
      </div>
    );
  }

  const createDisabledMissingQr = !editingTable && (!scannedCard || scanValidating);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="rounded-xl border border-[#b89024]/30 bg-white p-5 dark:border-[#D4AF37]/25 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#D4AF37]/15 text-[#9f7b16] dark:bg-[#D4AF37]/15 dark:text-[#E2C15A]">
                <LayoutGrid className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-lg font-bold text-slate-900 sm:text-xl dark:text-[#F5E9C6]">
                  {t.restaurantTables.pageTitle}
                </h1>
                <p className="mt-0.5 text-xs text-slate-500 sm:text-sm dark:text-slate-400">
                  {t.restaurantTables.pageSubtitle}
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              void loadRestaurants();
              if (selectedRestaurantId) {
                void loadTablesForRestaurant(selectedRestaurantId);
              }
            }}
            className={secondaryBtnClass}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{t.restaurantTables.restaurantSelector.refreshButton}</span>
          </button>
        </div>

        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#b89024]/25 bg-[#D4AF37]/8 px-3.5 py-2.5 text-xs text-slate-700 dark:border-[#D4AF37]/20 dark:bg-[#D4AF37]/10 dark:text-[#F5E9C6]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
          <span>{t.restaurantTables.scopeNotice}</span>
        </div>

        {!canManageCards && (
          <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-amber-300/70 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-0.5">
              <p className="font-semibold">{t.restaurantTables.qrPermissionNoticeTitle}</p>
              <p className="text-amber-800 dark:text-amber-300">
                {t.restaurantTables.qrPermissionNoticeDesc}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Restaurant Picker Sidebar */}
        <aside className="rounded-xl border border-[#b89024]/30 bg-white p-4 lg:col-span-4 xl:col-span-3 dark:border-[#D4AF37]/25 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
              <Store className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />
              <span>{t.restaurantTables.restaurantSelector.title}</span>
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {formatNumber(filteredRestaurants.length, language)}
            </span>
          </div>

          <div className="mt-3 space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={restaurantSearch}
                onChange={(e) => setRestaurantSearch(e.target.value)}
                placeholder={t.restaurantTables.restaurantSelector.searchPlaceholder}
                className={`${inputClass} ps-9`}
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as RestaurantRegistrationStatus | 'all')
              }
              className={inputClass}
              aria-label={t.restaurantTables.restaurantSelector.statusAll}
            >
              <option value="all">{t.restaurantTables.restaurantSelector.statusAll}</option>
              {ALL_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {restaurantStatusLabel(status)}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-4 max-h-[520px] space-y-2 overflow-y-auto pe-1">
            <DataStateWrapper
              loading={restaurantsLoading}
              error={restaurantsError}
              isPermissionError={restaurantsPermError}
              isEmpty={filteredRestaurants.length === 0}
              onRetry={() => void loadRestaurants()}
              onResetFilters={() => {
                setRestaurantSearch('');
                setStatusFilter('all');
              }}
              skeletonRows={4}
            >
              {filteredRestaurants.map((rest) => {
                const isSelected = rest.id === selectedRestaurantId;
                return (
                  <button
                    key={rest.id}
                    type="button"
                    onClick={() => handleSelectRestaurant(rest.id)}
                    className={`w-full rounded-lg border p-3 text-start transition-colors ${
                      isSelected
                        ? 'border-[#D4AF37] bg-[#D4AF37]/12 dark:border-[#D4AF37]/60 dark:bg-[#D4AF37]/15'
                        : 'border-[#b89024]/20 bg-slate-50/70 hover:border-[#b89024]/50 hover:bg-[#D4AF37]/5 dark:border-[#D4AF37]/15 dark:bg-slate-800/50 dark:hover:border-[#D4AF37]/35'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
                        {rest.restaurantName}
                      </span>
                      <StatusTag
                        label={restaurantStatusLabel(rest.registrationStatus)}
                        tone={getRestaurantStatusTone(rest.registrationStatus)}
                      />
                    </div>
                    {rest.legalName && (
                      <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                        {rest.legalName}
                      </p>
                    )}
                  </button>
                );
              })}
            </DataStateWrapper>
          </div>
        </aside>

        {/* Tables Workspace */}
        <section className="space-y-4 lg:col-span-8 xl:col-span-9">
          {!selectedRestaurant ? (
            <div className="flex min-h-[360px] flex-col items-center justify-center rounded-xl border border-dashed border-[#b89024]/40 bg-white px-6 py-12 text-center dark:border-[#D4AF37]/30 dark:bg-slate-900">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#D4AF37]/12 text-[#9f7b16] dark:text-[#E2C15A]">
                <LayoutGrid className="h-6 w-6" />
              </div>
              <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-[#F5E9C6]">
                {t.restaurantTables.restaurantSelector.selectPromptTitle}
              </h2>
              <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
                {t.restaurantTables.restaurantSelector.selectPromptDesc}
              </p>
            </div>
          ) : (
            <>
              {/* Selected Restaurant Header & Actions */}
              <div className="rounded-xl border border-[#b89024]/30 bg-white p-4 dark:border-[#D4AF37]/25 dark:bg-slate-900">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-base font-bold text-slate-900 dark:text-[#F5E9C6]">
                        {selectedRestaurant.restaurantName}
                      </h2>
                      <StatusTag
                        label={restaurantStatusLabel(selectedRestaurant.registrationStatus)}
                        tone={getRestaurantStatusTone(selectedRestaurant.registrationStatus)}
                      />
                    </div>
                    {selectedRestaurant.legalName && (
                      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                        {selectedRestaurant.legalName}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void loadTablesForRestaurant(selectedRestaurant.id)}
                      className={secondaryBtnClass}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>{t.restaurantTables.filters.refreshTables}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canManageCards}
                      title={!canManageCards ? t.restaurantTables.messages.qrPermissionHint : undefined}
                      onClick={openCreateModal}
                      className={primaryBtnClass}
                    >
                      <Plus className="h-4 w-4" />
                      <span>{t.restaurantTables.table.addTable}</span>
                    </button>
                  </div>
                </div>

                {canManageCards && !selectedRestaurant.serviceId && (
                  <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
                    <Info className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{t.restaurantTables.restaurantSelector.missingServiceNotice}</span>
                  </div>
                )}
              </div>

              {/* Summary Stats */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: t.restaurantTables.stats.total, value: stats.total },
                  { label: t.restaurantTables.stats.active, value: stats.active },
                  { label: t.restaurantTables.stats.archived, value: stats.archived },
                  { label: t.restaurantTables.stats.linked, value: stats.linked },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl border border-[#b89024]/25 bg-white p-3.5 dark:border-[#D4AF37]/20 dark:bg-slate-900"
                  >
                    <p className="text-xs text-slate-500 dark:text-slate-400">{stat.label}</p>
                    <p className="mt-1 text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">
                      {formatNumber(stat.value, language)}
                    </p>
                  </div>
                ))}
              </div>

              {/* Search & Archive Filter Bar */}
              <div className="flex flex-col gap-3 rounded-xl border border-[#b89024]/25 bg-white p-3.5 sm:flex-row sm:items-center dark:border-[#D4AF37]/20 dark:bg-slate-900">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    placeholder={t.restaurantTables.filters.searchPlaceholder}
                    className={`${inputClass} ps-9`}
                  />
                </div>
                <select
                  value={archiveFilter}
                  onChange={(e) =>
                    setArchiveFilter(e.target.value as RestaurantTableArchiveFilter)
                  }
                  className={`${inputClass} sm:w-56`}
                >
                  <option value="active">{t.restaurantTables.filters.archiveActive}</option>
                  <option value="archived">{t.restaurantTables.filters.archiveArchived}</option>
                  <option value="all">{t.restaurantTables.filters.archiveAll}</option>
                </select>
              </div>

              {/* Tables List */}
              <DataStateWrapper
                loading={tablesLoading}
                error={tablesError}
                isPermissionError={tablesPermError}
                isEmpty={filteredTables.length === 0}
                onRetry={() => void loadTablesForRestaurant(selectedRestaurant.id)}
                onResetFilters={() => {
                  setTableSearch('');
                  setArchiveFilter('all');
                }}
              >
                {/* Desktop Table View */}
                <div className="hidden overflow-hidden rounded-xl border border-[#b89024]/30 bg-white md:block dark:border-[#D4AF37]/25 dark:bg-slate-900">
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-sm">
                      <thead className="border-b border-[#b89024]/20 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-[#D4AF37]/15 dark:bg-slate-800/70 dark:text-slate-300">
                        <tr>
                          <th className="px-4 py-3 text-start">{t.restaurantTables.table.number}</th>
                          <th className="px-4 py-3 text-start">{t.restaurantTables.table.name}</th>
                          <th className="px-4 py-3 text-start">
                            {t.restaurantTables.table.sortOrder}
                          </th>
                          <th className="px-4 py-3 text-start">{t.restaurantTables.table.status}</th>
                          <th className="px-4 py-3 text-start">
                            {t.restaurantTables.table.qrStatus}
                          </th>
                          <th className="px-4 py-3 text-end">{t.restaurantTables.table.actions}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#b89024]/15 dark:divide-[#D4AF37]/10">
                        {filteredTables.map((row) => {
                          const isArchived = Boolean(row.archivedAt);
                          const isLinked = Boolean(row.qrCardId);
                          return (
                            <tr
                              key={row.id}
                              className="transition-colors hover:bg-[#D4AF37]/5 dark:hover:bg-[#D4AF37]/5"
                            >
                              <td className="px-4 py-3 font-semibold text-slate-900 dark:text-[#F5E9C6]">
                                {row.tableNumber}
                              </td>
                              <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                                {row.tableName ?? (
                                  <span className="text-xs italic text-slate-400">
                                    {t.restaurantTables.table.noName}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                                {formatNumber(row.sortOrder, language)}
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <StatusTag
                                    label={
                                      row.isActive
                                        ? t.restaurantTables.table.activeBadge
                                        : t.restaurantTables.table.inactiveBadge
                                    }
                                    tone={row.isActive ? 'success' : 'warning'}
                                  />
                                  {isArchived && (
                                    <StatusTag
                                      label={t.restaurantTables.table.archivedBadge}
                                      tone="danger"
                                    />
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <StatusTag
                                  label={
                                    isLinked
                                      ? t.restaurantTables.table.qrLinked
                                      : t.restaurantTables.table.qrUnlinked
                                  }
                                  tone={isLinked ? 'info' : 'warning'}
                                />
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex flex-wrap items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(row)}
                                    className={secondaryBtnClass}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    <span>{t.restaurantTables.table.edit}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPendingConfirm({
                                        type: 'toggle',
                                        table: row,
                                        nextIsActive: !row.isActive,
                                      })
                                    }
                                    className={secondaryBtnClass}
                                  >
                                    <Power className="h-3.5 w-3.5" />
                                    <span>
                                      {row.isActive
                                        ? t.restaurantTables.table.deactivate
                                        : t.restaurantTables.table.activate}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPendingConfirm({
                                        type: isArchived ? 'restore' : 'archive',
                                        table: row,
                                      })
                                    }
                                    className={isArchived ? secondaryBtnClass : dangerBtnClass}
                                  >
                                    {isArchived ? (
                                      <ArchiveRestore className="h-3.5 w-3.5" />
                                    ) : (
                                      <Archive className="h-3.5 w-3.5" />
                                    )}
                                    <span>
                                      {isArchived
                                        ? t.restaurantTables.table.restore
                                        : t.restaurantTables.table.archive}
                                    </span>
                                  </button>
                                  {canManageCards && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={!selectedRestaurant.serviceId}
                                        onClick={() => openQrPicker(row)}
                                        className={secondaryBtnClass}
                                      >
                                        <Link2 className="h-3.5 w-3.5" />
                                        <span>
                                          {isLinked
                                            ? t.restaurantTables.table.changeQr
                                            : t.restaurantTables.table.linkQr}
                                        </span>
                                      </button>
                                      {isLinked && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setPendingConfirm({ type: 'unlinkQr', table: row })
                                          }
                                          className={dangerBtnClass}
                                        >
                                          <Unlink className="h-3.5 w-3.5" />
                                          <span>{t.restaurantTables.table.unlinkQr}</span>
                                        </button>
                                      )}
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Mobile Card List View */}
                <div className="space-y-3 md:hidden">
                  {filteredTables.map((row) => {
                    const isArchived = Boolean(row.archivedAt);
                    const isLinked = Boolean(row.qrCardId);
                    return (
                      <div
                        key={row.id}
                        className="rounded-xl border border-[#b89024]/30 bg-white p-4 dark:border-[#D4AF37]/25 dark:bg-slate-900"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-base font-bold text-slate-900 dark:text-[#F5E9C6]">
                              {row.tableNumber}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {row.tableName ?? t.restaurantTables.table.noName}
                            </p>
                          </div>
                          <StatusTag
                            label={
                              isLinked
                                ? t.restaurantTables.table.qrLinked
                                : t.restaurantTables.table.qrUnlinked
                            }
                            tone={isLinked ? 'info' : 'warning'}
                          />
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                          <span>
                            {t.restaurantTables.table.sortOrder}:{' '}
                            {formatNumber(row.sortOrder, language)}
                          </span>
                          <StatusTag
                            label={
                              row.isActive
                                ? t.restaurantTables.table.activeBadge
                                : t.restaurantTables.table.inactiveBadge
                            }
                            tone={row.isActive ? 'success' : 'warning'}
                          />
                          {isArchived && (
                            <StatusTag
                              label={t.restaurantTables.table.archivedBadge}
                              tone="danger"
                            />
                          )}
                        </div>

                        <div className="mt-3 flex flex-wrap gap-2 border-t border-[#b89024]/15 pt-3 dark:border-[#D4AF37]/15">
                          <button
                            type="button"
                            onClick={() => openEditModal(row)}
                            className={secondaryBtnClass}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>{t.restaurantTables.table.edit}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingConfirm({
                                type: 'toggle',
                                table: row,
                                nextIsActive: !row.isActive,
                              })
                            }
                            className={secondaryBtnClass}
                          >
                            <Power className="h-3.5 w-3.5" />
                            <span>
                              {row.isActive
                                ? t.restaurantTables.table.deactivate
                                : t.restaurantTables.table.activate}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingConfirm({
                                type: isArchived ? 'restore' : 'archive',
                                table: row,
                              })
                            }
                            className={isArchived ? secondaryBtnClass : dangerBtnClass}
                          >
                            {isArchived ? (
                              <ArchiveRestore className="h-3.5 w-3.5" />
                            ) : (
                              <Archive className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {isArchived
                                ? t.restaurantTables.table.restore
                                : t.restaurantTables.table.archive}
                            </span>
                          </button>
                          {canManageCards && (
                            <>
                              <button
                                type="button"
                                disabled={!selectedRestaurant.serviceId}
                                onClick={() => openQrPicker(row)}
                                className={secondaryBtnClass}
                              >
                                <Link2 className="h-3.5 w-3.5" />
                                <span>
                                  {isLinked
                                    ? t.restaurantTables.table.changeQr
                                    : t.restaurantTables.table.linkQr}
                                </span>
                              </button>
                              {isLinked && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingConfirm({ type: 'unlinkQr', table: row })
                                  }
                                  className={dangerBtnClass}
                                >
                                  <Unlink className="h-3.5 w-3.5" />
                                  <span>{t.restaurantTables.table.unlinkQr}</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </DataStateWrapper>
            </>
          )}
        </section>
      </div>

      {/* Create / Edit Table Modal */}
      <Modal
        open={formOpen}
        onClose={() => {
          if (!formSaving) closeFormModal();
        }}
        title={
          editingTable
            ? t.restaurantTables.form.editTitle
            : t.restaurantTables.form.createTitle
        }
        subtitle={
          editingTable
            ? t.restaurantTables.form.editSubtitle
            : t.restaurantTables.form.createSubtitle
        }
      >
        <form onSubmit={(e) => void handleSaveTable(e)} className="space-y-4">
          {formSubmitError && (
            <div className="rounded-lg border border-red-300/60 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {formSubmitError}
            </div>
          )}

          {/* Mandatory Camera QR Scanner (Create mode ONLY) */}
          {!editingTable && canManageCards && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-[#F5E9C6]">
                  <QrCode className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />
                  <span>{t.restaurantTables.scanner.sectionTitle} *</span>
                </span>
                {scannedCard && !scanValidating && (
                  <button
                    type="button"
                    onClick={resetScanState}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#8a680d] hover:underline dark:text-[#E2C15A]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>{t.restaurantTables.scanner.rescanButton}</span>
                  </button>
                )}
              </div>

              {scanValidating && (
                <div className="flex items-center gap-2 rounded-lg border border-[#b89024]/30 bg-[#D4AF37]/10 px-3 py-2.5 text-xs font-medium text-[#8a680d] dark:border-[#D4AF37]/25 dark:text-[#E2C15A]">
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  <span>{t.restaurantTables.scanner.validating}</span>
                </div>
              )}

              {scannedCard && !scanValidating && (
                <div className="flex items-start gap-2.5 rounded-lg border border-emerald-300/70 bg-emerald-50 px-3 py-3 text-xs text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <div className="space-y-1">
                    <p className="font-semibold">{t.restaurantTables.scanner.verifiedTitle}</p>
                    <p>
                      <span className="text-emerald-800 dark:text-emerald-300">
                        {t.restaurantTables.scanner.verifiedSerialLabel}{' '}
                      </span>
                      <span className="font-mono font-bold">{scannedCard.serialNumber}</span>
                    </p>
                    <div className="flex items-center gap-1.5">
                      <span className="text-emerald-800 dark:text-emerald-300">
                        {t.restaurantTables.scanner.verifiedStatusLabel}
                      </span>
                      <StatusTag label={t.statuses.card[scannedCard.status]} tone="success" />
                    </div>
                  </div>
                </div>
              )}

              {scanError && !scanValidating && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-300/60 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                  {scanError}
                </div>
              )}

              {!scannedCard && (
                <QrCameraScanner
                  disabled={scanValidating || formSaving}
                  onDecoded={handleQrDecoded}
                  labels={{
                    permissionHint: t.restaurantTables.scanner.permissionHint,
                    permissionStatusLabel: t.restaurantTables.scanner.permissionStatusLabel,
                    permissionStates: t.restaurantTables.scanner.permissionStates,
                    deniedInstructions: t.restaurantTables.scanner.deniedInstructions,
                    startButton: t.restaurantTables.scanner.startButton,
                    stopButton: t.restaurantTables.scanner.stopButton,
                    starting: t.restaurantTables.scanner.starting,
                    scanningHint: t.restaurantTables.scanner.scanningHint,
                    errors: t.restaurantTables.scanner.errors,
                  }}
                />
              )}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t.restaurantTables.form.tableNumber} *
            </label>
            <input
              type="text"
              value={formState.tableNumber}
              onChange={(e) =>
                setFormState((prev) => ({ ...prev, tableNumber: e.target.value }))
              }
              placeholder={t.restaurantTables.form.tableNumberPlaceholder}
              maxLength={40}
              className={inputClass}
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {t.restaurantTables.form.tableNumberHint}
            </p>
            {formErrors.tableNumber && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {t.restaurantTables.form.validation[formErrors.tableNumber]}
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t.restaurantTables.form.tableName}
            </label>
            <input
              type="text"
              value={formState.tableName ?? ''}
              onChange={(e) =>
                setFormState((prev) => ({ ...prev, tableName: e.target.value }))
              }
              placeholder={t.restaurantTables.form.tableNamePlaceholder}
              maxLength={170}
              className={inputClass}
            />
            {formErrors.tableName && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {t.restaurantTables.form.validation[formErrors.tableName]}
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t.restaurantTables.form.sortOrder} *
            </label>
            <input
              type="number"
              min={0}
              step={1}
              value={formState.sortOrder}
              onChange={(e) =>
                setFormState((prev) => ({ ...prev, sortOrder: e.target.value }))
              }
              className={inputClass}
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {t.restaurantTables.form.sortOrderHint}
            </p>
            {formErrors.sortOrder && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {t.restaurantTables.form.validation[formErrors.sortOrder]}
              </p>
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#b89024]/25 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 dark:border-[#D4AF37]/20 dark:bg-slate-800/60 dark:text-slate-200">
            <input
              type="checkbox"
              checked={formState.isActive}
              onChange={(e) =>
                setFormState((prev) => ({ ...prev, isActive: e.target.checked }))
              }
              className="h-4 w-4 rounded border-slate-300 text-[#D4AF37] focus:ring-[#D4AF37]"
            />
            <span>{t.restaurantTables.form.isActive}</span>
          </label>

          {!editingTable && !scannedCard && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300">
              {t.restaurantTables.form.qrScanRequiredNote}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 border-t border-[#b89024]/20 pt-4 sm:flex-row sm:justify-end dark:border-[#D4AF37]/15">
            <button
              type="button"
              disabled={formSaving}
              onClick={closeFormModal}
              className={secondaryBtnClass}
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={formSaving || createDisabledMissingQr}
              className={primaryBtnClass}
            >
              {formSaving
                ? t.restaurantTables.form.saving
                : editingTable
                  ? t.restaurantTables.form.saveEdit
                  : t.restaurantTables.form.saveCreate}
            </button>
          </div>
        </form>
      </Modal>

      {/* QR Card Picker Modal (existing tables only; guarded by canManageCards) */}
      {canManageCards && (
        <Modal
          open={Boolean(qrPickerTable)}
          onClose={() => {
            if (!qrLinking) closeQrPicker();
          }}
          title={t.restaurantTables.qrPicker.title}
          subtitle={
            qrPickerTable
              ? `${qrPickerTable.tableNumber} — ${t.restaurantTables.qrPicker.subtitle}`
              : t.restaurantTables.qrPicker.subtitle
          }
          maxWidthClass="max-w-2xl"
        >
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-lg border border-[#b89024]/25 bg-[#D4AF37]/8 px-3 py-2 text-xs text-slate-700 dark:border-[#D4AF37]/20 dark:bg-[#D4AF37]/10 dark:text-[#F5E9C6]">
              <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
              <div className="space-y-0.5">
                <p>{t.restaurantTables.qrPicker.assignedNotice}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.restaurantTables.qrPicker.securityNote}
                </p>
              </div>
            </div>

            <form
              onSubmit={handleQrSearchSubmit}
              className="flex flex-col gap-2 sm:flex-row sm:items-center"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={qrSearchDraft}
                  onChange={(e) => setQrSearchDraft(e.target.value)}
                  placeholder={t.restaurantTables.qrPicker.searchPlaceholder}
                  className={`${inputClass} ps-9`}
                />
              </div>
              <button type="submit" disabled={qrLoading} className={primaryBtnClass}>
                <span>{t.restaurantTables.qrPicker.searchButton}</span>
              </button>
            </form>

            <DataStateWrapper
              loading={qrLoading}
              error={qrError}
              isPermissionError={qrPermError}
              isEmpty={qrCards.length === 0}
              onRetry={() => {
                if (selectedRestaurant?.serviceId) {
                  void loadQrCardsPage(selectedRestaurant.serviceId, qrPage, qrSearchApplied);
                }
              }}
              onResetFilters={() => {
                setQrSearchDraft('');
                setQrSearchApplied('');
                if (selectedRestaurant?.serviceId) {
                  void loadQrCardsPage(selectedRestaurant.serviceId, 0, '');
                }
              }}
              skeletonRows={4}
            >
              <div className="overflow-hidden rounded-lg border border-[#b89024]/25 dark:border-[#D4AF37]/20">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-[#b89024]/20 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-[#D4AF37]/15 dark:bg-slate-800/70 dark:text-slate-300">
                    <tr>
                      <th className="px-3.5 py-2.5 text-start">
                        {t.restaurantTables.qrPicker.serialNumber}
                      </th>
                      <th className="px-3.5 py-2.5 text-start">
                        {t.restaurantTables.qrPicker.status}
                      </th>
                      <th className="px-3.5 py-2.5 text-end">{t.restaurantTables.table.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#b89024]/15 dark:divide-[#D4AF37]/10">
                    {qrCards.map((card) => (
                      <tr key={card.id} className="hover:bg-[#D4AF37]/5">
                        <td className="px-3.5 py-2.5 font-mono text-xs font-semibold text-slate-900 dark:text-[#F5E9C6]">
                          {card.serialNumber}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <StatusTag label={t.statuses.card[card.status]} tone="success" />
                        </td>
                        <td className="px-3.5 py-2.5 text-end">
                          <button
                            type="button"
                            disabled={qrLinking || assignedCardIds.has(card.id)}
                            onClick={() => setCardPendingLink(card)}
                            className={primaryBtnClass}
                          >
                            <Link2 className="h-3.5 w-3.5" />
                            <span>{t.restaurantTables.qrPicker.selectButton}</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </DataStateWrapper>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#b89024]/20 pt-3 text-xs text-slate-600 dark:border-[#D4AF37]/15 dark:text-slate-300">
              <div className="flex items-center gap-2">
                <span>
                  {t.restaurantTables.qrPicker.pageLabel} {formatNumber(qrPage + 1, language)}
                </span>
                {qrTotalCount !== null && (
                  <span className="text-slate-500 dark:text-slate-400">
                    ({t.restaurantTables.qrPicker.totalLabel}{' '}
                    {formatNumber(qrTotalCount, language)})
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={qrLoading || qrPage === 0}
                  onClick={() => handleQrPageChange(qrPage - 1)}
                  className={secondaryBtnClass}
                >
                  <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" />
                  <span>{t.restaurantTables.qrPicker.prevPage}</span>
                </button>
                <button
                  type="button"
                  disabled={qrLoading || !qrHasMore}
                  onClick={() => handleQrPageChange(qrPage + 1)}
                  className={secondaryBtnClass}
                >
                  <span>{t.restaurantTables.qrPicker.nextPage}</span>
                  <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Confirmation Dialog for Archive / Restore / Toggle Active / Unlink QR */}
      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        onClose={() => setPendingConfirm(null)}
        onConfirm={() => void executePendingConfirm()}
        title={
          pendingConfirm?.type === 'archive'
            ? t.restaurantTables.dialogs.archiveTitle
            : pendingConfirm?.type === 'restore'
              ? t.restaurantTables.dialogs.restoreTitle
              : pendingConfirm?.type === 'unlinkQr'
                ? t.restaurantTables.dialogs.unlinkQrTitle
                : pendingConfirm?.nextIsActive
                  ? t.restaurantTables.dialogs.toggleActiveTitle
                  : t.restaurantTables.dialogs.toggleInactiveTitle
        }
        description={
          pendingConfirm?.type === 'archive'
            ? t.restaurantTables.dialogs.archiveDesc
            : pendingConfirm?.type === 'restore'
              ? t.restaurantTables.dialogs.restoreDesc
              : pendingConfirm?.type === 'unlinkQr'
                ? t.restaurantTables.dialogs.unlinkQrDesc
                : pendingConfirm?.nextIsActive
                  ? t.restaurantTables.dialogs.toggleActiveDesc
                  : t.restaurantTables.dialogs.toggleInactiveDesc
        }
        targetLabel={
          pendingConfirm
            ? `${pendingConfirm.table.tableNumber}${pendingConfirm.table.tableName ? ` — ${pendingConfirm.table.tableName}` : ''}`
            : undefined
        }
        danger={
          pendingConfirm?.type === 'archive' || pendingConfirm?.type === 'unlinkQr'
        }
        confirmLabel={
          pendingConfirm?.type === 'unlinkQr'
            ? t.restaurantTables.dialogs.confirmUnlinkButton
            : undefined
        }
      />

      {/* Explicit Confirmation Dialog before Linking QR Card on existing table */}
      <ConfirmDialog
        open={Boolean(cardPendingLink && qrPickerTable)}
        onClose={() => {
          if (!qrLinking) setCardPendingLink(null);
        }}
        onConfirm={() => void handleConfirmLinkQr()}
        title={t.restaurantTables.dialogs.confirmLinkQrTitle}
        description={t.restaurantTables.dialogs.confirmLinkQrDesc}
        targetLabel={
          cardPendingLink && qrPickerTable
            ? `${qrPickerTable.tableNumber} ← ${cardPendingLink.serialNumber}`
            : undefined
        }
        danger={false}
        confirmLabel={t.restaurantTables.dialogs.confirmLinkButton}
      />
    </div>
  );
}
