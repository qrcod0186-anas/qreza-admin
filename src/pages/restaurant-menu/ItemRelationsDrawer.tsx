import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Edit3,
  Link2,
  Loader2,
  Plus,
  Ruler,
  Unlink,
} from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { Modal } from '@/src/components/Modal';
import { SlideOverDrawer } from '@/src/components/SlideOverDrawer';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import {
  restaurantMenuService,
  validateItemSizeForm,
} from '@/src/services/restaurantMenuService';
import type {
  ItemSizeFormInput,
  MenuValidationErrorCode,
  RestaurantItemModifierGroupLink,
  RestaurantItemSize,
  RestaurantMenuItem,
  RestaurantModifierGroup,
} from '@/src/types';
import { formatNumber } from '@/src/utils/formatters';
import {
  formatCurrencyAmount,
  formatMenuActionError,
  menuDangerBtnClass,
  menuInputClass,
  menuPrimaryBtnClass,
  menuSecondaryBtnClass,
} from './utils';

interface ItemRelationsDrawerProps {
  restaurantId: string;
  item: RestaurantMenuItem | null;
  sizes: RestaurantItemSize[];
  modifierGroups: RestaurantModifierGroup[];
  links: RestaurantItemModifierGroupLink[];
  onClose: () => void;
  onReloadMenu: () => Promise<void>;
}

