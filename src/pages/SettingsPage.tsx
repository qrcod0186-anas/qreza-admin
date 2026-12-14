import { useEffect, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { DataStateWrapper } from '@/src/components/DataStateWrapper';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { auditLogsService, settingsService } from '@/src/services';
import type { PlatformSettings, ViewLoadMode } from '@/src/types';

interface SettingsPageProps {
  loadMode: ViewLoadMode;
  resetKey: number;
}

type SettingsTab = 'general' | 'services' | 'security' | 'notifications' | 'ui';

export function SettingsPage({ loadMode, resetKey }: SettingsPageProps) {
  const { setLanguage, t } = useLanguage();
  const { pushToast } = useToast();
  const { currentAdmin } = useCurrentAdmin();

  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [draft, setDraft] = useState<PlatformSettings | null>(null);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);

  const { data, loading, error, reload } = useAsyncData(
    () => settingsService.getSettings(),
    [resetKey],
  );

  useEffect(() => {
    if (data) setDraft(structuredClone(data));
  }, [data]);

  const effectiveLoading = loadMode === 'loading' || loading;
  const effectiveError = loadMode === 'error' ? 'SIMULATED_ERROR' : error;

  const executeSave = async () => {
    if (!draft) return;
    await settingsService.updateSettings(draft);
    auditLogsService.appendPreviewLog({
      adminId: currentAdmin.id,
      adminName: currentAdmin.fullName,
      adminRole: currentAdmin.role,
      actionType: 'settings_updated',
      entityType: 'platform_settings',
      entityLabel: activeTab,
      summaryAr: `تحديث إعدادات قسم (${activeTab}) في المعاينة المحلية.`,
      summaryEn: `Updated (${activeTab}) settings in local preview.`,
      metadata: { section: activeTab },
    });
    await reload();
    pushToast({
      variant: 'success',
      title: `${t.common.demoToastPrefix} ${t.settings.title}`,
      description: t.common.demoToastNotSaved,
    });
  };

  const handleReset = () => {
    const reset = settingsService.resetDemo();
    setDraft(reset);
    pushToast({
      variant: 'info',
      title: `${t.common.demoToastPrefix} ${t.settings.resetDefaults}`,
      description: t.common.demoToastNotSaved,
    });
  };

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'general', label: t.settings.tabs.general },
    { id: 'services', label: t.settings.tabs.services },
    { id: 'security', label: t.settings.tabs.security },
    { id: 'notifications', label: t.settings.tabs.notifications },
    { id: 'ui', label: t.settings.tabs.ui },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">{t.settings.title}</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.settings.subtitle}</p>
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <DataStateWrapper
        loading={effectiveLoading}
        error={effectiveError}
        isEmpty={!draft}
        onRetry={reload}
      >
        {draft && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs dark:border-slate-800 dark:bg-slate-900">
            {activeTab === 'general' && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    {t.settings.platformNameAr}
                  </label>
                  <input
                    type="text"
                    value={draft.general.platformNameAr}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        general: { ...draft.general, platformNameAr: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    {t.settings.platformNameEn}
                  </label>
                  <input
                    type="text"
                    value={draft.general.platformNameEn}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        general: { ...draft.general, platformNameEn: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    {t.settings.supportEmail}
                  </label>
                  <input
                    type="email"
                    value={draft.general.supportEmail}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        general: { ...draft.general, supportEmail: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    {t.settings.defaultLanguage}
                  </label>
                  <select
                    value={draft.general.defaultLanguage}
                    onChange={(e) => {
                      const lang = e.target.value as 'ar' | 'en';
                      setDraft({
                        ...draft,
                        general: { ...draft.general, defaultLanguage: lang },
                      });
                      setLanguage(lang);
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="ar">العربية (RTL)</option>
                    <option value="en">English (LTR)</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 sm:col-span-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={draft.general.maintenanceNoticeEnabled}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        general: {
                          ...draft.general,
                          maintenanceNoticeEnabled: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>{t.settings.maintenanceNotice}</span>
                </label>
              </div>
            )}

            {activeTab === 'services' && (
              <div className="space-y-4 max-w-xl">
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={draft.services.allowMultiServicePerUser}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        services: {
                          ...draft.services,
                          allowMultiServicePerUser: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>{t.settings.allowMultiService}</span>
                </label>
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={draft.services.requireOwnerPhoneVerification}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        services: {
                          ...draft.services,
                          requireOwnerPhoneVerification: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>{t.settings.requirePhoneVerify}</span>
                </label>
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    {t.settings.maxCardsPerUser}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={draft.services.maxCardsPerUserDefault}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        services: {
                          ...draft.services,
                          maxCardsPerUserDefault: Number(e.target.value) || 1,
                        },
                      })
                    }
                    className="w-40 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>
            )}

            {activeTab === 'security' && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 max-w-2xl">
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    {t.settings.autoSuspendReports}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={draft.security.autoSuspendAfterReports}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        security: {
                          ...draft.security,
                          autoSuspendAfterReports: Number(e.target.value) || 1,
                        },
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    {t.settings.maxScansHourly}
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={draft.security.maxScansPerDeviceHourly}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        security: {
                          ...draft.security,
                          maxScansPerDeviceHourly: Number(e.target.value) || 5,
                        },
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    {t.settings.sessionTimeout}
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={480}
                    value={draft.security.sessionTimeoutMinutes}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        security: {
                          ...draft.security,
                          sessionTimeoutMinutes: Number(e.target.value) || 15,
                        },
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <label className="flex items-center gap-2 sm:col-span-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={draft.security.requireConfirmForSensitiveActions}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        security: {
                          ...draft.security,
                          requireConfirmForSensitiveActions: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>{t.settings.requireConfirmSensitive}</span>
                </label>
              </div>
            )}

            {activeTab === 'notifications' && (
              <div className="space-y-3.5 max-w-xl">
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={draft.notifications.alertOwnerOnSuspiciousScan}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        notifications: {
                          ...draft.notifications,
                          alertOwnerOnSuspiciousScan: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>{t.settings.alertSuspiciousScan}</span>
                </label>
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={draft.notifications.notifyAdminsOnHighRiskReport}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        notifications: {
                          ...draft.notifications,
                          notifyAdminsOnHighRiskReport: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>{t.settings.notifyHighRiskReport}</span>
                </label>
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={draft.notifications.dailySummaryEnabled}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        notifications: {
                          ...draft.notifications,
                          dailySummaryEnabled: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>{t.settings.dailySummary}</span>
                </label>
              </div>
            )}

            {activeTab === 'ui' && (
              <div className="space-y-4 max-w-md">
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={draft.ui.compactTables}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        ui: { ...draft.ui, compactTables: e.target.checked },
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>{t.settings.compactTables}</span>
                </label>
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    {t.settings.defaultPageSize}
                  </label>
                  <select
                    value={draft.ui.defaultPageSize}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        ui: {
                          ...draft.ui,
                          defaultPageSize: Number(e.target.value) as 10 | 25 | 50,
                        },
                      })
                    }
                    className="w-40 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value={10}>10</option>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                  </select>
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.settings.resetDefaults}</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmSaveOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{t.settings.applyPreview}</span>
              </button>
            </div>
          </div>
        )}
      </DataStateWrapper>

      <ConfirmDialog
        open={confirmSaveOpen}
        onClose={() => setConfirmSaveOpen(false)}
        onConfirm={() => void executeSave()}
        title={t.settings.applyPreview}
        description={t.common.demoToastNotSaved}
        danger={false}
      />
    </div>
  );
}
