export type AppPlatform = 'android' | 'web';

export interface AppVersionRecord {
  id: string;
  platform: AppPlatform;
  versionName: string;
  versionCode: number;
  releaseUrl: string | null;
  githubReleaseTag: string | null;
  artifactSha256: string | null;
  artifactSizeBytes: number | null;
  releaseNotes: string | null;
  isMandatory: boolean;
  publishedBy: string | null;
  publishedAt: string | null;
  createdAt: string | null;
}

export interface AppUpdateChannel {
  platform: AppPlatform;
  latestVersionId: string | null;
  minimumSupportedVersionCode: number | null;
  updatedBy: string | null;
  updatedAt: string | null;
  latestVersion: AppVersionRecord | null;
}

export interface AppUpdateCheckResult {
  platform: AppPlatform;
  hasPublishedVersion: boolean;
  updateRequired: boolean | null;
  latestVersion: AppVersionRecord | null;
  minimumSupportedVersionCode: number | null;
  updateStatus: string | null;
  rawPayload: Record<string, unknown>;
}

export interface PlatformUpdateOverview {
  platform: AppPlatform;
  checkResult: AppUpdateCheckResult;
  channel: AppUpdateChannel | null;
  allChannels: AppUpdateChannel[];
  latestVersion: AppVersionRecord | null;
  versions: AppVersionRecord[];
}

export interface PublishAndroidReleaseInput {
  file: File;
  versionName: string;
  versionCode: number;
  releaseNotes: string;
  isMandatory: boolean;
}

export interface AndroidPublishReceipt {
  platform: 'android';
  versionName: string;
  versionCode: number;
  releaseUrl: string;
  githubReleaseTag: string;
  artifactSha256: string;
  artifactSizeBytes: number;
  isMandatory: boolean;
  releaseNotes: string | null;
  publishResult: Record<string, unknown>;
}

export interface PublishWebReleaseInput {
  versionName: string;
  versionCode: number;
  releaseNotes: string;
  isMandatory: boolean;
  cloudflareDeploymentConfirmed: boolean;
}

export interface WebPublishReceipt {
  platform: 'web';
  versionName: string;
  versionCode: number;
  isMandatory: boolean;
  releaseNotes: string | null;
  publishResult: Record<string, unknown>;
}
