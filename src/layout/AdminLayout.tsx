import React, { useState } from 'react';
import { AppBackgroundBackdrop } from '@/src/components/AppBackgroundBackdrop';
import { ToastContainer } from '@/src/components/ToastContainer';
import { useTheme } from '@/src/hooks/useTheme';
import type { NavSectionId } from '@/src/types';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

interface AdminLayoutProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  children: React.ReactNode;
}

export function AdminLayout({
  activeSection,
  onSelectSection,
  children,
}: AdminLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="relative flex min-h-screen overflow-x-clip text-slate-900 print:block print:bg-white print:text-slate-900 dark:text-slate-100">
      <AppBackgroundBackdrop variant="admin" />

      <div className="relative z-10 flex min-h-screen w-full min-w-0">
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

          <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-4 px-3 py-4 print:max-w-none print:p-0 sm:space-y-5 sm:p-6">
            {children}
          </main>
        </div>
      </div>

      <ToastContainer />
    </div>
  );
}
