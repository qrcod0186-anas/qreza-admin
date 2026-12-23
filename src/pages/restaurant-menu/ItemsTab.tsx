import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Clock,
  Edit3,
  ImageOff,
  Loader2,
  Plus,
  Search,
  SlidersHorizontal,
  UtensilsCrossed,
} from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { Modal } from '@/src/components/Modal';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import {
  formatAvailableHoursForInput,
  restaurantMenuService,
  validateMenuItemForm,
} from '@/src/services/restaurantMenuService';
import { getSafeImageUrl } from '@/src/services/restaurantsService';
import type {
  MenuArchiveFilter,
  MenuItemFormInput,
  MenuValidationErrorCode,
  RestaurantItemModifierGroupLink,
  RestaurantItemSize,
  RestaurantMenuCategory,
  RestaurantMenuItem,
} from '@/src/types';
import { formatNumber } from '@/src/utils/formatters';
import {
  formatCurrencyAmount,
  formatMenuActionError,
  menuInputClass,
  menuPrimaryBtnClass,
  menuSecondaryBtnClass,
} from './utils';

interface ItemsTabProps {
  restaurantId: string;
  categories: RestaurantMenuCategory[];
  items: RestaurantMenuItem[];
  sizes: RestaurantItemSize[];
  links: RestaurantItemModifierGroupLink[];
  onReloadMenu: () => Promise<void>;
  onOpenRelations: (item: RestaurantMenuItem) => void;
}

function SafeItemThumb({
  url,
  alt,
}: {
  url: string | null;
  alt: string;
}) {
  const safe = getSafeImageUrl(url);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [safe]);

  if (!safe || failed) {
    return (
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#b89024]/25 bg-slate-100 text-slate-400 dark:border-[#D4AF37]/20 dark:bg-slate-800 dark:text-slate-500">
        {failed ? <ImageOff className="h-4 w-4" /> : <UtensilsCrossed className="h-4 w-4" />}
      </div>
    );
  }

  return (
    <img
      src={safe}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-12 w-12 shrink-0 rounded-lg border border-[#b89024]/25 object-cover dark:border-[#D4AF37]/20"
    />
  );
}

