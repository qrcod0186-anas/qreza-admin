import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Edit3,
  Eye,
  ImageOff,
  Loader2,
  Lock,
  Mail,
  MapPin,
  PauseCircle,
  Phone,
  PlayCircle,
  RefreshCw,
  Search,
  Store,
} from 'lucide-react';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { Modal } from '@/src/components/Modal';
import { Pagination } from '@/src/components/Pagination';
import { SlideOverDrawer } from '@/src/components/SlideOverDrawer';
import { StatusTag } from '@/src/components/StatusTag';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { SupabaseIntegrationError } from '@/src/lib/supabase';
import {
  canTransitionRestaurantRecordStatus,
  filterRestaurantRecordsLocally,
  restaurantRecordsService,
  validateAndBuildRestaurantProfileUpdate,
  type RestaurantProfileValidationErrorCode,
} from '@/src/services/restaurantRecordsService';
import { getSafeImageUrl } from '@/src/services/restaurantsService';
import type {
  RestaurantProfileFieldKey,
  RestaurantProfileUpdateInput,
  RestaurantRecord,
  RestaurantRegistrationStatus,
} from '@/src/types';
import { formatDateOnly, formatDateTime, formatNumber } from '@/src/utils/formatters';
import { getRestaurantStatusTone } from '@/src/utils/statusHelpers';

const ALL_STATUSES: RestaurantRegistrationStatus[] = [
  'pending',
  'approved',
  'rejected',
  'suspended',
];

function SafeRecordImage({
  url,
  alt,
  fallbackLabel,
  className,
  iconClassName = 'h-5 w-5',
  variant = 'logo',
}: {
  url: string | null;
  alt: string;
  fallbackLabel: string;
  className: string;
  iconClassName?: string;
  variant?: 'logo' | 'banner';
}) {
  const safeUrl = getSafeImageUrl(url);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [safeUrl]);

  if (!safeUrl || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1 border border-[#b89024]/25 bg-slate-100/80 text-slate-400 dark:border-[#D4AF37]/20 dark:bg-slate-800/70 dark:text-slate-500 ${className}`}
        aria-label={fallbackLabel}
      >
        {failed ? <ImageOff className={iconClassName} /> : <Store className={iconClassName} />}
        {variant === 'banner' && (
          <span className="text-xs">{failed ? alt : fallbackLabel}</span>
        )}
      </div>
    );
  }

  return (
    <img
      src={safeUrl}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`border border-[#b89024]/25 object-cover dark:border-[#D4AF37]/20 ${className}`}
    />
  );
}

function toFormState(record: RestaurantRecord): RestaurantProfileUpdateInput {
  return {
    restaurantName: record.restaurantName,
    legalName: record.legalName ?? '',
    description: record.description ?? '',
    phone: record.phone ?? '',
    email: record.email ?? '',
    address: record.address ?? '',
    logoUrl: record.logoUrl ?? '',
    bannerUrl: record.bannerUrl ?? '',
  };
}

