import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Edit3, Plus, Power } from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { Modal } from '@/src/components/Modal';
import { StatusTag } from '@/src/components/StatusTag';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { auditLogsService, servicesService } from '@/src/services';
import type { PlatformService, ServiceFormInput, ViewLoadMode } from '@/src/types';
import { formatNumber } from '@/src/utils/formatters';

interface ServicesPageProps {
  loadMode: ViewLoadMode;
  resetKey: number;
}

const EMPTY_FORM: ServiceFormInput = {
  nameAr: '',
  nameEn: '',
  slug: '',
  descriptionAr: '',
  descriptionEn: '',
  displayOrder: 6,
  isActive: true,
};

export function ServicesPage({ loadMode, resetKey }: ServicesPageProps) {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();
  const { currentAdmin } = useCurrentAdmin();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<PlatformService | null>(null);
  const [form, setForm] = useState<ServiceFormInput>(EMPTY_FORM);
  const [confirmToggle, setConfirmToggle] = useState<PlatformService | null>(null);

  const { data: services, loading, error, reload } = useAsyncData(
    () => servicesService.listServices(),
    [resetKey],
  );

  const effectiveLoading = loadMode === 'loading' || loading;
  const effectiveError = loadMode === 'error' ? 'SIMULATED_ERROR' : error;
  const rows = services ?? [];

  const openCreateModal = () => {
    setEditingService(null);
    setForm({ ...EMPTY_FORM, displayOrder: rows.length + 1 });
    setModalOpen(true);
  };

  const openEditModal = (srv: PlatformService) => {
    setEditingService(srv);
    setForm({
      nameAr: srv.nameAr,
      nameEn: srv.nameEn,
      slug: srv.slug,
      descriptionAr: srv.descriptionAr,
      descriptionEn: srv.descriptionEn,
      displayOrder: srv.displayOrder,
      isActive: srv.isActive,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingService) {
      await servicesService.updateService(editingService.id, form);
      auditLogsService.appendPreviewLog({
        adminId: currentAdmin.id,
        adminName: currentAdmin.fullName,
        adminRole: currentAdmin.role,
        actionType: 'service_updated',
        entityType: 'platform_service',
        entityLabel: form.slug,
        summaryAr: `تعديل بيانات خدمة ${form.nameAr} (معاينة).`,
        summaryEn: `Updated service ${form.nameEn} (preview).`,
        metadata: { displayOrder: form.displayOrder, isActive: form.isActive },
      });
    } else {
      await servicesService.createService(form);
      auditLogsService.appendPreviewLog({
        adminId: currentAdmin.id,
        adminName: currentAdmin.fullName,
        adminRole: currentAdmin.role,
        actionType: 'service_updated',
        entityType: 'platform_service',
        entityLabel: form.slug,
        summaryAr: `إضافة خدمة جديدة: ${form.nameAr} (معاينة).`,
        summaryEn: `Added new service: ${form.nameEn} (preview).`,
        metadata: { displayOrder: form.displayOrder },
      });
    }
    setModalOpen(false);
    await reload();
    pushToast({
      variant: 'success',
      title: `${t.common.demoToastPrefix} ${language === 'ar' ? form.nameAr : form.nameEn}`,
      description: t.common.demoToastNotSaved,
    });
  };

  const executeToggleActive = async (srv: PlatformService) => {
    await servicesService.toggleServiceActive(srv.id);
    auditLogsService.appendPreviewLog({
      adminId: currentAdmin.id,
      adminName: currentAdmin.fullName,
      adminRole: currentAdmin.role,
      actionType: 'service_updated',
      entityType: 'platform_service',
      entityLabel: srv.slug,
      summaryAr: `${srv.isActive ? 'تعطيل' : 'تفعيل'} خدمة ${srv.nameAr} (معاينة).`,
      summaryEn: `${srv.isActive ? 'Disabled' : 'Enabled'} service ${srv.nameEn} (preview).`,
      metadata: { nextActive: !srv.isActive },
    });
    await reload();
    pushToast({
      variant: 'info',
      title: `${t.common.demoToastPrefix} ${language === 'ar' ? srv.nameAr : srv.nameEn}`,
      description: t.common.demoToastNotSaved,
    });
  };

  const handleReorder = async (srv: PlatformService, delta: -1 | 1) => {
    const nextOrder = Math.max(1, srv.displayOrder + delta);
    await servicesService.updateService(srv.id, { displayOrder: nextOrder });
    await reload();
    pushToast({
      variant: 'info',
      title: `${t.common.demoToastPrefix} ${t.services.displayOrder} -> ${nextOrder}`,
      description: t.common.demoToastNotSaved,
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">{t.services.title}</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.services.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 self-start sm:self-auto"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t.services.addService}</span>
        </button>
      </div>

      <DataStateWrapper
        loading={effectiveLoading}
        error={effectiveError}
        isEmpty={rows.length === 0}
        onRetry={reload}
      >
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">{t.services.displayOrder}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.services.nameAr}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.services.nameEn}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.services.linkedCards}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.common.status}</th>
                  <th className="px-4 py-3 text-end font-medium">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((srv) => (
                  <tr key={srv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 font-mono tabular-nums">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {srv.displayOrder}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleReorder(srv, -1)}
                          title={t.services.moveUp}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReorder(srv, 1)}
                          title={t.services.moveDown}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {srv.nameAr}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">{srv.slug}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{srv.nameEn}</td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatNumber(srv.linkedCardsCount, language)} ({formatNumber(srv.activeCardsCount, language)} {t.statuses.card.active})
                    </td>
                    <td className="px-4 py-3">
                      <StatusTag
                        label={srv.isActive ? t.statuses.user.active : t.statuses.user.suspended}
                        tone={srv.isActive ? 'success' : 'neutral'}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(srv)}
                          title={t.common.edit}
                          className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (srv.isActive) {
                              setConfirmToggle(srv);
                            } else {
                              void executeToggleActive(srv);
                            }
                          }}
                          title={srv.isActive ? t.services.disableService : t.services.enableService}
                          className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Power
                            className={`h-4 w-4 ${
                              srv.isActive
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="divide-y divide-slate-200 md:hidden dark:divide-slate-800">
            {rows.map((srv) => (
              <div key={srv.id} className="space-y-2.5 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {language === 'ar' ? srv.nameAr : srv.nameEn}
                    </div>
                    <div className="text-xs text-slate-500">
                      {language === 'ar' ? srv.nameEn : srv.nameAr}
                    </div>
                  </div>
                  <StatusTag
                    label={srv.isActive ? t.statuses.user.active : t.statuses.user.suspended}
                    tone={srv.isActive ? 'success' : 'neutral'}
                  />
                </div>
                <div className="text-xs text-slate-500 tabular-nums">
                  #{srv.displayOrder} · {t.services.linkedCards}: {formatNumber(srv.linkedCardsCount, language)}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(srv)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                  >
                    {t.common.edit}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </DataStateWrapper>

      {/* Add/Edit Service Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingService ? t.services.editService : t.services.addService}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.services.nameAr}
              </label>
              <input
                type="text"
                required
                value={form.nameAr}
                onChange={(e) => setForm((f) => ({ ...f, nameAr: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.services.nameEn}
              </label>
              <input
                type="text"
                required
                value={form.nameEn}
                onChange={(e) => setForm((f) => ({ ...f, nameEn: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.services.slug}
              </label>
              <input
                type="text"
                required
                value={form.slug}
                onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                placeholder="smart-office-access"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.services.displayOrder}
              </label>
              <input
                type="number"
                min={1}
                value={form.displayOrder}
                onChange={(e) =>
                  setForm((f) => ({ ...f, displayOrder: Number(e.target.value) || 1 }))
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
              {t.services.descriptionAr}
            </label>
            <textarea
              rows={2}
              value={form.descriptionAr}
              onChange={(e) => setForm((f) => ({ ...f, descriptionAr: e.target.value }))}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
              {t.services.descriptionEn}
            </label>
            <textarea
              rows={2}
              value={form.descriptionEn}
              onChange={(e) => setForm((f) => ({ ...f, descriptionEn: e.target.value }))}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            <span>{t.services.enableService}</span>
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700"
            >
              {t.common.savePreview}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmToggle)}
        onClose={() => setConfirmToggle(null)}
        onConfirm={() => {
          if (confirmToggle) void executeToggleActive(confirmToggle);
        }}
        title={t.services.confirmDisableTitle}
        description={t.services.confirmDisableDesc}
        targetLabel={
          confirmToggle
            ? language === 'ar'
              ? confirmToggle.nameAr
              : confirmToggle.nameEn
            : undefined
        }
      />
    </div>
  );
}
