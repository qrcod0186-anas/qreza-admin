import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type NativeCameraPermissionStatus =
  | 'granted'
  | 'prompt'
  | 'denied'
  | 'permanently_denied';

export interface NativeCameraPermissionResult {
  status: NativeCameraPermissionStatus;
  granted: boolean;
  canRequestAgain: boolean;
  permanentlyDenied: boolean;
}

interface QrezaCameraPermissionPlugin {
  checkPermission(options?: { attemptId?: string }): Promise<NativeCameraPermissionResult>;
  requestPermission(options?: { attemptId?: string }): Promise<NativeCameraPermissionResult>;
  openAppSettings(): Promise<{ opened: boolean }>;
  logDiag(options: {
    attemptId: string;
    stage: string;
    detail?: string;
    level?: 'info' | 'warn' | 'error';
  }): Promise<{ logged: boolean }>;
  addListener(
    eventName: 'permissionChanged',
    listenerFunc: (status: NativeCameraPermissionResult) => void,
  ): Promise<PluginListenerHandle>;
}

const QrezaCameraPermission = registerPlugin<QrezaCameraPermissionPlugin>(
  'QrezaCameraPermission',
);

export function isNativeAndroidCameraBridgeAvailable(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function checkNativeCameraPermission(
  attemptId?: string,
): Promise<NativeCameraPermissionResult | null> {
  if (!isNativeAndroidCameraBridgeAvailable()) {
    return null;
  }
  return QrezaCameraPermission.checkPermission(attemptId ? { attemptId } : undefined);
}

export async function requestNativeCameraPermission(
  attemptId?: string,
): Promise<NativeCameraPermissionResult | null> {
  if (!isNativeAndroidCameraBridgeAvailable()) {
    return null;
  }
  return QrezaCameraPermission.requestPermission(attemptId ? { attemptId } : undefined);
}

export function logNativeCameraDiag(
  attemptId: string,
  stage: string,
  detail?: string,
  level: 'info' | 'warn' | 'error' = 'info',
): void {
  if (!isNativeAndroidCameraBridgeAvailable()) {
    return;
  }
  try {
    void QrezaCameraPermission.logDiag({ attemptId, stage, detail, level }).catch(() => {
      // Never affect camera execution if diagnostic logging fails.
    });
  } catch {
    // Never affect camera execution if diagnostic logging fails.
  }
}

export async function openNativeAppSettings(): Promise<boolean> {
  if (!isNativeAndroidCameraBridgeAvailable()) {
    return false;
  }
  const res = await QrezaCameraPermission.openAppSettings();
  return Boolean(res?.opened);
}

export async function subscribeNativeCameraPermissionChange(
  listener: (status: NativeCameraPermissionResult) => void,
): Promise<(() => void) | null> {
  if (!isNativeAndroidCameraBridgeAvailable()) {
    return null;
  }
  try {
    const handle = await QrezaCameraPermission.addListener('permissionChanged', listener);
    return () => {
      void handle.remove();
    };
  } catch {
    return null;
  }
}