export function RestaurantRecordsPage() {
  const { language, t } = useLanguage();
  const { hasPermission } = useCurrentAdmin();
  const { pushToast } = useToast();

  const canManageRestaurants = hasPermission('restaurants.manage');

  const [records, setRecords] = useState<RestaurantRecord[]>([]);
  const [loading, setLoading] = useState(canManageRestaurants);
  const [error, setError] = useState<string | null>(null);
  const [isPermissionError, setIsPermissionError] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<RestaurantRegistrationStatus | 'all'>('all');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [selectedRecord, setSelectedRecord] = useState<RestaurantRecord | null>(null);

  // Edit profile modal state
  const [editingRecord, setEditingRecord] = useState<RestaurantRecord | null>(null);
  const [formState, setFormState] = useState<RestaurantProfileUpdateInput>({
    restaurantName: '',
    legalName: '',
    description: '',
    phone: '',
    email: '',
    address: '',
    logoUrl: '',
    bannerUrl: '',
  });
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<RestaurantProfileFieldKey, RestaurantProfileValidationErrorCode>>
  >({});

  // Suspend / reactivate dialog state
  const [statusTransitionTarget, setStatusTransitionTarget] = useState<{
    record: RestaurantRecord;
    nextStatus: 'suspended' | 'approved';
  } | null>(null);

  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadRecords = useCallback(async (): Promise<RestaurantRecord[] | null> => {
    if (!canManageRestaurants) {
      setRecords([]);
      setLoading(false);
      setError(null);
      setIsPermissionError(false);
      return null;
    }

    setLoading(true);
    setError(null);
    setIsPermissionError(false);
    try {
      const result = await restaurantRecordsService.listRestaurantRecords();
      setRecords(result.data);
      return result.data;
    } catch (err) {
      const message = err instanceof Error ? err.message : t.common.errorDescription;
      setError(message);
      setIsPermissionError(
        err instanceof SupabaseIntegrationError ? err.isPermissionError : false,
      );
      return null;
    } finally {
      setLoading(false);
    }
  }, [canManageRestaurants, t.common.errorDescription]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  const statusCounts = useMemo(() => {
    const counts: Record<RestaurantRegistrationStatus, number> = {
      pending: 0,
      approved: 0,
      rejected: 0,
      suspended: 0,
    };
    for (const row of records) {
      counts[row.registrationStatus] += 1;
    }
    return counts;
  }, [records]);

  const filteredRows = useMemo(
    () => filterRestaurantRecordsLocally(records, { search, status: statusFilter }),
    [records, search, statusFilter],
  );

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const paginatedRows = filteredRows.slice((page - 1) * pageSize, page * pageSize);

  const handleResetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setPage(1);
  };

  const syncSelectedAfterReload = (
    refreshed: RestaurantRecord[] | null,
    fallback: RestaurantRecord,
  ) => {
    const matched = refreshed?.find((r) => r.id === fallback.id) ?? fallback;
    if (selectedRecord?.id === fallback.id) {
      setSelectedRecord(matched);
    }
  };

  const formatActionError = (err: unknown, fallback: string): string => {
    if (err instanceof SupabaseIntegrationError) {
      if (err.isPermissionError) {
        return `${t.restaurantRecords.rlsErrorHint} (${err.message})`;
      }
      return err.message;
    }
    return err instanceof Error ? err.message : fallback;
  };

  const openEditModal = (record: RestaurantRecord) => {
    if (!canManageRestaurants) return;
    setEditingRecord(record);
    setFormState(toFormState(record));
    setFieldErrors({});
    setActionError(null);
  };

  const handleFieldChange = (field: RestaurantProfileFieldKey, value: string) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    setActionError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord || !canManageRestaurants || actionLoading) return;

    const validation = validateAndBuildRestaurantProfileUpdate(formState);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    setActionLoading(true);
    setActionError(null);
    setFieldErrors({});
    try {
      const verified = await restaurantRecordsService.updateRestaurantDetails(
        editingRecord.id,
        formState,
        editingRecord.registrationStatus,
      );
      const refreshed = await loadRecords();
      syncSelectedAfterReload(refreshed, verified);
      setEditingRecord(null);
      pushToast({
        variant: 'success',
        title: t.restaurantRecords.saveSuccess,
        description: verified.restaurantName,
      });
    } catch (err) {
      const message = formatActionError(err, t.restaurantRecords.saveError);
      setActionError(message);
      pushToast({
        variant: 'error',
        title: t.restaurantRecords.saveError,
        description: message,
      });
    } finally {
      setActionLoading(false);
    }
  };

  const openStatusTransition = (
    record: RestaurantRecord,
    nextStatus: 'suspended' | 'approved',
  ) => {
    if (!canManageRestaurants) return;
    if (!canTransitionRestaurantRecordStatus(record.registrationStatus, nextStatus)) return;
    setActionError(null);
    setStatusTransitionTarget({ record, nextStatus });
  };

  const handleConfirmStatusTransition = async () => {
    if (!statusTransitionTarget || !canManageRestaurants || actionLoading) return;
    const { record, nextStatus } = statusTransitionTarget;

    if (!canTransitionRestaurantRecordStatus(record.registrationStatus, nextStatus)) {
      return;
    }

    setActionLoading(true);
    setActionError(null);
    try {
      const verified =
        nextStatus === 'suspended'
          ? await restaurantRecordsService.suspendRestaurant(record.id, record.registrationStatus)
          : await restaurantRecordsService.reactivateRestaurant(
              record.id,
              record.registrationStatus,
            );

      const refreshed = await loadRecords();
      syncSelectedAfterReload(refreshed, verified);
      setStatusTransitionTarget(null);
      pushToast({
        variant: 'success',
        title:
          nextStatus === 'suspended'
            ? t.restaurantRecords.suspendSuccess
            : t.restaurantRecords.reactivateSuccess,
        description: verified.restaurantName,
      });
    } catch (err) {
      const fallback =
        nextStatus === 'suspended'
          ? t.restaurantRecords.suspendError
          : t.restaurantRecords.reactivateError;
      const message = formatActionError(err, fallback);
      setActionError(message);
      pushToast({
        variant: 'error',
        title: fallback,
        description: message,
      });
    } finally {
      setActionLoading(false);
    }
  };

  if (!canManageRestaurants) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-red-300/60 bg-white px-6 py-12 text-center dark:border-red-900/60 dark:bg-slate-900">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-[#F5E9C6]">
          {t.restaurantRecords.accessDeniedTitle}
        </h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          {t.restaurantRecords.accessDeniedDesc}
        </p>
        <div className="mt-4 inline-flex items-center rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-700 dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-[#E2C15A]">
          restaurants.manage
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">
            {t.restaurantRecords.title}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t.restaurantRecords.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadRecords()}
          disabled={loading}
          className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-lg border border-[#b89024]/35 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-[#D4AF37]/60 hover:bg-[#D4AF37]/10 disabled:opacity-50 sm:min-h-0 sm:w-auto dark:border-[#D4AF37]/30 dark:bg-slate-900 dark:text-[#F5E9C6] dark:hover:bg-[#D4AF37]/12"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{t.common.refresh}</span>
        </button>
      </div>

      {/* Phase 2 scope notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#b89024]/30 bg-white px-4 py-3 text-xs text-slate-600 dark:border-[#D4AF37]/24 dark:bg-slate-900 dark:text-slate-300">
        <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
        <span>{t.restaurantRecords.phaseScopeNote}</span>
      </div>

      {/* Status Summary Filter Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => {
            setStatusFilter('all');
            setPage(1);
          }}
          className={`rounded-xl border p-3 text-start transition-colors ${
            statusFilter === 'all'
              ? 'border-[#D4AF37] bg-[#fbf6e6] dark:bg-[#1c1608]'
              : 'border-[#b89024]/30 bg-white hover:bg-[#D4AF37]/5 dark:border-[#D4AF37]/22 dark:bg-slate-900 dark:hover:bg-[#D4AF37]/8'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {t.restaurantRecords.totalRecords}
          </div>
          <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-[#F5E9C6]">
            {formatNumber(records.length, language)}
          </div>
        </button>

        {ALL_STATUSES.map((st) => {
          const isSelected = statusFilter === st;
          const label =
            st === 'pending'
              ? t.restaurantRecords.pendingCount
              : st === 'approved'
                ? t.restaurantRecords.approvedCount
                : st === 'rejected'
                  ? t.restaurantRecords.rejectedCount
                  : t.restaurantRecords.suspendedCount;
          return (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatusFilter(st);
                setPage(1);
              }}
              className={`rounded-xl border p-3 text-start transition-colors ${
                isSelected
                  ? 'border-[#D4AF37] bg-[#fbf6e6] dark:bg-[#1c1608]'
                  : 'border-[#b89024]/30 bg-white hover:bg-[#D4AF37]/5 dark:border-[#D4AF37]/22 dark:bg-slate-900 dark:hover:bg-[#D4AF37]/8'
              }`}
            >
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {label}
              </div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-[#F5E9C6]">
                {formatNumber(statusCounts[st], language)}
              </div>
            </button>
          );
        })}
      </div>

      {/* Filters Toolbar */}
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
            placeholder={t.restaurantRecords.searchPlaceholder}
            className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-slate-50 py-2 ps-9 pe-3 text-xs text-slate-900 focus:border-[#D4AF37] focus:bg-white focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as RestaurantRegistrationStatus | 'all');
              setPage(1);
            }}
            aria-label={t.restaurantRecords.filterStatusLabel}
            className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="all">
              {t.restaurantRecords.registrationStatus}: {t.common.all}
            </option>
            {ALL_STATUSES.map((st) => (
              <option key={st} value={st}>
                {t.statuses.restaurant[st]}
              </option>
            ))}
          </select>

          {(search || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="min-h-[44px] whitespace-nowrap rounded-lg border border-[#b89024]/30 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 sm:min-h-0 dark:border-[#D4AF37]/28 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {t.common.resetFilters}
            </button>
          )}
        </div>
      </div>

      {/* Data Table & Mobile Cards */}
      <DataStateWrapper
        loading={loading}
        error={error}
        isPermissionError={isPermissionError}
        isEmpty={filteredRows.length === 0}
        onRetry={() => void loadRecords()}
        onResetFilters={search || statusFilter !== 'all' ? handleResetFilters : undefined}
      >
        <div className="overflow-hidden rounded-xl border border-[#b89024]/30 bg-white dark:border-[#D4AF37]/24 dark:bg-slate-900">
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-[#b89024]/30 bg-slate-50/80 text-slate-500 dark:border-[#D4AF37]/24 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">
                    {t.restaurantRecords.restaurantName}
                  </th>
                  <th className="px-4 py-3 text-start font-medium">{t.restaurantRecords.phone}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.restaurantRecords.email}</th>
                  <th className="px-4 py-3 text-start font-medium">
                    {t.restaurantRecords.address}
                  </th>
                  <th className="px-4 py-3 text-start font-medium">
                    {t.restaurantRecords.registrationStatus}
                  </th>
                  <th className="px-4 py-3 text-start font-medium">
                    {t.restaurantRecords.createdAt}
                  </th>
                  <th className="px-4 py-3 text-end font-medium">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#b89024]/18 dark:divide-[#D4AF37]/18">
                {paginatedRows.map((row) => (
                  <tr
                    key={row.id}
                    className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <SafeRecordImage
                          url={row.logoUrl}
                          alt={row.restaurantName || t.restaurantRecords.logoLabel}
                          fallbackLabel={t.restaurantRecords.noLogo}
                          className="h-10 w-10 shrink-0 rounded-lg"
                          iconClassName="h-4 w-4"
                        />
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                            {row.restaurantName || '—'}
                          </div>
                          {row.legalName && (
                            <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {row.legalName}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {row.phone ? (
                        <span dir="ltr" className="font-mono text-[11px] tabular-nums">
                          {row.phone}
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {t.restaurantRecords.notProvided}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {row.email ? (
                        <span dir="ltr" className="block max-w-[180px] truncate text-[11px]">
                          {row.email}
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {t.restaurantRecords.notProvided}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      <span className="block max-w-[180px] truncate text-[11px]">
                        {row.address || t.restaurantRecords.notProvided}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusTag
                        label={t.statuses.restaurant[row.registrationStatus]}
                        tone={getRestaurantStatusTone(row.registrationStatus)}
                      />
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-500 dark:text-slate-400">
                      {row.createdAt ? formatDateOnly(row.createdAt, language) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedRecord(row)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#b89024]/30 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-[#D4AF37]/10 dark:border-[#D4AF37]/25 dark:text-slate-200 dark:hover:bg-[#D4AF37]/12"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>{t.common.details}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(row)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#b89024]/35 bg-[#fbf6e6] px-2.5 py-1.5 text-[11px] font-medium text-[#61480a] hover:bg-[#D4AF37]/25 dark:border-[#D4AF37]/30 dark:bg-[#1a1509] dark:text-[#F5E9C6] dark:hover:bg-[#D4AF37]/20"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>{t.common.edit}</span>
                        </button>
                        {row.registrationStatus === 'approved' && (
                          <button
                            type="button"
                            onClick={() => openStatusTransition(row, 'suspended')}
                            className="inline-flex items-center gap-1 rounded-md border border-amber-300/70 bg-amber-50/70 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70"
                          >
                            <PauseCircle className="h-3.5 w-3.5" />
                            <span>{t.restaurantRecords.suspend}</span>
                          </button>
                        )}
                        {row.registrationStatus === 'suspended' && (
                          <button
                            type="button"
                            onClick={() => openStatusTransition(row, 'approved')}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-300/70 bg-emerald-50/70 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                          >
                            <PlayCircle className="h-3.5 w-3.5" />
                            <span>{t.restaurantRecords.reactivate}</span>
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
            {paginatedRows.map((row) => (
              <div key={row.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <SafeRecordImage
                      url={row.logoUrl}
                      alt={row.restaurantName || t.restaurantRecords.logoLabel}
                      fallbackLabel={t.restaurantRecords.noLogo}
                      className="h-11 w-11 shrink-0 rounded-lg"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {row.restaurantName || '—'}
                      </div>
                      {row.legalName && (
                        <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {row.legalName}
                        </div>
                      )}
                    </div>
                  </div>
                  <StatusTag
                    label={t.statuses.restaurant[row.registrationStatus]}
                    tone={getRestaurantStatusTone(row.registrationStatus)}
                  />
                </div>

                <div className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
                  {row.phone && (
                    <div dir="ltr" className="font-mono">
                      {row.phone}
                    </div>
                  )}
                  {row.email && (
                    <div dir="ltr" className="truncate">
                      {row.email}
                    </div>
                  )}
                  {row.address && <div className="truncate">{row.address}</div>}
                  <div className="tabular-nums">
                    {row.createdAt ? formatDateOnly(row.createdAt, language) : '—'}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedRecord(row)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#D4AF37]/28 dark:text-slate-200"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>{t.common.details}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(row)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/35 bg-[#fbf6e6] px-3 py-2 text-xs font-medium text-[#61480a] dark:border-[#D4AF37]/30 dark:bg-[#1a1509] dark:text-[#F5E9C6]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>{t.common.edit}</span>
                  </button>
                  {row.registrationStatus === 'approved' && (
                    <button
                      type="button"
                      onClick={() => openStatusTransition(row, 'suspended')}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300/70 bg-amber-50/70 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300"
                    >
                      <PauseCircle className="h-3.5 w-3.5" />
                      <span>{t.restaurantRecords.suspend}</span>
                    </button>
                  )}
                  {row.registrationStatus === 'suspended' && (
                    <button
                      type="button"
                      onClick={() => openStatusTransition(row, 'approved')}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-300/70 bg-emerald-50/70 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      <PlayCircle className="h-3.5 w-3.5" />
                      <span>{t.restaurantRecords.reactivate}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={filteredRows.length}
            onPageChange={setPage}
          />
        </div>
      </DataStateWrapper>

      {/* Details Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedRecord)}
        onClose={() => {
          if (actionLoading) return;
          setSelectedRecord(null);
        }}
        title={selectedRecord?.restaurantName || t.restaurantRecords.detailsTitle}
        subtitle={selectedRecord?.legalName ?? t.restaurantRecords.detailsTitle}
      >
        {selectedRecord && (
          <div className="space-y-5 text-sm">
            {/* Banner & Logo */}
            <div className="space-y-3">
              <SafeRecordImage
                url={selectedRecord.bannerUrl}
                alt={t.restaurantRecords.imageLoadError}
                fallbackLabel={t.restaurantRecords.noBanner}
                className="h-36 w-full rounded-xl"
                iconClassName="h-6 w-6"
                variant="banner"
              />

              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <SafeRecordImage
                    url={selectedRecord.logoUrl}
                    alt={selectedRecord.restaurantName || t.restaurantRecords.logoLabel}
                    fallbackLabel={t.restaurantRecords.noLogo}
                    className="h-14 w-14 shrink-0 rounded-xl"
                    iconClassName="h-6 w-6"
                  />
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-bold text-slate-900 dark:text-[#F5E9C6]">
                      {selectedRecord.restaurantName || '—'}
                    </h3>
                    {selectedRecord.legalName && (
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {selectedRecord.legalName}
                      </p>
                    )}
                  </div>
                </div>
                <StatusTag
                  label={t.statuses.restaurant[selectedRecord.registrationStatus]}
                  tone={getRestaurantStatusTone(selectedRecord.registrationStatus)}
                />
              </div>
            </div>

            {/* Description */}
            <div className="rounded-xl border border-[#b89024]/30 bg-slate-50/70 p-4 text-xs dark:border-[#D4AF37]/24 dark:bg-slate-800/40">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {t.restaurantRecords.description}
              </div>
              <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-slate-600 dark:text-slate-300">
                {selectedRecord.description || t.restaurantRecords.notProvided}
              </p>
            </div>

            {/* Contact & Address */}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#b89024]/30 p-4 text-xs sm:grid-cols-2 dark:border-[#D4AF37]/24">
              <div className="flex items-start gap-2">
                <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9f7b16] dark:text-[#D4AF37]" />
                <div className="min-w-0">
                  <div className="text-slate-500 dark:text-slate-400">
                    {t.restaurantRecords.phone}
                  </div>
                  <div
                    dir="ltr"
                    className="mt-0.5 font-mono font-medium text-slate-900 dark:text-slate-100"
                  >
                    {selectedRecord.phone || t.restaurantRecords.notProvided}
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2">
                <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9f7b16] dark:text-[#D4AF37]" />
                <div className="min-w-0">
                  <div className="text-slate-500 dark:text-slate-400">
                    {t.restaurantRecords.email}
                  </div>
                  <div
                    dir="ltr"
                    className="mt-0.5 break-all font-medium text-slate-900 dark:text-slate-100"
                  >
                    {selectedRecord.email || t.restaurantRecords.notProvided}
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2 sm:col-span-2">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9f7b16] dark:text-[#D4AF37]" />
                <div className="min-w-0">
                  <div className="text-slate-500 dark:text-slate-400">
                    {t.restaurantRecords.address}
                  </div>
                  <div className="mt-0.5 text-slate-900 dark:text-slate-100">
                    {selectedRecord.address || t.restaurantRecords.notProvided}
                  </div>
                </div>
              </div>
            </div>

            {/* Dates (never exposes owner_user_id, service_id, or approved_by) */}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#b89024]/30 bg-slate-50/70 p-4 text-xs sm:grid-cols-2 dark:border-[#D4AF37]/24 dark:bg-slate-800/40">
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  {t.restaurantRecords.createdAt}
                </div>
                <div className="mt-1 tabular-nums text-slate-900 dark:text-slate-100">
                  {selectedRecord.createdAt
                    ? formatDateTime(selectedRecord.createdAt, language)
                    : '—'}
                </div>
              </div>
              {selectedRecord.approvedAt && (
                <div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {t.restaurantRecords.approvedAt}
                  </div>
                  <div className="mt-1 tabular-nums text-slate-900 dark:text-slate-100">
                    {formatDateTime(selectedRecord.approvedAt, language)}
                  </div>
                </div>
              )}
              {selectedRecord.updatedAt && (
                <div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {t.restaurantRecords.updatedAt}
                  </div>
                  <div className="mt-1 tabular-nums text-slate-900 dark:text-slate-100">
                    {formatDateTime(selectedRecord.updatedAt, language)}
                  </div>
                </div>
              )}
            </div>

            {/* Read-only Admin Notes */}
            <div className="space-y-1.5 rounded-xl border border-[#b89024]/30 p-4 text-xs dark:border-[#D4AF37]/24">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {t.restaurantRecords.adminNotes}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.restaurantRecords.adminNotesReadOnlyHint}
              </p>
              <div className="rounded-lg bg-slate-50 px-3 py-2 whitespace-pre-wrap text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
                {selectedRecord.adminNotes || t.restaurantRecords.notProvided}
              </div>
            </div>

            {(selectedRecord.registrationStatus === 'pending' ||
              selectedRecord.registrationStatus === 'rejected') && (
              <div className="rounded-lg border border-[#b89024]/30 bg-[#fbf6e6] px-3.5 py-2.5 text-xs text-[#61480a] dark:border-[#D4AF37]/28 dark:bg-[#1a1509] dark:text-[#F5E9C6]">
                {t.restaurantRecords.statusOnlyInRequestsHint}
              </div>
            )}

            {/* Allowed Actions */}
            <div className="flex flex-wrap items-center gap-2.5 border-t border-[#b89024]/30 pt-4 dark:border-[#D4AF37]/24">
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => openEditModal(selectedRecord)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#070709] transition-colors hover:bg-[#E2C15A] disabled:opacity-50 sm:min-h-0"
              >
                <Edit3 className="h-4 w-4" />
                <span>{t.restaurantRecords.editDetails}</span>
              </button>

              {selectedRecord.registrationStatus === 'approved' && (
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => openStatusTransition(selectedRecord, 'suspended')}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-700 disabled:opacity-50 sm:min-h-0"
                >
                  <PauseCircle className="h-4 w-4" />
                  <span>{t.restaurantRecords.suspend}</span>
                </button>
              )}

              {selectedRecord.registrationStatus === 'suspended' && (
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => openStatusTransition(selectedRecord, 'approved')}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50 sm:min-h-0"
                >
                  <PlayCircle className="h-4 w-4" />
                  <span>{t.restaurantRecords.reactivate}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </SlideOverDrawer>

      {/* Edit Details Modal (strictly 8 editable fields) */}
      <Modal
        open={Boolean(editingRecord)}
        onClose={() => {
          if (actionLoading) return;
          setEditingRecord(null);
          setFieldErrors({});
          setActionError(null);
        }}
        title={t.restaurantRecords.editModalTitle}
        subtitle={editingRecord?.restaurantName}
        maxWidthClass="max-w-xl"
      >
        {editingRecord && (
          <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-4 text-xs">
            <div className="rounded-lg border border-[#b89024]/30 bg-[#fbf6e6] px-3 py-2 text-[11px] text-[#61480a] dark:border-[#D4AF37]/25 dark:bg-[#1a1509] dark:text-[#F5E9C6]">
              {t.restaurantRecords.editProtectedNotice}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  {t.restaurantRecords.restaurantName} *
                </label>
                <input
                  type="text"
                  required
                  disabled={actionLoading}
                  value={formState.restaurantName}
                  onChange={(e) => handleFieldChange('restaurantName', e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-slate-900 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
                />
                {fieldErrors.restaurantName && (
                  <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                    {t.restaurantRecords.validation[fieldErrors.restaurantName]}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  {t.restaurantRecords.legalName}
                </label>
                <input
                  type="text"
                  disabled={actionLoading}
                  value={formState.legalName ?? ''}
                  onChange={(e) => handleFieldChange('legalName', e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-slate-900 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
                />
                {fieldErrors.legalName && (
                  <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                    {t.restaurantRecords.validation[fieldErrors.legalName]}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  {t.restaurantRecords.phone}
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  disabled={actionLoading}
                  value={formState.phone ?? ''}
                  onChange={(e) => handleFieldChange('phone', e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 font-mono text-slate-900 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
                />
                {fieldErrors.phone && (
                  <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                    {t.restaurantRecords.validation[fieldErrors.phone]}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  {t.restaurantRecords.email}
                </label>
                <input
                  type="email"
                  dir="ltr"
                  disabled={actionLoading}
                  value={formState.email ?? ''}
                  onChange={(e) => handleFieldChange('email', e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-slate-900 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
                />
                {fieldErrors.email && (
                  <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                    {t.restaurantRecords.validation[fieldErrors.email]}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.restaurantRecords.address}
              </label>
              <input
                type="text"
                disabled={actionLoading}
                value={formState.address ?? ''}
                onChange={(e) => handleFieldChange('address', e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-slate-900 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
              />
              {fieldErrors.address && (
                <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                  {t.restaurantRecords.validation[fieldErrors.address]}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.restaurantRecords.description}
              </label>
              <textarea
                rows={3}
                disabled={actionLoading}
                value={formState.description ?? ''}
                onChange={(e) => handleFieldChange('description', e.target.value)}
                className="w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
              />
              {fieldErrors.description && (
                <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                  {t.restaurantRecords.validation[fieldErrors.description]}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="block font-medium text-slate-700 dark:text-slate-300">
                  {t.restaurantRecords.logoUrl}
                </label>
                <input
                  type="url"
                  dir="ltr"
                  disabled={actionLoading}
                  placeholder="https://..."
                  value={formState.logoUrl ?? ''}
                  onChange={(e) => handleFieldChange('logoUrl', e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 font-mono text-[11px] text-slate-900 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
                />
                {fieldErrors.logoUrl && (
                  <p className="text-[11px] text-red-600 dark:text-red-400">
                    {t.restaurantRecords.validation[fieldErrors.logoUrl]}
                  </p>
                )}
                {formState.logoUrl?.trim() && getSafeImageUrl(formState.logoUrl) && (
                  <SafeRecordImage
                    url={formState.logoUrl}
                    alt={t.restaurantRecords.logoPreview}
                    fallbackLabel={t.restaurantRecords.noLogo}
                    className="h-14 w-14 rounded-lg"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block font-medium text-slate-700 dark:text-slate-300">
                  {t.restaurantRecords.bannerUrl}
                </label>
                <input
                  type="url"
                  dir="ltr"
                  disabled={actionLoading}
                  placeholder="https://..."
                  value={formState.bannerUrl ?? ''}
                  onChange={(e) => handleFieldChange('bannerUrl', e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 font-mono text-[11px] text-slate-900 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
                />
                {fieldErrors.bannerUrl && (
                  <p className="text-[11px] text-red-600 dark:text-red-400">
                    {t.restaurantRecords.validation[fieldErrors.bannerUrl]}
                  </p>
                )}
                {formState.bannerUrl?.trim() && getSafeImageUrl(formState.bannerUrl) && (
                  <SafeRecordImage
                    url={formState.bannerUrl}
                    alt={t.restaurantRecords.bannerPreview}
                    fallbackLabel={t.restaurantRecords.noBanner}
                    className="h-14 w-full rounded-lg"
                    variant="banner"
                  />
                )}
              </div>
            </div>

            {actionError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="break-words">{actionError}</span>
              </div>
            )}

            <div className="flex flex-col-reverse gap-2.5 border-t border-[#b89024]/25 pt-3 sm:flex-row sm:justify-end sm:gap-2 dark:border-[#D4AF37]/20">
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => {
                  setEditingRecord(null);
                  setFieldErrors({});
                  setActionError(null);
                }}
                className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:min-h-0 sm:w-auto dark:border-[#D4AF37]/28 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={actionLoading}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 font-semibold text-[#070709] hover:bg-[#E2C15A] disabled:opacity-50 sm:min-h-0 sm:w-auto"
              >
                {actionLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{t.common.save}</span>
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Suspend / Reactivate Confirmation Modal */}
      <Modal
        open={Boolean(statusTransitionTarget)}
        onClose={() => {
          if (actionLoading) return;
          setStatusTransitionTarget(null);
          setActionError(null);
        }}
        title={
          statusTransitionTarget?.nextStatus === 'suspended'
            ? t.restaurantRecords.suspendConfirmTitle
            : t.restaurantRecords.reactivateConfirmTitle
        }
        maxWidthClass="max-w-md"
      >
        {statusTransitionTarget && (
          <div className="space-y-4 text-xs">
            <p className="leading-relaxed text-slate-600 dark:text-slate-300">
              {statusTransitionTarget.nextStatus === 'suspended'
                ? t.restaurantRecords.suspendConfirmDesc
                : t.restaurantRecords.reactivateConfirmDesc}
            </p>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-[#b89024]/25 bg-slate-50 p-3 dark:border-[#D4AF37]/20 dark:bg-slate-800/50">
              <span className="truncate font-semibold text-slate-900 dark:text-[#F5E9C6]">
                {statusTransitionTarget.record.restaurantName}
              </span>
              <span className="shrink-0 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {statusTransitionTarget.record.registrationStatus} →{' '}
                {statusTransitionTarget.nextStatus}
              </span>
            </div>

            {actionError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="break-words">{actionError}</span>
              </div>
            )}

            <div className="flex flex-col-reverse gap-2.5 border-t border-[#b89024]/25 pt-3 sm:flex-row sm:justify-end sm:gap-2 dark:border-[#D4AF37]/20">
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => {
                  setStatusTransitionTarget(null);
                  setActionError(null);
                }}
                className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:min-h-0 sm:w-auto dark:border-[#D4AF37]/28 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => void handleConfirmStatusTransition()}
                className={`inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 font-semibold text-white disabled:opacity-50 sm:min-h-0 sm:w-auto ${
                  statusTransitionTarget.nextStatus === 'suspended'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {actionLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>
                  {statusTransitionTarget.nextStatus === 'suspended'
                    ? t.restaurantRecords.suspendActionLabel
                    : t.restaurantRecords.reactivateActionLabel}
                </span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
