import React, { useState } from 'react';
import { AlertCircle, ArrowDown, ArrowUp, Edit3, Plus, Power } from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { Modal } from '@/src/components/Modal';
import { StatusTag } from '@/src/components/StatusTag';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { servicesService } from '@/src/services';
import type { PlatformService, ServiceFormInput } from '@/src/types';
import { formatNumber } from '@/src/utils/formatters';

const EMPTY_FORM: ServiceFormInput = {
  serviceCode: '',
  nameAr: '',
  nameEn: '',
  sortOrder: 1,
  isActive: true,
};

export function ServicesPage() {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<PlatformService | null>(null);
  const [form, setForm] = useState<ServiceFormInput>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmToggle, setConfirmToggle] = useState<PlatformService | null>(null);

  const { data: services, loading, error, isPermissionError, reload } = useAsyncData(
    () => servicesService.listServices(),
    [],
  );

  const rows = services ?? [];

  const getDisplayName = (srv: PlatformService) => {
    const primary = language === 'ar' ? srv.nameAr : srv.nameEn;
    const secondary = language === 'ar' ? srv.nameEn : srv.nameAr;
    return primary || secondary || srv.serviceCode || srv.id;
  };

  const openCreateModal = () => {
    setEditingService(null);
    setFormError(null);
    const maxOrder = rows.reduce((max, item) => Math.max(max, item.sortOrder), 0);
    setForm({ ...EMPTY_FORM, sortOrder: maxOrder + 1 });
    setModalOpen(true);
  };

  const openEditModal = (srv: PlatformService) => {
    setEditingService(srv);
    setFormError(null);
    setForm({
      serviceCode: srv.serviceCode,
      nameAr: srv.nameAr,
      nameEn: srv.nameEn,
      sortOrder: srv.sortOrder,
      isActive: srv.isActive,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      await servicesService.upsertService(form, editingService?.id);
      setModalOpen(false);
      await reload();
      pushToast({
        variant: 'success',
        title: t.common.savedSuccess,
        description: language === 'ar' ? form.nameAr : form.nameEn,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.errorDescription;
      setFormError(msg);
      pushToast({
        variant: 'error',
        title: t.common.operationFailed,
        description: msg,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const executeToggleActive = async (srv: PlatformService) => {
    try {
      await servicesService.upsertService(
        {
          serviceCode: srv.serviceCode,
          nameAr: srv.nameAr,
          nameEn: srv.nameEn,
          sortOrder: srv.sortOrder,
          isActive: !srv.isActive,
        },
        srv.id,
      );
      await reload();
      pushToast({
        variant: 'success',
        title: t.common.savedSuccess,
        description: getDisplayName(srv),
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: t.common.operationFailed,
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleReorder = async (srv: PlatformService, delta: -1 | 1) => {
    const nextOrder = Math.max(0, srv.sortOrder + delta);
    try {
      await servicesService.upsertService(
        {
          serviceCode: srv.serviceCode,
          nameAr: srv.nameAr,
          nameEn: srv.nameEn,
          sortOrder: nextOrder,
          isActive: srv.isActive,
        },
        srv.id,
      );
      await reload();
      pushToast({
        variant: 'success',
        title: t.common.savedSuccess,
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
          <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">{t.services.title}</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.services.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-2 text-xs font-medium text-[#070709] font-semibold transition-colors hover:bg-[#E2C15A] sm:min-h-0 sm:w-auto"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t.services.addService}</span>
        </button>
      </div>

      <DataStateWrapper
        loading={loading}
        error={error}
        isPermissionError={isPermissionError}
        isEmpty={rows.length === 0}
        onRetry={reload}
      >
        <div className="overflow-hidden rounded-xl border border-[#b89024]/30 bg-white dark:border-[#D4AF37]/24 dark:bg-slate-900">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-[#b89024]/30 bg-slate-50/80 text-slate-500 dark:border-[#D4AF37]/24 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">{t.services.sortOrder}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.services.serviceCode}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.services.nameAr}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.services.nameEn}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.services.linkedCards}</th>
                  <th className="px-4 py-3 text-start font-medium">{t.common.status}</th>
                  <th className="px-4 py-3 text-end font-medium">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#b89024]/18 dark:divide-[#D4AF37]/18">
                {rows.map((srv) => (
                  <tr key={srv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 font-mono tabular-nums">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {srv.sortOrder}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleReorder(srv, -1)}
                          title={t.services.moveUp}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReorder(srv, 1)}
                          title={t.services.moveDown}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>
                    </td>
                    <td dir="ltr" className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">
                      {srv.serviceCode || (
                        <span className="text-red-500 dark:text-red-400">{t.services.missingValue}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                      {srv.nameAr || (
                        <span className="font-normal text-red-500 dark:text-red-400">
                          {t.services.missingValue}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {srv.nameEn || (
                        <span className="text-red-500 dark:text-red-400">{t.services.missingValue}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatNumber(srv.linkedCardsCount, language)} ({formatNumber(srv.activeCardsCount, language)}{' '}
                      {t.statuses.card.active})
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

          <div className="divide-y divide-[#b89024]/25 md:hidden dark:divide-[#D4AF37]/18">
            {rows.map((srv) => (
              <div key={srv.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {srv.nameAr || t.services.missingValue}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {srv.nameEn || t.services.missingValue}
                    </div>
                    <div dir="ltr" className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {srv.serviceCode || t.services.missingValue}
                    </div>
                  </div>
                  <StatusTag
                    label={srv.isActive ? t.statuses.user.active : t.statuses.user.suspended}
                    tone={srv.isActive ? 'success' : 'neutral'}
                  />
                </div>
                <div className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  #{srv.sortOrder} · {t.services.linkedCards}:{' '}
                  {formatNumber(srv.linkedCardsCount, language)} (
                  {formatNumber(srv.activeCardsCount, language)} {t.statuses.card.active})
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(srv)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#D4AF37]/28 dark:text-slate-200"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>{t.common.edit}</span>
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
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#D4AF37]/28 dark:text-slate-200"
                  >
                    <Power
                      className={`h-3.5 w-3.5 ${
                        srv.isActive
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    />
                    <span>{srv.isActive ? t.services.disableService : t.services.enableService}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReorder(srv, -1)}
                    aria-label={t.services.moveUp}
                    title={t.services.moveUp}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#b89024]/30 text-slate-600 hover:bg-slate-50 dark:border-[#D4AF37]/28 dark:text-slate-300"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReorder(srv, 1)}
                    aria-label={t.services.moveDown}
                    title={t.services.moveDown}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#b89024]/30 text-slate-600 hover:bg-slate-50 dark:border-[#D4AF37]/28 dark:text-slate-300"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </DataStateWrapper>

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
                className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-slate-900 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.services.nameEn}
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={form.nameEn}
                onChange={(e) => setForm((f) => ({ ...f, nameEn: e.target.value }))}
                className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 text-slate-900 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.services.serviceCode}
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={form.serviceCode}
                onChange={(e) => setForm((f) => ({ ...f, serviceCode: e.target.value }))}
                className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 font-mono text-slate-900 focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.services.sortOrder}
              </label>
              <input
                type="number"
                min={0}
                required
                dir="ltr"
                value={form.sortOrder}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    sortOrder: Math.max(0, Number.parseInt(e.target.value || '0', 10) || 0),
                  }))
                }
                className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-3 py-2 font-mono text-slate-900 tabular-nums focus:border-[#D4AF37] focus:outline-none sm:min-h-0 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <label className="flex min-h-[44px] items-center gap-2 text-slate-700 sm:min-h-0 dark:text-slate-300">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300 text-[#9f7b16] dark:text-[#E2C15A]"
            />
            <span>{t.services.enableService}</span>
          </label>

          {formError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="break-words">{formError}</span>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2.5 border-t border-[#b89024]/30 pt-3 sm:flex-row sm:justify-end sm:gap-2 dark:border-[#D4AF37]/24">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 px-4 py-2 font-medium text-slate-700 sm:min-h-0 sm:w-auto dark:border-[#D4AF37]/28 dark:text-slate-200"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] w-full rounded-lg bg-[#D4AF37] px-4 py-2 font-medium text-[#070709] font-semibold hover:bg-[#E2C15A] disabled:opacity-50 sm:min-h-0 sm:w-auto"
            >
              {submitting ? t.common.saving : t.common.save}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmToggle)}
        onClose={() => setConfirmToggle(null)}
        onConfirm={() => {
          if (confirmToggle) return executeToggleActive(confirmToggle);
        }}
        title={t.services.confirmDisableTitle}
        description={t.services.confirmDisableDesc}
        targetLabel={confirmToggle ? getDisplayName(confirmToggle) : undefined}
      />
    </div>
  );
}
