import { AlertTriangle } from 'lucide-react';
import { useLanguage } from '@/src/i18n/LanguageContext';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: string;
  targetLabel?: string;
  danger?: boolean;
  confirmLabel?: string;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  targetLabel,
  danger = true,
  confirmLabel,
}: ConfirmDialogProps) {
  const { t } = useLanguage();

  return (
    <Modal open={open} onClose={onClose} title={title} maxWidthClass="max-w-md">
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
              danger
                ? 'bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400'
                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
            }`}
          >
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 space-y-1.5 text-sm">
            <p className="text-slate-700 dark:text-slate-300">{description}</p>
            {targetLabel && (
              <p className="break-all rounded-md bg-slate-100 px-2.5 py-1.5 font-mono text-xs font-medium text-slate-900 dark:bg-slate-800 dark:text-slate-100">
                {targetLabel}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2.5 border-t border-[#b89024]/25 pt-4 sm:flex-row sm:items-center sm:justify-end sm:gap-2 dark:border-[#D4AF37]/20">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] w-full rounded-lg border border-[#b89024]/30 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-[#D4AF37]/10 sm:min-h-0 sm:w-auto dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-[#D4AF37]/12"
          >
            {t.common.cancel}
          </button>
          <button
            type="button"
            onClick={() => {
              void onConfirm();
              onClose();
            }}
            className={`min-h-[44px] w-full rounded-lg px-4 py-2 text-sm font-semibold transition-colors sm:min-h-0 sm:w-auto ${
              danger
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'bg-[#D4AF37] text-[#070709] hover:bg-[#E2C15A]'
            }`}
          >
            {confirmLabel ?? t.common.confirm}
          </button>
        </div>
      </div>
    </Modal>
  );
}
