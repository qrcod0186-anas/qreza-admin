import { useState } from 'react';
import { Eye, Search } from 'lucide-react';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { Pagination } from '@/src/components/Pagination';
import { SlideOverDrawer } from '@/src/components/SlideOverDrawer';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { auditLogsService } from '@/src/services';
import type { AuditActionType, AuditLogEntry, ViewLoadMode } from '@/src/types';
import { formatDateTime } from '@/src/utils/formatters';

interface AuditLogsPageProps {
  loadMode: ViewLoadMode;
  resetKey: number;
}

const ACTION_TYPES: AuditActionType[] = [
  'card_created',
  'card_batch_created',
  'card_status_changed',
  'user_status_changed',
  'service_updated',
  'ban_applied',
  'unblock_reviewed',
  'admin_updated',
  'settings_updated',
];

export function AuditLogsPage({ loadMode, resetKey }: AuditLogsPageProps) {
  const { language, t } = useLanguage();

  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<AuditActionType | 'all'>('all');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);

  const { data: logs, loading, error, reload } = useAsyncData(
    () => auditLogsService.listAuditLogs({ search, actionType: actionFilter }),
    [search, actionFilter, resetKey],
  );

  const effectiveLoading = loadMode === 'loading' || loading;
  const effectiveError = loadMode === 'error' ? 'SIMULATED_ERROR' : error;
  const rows = logs ?? [];
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const paginatedRows = rows.slice((page - 1) * pageSize, page * pageSize);

  const handleResetFilters = () => {
    setSearch('');
    setActionFilter('all');
    setPage(1);
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">{t.auditLogs.title}</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.auditLogs.subtitle}</p>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 start-3" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t.auditLogs.searchPlaceholder}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 ps-9 pe-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => {
            setActionFilter(e.target.value as AuditActionType | 'all');
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        >
          <option value="all">{t.auditLogs.actionType}: {t.common.all}</option>
          {ACTION_TYPES.map((act) => (
            <option key={act} value={act}>
              {t.auditLogs.types[act]}
            </option>
          ))}
        </select>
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
                  <th className="px-4 py-3 text-start font-medium">{t.auditLogs.adminName}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.auditLogs.actionType}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.auditLogs.affectedEntity}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.auditLogs.operationDetails}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.auditLogs.executionTime}</th>
                  <th className="px-4 py-3 text-end font-medium">{t.common.details}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedRows.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {entry.adminName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">{entry.adminRole}</div>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-200">
                      {t.auditLogs.types[entry.actionType]}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono font-medium text-blue-600 dark:text-blue-400">
                        {entry.entityLabel}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">{entry.entityType}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {language === 'ar' ? entry.summaryAr : entry.summaryEn}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-500">
                      {formatDateTime(entry.executedAt, language)}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <button
                        type="button"
                        onClick={() => setSelectedLog(entry)}
                        className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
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
            {paginatedRows.map((entry) => (
              <div key={entry.id} className="space-y-1.5 p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {entry.adminName}
                  </span>
                  <span className="tabular-nums text-slate-400">
                    {formatDateTime(entry.executedAt, language)}
                  </span>
                </div>
                <div className="font-mono text-xs text-blue-600 dark:text-blue-400">
                  {t.auditLogs.types[entry.actionType]} · {entry.entityLabel}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {language === 'ar' ? entry.summaryAr : entry.summaryEn}
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedLog(entry)}
                  className="mt-1 rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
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

      {/* Audit Log Details Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog ? t.auditLogs.types[selectedLog.actionType] : ''}
        subtitle={selectedLog?.id}
      >
        {selectedLog && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
              <div>
                <div className="text-slate-500">{t.auditLogs.adminName}</div>
                <div className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                  {selectedLog.adminName}
                </div>
                <div className="font-mono text-slate-400">{selectedLog.adminRole}</div>
              </div>
              <div>
                <div className="text-slate-500">{t.auditLogs.affectedEntity}</div>
                <div className="mt-1 font-mono font-medium text-blue-600 dark:text-blue-400">
                  {selectedLog.entityLabel}
                </div>
                <div className="font-mono text-slate-400">{selectedLog.entityType}</div>
              </div>
            </div>

            <div className="space-y-1">
              <div className="font-medium text-slate-500">{t.auditLogs.operationDetails}</div>
              <p className="text-slate-800 dark:text-slate-200">
                {language === 'ar' ? selectedLog.summaryAr : selectedLog.summaryEn}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="font-medium text-slate-500">Metadata</div>
              <pre
                dir="ltr"
                className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] text-slate-100 dark:border-slate-800"
              >
                {JSON.stringify(selectedLog.metadata, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}
