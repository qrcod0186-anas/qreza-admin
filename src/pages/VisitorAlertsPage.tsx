import { useState } from 'react';
import { Eye, Search } from 'lucide-react';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { Pagination } from '@/src/components/Pagination';
import { SlideOverDrawer } from '@/src/components/SlideOverDrawer';
import { StatusTag } from '@/src/components/StatusTag';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { alertsService } from '@/src/services';
import type { AlertStatus, AlertType, ViewLoadMode, VisitorAlert } from '@/src/types';
import { formatDateTime } from '@/src/utils/formatters';
import { getAlertStatusTone } from '@/src/utils/statusHelpers';

interface VisitorAlertsPageProps {
  loadMode: ViewLoadMode;
  resetKey: number;
}

const ALERT_TYPES: AlertType[] = [
  'new_scan',
  'urgent_contact',
  'parking_notice',
  'lost_found_ping',
  'suspicious_scan',
];

const ALERT_STATUSES: AlertStatus[] = ['unread', 'acknowledged', 'resolved', 'escalated'];

export function VisitorAlertsPage({ loadMode, resetKey }: VisitorAlertsPageProps) {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<AlertType | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<AlertStatus | 'all'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [selectedAlert, setSelectedAlert] = useState<VisitorAlert | null>(null);

  const { data: alerts, loading, error, reload } = useAsyncData(
    () =>
      alertsService.listAlerts({
        search,
        type: typeFilter,
        status: statusFilter,
        dateFrom: dateFrom || undefined,
      }),
    [search, typeFilter, statusFilter, dateFrom, resetKey],
  );

  const effectiveLoading = loadMode === 'loading' || loading;
  const effectiveError = loadMode === 'error' ? 'SIMULATED_ERROR' : error;
  const rows = alerts ?? [];
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const paginatedRows = rows.slice((page - 1) * pageSize, page * pageSize);

  const handleResetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setStatusFilter('all');
    setDateFrom('');
    setPage(1);
  };

  const handleStatusChange = async (alert: VisitorAlert, nextStatus: AlertStatus) => {
    const res = await alertsService.updateAlertStatus(alert.id, nextStatus);
    if (selectedAlert?.id === alert.id) setSelectedAlert(res.data);
    await reload();
    pushToast({
      variant: 'info',
      title: `${t.common.demoToastPrefix} ${alert.cardSerialNumber}`,
      description: t.common.demoToastNotSaved,
    });
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">{t.alerts.title}</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.alerts.subtitle}</p>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 start-3" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t.alerts.searchPlaceholder}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 ps-9 pe-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as AlertType | 'all');
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        >
          <option value="all">{t.alerts.filterType}: {t.common.all}</option>
          {ALERT_TYPES.map((tp) => (
            <option key={tp} value={tp}>
              {t.alerts.types[tp]}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as AlertStatus | 'all');
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        >
          <option value="all">{t.alerts.filterStatus}: {t.common.all}</option>
          {ALERT_STATUSES.map((st) => (
            <option key={st} value={st}>
              {t.statuses.alert[st]}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setDateFrom(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
      </div>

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
                  <th className="px-4 py-3 text-start font-medium">{t.alerts.alertType}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.alerts.linkedCard}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.alerts.cardOwner}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.common.status}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.alerts.createdTime}</th>
                  <th className="px-4 py-3 text-end font-medium">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedRows.map((alert) => (
                  <tr key={alert.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {t.alerts.types[alert.type]}
                      </div>
                      <div className="line-clamp-1 text-[11px] text-slate-500">
                        {language === 'ar' ? alert.summaryAr : alert.summaryEn}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono font-medium text-slate-900 dark:text-slate-100">
                        {alert.cardSerialNumber}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {language === 'ar' ? alert.serviceNameAr : alert.serviceNameEn}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {alert.ownerName}
                    </td>
                    <td className="px-4 py-3">
                      <StatusTag
                        label={t.statuses.alert[alert.status]}
                        tone={getAlertStatusTone(alert.status)}
                      />
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-500">
                      {formatDateTime(alert.createdAt, language)}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <button
                        type="button"
                        onClick={() => setSelectedAlert(alert)}
                        className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                        title={t.common.details}
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="divide-y divide-slate-200 md:hidden dark:divide-slate-800">
            {paginatedRows.map((alert) => (
              <div key={alert.id} className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t.alerts.types[alert.type]}
                    </div>
                    <div className="font-mono text-xs text-slate-500">
                      {alert.cardSerialNumber} · {alert.ownerName}
                    </div>
                  </div>
                  <StatusTag
                    label={t.statuses.alert[alert.status]}
                    tone={getAlertStatusTone(alert.status)}
                  />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {language === 'ar' ? alert.summaryAr : alert.summaryEn}
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedAlert(alert)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                >
                  {t.common.details}
                </button>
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

      {/* Alert Details Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedAlert)}
        onClose={() => setSelectedAlert(null)}
        title={selectedAlert ? t.alerts.types[selectedAlert.type] : ''}
        subtitle={selectedAlert?.cardSerialNumber}
      >
        {selectedAlert && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">{t.common.status}</span>
              <StatusTag
                label={t.statuses.alert[selectedAlert.status]}
                tone={getAlertStatusTone(selectedAlert.status)}
              />
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {language === 'ar' ? selectedAlert.summaryAr : selectedAlert.summaryEn}
              </div>
              <div className="text-slate-500">
                {selectedAlert.ownerName} ·{' '}
                {language === 'ar' ? selectedAlert.serviceNameAr : selectedAlert.serviceNameEn}
              </div>
              <div className="tabular-nums text-slate-400">
                {formatDateTime(selectedAlert.createdAt, language)}
              </div>
            </div>

            {selectedAlert.details && (
              <div className="space-y-2 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {t.alerts.additionalDetails}
                </div>
                {selectedAlert.details.visitorMessage && (
                  <p className="rounded-lg bg-slate-50 p-3 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {selectedAlert.details.visitorMessage}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-500">
                  {selectedAlert.details.city && <div>{selectedAlert.details.city}</div>}
                  {selectedAlert.details.deviceType && <div>{selectedAlert.details.deviceType}</div>}
                  {selectedAlert.details.visitorIpMasked && (
                    <div className="font-mono">{selectedAlert.details.visitorIpMasked}</div>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => handleStatusChange(selectedAlert, 'acknowledged')}
                className="rounded-lg border border-slate-200 px-3 py-2 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {t.alerts.acknowledge}
              </button>
              <button
                type="button"
                onClick={() => handleStatusChange(selectedAlert, 'resolved')}
                className="rounded-lg bg-emerald-600 px-3 py-2 font-medium text-white hover:bg-emerald-700"
              >
                {t.alerts.resolveAlert}
              </button>
              <button
                type="button"
                onClick={() => handleStatusChange(selectedAlert, 'escalated')}
                className="rounded-lg bg-red-600 px-3 py-2 font-medium text-white hover:bg-red-700"
              >
                {t.alerts.escalateAlert}
              </button>
            </div>
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}
