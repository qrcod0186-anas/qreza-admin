import { useCallback, useEffect, useRef, useState } from 'react';
import { deviceService } from '@/src/services/deviceService';
import type { CameraAvailability, ScannerStatus } from '@/src/types/device';
import { captureVideoFrameToCanvas, decodeCanvasQr } from '@/src/utils/qrDecoder';

export const SCAN_INTERVAL_MS = 150;
export const NO_CODE_HINT_DELAY_MS = 3500;

export interface UseCameraScannerOptions {
  onQrDetected?: (rawValue: string) => void;
  disabled?: boolean;
}

export function mapAvailabilityToScannerStatus(availability: CameraAvailability): ScannerStatus {
  if (
    availability === 'permission_denied' ||
    availability === 'no_device' ||
    availability === 'unsupported'
  ) {
    return availability;
  }
  return 'idle';
}

function getErrorName(error: unknown): string {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return error.name;
  }
  if (error && typeof error === 'object' && 'name' in error && typeof error.name === 'string') {
    return error.name;
  }
  return '';
}

function getAvailabilityErrorMessage(availability: CameraAvailability): string {
  switch (availability) {
    case 'permission_denied':
      return 'تم رفض إذن الكاميرا. يرجى السماح بالوصول إلى الكاميرا من إعدادات التطبيق أو المتصفح ثم المحاولة مرة أخرى.';
    case 'no_device':
      return 'لم يتم العثور على كاميرا متاحة على هذا الجهاز.';
    case 'unsupported':
    default:
      return 'المتصفح أو WebView الحالي لا يدعم تشغيل الكاميرا مباشرة.';
  }
}

export async function requestRearCameraStream(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
  } catch (err) {
    const name = getErrorName(err);
    if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
      return await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
    }
    throw err;
  }
}

