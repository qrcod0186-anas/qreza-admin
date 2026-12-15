import {
  callAdminRpc,
  getEdgeFunctionUrl,
  requireSupabase,
  SupabaseIntegrationError,
} from '@/src/lib/supabase';
import type {
  AndroidPublishReceipt,
  AppPlatform,
  AppUpdateChannel,
  AppUpdateCheckResult,
  AppVersionRecord,
  PlatformUpdateOverview,
  PublishAndroidReleaseInput,
  PublishWebReleaseInput,
  ServiceResult,
  WebPublishReceipt,
} from '@/src/types';
import {
  asRecord,
  pickBoolean,
  pickNullableString,
  pickNumber,
  pickString,
  type DbRecord,
} from '@/src/utils/mappers';

export const MAX_APK_UPLOAD_BYTES = 200 * 1024 * 1024; // 200 MB
export const PUBLISH_APP_RELEASE_ENDPOINT = 'publish-app-release';

export interface ProposedReadRpcSpec {
  rpcName: string;
  targetTable: string;
  proposedSignature: string;
  purposeAr: string;
  purposeEn: string;
}

export const MISSING_ADMIN_READ_RPCS: ProposedReadRpcSpec[] = [
  {
    rpcName: 'admin_list_app_versions',
    targetTable: 'public.app_versions',
    proposedSignature: 'admin_list_app_versions(p_platform text DEFAULT NULL)',
    purposeAr: 'جلب سجل الإصدارات السابقة والحالية لكل منصة (Android / Web) دون قراءة الجدول مباشرة.',
    purposeEn: 'Return historical and current app_versions rows per platform without direct table SELECT.',
  },
  {
    rpcName: 'admin_list_app_update_channels',
    targetTable: 'public.app_update_channels',
    proposedSignature: 'admin_list_app_update_channels()',
    purposeAr: 'جلب بيانات قنوات التحديث (latest_version_id, minimum_supported_version_code, updated_by, updated_at).',
    purposeEn: 'Return app_update_channels metadata (latest_version_id, minimum_supported_version_code, updated_by, updated_at).',
  },
];

function extractSingleRecord(raw: unknown): DbRecord {
  if (Array.isArray(raw)) {
    return asRecord(raw[0]);
  }
  return asRecord(raw);
}

function pickNullableNumber(rec: DbRecord, keys: string[]): number | null {
  for (const key of keys) {
    const val = rec[key];
    if (typeof val === 'number' && !Number.isNaN(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val);
      if (!Number.isNaN(parsed)) return parsed;
    }
  }
  return null;
}

function mapCheckUpdateResponse(platform: AppPlatform, raw: unknown): AppUpdateCheckResult {
  const rec = extractSingleRecord(raw);
  const nestedLatest = rec.latest_version ? asRecord(rec.latest_version) : {};
  const merged: DbRecord = { ...nestedLatest, ...rec };

  const versionName = pickNullableString(merged, [
    'version_name',
    'latest_version_name',
    'versionName',
  ]);
  const versionCode = pickNullableNumber(merged, [
    'version_code',
    'latest_version_code',
    'versionCode',
  ]);
  const minimumSupportedVersionCode = pickNullableNumber(merged, [
    'minimum_supported_version_code',
    'min_supported_version_code',
    'minimumSupportedVersionCode',
  ]);
  const releaseUrl = pickNullableString(merged, [
    'release_url',
    'download_url',
    'latest_release_url',
    'releaseUrl',
  ]);

  const hasPublishedVersion = Boolean(
    (versionCode !== null && versionCode > 0) || (versionName && versionName.trim().length > 0),
  );

  const latestVersion: AppVersionRecord | null = hasPublishedVersion
    ? {
        id: pickString(merged, ['latest_version_id', 'version_id', 'id'], `${platform}-${versionCode ?? 0}`),
        platform,
        versionName: versionName ?? '—',
        versionCode: versionCode ?? 0,
        releaseUrl,
        githubReleaseTag: pickNullableString(merged, [
          'github_release_tag',
          'release_tag',
          'githubReleaseTag',
        ]),
        artifactSha256: pickNullableString(merged, ['artifact_sha256', 'sha256', 'artifactSha256']),
        artifactSizeBytes: pickNullableNumber(merged, [
          'artifact_size_bytes',
          'file_size_bytes',
          'artifactSizeBytes',
        ]),
        releaseNotes: pickNullableString(merged, ['release_notes', 'notes', 'releaseNotes']),
        isMandatory: pickBoolean(
          merged,
          ['is_mandatory', 'mandatory', 'force_update', 'isMandatory'],
          false,
        ),
        publishedBy: pickNullableString(merged, ['published_by', 'updated_by']),
        publishedAt: pickNullableString(merged, ['published_at', 'created_at', 'updated_at']),
        createdAt: pickNullableString(merged, ['created_at', 'published_at']),
      }
    : null;

  return {
    platform,
    hasPublishedVersion,
    latestVersion,
    minimumSupportedVersionCode,
    updateStatus: pickNullableString(merged, ['update_status', 'status']),
    rawPayload: rec,
  };
}

