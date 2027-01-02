import React, { useMemo, useState } from 'react';
import { Edit3, Info, Lock, Plus, Power, ShieldCheck } from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { Modal } from '@/src/components/Modal';
import { StatusTag } from '@/src/components/StatusTag';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { adminManagementService, ROLE_PERMISSIONS_MAP } from '@/src/services/adminManagementService';
import type { AdminAccount, AdminPermission, AdminRole } from '@/src/types';
import { formatDateTime } from '@/src/utils/formatters';
import { getAdminRoleTone } from '@/src/utils/statusHelpers';

const ALL_ROLES: AdminRole[] = ['super_admin', 'admin', 'operator', 'support'];

const ALL_PERMISSIONS: AdminPermission[] = [
  'cards.manage',
  'users.manage',
  'services.manage',
  'activations.view',
  'protection.manage',
  'alerts.manage',
  'audit.view',
  'admins.manage',
  'settings.manage',
  'restaurants.manage',
  'subscriptions.manage',
];

export function AdminManagementPage() {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();
  const { currentAdmin, hasPermission } = useCurrentAdmin();

  const isSuperAdmin =
    currentAdmin?.role === 'super_admin' && hasPermission('admins.manage');

  const [editingAdmin, setEditingAdmin] = useState<AdminAccount | null>(null);
  const [editRole, setEditRole] = useState<AdminRole>('admin');
  const [editPermissions, setEditPermissions] = useState<AdminPermission[]>([]);
  const [submittingEdit, setSubmittingEdit] = useState(false);

  const [pendingToggleAdmin, setPendingToggleAdmin] = useState<AdminAccount | null>(null);

  const { data: admins, loading, error, isPermissionError, reload } = useAsyncData(
    () => adminManagementService.listAdmins(),
    [],
  );

  const rows = admins ?? [];

  const activeSuperAdminsCount = useMemo(
    () => rows.filter((a) => a.role === 'super_admin' && a.isActive).length,
    [rows],
  );

  const isSelfAccount = (admin: AdminAccount): boolean => {
    if (!currentAdmin) return false;
    return (
      admin.id === currentAdmin.id ||
      Boolean(admin.userId && currentAdmin.userId && admin.userId === currentAdmin.userId)
    );
  };

  const isLastActiveSuperAdmin = (admin: AdminAccount): boolean =>
    admin.role === 'super_admin' && admin.isActive && activeSuperAdminsCount <= 1;

  const openEditModal = (admin: AdminAccount) => {
    setEditingAdmin(admin);
    setEditRole(admin.role);
    setEditPermissions(admin.permissions);
  };

  const handleTogglePermission = (perm: AdminPermission) => {
    setEditPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  };

  const handleSaveAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAdmin || !isSuperAdmin) return;
    if (isSelfAccount(editingAdmin)) return;
    if (isLastActiveSuperAdmin(editingAdmin) && editRole !== 'super_admin') {
      pushToast({
        variant: 'error',
        title: t.adminManagement.lastSuperAdminBlocked,
      });
      return;
    }

    setSubmittingEdit(true);
    try {
      await adminManagementService.setAdminAccess({
        targetAdminId: editingAdmin.id,
        role: editRole,
        permissions: editPermissions,
        isActive: editingAdmin.isActive,
      });
      setEditingAdmin(null);
      await reload();
      pushToast({
        variant: 'success',
        title: t.common.savedSuccess,
        description: editingAdmin.email,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: t.common.operationFailed,
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmittingEdit(false);
    }
  };

  const executeToggleActive = async () => {
    if (!pendingToggleAdmin || !isSuperAdmin) return;
    if (isSelfAccount(pendingToggleAdmin) || isLastActiveSuperAdmin(pendingToggleAdmin)) return;
    try {
      await adminManagementService.setAdminAccess({
        targetAdminId: pendingToggleAdmin.id,
        role: pendingToggleAdmin.role,
        permissions: pendingToggleAdmin.permissions,
        isActive: !pendingToggleAdmin.isActive,
      });
      await reload();
      pushToast({
        variant: 'success',
        title: t.common.savedSuccess,
        description: pendingToggleAdmin.email,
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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">
            {t.adminManagement.title}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t.adminManagement.subtitle}
          </p>
        </div>

        <button
          type="button"
          disabled
          title={t.adminManagement.addAdminAuthNotice}
          className="inline-flex min-h-[44px] w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 bg-slate-100 px-3.5 py-2 text-xs font-medium text-slate-400 sm:min-h-0 sm:w-auto dark:border-[#D4AF37]/24 dark:bg-slate-900 dark:text-slate-500"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t.adminManagement.addAdminDisabled}</span>
        </button>
      </div>

      {/* Security & Provisioning Notices */}
      <div className="space-y-2.5 rounded-xl border border-[#b89024]/30 bg-white p-4 text-xs dark:border-[#D4AF37]/24 dark:bg-slate-900">
        <div className="flex items-start gap-2.5 text-slate-700 dark:text-slate-300">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
          <span>{t.adminManagement.permissionGuardBanner}</span>
        </div>
        <div className="flex items-start gap-2.5 border-t border-[#b89024]/20 pt-2.5 text-amber-800 dark:border-[#D4AF37]/24 dark:text-amber-300">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{t.adminManagement.addAdminAuthNotice}</span>
        </div>
      </div>

      <DataStateWrapper
        loading={loading}
        error={error}
        isPermissionError={isPermissionError}
        isEmpty={rows.length === 0}
        onRetry={reload}
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {rows.map((admin) => {
            const isSelf = isSelfAccount(admin);
            const isLastSuper = isLastActiveSuperAdmin(admin);
            const canEditAccess = isSuperAdmin && !isSelf;
            const canToggleActive = isSuperAdmin && !isSelf && !isLastSuper;

            return (
              <div
                key={admin.id}
                className="flex flex-col justify-between rounded-xl border border-[#b89024]/30 bg-white p-4 sm:p-5 dark:border-[#D4AF37]/24 dark:bg-slate-900"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {admin.fullName}
                        </h3>
                        {isSelf && (
                          <span className="text-[11px] font-medium text-[#9f7b16] dark:text-[#E2C15A]">
                            ({t.topBar.adminRoleLabel})
                          </span>
                        )}
                      </div>
                      <p className="break-all text-xs text-slate-500 dark:text-slate-400">
                        {admin.email}
                      </p>
                    </div>
                    <StatusTag
                      label={admin.isActive ? t.statuses.user.active : t.statuses.user.suspended}
                      tone={admin.isActive ? 'success' : 'neutral'}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <StatusTag
                      label={t.statuses.adminRole[admin.role]}
                      tone={getAdminRoleTone(admin.role)}
                    />
                    <span className="text-slate-400">·</span>
                    <span className="tabular-nums text-slate-500">
                      {t.adminManagement.lastLogin}: {formatDateTime(admin.lastLoginAt, language)}
                    </span>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                      <ShieldCheck className="h-3.5 w-3.5 text-slate-400" />
                      <span>{t.adminManagement.permissions}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                      {admin.permissions.map((perm) => (
                        <span
                          key={perm}
                          className="rounded border border-[#b89024]/30 bg-slate-50 px-2 py-0.5 dark:border-[#D4AF37]/28 dark:bg-slate-800"
                        >
                          {t.adminManagement.permissionLabels[perm]}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#b89024]/20 pt-3 text-xs dark:border-[#D4AF37]/24">
                  <button
                    type="button"
                    disabled={!canEditAccess}
                    title={
                      isSelf
                        ? t.adminManagement.selfEditBlocked
                        : !isSuperAdmin
                          ? t.adminManagement.superAdminOnlyHint
                          : undefined
                    }
                    onClick={() => openEditModal(admin)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-0 sm:flex-initial dark:border-[#D4AF37]/28 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>{t.adminManagement.editPermissions}</span>
                  </button>

                  <button
                    type="button"
                    disabled={!canToggleActive}
                    title={
                      isSelf
                        ? t.adminManagement.selfEditBlocked
                        : isLastSuper
                          ? t.adminManagement.lastSuperAdminBlocked
                          : !isSuperAdmin
                            ? t.adminManagement.superAdminOnlyHint
                            : undefined
                    }
                    onClick={() => setPendingToggleAdmin(admin)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-0 sm:flex-initial dark:border-[#D4AF37]/28 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Power className="h-3.5 w-3.5" />
                    <span>
                      {admin.isActive
                        ? t.adminManagement.deactivateAdmin
                        : t.adminManagement.activateAdmin}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </DataStateWrapper>

      {/* Edit Role & Permissions Modal */}
      <Modal
        open={Boolean(editingAdmin)}
        onClose={() => setEditingAdmin(null)}
        title={t.adminManagement.editPermissions}
        subtitle={editingAdmin?.email}
      >
        {editingAdmin && (
          <form onSubmit={handleSaveAccess} className="space-y-4 text-xs">
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.adminManagement.role}
              </label>
              <select
                value={editRole}
                onChange={(e) => {
                  const nextRole = e.target.value as AdminRole;
                  setEditRole(nextRole);
                  setEditPermissions(ROLE_PERMISSIONS_MAP[nextRole]);
                }}
                className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-slate-900 sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
              >
                {ALL_ROLES.map((r) => (
                  <option
                    key={r}
                    value={r}
                    disabled={isLastActiveSuperAdmin(editingAdmin) && r !== 'super_admin'}
                  >
                    {t.statuses.adminRole[r]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-2 block font-medium text-slate-700 dark:text-slate-300">
                {t.adminManagement.permissions}
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {ALL_PERMISSIONS.map((perm) => (
                  <label
                    key={perm}
                    className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-[#b89024]/30 px-3 py-2 text-slate-700 dark:border-[#D4AF37]/28 dark:text-slate-200"
                  >
                    <input
                      type="checkbox"
                      checked={editPermissions.includes(perm)}
                      onChange={() => handleTogglePermission(perm)}
                      className="h-4 w-4 rounded border-slate-300 text-[#9f7b16] dark:text-[#E2C15A]"
                    />
                    <span>{t.adminManagement.permissionLabels[perm]}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2.5 border-t border-[#b89024]/30 pt-3 sm:flex-row sm:justify-end sm:gap-2 dark:border-[#D4AF37]/24">
              <button
                type="button"
                onClick={() => setEditingAdmin(null)}
                className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 px-4 py-2 font-medium text-slate-700 sm:min-h-0 sm:w-auto dark:border-[#D4AF37]/28 dark:text-slate-200"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={submittingEdit}
                className="min-h-[44px] w-full rounded-lg bg-[#D4AF37] px-4 py-2 font-medium text-[#070709] font-semibold hover:bg-[#E2C15A] disabled:opacity-50 sm:min-h-0 sm:w-auto"
              >
                {t.common.save}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingToggleAdmin)}
        onClose={() => setPendingToggleAdmin(null)}
        onConfirm={executeToggleActive}
        title={t.common.confirm}
        description={t.adminManagement.permissionGuardBanner}
        targetLabel={pendingToggleAdmin?.email}
      />
    </div>
  );
}
