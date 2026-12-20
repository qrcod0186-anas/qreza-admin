import { CheckCircle2, Info, ShieldAlert, AlertTriangle, X } from 'lucide-react';
import { useToast } from '@/src/hooks/useToast';

export function ToastContainer() {
  const { toasts, dismissToast } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 z-[60] flex flex-col items-end gap-2 pointer-events-none print:hidden sm:left-auto sm:right-6 sm:w-96">
      {toasts.map((toast) => {
        const Icon =
          toast.variant === 'success'
            ? CheckCircle2
            : toast.variant === 'error'
              ? ShieldAlert
              : toast.variant === 'warning'
                ? AlertTriangle
                : Info;
        const iconColor =
          toast.variant === 'success'
            ? 'text-emerald-600 dark:text-emerald-400'
            : toast.variant === 'error'
              ? 'text-red-600 dark:text-red-400'
              : toast.variant === 'warning'
                ? 'text-amber-600 dark:text-[#E2C15A]'
                : 'text-[#9f7b16] dark:text-[#E2C15A]';

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex w-full items-start gap-3 rounded-xl border border-[#b89024]/35 bg-white p-3.5 shadow-xl dark:border-[#D4AF37]/30 dark:bg-slate-900"
            role="status"
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="Dismiss"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
