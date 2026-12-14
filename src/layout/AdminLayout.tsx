import React, { useState } from 'react';
import { DemoNoticeBanner } from '@/src/components/DemoNoticeBanner';
import { ToastContainer } from '@/src/components/ToastContainer';
import { useTheme } from '@/src/hooks/useTheme';
import type { NavSectionId, ViewLoadMode } from '@/src/types';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

interface AdminLayoutProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  loadMode: ViewLoadMode;
  onChangeLoadMode: (mode: ViewLoadMode) => void;
  onResetDemo: () => void;
  children: React.ReactNode;
}

export function AdminLayout({
  activeSection,
  onSelectSection,
  loadMode,
  onChangeLoadMode,
  onResetDemo,
  children,
}: AdminLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={onSelectSection}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeSection={activeSection}
          onSelectSection={onSelectSection}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          theme={theme}
          onToggleTheme={toggleTheme}
        />

        <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-5 p-4 sm:p-6">
          <DemoNoticeBanner
            loadMode={loadMode}
            onChangeLoadMode={onChangeLoadMode}
            onResetDemo={onResetDemo}
          />
          {children}
        </main>
      </div>

      <ToastContainer />
    </div>
  );
}
