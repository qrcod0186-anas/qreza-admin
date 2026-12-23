import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderOpen,
  Image as ImageIcon,
  Info,
  ListChecks,
  Lock,
  RefreshCw,
  Search,
  Store,
  UtensilsCrossed,
} from 'lucide-react';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { StatusTag } from '@/src/components/StatusTag';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { SupabaseIntegrationError } from '@/src/lib/supabase';
import { restaurantMenuService } from '@/src/services/restaurantMenuService';
import type {
  MenuRestaurantSummary,
  RestaurantMenuItem,
  RestaurantMenuSnapshot,
  RestaurantRegistrationStatus,
} from '@/src/types';
import { formatNumber } from '@/src/utils/formatters';
import { getRestaurantStatusTone } from '@/src/utils/statusHelpers';
import { CategoriesTab } from './restaurant-menu/CategoriesTab';
import { ItemRelationsDrawer } from './restaurant-menu/ItemRelationsDrawer';
import { ItemsTab } from './restaurant-menu/ItemsTab';
import { ModifiersTab } from './restaurant-menu/ModifiersTab';
import { menuInputClass, menuSecondaryBtnClass } from './restaurant-menu/utils';

type MenuTabId = 'categories' | 'items' | 'modifiers';

const ALL_STATUSES: RestaurantRegistrationStatus[] = [
  'pending',
  'approved',
  'rejected',
  'suspended',
];

