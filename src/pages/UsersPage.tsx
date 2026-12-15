import { useState } from 'react';
import { Eye, Lock, Search, ShieldOff, UserCheck } from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { Pagination } from '@/src/components/Pagination';
import { SlideOverDrawer } from '@/src/components/SlideOverDrawer';
import { StatusTag } from '@/src/components/StatusTag';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { usersService } from '@/src/services';
import type { PlatformUser, UserAccountStatus } from '@/src/types';
import { formatDateTime, formatNumber } from '@/src/utils/formatters';
import { getUserStatusTone } from '@/src/utils/statusHelpers';

export function UsersPage() {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();
  const { hasPermission } = useCurrentAdmin();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<UserAccountStatus | 'all'>('all');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [selectedUser, setSelectedUser] = useState<PlatformUser | null>(null);
  const [pendingToggleUser, setPendingToggleUser] = useState<{
    user: PlatformUser;
    nextStatus: UserAccountStatus;
  } | null>(null);

  const canManageUsers = hasPermission('users.manage');

  const { data: users, loading, error, isPermissionError, reload } = useAsyncData(
    () => usersService.listUsers({ search, status: statusFilter }),
    [search, statusFilter],
  );

  const rows = users ?? [];
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const paginatedRows = rows.slice((page - 1) * pageSize, page * pageSize);

  const handleResetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setPage(1);
  };

  const executeToggleStatus = async () => {
    if (!pendingToggleUser) return;
    const { user, nextStatus } = pendingToggleUser;
    try {
      const res = await usersService.updateUserStatus(user.id, nextStatus);
      await reload();
      if (selectedUser?.id === user.id) {
        setSelectedUser(res.data ?? { ...user, status: nextStatus });
      }
      pushToast({
        variant: 'success',
        title: t.common.savedSuccess,
        description: `${user.fullName} → ${t.statuses.user[nextStatus]}`,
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
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">{t.users.title}</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.users.subtitle}</p>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
        <span>{t.users.privacyNote}</span>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:grid-cols-3 sm:p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 start-3" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t.users.searchPlaceholder}
            className="min-h-[44px] w-full rounded-lg border border-slate-200 bg-slate-50 py-2 ps-9 pe-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none sm:min-h-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as UserAccountStatus | 'all');
            setPage(1);
          }}
          aria-label={t.common.status}
          className="min-h-[44px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none sm:min-h-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        >
          <option value="all">{t.common.status}: {t.common.all}</option>
          <option value="active">{t.statuses.user.active}</option>
          <option value="suspended">{t.statuses.user.suspended}</option>
          <option value="pending_verification">{t.statuses.user.pending_verification}</option>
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
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">{t.users.userId}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.users.fullName}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.users.email} · {t.users.phone}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.users.ownedCards}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.common.status}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.users.lastActive}</th>
                  <th className="px-4 py-3 text-end font-medium">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedRows.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-400">
                      {user.id}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {user.fullName}
                      </div>
                      <div className="text-[11px] text-slate-400">{user.city}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-800 dark:text-slate-200">{user.email}</div>
                      <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {user.phone}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                      {formatNumber(user.ownedCardsCount, language)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusTag
                        label={t.statuses.user[user.status]}
                        tone={getUserStatusTone(user.status)}
                      />
                    </td>
                    <td className="px-4 py-3 text-slate-500 tabular-nums dark:text-slate-400">
                      {formatDateTime(user.lastActiveAt, language)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedUser(user)}
                          title={t.common.details}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={!canManageUsers}
                          title={!canManageUsers ? t.users.noPermissionHint : undefined}
                          onClick={() =>
                            setPendingToggleUser({
                              user,
                              nextStatus: user.status === 'active' ? 'suspended' : 'active',
                            })
                          }
                          className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          {user.status === 'active' ? (
                            <ShieldOff className="h-4 w-4 text-red-600 dark:text-red-400" />
                          ) : (
                            <UserCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-slate-200 md:hidden dark:divide-slate-800">
            {paginatedRows.map((user) => (
              <div key={user.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {user.fullName}
                    </div>
                    <div className="break-all text-xs text-slate-500">{user.email}</div>
                  </div>
                  <StatusTag
                    label={t.statuses.user[user.status]}
                    tone={getUserStatusTone(user.status)}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  <span className="font-mono">{user.phone || '—'}</span>
                  <span>·</span>
                  <span>{user.city || '—'}</span>
                  <span>·</span>
                  <span>
                    {t.users.ownedCards}: {formatNumber(user.ownedCardsCount, language)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 tabular-nums">
                  {t.users.lastActive}: {formatDateTime(user.lastActiveAt, language)}
                </div>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedUser(user)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>{t.common.details}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!canManageUsers}
                    title={!canManageUsers ? t.users.noPermissionHint : undefined}
                    onClick={() =>
                      setPendingToggleUser({
                        user,
                        nextStatus: user.status === 'active' ? 'suspended' : 'active',
                      })
                    }
                    className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-white disabled:cursor-not-allowed disabled:opacity-40 ${
                      user.status === 'active'
                        ? 'bg-red-600 hover:bg-red-700'
                        : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    {user.status === 'active' ? (
                      <>
                        <ShieldOff className="h-3.5 w-3.5" />
                        <span>{t.users.suspendAccount}</span>
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-3.5 w-3.5" />
                        <span>{t.users.reactivateAccount}</span>
                      </>
                    )}
                  </button>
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

      {/* User Details Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedUser)}
        onClose={() => setSelectedUser(null)}
        title={selectedUser?.fullName ?? ''}
        subtitle={selectedUser ? `${selectedUser.id} · ${selectedUser.email}` : undefined}
      >
        {selectedUser && (
          <div className="space-y-5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">{t.common.status}</span>
              <StatusTag
                label={t.statuses.user[selectedUser.status]}
                tone={getUserStatusTone(selectedUser.status)}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-800/40">
              <div>
                <div className="text-slate-500">{t.users.phone}</div>
                <div className="mt-1 font-mono font-medium text-slate-900 dark:text-slate-100">
                  {selectedUser.phone}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{t.users.city}</div>
                <div className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                  {selectedUser.city}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{t.users.joinedAt}</div>
                <div className="mt-1 tabular-nums text-slate-800 dark:text-slate-200">
                  {formatDateTime(selectedUser.joinedAt, language)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{t.users.lastActive}</div>
                <div className="mt-1 tabular-nums text-slate-800 dark:text-slate-200">
                  {formatDateTime(selectedUser.lastActiveAt, language)}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                {t.users.enabledServices}
              </h4>
              {selectedUser.enabledServices.length === 0 ? (
                <p className="text-slate-500">{t.common.none}</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {selectedUser.enabledServices.map((srv) => (
                    <div key={srv.id} className="px-3.5 py-2.5 text-slate-800 dark:text-slate-200">
                      {language === 'ar' ? srv.nameAr : srv.nameEn}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                {t.users.ownedCards} ({formatNumber(selectedUser.ownedCardsCount, language)})
              </h4>
              {selectedUser.ownedCards.length === 0 ? (
                <p className="text-slate-500">{t.common.none}</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {selectedUser.ownedCards.map((c) => (
                    <div key={c.cardId} className="flex items-center justify-between px-3.5 py-2.5">
                      <div>
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {c.serialNumber}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {language === 'ar' ? c.serviceNameAr : c.serviceNameEn}
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500">{c.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedUser.ownershipHistory.length > 0 && (
              <div className="space-y-2">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                  {t.users.ownershipHistory}
                </h4>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {selectedUser.ownershipHistory.map((item) => (
                    <div key={item.id} className="flex items-center justify-between px-3.5 py-2.5">
                      <div>
                        <div className="font-mono font-medium text-slate-900 dark:text-slate-100">
                          {item.serialNumber} · {item.eventType}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {language === 'ar' ? item.serviceNameAr : item.serviceNameEn}
                        </div>
                      </div>
                      <span className="tabular-nums text-[11px] text-slate-400">
                        {formatDateTime(item.occurredAt, language)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
              {!canManageUsers && (
                <p className="mb-2 text-amber-700 dark:text-amber-300">{t.users.noPermissionHint}</p>
              )}
              <button
                type="button"
                disabled={!canManageUsers}
                onClick={() =>
                  setPendingToggleUser({
                    user: selectedUser,
                    nextStatus: selectedUser.status === 'active' ? 'suspended' : 'active',
                  })
                }
                className={`min-h-[44px] w-full rounded-lg px-4 py-2 text-xs font-medium text-white disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-0 sm:w-auto ${
                  selectedUser.status === 'active'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {selectedUser.status === 'active'
                  ? t.users.suspendAccount
                  : t.users.reactivateAccount}
              </button>
            </div>
          </div>
        )}
      </SlideOverDrawer>

      <ConfirmDialog
        open={Boolean(pendingToggleUser)}
        onClose={() => setPendingToggleUser(null)}
        onConfirm={executeToggleStatus}
        title={t.users.confirmToggleTitle}
        description={t.users.confirmToggleDesc}
        targetLabel={
          pendingToggleUser
            ? `${pendingToggleUser.user.fullName} (${pendingToggleUser.user.email})`
            : undefined
        }
        danger={pendingToggleUser?.nextStatus === 'suspended'}
      />
    </div>
  );
}
