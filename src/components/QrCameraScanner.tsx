import { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserQRCodeReader, type IScannerControls } from '@zxing/browser';
import { AlertCircle, Camera, CameraOff, Loader2 } from 'lucide-react';

export type CameraScannerErrorCode =
  | 'insecure_context'
  | 'unsupported'
  | 'permission_denied'
  | 'no_camera'
  | 'camera_busy'
  | 'scan_error';

export interface QrCameraScannerLabels {
  permissionHint: string;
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

function classifyCameraError(err: unknown): CameraScannerErrorCode {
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

export function stopMediaStreamOnVideo(videoEl: HTMLVideoElement | null): void {
  if (!videoEl) return;
  const srcObject = videoEl.srcObject;
  if (srcObject && typeof MediaStream !== 'undefined' && srcObject instanceof MediaStream) {
    for (const track of srcObject.getTracks()) {
      try {
        track.stop();
      } catch {
        // Ignore track stop errors during cleanup.
      }
    }
  }
  videoEl.srcObject = null;
}

export function QrCameraScanner({
  disabled = false,
  onDecoded,
  labels,
}: QrCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const decodedOnceRef = useRef(false);
  const mountedRef = useRef(true);
  const onDecodedRef = useRef(onDecoded);
  onDecodedRef.current = onDecoded;

  const [status, setStatus] = useState<'idle' | 'starting' | 'scanning'>('idle');
  const [errorCode, setErrorCode] = useState<CameraScannerErrorCode | null>(null);

  const releaseCamera = useCallback(() => {
    if (controlsRef.current) {
      try {
        controlsRef.current.stop();
      } catch {
        // Ignore stop errors during cleanup.
      }
      controlsRef.current = null;
    }

    if (activeStreamRef.current) {
      for (const track of activeStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors during cleanup.
        }
      }
      activeStreamRef.current = null;
    }

    stopMediaStreamOnVideo(videoRef.current);
  }, []);

  const stopScanning = useCallback(() => {
    releaseCamera();
    if (mountedRef.current) {
      setStatus('idle');
    }
  }, [releaseCamera]);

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

    const videoEl = videoRef.current;
    if (!videoEl) {
      setErrorCode('unsupported');
      return;
    }

    decodedOnceRef.current = false;
    setStatus('starting');

    try {
      const reader = new BrowserQRCodeReader();
      const constraints: MediaStreamConstraints = {
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
        },
      };

      const controls = await reader.decodeFromConstraints(
        constraints,
        videoEl,
        (result) => {
          if (!result || decodedOnceRef.current || !mountedRef.current) return;
          decodedOnceRef.current = true;
          const decodedText = result.getText();
          // Release camera immediately upon successful read; never log or persist decodedText.
          releaseCamera();
          setStatus('idle');
          void onDecodedRef.current(decodedText);
        },
      );

      if (!mountedRef.current) {
        controls.stop();
        stopMediaStreamOnVideo(videoEl);
        return;
      }

      controlsRef.current = controls;
      const attachedStream = videoEl.srcObject;
      if (
        attachedStream &&
        typeof MediaStream !== 'undefined' &&
        attachedStream instanceof MediaStream
      ) {
        activeStreamRef.current = attachedStream;
      }
      setStatus('scanning');
    } catch (err) {
      releaseCamera();
      if (mountedRef.current) {
        setStatus('idle');
        setErrorCode(classifyCameraError(err));
      }
    }
  }, [disabled, releaseCamera, status]);

  // Release camera immediately on unmount, page hide, or modal close.
  useEffect(() => {
    mountedRef.current = true;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopScanning();
      }
    };
    const handlePageHide = () => {
      releaseCamera();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      mountedRef.current = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      releaseCamera();
    };
  }, [releaseCamera, stopScanning]);

  useEffect(() => {
    if (disabled && (status === 'scanning' || status === 'starting')) {
      stopScanning();
    }
  }, [disabled, status, stopScanning]);

  return (
    <div className="space-y-3 rounded-lg border border-[#b89024]/30 bg-slate-50/70 p-3 dark:border-[#D4AF37]/25 dark:bg-slate-800/40">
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
                <span className="text-xs">{labels.starting}</span>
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
