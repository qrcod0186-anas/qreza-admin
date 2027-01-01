import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Loader2,
  Settings,
  ShieldAlert,
  ShieldQuestion,
} from 'lucide-react';
import { useLanguage } from '@/src/i18n/LanguageContext';
import {
  checkNativeCameraPermission,
  isNativeAndroidCameraBridgeAvailable,
  logNativeCameraDiag,
  openNativeAppSettings,
  requestNativeCameraPermission,
  subscribeNativeCameraPermissionChange,
  type NativeCameraPermissionResult,
} from '@/src/native/cameraPermission';

const PRIMARY_CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: {
    facingMode: { ideal: 'environment' },
    width: { ideal: 1280 },
    height: { ideal: 720 },
  },
};

const FALLBACK_CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: {
    facingMode: 'environment',
  },
};

const SCAN_INTERVAL_MS = 150;
const MAX_CANVAS_DIMENSION = 1280;
const GET_USER_MEDIA_TIMEOUT_MS = 12_000;

function formatDiagError(err: unknown): string {
  if (err instanceof Error) {
    const withConstraint = err as Error & { constraint?: string };
    const parts = [
      `name=${err.name || 'Error'}`,
      `message=${(err.message || '').replace(/\s+/g, ' ').slice(0, 300)}`,
    ];
    if (withConstraint.constraint) {
      parts.push(`constraint=${withConstraint.constraint}`);
    }
    if (err.stack) {
      parts.push(`stack=${err.stack.replace(/\s+/g, ' ').slice(0, 350)}`);
    }
    return parts.join(' ');
  }
  if (err && typeof err === 'object') {
    const name = 'name' in err ? String((err as { name: unknown }).name) : 'object';
    const message = 'message' in err ? String((err as { message: unknown }).message) : '';
    return `name=${name} message=${message.replace(/\s+/g, ' ').slice(0, 300)}`;
  }
  return `value=${String(err).replace(/\s+/g, ' ').slice(0, 200)}`;
}

function logCamDiag(
  attemptId: string,
  stage: string,
  detail = '',
  level: 'info' | 'warn' | 'error' = 'info',
): void {
  logNativeCameraDiag(attemptId, stage, detail, level);
}

export function isConstraintError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err && typeof err.name === 'string' ? err.name : '';
  return name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError';
}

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
    case 'TimeoutError':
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

export interface ScannerControls {
  stop: () => void;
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
  try {
    videoEl.pause();
  } catch {
    // Ignore pause errors during cleanup.
  }
  const srcObject = videoEl.srcObject;
  if (srcObject && typeof MediaStream !== 'undefined' && srcObject instanceof MediaStream) {
    stopStreamTracks(srcObject);
  }
  videoEl.srcObject = null;
}

/**
 * Acquires camera stream using primary 1280x720 ideal rear constraints, falling back
 * cleanly to `{ facingMode: 'environment' }` if unsupported, and protecting against
 * permanently pending WebView promises with an explicit timeout that cleans up late streams.
 */
async function acquireCameraStreamWithFallback(
  attemptId: string,
  isSessionActive: () => boolean,
): Promise<MediaStream> {
  const requestWithTimeout = (
    constraints: MediaStreamConstraints,
    label: 'primary' | 'fallback',
  ): Promise<MediaStream> =>
    new Promise<MediaStream>((resolve, reject) => {
      let settled = false;
      const timerId = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        logCamDiag(attemptId, `getUserMedia_timeout_${label}`, `timeoutMs=${GET_USER_MEDIA_TIMEOUT_MS}`, 'error');
        const timeoutErr = new Error('Camera stream request timed out.');
        timeoutErr.name = 'TimeoutError';
        reject(timeoutErr);
      }, GET_USER_MEDIA_TIMEOUT_MS);

      navigator.mediaDevices
        .getUserMedia(constraints)
        .then((stream) => {
          window.clearTimeout(timerId);
          if (settled || !isSessionActive()) {
            stopStreamTracks(stream);
            if (!settled) {
              settled = true;
              resolve(stream);
            }
            return;
          }
          settled = true;
          resolve(stream);
        })
        .catch((err) => {
          window.clearTimeout(timerId);
          if (settled) return;
          settled = true;
          reject(err);
        });
    });

  try {
    logCamDiag(attemptId, 'getUserMedia_primary_call', 'facingMode=ideal:environment 1280x720');
    return await requestWithTimeout(PRIMARY_CAMERA_CONSTRAINTS, 'primary');
  } catch (err) {
    if (!isSessionActive() || !isConstraintError(err)) {
      throw err;
    }
    logCamDiag(attemptId, 'getUserMedia_constraint_fallback', formatDiagError(err), 'warn');
    return await requestWithTimeout(FALLBACK_CAMERA_CONSTRAINTS, 'fallback');
  }
}

