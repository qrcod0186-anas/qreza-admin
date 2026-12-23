import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Eye,
  ImageOff,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Save,
  Search,
  Store,
  XCircle,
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
  filterRestaurantsLocally,
  getSafeImageUrl,
  restaurantsService,
} from '@/src/services/restaurantsService';
import type { RestaurantRegistrationStatus, RestaurantRequest } from '@/src/types';
import { formatDateOnly, formatDateTime, formatNumber } from '@/src/utils/formatters';
import { getRestaurantStatusTone } from '@/src/utils/statusHelpers';

const ALL_STATUSES: RestaurantRegistrationStatus[] = [
  'pending',
  'approved',
  'rejected',
  'suspended',
];

function SafeRestaurantImage({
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
        {failed ? (
          <ImageOff className={iconClassName} />
        ) : (
          <Store className={iconClassName} />
        )}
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

export function RestaurantRequestsPage() {
  const { language, t } = useLanguage();
  const { currentAdmin, hasPermission } = useCurrentAdmin();
  const { pushToast } = useToast();

  const canManageRestaurants = hasPermission('restaurants.manage');

  const [requests, setRequests] = useState<RestaurantRequest[]>([]);
  const [loading, setLoading] = useState(canManageRestaurants);
  const [error, setError] = useState<string | null>(null);
  const [isPermissionError, setIsPermissionError] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<RestaurantRegistrationStatus | 'all'>('all');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [selectedRequest, setSelectedRequest] = useState<RestaurantRequest | null>(null);
  const [draftNotes, setDraftNotes] = useState('');

  // Action dialogs
  const [approveTarget, setApproveTarget] = useState<RestaurantRequest | null>(null);
  const [rejectTarget, setRejectTarget] = useState<RestaurantRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [notesConfirmOpen, setNotesConfirmOpen] = useState(false);

  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadRequests = useCallback(async (): Promise<RestaurantRequest[] | null> => {
    if (!canManageRestaurants) {
      setRequests([]);
      setLoading(false);
      setError(null);
      setIsPermissionError(false);
      return null;
    }

    setLoading(true);
    setError(null);
    setIsPermissionError(false);
    try {
      const result = await restaurantsService.listRegistrationRequests();
      setRequests(result.data);
      return result.data;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t.common.errorDescription;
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
    void loadRequests();
  }, [loadRequests]);

  const openDetails = (row: RestaurantRequest) => {
    setSelectedRequest(row);
    setDraftNotes(row.adminNotes ?? '');
    setActionError(null);
  };

  const syncSelectedAfterReload = (
    refreshedList: RestaurantRequest[] | null,
    fallback: RestaurantRequest,
  ) => {
    const matched = refreshedList?.find((r) => r.id === fallback.id) ?? fallback;
    if (selectedRequest?.id === fallback.id) {
      setSelectedRequest(matched);
      setDraftNotes(matched.adminNotes ?? '');
    }
  };

  const statusCounts = useMemo(() => {
    const counts: Record<RestaurantRegistrationStatus, number> = {
      pending: 0,
      approved: 0,
      rejected: 0,
      suspended: 0,
    };
    for (const row of requests) {
      counts[row.registrationStatus] += 1;
    }
    return counts;
  }, [requests]);

  const filteredRows = useMemo(
    () => filterRestaurantsLocally(requests, { search, status: statusFilter }),
    [requests, search, statusFilter],
  );

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const paginatedRows = filteredRows.slice((page - 1) * pageSize, page * pageSize);

  const handleResetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setPage(1);
  };

  const formatActionError = (err: unknown, fallback: string): string => {
    if (err instanceof SupabaseIntegrationError) {
      if (err.isPermissionError) {
        return `${t.restaurants.rlsErrorHint} (${err.message})`;
      }
      return err.message;
    }
    return err instanceof Error ? err.message : fallback;
  };

  const handleConfirmApprove = async () => {
    if (!approveTarget || actionLoading) return;
    setActionLoading(true);
    setActionError(null);
    try {
      const verified = await restaurantsService.approveRequest(approveTarget.id);
      const refreshedList = await loadRequests();
      syncSelectedAfterReload(refreshedList, verified);
      setApproveTarget(null);
      pushToast({
        variant: 'success',
        title: t.restaurants.approveSuccess,
        description: verified.restaurantName,
      });
    } catch (err) {
      const message = formatActionError(err, t.restaurants.approveError);
      setActionError(message);
      pushToast({
        variant: 'error',
        title: t.restaurants.approveError,
        description: message,
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget || actionLoading) return;

    const trimmed = rejectReason.trim();
    if (!trimmed) {
      setActionError(t.restaurants.rejectReasonRequired);
      return;
    }

    setActionLoading(true);
    setActionError(null);
    try {
      const verified = await restaurantsService.rejectRequest(rejectTarget.id, trimmed);
      const refreshedList = await loadRequests();
      syncSelectedAfterReload(refreshedList, verified);
      setRejectTarget(null);
      setRejectReason('');
      pushToast({
        variant: 'success',
        title: t.restaurants.rejectSuccess,
        description: verified.restaurantName,
      });
    } catch (err) {
      const message = formatActionError(err, t.restaurants.rejectError);
      setActionError(message);
      pushToast({
        variant: 'error',
        title: t.restaurants.rejectError,
        description: message,
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmSaveNotes = async () => {
    if (!selectedRequest || actionLoading) return;
    setActionLoading(true);
    setActionError(null);
    try {
      const verified = await restaurantsService.updateAdminNotes(
        selectedRequest.id,
        draftNotes,
        selectedRequest.registrationStatus,
      );
      const refreshedList = await loadRequests();
      syncSelectedAfterReload(refreshedList, verified);
      setNotesConfirmOpen(false);
      pushToast({
        variant: 'success',
        title: t.restaurants.notesSavedSuccess,
        description: verified.restaurantName,
      });
    } catch (err) {
      const message = formatActionError(err, t.restaurants.notesSaveError);
      setActionError(message);
      pushToast({
        variant: 'error',
        title: t.restaurants.notesSaveError,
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
          {t.restaurants.accessDeniedTitle}
        </h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          {t.restaurants.accessDeniedDesc}
        </p>
        <div className="mt-4 inline-flex items-center rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-700 dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-[#E2C15A]">
          restaurants.manage
        </div>
      </div>
    );
  }

  const notesDirty =
    selectedRequest !== null &&
    draftNotes.trim() !== (selectedRequest.adminNotes ?? '').trim();

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">
            {t.restaurants.title}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t.restaurants.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadRequests()}
          disabled={loading}
          className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-lg border border-[#b89024]/35 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-[#D4AF37]/60 hover:bg-[#D4AF37]/10 disabled:opacity-50 sm:min-h-0 sm:w-auto dark:border-[#D4AF37]/30 dark:bg-slate-900 dark:text-[#F5E9C6] dark:hover:bg-[#D4AF37]/12"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{t.common.refresh}</span>
        </button>
      </div>

      {/* Phase 1 scope notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#b89024]/30 bg-white px-4 py-3 text-xs text-slate-600 dark:border-[#D4AF37]/24 dark:bg-slate-900 dark:text-slate-300">
        <Store className="mt-0.5 h-4 w-4 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
        <span>{t.restaurants.phaseScopeNote}</span>
      </div>

      {/* Compact Status Filter KPI Strip */}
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
            {t.restaurants.totalRequests}
          </div>
          <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-[#F5E9C6]">
            {formatNumber(requests.length, language)}
          </div>
        </button>

        {ALL_STATUSES.map((st) => {
          const isSelected = statusFilter === st;
          const label =
            st === 'pending'
              ? t.restaurants.pendingCount
              : st === 'approved'
                ? t.restaurants.approvedCount
                : st === 'rejected'
                  ? t.restaurants.rejectedCount
                  : t.restaurants.suspendedCount;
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
            placeholder={t.restaurants.searchPlaceholder}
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
            aria-label={t.restaurants.filterStatusLabel}
            className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="all">
              {t.restaurants.registrationStatus}: {t.common.all}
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
        onRetry={() => void loadRequests()}
        onResetFilters={search || statusFilter !== 'all' ? handleResetFilters : undefined}
      >
        <div className="overflow-hidden rounded-xl border border-[#b89024]/30 bg-white dark:border-[#D4AF37]/24 dark:bg-slate-900">
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-[#b89024]/30 bg-slate-50/80 text-slate-500 dark:border-[#D4AF37]/24 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">{t.restaurants.restaurantName}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.restaurants.contact}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.restaurants.registrationStatus}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.restaurants.registeredAt}</th>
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
                        <SafeRestaurantImage
                          url={row.logoUrl}
                          alt={row.restaurantName || t.restaurants.logoLabel}
                          fallbackLabel={t.restaurants.noLogo}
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
                      <div className="space-y-0.5">
                        {row.phone ? (
                          <div dir="ltr" className="font-mono text-[11px] tabular-nums">
                            {row.phone}
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-400">{t.restaurants.notProvided}</div>
                        )}
                        {row.email && (
                          <div dir="ltr" className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {row.email}
                          </div>
                        )}
                      </div>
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
                          onClick={() => openDetails(row)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#b89024]/30 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-[#D4AF37]/10 dark:border-[#D4AF37]/25 dark:text-slate-200 dark:hover:bg-[#D4AF37]/12"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>{t.common.details}</span>
                        </button>
                        {row.registrationStatus !== 'approved' && (
                          <button
                            type="button"
                            onClick={() => {
                              setActionError(null);
                              setApproveTarget(row);
                            }}
                            title={t.restaurants.approve}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-300/70 bg-emerald-50/70 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>{t.restaurants.approve}</span>
                          </button>
                        )}
                        {row.registrationStatus !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => {
                              setActionError(null);
                              setRejectReason('');
                              setRejectTarget(row);
                            }}
                            title={t.restaurants.reject}
                            className="inline-flex items-center gap-1 rounded-md border border-red-300/70 bg-red-50/70 px-2.5 py-1.5 text-[11px] font-medium text-red-700 hover:bg-red-100 dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>{t.restaurants.reject}</span>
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
                    <SafeRestaurantImage
                      url={row.logoUrl}
                      alt={row.restaurantName || t.restaurants.logoLabel}
                      fallbackLabel={t.restaurants.noLogo}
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

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  {row.phone && <span dir="ltr" className="font-mono">{row.phone}</span>}
                  {row.email && <span dir="ltr" className="truncate">{row.email}</span>}
                  <span className="tabular-nums">
                    {row.createdAt ? formatDateOnly(row.createdAt, language) : '—'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openDetails(row)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#D4AF37]/28 dark:text-slate-200"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>{t.common.details}</span>
                  </button>
                  {row.registrationStatus !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionError(null);
                        setApproveTarget(row);
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-emerald-300/70 bg-emerald-50/70 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{t.restaurants.approve}</span>
                    </button>
                  )}
                  {row.registrationStatus !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionError(null);
                        setRejectReason('');
                        setRejectTarget(row);
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-red-300/70 bg-red-50/70 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-300"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>{t.restaurants.reject}</span>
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

      {/* Request Details Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedRequest)}
        onClose={() => {
          if (actionLoading) return;
          setSelectedRequest(null);
          setActionError(null);
        }}
        title={selectedRequest?.restaurantName || t.restaurants.detailsTitle}
        subtitle={selectedRequest?.legalName ?? t.restaurants.detailsTitle}
      >
        {selectedRequest && (
          <div className="space-y-5 text-sm">
            {/* Banner & Logo */}
            <div className="space-y-3">
              <SafeRestaurantImage
                url={selectedRequest.bannerUrl}
                alt={t.restaurants.imageLoadError}
                fallbackLabel={t.restaurants.noBanner}
                className="h-36 w-full rounded-xl"
                iconClassName="h-6 w-6"
                variant="banner"
              />

              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <SafeRestaurantImage
                    url={selectedRequest.logoUrl}
                    alt={selectedRequest.restaurantName || t.restaurants.logoLabel}
                    fallbackLabel={t.restaurants.noLogo}
                    className="h-14 w-14 shrink-0 rounded-xl"
                    iconClassName="h-6 w-6"
                  />
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-bold text-slate-900 dark:text-[#F5E9C6]">
                      {selectedRequest.restaurantName || '—'}
                    </h3>
                    {selectedRequest.legalName && (
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {selectedRequest.legalName}
                      </p>
                    )}
                  </div>
                </div>
                <StatusTag
                  label={t.statuses.restaurant[selectedRequest.registrationStatus]}
                  tone={getRestaurantStatusTone(selectedRequest.registrationStatus)}
                />
              </div>
            </div>

            {/* Description */}
            <div className="rounded-xl border border-[#b89024]/30 bg-slate-50/70 p-4 text-xs dark:border-[#D4AF37]/24 dark:bg-slate-800/40">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {t.restaurants.description}
              </div>
              <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-slate-600 dark:text-slate-300">
                {selectedRequest.description || t.restaurants.notProvided}
              </p>
            </div>

            {/* Contact & Address */}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#b89024]/30 p-4 text-xs sm:grid-cols-2 dark:border-[#D4AF37]/24">
              <div className="flex items-start gap-2">
                <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9f7b16] dark:text-[#D4AF37]" />
                <div className="min-w-0">
                  <div className="text-slate-500 dark:text-slate-400">{t.restaurants.phone}</div>
                  <div dir="ltr" className="mt-0.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                    {selectedRequest.phone || t.restaurants.notProvided}
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2">
                <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9f7b16] dark:text-[#D4AF37]" />
                <div className="min-w-0">
                  <div className="text-slate-500 dark:text-slate-400">{t.restaurants.email}</div>
                  <div dir="ltr" className="mt-0.5 break-all font-medium text-slate-900 dark:text-slate-100">
                    {selectedRequest.email || t.restaurants.notProvided}
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2 sm:col-span-2">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9f7b16] dark:text-[#D4AF37]" />
                <div className="min-w-0">
                  <div className="text-slate-500 dark:text-slate-400">{t.restaurants.address}</div>
                  <div className="mt-0.5 text-slate-900 dark:text-slate-100">
                    {selectedRequest.address || t.restaurants.notProvided}
                  </div>
                </div>
              </div>
            </div>

            {/* Registration & Approval Metadata */}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#b89024]/30 bg-slate-50/70 p-4 text-xs sm:grid-cols-2 dark:border-[#D4AF37]/24 dark:bg-slate-800/40">
              <div>
                <div className="text-slate-500 dark:text-slate-400">{t.restaurants.registeredAt}</div>
                <div className="mt-1 tabular-nums text-slate-900 dark:text-slate-100">
                  {selectedRequest.createdAt ? formatDateTime(selectedRequest.createdAt, language) : '—'}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">{t.restaurants.currentStatusLabel}</div>
                <div className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                  {t.statuses.restaurant[selectedRequest.registrationStatus]}
                </div>
              </div>
              {selectedRequest.approvedBy && (
                <div className="sm:col-span-2">
                  <div className="text-slate-500 dark:text-slate-400">{t.restaurants.approvedBy}</div>
                  <div dir="ltr" className="mt-1 break-all font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    {selectedRequest.approvedBy}
                  </div>
                </div>
              )}
              {selectedRequest.approvedAt && (
                <div className="sm:col-span-2">
                  <div className="text-slate-500 dark:text-slate-400">{t.restaurants.approvedAt}</div>
                  <div className="mt-1 tabular-nums text-slate-800 dark:text-slate-200">
                    {formatDateTime(selectedRequest.approvedAt, language)}
                  </div>
                </div>
              )}
            </div>

            {/* Admin Notes Editor */}
            <div className="space-y-2.5 rounded-xl border border-[#b89024]/30 p-4 text-xs dark:border-[#D4AF37]/24">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="restaurant-admin-notes"
                  className="font-semibold text-slate-900 dark:text-slate-100"
                >
                  {t.restaurants.adminNotes}
                </label>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.restaurants.adminNotesHint}
              </p>
              <textarea
                id="restaurant-admin-notes"
                rows={4}
                disabled={actionLoading}
                value={draftNotes}
                onChange={(e) => {
                  setDraftNotes(e.target.value);
                  setActionError(null);
                }}
                placeholder={t.restaurants.adminNotesPlaceholder}
                className="w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!notesDirty || actionLoading}
                  onClick={() => {
                    setActionError(null);
                    setNotesConfirmOpen(true);
                  }}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/40 bg-[#fbf6e6] px-3.5 py-2 text-xs font-semibold text-[#61480a] transition-colors hover:bg-[#D4AF37]/25 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0 dark:border-[#D4AF37]/35 dark:bg-[#1a1509] dark:text-[#F5E9C6] dark:hover:bg-[#D4AF37]/20"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{t.restaurants.saveNotes}</span>
                </button>
              </div>
            </div>

            {actionError && !approveTarget && !rejectTarget && !notesConfirmOpen && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="break-words">{actionError}</span>
              </div>
            )}

            {/* Status Actions */}
            <div className="flex flex-wrap items-center gap-2.5 border-t border-[#b89024]/30 pt-4 dark:border-[#D4AF37]/24">
              {selectedRequest.registrationStatus !== 'approved' ? (
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => {
                    setActionError(null);
                    setApproveTarget(selectedRequest);
                  }}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#070709] transition-colors hover:bg-[#E2C15A] disabled:opacity-50 sm:min-h-0"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{t.restaurants.approve}</span>
                </button>
              ) : (
                <div className="flex flex-1 items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{t.restaurants.alreadyApprovedNote}</span>
                </div>
              )}

              {selectedRequest.registrationStatus !== 'rejected' ? (
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => {
                    setActionError(null);
                    setRejectReason('');
                    setRejectTarget(selectedRequest);
                  }}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50 sm:min-h-0"
                >
                  <Ban className="h-4 w-4" />
                  <span>{t.restaurants.reject}</span>
                </button>
              ) : (
                <div className="flex flex-1 items-center gap-1.5 text-xs text-red-700 dark:text-red-400">
                  <XCircle className="h-4 w-4 shrink-0" />
                  <span>{t.restaurants.alreadyRejectedNote}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </SlideOverDrawer>

      {/* Approve Confirmation Modal */}
      <Modal
        open={Boolean(approveTarget)}
        onClose={() => {
          if (actionLoading) return;
          setApproveTarget(null);
          setActionError(null);
        }}
        title={t.restaurants.approveConfirmTitle}
        maxWidthClass="max-w-md"
      >
        {approveTarget && (
          <div className="space-y-4 text-xs">
            <p className="leading-relaxed text-slate-600 dark:text-slate-300">
              {t.restaurants.approveConfirmDesc}
            </p>
            <div className="space-y-1.5 rounded-lg border border-[#b89024]/25 bg-slate-50 p-3 dark:border-[#D4AF37]/20 dark:bg-slate-800/50">
              <div className="font-semibold text-slate-900 dark:text-[#F5E9C6]">
                {approveTarget.restaurantName}
              </div>
              {currentAdmin?.userId && (
                <div dir="ltr" className="break-all font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  approved_by: {currentAdmin.userId}
                </div>
              )}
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
                  setApproveTarget(null);
                  setActionError(null);
                }}
                className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:min-h-0 sm:w-auto dark:border-[#D4AF37]/28 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => void handleConfirmApprove()}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 font-semibold text-[#070709] hover:bg-[#E2C15A] disabled:opacity-50 sm:min-h-0 sm:w-auto"
              >
                {actionLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{t.restaurants.approveActionLabel}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Reject Reason Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => {
          if (actionLoading) return;
          setRejectTarget(null);
          setRejectReason('');
          setActionError(null);
        }}
        title={t.restaurants.rejectModalTitle}
        maxWidthClass="max-w-md"
      >
        {rejectTarget && (
          <form onSubmit={(e) => void handleConfirmReject(e)} className="space-y-4 text-xs">
            <p className="leading-relaxed text-slate-600 dark:text-slate-300">
              {t.restaurants.rejectModalDesc}
            </p>
            <div className="rounded-lg border border-[#b89024]/25 bg-slate-50 px-3 py-2 font-semibold text-slate-900 dark:border-[#D4AF37]/20 dark:bg-slate-800/50 dark:text-[#F5E9C6]">
              {rejectTarget.restaurantName}
            </div>
            <div>
              <label
                htmlFor="restaurant-reject-reason"
                className="mb-1.5 block font-medium text-slate-700 dark:text-slate-300"
              >
                {t.restaurants.rejectReasonLabel}
              </label>
              <textarea
                id="restaurant-reject-reason"
                rows={4}
                required
                disabled={actionLoading}
                value={rejectReason}
                onChange={(e) => {
                  setRejectReason(e.target.value);
                  setActionError(null);
                }}
                placeholder={t.restaurants.rejectReasonPlaceholder}
                className="w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-xs text-slate-900 focus:border-red-500 focus:outline-none disabled:opacity-60 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
              />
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
                  setRejectTarget(null);
                  setRejectReason('');
                  setActionError(null);
                }}
                className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:min-h-0 sm:w-auto dark:border-[#D4AF37]/28 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={actionLoading || rejectReason.trim().length === 0}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0 sm:w-auto"
              >
                {actionLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{t.restaurants.rejectActionLabel}</span>
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Admin Notes Confirmation Modal */}
      <Modal
        open={notesConfirmOpen && Boolean(selectedRequest)}
        onClose={() => {
          if (actionLoading) return;
          setNotesConfirmOpen(false);
          setActionError(null);
        }}
        title={t.restaurants.confirmSaveNotesTitle}
        maxWidthClass="max-w-md"
      >
        {selectedRequest && (
          <div className="space-y-4 text-xs">
            <p className="leading-relaxed text-slate-600 dark:text-slate-300">
              {t.restaurants.confirmSaveNotesDesc}
            </p>
            <div className="space-y-1.5 rounded-lg border border-[#b89024]/25 bg-slate-50 p-3 dark:border-[#D4AF37]/20 dark:bg-slate-800/50">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-[#F5E9C6]">
                  {selectedRequest.restaurantName}
                </span>
                <StatusTag
                  label={t.statuses.restaurant[selectedRequest.registrationStatus]}
                  tone={getRestaurantStatusTone(selectedRequest.registrationStatus)}
                />
              </div>
              <p className="max-h-24 overflow-y-auto whitespace-pre-wrap text-[11px] text-slate-600 dark:text-slate-300">
                {draftNotes.trim() || t.common.none}
              </p>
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
                  setNotesConfirmOpen(false);
                  setActionError(null);
                }}
                className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:min-h-0 sm:w-auto dark:border-[#D4AF37]/28 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => void handleConfirmSaveNotes()}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 font-semibold text-[#070709] hover:bg-[#E2C15A] disabled:opacity-50 sm:min-h-0 sm:w-auto"
              >
                {actionLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{t.common.confirm}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
