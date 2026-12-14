import { useMemo, useState } from 'react';
import { Bell, Globe, Menu, Moon, Search, Sun, UserCheck } from 'lucide-react';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import type { ThemeMode } from '@/src/hooks/useTheme';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { NAV_ITEMS } from '@/src/navigation/navConfig';
import { alertsService, cardsService, usersService } from '@/src/services';
import type { NavSectionId } from '@/src/types';
import { formatDateTime } from '@/src/utils/formatters';

interface TopBarProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  onOpenMobileMenu: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export function TopBar({
  activeSection,
  onSelectSection,
  onOpenMobileMenu,
  theme,
  onToggleTheme,
}: TopBarProps) {
  const { language, toggleLanguage, t } = useLanguage();
  const { currentAdmin } = useCurrentAdmin();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const activeNav = NAV_ITEMS.find((i) => i.id === activeSection) ?? NAV_ITEMS[0];
  const activeTitle = t.nav[activeNav.translationKey];

  const recentAlerts = alertsService.getSnapshot();
  const unreadAlertsCount = recentAlerts.filter((a) => a.status === 'unread').length;

  const quickSearchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const cardHits = cardsService
      .getSnapshot()
      .filter((c) => c.serialNumber.toLowerCase().includes(q) || (c.batchCode ?? '').toLowerCase().includes(q))
      .slice(0, 3)
      .map((c) => ({
        id: c.id,
        label: c.serialNumber,
        sub: language === 'ar' ? c.serviceNameAr : c.serviceNameEn,
        target: 'cards' as NavSectionId,
      }));
    const userHits = usersService
      .getSnapshot()
      .filter(
        (u) =>
          u.fullName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.phone.toLowerCase().includes(q),
      )
      .slice(0, 3)
      .map((u) => ({
        id: u.id,
        label: u.fullName,
        sub: u.email,
        target: 'users' as NavSectionId,
      }));
    return [...cardHits, ...userHits];
  }, [searchQuery, language]);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
      {/* Zone 1: Menu toggle (mobile) + Page Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 lg:hidden dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold text-slate-900 sm:text-lg dark:text-slate-50">
            {activeTitle}
          </h1>
        </div>
      </div>

      {/* Zone 2: Global Quick Search */}
      <div className="relative hidden max-w-md flex-1 md:block">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 start-3"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => window.setTimeout(() => setSearchFocused(false), 160)}
            placeholder={t.topBar.globalSearchPlaceholder}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 ps-9 pe-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:bg-slate-800"
          />
        </div>

        {searchFocused && searchQuery.trim().length > 0 && (
          <div className="absolute top-full mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
            {quickSearchResults.length === 0 ? (
              <p className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                {t.topBar.searchNoResults}
              </p>
            ) : (
              quickSearchResults.map((hit) => (
                <button
                  key={hit.id}
                  type="button"
                  onMouseDown={() => {
                    onSelectSection(hit.target);
                    setSearchQuery('');
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-start text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <span className="font-medium text-slate-900 dark:text-slate-100">{hit.label}</span>
                  <span className="text-slate-500 dark:text-slate-400">{hit.sub}</span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Zone 3: Language, Theme, Notifications, Admin Profile */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={toggleLanguage}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <Globe className="h-3.5 w-3.5" />
          <span>{t.topBar.switchLanguage}</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={t.topBar.toggleTheme}
          aria-label={t.topBar.toggleTheme}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        {/* Notifications Popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((prev) => !prev);
              setProfileOpen(false);
            }}
            aria-label={t.topBar.notifications}
            className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Bell className="h-4 w-4" />
            {unreadAlertsCount > 0 && (
              <span className="absolute -top-1 -end-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-semibold text-white tabular-nums">
                {unreadAlertsCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute end-0 top-full mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {t.topBar.notifications}
                </span>
                <span className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {unreadAlertsCount} {t.topBar.unreadCount}
                </span>
              </div>
              <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                {recentAlerts.slice(0, 4).map((alert) => (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => {
                      setNotifOpen(false);
                      onSelectSection('alerts');
                    }}
                    className="block w-full px-4 py-2.5 text-start transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                        {alert.cardSerialNumber}
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {formatDateTime(alert.createdAt, language)}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-1 text-xs text-slate-600 dark:text-slate-300">
                      {language === 'ar' ? alert.summaryAr : alert.summaryEn}
                    </p>
                  </button>
                ))}
              </div>
              <div className="border-t border-slate-200 p-2 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen(false);
                    onSelectSection('alerts');
                  }}
                  className="w-full rounded-lg py-1.5 text-center text-xs font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-slate-800"
                >
                  {t.topBar.viewAllAlerts}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Admin Profile Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileOpen((prev) => !prev);
              setNotifOpen(false);
            }}
            className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            <UserCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span className="hidden sm:inline max-w-[120px] truncate">{currentAdmin.fullName}</span>
          </button>

          {profileOpen && (
            <div className="absolute end-0 top-full mt-2 w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              <div className="border-b border-slate-100 pb-2.5 dark:border-slate-800">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {currentAdmin.fullName}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{currentAdmin.email}</p>
              </div>
              <div className="mt-2.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span>{t.topBar.adminRolePreview}:</span>
                  <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                    {currentAdmin.role}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.topBar.backendDisconnected}
                </div>
              </div>
              <div className="mt-3 border-t border-slate-100 pt-2 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    onSelectSection('admin-management');
                  }}
                  className="w-full rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {t.nav.adminManagement}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
