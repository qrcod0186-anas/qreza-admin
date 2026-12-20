import { Database, Globe, Info, Moon, Sun } from 'lucide-react';
import { useTheme } from '@/src/hooks/useTheme';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { SETTINGS_FIELD_CATALOG } from '@/src/services/settingsService';

export function SettingsPage() {
  const { language, setLanguage, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">{t.settings.title}</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.settings.subtitle}</p>
      </div>

      {/* Explicit Non-Persistence Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/75 p-4 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-100">
        <Database className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
        <div className="space-y-1">
          <div className="font-semibold">{t.settings.notPersistedBannerTitle}</div>
          <p className="leading-relaxed text-amber-900/90 dark:text-amber-200/90">
            {t.settings.notPersistedBannerDesc}
          </p>
        </div>
      </div>

      {/* Local Browser UI Preferences (Explicitly browser-only) */}
      <div className="rounded-xl border border-[#b89024]/30 bg-white p-4 sm:p-5 dark:border-[#D4AF37]/24 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Info className="h-4 w-4 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
          <span>{t.settings.uiPreferencesTitle}</span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-lg border border-[#b89024]/30 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-[#D4AF37]/24">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {t.settings.languageLabel}
            </span>
            <button
              type="button"
              onClick={() => setLanguage(language === 'ar' ? 'en' : 'ar')}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-100 sm:min-h-0 sm:w-auto dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{language === 'ar' ? 'العربية (RTL)' : 'English (LTR)'}</span>
            </button>
          </div>

          <div className="flex flex-col gap-3 rounded-lg border border-[#b89024]/30 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-[#D4AF37]/24">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {t.settings.themeLabel}
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 bg-slate-50 px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-100 sm:min-h-0 sm:w-auto dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-100"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{theme === 'dark' ? 'Dark' : 'Light'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Settings Fields Classification Table & Mobile Cards */}
      <div className="overflow-hidden rounded-xl border border-[#b89024]/30 bg-white dark:border-[#D4AF37]/24 dark:bg-slate-900">
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-start text-xs">
            <thead className="border-b border-[#b89024]/30 bg-slate-50/80 text-slate-500 dark:border-[#D4AF37]/24 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 text-start font-medium">{t.settings.fieldKey}</th>
                <th className="px-4 py-3 text-start font-medium">{t.settings.suggestedColumn}</th>
                <th className="px-4 py-3 text-start font-medium">{t.settings.storageStatus}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#b89024]/18 dark:divide-[#D4AF37]/18">
              {SETTINGS_FIELD_CATALOG.map((item) => (
                <tr key={item.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {language === 'ar' ? item.labelAr : item.labelEn}
                    </div>
                    <div className="font-mono text-[11px] text-slate-400">{item.key}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">
                    {item.suggestedColumn}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                        item.persistenceStatus === 'needs_db_table'
                          ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'border-[#b89024]/30 bg-slate-100 text-slate-700 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {item.persistenceStatus === 'needs_db_table'
                        ? t.settings.needsDbTable
                        : t.settings.browserUiOnly}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="divide-y divide-[#b89024]/25 md:hidden dark:divide-[#D4AF37]/18">
          {SETTINGS_FIELD_CATALOG.map((item) => (
            <div key={item.key} className="space-y-2 p-4 text-xs">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {language === 'ar' ? item.labelAr : item.labelEn}
              </div>
              <div className="break-all font-mono text-[11px] text-slate-500">
                {item.key} · {item.suggestedColumn}
              </div>
              <div>
                <span
                  className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                    item.persistenceStatus === 'needs_db_table'
                      ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300'
                      : 'border-[#b89024]/30 bg-slate-100 text-slate-700 dark:border-[#D4AF37]/28 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {item.persistenceStatus === 'needs_db_table'
                    ? t.settings.needsDbTable
                    : t.settings.browserUiOnly}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
