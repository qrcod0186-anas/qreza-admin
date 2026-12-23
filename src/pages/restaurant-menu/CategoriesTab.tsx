import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Edit3,
  FolderOpen,
  Loader2,
  Plus,
  Search,
} from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { Modal } from '@/src/components/Modal';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import {
  restaurantMenuService,
  validateCategoryForm,
} from '@/src/services/restaurantMenuService';
import type {
  MenuArchiveFilter,
  MenuCategoryFormInput,
  MenuValidationErrorCode,
  RestaurantMenuCategory,
  RestaurantMenuItem,
} from '@/src/types';
import { formatNumber } from '@/src/utils/formatters';
import {
  formatMenuActionError,
  menuInputClass,
  menuPrimaryBtnClass,
  menuSecondaryBtnClass,
} from './utils';

interface CategoriesTabProps {
  restaurantId: string;
  categories: RestaurantMenuCategory[];
  items: RestaurantMenuItem[];
  onReloadMenu: () => Promise<void>;
}

const EMPTY_FORM: MenuCategoryFormInput = {
  titleAr: '',
  titleEn: '',
  icon: '',
  sortOrder: 0,
  isActive: true,
};

export function CategoriesTab({
  restaurantId,
  categories,
  items,
  onReloadMenu,
}: CategoriesTabProps) {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();

  const [search, setSearch] = useState('');
  const [archiveFilter, setArchiveFilter] = useState<MenuArchiveFilter>('active');
  const [sortBy, setSortBy] = useState<'order' | 'name'>('order');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RestaurantMenuCategory | null>(null);
  const [form, setForm] = useState<MenuCategoryFormInput>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<'titleAr' | 'titleEn' | 'icon' | 'sortOrder', MenuValidationErrorCode>>
  >({});
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [archiveTarget, setArchiveTarget] = useState<{
    category: RestaurantMenuCategory;
    archived: boolean;
  } | null>(null);

  const linkedItemCounts = useMemo(() => {
    const map = new Map<string, { active: number; total: number }>();
    for (const item of items) {
      const prev = map.get(item.categoryId) ?? { active: 0, total: 0 };
      prev.total += 1;
      if (!item.archivedAt) prev.active += 1;
      map.set(item.categoryId, prev);
    }
    return map;
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = categories.filter((cat) => {
      if (archiveFilter === 'active' && cat.archivedAt) return false;
      if (archiveFilter === 'archived' && !cat.archivedAt) return false;
      if (q) {
        const matchAr = cat.titleAr.toLowerCase().includes(q);
        const matchEn = (cat.titleEn ?? '').toLowerCase().includes(q);
        if (!matchAr && !matchEn) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name') {
        const nameA = language === 'ar' ? a.titleAr : a.titleEn || a.titleAr;
        const nameB = language === 'ar' ? b.titleAr : b.titleEn || b.titleAr;
        return nameA.localeCompare(nameB, language);
      }
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return a.createdAt.localeCompare(b.createdAt);
    });
  }, [archiveFilter, categories, language, search, sortBy]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      sortOrder: categories.length,
    });
    setFieldErrors({});
    setActionError(null);
    setModalOpen(true);
  };

  const openEdit = (cat: RestaurantMenuCategory) => {
    setEditing(cat);
    setForm({
      titleAr: cat.titleAr,
      titleEn: cat.titleEn ?? '',
      icon: cat.icon ?? '',
      sortOrder: cat.sortOrder,
      isActive: cat.isActive,
    });
    setFieldErrors({});
    setActionError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const validation = validateCategoryForm(form);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    setSaving(true);
    setActionError(null);
    try {
      if (editing) {
        await restaurantMenuService.updateCategory(
          restaurantId,
          editing.id,
          form,
          editing.updatedAt,
        );
      } else {
        await restaurantMenuService.createCategory(restaurantId, form);
      }
      await onReloadMenu();
      pushToast({
        variant: 'success',
        title: t.restaurantMenu.common.saveSuccess,
      });
      setModalOpen(false);
    } catch (err) {
      const msg = formatMenuActionError(err, t, t.common.operationFailed);
      setActionError(msg);
      pushToast({ variant: 'error', title: msg });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    try {
      await restaurantMenuService.setCategoryArchived(
        restaurantId,
        archiveTarget.category.id,
        archiveTarget.archived,
        archiveTarget.category.updatedAt,
      );
      await onReloadMenu();
      pushToast({
        variant: 'success',
        title: archiveTarget.archived
          ? t.restaurantMenu.common.archiveSuccess
          : t.restaurantMenu.common.restoreSuccess,
      });
    } catch (err) {
      const msg = formatMenuActionError(err, t, t.common.operationFailed);
      pushToast({ variant: 'error', title: msg });
    }
  };

  const targetCounts = archiveTarget
    ? linkedItemCounts.get(archiveTarget.category.id) ?? { active: 0, total: 0 }
    : { active: 0, total: 0 };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-[#b89024]/30 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#D4AF37]/25 dark:bg-slate-900">
        <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-[#9f7b16] start-3 dark:text-[#D4AF37]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.restaurantMenu.filters.searchCategories}
              className={`${menuInputClass} ps-9`}
            />
          </div>
          <select
            value={archiveFilter}
            onChange={(e) => setArchiveFilter(e.target.value as MenuArchiveFilter)}
            className={menuInputClass}
            aria-label={t.common.status}
          >
            <option value="active">{t.restaurantMenu.filters.activeOnly}</option>
            <option value="archived">{t.restaurantMenu.filters.archivedOnly}</option>
            <option value="all">{t.restaurantMenu.filters.all}</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'order' | 'name')}
            className={menuInputClass}
          >
            <option value="order">{t.restaurantMenu.filters.sortByOrder}</option>
            <option value="name">{t.restaurantMenu.filters.sortByName}</option>
          </select>
        </div>
        <button type="button" onClick={openCreate} className={menuPrimaryBtnClass}>
          <Plus className="h-4 w-4" />
          <span>{t.restaurantMenu.categories.add}</span>
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#b89024]/25 bg-white px-6 py-10 text-center dark:border-[#D4AF37]/20 dark:bg-slate-900">
          <FolderOpen className="mx-auto h-9 w-9 text-[#9f7b16]/70 dark:text-[#D4AF37]/70" />
          <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300">
            {t.restaurantMenu.categories.empty}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((cat) => {
            const counts = linkedItemCounts.get(cat.id) ?? { active: 0, total: 0 };
            const isArchived = Boolean(cat.archivedAt);
            return (
              <div
                key={cat.id}
                className="flex flex-col justify-between rounded-xl border border-[#b89024]/30 bg-white p-4 dark:border-[#D4AF37]/25 dark:bg-slate-900"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {cat.icon && (
                          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#b89024]/25 bg-[#fbf6e6] text-xs font-medium text-[#61480a] dark:border-[#D4AF37]/25 dark:bg-[#1a1509] dark:text-[#E2C15A]">
                            {cat.icon}
                          </span>
                        )}
                        <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
                          {cat.titleAr}
                        </h3>
                      </div>
                      {cat.titleEn && (
                        <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                          {cat.titleEn}
                        </p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                        isArchived
                          ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          : cat.isActive
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      {isArchived
                        ? t.restaurantMenu.badges.archived
                        : cat.isActive
                          ? t.restaurantMenu.badges.active
                          : t.restaurantMenu.badges.inactive}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    <span>
                      {t.restaurantMenu.common.sortOrder}: {formatNumber(cat.sortOrder, language)}
                    </span>
                    <span>
                      {t.restaurantMenu.categories.linkedItemsCount}:{' '}
                      {formatNumber(counts.active, language)} / {formatNumber(counts.total, language)}
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#b89024]/20 pt-3 dark:border-[#D4AF37]/15">
                  <button
                    type="button"
                    onClick={() => openEdit(cat)}
                    className={`${menuSecondaryBtnClass} min-h-[34px] flex-1 px-3 py-1.5 text-xs`}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>{t.common.edit}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setArchiveTarget({
                        category: cat,
                        archived: !isArchived,
                      })
                    }
                    className={`${menuSecondaryBtnClass} min-h-[34px] flex-1 px-3 py-1.5 text-xs ${
                      isArchived
                        ? 'border-emerald-300/60 text-emerald-700 dark:border-emerald-800/70 dark:text-emerald-300'
                        : 'border-amber-300/70 text-amber-800 dark:border-amber-800/70 dark:text-amber-300'
                    }`}
                  >
                    {isArchived ? (
                      <>
                        <ArchiveRestore className="h-3.5 w-3.5" />
                        <span>{t.restaurantMenu.common.restore}</span>
                      </>
                    ) : (
                      <>
                        <Archive className="h-3.5 w-3.5" />
                        <span>{t.restaurantMenu.common.archive}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={
          editing
            ? t.restaurantMenu.categories.editTitle
            : t.restaurantMenu.categories.createTitle
        }
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {actionError && (
            <div className="rounded-lg border border-red-300/70 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
              {actionError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.restaurantMenu.categories.titleAr} *
            </label>
            <input
              type="text"
              value={form.titleAr}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, titleAr: e.target.value }));
                setFieldErrors((prev) => ({ ...prev, titleAr: undefined }));
              }}
              className={menuInputClass}
              disabled={saving}
            />
            {fieldErrors.titleAr && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {t.restaurantMenu.validation[fieldErrors.titleAr]}
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.restaurantMenu.categories.titleEn}
            </label>
            <input
              type="text"
              value={form.titleEn ?? ''}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, titleEn: e.target.value }));
                setFieldErrors((prev) => ({ ...prev, titleEn: undefined }));
              }}
              className={menuInputClass}
              disabled={saving}
            />
            {fieldErrors.titleEn && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {t.restaurantMenu.validation[fieldErrors.titleEn]}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.restaurantMenu.categories.icon}
              </label>
              <input
                type="text"
                value={form.icon ?? ''}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, icon: e.target.value }));
                  setFieldErrors((prev) => ({ ...prev, icon: undefined }));
                }}
                placeholder={t.restaurantMenu.categories.iconPlaceholder}
                className={menuInputClass}
                disabled={saving}
              />
              {fieldErrors.icon && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {t.restaurantMenu.validation[fieldErrors.icon]}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.restaurantMenu.common.sortOrder}
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={form.sortOrder}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, sortOrder: e.target.value }));
                  setFieldErrors((prev) => ({ ...prev, sortOrder: undefined }));
                }}
                className={menuInputClass}
                disabled={saving}
              />
              {fieldErrors.sortOrder && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {t.restaurantMenu.validation[fieldErrors.sortOrder]}
                </p>
              )}
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#b89024]/25 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 dark:border-[#D4AF37]/20 dark:bg-slate-800/70 dark:text-slate-200">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
              disabled={saving}
              className="h-4 w-4 rounded border-slate-300 text-[#D4AF37] focus:ring-[#D4AF37]"
            />
            <span>{t.restaurantMenu.common.isActive}</span>
          </label>

          <div className="flex flex-col-reverse gap-2 border-t border-[#b89024]/20 pt-4 sm:flex-row sm:justify-end dark:border-[#D4AF37]/15">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              disabled={saving}
              className={menuSecondaryBtnClass}
            >
              {t.common.cancel}
            </button>
            <button type="submit" disabled={saving} className={menuPrimaryBtnClass}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{saving ? t.common.saving : t.common.save}</span>
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={handleConfirmArchive}
        title={
          archiveTarget?.archived
            ? t.restaurantMenu.categories.archiveTitle
            : t.restaurantMenu.categories.restoreTitle
        }
        description={
          archiveTarget?.archived
            ? `${t.restaurantMenu.categories.archiveDesc}${
                targetCounts.active > 0
                  ? ` ${t.restaurantMenu.categories.archiveLinkedWarning} (${formatNumber(targetCounts.active, language)})`
                  : ''
              }`
            : t.restaurantMenu.categories.restoreDesc
        }
        targetLabel={
          archiveTarget
            ? `${archiveTarget.category.titleAr}${
                archiveTarget.category.titleEn ? ` / ${archiveTarget.category.titleEn}` : ''
              }`
            : undefined
        }
        danger={false}
        confirmLabel={
          archiveTarget?.archived
            ? t.restaurantMenu.common.archive
            : t.restaurantMenu.common.restore
        }
      />
    </div>
  );
}
