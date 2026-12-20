import { useMemo, useState } from 'react';
import { Eye, Search } from 'lucide-react';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { Pagination } from '@/src/components/Pagination';
import { SlideOverDrawer } from '@/src/components/SlideOverDrawer';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { auditLogsService } from '@/src/services';
import type { AuditLogEntry } from '@/src/types';
import { formatDateTime } from '@/src/utils/formatters';

export function AuditLogsPage() {
  const { language, t } = useLanguage();

  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);

  const { data: logs, loading, error, isPermissionError, reload } = useAsyncData(
    () => auditLogsService.listAuditLogs({ search, actionType: actionFilter }),
    [search, actionFilter],
  );

  const rows = logs ?? [];
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const paginatedRows = rows.slice((page - 1) * pageSize, page * pageSize);

  const distinctActionTypes = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => {
      if (r.actionType) set.add(r.actionType);
    });
    return Array.from(set);
  }, [rows]);

  const handleResetFilters = () => {
    setSearch('');
    setActionFilter('all');
    setPage(1);
  };

  const getActionLabel = (actionType: string) => {
    const known = t.auditLogs.types as Record<string, string>;
    return known[actionType] ?? actionType;
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">{t.auditLogs.title}</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.auditLogs.subtitle}</p>
      </div>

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
            placeholder={t.auditLogs.searchPlaceholder}
            className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-slate-50 py-2 ps-9 pe-3 text-xs text-slate-900 focus:border-[#D4AF37] focus:bg-white focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => {
            setActionFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-[44px] rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
        >
          <option value="all">{t.auditLogs.actionType}: {t.common.all}</option>
          {distinctActionTypes.map((act) => (
            <option key={act} value={act}>
              {getActionLabel(act)}
            </option>
          ))}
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
                  <th className="px-4 py-3 text-start font-medium">{t.auditLogs.adminName}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.auditLogs.actionType}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.auditLogs.affectedEntity}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.auditLogs.operationDetails}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.auditLogs.executionTime}</th>
                  <th className="px-4 py-3 text-end font-medium">{t.common.details}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#b89024]/18 dark:divide-[#D4AF37]/18">
                {paginatedRows.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {entry.adminName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">{entry.adminRole}</div>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-200">
                      {getActionLabel(entry.actionType)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono font-medium text-[#9f7b16] dark:text-[#E2C15A]">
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

          <div className="divide-y divide-[#b89024]/25 md:hidden dark:divide-[#D4AF37]/18">
            {paginatedRows.map((entry) => (
              <div key={entry.id} className="space-y-2.5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {entry.adminName}
                  </span>
                  <span className="tabular-nums text-slate-400">
                    {formatDateTime(entry.executedAt, language)}
                  </span>
                </div>
                <div className="break-all font-mono text-xs text-[#9f7b16] dark:text-[#E2C15A]">
                  {getActionLabel(entry.actionType)} · {entry.entityLabel}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {language === 'ar' ? entry.summaryAr : entry.summaryEn}
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedLog(entry)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#D4AF37]/28 dark:text-slate-200"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>{t.common.details}</span>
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

      <SlideOverDrawer
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog ? getActionLabel(selectedLog.actionType) : ''}
        subtitle={selectedLog?.id}
      >
        {selectedLog && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#b89024]/30 bg-slate-50/70 p-4 sm:grid-cols-2 dark:border-[#D4AF37]/24 dark:bg-slate-800/40">
              <div>
                <div className="text-slate-500">{t.auditLogs.adminName}</div>
                <div className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                  {selectedLog.adminName}
                </div>
                <div className="font-mono text-slate-400">{selectedLog.adminRole}</div>
              </div>
              <div>
                <div className="text-slate-500">{t.auditLogs.affectedEntity}</div>
                <div className="mt-1 break-all font-mono font-medium text-[#9f7b16] dark:text-[#E2C15A]">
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
                className="overflow-x-auto rounded-lg border border-[#b89024]/30 bg-slate-950 p-3 font-mono text-[11px] text-slate-100 dark:border-[#D4AF37]/24"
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
