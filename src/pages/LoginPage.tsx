import React, { useState } from 'react';
import { AlertTriangle, Globe, Lock, LogOut, Moon, QrCode, RefreshCw, ShieldAlert, Sun } from 'lucide-react';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useTheme } from '@/src/hooks/useTheme';
import { useLanguage } from '@/src/i18n/LanguageContext';

export function LoginPage() {
  const { t, toggleLanguage } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { authState, authError, signIn, signOut, refreshAdminSession } = useCurrentAdmin();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      await signIn(email, password);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t.auth.signInFailed);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryVerification = async () => {
    setRetrying(true);
    try {
      await refreshAdminSession();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-3 py-6 text-slate-900 sm:px-4 sm:py-10 dark:bg-slate-950 dark:text-slate-100">
      <div className="mb-4 flex w-full max-w-md items-center justify-end gap-2">
        <button
          type="button"
          onClick={toggleLanguage}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:h-9 sm:min-h-0 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
        >
          <Globe className="h-3.5 w-3.5" />
          <span>{t.topBar.switchLanguage}</span>
        </button>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={t.topBar.toggleTheme}
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 sm:h-9 sm:w-9 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>

      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-blue-600">
            <QrCode className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-slate-50">
              {t.brand.name} · {t.brand.consoleLabel}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.brand.tagline}</p>
          </div>
        </div>

        {authState === 'misconfigured' && (
          <div className="mt-6 space-y-3 rounded-xl border border-red-200 bg-red-50/70 p-4 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{t.auth.misconfiguredTitle}</span>
            </div>
            <p className="leading-relaxed">{t.auth.misconfiguredDescription}</p>
            <div dir="ltr" className="overflow-x-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-slate-100">
              VITE_SUPABASE_URL
              <br />
              VITE_SUPABASE_ANON_KEY
            </div>
            {authError && <p className="break-words font-mono text-[11px] opacity-80">{authError}</p>}
          </div>
        )}

        {authState === 'error' && (
          <div className="mt-6 space-y-4">
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{t.auth.verificationErrorTitle}</span>
              </div>
              <p className="leading-relaxed">{t.auth.verificationErrorDescription}</p>
              {authError && <p className="break-words font-mono text-[11px] opacity-85">{authError}</p>}
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                disabled={retrying}
                onClick={() => void handleRetryVerification()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} />
                <span>{t.common.retry}</span>
              </button>
              <button
                type="button"
                onClick={() => void signOut()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <LogOut className="h-4 w-4" />
                <span>{t.auth.signOut}</span>
              </button>
            </div>
          </div>
        )}

        {authState === 'unauthorized' && (
          <div className="mt-6 space-y-4">
            <div className="space-y-2 rounded-xl border border-red-200 bg-red-50/70 p-4 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
              <div className="flex items-center gap-2 font-semibold">
                <Lock className="h-4 w-4 shrink-0" />
                <span>{t.auth.unauthorizedTitle}</span>
              </div>
              <p className="leading-relaxed">{t.auth.unauthorizedDescription}</p>
              {authError && <p className="break-words font-mono text-[11px] opacity-80">{authError}</p>}
            </div>

            <button
              type="button"
              onClick={() => void signOut()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
            >
              <LogOut className="h-4 w-4" />
              <span>{t.auth.signOut}</span>
            </button>
          </div>
        )}

        {(authState === 'unauthenticated' ||
          authState === 'checking' ||
          authState === 'authenticated') && (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4 text-xs">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.auth.signInTitle}
              </h2>
              <p className="mt-0.5 text-slate-500 dark:text-slate-400">{t.auth.signInSubtitle}</p>
            </div>

            {(formError || authError) && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                {formError ?? authError}
              </div>
            )}

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.users.email}
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@qreza.com"
                className="min-h-[44px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                {t.auth.password}
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || authState === 'checking' || authState === 'authenticated'}
              className="min-h-[44px] w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? t.auth.signingIn : t.auth.signInButton}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