export function validateApkFile(file: File | null): 'missing_file' | 'invalid_extension' | 'empty_file' | 'file_too_large' | null {
  if (!file) return 'missing_file';
  if (!file.name.toLowerCase().endsWith('.apk')) return 'invalid_extension';
  if (file.size <= 0) return 'empty_file';
  if (file.size > MAX_APK_UPLOAD_BYTES) return 'file_too_large';
  return null;
}

export function validateVersionFields(params: {
  versionName: string;
  versionCodeRaw: string | number;
  latestPublishedVersionCode: number | null;
}): 'invalid_version_name' | 'invalid_version_code' | 'version_code_not_higher' | null {
  const versionName = params.versionName.trim();
  const semverLike = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
  if (!semverLike.test(versionName)) {
    return 'invalid_version_name';
  }

  const parsedCode =
    typeof params.versionCodeRaw === 'number'
      ? params.versionCodeRaw
      : Number(params.versionCodeRaw.trim());

  if (!Number.isInteger(parsedCode) || parsedCode <= 0) {
    return 'invalid_version_code';
  }

  if (
    params.latestPublishedVersionCode !== null &&
    params.latestPublishedVersionCode > 0 &&
    parsedCode <= params.latestPublishedVersionCode
  ) {
    return 'version_code_not_higher';
  }

  return null;
}

