import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileCode2,
  Globe,
  History,
  Inbox,
  Lock,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  UploadCloud,
} from 'lucide-react';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useToast } from '@/src/hooks/useToast';
import { useLanguage } from '@/src/i18n/LanguageContext';
import {
  appUpdatesService,
  MISSING_ADMIN_READ_RPCS,
  validateApkFile,
  validateVersionFields,
} from '@/src/services/appUpdatesService';
import type {
  AndroidPublishReceipt,
  AppPlatform,
  WebPublishReceipt,
} from '@/src/types';
import { formatDateTime, formatNumber } from '@/src/utils/formatters';

function formatBytes(bytes: number | null | undefined, lang: 'ar' | 'en'): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes) || bytes <= 0) {
    return '—';
  }
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  const formatted = value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(2);
  return `${formatted} ${units[idx]} (${formatNumber(bytes, lang)} B)`;
}

function isSafeHttpUrl(raw: string | null | undefined): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function AppUpdatesPage() {
  const { language, t } = useLanguage();
  const { pushToast } = useToast();
  const { hasPermission } = useCurrentAdmin();

  const canManageSettings = hasPermission('settings.manage');

  const [activeTab, setActiveTab] = useState<AppPlatform>('android');

  const {
    data: overview,
    loading,
    error,
    isPermissionError,
    reload,
  } = useAsyncData(() => appUpdatesService.getPlatformOverview(activeTab), [activeTab]);

  // Android publish form state
  const [apkFile, setApkFile] = useState<File | null>(null);
  const [androidVersionName, setAndroidVersionName] = useState('');
  const [androidVersionCode, setAndroidVersionCode] = useState('');
  const [androidReleaseNotes, setAndroidReleaseNotes] = useState('');
  const [androidMandatory, setAndroidMandatory] = useState(false);
  const [androidValidationError, setAndroidValidationError] = useState<string | null>(null);
  const [androidSubmitting, setAndroidSubmitting] = useState(false);
  const [androidPublishError, setAndroidPublishError] = useState<string | null>(null);
  const [androidReceipt, setAndroidReceipt] = useState<AndroidPublishReceipt | null>(null);
  const [confirmAndroidOpen, setConfirmAndroidOpen] = useState(false);

  // Web publish form state
  const [webVersionName, setWebVersionName] = useState('');
  const [webVersionCode, setWebVersionCode] = useState('');
  const [webReleaseNotes, setWebReleaseNotes] = useState('');
  const [webMandatory, setWebMandatory] = useState(false);
  const [webCloudflareConfirmed, setWebCloudflareConfirmed] = useState(false);
  const [webValidationError, setWebValidationError] = useState<string | null>(null);
  const [webSubmitting, setWebSubmitting] = useState(false);
  const [webPublishError, setWebPublishError] = useState<string | null>(null);
  const [webReceipt, setWebReceipt] = useState<WebPublishReceipt | null>(null);
  const [confirmWebOpen, setConfirmWebOpen] = useState(false);

  const latestVersion = overview?.checkResult.latestVersion ?? null;
  const latestVersionCode = latestVersion ? latestVersion.versionCode : null;
  const minimumSupported = overview?.checkResult.minimumSupportedVersionCode ?? null;
  const canSubmitPlatform = canManageSettings && !loading && !error;

  const androidFileClientError = useMemo(() => {
    if (!apkFile) return null;
    const err = validateApkFile(apkFile);
    return err ? t.appUpdates.validation[err] : null;
  }, [apkFile, t.appUpdates.validation]);

  const handleAndroidPrePublish = (e: React.FormEvent) => {
    e.preventDefault();
    setAndroidValidationError(null);
    setAndroidPublishError(null);

    if (!canSubmitPlatform) {
      setAndroidValidationError(t.appUpdates.cannotPublishWithoutCheck);
      return;
    }

    const fileErr = validateApkFile(apkFile);
    if (fileErr) {
      setAndroidValidationError(t.appUpdates.validation[fileErr]);
      return;
    }

    const versionErr = validateVersionFields({
      versionName: androidVersionName,
      versionCodeRaw: androidVersionCode,
      latestPublishedVersionCode: latestVersionCode,
    });
    if (versionErr) {
      setAndroidValidationError(t.appUpdates.validation[versionErr]);
      return;
    }

    setConfirmAndroidOpen(true);
  };

  const executeAndroidPublish = async () => {
    if (!apkFile || !canManageSettings) return;
    setAndroidSubmitting(true);
    setAndroidPublishError(null);
    setAndroidReceipt(null);

    try {
      const result = await appUpdatesService.publishAndroidRelease(
        {
          file: apkFile,
          versionName: androidVersionName.trim(),
          versionCode: Number(androidVersionCode.trim()),
          releaseNotes: androidReleaseNotes,
          isMandatory: androidMandatory,
        },
        latestVersionCode,
      );

      setAndroidReceipt(result.data);
      setApkFile(null);
      setAndroidVersionName('');
      setAndroidVersionCode('');
      setAndroidReleaseNotes('');
      setAndroidMandatory(false);
      await reload();

      pushToast({
        variant: 'success',
        title: t.appUpdates.receiptSuccess,
        description: `v${result.data.versionName} (${result.data.versionCode})`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.errorDescription;
      setAndroidPublishError(msg);
      pushToast({
        variant: 'error',
        title: t.common.operationFailed,
        description: msg,
      });
    } finally {
      setAndroidSubmitting(false);
    }
  };

  const handleWebPrePublish = (e: React.FormEvent) => {
    e.preventDefault();
    setWebValidationError(null);
    setWebPublishError(null);

    if (!canSubmitPlatform) {
      setWebValidationError(t.appUpdates.cannotPublishWithoutCheck);
      return;
    }

    if (!webCloudflareConfirmed) {
      setWebValidationError(t.appUpdates.validation.cloudflare_not_confirmed);
      return;
    }

    const versionErr = validateVersionFields({
      versionName: webVersionName,
      versionCodeRaw: webVersionCode,
      latestPublishedVersionCode: latestVersionCode,
    });
    if (versionErr) {
      setWebValidationError(t.appUpdates.validation[versionErr]);
      return;
    }

    setConfirmWebOpen(true);
  };

  const executeWebPublish = async () => {
    if (!canManageSettings) return;
    setWebSubmitting(true);
    setWebPublishError(null);
    setWebReceipt(null);

    try {
      const result = await appUpdatesService.publishWebRelease(
        {
          versionName: webVersionName.trim(),
          versionCode: Number(webVersionCode.trim()),
          releaseNotes: webReleaseNotes,
          isMandatory: webMandatory,
          cloudflareDeploymentConfirmed: webCloudflareConfirmed,
        },
        latestVersionCode,
      );

      setWebReceipt(result.data);
      setWebVersionName('');
      setWebVersionCode('');
      setWebReleaseNotes('');
      setWebMandatory(false);
      setWebCloudflareConfirmed(false);
      await reload();

      pushToast({
        variant: 'success',
        title: t.appUpdates.receiptSuccess,
        description: `v${result.data.versionName} (${result.data.versionCode})`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.errorDescription;
      setWebPublishError(msg);
      pushToast({
        variant: 'error',
        title: t.common.operationFailed,
        description: msg,
      });
    } finally {
      setWebSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">
            {t.appUpdates.title}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t.appUpdates.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void reload()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:self-auto dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RotateCcw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{t.common.refresh}</span>
        </button>
      </div>

      {/* Platform Switcher Tabs */}
      <div
        role="tablist"
        aria-label={t.appUpdates.title}
        className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'android'}
          onClick={() => setActiveTab('android')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'android'
              ? 'bg-blue-600 text-white'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
          }`}
        >
          <Smartphone className="h-4 w-4" />
          <span>{t.appUpdates.tabs.android}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'web'}
          onClick={() => setActiveTab('web')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'web'
              ? 'bg-blue-600 text-white'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
          }`}
        >
          <Globe className="h-4 w-4" />
          <span>{t.appUpdates.tabs.web}</span>
        </button>
      </div>

      {/* Permission Guard Banner */}
      {!canManageSettings && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/75 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-100">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
          <span>{t.appUpdates.noPermissionNotice}</span>
        </div>
      )}

      {/* Current Published Release Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.appUpdates.currentReleaseTitle} · {activeTab === 'android' ? 'Android' : 'Web'}
          </h3>
          {latestVersion && (
            <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              v{latestVersion.versionName} · #{latestVersion.versionCode}
            </span>
          )}
        </div>

        {loading && (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-14 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800"
              />
            ))}
          </div>
        )}

        {!loading && error && (
          <div className="mt-4 flex flex-col items-center justify-center rounded-lg border border-red-200 bg-red-50/60 px-5 py-8 text-center dark:border-red-900/60 dark:bg-red-950/30">
            {isPermissionError ? (
              <Lock className="h-6 w-6 text-red-600 dark:text-red-400" />
            ) : (
              <AlertCircle className="h-6 w-6 text-red-600 dark:text-red-400" />
            )}
            <h4 className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isPermissionError ? t.common.permissionDeniedTitle : t.common.errorTitle}
            </h4>
            <p className="mt-1 max-w-lg font-mono text-xs text-red-700 dark:text-red-300">{error}</p>
            <button
              type="button"
              onClick={() => void reload()}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t.common.retry}</span>
            </button>
          </div>
        )}

        {!loading && !error && !latestVersion && (
          <div className="mt-4 flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50/70 px-5 py-8 text-center dark:border-slate-800 dark:bg-slate-800/40">
            <Inbox className="h-6 w-6 text-slate-400" />
            <h4 className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.appUpdates.noPublishedTitle}
            </h4>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t.appUpdates.noPublishedDesc}
            </p>
          </div>
        )}

        {!loading && !error && latestVersion && (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <div className="text-slate-500 dark:text-slate-400">{t.appUpdates.versionName}</div>
                <div className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {latestVersion.versionName}
                </div>
              </div>

              <div>
                <div className="text-slate-500 dark:text-slate-400">{t.appUpdates.versionCode}</div>
                <div className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {formatNumber(latestVersion.versionCode, language)}
                </div>
              </div>

              <div>
                <div className="text-slate-500 dark:text-slate-400">{t.appUpdates.publishedAt}</div>
                <div className="mt-1 text-sm font-medium text-slate-900 tabular-nums dark:text-slate-100">
                  {formatDateTime(latestVersion.publishedAt, language)}
                </div>
              </div>

              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  {t.appUpdates.minimumSupported}
                </div>
                <div className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {minimumSupported !== null
                    ? formatNumber(minimumSupported, language)
                    : '—'}
                </div>
              </div>

              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  {t.appUpdates.mandatoryQuestion}
                </div>
                <div
                  className={`mt-1 text-sm font-semibold ${
                    latestVersion.isMandatory
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {latestVersion.isMandatory
                    ? t.appUpdates.mandatoryYes
                    : t.appUpdates.mandatoryNo}
                </div>
              </div>

              {activeTab === 'android' && (
                <div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {t.appUpdates.downloadUrl}
                  </div>
                  <div className="mt-1">
                    {isSafeHttpUrl(latestVersion.releaseUrl) ? (
                      <a
                        href={latestVersion.releaseUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        <span>{t.appUpdates.openDownload}</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {latestVersion.releaseNotes && (
              <div className="border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                <div className="text-slate-500 dark:text-slate-400">
                  {t.appUpdates.releaseNotes}
                </div>
                <p className="mt-1 whitespace-pre-line leading-relaxed text-slate-700 dark:text-slate-300">
                  {latestVersion.releaseNotes}
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Publish Section (Restricted to settings.manage) */}
      {canManageSettings && activeTab === 'android' && (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.appUpdates.publishAndroidTitle}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t.appUpdates.publishAndroidHint}
            </p>
          </div>

          <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <span className="font-semibold">{t.appUpdates.backendNoticeTitle}: </span>
              <span>{t.appUpdates.backendNoticeDesc}</span>
            </div>
          </div>

          <form onSubmit={handleAndroidPrePublish} className="space-y-4 text-xs">
            <div>
              <label className="mb-1.5 block font-medium text-slate-700 dark:text-slate-300">
                {t.appUpdates.apkFileLabel}
              </label>
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-5 text-center transition-colors hover:border-blue-500 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-800/40 dark:hover:border-blue-500">
                <UploadCloud className="h-6 w-6 text-slate-500 dark:text-slate-400" />
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {apkFile ? apkFile.name : t.appUpdates.apkFileSelect}
                </span>
                {apkFile && (
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    {t.appUpdates.apkSizeLabel}: {formatBytes(apkFile.size, language)}
                  </span>
                )}
                <input
                  type="file"
                  accept=".apk,application/vnd.android.package-archive"
                  disabled={androidSubmitting}
                  onChange={(e) => {
                    const selected = e.target.files?.[0] ?? null;
                    setApkFile(selected);
                    setAndroidValidationError(null);
                    setAndroidPublishError(null);
                  }}
                  className="sr-only"
                />
              </label>
              {androidFileClientError && (
                <p className="mt-1.5 text-red-600 dark:text-red-400">{androidFileClientError}</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  {t.appUpdates.versionName}
                </label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  disabled={androidSubmitting}
                  value={androidVersionName}
                  onChange={(e) => setAndroidVersionName(e.target.value)}
                  placeholder="1.4.0"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  {t.appUpdates.versionCode}
                </label>
                <input
                  type="number"
                  required
                  min={latestVersionCode ? latestVersionCode + 1 : 1}
                  step={1}
                  dir="ltr"
                  disabled={androidSubmitting}
                  value={androidVersionCode}
                  onChange={(e) => setAndroidVersionCode(e.target.value)}
                  placeholder={latestVersionCode ? String(latestVersionCode + 1) : '1'}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.appUpdates.releaseNotes}
              </label>
              <textarea
                rows={3}
                disabled={androidSubmitting}
                value={androidReleaseNotes}
                onChange={(e) => setAndroidReleaseNotes(e.target.value)}
                placeholder={t.appUpdates.releaseNotesPlaceholder}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                disabled={androidSubmitting}
                checked={androidMandatory}
                onChange={(e) => setAndroidMandatory(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span>{t.appUpdates.isMandatoryLabel}</span>
            </label>

            {androidValidationError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                {androidValidationError}
              </div>
            )}

            {androidPublishError && (
              <div className="space-y-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                <div className="font-semibold">{t.common.operationFailed}</div>
                <div className="font-mono text-[11px]">{androidPublishError}</div>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <button
                type="submit"
                disabled={androidSubmitting || !canSubmitPlatform}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <UploadCloud className="h-4 w-4" />
                <span>
                  {androidSubmitting
                    ? t.appUpdates.uploadingAndPublishing
                    : t.appUpdates.publishAndroidBtn}
                </span>
              </button>
            </div>
          </form>

          {/* Post-Publish Android Server-Confirmed Receipt */}
          {androidReceipt && (
            <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <div className="flex items-center gap-2 font-semibold text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{t.appUpdates.receiptTitle}</span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="text-emerald-800/80 dark:text-emerald-300/80">
                    {t.appUpdates.receiptReleaseTag}
                  </div>
                  <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {androidReceipt.githubReleaseTag}
                  </div>
                </div>
                <div>
                  <div className="text-emerald-800/80 dark:text-emerald-300/80">
                    {t.appUpdates.receiptFileSize}
                  </div>
                  <div className="mt-0.5 font-mono text-slate-900 tabular-nums dark:text-slate-100">
                    {formatBytes(androidReceipt.artifactSizeBytes, language)}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <div className="text-emerald-800/80 dark:text-emerald-300/80">
                    {t.appUpdates.receiptSha256}
                  </div>
                  <div
                    dir="ltr"
                    className="mt-0.5 break-all font-mono text-[11px] text-slate-900 dark:text-slate-100"
                  >
                    {androidReceipt.artifactSha256}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <div className="text-emerald-800/80 dark:text-emerald-300/80">
                    {t.appUpdates.receiptReleaseUrl}
                  </div>
                  {isSafeHttpUrl(androidReceipt.releaseUrl) ? (
                    <a
                      href={androidReceipt.releaseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      dir="ltr"
                      className="mt-0.5 inline-flex items-center gap-1 break-all font-mono text-[11px] text-blue-700 hover:underline dark:text-blue-400"
                    >
                      <span>{androidReceipt.releaseUrl}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    </a>
                  ) : (
                    <span className="font-mono text-[11px]">{androidReceipt.releaseUrl}</span>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <div className="text-emerald-800/80 dark:text-emerald-300/80">
                    {t.appUpdates.receiptStatus}
                  </div>
                  <div className="mt-0.5 font-medium text-emerald-900 dark:text-emerald-200">
                    {t.appUpdates.receiptSuccess} · v{androidReceipt.versionName} (
                    {androidReceipt.versionCode})
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {canManageSettings && activeTab === 'web' && (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.appUpdates.publishWebTitle}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t.appUpdates.publishWebHint}
            </p>
          </div>

          <form onSubmit={handleWebPrePublish} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  {t.appUpdates.versionName}
                </label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  disabled={webSubmitting}
                  value={webVersionName}
                  onChange={(e) => setWebVersionName(e.target.value)}
                  placeholder="2.1.0"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  {t.appUpdates.versionCode}
                </label>
                <input
                  type="number"
                  required
                  min={latestVersionCode ? latestVersionCode + 1 : 1}
                  step={1}
                  dir="ltr"
                  disabled={webSubmitting}
                  value={webVersionCode}
                  onChange={(e) => setWebVersionCode(e.target.value)}
                  placeholder={latestVersionCode ? String(latestVersionCode + 1) : '1'}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.appUpdates.releaseNotes}
              </label>
              <textarea
                rows={3}
                disabled={webSubmitting}
                value={webReleaseNotes}
                onChange={(e) => setWebReleaseNotes(e.target.value)}
                placeholder={t.appUpdates.releaseNotesPlaceholder}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="space-y-2.5">
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  disabled={webSubmitting}
                  checked={webMandatory}
                  onChange={(e) => setWebMandatory(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>{t.appUpdates.isMandatoryLabel}</span>
              </label>

              <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-slate-800 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-200">
                <input
                  type="checkbox"
                  disabled={webSubmitting}
                  checked={webCloudflareConfirmed}
                  onChange={(e) => setWebCloudflareConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>{t.appUpdates.cloudflareConfirmedLabel}</span>
              </label>
            </div>

            {webValidationError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                {webValidationError}
              </div>
            )}

            {webPublishError && (
              <div className="space-y-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                <div className="font-semibold">{t.common.operationFailed}</div>
                <div className="font-mono text-[11px]">{webPublishError}</div>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <button
                type="submit"
                disabled={webSubmitting || !canSubmitPlatform}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Globe className="h-4 w-4" />
                <span>
                  {webSubmitting ? t.appUpdates.publishingWeb : t.appUpdates.publishWebBtn}
                </span>
              </button>
            </div>
          </form>

          {webReceipt && (
            <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <div className="flex items-center gap-2 font-semibold text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{t.appUpdates.receiptTitle}</span>
              </div>
              <p className="text-emerald-900 dark:text-emerald-200">
                {t.appUpdates.receiptSuccess} · Web v{webReceipt.versionName} (
                {webReceipt.versionCode})
              </p>
            </div>
          )}
        </section>
      )}

      {/* Release History & Channel Read RPC Gap Section */}
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
          <History className="h-4 w-4 text-slate-500" />
          <span>{t.appUpdates.historyTitle}</span>
        </div>

        {latestVersion && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40">
            <div className="font-medium text-slate-700 dark:text-slate-300">
              {t.appUpdates.latestLiveRowNote}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-slate-900 tabular-nums dark:text-slate-100">
              <span className="font-mono font-semibold">v{latestVersion.versionName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">code {latestVersion.versionCode}</span>
              <span aria-hidden="true">·</span>
              <span>{formatDateTime(latestVersion.publishedAt, language)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {latestVersion.isMandatory
                  ? t.appUpdates.mandatoryYes
                  : t.appUpdates.mandatoryNo}
              </span>
            </div>
          </div>
        )}

        <div className="space-y-2.5 rounded-lg border border-amber-200 bg-amber-50/60 p-4 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
          <div className="flex items-center gap-2 font-semibold">
            <FileCode2 className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
            <span>{t.appUpdates.historyPendingRpcTitle}</span>
          </div>
          <p className="leading-relaxed text-amber-900/90 dark:text-amber-200/90">
            {t.appUpdates.historyPendingRpcDesc}
          </p>
          <ul className="space-y-1.5 pt-1">
            {MISSING_ADMIN_READ_RPCS.map((spec) => (
              <li
                key={spec.rpcName}
                className="rounded-md border border-amber-200/80 bg-white/80 px-3 py-2 dark:border-amber-900/50 dark:bg-slate-900/70"
              >
                <div dir="ltr" className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {spec.proposedSignature}
                </div>
                <div className="mt-0.5 text-slate-600 dark:text-slate-300">
                  {language === 'ar' ? spec.purposeAr : spec.purposeEn}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <ConfirmDialog
        open={confirmAndroidOpen}
        onClose={() => setConfirmAndroidOpen(false)}
        onConfirm={executeAndroidPublish}
        danger={false}
        title={t.appUpdates.confirmAndroidTitle}
        description={t.appUpdates.confirmAndroidDesc}
        targetLabel={
          apkFile
            ? `android · v${androidVersionName.trim()} (${androidVersionCode.trim()}) · ${apkFile.name}`
            : undefined
        }
      />

      <ConfirmDialog
        open={confirmWebOpen}
        onClose={() => setConfirmWebOpen(false)}
        onConfirm={executeWebPublish}
        danger={false}
        title={t.appUpdates.confirmWebTitle}
        description={t.appUpdates.confirmWebDesc}
        targetLabel={`web · v${webVersionName.trim()} (${webVersionCode.trim()})`}
      />
    </div>
  );
}
