/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { AppSplashScreen } from '@/src/components/AppSplashScreen';
import { QREZA_MIN_SPLASH_DURATION_MS } from '@/src/constants/branding';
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
import { InstaPaySettingsPage } from '@/src/pages/InstaPaySettingsPage';
import { LoginPage } from '@/src/pages/LoginPage';
import { QrRecoveryPage } from '@/src/pages/QrRecoveryPage';
import { RestaurantMenuPage } from '@/src/pages/RestaurantMenuPage';
import { RestaurantRecordsPage } from '@/src/pages/RestaurantRecordsPage';
import { RestaurantRequestsPage } from '@/src/pages/RestaurantRequestsPage';
import { RestaurantSubscriptionsPage } from '@/src/pages/RestaurantSubscriptionsPage';
import { RestaurantTablesPage } from '@/src/pages/RestaurantTablesPage';
import { ServicesPage } from '@/src/pages/ServicesPage';
import { SettingsPage } from '@/src/pages/SettingsPage';
import { SubscriptionPaymentsPage } from '@/src/pages/SubscriptionPaymentsPage';
import { UsersPage } from '@/src/pages/UsersPage';
import { VisitorProtectionPage } from '@/src/pages/VisitorProtectionPage';
import type { NavSectionId } from '@/src/types';

function AdminAppShell() {
  const { language, t } = useLanguage();
  const {
    authState,
    authError,
    currentAdmin,
    initialCheckCompleted,
    refreshAdminSession,
    signOut,
    hasPermission,
  } = useCurrentAdmin();
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [minSplashElapsed, setMinSplashElapsed] = useState(false);

  // Enforce a full 3-second minimum startup Splash duration.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setMinSplashElapsed(true);
    }, QREZA_MIN_SPLASH_DURATION_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);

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
    if (
      (section === 'restaurant-subscriptions' ||
        section === 'subscription-payments' ||
        section === 'subscription-payment-settings') &&
      !hasPermission('subscriptions.manage')
    ) {
      setActiveSection('dashboard');
      return;
    }
    if (section === 'qr-recovery' && !hasPermission('cards.manage')) {
      setActiveSection('dashboard');
      return;
    }
    setActiveSection(section);
  };

  const isSessionPending = authState === 'checking' || authState === 'authenticated';

  // Keep branded Splash visible until BOTH minimum 3 seconds AND initial session check finish.
  if (!minSplashElapsed || !initialCheckCompleted || isSessionPending) {
    return <AppSplashScreen mode="loading" />;
  }

  // Never show Login form or protected admin data when Supabase configuration is missing.
  if (authState === 'misconfigured') {
    return <AppSplashScreen mode="misconfigured" errorMessage={authError} />;
  }

  // Preserve stored session safely on offline/network verification failures with explicit retry.
  if (authState === 'error') {
    return (
      <AppSplashScreen
        mode="error"
        errorMessage={authError}
        onRetry={refreshAdminSession}
        onSignOut={signOut}
      />
    );
  }

  if (authState !== 'active_admin' || !currentAdmin?.isActive) {
    return <LoginPage />;
  }

  const renderSection = () => {
    switch (activeSection) {
      case 'dashboard':
        return <DashboardPage onNavigate={handleSelectSection} />;
      case 'cards':
        return <CardsPage />;
      case 'qr-recovery':
        if (!hasPermission('cards.manage')) {
          return (
            <div className="mx-auto max-w-2xl rounded-xl border border-red-300/60 bg-white px-6 py-12 text-center dark:border-red-900/60 dark:bg-slate-900">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
                <Lock className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-[#F5E9C6]">
                {t.qrRecovery.accessDeniedTitle}
              </h2>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                {t.qrRecovery.accessDeniedDesc}
              </p>
            </div>
          );
        }
        return <QrRecoveryPage />;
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
      case 'restaurant-subscriptions':
      case 'subscription-payments':
      case 'subscription-payment-settings':
        if (!hasPermission('subscriptions.manage')) {
          return (
            <div className="mx-auto max-w-2xl rounded-xl border border-red-300/60 bg-white px-6 py-12 text-center dark:border-red-900/60 dark:bg-slate-900">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
                <Lock className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-[#F5E9C6]">
                {language === 'ar'
                  ? 'صلاحية subscriptions.manage مطلوبة'
                  : 'subscriptions.manage Permission Required'}
              </h2>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                {language === 'ar'
                  ? 'إدارة اشتراكات المطاعم ومدفوعاتها وإعدادات InstaPay مفصولة أمنيًا عن إدارة المطاعم؛ امتلاك restaurants.manage لا يكفي للوصول إلى هذا القسم.'
                  : 'Subscription management, payments, and InstaPay settings are strictly separated from restaurant management; holding restaurants.manage alone does not grant access.'}
              </p>
            </div>
          );
        }
        if (activeSection === 'subscription-payments') {
          return <SubscriptionPaymentsPage />;
        }
        if (activeSection === 'subscription-payment-settings') {
          return <InstaPaySettingsPage />;
        }
        return <RestaurantSubscriptionsPage />;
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
