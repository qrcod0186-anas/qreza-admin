import { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserQRCodeReader, type IScannerControls } from '@zxing/browser';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  ShieldQuestion,
} from 'lucide-react';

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
  | 'no_camera'
  | 'camera_busy';

export interface QrCameraScannerLabels {
  permissionHint: string;
  permissionStatusLabel: string;
  permissionStates: Record<CameraPermissionState, string>;
  deniedInstructions: string;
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

export function classifyCameraError(err: unknown): CameraScannerErrorCode {
  if (!err || typeof err !== 'object') return 'scan_error';
  const name = 'name' in err && typeof err.name === 'string' ? err.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'permission_denied';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'no_camera';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'camera_busy';
    default:
      return 'scan_error';
  }
}

export function errorCodeToPermissionState(
  code: CameraScannerErrorCode,
): CameraPermissionState | null {
  switch (code) {
    case 'permission_denied':
      return 'denied';
    case 'no_camera':
      return 'no_camera';
    case 'camera_busy':
      return 'camera_busy';
    default:
      return null;
  }
}

export interface TrackStoppable {
  stop: () => void;
}

export interface StreamLike {
  getTracks: () => TrackStoppable[];
}

export function stopStreamTracks(stream: StreamLike | null | undefined): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore individual track cleanup errors.
    }
  }
}

export function stopMediaStreamOnVideo(videoEl: HTMLVideoElement | null): void {
  if (!videoEl) return;
  const srcObject = videoEl.srcObject;
  if (srcObject && typeof MediaStream !== 'undefined' && srcObject instanceof MediaStream) {
    stopStreamTracks(srcObject);
  }
  videoEl.srcObject = null;
}

export interface CameraScanSessionDeps<TStream extends StreamLike, TControls extends { stop: () => void }> {
  getUserMedia: () => Promise<TStream>;
  startDecode: (stream: TStream, onResult: (text: string) => void) => Promise<TControls>;
  isSessionActive: () => boolean;
  onPermissionChange: (state: CameraPermissionState) => void;
  onStreamAcquired: (stream: TStream) => void;
  onControlsAcquired: (controls: TControls) => void;
  onScanningStarted: () => void;
  onDecoded: (rawText: string) => void;
  onCancelled: () => void;
  onError: (code: CameraScannerErrorCode, mappedPermission: CameraPermissionState | null) => void;
}

/**
 * Orchestrates explicit camera permission request BEFORE starting ZXing decode,
 * with strict post-await cancellation checks so stale requests after tab hide,
 * modal close, unmount, or stop can NEVER keep a camera stream alive.
 */
export async function runCameraScanSession<
  TStream extends StreamLike,
  TControls extends { stop: () => void },
>(deps: CameraScanSessionDeps<TStream, TControls>): Promise<'started' | 'cancelled' | 'error'> {
  let stream: TStream | null = null;
  let controls: TControls | null = null;
  let decodedOnce = false;

  deps.onPermissionChange('requesting');

  try {
    stream = await deps.getUserMedia();

    // Immediately verify component is still mounted, tab is visible, and session ID is still current.
    if (!deps.isSessionActive()) {
      stopStreamTracks(stream);
      deps.onCancelled();
      return 'cancelled';
    }

    deps.onPermissionChange('granted');
    deps.onStreamAcquired(stream);

    // Only start ZXing AFTER explicit browser permission & active stream acquisition.
    controls = await deps.startDecode(stream, (decodedText) => {
      if (decodedOnce || !deps.isSessionActive()) return;
      decodedOnce = true;
      stopStreamTracks(stream);
      deps.onDecoded(decodedText);
    });

    // Re-check after decoder initialization completes.
    if (!deps.isSessionActive()) {
      try {
        controls.stop();
      } catch {
        // Ignore stop errors during cleanup.
      }
      stopStreamTracks(stream);
      deps.onCancelled();
      return 'cancelled';
    }

    deps.onControlsAcquired(controls);
    deps.onScanningStarted();
    return 'started';
  } catch (err) {
    if (controls) {
      try {
        controls.stop();
      } catch {
        // Ignore stop errors during cleanup.
      }
    }
    stopStreamTracks(stream);

    if (!deps.isSessionActive()) {
      deps.onCancelled();
      return 'cancelled';
    }

    const code = classifyCameraError(err);
    deps.onError(code, errorCodeToPermissionState(code));
    return 'error';
  }
}

