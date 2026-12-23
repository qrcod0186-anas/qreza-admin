/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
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
import { RestaurantMenuPage } from '@/src/pages/RestaurantMenuPage';
import { RestaurantRecordsPage } from '@/src/pages/RestaurantRecordsPage';
import { RestaurantRequestsPage } from '@/src/pages/RestaurantRequestsPage';
import { RestaurantTablesPage } from '@/src/pages/RestaurantTablesPage';
import { ServicesPage } from '@/src/pages/ServicesPage';
import { SettingsPage } from '@/src/pages/SettingsPage';
import { UsersPage } from '@/src/pages/UsersPage';
import { VisitorAlertsPage } from '@/src/pages/VisitorAlertsPage';
import { VisitorProtectionPage } from '@/src/pages/VisitorProtectionPage';
import type { NavSectionId } from '@/src/types';

function AdminAppShell() {
  const { t } = useLanguage();
  const { authState, currentAdmin, hasPermission } = useCurrentAdmin();
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');

  useEffect(() => {
    if (authState !== 'active_admin') {
      setActiveSection('dashboard');
    }
  }, [authState]);

  const handleSelectSection = (section: NavSectionId) => {
    if (
      (section === 'restaurant-requests' ||
        section === 'restaurant-records' ||
        section === 'restaurant-menu' ||
        section === 'restaurant-tables') &&
      !hasPermission('restaurants.manage')
    ) {
      setActiveSection('dashboard');
      return;
    }
    setActiveSection(section);
  };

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
      case 'restaurant-requests':
        if (!hasPermission('restaurants.manage')) {
          return (
            <div className="mx-auto max-w-2xl rounded-xl border border-red-300/60 bg-white px-6 py-12 text-center dark:border-red-900/60 dark:bg-slate-900">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
                <Lock className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-[#F5E9C6]">
                {t.restaurants.accessDeniedTitle}
              </h2>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                {t.restaurants.accessDeniedDesc}
              </p>
            </div>
          );
        }
        return <RestaurantRequestsPage />;
      case 'restaurant-records':
        if (!hasPermission('restaurants.manage')) {
          return (
            <div className="mx-auto max-w-2xl rounded-xl border border-red-300/60 bg-white px-6 py-12 text-center dark:border-red-900/60 dark:bg-slate-900">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
                <Lock className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-[#F5E9C6]">
                {t.restaurantRecords.accessDeniedTitle}
              </h2>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                {t.restaurantRecords.accessDeniedDesc}
              </p>
            </div>
          );
        }
        return <RestaurantRecordsPage />;
      case 'restaurant-menu':
        if (!hasPermission('restaurants.manage')) {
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
            </div>
          );
        }
        return <RestaurantMenuPage />;
      case 'restaurant-tables':
        if (!hasPermission('restaurants.manage')) {
          return (
            <div className="mx-auto max-w-2xl rounded-xl border border-red-300/60 bg-white px-6 py-12 text-center dark:border-red-900/60 dark:bg-slate-900">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
                <Lock className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-[#F5E9C6]">
                {t.restaurantTables.accessDeniedTitle}
              </h2>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                {t.restaurantTables.accessDeniedDesc}
              </p>
            </div>
          );
        }
        return <RestaurantTablesPage />;
      case 'settings':
        return <SettingsPage />;
    }
  };

  return (
    <AdminLayout activeSection={activeSection} onSelectSection={handleSelectSection}>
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