export interface CameraScanSessionDeps<TStream extends StreamLike, TControls extends ScannerControls> {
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
  attemptId?: string;
  /** Skip resetting UI back to 'requesting' when native Android permission is already granted. */
  skipRequestingState?: boolean;
}

/**
 * Orchestrates camera acquisition and jsQR canvas decoding with strict post-await
 * cancellation checks so stale requests after tab hide, modal close, unmount,
 * timeout, or stop can NEVER keep a camera stream alive.
 */
export async function runCameraScanSession<
  TStream extends StreamLike,
  TControls extends ScannerControls,
>(deps: CameraScanSessionDeps<TStream, TControls>): Promise<'started' | 'cancelled' | 'error'> {
  const diagAttempt = deps.attemptId ?? 'no-id';
  let stream: TStream | null = null;
  let controls: TControls | null = null;
  let decodedOnce = false;

  logCamDiag(diagAttempt, 'runCameraScanSession_enter');
  if (!deps.skipRequestingState) {
    deps.onPermissionChange('requesting');
  }

  try {
    logCamDiag(diagAttempt, 'getUserMedia_call');
    stream = await deps.getUserMedia();
    logCamDiag(diagAttempt, 'getUserMedia_resolved', `tracks=${stream.getTracks().length}`);

    if (!deps.isSessionActive()) {
      logCamDiag(diagAttempt, 'session_inactive_after_getUserMedia', '', 'warn');
      stopStreamTracks(stream);
      deps.onCancelled();
      return 'cancelled';
    }

    deps.onPermissionChange('granted');
    deps.onStreamAcquired(stream);

    logCamDiag(diagAttempt, 'startDecode_call');
    controls = await deps.startDecode(stream, (decodedText) => {
      if (decodedOnce || !deps.isSessionActive()) return;
      decodedOnce = true;
      logCamDiag(diagAttempt, 'jsqr_decoded_callback', `hasPayload=${decodedText.length > 0}`);
      try {
        controls?.stop();
      } catch {
        // Ignore stop errors during cleanup.
      }
      stopStreamTracks(stream);
      deps.onDecoded(decodedText);
    });
    logCamDiag(diagAttempt, 'startDecode_resolved');

    if (!deps.isSessionActive()) {
      logCamDiag(diagAttempt, 'session_inactive_after_startDecode', '', 'warn');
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
    logCamDiag(diagAttempt, 'scanning_started');
    return 'started';
  } catch (err) {
    logCamDiag(diagAttempt, 'runCameraScanSession_catch', formatDiagError(err), 'error');
    if (controls) {
      try {
        controls.stop();
      } catch {
        // Ignore stop errors during cleanup.
      }
    }
    stopStreamTracks(stream);

    if (!deps.isSessionActive()) {
      logCamDiag(diagAttempt, 'session_inactive_in_catch', '', 'warn');
      deps.onCancelled();
      return 'cancelled';
    }

    const code = classifyCameraError(err);
    logCamDiag(diagAttempt, 'runCameraScanSession_error_classified', `code=${code}`, 'error');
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
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const controlsRef = useRef<ScannerControls | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const sessionSeqRef = useRef(0);
  const startingLockRef = useRef(false);
  const mountedRef = useRef(true);
  const resumeAfterSettingsRef = useRef(false);
  const currentAttemptIdRef = useRef('init');
  const onDecodedRef = useRef(onDecoded);
  onDecodedRef.current = onDecoded;

  const [status, setStatus] = useState<'idle' | 'starting' | 'scanning'>('idle');
  const [permissionState, setPermissionState] = useState<CameraPermissionState>('not_requested');
  const [errorCode, setErrorCode] = useState<CameraScannerErrorCode | null>(null);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);

  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const statusRef = useRef(status);
  statusRef.current = status;
  const startScanningRef = useRef<() => Promise<void>>(async () => {});

  const isNativeAndroid = isNativeAndroidCameraBridgeAvailable();
  const fallbackLabels = {
    permanentlyDeniedState: isAr ? 'مرفوض بشكل دائم' : 'Permanently denied',
    nativeDeniedRationale: isAr
      ? 'يحتاج التطبيق إلى صلاحية الكاميرا لمسح رمز QR فقط. لن يتم طلب صلاحية الميكروفون أو الموقع. اضغط «بدء المسح» لمنح الصلاحية.'
      : 'Camera permission is required solely to scan QR codes (no microphone or location is requested). Tap Start Scan to grant permission.',
    permanentlyDeniedInstructions: isAr
      ? 'تم رفض صلاحية الكاميرا بشكل دائم. افتح إعدادات التطبيق ← الأذونات ← الكاميرا ← اختيار «سماح أثناء استخدام التطبيق»، ثم عُد إلى التطبيق وسيتم فحص الصلاحية واستئناف المسح تلقائيًا.'
      : 'Camera permission was permanently denied. Open App Settings → Permissions → Camera → Allow while using the app, then return to resume scanning automatically.',
    openSettingsButton: isAr ? 'فتح إعدادات التطبيق' : 'Open App Settings',
    openSettingsError: isAr
      ? 'تعذر فتح إعدادات التطبيق تلقائيًا. يرجى فتح إعدادات الهاتف ← التطبيقات ← QREZA Admin ← الأذونات ← الكاميرا.'
      : 'Could not open app settings automatically. Please open Settings → Apps → QREZA Admin → Permissions → Camera.',
  };

  const mapNativePermissionState = useCallback(
    (res: NativeCameraPermissionResult): CameraPermissionState => {
      if (res.granted || res.status === 'granted') return 'granted';
      if (res.permanentlyDenied || res.status === 'permanently_denied') return 'permanently_denied';
      if (res.status === 'denied') return 'denied';
      return 'not_requested';
    },
    [],
  );

  const cancelFrameLoop = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const releaseActiveResources = useCallback(() => {
    cancelFrameLoop();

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

    if (canvasRef.current) {
      canvasRef.current.width = 0;
      canvasRef.current.height = 0;
    }
  }, [cancelFrameLoop]);

  const invalidateSessionAndRelease = useCallback(() => {
    sessionSeqRef.current += 1;
    startingLockRef.current = false;
    releaseActiveResources();
  }, [releaseActiveResources]);

  const stopScanning = useCallback(() => {
    invalidateSessionAndRelease();
    if (mountedRef.current) {
      setStatus('idle');
    }
  }, [invalidateSessionAndRelease]);

  // Query real native Android (or browser) camera permission state on mount.
  useEffect(() => {
    let active = true;
    let statusObj: PermissionStatus | null = null;
    let removeNativeListener: (() => void) | null = null;

    if (isNativeAndroid) {
      const applyNativeResult = (source: string, res: NativeCameraPermissionResult) => {
        if (!active || !mountedRef.current) return;
        const mapped = mapNativePermissionState(res);
        logCamDiag(
          currentAttemptIdRef.current,
          source,
          `status=${res.status} granted=${res.granted} canRequestAgain=${res.canRequestAgain} permanentlyDenied=${res.permanentlyDenied} mapped=${mapped}`,
        );
        setPermissionState(mapped);
        if (mapped === 'granted') {
          setErrorCode((prev) => (prev === 'permission_denied' ? null : prev));
          setSettingsNotice(null);
          if (resumeAfterSettingsRef.current && !disabledRef.current && statusRef.current === 'idle') {
            resumeAfterSettingsRef.current = false;
            void startScanningRef.current();
          }
        }
      };

      void checkNativeCameraPermission(currentAttemptIdRef.current)
        .then((res) => {
          if (res) applyNativeResult('mount_check_result', res);
        })
        .catch((err) => {
          logCamDiag(currentAttemptIdRef.current, 'mount_check_error', formatDiagError(err), 'error');
        });

      void subscribeNativeCameraPermissionChange((res) => {
        applyNativeResult('native_permission_event', res);
      }).then((cleanup) => {
        if (!active) {
          cleanup?.();
        } else {
          removeNativeListener = cleanup;
        }
      });

      return () => {
        active = false;
        removeNativeListener?.();
      };
    }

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
  }, [isNativeAndroid, mapNativePermissionState]);

  const startScanning = useCallback(async () => {
    const attemptId = `scan-${Date.now()}-${sessionSeqRef.current + 1}`;
    currentAttemptIdRef.current = attemptId;
    const hasMediaDevices = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices);
    const hasGetUserMedia =
      hasMediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function';
    logCamDiag(
      attemptId,
      'scan_button_clicked',
      `disabled=${disabled} status=${status} locked=${startingLockRef.current} permissionState=${permissionState} isNativeAndroid=${isNativeAndroid} isSecureContext=${typeof window !== 'undefined' && window.isSecureContext} hasMediaDevices=${hasMediaDevices} hasGetUserMedia=${hasGetUserMedia} hidden=${typeof document !== 'undefined' && document.hidden} hasVideoEl=${Boolean(videoRef.current)}`,
    );

    if (disabled || status === 'starting' || status === 'scanning' || startingLockRef.current) {
      return;
    }

    setErrorCode(null);
    setSettingsNotice(null);

    if (typeof window === 'undefined' || !window.isSecureContext) {
      logCamDiag(attemptId, 'guard_insecure_context', '', 'error');
      setErrorCode('insecure_context');
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      logCamDiag(attemptId, 'guard_unsupported', '', 'error');
      setErrorCode('unsupported');
      return;
    }

    if (typeof document !== 'undefined' && document.hidden) {
      logCamDiag(attemptId, 'guard_document_hidden', '', 'warn');
      return;
    }

    const videoEl = videoRef.current;
    if (!videoEl) {
      logCamDiag(attemptId, 'guard_missing_video_el', '', 'error');
      setErrorCode('unsupported');
      return;
    }

    // Ensure at most one active camera session and invalidate any stale attempt.
    invalidateSessionAndRelease();
    startingLockRef.current = true;
    const sessionId = sessionSeqRef.current;
    const isSessionActive = () =>
      mountedRef.current &&
      sessionSeqRef.current === sessionId &&
      (typeof document === 'undefined' || !document.hidden);

    setStatus('starting');

    let nativePermissionGranted = false;

    try {
      // On Android APK, explicitly request native runtime CAMERA permission BEFORE calling getUserMedia.
      if (isNativeAndroid) {
        setPermissionState('requesting');
        try {
          logCamDiag(attemptId, 'native_request_call');
          const nativeResult = await requestNativeCameraPermission(attemptId);
          logCamDiag(
            attemptId,
            'native_request_resolved',
            nativeResult
              ? `status=${nativeResult.status} granted=${nativeResult.granted} canRequestAgain=${nativeResult.canRequestAgain} permanentlyDenied=${nativeResult.permanentlyDenied}`
              : 'result=null',
          );
          if (!isSessionActive()) {
            logCamDiag(attemptId, 'session_inactive_after_native_request', '', 'warn');
            if (mountedRef.current) setStatus('idle');
            return;
          }
          if (nativeResult) {
            const mapped = mapNativePermissionState(nativeResult);
            setPermissionState(mapped);
            if (!nativeResult.granted) {
              logCamDiag(attemptId, 'native_request_not_granted', `mapped=${mapped}`, 'warn');
              setStatus('idle');
              setErrorCode('permission_denied');
              return;
            }
            nativePermissionGranted = true;
          }
        } catch (err) {
          logCamDiag(attemptId, 'native_request_error', formatDiagError(err), 'error');
          if (!isSessionActive()) {
            if (mountedRef.current) setStatus('idle');
            return;
          }
          setPermissionState('denied');
          setStatus('idle');
          setErrorCode('permission_denied');
          return;
        }
      }

      await runCameraScanSession<MediaStream, ScannerControls>({
        attemptId,
        skipRequestingState: nativePermissionGranted,
        getUserMedia: () => acquireCameraStreamWithFallback(attemptId, isSessionActive),
        startDecode: async (stream, onResult) => {
          const videoTracks = stream.getVideoTracks();
          const firstTrack = videoTracks[0];
          logCamDiag(
            attemptId,
            'jsqr_prepare_stream',
            `videoTracks=${videoTracks.length} readyState=${firstTrack?.readyState ?? 'none'} enabled=${firstTrack?.enabled ?? false} muted=${firstTrack?.muted ?? false}`,
          );

          videoEl.srcObject = stream;
          videoEl.playsInline = true;
          videoEl.muted = true;
          try {
            await videoEl.play();
            logCamDiag(
              attemptId,
              'video_play_resolved',
              `videoW=${videoEl.videoWidth} videoH=${videoEl.videoHeight} readyState=${videoEl.readyState} paused=${videoEl.paused}`,
            );
          } catch (playErr) {
            logCamDiag(attemptId, 'video_play_error', formatDiagError(playErr), 'error');
            throw playErr;
          }

          if (!canvasRef.current) {
            canvasRef.current = document.createElement('canvas');
          }
          const canvas = canvasRef.current;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) {
            throw new Error('Unable to acquire 2D canvas context for QR decoding.');
          }

          let stopped = false;
          let lastScanAt = 0;
          let firstFrameLogged = false;

          const stopLoop = () => {
            stopped = true;
            cancelFrameLoop();
          };

          const scanFrame = (timestamp: number) => {
            if (stopped || !isSessionActive()) {
              stopLoop();
              return;
            }

            if (timestamp - lastScanAt >= SCAN_INTERVAL_MS) {
              lastScanAt = timestamp;
              const srcW = videoEl.videoWidth;
              const srcH = videoEl.videoHeight;

              if (videoEl.readyState >= videoEl.HAVE_CURRENT_DATA && srcW > 0 && srcH > 0) {
                const scale = Math.min(1, MAX_CANVAS_DIMENSION / Math.max(srcW, srcH));
                const targetW = Math.max(1, Math.round(srcW * scale));
                const targetH = Math.max(1, Math.round(srcH * scale));

                if (canvas.width !== targetW || canvas.height !== targetH) {
                  canvas.width = targetW;
                  canvas.height = targetH;
                }

                try {
                  ctx.drawImage(videoEl, 0, 0, targetW, targetH);
                  const imageData = ctx.getImageData(0, 0, targetW, targetH);
                  if (!firstFrameLogged) {
                    firstFrameLogged = true;
                    logCamDiag(
                      attemptId,
                      'jsqr_first_frame_scanned',
                      `videoW=${srcW} videoH=${srcH} canvasW=${targetW} canvasH=${targetH}`,
                    );
                  }

                  const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
                    inversionAttempts: 'attemptBoth',
                  });
                  if (decoded && decoded.data && decoded.data.trim().length > 0) {
                    stopLoop();
                    onResult(decoded.data);
                    return;
                  }
                } catch (frameErr) {
                  logCamDiag(attemptId, 'jsqr_frame_error', formatDiagError(frameErr), 'warn');
                }
              }
            }

            rafIdRef.current = requestAnimationFrame(scanFrame);
          };

          rafIdRef.current = requestAnimationFrame(scanFrame);
          logCamDiag(attemptId, 'jsqr_frame_loop_started', `intervalMs=${SCAN_INTERVAL_MS}`);

          return { stop: stopLoop };
        },
        isSessionActive,
        onPermissionChange: (nextState) => {
          logCamDiag(attemptId, 'ui_permission_state_change', `next=${nextState}`);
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
          // Immediately invalidate session, stop frame loop, and release all tracks. Never log/store rawText.
          invalidateSessionAndRelease();
          if (mountedRef.current) {
            setStatus('idle');
          }
          void onDecodedRef.current(rawText);
        },
        onCancelled: () => {
          logCamDiag(attemptId, 'session_onCancelled', '', 'warn');
          releaseActiveResources();
          if (mountedRef.current) {
            setStatus('idle');
          }
        },
        onError: (code, mappedPermission) => {
          logCamDiag(
            attemptId,
            'session_onError',
            `code=${code} mappedPermission=${mappedPermission ?? 'null'}`,
            'error',
          );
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
    } finally {
      if (sessionSeqRef.current === sessionId) {
        startingLockRef.current = false;
      }
    }
  }, [
    cancelFrameLoop,
    disabled,
    invalidateSessionAndRelease,
    isNativeAndroid,
    mapNativePermissionState,
    permissionState,
    releaseActiveResources,
    status,
  ]);
  startScanningRef.current = startScanning;

  const handleOpenAppSettings = useCallback(async () => {
    setSettingsNotice(null);
    resumeAfterSettingsRef.current = true;
    try {
      const opened = await openNativeAppSettings();
      if (!opened && mountedRef.current) {
        resumeAfterSettingsRef.current = false;
        setSettingsNotice(labels.openSettingsError ?? fallbackLabels.openSettingsError);
      }
    } catch {
      if (mountedRef.current) {
        resumeAfterSettingsRef.current = false;
        setSettingsNotice(labels.openSettingsError ?? fallbackLabels.openSettingsError);
      }
    }
  }, [fallbackLabels.openSettingsError, labels.openSettingsError]);

  // Re-check native camera permission when returning from Android App Settings and resume cleanly.
  const recheckNativePermissionOnReturn = useCallback(async () => {
    if (!isNativeAndroid || !mountedRef.current) return;
    try {
      const res = await checkNativeCameraPermission(currentAttemptIdRef.current);
      if (!res || !mountedRef.current) return;
      const mapped = mapNativePermissionState(res);
      logCamDiag(
        currentAttemptIdRef.current,
        'return_recheck_result',
        `status=${res.status} granted=${res.granted} mapped=${mapped}`,
      );
      setPermissionState(mapped);
      if (mapped === 'granted') {
        setErrorCode((prev) => (prev === 'permission_denied' ? null : prev));
        setSettingsNotice(null);
        if (resumeAfterSettingsRef.current && !disabled && status === 'idle') {
          resumeAfterSettingsRef.current = false;
          void startScanning();
        }
      }
    } catch {
      // Ignore transient resume check failures.
    }
  }, [disabled, isNativeAndroid, mapNativePermissionState, startScanning, status]);

  // Release camera and invalidate pending requests on unmount, tab hide, or page leave.
  useEffect(() => {
    mountedRef.current = true;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopScanning();
      } else {
        void recheckNativePermissionOnReturn();
      }
    };
    const handleWindowFocus = () => {
      if (!document.hidden) {
        void recheckNativePermissionOnReturn();
      }
    };
    const handlePageHide = () => {
      invalidateSessionAndRelease();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      mountedRef.current = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      invalidateSessionAndRelease();
      canvasRef.current = null;
    };
  }, [invalidateSessionAndRelease, recheckNativePermissionOnReturn, stopScanning]);

  useEffect(() => {
    if (disabled && (status === 'scanning' || status === 'starting')) {
      stopScanning();
    }
  }, [disabled, status, stopScanning]);

  const permissionStatusText =
    permissionState === 'permanently_denied'
      ? (labels.permissionStates.permanently_denied ?? fallbackLabels.permanentlyDeniedState)
      : labels.permissionStates[permissionState];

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
      {/* Real Android / Browser Camera Permission Status */}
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
        {/* Keep video mounted in layout (opacity-0 when idle/starting) so Android WebView reliably starts playback */}
        <video
          ref={videoRef}
          className={`h-full w-full object-cover transition-opacity duration-150 ${
            status === 'scanning' ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
          playsInline
          muted
          autoPlay
        />

        {status !== 'scanning' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-slate-300">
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

      {(permissionState === 'denied' || permissionState === 'permanently_denied') && (
        <div
          role="alert"
          className="space-y-2 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {isNativeAndroid
                ? permissionState === 'permanently_denied'
                  ? (labels.permanentlyDeniedInstructions ??
                    fallbackLabels.permanentlyDeniedInstructions)
                  : (labels.nativeDeniedRationale ?? fallbackLabels.nativeDeniedRationale)
                : labels.deniedInstructions}
            </span>
          </div>
          {isNativeAndroid && permissionState === 'permanently_denied' && (
            <button
              type="button"
              onClick={() => void handleOpenAppSettings()}
              className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-amber-500/50 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-500/40 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-900/40"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>{labels.openSettingsButton ?? fallbackLabels.openSettingsButton}</span>
            </button>
          )}
        </div>
      )}

      {settingsNotice && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{settingsNotice}</span>
        </div>
      )}

      {errorCode && !(isNativeAndroid && errorCode === 'permission_denied') && (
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
