import { useState } from 'react';
import { PanelLeftClose, PanelLeftOpen, QrCode, Search, X } from 'lucide-react';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { NAV_ITEMS } from '@/src/navigation/navConfig';
import type { NavSectionId } from '@/src/types';
import { cn } from '@/src/utils/cn';

interface SidebarProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const { language, dir, t } = useLanguage();
  const [mobileFilter, setMobileFilter] = useState('');

  const handleSelect = (id: NavSectionId) => {
    onSelectSection(id);
    setMobileFilter('');
    onCloseMobile();
  };

  const renderNavList = (isCollapsed: boolean, filterQuery = '') => {
    const q = filterQuery.trim().toLowerCase();
    const visibleItems = q
      ? NAV_ITEMS.filter((item) => {
          const label = t.nav[item.translationKey].toLowerCase();
          return label.includes(q) || item.id.toLowerCase().includes(q);
        })
      : NAV_ITEMS;

    return (
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Main navigation">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const label = t.nav[item.translationKey];
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              title={isCollapsed ? label : undefined}
              className={cn(
                'flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]/70',
                isCollapsed && 'justify-center px-2',
                isActive
                  ? 'bg-[#D4AF37] text-[#070709] font-semibold shadow-sm'
                  : 'text-slate-700 hover:bg-[#D4AF37]/10 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#D4AF37]/12 dark:hover:text-[#F5E9C6]',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!isCollapsed && <span className="truncate">{label}</span>}
            </button>
          );
        })}
      </nav>
    );
  };

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:flex lg:flex-col lg:shrink-0 border-[#b89024]/30 bg-white transition-all duration-150 print:hidden dark:border-[#D4AF37]/25 dark:bg-slate-900',
          dir === 'rtl' ? 'border-l' : 'border-r',
          collapsed ? 'lg:w-[76px]' : 'lg:w-[264px]',
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#b89024]/25 px-4 dark:border-[#D4AF37]/22">
          <div className={cn('flex min-w-0 items-center gap-2.5', collapsed && 'w-full justify-center')}>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#D4AF37]/60 bg-[#08080B] text-[#E2C15A] shadow-sm">
              <QrCode className="h-5 w-5" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-base font-bold tracking-tight text-slate-900 dark:text-[#F5E9C6]">
                    {t.brand.name}
                  </span>
                  {language === 'ar' && (
                    <span className="text-xs font-medium text-[#9f7b16] dark:text-[#D4AF37]">
                      · {t.brand.nameAr}
                    </span>
                  )}
                </div>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {t.brand.consoleLabel}
                </p>
              </div>
            )}
          </div>
        </div>

        {renderNavList(collapsed)}

        <div className="border-t border-[#b89024]/25 p-3 dark:border-[#D4AF37]/22">
          <button
            type="button"
            onClick={onToggleCollapse}
            className={cn(
              'flex min-h-[40px] w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-[#D4AF37]/10 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#D4AF37]/12 dark:hover:text-[#F5E9C6]',
              collapsed && 'justify-center px-2',
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4 shrink-0" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4 shrink-0" />
                <span>{t.nav.collapseSidebar}</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-slate-950/75 backdrop-blur-[2px] print:hidden lg:hidden"
          onClick={onCloseMobile}
        >
          <aside
            className={cn(
              'flex h-full w-[min(86vw,18.5rem)] flex-col bg-white shadow-xl dark:bg-slate-900',
              dir === 'rtl'
                ? 'border-l border-[#b89024]/30 dark:border-[#D4AF37]/25'
                : 'border-r border-[#b89024]/30 dark:border-[#D4AF37]/25',
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-16 items-center justify-between border-b border-[#b89024]/25 px-4 dark:border-[#D4AF37]/22">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#D4AF37]/60 bg-[#08080B] text-[#E2C15A]">
                  <QrCode className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <span className="block truncate text-base font-bold text-slate-900 dark:text-[#F5E9C6]">
                    {t.brand.name}
                  </span>
                  <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {t.brand.tagline}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-[#D4AF37]/10 dark:text-slate-400 dark:hover:bg-[#D4AF37]/15"
                aria-label="Close navigation"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="border-b border-[#b89024]/20 px-3 py-2.5 dark:border-[#D4AF37]/18">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-[#9f7b16] dark:text-[#D4AF37]/80 start-3" />
                <input
                  type="search"
                  value={mobileFilter}
                  onChange={(e) => setMobileFilter(e.target.value)}
                  placeholder={t.common.search}
                  className="min-h-[40px] w-full rounded-lg border border-[#b89024]/30 bg-slate-50 py-1.5 ps-9 pe-3 text-xs text-slate-900 focus:border-[#D4AF37] focus:bg-white focus:outline-none dark:border-[#D4AF37]/25 dark:bg-slate-800/80 dark:text-slate-100"
                />
              </div>
            </div>

            {renderNavList(false, mobileFilter)}
          </aside>
        </div>
      )}
    </>
  );
}
