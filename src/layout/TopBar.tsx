import { useEffect, useMemo, useState } from 'react';
import { Bell, Globe, LogOut, Menu, Moon, Search, Sun, UserCheck } from 'lucide-react';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import type { ThemeMode } from '@/src/hooks/useTheme';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { getFlatNavLeaves } from '@/src/navigation/navConfig';
import { alertsService } from '@/src/services';
import type { NavSectionId, VisitorAlert } from '@/src/types';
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
  const { authState, currentAdmin, signOut, hasPermission } = useCurrentAdmin();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [recentAlerts, setRecentAlerts] = useState<VisitorAlert[]>([]);

  const navLeaves = useMemo(() => getFlatNavLeaves(), []);
  const activeNav = navLeaves.find((i) => i.id === activeSection) ?? navLeaves[0];
  const activeTitle = activeNav.parentTranslationKey
    ? `${t.nav[activeNav.parentTranslationKey]} · ${t.nav[activeNav.translationKey]}`
    : t.nav[activeNav.translationKey];
  const canViewAlerts = authState === 'active_admin' && hasPermission('alerts.manage');

  useEffect(() => {
    if (!canViewAlerts) {
      setRecentAlerts([]);
      return;
    }

    let cancelled = false;
    alertsService
      .listAlerts()
      .then((res) => {
        if (!cancelled) setRecentAlerts(res.data);
      })
      .catch(() => {
        if (!cancelled) setRecentAlerts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSection, canViewAlerts]);

  const unreadAlertsCount = recentAlerts.filter((a) => a.status === 'unread').length;

  const quickNavResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return navLeaves
      .filter((item) => {
        if (item.requiredPermission && !hasPermission(item.requiredPermission)) {
          return false;
        }
        const label = t.nav[item.translationKey].toLowerCase();
        const parentLabel = item.parentTranslationKey
          ? t.nav[item.parentTranslationKey].toLowerCase()
          : '';
        return label.includes(q) || parentLabel.includes(q) || item.id.toLowerCase().includes(q);
      })
      .map((item) => ({
        id: item.id,
        label: item.parentTranslationKey
          ? `${t.nav[item.parentTranslationKey]} · ${t.nav[item.translationKey]}`
          : t.nav[item.translationKey],
      }));
  }, [hasPermission, navLeaves, searchQuery, t.nav]);

  const closeMenus = () => {
    setNotifOpen(false);
    setProfileOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-[#b89024]/30 bg-white/95 px-3 backdrop-blur print:hidden sm:gap-4 sm:px-6 dark:border-[#D4AF37]/25 dark:bg-slate-900/95">
      <div className="gold-hairline-top pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-80" aria-hidden="true" />
      {(notifOpen || profileOpen) && (
        <div
          className="fixed inset-0 z-40"
          aria-hidden="true"
          onClick={closeMenus}
        />
      )}

      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#b89024]/30 text-slate-700 hover:border-[#D4AF37]/60 hover:bg-[#D4AF37]/10 lg:hidden dark:border-[#D4AF37]/25 dark:text-[#E2C15A] dark:hover:bg-[#D4AF37]/12"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold text-slate-900 sm:text-lg dark:text-[#F5E9C6]">
            {activeTitle}
          </h1>
        </div>
      </div>

      {/* Quick Section Navigator */}
      <div className="relative hidden max-w-md flex-1 md:block">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-[#9f7b16] dark:text-[#D4AF37]/80 start-3"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => window.setTimeout(() => setSearchFocused(false), 160)}
            placeholder={t.topBar.globalSearchPlaceholder}
            className="w-full rounded-lg border border-[#b89024]/30 bg-slate-50 py-2 ps-9 pe-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#D4AF37] focus:bg-white focus:outline-none dark:border-[#D4AF37]/25 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:bg-slate-800"
          />
        </div>

        {searchFocused && searchQuery.trim().length > 0 && (
          <div className="absolute top-full z-50 mt-1.5 w-full rounded-xl border border-[#b89024]/35 bg-white p-1.5 shadow-xl dark:border-[#D4AF37]/30 dark:bg-slate-900">
            {quickNavResults.length === 0 ? (
              <p className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                {t.topBar.searchNoResults}
              </p>
            ) : (
              quickNavResults.map((hit) => (
                <button
                  key={hit.id}
                  type="button"
                  onMouseDown={() => {
                    onSelectSection(hit.id);
                    setSearchQuery('');
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-start text-xs hover:bg-[#D4AF37]/10 dark:hover:bg-[#D4AF37]/12"
                >
                  <span className="font-medium text-slate-900 dark:text-slate-100">{hit.label}</span>
                  <span className="font-mono text-[11px] text-[#9f7b16] dark:text-[#D4AF37]">{hit.id}</span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="relative z-50 flex shrink-0 items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={toggleLanguage}
          className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[#b89024]/30 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-[#D4AF37]/60 hover:bg-[#D4AF37]/10 whitespace-nowrap sm:h-9 dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-[#D4AF37]/55 dark:hover:bg-[#D4AF37]/12"
        >
          <Globe className="h-3.5 w-3.5 shrink-0 text-[#9f7b16] dark:text-[#D4AF37]" />
          <span className="hidden xs:inline sm:inline">{t.topBar.switchLanguage}</span>
          <span className="xs:hidden sm:hidden">{language === 'ar' ? 'EN' : 'ع'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={t.topBar.toggleTheme}
          aria-label={t.topBar.toggleTheme}
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#b89024]/30 bg-white text-slate-700 transition-colors hover:border-[#D4AF37]/60 hover:bg-[#D4AF37]/10 sm:h-9 sm:w-9 dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-[#E2C15A] dark:hover:border-[#D4AF37]/55 dark:hover:bg-[#D4AF37]/12"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        {/* Live Visitor Alerts Popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((prev) => !prev);
              setProfileOpen(false);
            }}
            aria-label={t.topBar.notifications}
            className="relative inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#b89024]/30 bg-white text-slate-700 transition-colors hover:border-[#D4AF37]/60 hover:bg-[#D4AF37]/10 sm:h-9 sm:w-9 dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-[#E2C15A] dark:hover:border-[#D4AF37]/55 dark:hover:bg-[#D4AF37]/12"
          >
            <Bell className="h-4 w-4" />
            {unreadAlertsCount > 0 && (
              <span className="absolute -top-1 -end-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#D4AF37] px-1 text-[10px] font-bold text-[#070709] tabular-nums">
                {unreadAlertsCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="fixed inset-x-3 top-[4.25rem] z-50 rounded-xl border border-[#b89024]/35 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:mt-2 sm:w-80 dark:border-[#D4AF37]/30 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-[#b89024]/25 px-4 py-3 dark:border-[#D4AF37]/20">
                <span className="text-xs font-semibold text-slate-900 dark:text-[#F5E9C6]">
                  {t.topBar.notifications}
                </span>
                <span className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {unreadAlertsCount} {t.topBar.unreadCount}
                </span>
              </div>
              <div className="max-h-64 divide-y divide-[#b89024]/15 overflow-y-auto dark:divide-[#D4AF37]/15">
                {recentAlerts.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-slate-500">{t.common.emptyTitle}</p>
                ) : (
                  recentAlerts.slice(0, 4).map((alert) => (
                    <button
                      key={alert.id}
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onSelectSection('alerts');
                      }}
                      className="block w-full px-4 py-2.5 text-start transition-colors hover:bg-[#D4AF37]/8 dark:hover:bg-[#D4AF37]/10"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-medium text-[#9f7b16] dark:text-[#E2C15A]">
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
                  ))
                )}
              </div>
              <div className="border-t border-[#b89024]/25 p-2 dark:border-[#D4AF37]/20">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen(false);
                    onSelectSection('alerts');
                  }}
                  className="min-h-[40px] w-full rounded-lg py-1.5 text-center text-xs font-medium text-[#9f7b16] hover:bg-[#D4AF37]/10 sm:min-h-0 dark:text-[#E2C15A] dark:hover:bg-[#D4AF37]/12"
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
            aria-label={currentAdmin?.fullName ?? 'Admin'}
            className="flex h-11 min-w-[44px] items-center justify-center gap-2 rounded-lg border border-[#b89024]/30 bg-white px-2.5 text-xs font-medium text-slate-800 transition-colors hover:border-[#D4AF37]/60 hover:bg-[#D4AF37]/10 sm:h-9 sm:min-w-0 dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-[#D4AF37]/55 dark:hover:bg-[#D4AF37]/12"
          >
            <UserCheck className="h-4 w-4 shrink-0 text-[#9f7b16] dark:text-[#D4AF37]" />
            <span className="hidden max-w-[140px] truncate sm:inline">
              {currentAdmin?.fullName ?? 'Admin'}
            </span>
          </button>

          {profileOpen && currentAdmin && (
            <div className="fixed inset-x-3 top-[4.25rem] z-50 rounded-xl border border-[#b89024]/35 bg-white p-3.5 shadow-xl sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:mt-2 sm:w-64 sm:p-3 dark:border-[#D4AF37]/30 dark:bg-slate-900">
              <div className="border-b border-[#b89024]/20 pb-2.5 dark:border-[#D4AF37]/20">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-[#F5E9C6]">
                  {currentAdmin.fullName}
                </p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {currentAdmin.email}
                </p>
              </div>
              <div className="mt-2.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                  <span>{t.topBar.adminRoleLabel}:</span>
                  <span className="font-mono font-semibold text-[#9f7b16] dark:text-[#E2C15A]">
                    {currentAdmin.role}
                  </span>
                </div>
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  {t.topBar.connectedBadge}
                </div>
              </div>
              <div className="mt-3 space-y-2 border-t border-[#b89024]/20 pt-2.5 dark:border-[#D4AF37]/20">
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    onSelectSection('admin-management');
                  }}
                  className="min-h-[40px] w-full rounded-lg border border-[#b89024]/25 bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-[#D4AF37]/15 sm:min-h-0 dark:border-[#D4AF37]/20 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-[#D4AF37]/15"
                >
                  {t.nav.adminManagement}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    void signOut();
                  }}
                  className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-red-300/60 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 sm:min-h-0 dark:border-red-900/60 dark:text-red-300 dark:hover:bg-red-950/40"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{t.auth.signOut}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