export function RestaurantMenuPage() {
  const { language, t } = useLanguage();
  const { hasPermission } = useCurrentAdmin();
  const canManageRestaurants = hasPermission('restaurants.manage');

  // Restaurants list state
  const [restaurants, setRestaurants] = useState<MenuRestaurantSummary[]>([]);
  const [restaurantsLoading, setRestaurantsLoading] = useState(canManageRestaurants);
  const [restaurantsError, setRestaurantsError] = useState<string | null>(null);
  const [restaurantsPermError, setRestaurantsPermError] = useState(false);

  const [restaurantSearch, setRestaurantSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<RestaurantRegistrationStatus | 'all'>('all');
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string | null>(null);

  // Selected restaurant menu snapshot state
  const [menuSnapshot, setMenuSnapshot] = useState<RestaurantMenuSnapshot | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [menuPermError, setMenuPermError] = useState(false);

  const [activeTab, setActiveTab] = useState<MenuTabId>('categories');
  const [relationsItemId, setRelationsItemId] = useState<string | null>(null);

  // Stale-request token to prevent slow responses from previous restaurant overwriting current one
  const loadSeqRef = useRef(0);

  const loadRestaurants = useCallback(async () => {
    if (!canManageRestaurants) {
      setRestaurants([]);
      setRestaurantsLoading(false);
      return;
    }

    setRestaurantsLoading(true);
    setRestaurantsError(null);
    setRestaurantsPermError(false);
    try {
      const res = await restaurantMenuService.listRestaurants();
      setRestaurants(res.data);
    } catch (err) {
      setRestaurantsError(err instanceof Error ? err.message : t.common.errorDescription);
      setRestaurantsPermError(
        err instanceof SupabaseIntegrationError ? err.isPermissionError : false,
      );
    } finally {
      setRestaurantsLoading(false);
    }
  }, [canManageRestaurants, t.common.errorDescription]);

  useEffect(() => {
    void loadRestaurants();
  }, [loadRestaurants]);

  const loadMenuForRestaurant = useCallback(
    async (restaurantId: string) => {
      const seq = ++loadSeqRef.current;
      setMenuLoading(true);
      setMenuError(null);
      setMenuPermError(false);
      try {
        const res = await restaurantMenuService.loadMenuSnapshot(restaurantId);
        // Ignore stale response if user switched restaurants mid-flight
        if (seq !== loadSeqRef.current) return;
        setMenuSnapshot(res.data);
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        setMenuError(err instanceof Error ? err.message : t.restaurantMenu.common.loadError);
        setMenuPermError(
          err instanceof SupabaseIntegrationError ? err.isPermissionError : false,
        );
      } finally {
        if (seq === loadSeqRef.current) {
          setMenuLoading(false);
        }
      }
    },
    [t.restaurantMenu.common.loadError],
  );

  const handleSelectRestaurant = (restaurantId: string) => {
    if (restaurantId === selectedRestaurantId) return;
    // Completely isolate state across restaurant switches
    loadSeqRef.current += 1;
    setSelectedRestaurantId(restaurantId);
    setMenuSnapshot(null);
    setMenuError(null);
    setMenuPermError(false);
    setRelationsItemId(null);
    setActiveTab('categories');
    void loadMenuForRestaurant(restaurantId);
  };

  const handleClearRestaurant = () => {
    loadSeqRef.current += 1;
    setSelectedRestaurantId(null);
    setMenuSnapshot(null);
    setMenuError(null);
    setMenuPermError(false);
    setRelationsItemId(null);
  };

  const reloadCurrentMenu = useCallback(async () => {
    if (!selectedRestaurantId) return;
    await loadMenuForRestaurant(selectedRestaurantId);
  }, [loadMenuForRestaurant, selectedRestaurantId]);

  const filteredRestaurants = useMemo(() => {
    const q = restaurantSearch.trim().toLowerCase();
    return restaurants.filter((r) => {
      if (statusFilter !== 'all' && r.registrationStatus !== statusFilter) return false;
      if (q && !r.restaurantName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [restaurantSearch, restaurants, statusFilter]);

  const selectedRestaurant = useMemo(
    () => restaurants.find((r) => r.id === selectedRestaurantId) ?? null,
    [restaurants, selectedRestaurantId],
  );

  // Only expose snapshot when it matches the currently selected restaurantId
  const activeSnapshot =
    menuSnapshot && menuSnapshot.restaurantId === selectedRestaurantId ? menuSnapshot : null;

  const relationsItem: RestaurantMenuItem | null = useMemo(() => {
    if (!activeSnapshot || !relationsItemId) return null;
    return activeSnapshot.items.find((i) => i.id === relationsItemId) ?? null;
  }, [activeSnapshot, relationsItemId]);

  if (!canManageRestaurants) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-red-300/60 bg-white px-6 py-12 text-center dark:border-red-900/60 dark:bg-slate-900">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-[#F5E9C6]">
          {t.restaurantMenu.accessDeniedTitle}
        </h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          {t.restaurantMenu.accessDeniedDesc}
        </p>
        <p className="mt-3 inline-block rounded-md bg-slate-100 px-3 py-1 font-mono text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          restaurants.manage
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">
            {t.restaurantMenu.title}
          </h2>
          <p className="max-w-3xl text-sm text-slate-500 dark:text-slate-400">
            {t.restaurantMenu.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void loadRestaurants();
            if (selectedRestaurantId) void reloadCurrentMenu();
          }}
          className={menuSecondaryBtnClass}
        >
          <RefreshCw
            className={`h-4 w-4 ${restaurantsLoading || menuLoading ? 'animate-spin' : ''}`}
          />
          <span>{t.common.refresh}</span>
        </button>
      </div>

      {/* Scope & Storage Notices */}
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        <div className="flex items-start gap-2.5 rounded-xl border border-[#b89024]/30 bg-[#fbf6e6]/70 px-4 py-3 text-xs text-[#61480a] dark:border-[#D4AF37]/25 dark:bg-[#1a1509] dark:text-[#E2C15A]">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{t.restaurantMenu.phaseScopeNote}</span>
        </div>
        <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-300">
          <ImageIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#9f7b16] dark:text-[#D4AF37]" />
          <span>{t.restaurantMenu.storageNotice}</span>
        </div>
      </div>

      {/* Restaurant Picker OR Active Restaurant Header */}
      {!selectedRestaurant ? (
        <section className="space-y-4">
          <div className="rounded-xl border border-[#b89024]/30 bg-white p-4 dark:border-[#D4AF37]/25 dark:bg-slate-900">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
                  {t.restaurantMenu.selectRestaurantTitle}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.restaurantMenu.selectRestaurantHint}
                </p>
              </div>
              <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 tabular-nums dark:bg-slate-800 dark:text-slate-300">
                {formatNumber(filteredRestaurants.length, language)}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-[#9f7b16] start-3 dark:text-[#D4AF37]" />
                <input
                  type="search"
                  value={restaurantSearch}
                  onChange={(e) => setRestaurantSearch(e.target.value)}
                  placeholder={t.restaurantMenu.searchRestaurantsPlaceholder}
                  className={`${menuInputClass} ps-9`}
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as RestaurantRegistrationStatus | 'all')
                }
                className={menuInputClass}
              >
                <option value="all">{t.common.all}</option>
                {ALL_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {t.statuses.restaurant[st]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <DataStateWrapper
            loading={restaurantsLoading}
            error={restaurantsError}
            isPermissionError={restaurantsPermError}
            isEmpty={filteredRestaurants.length === 0}
            onRetry={() => void loadRestaurants()}
            onResetFilters={() => {
              setRestaurantSearch('');
              setStatusFilter('all');
            }}
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filteredRestaurants.map((rest) => (
                <button
                  key={rest.id}
                  type="button"
                  onClick={() => handleSelectRestaurant(rest.id)}
                  className="flex flex-col items-start gap-2.5 rounded-xl border border-[#b89024]/30 bg-white p-4 text-start transition-colors hover:border-[#D4AF37] hover:bg-[#fbf6e6]/50 dark:border-[#D4AF37]/25 dark:bg-slate-900 dark:hover:border-[#D4AF37]/70 dark:hover:bg-[#1a1509]/50"
                >
                  <div className="flex w-full items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#b89024]/25 bg-[#08080B] text-[#E2C15A]">
                        <Store className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="truncate text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
                          {rest.restaurantName}
                        </h4>
                        {rest.legalName && (
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {rest.legalName}
                          </p>
                        )}
                      </div>
                    </div>
                    <StatusTag
                      label={t.statuses.restaurant[rest.registrationStatus]}
                      tone={getRestaurantStatusTone(rest.registrationStatus)}
                    />
                  </div>
                </button>
              ))}
            </div>
          </DataStateWrapper>
        </section>
      ) : (
        <section className="space-y-4">
          {/* Active Restaurant Context Header */}
          <div className="flex flex-col gap-3 rounded-xl border border-[#D4AF37]/45 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#D4AF37]/35 dark:bg-slate-900">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#D4AF37]/60 bg-[#08080B] text-[#E2C15A]">
                <Store className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-[#9f7b16] dark:text-[#D4AF37]">
                  {t.restaurantMenu.selectedRestaurantLabel}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate text-base font-bold text-slate-900 dark:text-[#F5E9C6]">
                    {selectedRestaurant.restaurantName}
                  </h3>
                  <StatusTag
                    label={t.statuses.restaurant[selectedRestaurant.registrationStatus]}
                    tone={getRestaurantStatusTone(selectedRestaurant.registrationStatus)}
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleClearRestaurant}
              className={menuSecondaryBtnClass}
            >
              {t.restaurantMenu.changeRestaurant}
            </button>
          </div>

          {/* Menu Summary Counts & Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-[#b89024]/25 pb-3 dark:border-[#D4AF37]/20">
            {(
              [
                {
                  id: 'categories' as MenuTabId,
                  icon: FolderOpen,
                  label: t.restaurantMenu.tabs.categories,
                  count: activeSnapshot?.categories.filter((c) => !c.archivedAt).length ?? 0,
                },
                {
                  id: 'items' as MenuTabId,
                  icon: UtensilsCrossed,
                  label: t.restaurantMenu.tabs.items,
                  count: activeSnapshot?.items.filter((i) => !i.archivedAt).length ?? 0,
                },
                {
                  id: 'modifiers' as MenuTabId,
                  icon: ListChecks,
                  label: t.restaurantMenu.tabs.modifiers,
                  count: activeSnapshot?.modifierGroups.filter((g) => !g.archivedAt).length ?? 0,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#D4AF37] font-semibold text-[#070709] shadow-sm'
                      : 'border border-[#b89024]/30 bg-white text-slate-700 hover:bg-[#D4AF37]/10 dark:border-[#D4AF37]/25 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-[#D4AF37]/12'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{tab.label}</span>
                  {activeSnapshot && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                        isActive
                          ? 'bg-[#070709]/15 text-[#070709]'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {formatNumber(tab.count, language)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <DataStateWrapper
            loading={menuLoading && !activeSnapshot}
            error={menuError}
            isPermissionError={menuPermError}
            isEmpty={false}
            onRetry={() => void reloadCurrentMenu()}
          >
            {activeSnapshot && (
              <>
                {activeTab === 'categories' && (
                  <CategoriesTab
                    key={`cat-${selectedRestaurant.id}`}
                    restaurantId={selectedRestaurant.id}
                    categories={activeSnapshot.categories}
                    items={activeSnapshot.items}
                    onReloadMenu={reloadCurrentMenu}
                  />
                )}
                {activeTab === 'items' && (
                  <ItemsTab
                    key={`items-${selectedRestaurant.id}`}
                    restaurantId={selectedRestaurant.id}
                    categories={activeSnapshot.categories}
                    items={activeSnapshot.items}
                    sizes={activeSnapshot.sizes}
                    links={activeSnapshot.itemModifierLinks}
                    onReloadMenu={reloadCurrentMenu}
                    onOpenRelations={(item) => setRelationsItemId(item.id)}
                  />
                )}
                {activeTab === 'modifiers' && (
                  <ModifiersTab
                    key={`mod-${selectedRestaurant.id}`}
                    restaurantId={selectedRestaurant.id}
                    groups={activeSnapshot.modifierGroups}
                    options={activeSnapshot.modifierOptions}
                    links={activeSnapshot.itemModifierLinks}
                    onReloadMenu={reloadCurrentMenu}
                  />
                )}
              </>
            )}
          </DataStateWrapper>

          {activeSnapshot && (
            <ItemRelationsDrawer
              restaurantId={selectedRestaurant.id}
              item={relationsItem}
              sizes={activeSnapshot.sizes}
              modifierGroups={activeSnapshot.modifierGroups}
              links={activeSnapshot.itemModifierLinks}
              onClose={() => setRelationsItemId(null)}
              onReloadMenu={reloadCurrentMenu}
            />
          )}
        </section>
      )}
    </div>
  );
}
