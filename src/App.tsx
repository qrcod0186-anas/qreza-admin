/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { CurrentAdminProvider, useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { ToastProvider } from '@/src/hooks/useToast';
import { LanguageProvider, useLanguage } from '@/src/i18n/LanguageContext';
import { AdminLayout } from '@/src/layout/AdminLayout';
import { ActivationsPage } from '@/src/pages/ActivationsPage';
import { AdminManagementPage } from '@/src/pages/AdminManagementPage';
import { AppUpdatesPage } from '@/src/pages/AppUpdatesPage';
import { AuditLogsPage } from '@/src/pages/AuditLogsPage';
import { CardsPage } from '@/src/pages/CardsPage';
import { DashboardPage } from '@/src/pages/DashboardPage';
import { DeletedAccountsPage } from '@/src/pages/DeletedAccountsPage';
import { LoginPage } from '@/src/pages/LoginPage';
import { ServicesPage } from '@/src/pages/ServicesPage';
import { SettingsPage } from '@/src/pages/SettingsPage';
import { UsersPage } from '@/src/pages/UsersPage';
import { VisitorAlertsPage } from '@/src/pages/VisitorAlertsPage';
import { VisitorProtectionPage } from '@/src/pages/VisitorProtectionPage';
import type { NavSectionId } from '@/src/types';

function AdminAppShell() {
  const { t } = useLanguage();
  const { authState, currentAdmin } = useCurrentAdmin();
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');

  useEffect(() => {
    if (authState !== 'active_admin') {
      setActiveSection('dashboard');
    }
  }, [authState]);

  if (authState === 'checking' || authState === 'authenticated') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-sm text-slate-600 dark:bg-slate-950 dark:text-slate-300">
        {t.auth.verifyingAccess}
      </div>
    );
  }

  if (authState !== 'active_admin' || !currentAdmin?.isActive) {
    return <LoginPage />;
  }

  const renderSection = () => {
    switch (activeSection) {
      case 'dashboard':
        return <DashboardPage onNavigate={setActiveSection} />;
      case 'cards':
        return <CardsPage />;
      case 'users':
        return <UsersPage />;
      case 'deleted-accounts':
        return <DeletedAccountsPage />;
      case 'services':
        return <ServicesPage />;
      case 'activations':
        return <ActivationsPage />;
      case 'visitor-protection':
        return <VisitorProtectionPage />;
      case 'alerts':
        return <VisitorAlertsPage />;
      case 'audit-logs':
        return <AuditLogsPage />;
      case 'admin-management':
        return <AdminManagementPage />;
      case 'app-updates':
        return <AppUpdatesPage />;
      case 'settings':
        return <SettingsPage />;
    }
  };

  return (
    <AdminLayout activeSection={activeSection} onSelectSection={setActiveSection}>
      {renderSection()}
    </AdminLayout>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <CurrentAdminProvider>
        <ToastProvider>
          <AdminAppShell />
        </ToastProvider>
      </CurrentAdminProvider>
    </LanguageProvider>
  );
}