export const appUpdatesService = {
  async checkAppUpdate(
    platform: AppPlatform,
    currentVersionCode = 0,
  ): Promise<ServiceResult<AppUpdateCheckResult>> {
    const raw = await callAdminRpc<unknown>('check_app_update', {
      p_platform: platform,
      p_current_version_code: currentVersionCode,
    });

    return {
      data: mapCheckUpdateResponse(platform, raw),
      isDemoData: false,
    };
  },

  async getPlatformOverview(platform: AppPlatform): Promise<ServiceResult<PlatformUpdateOverview>> {
    const checkRes = await appUpdatesService.checkAppUpdate(platform, 0);
    const checkResult = checkRes.data;

    const channel: AppUpdateChannel | null = checkResult.hasPublishedVersion
      ? {
          platform,
          latestVersionId: checkResult.latestVersion?.id ?? null,
          minimumSupportedVersionCode: checkResult.minimumSupportedVersionCode,
          updatedBy: checkResult.latestVersion?.publishedBy ?? null,
          updatedAt: checkResult.latestVersion?.publishedAt ?? null,
        }
      : null;

    // Note: Full app_versions history and full app_update_channels audit fields require dedicated admin read RPCs.
    // We intentionally do NOT query public.app_versions or public.app_update_channels directly from the browser.
    return {
      data: {
        platform,
        checkResult,
        channel,
        versions: checkResult.latestVersion ? [checkResult.latestVersion] : [],
        historyRpcAvailable: false,
        channelsRpcAvailable: false,
      },
      isDemoData: false,
    };
  },

  async publishAndroidRelease(
    input: PublishAndroidReleaseInput,
    latestPublishedVersionCode: number | null,
  ): Promise<ServiceResult<AndroidPublishReceipt>> {
    const fileErr = validateApkFile(input.file);
    if (fileErr) {
      throw new SupabaseIntegrationError(`APK validation failed: ${fileErr}`, 'VALIDATION_ERROR');
    }

    const versionErr = validateVersionFields({
      versionName: input.versionName,
      versionCodeRaw: input.versionCode,
      latestPublishedVersionCode,
    });
    if (versionErr) {
      throw new SupabaseIntegrationError(`Version validation failed: ${versionErr}`, 'VALIDATION_ERROR');
    }

    const client = requireSupabase();
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError || !sessionData.session?.access_token) {
      throw new SupabaseIntegrationError(
        sessionError?.message ?? 'An active administrator session is required.',
        'AUTH_REQUIRED',
      );
    }

    const { url, anonKey } = getEdgeFunctionUrl(PUBLISH_APP_RELEASE_ENDPOINT);

    const formData = new FormData();
    formData.append('file', input.file, input.file.name);
    formData.append('platform', 'android');
    formData.append('version_name', input.versionName.trim());
    formData.append('version_code', String(input.versionCode));
    formData.append('release_notes', input.releaseNotes.trim());
    formData.append('is_mandatory', String(input.isMandatory));

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sessionData.session.access_token}`,
          apikey: anonKey,
        },
        body: formData,
      });
    } catch (err) {
      throw new SupabaseIntegrationError(
        err instanceof Error ? err.message : 'Network error calling publish-app-release service.',
        'NETWORK_ERROR',
      );
    }

    const contentType = response.headers.get('content-type') ?? '';
    let payload: DbRecord = {};
    let rawText = '';

    if (contentType.includes('application/json')) {
      try {
        payload = asRecord(await response.json());
      } catch {
        payload = {};
      }
    } else {
      rawText = await response.text().catch(() => '');
    }

    if (response.status === 404) {
      throw new SupabaseIntegrationError(
        'Backend Edge Function "publish-app-release" is not deployed yet (HTTP 404).',
        'EDGE_FUNCTION_NOT_DEPLOYED',
      );
    }

    if (!response.ok) {
      const serverMsg =
        pickNullableString(payload, ['error', 'message', 'details']) ??
        (rawText.trim() || `HTTP ${response.status}`);
      const errorCode =
        response.status === 401 || response.status === 403
          ? '42501'
          : pickString(payload, ['code'], `HTTP_${response.status}`);
      throw new SupabaseIntegrationError(serverMsg, errorCode);
    }

    const releaseUrl = pickNullableString(payload, ['release_url', 'releaseUrl']);
    const githubReleaseTag = pickNullableString(payload, ['github_release_tag', 'githubReleaseTag']);
    const artifactSha256 = pickNullableString(payload, ['artifact_sha256', 'artifactSha256']);
    const artifactSizeBytes = pickNumber(payload, ['artifact_size_bytes', 'artifactSizeBytes'], 0);

    if (!releaseUrl || !githubReleaseTag || !artifactSha256 || artifactSizeBytes <= 0) {
      throw new SupabaseIntegrationError(
        'Release upload did not return complete GitHub artifact verification metadata.',
        'INCOMPLETE_PUBLISH_RESPONSE',
      );
    }

    return {
      data: {
        platform: 'android',
        versionName: pickString(payload, ['version_name', 'versionName'], input.versionName.trim()),
        versionCode: pickNumber(payload, ['version_code', 'versionCode'], input.versionCode),
        releaseUrl,
        githubReleaseTag,
        artifactSha256,
        artifactSizeBytes,
        isMandatory: pickBoolean(payload, ['is_mandatory', 'isMandatory'], input.isMandatory),
        releaseNotes: pickNullableString(payload, ['release_notes', 'releaseNotes']) ?? (input.releaseNotes.trim() || null),
        publishResult: asRecord(payload.publish_result ?? payload),
      },
      isDemoData: false,
    };
  },

  async publishWebRelease(
    input: PublishWebReleaseInput,
    latestPublishedVersionCode: number | null,
  ): Promise<ServiceResult<WebPublishReceipt>> {
    if (!input.cloudflareDeploymentConfirmed) {
      throw new SupabaseIntegrationError(
        'Cloudflare Pages deployment confirmation is required before publishing Web version.',
        'CONFIRMATION_REQUIRED',
      );
    }

    const versionErr = validateVersionFields({
      versionName: input.versionName,
      versionCodeRaw: input.versionCode,
      latestPublishedVersionCode,
    });
    if (versionErr) {
      throw new SupabaseIntegrationError(`Version validation failed: ${versionErr}`, 'VALIDATION_ERROR');
    }

    const raw = await callAdminRpc<unknown>('admin_publish_app_version', {
      p_platform: 'web',
      p_version_name: input.versionName.trim(),
      p_version_code: input.versionCode,
      p_release_url: null,
      p_github_release_tag: null,
      p_artifact_sha256: null,
      p_artifact_size_bytes: null,
      p_release_notes: input.releaseNotes.trim() || null,
      p_is_mandatory: input.isMandatory,
    });

    const publishResult = extractSingleRecord(raw);

    return {
      data: {
        platform: 'web',
        versionName: input.versionName.trim(),
        versionCode: input.versionCode,
        isMandatory: input.isMandatory,
        releaseNotes: input.releaseNotes.trim() || null,
        publishResult,
      },
      isDemoData: false,
    };
  },
};
