/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { CurrentAdminProvider } from '@/src/hooks/useCurrentAdmin';
import { ToastProvider, useToast } from '@/src/hooks/useToast';
import { LanguageProvider, useLanguage } from '@/src/i18n/LanguageContext';
import { AdminLayout } from '@/src/layout/AdminLayout';
import { ActivationsPage } from '@/src/pages/ActivationsPage';
import { AdminManagementPage } from '@/src/pages/AdminManagementPage';
import { AuditLogsPage } from '@/src/pages/AuditLogsPage';
import { CardsPage } from '@/src/pages/CardsPage';
import { DashboardPage } from '@/src/pages/DashboardPage';
import { ServicesPage } from '@/src/pages/ServicesPage';
import { SettingsPage } from '@/src/pages/SettingsPage';
import { UsersPage } from '@/src/pages/UsersPage';
import { VisitorAlertsPage } from '@/src/pages/VisitorAlertsPage';
import { VisitorProtectionPage } from '@/src/pages/VisitorProtectionPage';
import { resetAllDemoStores } from '@/src/services';
import type { NavSectionId, ViewLoadMode } from '@/src/types';

function AdminAppShell() {
  const { t } = useLanguage();
  const { pushToast } = useToast();
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [loadMode, setLoadMode] = useState<ViewLoadMode>('ready');
  const [resetKey, setResetKey] = useState(0);

  const handleResetDemo = () => {
    resetAllDemoStores();
    setLoadMode('ready');
    setResetKey((k) => k + 1);
    pushToast({
      variant: 'info',
      title: `${t.common.demoToastPrefix} ${t.demoBanner.resetState}`,
      description: t.common.demoToastNotSaved,
    });
  };

  const renderSection = () => {
    switch (activeSection) {
      case 'dashboard':
        return (
          <DashboardPage
            loadMode={loadMode}
            resetKey={resetKey}
            onNavigate={setActiveSection}
          />
        );
      case 'cards':
        return <CardsPage loadMode={loadMode} resetKey={resetKey} />;
      case 'users':
        return <UsersPage loadMode={loadMode} resetKey={resetKey} />;
      case 'services':
        return <ServicesPage loadMode={loadMode} resetKey={resetKey} />;
      case 'activations':
        return <ActivationsPage loadMode={loadMode} resetKey={resetKey} />;
      case 'visitor-protection':
        return <VisitorProtectionPage loadMode={loadMode} resetKey={resetKey} />;
      case 'alerts':
        return <VisitorAlertsPage loadMode={loadMode} resetKey={resetKey} />;
      case 'audit-logs':
        return <AuditLogsPage loadMode={loadMode} resetKey={resetKey} />;
      case 'admin-management':
        return <AdminManagementPage loadMode={loadMode} resetKey={resetKey} />;
      case 'settings':
        return <SettingsPage loadMode={loadMode} resetKey={resetKey} />;
    }
  };

  return (
    <AdminLayout
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      loadMode={loadMode}
      onChangeLoadMode={setLoadMode}
      onResetDemo={handleResetDemo}
    >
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
