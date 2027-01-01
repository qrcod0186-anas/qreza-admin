export type CameraAvailability =
  | 'checking'
  | 'available'
  | 'permission_denied'
  | 'unsupported'
  | 'no_device';

export type ScannerStatus =
  | 'idle'
  | 'requesting_permission'
  | 'scanning'
  | 'no_code_yet'
  | 'detected'
  | 'permission_denied'
  | 'no_device'
  | 'unsupported'
  | 'error';

export interface DevicePlatformPort {
  readonly runtime: 'web' | 'capacitor_android';
  checkCameraSupport(): Promise<CameraAvailability>;
  canTriggerHaptics(): boolean;
  triggerLightImpact(): void;
}
