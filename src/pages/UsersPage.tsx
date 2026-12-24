import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Eye,
  History,
  Layers,
  Lock,
  Search,
  ShieldCheck,
  ShieldOff,
  UserCheck,
} from 'lucide-react';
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
import type {
  ActivationStatus,
  CardStatus,
  PlatformUser,
  UserAccountStatus,
} from '@/src/types';
import { formatDateTime, formatNumber } from '@/src/utils/formatters';
import {
  getActivationStatusTone,
  getCardStatusTone,
  getUserStatusTone,
} from '@/src/utils/statusHelpers';

const KNOWN_CARD_STATUSES = new Set<CardStatus>([
  'available',
  'reserved',
  'active',
  'suspended',
  'blocked',
  'retired',
]);

function isCardStatus(status: string): status is CardStatus {
  return KNOWN_CARD_STATUSES.has(status as CardStatus);
}

export function UsersPage() {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();
  const { hasPermission } = useCurrentAdmin();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<UserAccountStatus | 'all'>('all');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [pendingToggleUser, setPendingToggleUser] = useState<{
    user: PlatformUser;
    nextStatus: UserAccountStatus;
  } | null>(null);

  const canManageUsers = hasPermission('users.manage');

  const {
    data: directory,
    loading,
    error,
    isPermissionError,
    reload,
  } = useAsyncData(() => usersService.getUsersDirectory(), []);

  const allUsers = directory?.users ?? [];

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return allUsers.filter((user) => {
      if (query) {
        const matchesId = user.id.toLowerCase().includes(query);
        const matchesProfileId = (user.profileId ?? '').toLowerCase().includes(query);
        const matchesName = user.fullName.toLowerCase().includes(query);
        const matchesEmail = user.email.toLowerCase().includes(query);
        const matchesPhone = user.phone.toLowerCase().includes(query);
        if (!matchesId && !matchesProfileId && !matchesName && !matchesEmail && !matchesPhone) {
          return false;
        }
      }
      if (statusFilter !== 'all' && user.status !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [allUsers, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = filteredUsers.slice((safePage - 1) * pageSize, safePage * pageSize);

  const selectedUser = useMemo(
    () => (selectedUserId ? allUsers.find((u) => u.id === selectedUserId) ?? null : null),
    [allUsers, selectedUserId],
  );

  const displayValue = (value: string | null | undefined) =>
    value && value.trim().length > 0 ? value : t.users.notAvailable;

  const formatServiceTitle = (nameAr: string, nameEn: string) => {
    if (language === 'ar') {
      return nameAr || nameEn || t.users.notAvailable;
    }
    return nameEn || nameAr || t.users.notAvailable;
  };

  const renderCardStatusTag = (rawStatus: string) => {
    if (isCardStatus(rawStatus)) {
      return (
        <StatusTag label={t.statuses.card[rawStatus]} tone={getCardStatusTone(rawStatus)} />
      );
    }
    return <StatusTag label={rawStatus || t.users.notAvailable} tone="neutral" />;
  };

  const renderActivationStatusTag = (status: ActivationStatus) => (
    <StatusTag
      label={t.statuses.activation[status]}
      tone={getActivationStatusTone(status)}
    />
  );

  const handleResetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setPage(1);
  };

  const executeToggleStatus = async () => {
    if (!pendingToggleUser) return;
    const { user, nextStatus } = pendingToggleUser;
    try {
      await usersService.updateUserStatus(user.id, nextStatus);
      await reload();
      pushToast({
        variant: 'success',
        title: t.common.savedSuccess,
        description: `${displayValue(user.fullName)} → ${t.statuses.user[nextStatus]}`,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: t.common.operationFailed,
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const authNoticeText = useMemo(() => {
    if (!directory) return null;
    let base: string | null = null;
    switch (directory.authLookupStatus) {
      case 'edge_function_not_deployed':
        base = t.users.authLookupNotDeployedNotice;
        break;
      case 'auth_required':
        base = t.users.authLookupAuthRequiredNotice;
        break;
      case 'permission_denied':
        base = t.users.authLookupPermissionNotice;
        break;
      case 'cors_blocked':
        base = t.users.authLookupCorsNotice;
        break;
      case 'server_misconfigured':
        base = t.users.authLookupServerConfigNotice;
        break;
      case 'unavailable':
        base = t.users.authLookupUnavailableNotice;
        break;
      case 'connected':
        return directory.authLookupTruncated ? t.users.authLookupTruncatedNotice : null;
      default:
        return null;
    }
    return directory.hasRpcEmailFallback
      ? `${base} ${t.users.authLookupProfilesFallbackHint}`
      : base;
  }, [directory, t.users]);

  const partialRelationsNotice =
    directory && (!directory.cardsLookupOk || !directory.activationsLookupOk)
      ? t.users.cardsPermissionPartialNotice
      : null;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">{t.users.title}</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.users.subtitle}</p>
      </div>

      <div className="space-y-2">
        <div className="flex items-start gap-2.5 rounded-xl border border-[#b89024]/30 bg-white px-4 py-3 text-xs text-slate-600 dark:border-[#D4AF37]/24 dark:bg-slate-900 dark:text-slate-300">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
          <span>{t.users.privacyNote}</span>
        </div>

        {(authNoticeText || partialRelationsNotice) && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="space-y-1">
              {authNoticeText && <div>{authNoticeText}</div>}
              {partialRelationsNotice && <div>{partialRelationsNotice}</div>}
            </div>
          </div>
        )}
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
            placeholder={t.users.searchPlaceholder}
            className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-slate-50 py-2 ps-9 pe-3 text-xs text-slate-900 focus:border-[#D4AF37] focus:bg-white focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as UserAccountStatus | 'all');
            setPage(1);
          }}
          aria-label={t.common.status}
          className="min-h-[44px] rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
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
        isEmpty={filteredUsers.length === 0}
        onRetry={reload}
        onResetFilters={handleResetFilters}
      >
        <div className="overflow-hidden rounded-xl border border-[#b89024]/30 bg-white dark:border-[#D4AF37]/24 dark:bg-slate-900">
          {/* Desktop / Tablet Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-[#b89024]/30 bg-slate-50/80 text-slate-500 dark:border-[#D4AF37]/24 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">{t.users.fullName}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.users.phone}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.users.email}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.users.userId}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.users.ownedCards}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.common.status}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.users.joinedAt}</th>
                  <th className="px-4 py-3 text-end font-medium">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#b89024]/18 dark:divide-[#D4AF37]/18">
                {paginatedRows.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {displayValue(user.fullName)}
                      </div>
                      {user.city && (
                        <div className="mt-0.5 text-[11px] text-slate-400">{user.city}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700 tabular-nums dark:text-slate-300">
                      {displayValue(user.phone)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="break-all text-slate-800 dark:text-slate-200">
                        {displayValue(user.email)}
                      </div>
                      {user.email && user.emailConfirmedAt !== undefined && (
                        <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
                          {user.emailConfirmedAt ? (
                            <>
                              <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                              <span>{t.users.emailVerified}</span>
                            </>
                          ) : (
                            <span>{t.users.emailUnverified}</span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div
                        className="max-w-[170px] truncate font-mono text-[11px] text-slate-600 dark:text-slate-400"
                        title={user.id}
                      >
                        {user.id}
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
                      {formatDateTime(user.joinedAt, language)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedUserId(user.id)}
                          title={t.common.details}
                          aria-label={`${t.common.details}: ${displayValue(user.fullName)}`}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={!canManageUsers}
                          title={!canManageUsers ? t.users.noPermissionHint : undefined}
                          aria-label={
                            user.status === 'active'
                              ? t.users.suspendAccount
                              : t.users.reactivateAccount
                          }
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

          {/* Mobile Card Layout */}
          <div className="divide-y divide-[#b89024]/25 md:hidden dark:divide-[#D4AF37]/18">
            {paginatedRows.map((user) => (
              <div key={user.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {displayValue(user.fullName)}
                    </div>
                    <div className="mt-0.5 break-all text-xs text-slate-600 dark:text-slate-300">
                      {displayValue(user.email)}
                    </div>
                  </div>
                  <StatusTag
                    label={t.statuses.user[user.status]}
                    tone={getUserStatusTone(user.status)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2.5 text-[11px] dark:bg-slate-800/60">
                  <div>
                    <div className="text-slate-400">{t.users.phone}</div>
                    <div className="mt-0.5 font-mono text-slate-800 tabular-nums dark:text-slate-200">
                      {displayValue(user.phone)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">{t.users.ownedCards}</div>
                    <div className="mt-0.5 font-mono font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                      {formatNumber(user.ownedCardsCount, language)}
                    </div>
                  </div>
                  <div className="col-span-2">
                    <div className="text-slate-400">{t.users.userId}</div>
                    <div className="mt-0.5 break-all font-mono text-slate-600 dark:text-slate-300">
                      {user.id}
                    </div>
                  </div>
                  <div className="col-span-2">
                    <div className="text-slate-400">{t.users.joinedAt}</div>
                    <div className="mt-0.5 text-slate-600 tabular-nums dark:text-slate-300">
                      {formatDateTime(user.joinedAt, language)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedUserId(user.id)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#D4AF37]/28 dark:text-slate-200"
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
            page={safePage}
            totalPages={totalPages}
            totalItems={filteredUsers.length}
            onPageChange={setPage}
          />
        </div>
      </DataStateWrapper>

      {/* User Details Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedUser)}
        onClose={() => setSelectedUserId(null)}
        title={selectedUser ? displayValue(selectedUser.fullName) : ''}
        subtitle={
          selectedUser
            ? `${selectedUser.id} · ${displayValue(selectedUser.email)}`
            : undefined
        }
      >
        {selectedUser && (
          <div className="space-y-6 text-xs">
            {/* 1. Profile & Account Summary */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                  {t.users.profileSummaryTitle}
                </h4>
                <StatusTag
                  label={t.statuses.user[selectedUser.status]}
                  tone={getUserStatusTone(selectedUser.status)}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#b89024]/30 bg-slate-50/70 p-4 sm:grid-cols-2 dark:border-[#D4AF37]/24 dark:bg-slate-800/40">
                <div className="sm:col-span-2">
                  <div className="text-slate-500">{t.users.userId}</div>
                  <div className="mt-1 break-all font-mono font-medium text-slate-900 dark:text-slate-100">
                    {selectedUser.id}
                  </div>
                </div>

                {selectedUser.profileId && (
                  <div className="sm:col-span-2">
                    <div className="text-slate-500">{t.users.profileIdLabel}</div>
                    <div className="mt-1 break-all font-mono text-slate-700 dark:text-slate-300">
                      {selectedUser.profileId}
                    </div>
                  </div>
                )}

                <div>
                  <div className="text-slate-500">{t.users.email}</div>
                  <div className="mt-1 break-all font-medium text-slate-900 dark:text-slate-100">
                    {displayValue(selectedUser.email)}
                  </div>
                  {selectedUser.email && selectedUser.emailConfirmedAt !== undefined && (
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {selectedUser.emailConfirmedAt
                        ? `${t.users.emailVerified} (${formatDateTime(selectedUser.emailConfirmedAt, language)})`
                        : t.users.emailUnverified}
                    </div>
                  )}
                </div>

                <div>
                  <div className="text-slate-500">{t.users.phone}</div>
                  <div className="mt-1 font-mono font-medium text-slate-900 tabular-nums dark:text-slate-100">
                    {displayValue(selectedUser.phone)}
                  </div>
                </div>

                <div>
                  <div className="text-slate-500">{t.users.city}</div>
                  <div className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                    {displayValue(selectedUser.city)}
                  </div>
                </div>

                <div>
                  <div className="text-slate-500">{t.users.joinedAt}</div>
                  <div className="mt-1 tabular-nums text-slate-800 dark:text-slate-200">
                    {formatDateTime(selectedUser.joinedAt, language)}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <div className="text-slate-500">{t.users.lastActive}</div>
                  <div className="mt-1 tabular-nums text-slate-800 dark:text-slate-200">
                    {formatDateTime(selectedUser.lastActiveAt, language)}
                  </div>
                </div>
              </div>
            </section>

            {/* 2. Linked Services */}
            <section className="space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                <Layers className="h-3.5 w-3.5 text-slate-500" />
                <h4>
                  {t.users.enabledServices} ({formatNumber(selectedUser.enabledServices.length, language)})
                </h4>
              </div>
              {selectedUser.enabledServices.length === 0 ? (
                <p className="text-slate-500">{t.common.none}</p>
              ) : (
                <div className="divide-y divide-[#b89024]/18 rounded-xl border border-[#b89024]/30 dark:divide-[#D4AF37]/18 dark:border-[#D4AF37]/24">
                  {selectedUser.enabledServices.map((srv) => (
                    <div
                      key={srv.id}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-slate-800 dark:text-slate-200"
                    >
                      <span className="font-medium">
                        {formatServiceTitle(srv.nameAr, srv.nameEn)}
                      </span>
                      {srv.serviceCode && (
                        <span className="font-mono text-[11px] text-slate-500">
                          {srv.serviceCode}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 3. Owned Cards */}
            <section className="space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                <CreditCard className="h-3.5 w-3.5 text-slate-500" />
                <h4>
                  {t.users.ownedCards} ({formatNumber(selectedUser.ownedCardsCount, language)})
                </h4>
              </div>
              {selectedUser.ownedCards.length === 0 ? (
                <p className="text-slate-500">{t.common.none}</p>
              ) : (
                <div className="divide-y divide-[#b89024]/18 rounded-xl border border-[#b89024]/30 dark:divide-[#D4AF37]/18 dark:border-[#D4AF37]/24">
                  {selectedUser.ownedCards.map((c) => (
                    <div
                      key={c.cardId || c.serialNumber}
                      className="space-y-1.5 px-3.5 py-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {c.serialNumber || c.cardId}
                        </span>
                        {renderCardStatusTag(c.status)}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>{formatServiceTitle(c.serviceNameAr, c.serviceNameEn)}</span>
                        <span className="tabular-nums">
                          {c.activatedAt
                            ? `${t.users.activatedAtLabel}: ${formatDateTime(c.activatedAt, language)}`
                            : formatDateTime(c.createdAt, language)}
                        </span>
                      </div>
                      {(c.batchCode || typeof c.scanCount === 'number') && (
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                          {c.batchCode && (
                            <span className="font-mono">
                              {t.users.batchLabel}: {c.batchCode}
                            </span>
                          )}
                          {typeof c.scanCount === 'number' && (
                            <span className="tabular-nums">
                              {t.users.scansLabel}: {formatNumber(c.scanCount, language)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 4. Ownership History */}
            <section className="space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                <ShieldCheck className="h-3.5 w-3.5 text-slate-500" />
                <h4>
                  {t.users.ownershipHistory} ({formatNumber(selectedUser.ownershipHistory.length, language)})
                </h4>
              </div>
              {directory && !directory.hasExplicitOwnershipHistory && selectedUser.ownershipHistory.length > 0 && (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  {t.users.derivedOwnershipNotice}
                </p>
              )}
              {selectedUser.ownershipHistory.length === 0 ? (
                <p className="text-slate-500">{t.common.none}</p>
              ) : (
                <div className="divide-y divide-[#b89024]/18 rounded-xl border border-[#b89024]/30 dark:divide-[#D4AF37]/18 dark:border-[#D4AF37]/24">
                  {selectedUser.ownershipHistory.map((item) => (
                    <div key={item.id} className="space-y-1 px-3.5 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-mono font-medium text-slate-900 dark:text-slate-100">
                          {item.serialNumber} · {t.users.ownershipEvents[item.eventType]}
                        </div>
                        {item.cardStatus && renderCardStatusTag(item.cardStatus)}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>{formatServiceTitle(item.serviceNameAr, item.serviceNameEn)}</span>
                        <span className="tabular-nums text-slate-400">
                          {formatDateTime(item.occurredAt, language)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 5. Activation & Revocation History */}
            <section className="space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                <History className="h-3.5 w-3.5 text-slate-500" />
                <h4>
                  {t.users.activationHistory} ({formatNumber(selectedUser.activationHistory?.length ?? 0, language)})
                </h4>
              </div>
              {!selectedUser.activationHistory || selectedUser.activationHistory.length === 0 ? (
                <p className="text-slate-500">{t.common.none}</p>
              ) : (
                <div className="divide-y divide-[#b89024]/18 rounded-xl border border-[#b89024]/30 dark:divide-[#D4AF37]/18 dark:border-[#D4AF37]/24">
                  {selectedUser.activationHistory.map((act) => (
                    <div key={act.id} className="space-y-1.5 px-3.5 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {act.serialNumber || act.cardId}
                        </span>
                        {renderActivationStatusTag(act.status)}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>{formatServiceTitle(act.serviceNameAr, act.serviceNameEn)}</span>
                        <span>
                          {t.users.initiatedByLabel}:{' '}
                          {act.initiatedBy === 'admin'
                            ? t.users.initiatedByAdmin
                            : t.users.initiatedByOwner}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 tabular-nums">
                        <span>
                          {t.users.activatedAtLabel}: {formatDateTime(act.activatedAt, language)}
                        </span>
                        {act.deactivatedAt && (
                          <span>
                            {t.users.deactivatedAtLabel}: {formatDateTime(act.deactivatedAt, language)}
                          </span>
                        )}
                      </div>
                      {act.deactivationReason && (
                        <div className="text-[11px] text-red-600 dark:text-red-400">
                          {t.users.deactivationReasonLabel}: {act.deactivationReason}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 6. Account Status Control (only allowed mutation via admin_set_user_status) */}
            <div className="border-t border-[#b89024]/30 pt-4 dark:border-[#D4AF37]/24">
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
            ? `${displayValue(pendingToggleUser.user.fullName)} (${displayValue(pendingToggleUser.user.email || pendingToggleUser.user.id)})`
            : undefined
        }
        danger={pendingToggleUser?.nextStatus === 'suspended'}
      />
    </div>
  );
}
