import type { CameraAvailability, DevicePlatformPort } from '@/src/types/device';

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
  };
}

export function detectCapacitorAndroidRuntime(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    const cap = (window as CapacitorWindow).Capacitor;
    return Boolean(cap?.isNativePlatform?.() && cap?.getPlatform?.() === 'android');
  } catch {
    return false;
  }
}

export class WebCapacitorDeviceService implements DevicePlatformPort {
  readonly runtime: 'web' | 'capacitor_android';

  constructor() {
    this.runtime = detectCapacitorAndroidRuntime() ? 'capacitor_android' : 'web';
  }

  async checkCameraSupport(): Promise<CameraAvailability> {
    try {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        return 'unsupported';
      }

      if (navigator.permissions && typeof navigator.permissions.query === 'function') {
        try {
          const permStatus = await navigator.permissions.query({
            name: 'camera' as PermissionName,
          });
          if (permStatus.state === 'denied') {
            return 'permission_denied';
          }
        } catch {
          // Some WebViews do not support querying the 'camera' permission; continue safely.
        }
      }

      if (typeof navigator.mediaDevices.enumerateDevices === 'function') {
        const devices = await navigator.mediaDevices.enumerateDevices();
        if (devices.length > 0 && !devices.some((d) => d.kind === 'videoinput')) {
          return 'no_device';
        }
      }

      return 'available';
    } catch {
      return 'unsupported';
    }
  }

  canTriggerHaptics(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  }

  triggerLightImpact(): void {
    if (!this.canTriggerHaptics()) {
      return;
    }
    try {
      navigator.vibrate(18);
    } catch {
      // Ignore vibration failures on unsupported devices/WebViews.
    }
  }
}

export const deviceService = new WebCapacitorDeviceService();
