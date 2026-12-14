import React, { useState } from 'react';
import { Lock, Plus, Power, ShieldCheck } from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { Modal } from '@/src/components/Modal';
import { StatusTag } from '@/src/components/StatusTag';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { adminManagementService, auditLogsService } from '@/src/services';
import type { AdminAccount, AdminRole, ViewLoadMode } from '@/src/types';
import { formatDateTime } from '@/src/utils/formatters';
import { getAdminRoleTone } from '@/src/utils/statusHelpers';

interface AdminManagementPageProps {
  loadMode: ViewLoadMode;
  resetKey: number;
}

const ALL_ROLES: AdminRole[] = ['super_admin', 'admin', 'operator', 'support'];

export function AdminManagementPage({ loadMode, resetKey }: AdminManagementPageProps) {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();
  const { currentAdmin, setPreviewRole, hasPermission } = useCurrentAdmin();

  const canManageAdmins = hasPermission('admins.manage');

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<AdminRole>('operator');

  const [pendingToggleAdmin, setPendingToggleAdmin] = useState<AdminAccount | null>(null);
  const [pendingRoleChange, setPendingRoleChange] = useState<{
    admin: AdminAccount;
    nextRole: AdminRole;
  } | null>(null);

  const { data: admins, loading, error, reload } = useAsyncData(
    () => adminManagementService.listAdmins(),
    [resetKey],
  );

  const effectiveLoading = loadMode === 'loading' || loading;
  const effectiveError = loadMode === 'error' ? 'SIMULATED_ERROR' : error;
  const rows = admins ?? [];

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageAdmins) return;
    const res = await adminManagementService.createAdmin(
      { fullName: newName, email: newEmail, role: newRole },
      currentAdmin,
    );
    auditLogsService.appendPreviewLog({
      adminId: currentAdmin.id,
      adminName: currentAdmin.fullName,
      adminRole: currentAdmin.role,
      actionType: 'admin_updated',
      entityType: 'admin_account',
      entityLabel: res.data.email,
      summaryAr: `إضافة حساب مدير (${res.data.role}) في المعاينة المحلية.`,
      summaryEn: `Added preview admin account (${res.data.role}).`,
      metadata: { role: res.data.role },
    });
    setNewName('');
    setNewEmail('');
    setNewRole('operator');
    setAddModalOpen(false);
    await reload();
    pushToast({
      variant: 'success',
      title: `${t.common.demoToastPrefix} ${res.data.fullName}`,
      description: t.common.demoToastNotSaved,
    });
  };

  const executeToggleActive = async () => {
    if (!pendingToggleAdmin) return;
    await adminManagementService.toggleAdminActive(pendingToggleAdmin.id, currentAdmin);
    auditLogsService.appendPreviewLog({
      adminId: currentAdmin.id,
      adminName: currentAdmin.fullName,
      adminRole: currentAdmin.role,
      actionType: 'admin_updated',
      entityType: 'admin_account',
      entityLabel: pendingToggleAdmin.email,
      summaryAr: `تغيير حالة تفعيل المدير ${pendingToggleAdmin.fullName} (معاينة).`,
      summaryEn: `Toggled admin ${pendingToggleAdmin.fullName} active state (preview).`,
      metadata: { nextActive: !pendingToggleAdmin.isActive },
    });
    await reload();
    pushToast({
      variant: 'info',
      title: `${t.common.demoToastPrefix} ${pendingToggleAdmin.fullName}`,
      description: t.common.demoToastNotSaved,
    });
  };

  const executeRoleChange = async () => {
    if (!pendingRoleChange) return;
    const { admin, nextRole } = pendingRoleChange;
    await adminManagementService.updateAdminRole(admin.id, nextRole, currentAdmin);
    auditLogsService.appendPreviewLog({
      adminId: currentAdmin.id,
      adminName: currentAdmin.fullName,
      adminRole: currentAdmin.role,
      actionType: 'admin_updated',
      entityType: 'admin_account',
      entityLabel: admin.email,
      summaryAr: `تعديل دور المدير ${admin.fullName} إلى ${nextRole} (معاينة).`,
      summaryEn: `Changed admin ${admin.fullName} role to ${nextRole} (preview).`,
      metadata: { from: admin.role, to: nextRole },
    });
    await reload();
    pushToast({
      variant: 'info',
      title: `${t.common.demoToastPrefix} ${admin.fullName}`,
      description: t.common.demoToastNotSaved,
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">
            {t.adminManagement.title}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t.adminManagement.subtitle}
          </p>
        </div>

        <button
          type="button"
          disabled={!canManageAdmins}
          title={!canManageAdmins ? t.adminManagement.insufficientPermission : undefined}
          onClick={() => setAddModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45 self-start sm:self-auto"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t.adminManagement.addAdmin}</span>
        </button>
      </div>

      {/* Permission Guard & Preview Role Tester */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-2.5 text-slate-700 dark:text-slate-300">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
          <span>{t.adminManagement.permissionGuardBanner}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <span className="font-medium text-slate-600 dark:text-slate-400">
            {t.adminManagement.currentSessionSelector}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {ALL_ROLES.map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => setPreviewRole(role)}
                className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                  currentAdmin.role === role
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {role}
              </button>
            ))}
          </div>
        </div>
      </div>

      <DataStateWrapper
        loading={effectiveLoading}
        error={effectiveError}
        isEmpty={rows.length === 0}
        onRetry={reload}
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {rows.map((admin) => {
            const isSelf = admin.id === currentAdmin.id;
            const canModifyTarget = canManageAdmins && !isSelf;

            return (
              <div
                key={admin.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {admin.fullName}
                        </h3>
                        {isSelf && (
                          <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
                            ({t.topBar.adminRolePreview})
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{admin.email}</p>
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
                          className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 dark:border-slate-700 dark:bg-slate-800"
                        >
                          {t.adminManagement.permissionLabels[perm]}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <select
                    disabled={!canModifyTarget}
                    value={admin.role}
                    onChange={(e) =>
                      setPendingRoleChange({
                        admin,
                        nextRole: e.target.value as AdminRole,
                      })
                    }
                    title={
                      isSelf
                        ? t.adminManagement.selfEditBlocked
                        : !canManageAdmins
                          ? t.adminManagement.insufficientPermission
                          : t.adminManagement.changeRole
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {t.statuses.adminRole[r]}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={!canModifyTarget}
                    title={
                      isSelf
                        ? t.adminManagement.selfEditBlocked
                        : !canManageAdmins
                          ? t.adminManagement.insufficientPermission
                          : undefined
                    }
                    onClick={() => setPendingToggleAdmin(admin)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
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

      {/* Add Admin Modal */}
      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title={t.adminManagement.addAdmin}
      >
        <form onSubmit={handleAddAdmin} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
              {t.users.fullName}
            </label>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
              {t.users.email}
            </label>
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
              {t.adminManagement.role}
            </label>
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as AdminRole)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="admin">{t.statuses.adminRole.admin}</option>
              <option value="operator">{t.statuses.adminRole.operator}</option>
              <option value="support">{t.statuses.adminRole.support}</option>
              <option value="super_admin">{t.statuses.adminRole.super_admin}</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700"
            >
              {t.common.create}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingToggleAdmin)}
        onClose={() => setPendingToggleAdmin(null)}
        onConfirm={executeToggleActive}
        title={t.common.confirm}
        description={t.users.confirmToggleDesc}
        targetLabel={pendingToggleAdmin?.email}
      />

      <ConfirmDialog
        open={Boolean(pendingRoleChange)}
        onClose={() => setPendingRoleChange(null)}
        onConfirm={executeRoleChange}
        title={t.adminManagement.changeRole}
        description={t.adminManagement.permissionGuardBanner}
        targetLabel={
          pendingRoleChange
            ? `${pendingRoleChange.admin.fullName} → ${pendingRoleChange.nextRole}`
            : undefined
        }
        danger={false}
      />
    </div>
  );
}