export function ItemsTab({
  restaurantId,
  categories,
  items,
  sizes,
  links,
  onReloadMenu,
  onOpenRelations,
}: ItemsTabProps) {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [archiveFilter, setArchiveFilter] = useState<MenuArchiveFilter>('active');
  const [sortBy, setSortBy] = useState<'order' | 'name' | 'price'>('order');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RestaurantMenuItem | null>(null);
  const [form, setForm] = useState<MenuItemFormInput>({
    categoryId: '',
    name: '',
    description: '',
    price: '',
    imageUrl: '',
    prepTimeMinutes: '',
    isAvailable: true,
    isOutOfStock: false,
    availableHours: '',
    sortOrder: 0,
  });
  const [fieldErrors, setFieldErrors] = useState<
    Partial<
      Record<
        | 'categoryId'
        | 'name'
        | 'description'
        | 'price'
        | 'imageUrl'
        | 'prepTimeMinutes'
        | 'availableHours'
        | 'sortOrder',
        MenuValidationErrorCode
      >
    >
  >({});
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [archiveTarget, setArchiveTarget] = useState<{
    item: RestaurantMenuItem;
    archived: boolean;
  } | null>(null);

  const activeCategories = useMemo(
    () => categories.filter((c) => !c.archivedAt),
    [categories],
  );

  const categoryMap = useMemo(() => {
    const map = new Map<string, RestaurantMenuCategory>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const sizeCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sizes) {
      if (!s.archivedAt) map.set(s.itemId, (map.get(s.itemId) ?? 0) + 1);
    }
    return map;
  }, [sizes]);

  const linkCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of links) {
      map.set(l.itemId, (map.get(l.itemId) ?? 0) + 1);
    }
    return map;
  }, [links]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (archiveFilter === 'active' && item.archivedAt) return false;
      if (archiveFilter === 'archived' && !item.archivedAt) return false;
      if (categoryFilter !== 'all' && item.categoryId !== categoryFilter) return false;
      if (q) {
        const matchName = item.name.toLowerCase().includes(q);
        const matchDesc = (item.description ?? '').toLowerCase().includes(q);
        if (!matchName && !matchDesc) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name, language);
      if (sortBy === 'price') return a.price - b.price;
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return a.createdAt.localeCompare(b.createdAt);
    });
  }, [archiveFilter, categoryFilter, items, language, search, sortBy]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      categoryId: activeCategories[0]?.id ?? '',
      name: '',
      description: '',
      price: '0',
      imageUrl: '',
      prepTimeMinutes: '',
      isAvailable: true,
      isOutOfStock: false,
      availableHours: '',
      sortOrder: items.length,
    });
    setFieldErrors({});
    setActionError(null);
    setModalOpen(true);
  };

  const openEdit = (item: RestaurantMenuItem) => {
    setEditing(item);
    setForm({
      categoryId: item.categoryId,
      name: item.name,
      description: item.description ?? '',
      price: String(item.price),
      imageUrl: item.imageUrl ?? '',
      prepTimeMinutes: item.prepTimeMinutes !== null ? String(item.prepTimeMinutes) : '',
      isAvailable: item.isAvailable,
      isOutOfStock: item.isOutOfStock,
      availableHours: formatAvailableHoursForInput(item.availableHours),
      sortOrder: item.sortOrder,
    });
    setFieldErrors({});
    setActionError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const validation = validateMenuItemForm(form);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    setSaving(true);
    setActionError(null);
    try {
      if (editing) {
        await restaurantMenuService.updateItem(
          restaurantId,
          editing.id,
          form,
          editing.updatedAt,
        );
      } else {
        await restaurantMenuService.createItem(restaurantId, form);
      }
      await onReloadMenu();
      pushToast({ variant: 'success', title: t.restaurantMenu.common.saveSuccess });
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
      await restaurantMenuService.setItemArchived(
        restaurantId,
        archiveTarget.item.id,
        archiveTarget.archived,
        archiveTarget.item.updatedAt,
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

  const previewUrl = getSafeImageUrl(form.imageUrl);
  const targetSizesCount = archiveTarget ? sizeCounts.get(archiveTarget.item.id) ?? 0 : 0;
  const targetLinksCount = archiveTarget ? linkCounts.get(archiveTarget.item.id) ?? 0 : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-[#b89024]/30 bg-white p-4 xl:flex-row xl:items-center xl:justify-between dark:border-[#D4AF37]/25 dark:bg-slate-900">
        <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-[#9f7b16] start-3 dark:text-[#D4AF37]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.restaurantMenu.filters.searchItems}
              className={`${menuInputClass} ps-9`}
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className={menuInputClass}
          >
            <option value="all">{t.restaurantMenu.filters.allCategories}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {language === 'ar' ? c.titleAr : c.titleEn || c.titleAr}
                {c.archivedAt ? ` (${t.restaurantMenu.badges.archived})` : ''}
              </option>
            ))}
          </select>
          <select
            value={archiveFilter}
            onChange={(e) => setArchiveFilter(e.target.value as MenuArchiveFilter)}
            className={menuInputClass}
          >
            <option value="active">{t.restaurantMenu.filters.activeOnly}</option>
            <option value="archived">{t.restaurantMenu.filters.archivedOnly}</option>
            <option value="all">{t.restaurantMenu.filters.all}</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'order' | 'name' | 'price')}
            className={menuInputClass}
          >
            <option value="order">{t.restaurantMenu.filters.sortByOrder}</option>
            <option value="name">{t.restaurantMenu.filters.sortByName}</option>
            <option value="price">{t.restaurantMenu.filters.sortByPrice}</option>
          </select>
        </div>
        <button
          type="button"
          onClick={openCreate}
          disabled={activeCategories.length === 0}
          title={activeCategories.length === 0 ? t.restaurantMenu.items.needCategoryHint : undefined}
          className={menuPrimaryBtnClass}
        >
          <Plus className="h-4 w-4" />
          <span>{t.restaurantMenu.items.add}</span>
        </button>
      </div>

      {activeCategories.length === 0 && (
        <div className="rounded-lg border border-amber-300/60 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
          {t.restaurantMenu.items.needCategoryHint}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#b89024]/25 bg-white px-6 py-10 text-center dark:border-[#D4AF37]/20 dark:bg-slate-900">
          <UtensilsCrossed className="mx-auto h-9 w-9 text-[#9f7b16]/70 dark:text-[#D4AF37]/70" />
          <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300">
            {t.restaurantMenu.items.empty}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filtered.map((item) => {
            const cat = categoryMap.get(item.categoryId);
            const catLabel = cat
              ? language === 'ar'
                ? cat.titleAr
                : cat.titleEn || cat.titleAr
              : item.categoryId;
            const isArchived = Boolean(item.archivedAt);
            const sCount = sizeCounts.get(item.id) ?? 0;
            const mCount = linkCounts.get(item.id) ?? 0;

            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-[#b89024]/30 bg-white p-4 dark:border-[#D4AF37]/25 dark:bg-slate-900"
              >
                <div className="flex items-start gap-3">
                  <SafeItemThumb url={item.imageUrl} alt={item.name} />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
                          {item.name}
                        </h3>
                        <p className="text-xs text-[#9f7b16] dark:text-[#D4AF37]">{catLabel}</p>
                      </div>
                      <span className="shrink-0 text-sm font-bold text-slate-900 tabular-nums dark:text-[#F5E9C6]">
                        {formatCurrencyAmount(item.price, language)}
                      </span>
                    </div>

                    {item.description && (
                      <p className="line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                        {item.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                      {isArchived && (
                        <span className="rounded bg-slate-200 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {t.restaurantMenu.badges.archived}
                        </span>
                      )}
                      <span
                        className={`rounded px-2 py-0.5 font-medium ${
                          item.isAvailable
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {item.isAvailable
                          ? t.restaurantMenu.badges.available
                          : t.restaurantMenu.badges.unavailable}
                      </span>
                      {item.isOutOfStock && (
                        <span className="rounded bg-red-50 px-2 py-0.5 font-medium text-red-700 dark:bg-red-950/60 dark:text-red-300">
                          {t.restaurantMenu.badges.outOfStock}
                        </span>
                      )}
                      {item.prepTimeMinutes !== null && (
                        <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-slate-600 tabular-nums dark:bg-slate-800 dark:text-slate-300">
                          <Clock className="h-3 w-3" />
                          {formatNumber(item.prepTimeMinutes, language)}m
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      <span>
                        {t.restaurantMenu.items.sizesCount}: {formatNumber(sCount, language)}
                      </span>
                      <span>
                        {t.restaurantMenu.items.modifiersCount}: {formatNumber(mCount, language)}
                      </span>
                      <span>
                        {t.restaurantMenu.common.sortOrder}: {formatNumber(item.sortOrder, language)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#b89024]/20 pt-3 dark:border-[#D4AF37]/15">
                  <button
                    type="button"
                    onClick={() => onOpenRelations(item)}
                    className={`${menuSecondaryBtnClass} min-h-[34px] px-3 py-1.5 text-xs`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[#9f7b16] dark:text-[#D4AF37]" />
                    <span>{t.restaurantMenu.items.manageRelations}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className={`${menuSecondaryBtnClass} min-h-[34px] flex-1 px-3 py-1.5 text-xs`}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>{t.common.edit}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setArchiveTarget({ item, archived: !isArchived })}
                    className={`${menuSecondaryBtnClass} min-h-[34px] px-3 py-1.5 text-xs ${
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
          editing ? t.restaurantMenu.items.editTitle : t.restaurantMenu.items.createTitle
        }
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {actionError && (
            <div className="rounded-lg border border-red-300/70 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
              {actionError}
            </div>
          )}

          <p className="rounded-lg border border-[#b89024]/25 bg-[#fbf6e6]/70 px-3 py-2 text-xs text-[#61480a] dark:border-[#D4AF37]/20 dark:bg-[#1a1509] dark:text-[#E2C15A]">
            {t.restaurantMenu.items.noIsActiveNote}
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.restaurantMenu.items.name} *
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, name: e.target.value }));
                  setFieldErrors((prev) => ({ ...prev, name: undefined }));
                }}
                className={menuInputClass}
                disabled={saving}
              />
              {fieldErrors.name && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {t.restaurantMenu.validation[fieldErrors.name]}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.restaurantMenu.items.category} *
              </label>
              <select
                value={form.categoryId}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, categoryId: e.target.value }));
                  setFieldErrors((prev) => ({ ...prev, categoryId: undefined }));
                }}
                className={menuInputClass}
                disabled={saving}
              >
                <option value="">{t.restaurantMenu.items.selectCategory}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {language === 'ar' ? c.titleAr : c.titleEn || c.titleAr}
                    {c.archivedAt ? ` (${t.restaurantMenu.badges.archived})` : ''}
                  </option>
                ))}
              </select>
              {fieldErrors.categoryId && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {t.restaurantMenu.validation[fieldErrors.categoryId]}
                </p>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.restaurantMenu.items.description}
            </label>
            <textarea
              rows={3}
              value={form.description ?? ''}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, description: e.target.value }));
                setFieldErrors((prev) => ({ ...prev, description: undefined }));
              }}
              className={menuInputClass}
              disabled={saving}
            />
            {fieldErrors.description && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {t.restaurantMenu.validation[fieldErrors.description]}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.restaurantMenu.items.price} *
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.price}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, price: e.target.value }));
                  setFieldErrors((prev) => ({ ...prev, price: undefined }));
                }}
                className={menuInputClass}
                disabled={saving}
              />
              {fieldErrors.price && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {t.restaurantMenu.validation[fieldErrors.price]}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.restaurantMenu.items.prepTime}
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={form.prepTimeMinutes ?? ''}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, prepTimeMinutes: e.target.value }));
                  setFieldErrors((prev) => ({ ...prev, prepTimeMinutes: undefined }));
                }}
                className={menuInputClass}
                disabled={saving}
              />
              {fieldErrors.prepTimeMinutes && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {t.restaurantMenu.validation[fieldErrors.prepTimeMinutes]}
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

          <div className="space-y-2">
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.restaurantMenu.items.imageUrl}
            </label>
            <div className="flex items-center gap-3">
              <SafeItemThumb url={previewUrl} alt={form.name || t.restaurantMenu.items.imagePreview} />
              <input
                type="url"
                value={form.imageUrl ?? ''}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, imageUrl: e.target.value }));
                  setFieldErrors((prev) => ({ ...prev, imageUrl: undefined }));
                }}
                placeholder="https://..."
                className={`${menuInputClass} flex-1`}
                disabled={saving}
              />
            </div>
            {fieldErrors.imageUrl && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {t.restaurantMenu.validation[fieldErrors.imageUrl]}
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.restaurantMenu.items.availableHours}
            </label>
            <input
              type="text"
              value={form.availableHours ?? ''}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, availableHours: e.target.value }));
                setFieldErrors((prev) => ({ ...prev, availableHours: undefined }));
              }}
              placeholder={t.restaurantMenu.items.availableHoursHint}
              className={menuInputClass}
              disabled={saving}
            />
            {fieldErrors.availableHours && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {t.restaurantMenu.validation[fieldErrors.availableHours]}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#b89024]/25 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-800 dark:border-[#D4AF37]/20 dark:bg-slate-800/70 dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.isAvailable}
                onChange={(e) => setForm((prev) => ({ ...prev, isAvailable: e.target.checked }))}
                disabled={saving}
                className="h-4 w-4 rounded border-slate-300 text-[#D4AF37] focus:ring-[#D4AF37]"
              />
              <span>{t.restaurantMenu.items.isAvailable}</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#b89024]/25 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-800 dark:border-[#D4AF37]/20 dark:bg-slate-800/70 dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.isOutOfStock}
                onChange={(e) => setForm((prev) => ({ ...prev, isOutOfStock: e.target.checked }))}
                disabled={saving}
                className="h-4 w-4 rounded border-slate-300 text-[#D4AF37] focus:ring-[#D4AF37]"
              />
              <span>{t.restaurantMenu.items.isOutOfStock}</span>
            </label>
          </div>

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
            ? t.restaurantMenu.items.archiveTitle
            : t.restaurantMenu.items.restoreTitle
        }
        description={
          archiveTarget?.archived
            ? `${t.restaurantMenu.items.archiveDesc}${
                targetSizesCount > 0 || targetLinksCount > 0
                  ? ` ${t.restaurantMenu.items.archiveLinkedWarning} (${t.restaurantMenu.items.sizesCount}: ${formatNumber(targetSizesCount, language)}, ${t.restaurantMenu.items.modifiersCount}: ${formatNumber(targetLinksCount, language)})`
                  : ''
              }`
            : t.restaurantMenu.items.restoreDesc
        }
        targetLabel={archiveTarget?.item.name}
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
