import { CheckCircle2, Info, ShieldAlert, AlertTriangle } from 'lucide-react';
import { cn } from '@/src/utils/cn';
import { TONE_CLASSES, type ToneVariant } from '@/src/utils/statusHelpers';

interface StatusTagProps {
  label: string;
  tone: ToneVariant;
  className?: string;
}

export function StatusTag({ label, tone, className }: StatusTagProps) {
  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'danger'
        ? ShieldAlert
        : tone === 'warning'
          ? AlertTriangle
          : Info;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0',
        TONE_CLASSES[tone],
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
