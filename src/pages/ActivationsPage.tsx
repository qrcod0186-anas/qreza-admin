import { useState } from 'react';
import { Ban, Eye, Search } from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { Pagination } from '@/src/components/Pagination';
import { SlideOverDrawer } from '@/src/components/SlideOverDrawer';
import { StatusTag } from '@/src/components/StatusTag';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { activationsService, servicesService } from '@/src/services';
import type { ActivationStatus, CardActivation } from '@/src/types';
import { formatDateTime } from '@/src/utils/formatters';
import { getActivationStatusTone } from '@/src/utils/statusHelpers';

export function ActivationsPage() {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();

  const [search, setSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<ActivationStatus | 'all'>('all');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [selectedActivation, setSelectedActivation] = useState<CardActivation | null>(null);
  const [pendingRevoke, setPendingRevoke] = useState<CardActivation | null>(null);

  const { data: servicesData } = useAsyncData(() => servicesService.listServices(), []);
  const servicesList = servicesData ?? [];

  const { data: activations, loading, error, isPermissionError, reload } = useAsyncData(
    () =>
      activationsService.listActivations({
        search,
        serviceId: serviceFilter,
        status: statusFilter,
      }),
    [search, serviceFilter, statusFilter],
  );

  const rows = activations ?? [];
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const paginatedRows = rows.slice((page - 1) * pageSize, page * pageSize);

  const formatOwnerName = (item: CardActivation) =>
    item.userName && item.userName !== '—' ? item.userName : t.users.notAvailable;

  const formatOwnerPhone = (item: CardActivation) =>
    item.userPhone && item.userPhone !== '—' ? item.userPhone : t.users.notAvailable;

  const formatServiceName = (item: CardActivation) => {
    const primary = language === 'ar' ? item.serviceNameAr : item.serviceNameEn;
    const secondary = language === 'ar' ? item.serviceNameEn : item.serviceNameAr;
    if (primary && primary !== '—') return primary;
    if (secondary && secondary !== '—') return secondary;
    if (item.serviceId) {
      const matched = servicesList.find((srv) => srv.id === item.serviceId);
      if (matched) {
        return language === 'ar'
          ? matched.nameAr || matched.nameEn || t.users.notAvailable
          : matched.nameEn || matched.nameAr || t.users.notAvailable;
      }
    }
    return t.users.notAvailable;
  };

  const handleResetFilters = () => {
    setSearch('');
    setServiceFilter('all');
    setStatusFilter('all');
    setPage(1);
  };

  const executeRevoke = async () => {
    if (!pendingRevoke) return;
    try {
      const res = await activationsService.revokeActivation(
        pendingRevoke.id,
        'Revoked by administrator',
      );
      await reload();
      if (selectedActivation?.id === pendingRevoke.id) {
        setSelectedActivation(
          res.data
            ? {
                ...res.data,
                userId: res.data.userId || pendingRevoke.userId,
                userName: res.data.userName || pendingRevoke.userName,
                userPhone: res.data.userPhone || pendingRevoke.userPhone,
                serviceId: res.data.serviceId || pendingRevoke.serviceId,
                serviceNameAr: res.data.serviceNameAr || pendingRevoke.serviceNameAr,
                serviceNameEn: res.data.serviceNameEn || pendingRevoke.serviceNameEn,
              }
            : { ...pendingRevoke, status: 'revoked' },
        );
      }
      pushToast({
        variant: 'success',
        title: t.common.savedSuccess,
        description: pendingRevoke.serialNumber,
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
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">{t.activations.title}</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.activations.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#b89024]/30 bg-white p-3.5 sm:grid-cols-3 sm:p-4 dark:border-[#D4AF37]/24 dark:bg-slate-900">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 start-3" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t.activations.searchPlaceholder}
            className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-slate-50 py-2 ps-9 pe-3 text-xs text-slate-900 focus:border-[#D4AF37] focus:bg-white focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        <select
          value={serviceFilter}
          onChange={(e) => {
            setServiceFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-[44px] rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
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
            setStatusFilter(e.target.value as ActivationStatus | 'all');
            setPage(1);
          }}
          className="min-h-[44px] rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
        >
          <option value="all">{t.common.status}: {t.common.all}</option>
          <option value="active">{t.statuses.activation.active}</option>
          <option value="revoked">{t.statuses.activation.revoked}</option>
          <option value="expired">{t.statuses.activation.expired}</option>
        </select>
      </div>

      <DataStateWrapper
        loading={loading}
        error={error}
        isPermissionError={isPermissionError}
        isEmpty={rows.length === 0}
        onRetry={reload}
        onResetFilters={handleResetFilters}
      >
        <div className="overflow-hidden rounded-xl border border-[#b89024]/30 bg-white dark:border-[#D4AF37]/24 dark:bg-slate-900">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-[#b89024]/30 bg-slate-50/80 text-slate-500 dark:border-[#D4AF37]/24 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">{t.cards.serialNumber}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.cards.owner}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.cards.service}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.common.activatedAt}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.common.status}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.activations.deactivatedAt}</th>
                  <th className="px-4 py-3 text-end font-medium">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#b89024]/18 dark:divide-[#D4AF37]/18">
                {paginatedRows.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {item.serialNumber}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">{item.id}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {formatOwnerName(item)}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {formatOwnerPhone(item)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {formatServiceName(item)}
                    </td>
                    <td className="px-4 py-3 text-slate-500 tabular-nums dark:text-slate-400">
                      {formatDateTime(item.activatedAt, language)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusTag
                        label={t.statuses.activation[item.status]}
                        tone={getActivationStatusTone(item.status)}
                      />
                    </td>
                    <td className="px-4 py-3 text-slate-500 tabular-nums dark:text-slate-400">
                      {item.deactivatedAt ? formatDateTime(item.deactivatedAt, language) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedActivation(item)}
                          title={t.common.details}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {item.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => setPendingRevoke(item)}
                            title={t.activations.revokeActivation}
                            className="rounded-md p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            <Ban className="h-4 w-4" />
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
            {paginatedRows.map((item) => (
              <div key={item.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="break-all font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {item.serialNumber}
                    </div>
                    <div className="text-xs text-slate-500">
                      {formatOwnerName(item)} · {formatServiceName(item)}
                    </div>
                  </div>
                  <StatusTag
                    label={t.statuses.activation[item.status]}
                    tone={getActivationStatusTone(item.status)}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400 tabular-nums">
                  <span>{formatDateTime(item.activatedAt, language)}</span>
                  {item.userPhone && item.userPhone !== '—' && (
                    <>
                      <span>·</span>
                      <span className="font-mono">{item.userPhone}</span>
                    </>
                  )}
                </div>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedActivation(item)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#D4AF37]/28 dark:text-slate-200"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>{t.common.details}</span>
                  </button>
                  {item.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => setPendingRevoke(item)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50/70 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      <span>{t.activations.revokeActivation}</span>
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

      <SlideOverDrawer
        open={Boolean(selectedActivation)}
        onClose={() => setSelectedActivation(null)}
        title={selectedActivation?.serialNumber ?? ''}
        subtitle={selectedActivation?.id}
      >
        {selectedActivation && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">{t.common.status}</span>
              <StatusTag
                label={t.statuses.activation[selectedActivation.status]}
                tone={getActivationStatusTone(selectedActivation.status)}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#b89024]/30 bg-slate-50/70 p-4 sm:grid-cols-2 dark:border-[#D4AF37]/24 dark:bg-slate-800/40">
              <div>
                <div className="text-slate-500">{t.cards.owner}</div>
                <div className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                  {formatOwnerName(selectedActivation)}
                </div>
                <div className="font-mono text-slate-500">{formatOwnerPhone(selectedActivation)}</div>
                {selectedActivation.userId && (
                  <div className="mt-0.5 break-all font-mono text-[11px] text-slate-400">
                    {selectedActivation.userId}
                  </div>
                )}
              </div>
              <div>
                <div className="text-slate-500">{t.cards.service}</div>
                <div className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                  {formatServiceName(selectedActivation)}
                </div>
                {selectedActivation.serviceId && (
                  <div className="mt-0.5 break-all font-mono text-[11px] text-slate-400">
                    {selectedActivation.serviceId}
                  </div>
                )}
              </div>
              <div>
                <div className="text-slate-500">{t.common.activatedAt}</div>
                <div className="mt-1 tabular-nums text-slate-800 dark:text-slate-200">
                  {formatDateTime(selectedActivation.activatedAt, language)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{t.activations.initiatedBy}</div>
                <div className="mt-1 text-slate-800 dark:text-slate-200">
                  {selectedActivation.initiatedBy === 'owner'
                    ? t.activations.ownerInitiated
                    : t.activations.adminInitiated}
                </div>
              </div>
            </div>

            {selectedActivation.status === 'revoked' && (
              <div className="space-y-1.5 rounded-xl border border-red-200 bg-red-50/60 p-4 dark:border-red-900/60 dark:bg-red-950/30">
                <div className="font-semibold text-red-800 dark:text-red-300">
                  {t.activations.deactivationReason}
                </div>
                <p className="text-red-700 dark:text-red-200">
                  {language === 'ar'
                    ? selectedActivation.deactivationReasonAr ?? t.common.none
                    : selectedActivation.deactivationReasonEn ?? t.common.none}
                </p>
                <div className="tabular-nums text-[11px] text-red-600/80 dark:text-red-300/80">
                  {formatDateTime(selectedActivation.deactivatedAt, language)}
                </div>
              </div>
            )}

            {selectedActivation.status === 'active' && (
              <div className="border-t border-[#b89024]/30 pt-4 dark:border-[#D4AF37]/24">
                <button
                  type="button"
                  onClick={() => setPendingRevoke(selectedActivation)}
                  className="min-h-[44px] w-full rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 sm:min-h-0 sm:w-auto"
                >
                  {t.activations.revokeActivation}
                </button>
              </div>
            )}
          </div>
        )}
      </SlideOverDrawer>

      <ConfirmDialog
        open={Boolean(pendingRevoke)}
        onClose={() => setPendingRevoke(null)}
        onConfirm={executeRevoke}
        title={t.activations.confirmRevokeTitle}
        description={t.activations.confirmRevokeDesc}
        targetLabel={
          pendingRevoke ? `${pendingRevoke.serialNumber} · ${formatOwnerName(pendingRevoke)}` : undefined
        }
      />
    </div>
  );
}
