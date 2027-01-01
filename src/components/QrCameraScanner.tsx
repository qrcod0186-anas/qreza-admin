import { useEffect, useRef } from 'react';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  ShieldQuestion,
} from 'lucide-react';
import { useCameraScanner } from '@/src/hooks/useCameraScanner';
import { useLanguage } from '@/src/i18n/LanguageContext';
import type { CameraAvailability, ScannerStatus } from '@/src/types/device';

export type CameraScannerErrorCode =
  | 'insecure_context'
  | 'unsupported'
  | 'permission_denied'
  | 'no_camera'
  | 'camera_busy'
  | 'scan_error';

export type CameraPermissionState =
  | 'not_requested'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'permanently_denied'
  | 'no_camera'
  | 'camera_busy';

export interface QrCameraScannerLabels {
  permissionHint: string;
  permissionStatusLabel: string;
  permissionStates: Record<Exclude<CameraPermissionState, 'permanently_denied'>, string> & {
    permanently_denied?: string;
  };
  deniedInstructions: string;
  permanentlyDeniedInstructions?: string;
  openSettingsButton?: string;
  openSettingsError?: string;
  nativeDeniedRationale?: string;
  startButton: string;
  stopButton: string;
  starting: string;
  scanningHint: string;
  errors: Record<CameraScannerErrorCode, string>;
}

interface QrCameraScannerProps {
  disabled?: boolean;
  onDecoded: (rawQrPayload: string) => void | Promise<void>;
  labels: QrCameraScannerLabels;
}

function mapToPermissionState(
  availability: CameraAvailability,
  scannerStatus: ScannerStatus,
  isStreaming: boolean,
): CameraPermissionState {
  if (scannerStatus === 'requesting_permission') {
    return 'requesting';
  }
  if (scannerStatus === 'permission_denied' || availability === 'permission_denied') {
    return 'denied';
  }
  if (scannerStatus === 'no_device' || availability === 'no_device') {
    return 'no_camera';
  }
  if (scannerStatus === 'error') {
    return 'camera_busy';
  }
  if (isStreaming || scannerStatus === 'detected' || availability === 'available') {
    return 'granted';
  }
  return 'not_requested';
}

function getPermissionBadgeClass(state: CameraPermissionState): string {
  switch (state) {
    case 'granted':
      return 'border-emerald-300/70 bg-emerald-50 text-emerald-800 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-200';
    case 'requesting':
      return 'border-[#b89024]/40 bg-[#D4AF37]/12 text-[#8a680d] dark:border-[#D4AF37]/35 dark:text-[#E2C15A]';
    case 'denied':
    case 'permanently_denied':
    case 'no_camera':
    case 'camera_busy':
      return 'border-red-300/70 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300';
    default:
      return 'border-slate-300/70 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300';
  }
}

export function QrCameraScanner({
  disabled = false,
  onDecoded,
  labels,
}: QrCameraScannerProps) {
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const onDecodedRef = useRef(onDecoded);
  onDecodedRef.current = onDecoded;

  const {
    videoRef,
    availability,
    scannerStatus,
    isStreaming,
    errorMessage,
    startCamera,
    stopCamera,
  } = useCameraScanner({
    disabled,
    onQrDetected: (rawValue) => {
      void onDecodedRef.current(rawValue);
    },
  });

  useEffect(() => {
    if (disabled && (isStreaming || scannerStatus === 'requesting_permission')) {
      stopCamera('idle');
    }
  }, [disabled, isStreaming, scannerStatus, stopCamera]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && (isStreaming || scannerStatus === 'requesting_permission')) {
        stopCamera('idle');
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isStreaming, scannerStatus, stopCamera]);

  const permissionState = mapToPermissionState(availability, scannerStatus, isStreaming);
  const permissionStatusText =
    permissionState === 'permanently_denied'
      ? (labels.permissionStates.permanently_denied ?? labels.permissionStates.denied)
      : labels.permissionStates[permissionState];

  const isStarting = scannerStatus === 'requesting_permission';
  const isScanning =
    isStreaming || scannerStatus === 'scanning' || scannerStatus === 'no_code_yet';
  const noCodeHint = isAr
    ? 'لم يتم التقاط رمز QR بعد. ثبّت الهاتف وقرّب الكاميرا من الرمز مع إضاءة مناسبة.'
    : 'No QR code detected yet. Hold steady and point the camera clearly at the QR code.';

  const PermissionIcon =
    permissionState === 'granted'
      ? CheckCircle2
      : permissionState === 'requesting'
        ? Loader2
        : permissionState === 'denied' ||
            permissionState === 'permanently_denied' ||
            permissionState === 'no_camera' ||
            permissionState === 'camera_busy'
          ? ShieldAlert
          : ShieldQuestion;

  return (
    <div className="space-y-3 rounded-lg border border-[#b89024]/30 bg-slate-50/70 p-3 dark:border-[#D4AF37]/25 dark:bg-slate-800/40">
      {/* Camera Permission / Availability Status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
          {labels.permissionStatusLabel}
        </span>
        <span
          data-testid="camera-permission-badge"
          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getPermissionBadgeClass(permissionState)}`}
        >
          <PermissionIcon
            className={`h-3.5 w-3.5 shrink-0 ${permissionState === 'requesting' ? 'animate-spin' : ''}`}
          />
          <span>{permissionStatusText}</span>
        </span>
      </div>

      <p className="text-xs text-slate-600 dark:text-slate-300">{labels.permissionHint}</p>

      <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-[#b89024]/25 bg-slate-950">
        <video
          ref={videoRef}
          playsInline
          muted
          className={isStreaming ? 'h-full w-full object-cover' : 'hidden'}
        />

        {!isStreaming && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-slate-300">
            {isStarting ? (
              <>
                <Loader2 className="h-7 w-7 animate-spin text-[#E2C15A]" />
                <span className="text-xs">{labels.permissionStates.requesting}</span>
              </>
            ) : (
              <>
                <Camera className="h-8 w-8 text-[#D4AF37]/80" />
                <span className="text-xs text-slate-400">{labels.permissionHint}</span>
              </>
            )}
          </div>
        )}

        {isStreaming && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-44 w-44 rounded-xl border-2 border-[#D4AF37] shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
          </div>
        )}
      </div>

      {isScanning && (
        <p className="text-xs font-medium text-[#8a680d] dark:text-[#E2C15A]">
          {scannerStatus === 'no_code_yet' ? noCodeHint : labels.scanningHint}
        </p>
      )}

      {(scannerStatus === 'permission_denied' || availability === 'permission_denied') && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{labels.deniedInstructions}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-300/60 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={disabled || isStarting || isStreaming}
          onClick={() => void startCamera()}
          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-1.5 text-xs font-semibold text-[#070709] transition-colors hover:bg-[#E2C15A] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Camera className="h-3.5 w-3.5" />
          <span>{labels.startButton}</span>
        </button>

        <button
          type="button"
          disabled={!isStarting && !isStreaming}
          onClick={() => stopCamera('idle')}
          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-[#D4AF37]/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-[#D4AF37]/12"
        >
          <CameraOff className="h-3.5 w-3.5" />
          <span>{labels.stopButton}</span>
        </button>
      </div>
    </div>
  );
}