export function ItemRelationsDrawer({
  restaurantId,
  item,
  sizes,
  modifierGroups,
  links,
  onClose,
  onReloadMenu,
}: ItemRelationsDrawerProps) {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();

  // Size modal state
  const [sizeModalOpen, setSizeModalOpen] = useState(false);
  const [editingSize, setEditingSize] = useState<RestaurantItemSize | null>(null);
  const [sizeForm, setSizeForm] = useState<ItemSizeFormInput>({
    itemId: '',
    name: '',
    price: '',
    sortOrder: 0,
    isActive: true,
  });
  const [sizeErrors, setSizeErrors] = useState<
    Partial<Record<'itemId' | 'name' | 'price' | 'sortOrder', MenuValidationErrorCode>>
  >({});
  const [sizeSaving, setSizeSaving] = useState(false);
  const [sizeActionError, setSizeActionError] = useState<string | null>(null);

  const [sizeArchiveTarget, setSizeArchiveTarget] = useState<{
    size: RestaurantItemSize;
    archived: boolean;
  } | null>(null);

  // Modifier link controls
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [linkSortOrder, setLinkSortOrder] = useState('0');
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [orderDrafts, setOrderDrafts] = useState<Record<string, string>>({});
  const [unlinkTarget, setUnlinkTarget] = useState<{
    groupId: string;
    groupName: string;
  } | null>(null);

  // Reset all drawer-local state whenever the selected item changes or closes
  useEffect(() => {
    setSizeModalOpen(false);
    setEditingSize(null);
    setSizeActionError(null);
    setSizeErrors({});
    setSizeArchiveTarget(null);
    setSelectedGroupId('');
    setLinkSortOrder('0');
    setLinkError(null);
    setUnlinkTarget(null);
    setOrderDrafts({});
  }, [item?.id, restaurantId]);

  const itemSizes = useMemo(() => {
    if (!item) return [];
    return sizes
      .filter((s) => s.itemId === item.id)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
  }, [item, sizes]);

  const itemLinks = useMemo(() => {
    if (!item) return [];
    return links
      .filter((l) => l.itemId === item.id)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
  }, [item, links]);

  const groupMap = useMemo(() => {
    const map = new Map<string, RestaurantModifierGroup>();
    for (const g of modifierGroups) map.set(g.id, g);
    return map;
  }, [modifierGroups]);

  const availableGroupsToLink = useMemo(() => {
    const linkedSet = new Set(itemLinks.map((l) => l.modifierGroupId));
    return modifierGroups.filter((g) => !g.archivedAt && !linkedSet.has(g.id));
  }, [itemLinks, modifierGroups]);

  const openCreateSize = () => {
    if (!item) return;
    setEditingSize(null);
    setSizeForm({
      itemId: item.id,
      name: '',
      price: String(item.price),
      sortOrder: itemSizes.length,
      isActive: true,
    });
    setSizeErrors({});
    setSizeActionError(null);
    setSizeModalOpen(true);
  };

  const openEditSize = (size: RestaurantItemSize) => {
    setEditingSize(size);
    setSizeForm({
      itemId: size.itemId,
      name: size.name,
      price: String(size.price),
      sortOrder: size.sortOrder,
      isActive: size.isActive,
    });
    setSizeErrors({});
    setSizeActionError(null);
    setSizeModalOpen(true);
  };

  const handleSaveSize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item || sizeSaving) return;

    const payload: ItemSizeFormInput = { ...sizeForm, itemId: item.id };
    const validation = validateItemSizeForm(payload);
    if (!validation.valid) {
      setSizeErrors(validation.errors);
      return;
    }

    setSizeSaving(true);
    setSizeActionError(null);
    try {
      if (editingSize) {
        await restaurantMenuService.updateSize(
          restaurantId,
          editingSize.id,
          payload,
          editingSize.updatedAt,
        );
      } else {
        await restaurantMenuService.createSize(restaurantId, payload);
      }
      await onReloadMenu();
      pushToast({ variant: 'success', title: t.restaurantMenu.common.saveSuccess });
      setSizeModalOpen(false);
    } catch (err) {
      const msg = formatMenuActionError(err, t, t.common.operationFailed);
      setSizeActionError(msg);
      pushToast({ variant: 'error', title: msg });
    } finally {
      setSizeSaving(false);
    }
  };

  const handleConfirmSizeArchive = async () => {
    if (!sizeArchiveTarget) return;
    try {
      await restaurantMenuService.setSizeArchived(
        restaurantId,
        sizeArchiveTarget.size.id,
        sizeArchiveTarget.archived,
        sizeArchiveTarget.size.updatedAt,
      );
      await onReloadMenu();
      pushToast({
        variant: 'success',
        title: sizeArchiveTarget.archived
          ? t.restaurantMenu.common.archiveSuccess
          : t.restaurantMenu.common.restoreSuccess,
      });
    } catch (err) {
      const msg = formatMenuActionError(err, t, t.common.operationFailed);
      pushToast({ variant: 'error', title: msg });
    }
  };

  const handleLinkGroup = async () => {
    if (!item || !selectedGroupId || linking) return;
    setLinking(true);
    setLinkError(null);
    try {
      await restaurantMenuService.linkModifierGroupToItem(
        restaurantId,
        item.id,
        selectedGroupId,
        linkSortOrder,
      );
      await onReloadMenu();
      setSelectedGroupId('');
      setLinkSortOrder(String(itemLinks.length + 1));
      pushToast({ variant: 'success', title: t.restaurantMenu.links.linkSuccess });
    } catch (err) {
      const msg = formatMenuActionError(err, t, t.common.operationFailed);
      setLinkError(msg);
      pushToast({ variant: 'error', title: msg });
    } finally {
      setLinking(false);
    }
  };

  const handleUpdateLinkOrder = async (groupId: string, currentOrder: number) => {
    if (!item) return;
    const draft = orderDrafts[groupId] ?? String(currentOrder);
    try {
      await restaurantMenuService.updateItemModifierLinkSortOrder(
        restaurantId,
        item.id,
        groupId,
        draft,
      );
      await onReloadMenu();
      pushToast({ variant: 'success', title: t.restaurantMenu.links.orderSuccess });
    } catch (err) {
      const msg = formatMenuActionError(err, t, t.common.operationFailed);
      pushToast({ variant: 'error', title: msg });
    }
  };

  const handleConfirmUnlink = async () => {
    if (!item || !unlinkTarget) return;
    try {
      await restaurantMenuService.unlinkModifierGroupFromItem(
        restaurantId,
        item.id,
        unlinkTarget.groupId,
      );
      await onReloadMenu();
      pushToast({ variant: 'success', title: t.restaurantMenu.links.unlinkSuccess });
    } catch (err) {
      const msg = formatMenuActionError(err, t, t.common.operationFailed);
      pushToast({ variant: 'error', title: msg });
    }
  };

  return (
    <>
      <SlideOverDrawer
        open={Boolean(item)}
        onClose={onClose}
        title={item?.name ?? t.restaurantMenu.items.manageRelations}
        subtitle={
          item
            ? `${t.restaurantMenu.items.price}: ${formatCurrencyAmount(item.price, language)}`
            : undefined
        }
      >
        {item && (
          <div className="space-y-6">
            {/* Item Sizes Section */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
                    <Ruler className="h-4 w-4 text-[#9f7b16] dark:text-[#D4AF37]" />
                    <span>{t.restaurantMenu.sizes.sectionTitle}</span>
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {t.restaurantMenu.sizes.optionalHint}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCreateSize}
                  className={`${menuPrimaryBtnClass} min-h-[34px] px-3 py-1.5 text-xs`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t.restaurantMenu.sizes.add}</span>
                </button>
              </div>

              {itemSizes.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#b89024]/30 px-4 py-5 text-center text-xs text-slate-500 dark:border-[#D4AF37]/25 dark:text-slate-400">
                  {t.restaurantMenu.sizes.empty}
                </p>
              ) : (
                <div className="space-y-2">
                  {itemSizes.map((size) => {
                    const isArchived = Boolean(size.archivedAt);
                    return (
                      <div
                        key={size.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#b89024]/25 bg-slate-50/70 px-3 py-2.5 dark:border-[#D4AF37]/20 dark:bg-slate-800/50"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                              {size.name}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                isArchived
                                  ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
                                  : size.isActive
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                              }`}
                            >
                              {isArchived
                                ? t.restaurantMenu.badges.archived
                                : size.isActive
                                  ? t.restaurantMenu.badges.active
                                  : t.restaurantMenu.badges.inactive}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                            {formatCurrencyAmount(size.price, language)} ·{' '}
                            {t.restaurantMenu.common.sortOrder}:{' '}
                            {formatNumber(size.sortOrder, language)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditSize(size)}
                            className={`${menuSecondaryBtnClass} min-h-[32px] px-2.5 py-1 text-xs`}
                            title={t.common.edit}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSizeArchiveTarget({ size, archived: !isArchived })
                            }
                            className={`${menuSecondaryBtnClass} min-h-[32px] px-2.5 py-1 text-xs`}
                            title={
                              isArchived
                                ? t.restaurantMenu.common.restore
                                : t.restaurantMenu.common.archive
                            }
                          >
                            {isArchived ? (
                              <ArchiveRestore className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Archive className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Linked Modifier Groups Section */}
            <section className="space-y-3 border-t border-[#b89024]/25 pt-5 dark:border-[#D4AF37]/20">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
                <Link2 className="h-4 w-4 text-[#9f7b16] dark:text-[#D4AF37]" />
                <span>{t.restaurantMenu.links.sectionTitle}</span>
              </h3>

              {linkError && (
                <div className="rounded-lg border border-red-300/70 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
                  {linkError}
                </div>
              )}

              {availableGroupsToLink.length > 0 ? (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <select
                    value={selectedGroupId}
                    onChange={(e) => {
                      setSelectedGroupId(e.target.value);
                      setLinkError(null);
                    }}
                    className={`${menuInputClass} flex-1`}
                  >
                    <option value="">{t.restaurantMenu.links.selectGroupPlaceholder}</option>
                    {availableGroupsToLink.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={linkSortOrder}
                    onChange={(e) => setLinkSortOrder(e.target.value)}
                    placeholder={t.restaurantMenu.links.sortOrderLabel}
                    className={`${menuInputClass} sm:w-24`}
                  />
                  <button
                    type="button"
                    disabled={!selectedGroupId || linking}
                    onClick={() => void handleLinkGroup()}
                    className={menuPrimaryBtnClass}
                  >
                    {linking ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Link2 className="h-4 w-4" />
                    )}
                    <span>{t.restaurantMenu.links.linkButton}</span>
                  </button>
                </div>
              ) : (
                modifierGroups.some((g) => !g.archivedAt) && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.restaurantMenu.links.alreadyLinked}
                  </p>
                )
              )}

              {itemLinks.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#b89024]/30 px-4 py-5 text-center text-xs text-slate-500 dark:border-[#D4AF37]/25 dark:text-slate-400">
                  {t.restaurantMenu.links.empty}
                </p>
              ) : (
                <div className="space-y-2">
                  {itemLinks.map((lnk) => {
                    const group = groupMap.get(lnk.modifierGroupId);
                    const groupName = group?.name ?? lnk.modifierGroupId;
                    const orderValue = orderDrafts[lnk.modifierGroupId] ?? String(lnk.sortOrder);
                    return (
                      <div
                        key={`${lnk.itemId}-${lnk.modifierGroupId}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#b89024]/25 bg-slate-50/70 px-3 py-2.5 dark:border-[#D4AF37]/20 dark:bg-slate-800/50"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                              {groupName}
                            </span>
                            {group?.archivedAt && (
                              <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-700 dark:bg-slate-700 dark:text-slate-300">
                                {t.restaurantMenu.badges.archived}
                              </span>
                            )}
                          </div>
                          {group && (
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {group.isRequired
                                ? t.restaurantMenu.badges.required
                                : t.restaurantMenu.badges.optional}{' '}
                              · min {group.minSelections}
                              {group.maxSelections !== null ? ` / max ${group.maxSelections}` : ''}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            step={1}
                            value={orderValue}
                            onChange={(e) =>
                              setOrderDrafts((prev) => ({
                                ...prev,
                                [lnk.modifierGroupId]: e.target.value,
                              }))
                            }
                            aria-label={t.restaurantMenu.links.sortOrderLabel}
                            className="w-16 rounded-md border border-[#b89024]/30 bg-white px-2 py-1 text-xs tabular-nums dark:border-[#D4AF37]/25 dark:bg-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateLinkOrder(lnk.modifierGroupId, lnk.sortOrder)
                            }
                            className={`${menuSecondaryBtnClass} min-h-[32px] px-2.5 py-1 text-xs`}
                          >
                            {t.common.save}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setUnlinkTarget({
                                groupId: lnk.modifierGroupId,
                                groupName,
                              })
                            }
                            className={menuDangerBtnClass}
                          >
                            <Unlink className="h-3.5 w-3.5" />
                            <span>{t.restaurantMenu.links.unlinkButton}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </SlideOverDrawer>

      <Modal
        open={sizeModalOpen}
        onClose={() => !sizeSaving && setSizeModalOpen(false)}
        title={
          editingSize
            ? t.restaurantMenu.sizes.editTitle
            : t.restaurantMenu.sizes.createTitle
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveSize} className="space-y-4">
          {sizeActionError && (
            <div className="rounded-lg border border-red-300/70 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
              {sizeActionError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.restaurantMenu.sizes.name} *
            </label>
            <input
              type="text"
              value={sizeForm.name}
              onChange={(e) => {
                setSizeForm((prev) => ({ ...prev, name: e.target.value }));
                setSizeErrors((prev) => ({ ...prev, name: undefined }));
              }}
              className={menuInputClass}
              disabled={sizeSaving}
            />
            {sizeErrors.name && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {t.restaurantMenu.validation[sizeErrors.name]}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.restaurantMenu.sizes.price} *
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={sizeForm.price}
                onChange={(e) => {
                  setSizeForm((prev) => ({ ...prev, price: e.target.value }));
                  setSizeErrors((prev) => ({ ...prev, price: undefined }));
                }}
                className={menuInputClass}
                disabled={sizeSaving}
              />
              {sizeErrors.price && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {t.restaurantMenu.validation[sizeErrors.price]}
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
                value={sizeForm.sortOrder}
                onChange={(e) => {
                  setSizeForm((prev) => ({ ...prev, sortOrder: e.target.value }));
                  setSizeErrors((prev) => ({ ...prev, sortOrder: undefined }));
                }}
                className={menuInputClass}
                disabled={sizeSaving}
              />
              {sizeErrors.sortOrder && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {t.restaurantMenu.validation[sizeErrors.sortOrder]}
                </p>
              )}
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#b89024]/25 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 dark:border-[#D4AF37]/20 dark:bg-slate-800/70 dark:text-slate-200">
            <input
              type="checkbox"
              checked={sizeForm.isActive}
              onChange={(e) => setSizeForm((prev) => ({ ...prev, isActive: e.target.checked }))}
              disabled={sizeSaving}
              className="h-4 w-4 rounded border-slate-300 text-[#D4AF37] focus:ring-[#D4AF37]"
            />
            <span>{t.restaurantMenu.common.isActive}</span>
          </label>

          <div className="flex flex-col-reverse gap-2 border-t border-[#b89024]/20 pt-4 sm:flex-row sm:justify-end dark:border-[#D4AF37]/15">
            <button
              type="button"
              onClick={() => setSizeModalOpen(false)}
              disabled={sizeSaving}
              className={menuSecondaryBtnClass}
            >
              {t.common.cancel}
            </button>
            <button type="submit" disabled={sizeSaving} className={menuPrimaryBtnClass}>
              {sizeSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{sizeSaving ? t.common.saving : t.common.save}</span>
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(sizeArchiveTarget)}
        onClose={() => setSizeArchiveTarget(null)}
        onConfirm={handleConfirmSizeArchive}
        title={
          sizeArchiveTarget?.archived
            ? t.restaurantMenu.sizes.archiveTitle
            : t.restaurantMenu.sizes.restoreTitle
        }
        description={
          sizeArchiveTarget?.archived
            ? t.restaurantMenu.sizes.archiveDesc
            : t.restaurantMenu.sizes.restoreDesc
        }
        targetLabel={sizeArchiveTarget?.size.name}
        danger={false}
        confirmLabel={
          sizeArchiveTarget?.archived
            ? t.restaurantMenu.common.archive
            : t.restaurantMenu.common.restore
        }
      />

      <ConfirmDialog
        open={Boolean(unlinkTarget)}
        onClose={() => setUnlinkTarget(null)}
        onConfirm={handleConfirmUnlink}
        title={t.restaurantMenu.links.unlinkTitle}
        description={t.restaurantMenu.links.unlinkDesc}
        targetLabel={unlinkTarget?.groupName}
        danger={true}
        confirmLabel={t.restaurantMenu.links.unlinkButton}
      />
    </>
  );
}
