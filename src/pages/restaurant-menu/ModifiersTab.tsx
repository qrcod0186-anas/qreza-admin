import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronUp,
  Edit3,
  ListChecks,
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
  validateModifierGroupForm,
  validateModifierOptionForm,
} from '@/src/services/restaurantMenuService';
import type {
  MenuArchiveFilter,
  MenuValidationErrorCode,
  ModifierGroupFormInput,
  ModifierOptionFormInput,
  RestaurantItemModifierGroupLink,
  RestaurantModifierGroup,
  RestaurantModifierOption,
} from '@/src/types';
import { formatNumber } from '@/src/utils/formatters';
import {
  formatCurrencyAmount,
  formatMenuActionError,
  menuInputClass,
  menuPrimaryBtnClass,
  menuSecondaryBtnClass,
} from './utils';

interface ModifiersTabProps {
  restaurantId: string;
  groups: RestaurantModifierGroup[];
  options: RestaurantModifierOption[];
  links: RestaurantItemModifierGroupLink[];
  onReloadMenu: () => Promise<void>;
}

export function ModifiersTab({
  restaurantId,
  groups,
  options,
  links,
  onReloadMenu,
}: ModifiersTabProps) {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();

  const [search, setSearch] = useState('');
  const [archiveFilter, setArchiveFilter] = useState<MenuArchiveFilter>('active');
  const [expandedGroupId, setExpandedGroupId] = useState<string | null>(null);

  // Modifier Group modal state
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<RestaurantModifierGroup | null>(null);
  const [groupForm, setGroupForm] = useState<ModifierGroupFormInput>({
    name: '',
    isRequired: false,
    minSelections: 0,
    maxSelections: '',
    isActive: true,
    sortOrder: 0,
  });
  const [groupErrors, setGroupErrors] = useState<
    Partial<Record<'name' | 'minSelections' | 'maxSelections' | 'sortOrder', MenuValidationErrorCode>>
  >({});
  const [groupSaving, setGroupSaving] = useState(false);
  const [groupActionError, setGroupActionError] = useState<string | null>(null);
  const [groupArchiveTarget, setGroupArchiveTarget] = useState<{
    group: RestaurantModifierGroup;
    archived: boolean;
  } | null>(null);

  // Modifier Option modal state
  const [optionModalOpen, setOptionModalOpen] = useState(false);
  const [optionParentGroup, setOptionParentGroup] = useState<RestaurantModifierGroup | null>(null);
  const [editingOption, setEditingOption] = useState<RestaurantModifierOption | null>(null);
  const [optionForm, setOptionForm] = useState<ModifierOptionFormInput>({
    modifierGroupId: '',
    name: '',
    price: '0',
    isActive: true,
    sortOrder: 0,
  });
  const [optionErrors, setOptionErrors] = useState<
    Partial<Record<'modifierGroupId' | 'name' | 'price' | 'sortOrder', MenuValidationErrorCode>>
  >({});
  const [optionSaving, setOptionSaving] = useState(false);
  const [optionActionError, setOptionActionError] = useState<string | null>(null);
  const [optionArchiveTarget, setOptionArchiveTarget] = useState<{
    option: RestaurantModifierOption;
    archived: boolean;
  } | null>(null);

  const optionsByGroup = useMemo(() => {
    const map = new Map<string, RestaurantModifierOption[]>();
    for (const opt of options) {
      const list = map.get(opt.modifierGroupId) ?? [];
      list.push(opt);
      map.set(opt.modifierGroupId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
    }
    return map;
  }, [options]);

  const linkedItemCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of links) {
      map.set(l.modifierGroupId, (map.get(l.modifierGroupId) ?? 0) + 1);
    }
    return map;
  }, [links]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groups
      .filter((g) => {
        if (archiveFilter === 'active' && g.archivedAt) return false;
        if (archiveFilter === 'archived' && !g.archivedAt) return false;
        if (q && !g.name.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
  }, [archiveFilter, groups, search]);

  const openCreateGroup = () => {
    setEditingGroup(null);
    setGroupForm({
      name: '',
      isRequired: false,
      minSelections: 0,
      maxSelections: '',
      isActive: true,
      sortOrder: groups.length,
    });
    setGroupErrors({});
    setGroupActionError(null);
    setGroupModalOpen(true);
  };

  const openEditGroup = (group: RestaurantModifierGroup) => {
    setEditingGroup(group);
    setGroupForm({
      name: group.name,
      isRequired: group.isRequired,
      minSelections: group.minSelections,
      maxSelections: group.maxSelections !== null ? String(group.maxSelections) : '',
      isActive: group.isActive,
      sortOrder: group.sortOrder,
    });
    setGroupErrors({});
    setGroupActionError(null);
    setGroupModalOpen(true);
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (groupSaving) return;

    const validation = validateModifierGroupForm(groupForm);
    if (!validation.valid) {
      setGroupErrors(validation.errors);
      return;
    }

    setGroupSaving(true);
    setGroupActionError(null);
    try {
      if (editingGroup) {
        await restaurantMenuService.updateModifierGroup(
          restaurantId,
          editingGroup.id,
          groupForm,
          editingGroup.updatedAt,
        );
      } else {
        const created = await restaurantMenuService.createModifierGroup(restaurantId, groupForm);
        setExpandedGroupId(created.id);
      }
      await onReloadMenu();
      pushToast({ variant: 'success', title: t.restaurantMenu.common.saveSuccess });
      setGroupModalOpen(false);
    } catch (err) {
      const msg = formatMenuActionError(err, t, t.common.operationFailed);
      setGroupActionError(msg);
      pushToast({ variant: 'error', title: msg });
    } finally {
      setGroupSaving(false);
    }
  };

  const handleConfirmGroupArchive = async () => {
    if (!groupArchiveTarget) return;
    try {
      await restaurantMenuService.setModifierGroupArchived(
        restaurantId,
        groupArchiveTarget.group.id,
        groupArchiveTarget.archived,
        groupArchiveTarget.group.updatedAt,
      );
      await onReloadMenu();
      pushToast({
        variant: 'success',
        title: groupArchiveTarget.archived
          ? t.restaurantMenu.common.archiveSuccess
          : t.restaurantMenu.common.restoreSuccess,
      });
    } catch (err) {
      const msg = formatMenuActionError(err, t, t.common.operationFailed);
      pushToast({ variant: 'error', title: msg });
    }
  };

  const openCreateOption = (group: RestaurantModifierGroup) => {
    const existingOpts = optionsByGroup.get(group.id) ?? [];
    setOptionParentGroup(group);
    setEditingOption(null);
    setOptionForm({
      modifierGroupId: group.id,
      name: '',
      price: '0',
      isActive: true,
      sortOrder: existingOpts.length,
    });
    setOptionErrors({});
    setOptionActionError(null);
    setOptionModalOpen(true);
  };

  const openEditOption = (group: RestaurantModifierGroup, option: RestaurantModifierOption) => {
    setOptionParentGroup(group);
    setEditingOption(option);
    setOptionForm({
      modifierGroupId: group.id,
      name: option.name,
      price: String(option.price),
      isActive: option.isActive,
      sortOrder: option.sortOrder,
    });
    setOptionErrors({});
    setOptionActionError(null);
    setOptionModalOpen(true);
  };

  const handleSaveOption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!optionParentGroup || optionSaving) return;

    const payload: ModifierOptionFormInput = {
      ...optionForm,
      modifierGroupId: optionParentGroup.id,
    };
    const validation = validateModifierOptionForm(payload);
    if (!validation.valid) {
      setOptionErrors(validation.errors);
      return;
    }

    setOptionSaving(true);
    setOptionActionError(null);
    try {
      if (editingOption) {
        await restaurantMenuService.updateModifierOption(
          restaurantId,
          editingOption.id,
          payload,
          editingOption.updatedAt,
        );
      } else {
        await restaurantMenuService.createModifierOption(restaurantId, payload);
      }
      await onReloadMenu();
      pushToast({ variant: 'success', title: t.restaurantMenu.common.saveSuccess });
      setOptionModalOpen(false);
    } catch (err) {
      const msg = formatMenuActionError(err, t, t.common.operationFailed);
      setOptionActionError(msg);
      pushToast({ variant: 'error', title: msg });
    } finally {
      setOptionSaving(false);
    }
  };

  const handleConfirmOptionArchive = async () => {
    if (!optionArchiveTarget) return;
    try {
      await restaurantMenuService.setModifierOptionArchived(
        restaurantId,
        optionArchiveTarget.option.id,
        optionArchiveTarget.archived,
        optionArchiveTarget.option.updatedAt,
      );
      await onReloadMenu();
      pushToast({
        variant: 'success',
        title: optionArchiveTarget.archived
          ? t.restaurantMenu.common.archiveSuccess
          : t.restaurantMenu.common.restoreSuccess,
      });
    } catch (err) {
      const msg = formatMenuActionError(err, t, t.common.operationFailed);
      pushToast({ variant: 'error', title: msg });
    }
  };

  const targetActiveOpts = groupArchiveTarget
    ? (optionsByGroup.get(groupArchiveTarget.group.id) ?? []).filter((o) => !o.archivedAt).length
    : 0;
  const targetLinks = groupArchiveTarget
    ? linkedItemCounts.get(groupArchiveTarget.group.id) ?? 0
    : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-[#b89024]/30 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#D4AF37]/25 dark:bg-slate-900">
        <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-[#9f7b16] start-3 dark:text-[#D4AF37]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.restaurantMenu.filters.searchGroups}
              className={`${menuInputClass} ps-9`}
            />
          </div>
          <select
            value={archiveFilter}
            onChange={(e) => setArchiveFilter(e.target.value as MenuArchiveFilter)}
            className={menuInputClass}
          >
            <option value="active">{t.restaurantMenu.filters.activeOnly}</option>
            <option value="archived">{t.restaurantMenu.filters.archivedOnly}</option>
            <option value="all">{t.restaurantMenu.filters.all}</option>
          </select>
        </div>
        <button type="button" onClick={openCreateGroup} className={menuPrimaryBtnClass}>
          <Plus className="h-4 w-4" />
          <span>{t.restaurantMenu.modifiers.addGroup}</span>
        </button>
      </div>

      {filteredGroups.length === 0 ? (
        <div className="rounded-xl border border-[#b89024]/25 bg-white px-6 py-10 text-center dark:border-[#D4AF37]/20 dark:bg-slate-900">
          <ListChecks className="mx-auto h-9 w-9 text-[#9f7b16]/70 dark:text-[#D4AF37]/70" />
          <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300">
            {t.restaurantMenu.modifiers.emptyGroups}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredGroups.map((group) => {
            const isExpanded = expandedGroupId === group.id;
            const groupOpts = optionsByGroup.get(group.id) ?? [];
            const activeOptsCount = groupOpts.filter((o) => !o.archivedAt).length;
            const linkedCount = linkedItemCounts.get(group.id) ?? 0;
            const isArchived = Boolean(group.archivedAt);

            return (
              <div
                key={group.id}
                className="overflow-hidden rounded-xl border border-[#b89024]/30 bg-white dark:border-[#D4AF37]/25 dark:bg-slate-900"
              >
                <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
                        {group.name}
                      </h3>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          group.isRequired
                            ? 'bg-[#fbf6e6] text-[#61480a] border border-[#b89024]/30 dark:bg-[#1a1509] dark:text-[#E2C15A] dark:border-[#D4AF37]/30'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {group.isRequired
                          ? t.restaurantMenu.badges.required
                          : t.restaurantMenu.badges.optional}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          isArchived
                            ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            : group.isActive
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {isArchived
                          ? t.restaurantMenu.badges.archived
                          : group.isActive
                            ? t.restaurantMenu.badges.active
                            : t.restaurantMenu.badges.inactive}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      <span>
                        min: {formatNumber(group.minSelections, language)}
                        {group.maxSelections !== null
                          ? ` / max: ${formatNumber(group.maxSelections, language)}`
                          : ''}
                      </span>
                      <span>
                        {t.restaurantMenu.modifiers.optionsCount}:{' '}
                        {formatNumber(activeOptsCount, language)} /{' '}
                        {formatNumber(groupOpts.length, language)}
                      </span>
                      <span>
                        {t.restaurantMenu.modifiers.linkedItemsCount}:{' '}
                        {formatNumber(linkedCount, language)}
                      </span>
                      <span>
                        {t.restaurantMenu.common.sortOrder}:{' '}
                        {formatNumber(group.sortOrder, language)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedGroupId(isExpanded ? null : group.id)}
                      className={`${menuSecondaryBtnClass} min-h-[34px] px-3 py-1.5 text-xs`}
                    >
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                      <span>{t.restaurantMenu.modifiers.manageOptions}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditGroup(group)}
                      className={`${menuSecondaryBtnClass} min-h-[34px] px-3 py-1.5 text-xs`}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setGroupArchiveTarget({ group, archived: !isArchived })}
                      className={`${menuSecondaryBtnClass} min-h-[34px] px-3 py-1.5 text-xs`}
                    >
                      {isArchived ? (
                        <ArchiveRestore className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Archive className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                      )}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="space-y-3 border-t border-[#b89024]/20 bg-slate-50/60 p-4 dark:border-[#D4AF37]/15 dark:bg-slate-950/40">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {t.restaurantMenu.modifiers.optionsTitle} ({formatNumber(groupOpts.length, language)})
                      </h4>
                      <button
                        type="button"
                        onClick={() => openCreateOption(group)}
                        className={`${menuPrimaryBtnClass} min-h-[32px] px-3 py-1 text-xs`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{t.restaurantMenu.modifiers.addOption}</span>
                      </button>
                    </div>

                    {groupOpts.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-[#b89024]/30 px-4 py-4 text-center text-xs text-slate-500 dark:border-[#D4AF37]/25 dark:text-slate-400">
                        {t.restaurantMenu.modifiers.emptyOptions}
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                        {groupOpts.map((opt) => {
                          const optArchived = Boolean(opt.archivedAt);
                          return (
                            <div
                              key={opt.id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-[#b89024]/25 bg-white px-3 py-2 dark:border-[#D4AF37]/20 dark:bg-slate-900"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                                    {opt.name}
                                  </span>
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                      optArchived
                                        ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                        : opt.isActive
                                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                    }`}
                                  >
                                    {optArchived
                                      ? t.restaurantMenu.badges.archived
                                      : opt.isActive
                                        ? t.restaurantMenu.badges.active
                                        : t.restaurantMenu.badges.inactive}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                                  +{formatCurrencyAmount(opt.price, language)} ·{' '}
                                  {t.restaurantMenu.common.sortOrder}:{' '}
                                  {formatNumber(opt.sortOrder, language)}
                                </p>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditOption(group, opt)}
                                  className={`${menuSecondaryBtnClass} min-h-[30px] px-2 py-1 text-xs`}
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOptionArchiveTarget({
                                      option: opt,
                                      archived: !optArchived,
                                    })
                                  }
                                  className={`${menuSecondaryBtnClass} min-h-[30px] px-2 py-1 text-xs`}
                                >
                                  {optArchived ? (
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
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modifier Group Modal */}
      <Modal
        open={groupModalOpen}
        onClose={() => !groupSaving && setGroupModalOpen(false)}
        title={
          editingGroup
            ? t.restaurantMenu.modifiers.editGroupTitle
            : t.restaurantMenu.modifiers.createGroupTitle
        }
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSaveGroup} className="space-y-4">
          {groupActionError && (
            <div className="rounded-lg border border-red-300/70 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
              {groupActionError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.restaurantMenu.modifiers.groupName} *
            </label>
            <input
              type="text"
              value={groupForm.name}
              onChange={(e) => {
                setGroupForm((prev) => ({ ...prev, name: e.target.value }));
                setGroupErrors((prev) => ({ ...prev, name: undefined }));
              }}
              className={menuInputClass}
              disabled={groupSaving}
            />
            {groupErrors.name && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {t.restaurantMenu.validation[groupErrors.name]}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.restaurantMenu.modifiers.minSelections}
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={groupForm.minSelections}
                onChange={(e) => {
                  setGroupForm((prev) => ({ ...prev, minSelections: e.target.value }));
                  setGroupErrors((prev) => ({ ...prev, minSelections: undefined }));
                }}
                className={menuInputClass}
                disabled={groupSaving}
              />
              {groupErrors.minSelections && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {t.restaurantMenu.validation[groupErrors.minSelections]}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.restaurantMenu.modifiers.maxSelections}
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={groupForm.maxSelections ?? ''}
                onChange={(e) => {
                  setGroupForm((prev) => ({ ...prev, maxSelections: e.target.value }));
                  setGroupErrors((prev) => ({ ...prev, maxSelections: undefined }));
                }}
                placeholder={t.restaurantMenu.modifiers.maxSelectionsHint}
                className={menuInputClass}
                disabled={groupSaving}
              />
              {groupErrors.maxSelections && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {t.restaurantMenu.validation[groupErrors.maxSelections]}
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
                value={groupForm.sortOrder}
                onChange={(e) => {
                  setGroupForm((prev) => ({ ...prev, sortOrder: e.target.value }));
                  setGroupErrors((prev) => ({ ...prev, sortOrder: undefined }));
                }}
                className={menuInputClass}
                disabled={groupSaving}
              />
              {groupErrors.sortOrder && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {t.restaurantMenu.validation[groupErrors.sortOrder]}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#b89024]/25 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-800 dark:border-[#D4AF37]/20 dark:bg-slate-800/70 dark:text-slate-200">
              <input
                type="checkbox"
                checked={groupForm.isRequired}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setGroupForm((prev) => ({
                    ...prev,
                    isRequired: checked,
                    minSelections: checked && Number(prev.minSelections) < 1 ? 1 : prev.minSelections,
                  }));
                  setGroupErrors((prev) => ({ ...prev, minSelections: undefined }));
                }}
                disabled={groupSaving}
                className="h-4 w-4 rounded border-slate-300 text-[#D4AF37] focus:ring-[#D4AF37]"
              />
              <span>{t.restaurantMenu.modifiers.isRequired}</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#b89024]/25 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-800 dark:border-[#D4AF37]/20 dark:bg-slate-800/70 dark:text-slate-200">
              <input
                type="checkbox"
                checked={groupForm.isActive}
                onChange={(e) => setGroupForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                disabled={groupSaving}
                className="h-4 w-4 rounded border-slate-300 text-[#D4AF37] focus:ring-[#D4AF37]"
              />
              <span>{t.restaurantMenu.common.isActive}</span>
            </label>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-[#b89024]/20 pt-4 sm:flex-row sm:justify-end dark:border-[#D4AF37]/15">
            <button
              type="button"
              onClick={() => setGroupModalOpen(false)}
              disabled={groupSaving}
              className={menuSecondaryBtnClass}
            >
              {t.common.cancel}
            </button>
            <button type="submit" disabled={groupSaving} className={menuPrimaryBtnClass}>
              {groupSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{groupSaving ? t.common.saving : t.common.save}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Modifier Option Modal */}
      <Modal
        open={optionModalOpen}
        onClose={() => !optionSaving && setOptionModalOpen(false)}
        title={
          editingOption
            ? t.restaurantMenu.modifiers.editOptionTitle
            : t.restaurantMenu.modifiers.createOptionTitle
        }
        subtitle={optionParentGroup?.name}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveOption} className="space-y-4">
          {optionActionError && (
            <div className="rounded-lg border border-red-300/70 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
              {optionActionError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.restaurantMenu.modifiers.optionName} *
            </label>
            <input
              type="text"
              value={optionForm.name}
              onChange={(e) => {
                setOptionForm((prev) => ({ ...prev, name: e.target.value }));
                setOptionErrors((prev) => ({ ...prev, name: undefined }));
              }}
              className={menuInputClass}
              disabled={optionSaving}
            />
            {optionErrors.name && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {t.restaurantMenu.validation[optionErrors.name]}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.restaurantMenu.modifiers.extraPrice}
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={optionForm.price}
                onChange={(e) => {
                  setOptionForm((prev) => ({ ...prev, price: e.target.value }));
                  setOptionErrors((prev) => ({ ...prev, price: undefined }));
                }}
                className={menuInputClass}
                disabled={optionSaving}
              />
              {optionErrors.price && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {t.restaurantMenu.validation[optionErrors.price]}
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
                value={optionForm.sortOrder}
                onChange={(e) => {
                  setOptionForm((prev) => ({ ...prev, sortOrder: e.target.value }));
                  setOptionErrors((prev) => ({ ...prev, sortOrder: undefined }));
                }}
                className={menuInputClass}
                disabled={optionSaving}
              />
              {optionErrors.sortOrder && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {t.restaurantMenu.validation[optionErrors.sortOrder]}
                </p>
              )}
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#b89024]/25 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 dark:border-[#D4AF37]/20 dark:bg-slate-800/70 dark:text-slate-200">
            <input
              type="checkbox"
              checked={optionForm.isActive}
              onChange={(e) => setOptionForm((prev) => ({ ...prev, isActive: e.target.checked }))}
              disabled={optionSaving}
              className="h-4 w-4 rounded border-slate-300 text-[#D4AF37] focus:ring-[#D4AF37]"
            />
            <span>{t.restaurantMenu.common.isActive}</span>
          </label>

          <div className="flex flex-col-reverse gap-2 border-t border-[#b89024]/20 pt-4 sm:flex-row sm:justify-end dark:border-[#D4AF37]/15">
            <button
              type="button"
              onClick={() => setOptionModalOpen(false)}
              disabled={optionSaving}
              className={menuSecondaryBtnClass}
            >
              {t.common.cancel}
            </button>
            <button type="submit" disabled={optionSaving} className={menuPrimaryBtnClass}>
              {optionSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{optionSaving ? t.common.saving : t.common.save}</span>
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(groupArchiveTarget)}
        onClose={() => setGroupArchiveTarget(null)}
        onConfirm={handleConfirmGroupArchive}
        title={
          groupArchiveTarget?.archived
            ? t.restaurantMenu.modifiers.archiveGroupTitle
            : t.restaurantMenu.modifiers.restoreGroupTitle
        }
        description={
          groupArchiveTarget?.archived
            ? `${t.restaurantMenu.modifiers.archiveGroupDesc}${
                targetActiveOpts > 0 || targetLinks > 0
                  ? ` ${t.restaurantMenu.modifiers.archiveGroupWarning} (${t.restaurantMenu.modifiers.optionsCount}: ${formatNumber(targetActiveOpts, language)}, ${t.restaurantMenu.modifiers.linkedItemsCount}: ${formatNumber(targetLinks, language)})`
                  : ''
              }`
            : t.restaurantMenu.modifiers.restoreGroupDesc
        }
        targetLabel={groupArchiveTarget?.group.name}
        danger={false}
        confirmLabel={
          groupArchiveTarget?.archived
            ? t.restaurantMenu.common.archive
            : t.restaurantMenu.common.restore
        }
      />

      <ConfirmDialog
        open={Boolean(optionArchiveTarget)}
        onClose={() => setOptionArchiveTarget(null)}
        onConfirm={handleConfirmOptionArchive}
        title={
          optionArchiveTarget?.archived
            ? t.restaurantMenu.modifiers.archiveOptionTitle
            : t.restaurantMenu.modifiers.restoreOptionTitle
        }
        description={
          optionArchiveTarget?.archived
            ? t.restaurantMenu.modifiers.archiveOptionDesc
            : t.restaurantMenu.modifiers.restoreOptionDesc
        }
        targetLabel={optionArchiveTarget?.option.name}
        danger={false}
        confirmLabel={
          optionArchiveTarget?.archived
            ? t.restaurantMenu.common.archive
            : t.restaurantMenu.common.restore
        }
      />
    </div>
  );
}