export function useCameraScanner(options: UseCameraScannerOptions = {}) {
  const { onQrDetected, disabled = false } = options;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const noCodeTimerRef = useRef<number | null>(null);
  const lastScanAtRef = useRef(0);
  const scanLockedRef = useRef(false);
  const mountedRef = useRef(true);
  const onQrDetectedRef = useRef(onQrDetected);
  onQrDetectedRef.current = onQrDetected;

  const [availability, setAvailability] = useState<CameraAvailability>('checking');
  const [scannerStatus, setScannerStatus] = useState<ScannerStatus>('idle');
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const clearScannerTimers = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (noCodeTimerRef.current !== null) {
      window.clearTimeout(noCodeTimerRef.current);
      noCodeTimerRef.current = null;
    }
  }, []);

  const stopCamera = useCallback(
    (nextStatus: ScannerStatus = 'idle') => {
      clearScannerTimers();

      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          try {
            track.stop();
          } catch {
            // Ignore individual track stop errors during cleanup.
          }
        }
        streamRef.current = null;
      }

      if (videoRef.current) {
        try {
          videoRef.current.pause();
        } catch {
          // Ignore pause errors during cleanup.
        }
        videoRef.current.srcObject = null;
      }

      canvasCtxRef.current = null;
      canvasRef.current = null;

      if (mountedRef.current) {
        setIsStreaming(false);
        setScannerStatus((prev) => {
          if (
            nextStatus === 'idle' &&
            (prev === 'permission_denied' || prev === 'no_device' || prev === 'unsupported')
          ) {
            return prev;
          }
          return nextStatus;
        });
      }
    },
    [clearScannerTimers],
  );

  const startDecodeLoop = useCallback(() => {
    scanLockedRef.current = false;
    lastScanAtRef.current = 0;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      stopCamera('error');
      if (mountedRef.current) {
        setErrorMessage('تعذر تهيئة سطح معالجة الصورة لمسح رمز QR.');
      }
      return;
    }

    canvasRef.current = canvas;
    canvasCtxRef.current = ctx;

    noCodeTimerRef.current = window.setTimeout(() => {
      if (!mountedRef.current || scanLockedRef.current) {
        return;
      }
      setScannerStatus((prev) => (prev === 'scanning' ? 'no_code_yet' : prev));
    }, NO_CODE_HINT_DELAY_MS);

    const tick = (now: number) => {
      if (!mountedRef.current || scanLockedRef.current || !streamRef.current) {
        return;
      }

      if (
        videoRef.current &&
        canvasRef.current &&
        canvasCtxRef.current &&
        now - lastScanAtRef.current >= SCAN_INTERVAL_MS
      ) {
        lastScanAtRef.current = now;
        try {
          const frame = captureVideoFrameToCanvas(
            videoRef.current,
            canvasRef.current,
            canvasCtxRef.current,
          );
          if (frame) {
            const decoded = decodeCanvasQr(canvasCtxRef.current, frame.width, frame.height);
            if (decoded) {
              scanLockedRef.current = true;
              deviceService.triggerLightImpact();
              stopCamera('detected');
              onQrDetectedRef.current?.(decoded);
              return;
            }
          }
        } catch {
          // Ignore single-frame capture/decode failures and continue scanning.
        }
      }

      rafIdRef.current = requestAnimationFrame(tick);
    };

    rafIdRef.current = requestAnimationFrame(tick);
  }, [stopCamera]);

  const startCamera = useCallback(async () => {
    if (disabled) {
      return;
    }

    stopCamera('requesting_permission');
    setErrorMessage(null);
    setScannerStatus('requesting_permission');

    const support = await deviceService.checkCameraSupport();
    if (!mountedRef.current) {
      return;
    }

    setAvailability(support);
    if (support !== 'available') {
      setScannerStatus(mapAvailabilityToScannerStatus(support));
      setErrorMessage(getAvailabilityErrorMessage(support));
      return;
    }

    try {
      const stream = await requestRearCameraStream();
      if (!mountedRef.current) {
        for (const track of stream.getTracks()) {
          try {
            track.stop();
          } catch {
            // Ignore track stop errors after unmount.
          }
        }
        return;
      }

      const videoEl = videoRef.current;
      if (!videoEl) {
        for (const track of stream.getTracks()) {
          try {
            track.stop();
          } catch {
            // Ignore track stop errors when video ref is missing.
          }
        }
        throw new Error('Video element is not mounted.');
      }

      streamRef.current = stream;
      videoEl.srcObject = stream;
      await videoEl.play();

      if (!mountedRef.current) {
        stopCamera('idle');
        return;
      }

      setAvailability('available');
      setIsStreaming(true);
      setScannerStatus('scanning');
      startDecodeLoop();
    } catch (err) {
      stopCamera('error');
      if (!mountedRef.current) {
        return;
      }

      const name = getErrorName(err);
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setAvailability('permission_denied');
        setScannerStatus('permission_denied');
        setErrorMessage(
          'تم رفض إذن الكاميرا. يرجى السماح بالوصول إلى الكاميرا ثم إعادة المحاولة.',
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setAvailability('no_device');
        setScannerStatus('no_device');
        setErrorMessage('لم يتم العثور على كاميرا متاحة على هذا الجهاز.');
      } else if (name === 'NotReadableError' || name === 'AbortError') {
        setScannerStatus('error');
        setErrorMessage('الكاميرا قيد الاستخدام من تطبيق آخر حاليًا. أغلق التطبيق الآخر وحاول مجددًا.');
      } else {
        setAvailability('unsupported');
        setScannerStatus('unsupported');
        setErrorMessage('تعذر تشغيل الكاميرا على هذا الجهاز أو المتصفح.');
      }
    }
  }, [disabled, startDecodeLoop, stopCamera]);

  useEffect(() => {
    mountedRef.current = true;
    let active = true;

    void deviceService.checkCameraSupport().then((support) => {
      if (!active || !mountedRef.current) {
        return;
      }
      setAvailability(support);
      setScannerStatus((prev) => {
        if (prev === 'idle') {
          return mapAvailabilityToScannerStatus(support);
        }
        return prev;
      });
    });

    return () => {
      active = false;
      mountedRef.current = false;
      stopCamera('idle');
    };
  }, [stopCamera]);

  return {
    videoRef,
    availability,
    scannerStatus,
    isStreaming,
    errorMessage,
    startCamera,
    stopCamera,
  };
}