function getPermissionBadgeClass(state: CameraPermissionState): string {
  switch (state) {
    case 'granted':
      return 'border-emerald-300/70 bg-emerald-50 text-emerald-800 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-200';
    case 'requesting':
      return 'border-[#b89024]/40 bg-[#D4AF37]/12 text-[#8a680d] dark:border-[#D4AF37]/35 dark:text-[#E2C15A]';
    case 'denied':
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
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const sessionSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const onDecodedRef = useRef(onDecoded);
  onDecodedRef.current = onDecoded;

  const [status, setStatus] = useState<'idle' | 'starting' | 'scanning'>('idle');
  const [permissionState, setPermissionState] = useState<CameraPermissionState>('not_requested');
  const [errorCode, setErrorCode] = useState<CameraScannerErrorCode | null>(null);

  const releaseActiveResources = useCallback(() => {
    if (controlsRef.current) {
      try {
        controlsRef.current.stop();
      } catch {
        // Ignore stop errors during cleanup.
      }
      controlsRef.current = null;
    }

    if (activeStreamRef.current) {
      stopStreamTracks(activeStreamRef.current);
      activeStreamRef.current = null;
    }

    stopMediaStreamOnVideo(videoRef.current);
  }, []);

  const invalidateSessionAndRelease = useCallback(() => {
    // Advance session token so any pending getUserMedia / ZXing promise immediately aborts on resolution.
    sessionSeqRef.current += 1;
    releaseActiveResources();
  }, [releaseActiveResources]);

  const stopScanning = useCallback(() => {
    invalidateSessionAndRelease();
    if (mountedRef.current) {
      setStatus('idle');
    }
  }, [invalidateSessionAndRelease]);

  // Query real browser permission state when supported (never fakes or forces permission prompts).
  useEffect(() => {
    let active = true;
    let statusObj: PermissionStatus | null = null;

    const applyPermission = (state: PermissionState) => {
      if (!active || !mountedRef.current) return;
      if (state === 'granted') setPermissionState('granted');
      else if (state === 'denied') setPermissionState('denied');
      else setPermissionState('not_requested');
    };

    const handleChange = () => {
      if (statusObj) applyPermission(statusObj.state);
    };

    if (
      typeof navigator !== 'undefined' &&
      navigator.permissions &&
      typeof navigator.permissions.query === 'function'
    ) {
      void navigator.permissions
        .query({ name: 'camera' as PermissionName })
        .then((res) => {
          if (!active) return;
          statusObj = res;
          applyPermission(res.state);
          res.addEventListener?.('change', handleChange);
        })
        .catch(() => {
          // Browsers like older Safari may not support querying 'camera'; keep 'not_requested'.
        });
    }

    return () => {
      active = false;
      statusObj?.removeEventListener?.('change', handleChange);
    };
  }, []);

  const startScanning = useCallback(async () => {
    if (disabled || status === 'starting' || status === 'scanning') return;
    setErrorCode(null);

    if (typeof window === 'undefined' || !window.isSecureContext) {
      setErrorCode('insecure_context');
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setErrorCode('unsupported');
      return;
    }

    if (typeof document !== 'undefined' && document.hidden) {
      return;
    }

    const videoEl = videoRef.current;
    if (!videoEl) {
      setErrorCode('unsupported');
      return;
    }

    // Ensure at most one active stream and invalidate any stale attempt.
    invalidateSessionAndRelease();
    const sessionId = sessionSeqRef.current;
    const isSessionActive = () =>
      mountedRef.current &&
      sessionSeqRef.current === sessionId &&
      (typeof document === 'undefined' || !document.hidden);

    setStatus('starting');

    await runCameraScanSession<MediaStream, IScannerControls>({
      getUserMedia: () =>
        navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
          },
        }),
      startDecode: async (stream, onResult) => {
        videoEl.srcObject = stream;
        const reader = new BrowserQRCodeReader();
        return reader.decodeFromStream(stream, videoEl, (result) => {
          if (!result) return;
          onResult(result.getText());
        });
      },
      isSessionActive,
      onPermissionChange: (nextState) => {
        if (mountedRef.current && sessionSeqRef.current === sessionId) {
          setPermissionState(nextState);
        }
      },
      onStreamAcquired: (stream) => {
        activeStreamRef.current = stream;
      },
      onControlsAcquired: (controls) => {
        controlsRef.current = controls;
      },
      onScanningStarted: () => {
        if (mountedRef.current && sessionSeqRef.current === sessionId) {
          setStatus('scanning');
        }
      },
      onDecoded: (rawText) => {
        // Immediately invalidate session & release all tracks before validating. Never log/store rawText.
        invalidateSessionAndRelease();
        if (mountedRef.current) {
          setStatus('idle');
        }
        void onDecodedRef.current(rawText);
      },
      onCancelled: () => {
        releaseActiveResources();
        if (mountedRef.current) {
          setStatus('idle');
        }
      },
      onError: (code, mappedPermission) => {
        releaseActiveResources();
        if (mountedRef.current && sessionSeqRef.current === sessionId) {
          if (mappedPermission) {
            setPermissionState(mappedPermission);
          }
          setStatus('idle');
          setErrorCode(code);
        }
      },
    });
  }, [disabled, invalidateSessionAndRelease, releaseActiveResources, status]);

  // Release camera and invalidate pending permission requests on unmount, tab hide, or page leave.
  useEffect(() => {
    mountedRef.current = true;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopScanning();
      }
    };
    const handlePageHide = () => {
      invalidateSessionAndRelease();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      mountedRef.current = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      invalidateSessionAndRelease();
    };
  }, [invalidateSessionAndRelease, stopScanning]);

  useEffect(() => {
    if (disabled && (status === 'scanning' || status === 'starting')) {
      stopScanning();
    }
  }, [disabled, status, stopScanning]);

  const PermissionIcon =
    permissionState === 'granted'
      ? CheckCircle2
      : permissionState === 'requesting'
        ? Loader2
        : permissionState === 'denied' ||
            permissionState === 'no_camera' ||
            permissionState === 'camera_busy'
          ? ShieldAlert
          : ShieldQuestion;

  return (
    <div className="space-y-3 rounded-lg border border-[#b89024]/30 bg-slate-50/70 p-3 dark:border-[#D4AF37]/25 dark:bg-slate-800/40">
      {/* Real Browser Camera Permission Status */}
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
          <span>{labels.permissionStates[permissionState]}</span>
        </span>
      </div>

      <p className="text-xs text-slate-600 dark:text-slate-300">{labels.permissionHint}</p>

      <div className="relative overflow-hidden rounded-lg border border-[#b89024]/25 bg-slate-950">
        <video
          ref={videoRef}
          className={`aspect-video w-full object-cover ${
            status === 'scanning' ? 'block' : 'hidden'
          }`}
          playsInline
          muted
          autoPlay
        />

        {status !== 'scanning' && (
          <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 px-4 text-center text-slate-300">
            {status === 'starting' ? (
              <>
                <Loader2 className="h-7 w-7 animate-spin text-[#E2C15A]" />
                <span className="text-xs">
                  {permissionState === 'requesting'
                    ? labels.permissionStates.requesting
                    : labels.starting}
                </span>
              </>
            ) : (
              <>
                <Camera className="h-8 w-8 text-[#D4AF37]/80" />
                <span className="text-xs text-slate-400">{labels.permissionHint}</span>
              </>
            )}
          </div>
        )}

        {status === 'scanning' && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-44 w-44 rounded-xl border-2 border-[#D4AF37] shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
          </div>
        )}
      </div>

      {status === 'scanning' && (
        <p className="text-xs font-medium text-[#8a680d] dark:text-[#E2C15A]">
          {labels.scanningHint}
        </p>
      )}

      {permissionState === 'denied' && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{labels.deniedInstructions}</span>
        </div>
      )}

      {errorCode && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-300/60 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{labels.errors[errorCode]}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={disabled || status === 'starting' || status === 'scanning'}
          onClick={() => void startScanning()}
          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-1.5 text-xs font-semibold text-[#070709] transition-colors hover:bg-[#E2C15A] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Camera className="h-3.5 w-3.5" />
          <span>{labels.startButton}</span>
        </button>

        <button
          type="button"
          disabled={status === 'idle'}
          onClick={stopScanning}
          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[#b89024]/30 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-[#D4AF37]/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#D4AF37]/25 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-[#D4AF37]/12"
        >
          <CameraOff className="h-3.5 w-3.5" />
          <span>{labels.stopButton}</span>
        </button>
      </div>
    </div>
  );
}
