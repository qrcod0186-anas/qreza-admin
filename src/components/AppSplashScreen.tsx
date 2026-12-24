import { useState } from 'react';
import { AlertTriangle, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { QREZA_ADMIN_APP_ICON_SRC } from '@/src/constants/branding';
import { useLanguage } from '@/src/i18n/LanguageContext';

interface AppSplashScreenProps {
  mode?: 'loading' | 'error' | 'misconfigured';
  errorMessage?: string | null;
  onRetry?: () => Promise<void> | void;
  onSignOut?: () => Promise<void> | void;
}

/**
 * Branded QREZA Admin startup splash screen and safe offline/config gate.
 * Keeps the new identity icon centered on a seamless charcoal-obsidian canvas (#12151A)
 * matching Android's native launch drawable so there is zero color flash on startup.
 */
export function AppSplashScreen({
  mode = 'loading',
  errorMessage,
  onRetry,
  onSignOut,
}: AppSplashScreenProps) {
  const { t } = useLanguage();
  const [retrying, setRetrying] = useState(false);

  const handleRetry = async () => {
    if (!onRetry || retrying) return;
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <main
      role={mode === 'loading' ? 'status' : 'alert'}
      aria-live={mode === 'loading' ? 'polite' : 'assertive'}
      className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-[#12151A] px-6 py-10 text-slate-100"
    >
      {/* Subtle radial gold ambience behind the emblem */}
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_44%,rgba(212,175,55,0.12),transparent_58%)]"
        aria-hidden="true"
      />

      <div className="relative z-10 flex w-full max-w-sm flex-col items-center text-center">
        {/* New Official QREZA Admin App Icon */}
        <div className="h-32 w-32 overflow-hidden rounded-[28px] border border-[#D4AF37]/45 bg-[#12151A] shadow-[0_18px_48px_rgba(0,0,0,0.65)] sm:h-36 sm:w-36">
          <img
            src={QREZA_ADMIN_APP_ICON_SRC}
            alt="QREZA Admin"
            className="h-full w-full object-cover select-none"
            draggable={false}
          />
        </div>

        {/* App Name */}
        <h1
          dir="ltr"
          className="mt-6 text-2xl font-bold tracking-tight text-[#F5E9C6] sm:text-[26px]"
        >
          {t.auth.splashTitle}
        </h1>

        {mode === 'loading' && (
          <>
            {/* Animated scanning/loading line */}
            <div
              className="relative mt-6 h-[3px] w-56 overflow-hidden rounded-full bg-[#D4AF37]/18"
              aria-hidden="true"
            >
              <div className="qreza-scan-beam h-full w-24 rounded-full bg-[linear-gradient(90deg,transparent,#E2C15A,#D4AF37,transparent)]" />
            </div>

            {/* Session verification status text */}
            <p className="mt-4 text-sm font-medium text-[#dfd5be]/90">
              {t.auth.splashStatus}
            </p>
          </>
        )}

        {mode === 'error' && (
          <div className="mt-6 w-full space-y-4 rounded-2xl border border-[#D4AF37]/30 bg-[#181C23] p-5 text-start shadow-xl">
            <div className="flex items-start gap-2.5 text-amber-300">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]" />
              <div className="min-w-0 space-y-1.5">
                <h2 className="text-sm font-semibold text-[#F5E9C6]">
                  {t.auth.connectionRetryTitle}
                </h2>
                <p className="text-xs leading-relaxed text-slate-300">
                  {t.auth.connectionRetryDescription}
                </p>
                {errorMessage && (
                  <p dir="ltr" className="break-words font-mono text-[11px] text-[#E2C15A]/85">
                    {errorMessage}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              {onRetry && (
                <button
                  type="button"
                  disabled={retrying}
                  onClick={() => void handleRetry()}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#070709] transition-colors hover:bg-[#E2C15A] disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} />
                  <span>{t.common.retry}</span>
                </button>
              )}
              {onSignOut && (
                <button
                  type="button"
                  disabled={retrying}
                  onClick={() => void onSignOut()}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg border border-[#D4AF37]/30 bg-[#12151A] px-4 py-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#D4AF37]/12 disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4" />
                  <span>{t.auth.signOut}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {mode === 'misconfigured' && (
          <div className="mt-6 w-full space-y-3 rounded-2xl border border-red-900/60 bg-[#1C1416] p-5 text-start shadow-xl">
            <div className="flex items-center gap-2 text-sm font-semibold text-red-200">
              <ShieldAlert className="h-5 w-5 shrink-0 text-red-400" />
              <span>{t.auth.misconfiguredTitle}</span>
            </div>
            <p className="text-xs leading-relaxed text-red-100/85">
              {t.auth.misconfiguredDescription}
            </p>
            <div
              dir="ltr"
              className="overflow-x-auto rounded-lg border border-[#D4AF37]/25 bg-[#0B0D10] p-2.5 font-mono text-[11px] text-[#F5E9C6]"
            >
              VITE_SUPABASE_URL
              <br />
              VITE_SUPABASE_ANON_KEY
            </div>
            {errorMessage && (
              <p dir="ltr" className="break-words font-mono text-[11px] text-red-200/80">
                {errorMessage}
              </p>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
