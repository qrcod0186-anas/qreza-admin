import { evaluateCors } from './cors.ts';
import {
  isValidGitHubReleaseDownloadUrl,
  redactSecrets,
  rollbackGitHubReleaseArtifacts,
  sanitizeAssetFileName,
  verifyApkContainerStructure,
} from './security.ts';

const MAX_APK_BYTES = 200 * 1024 * 1024; // 200 MB
const SEMVER_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export interface MinimalSupabaseUserClient {
  auth: {
    getUser: () => Promise<{
      data: { user: { id: string } | null };
      error: { message?: string } | null;
    }>;
  };
  rpc: (
    fn: string,
    params?: Record<string, unknown>,
  ) => Promise<{
    data: unknown;
    error: { message?: string; code?: string } | null;
  }>;
}

export interface PublishHandlerDependencies {
  getEnv: (key: string) => string | undefined;
  createUserClient: (
    supabaseUrl: string,
    supabaseAnonKey: string,
    authHeader: string,
  ) => MinimalSupabaseUserClient;
  fetchImpl?: typeof fetch;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  headers: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...headers,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function isDuplicateError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === '23505') return true;
  const msg = (err.message ?? '').toLowerCase();
  return (
    msg.includes('duplicate') ||
    msg.includes('already exists') ||
    msg.includes('unique constraint') ||
    msg.includes('version_code')
  );
}

function isGitHubAlreadyExistsResponse(status: number, body: Record<string, unknown>): boolean {
  if (status === 409) return true;
  if (status !== 422) return false;
  const errors = Array.isArray(body.errors) ? body.errors : [];
  if (
    errors.some(
      (entry) =>
        entry &&
        typeof entry === 'object' &&
        String((entry as Record<string, unknown>).code ?? '') === 'already_exists',
    )
  ) {
    return true;
  }
  const msg = String(body.message ?? '').toLowerCase();
  return msg.includes('already exists') || msg.includes('already_exists');
}

export function createPublishAppReleaseHandler(deps: PublishHandlerDependencies) {
  const fetchImpl = deps.fetchImpl ?? fetch;

  return async (req: Request): Promise<Response> => {
    const cors = evaluateCors(req, deps.getEnv('ALLOWED_ORIGIN'));

    if (!cors.allowed) {
      if (!cors.configured) {
        return jsonResponse(
          {
            error: 'Server CORS configuration (ALLOWED_ORIGIN) is missing.',
            code: cors.reason,
          },
          500,
          cors.headers,
        );
      }
      return jsonResponse(
        {
          error: 'Origin is not permitted by ALLOWED_ORIGIN.',
          code: cors.reason,
        },
        403,
        cors.headers,
      );
    }

    if (req.method === 'OPTIONS') {
      return new Response('ok', { status: 204, headers: cors.headers });
    }

    if (req.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed.' }, 405, cors.headers);
    }

    const supabaseUrl = deps.getEnv('SUPABASE_URL')?.trim();
    const supabaseAnonKey = deps.getEnv('SUPABASE_ANON_KEY')?.trim();
    const githubToken = deps.getEnv('GITHUB_TOKEN')?.trim();
    const githubRepo = deps.getEnv('GITHUB_APP_REPO')?.trim();

    if (!supabaseUrl || !supabaseAnonKey) {
      return jsonResponse(
        { error: 'Server Supabase configuration is missing.' },
        500,
        cors.headers,
      );
    }

    if (!githubToken || !githubRepo || !REPO_PATTERN.test(githubRepo)) {
      return jsonResponse(
        {
          error:
            'GitHub release secrets (GITHUB_TOKEN, GITHUB_APP_REPO) are not configured on the server.',
          code: 'GITHUB_NOT_CONFIGURED',
        },
        503,
        cors.headers,
      );
    }

    const secrets = [githubToken, supabaseAnonKey];
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonResponse({ error: 'Missing Authorization Bearer token.' }, 401, cors.headers);
    }

    const userClient = deps.createUserClient(supabaseUrl, supabaseAnonKey, authHeader);

    // 1. Verify authenticated user & active admin permission (settings.manage)
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) {
      return jsonResponse({ error: 'Invalid or expired user session.' }, 401, cors.headers);
    }

    const { data: accessRaw, error: accessError } = await userClient.rpc('admin_get_current_access');
    if (accessError) {
      return jsonResponse(
        {
          error: redactSecrets(
            accessError.message || 'Failed to verify administrator permissions.',
            secrets,
          ),
        },
        403,
        cors.headers,
      );
    }

    const accessRow = Array.isArray(accessRaw) ? accessRaw[0] : accessRaw;
    const isActiveAdmin = Boolean(
      accessRow && typeof accessRow === 'object' && (accessRow as Record<string, unknown>).is_active === true,
    );
    const perms =
      accessRow &&
      typeof accessRow === 'object' &&
      (accessRow as Record<string, unknown>).permissions &&
      typeof (accessRow as Record<string, unknown>).permissions === 'object'
        ? ((accessRow as Record<string, unknown>).permissions as Record<string, unknown>)
        : {};
    const canManageSettings = perms['settings.manage'] === true;

    if (!isActiveAdmin || !canManageSettings) {
      return jsonResponse(
        { error: 'Permission denied: active admin with settings.manage is required.' },
        403,
        cors.headers,
      );
    }

    // 2. Parse & validate APK multipart payload
    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      return jsonResponse({ error: 'Invalid multipart/form-data payload.' }, 400, cors.headers);
    }

    const platform = String(formData.get('platform') ?? '').trim().toLowerCase();
    if (platform !== 'android') {
      return jsonResponse(
        { error: 'Only Android APK releases are supported on this endpoint.' },
        400,
        cors.headers,
      );
    }

    const fileEntry = formData.get('file');
    if (!(fileEntry instanceof File)) {
      return jsonResponse({ error: 'APK file field "file" is required.' }, 400, cors.headers);
    }

    if (!fileEntry.name.toLowerCase().endsWith('.apk')) {
      return jsonResponse(
        { error: 'Uploaded file must have a .apk extension.' },
        400,
        cors.headers,
      );
    }

    if (fileEntry.size <= 0 || fileEntry.size > MAX_APK_BYTES) {
      return jsonResponse(
        { error: `APK file size must be between 1 byte and ${MAX_APK_BYTES} bytes.` },
        400,
        cors.headers,
      );
    }

    const versionName = String(formData.get('version_name') ?? '').trim();
    const versionCode = Number(String(formData.get('version_code') ?? '').trim());
    const releaseNotes = String(formData.get('release_notes') ?? '').trim();
    const isMandatory =
      String(formData.get('is_mandatory') ?? 'false').trim().toLowerCase() === 'true';

    if (!SEMVER_PATTERN.test(versionName)) {
      return jsonResponse(
        { error: 'Invalid version_name format (expected e.g. 1.2.0).' },
        400,
        cors.headers,
      );
    }

    if (!Number.isInteger(versionCode) || versionCode <= 0) {
      return jsonResponse(
        { error: 'version_code must be a positive integer.' },
        400,
        cors.headers,
      );
    }

    const fileBuffer = await fileEntry.arrayBuffer();
    const fileBytes = new Uint8Array(fileBuffer);
    const structureCheck = verifyApkContainerStructure(fileBytes);
    if (!structureCheck.valid) {
      return jsonResponse(
        {
          error:
            structureCheck.reason ??
            'Uploaded file failed preliminary APK container structure check.',
          code: 'INVALID_APK_CONTAINER',
        },
        400,
        cors.headers,
      );
    }

    // 3. Early guard against duplicate / lower version_code before hitting GitHub API
    // (Not a database lock — DB RPC uniqueness/conflict handling remains authoritative.)
    const { data: latestRaw, error: checkError } = await userClient.rpc('check_app_update', {
      p_platform: 'android',
      p_current_version_code: 0,
    });

    if (checkError) {
      return jsonResponse(
        {
          error: redactSecrets(
            checkError.message || 'Failed to check existing Android version.',
            secrets,
          ),
        },
        502,
        cors.headers,
      );
    }

    const latestRow = Array.isArray(latestRaw) ? latestRaw[0] : latestRaw;
    if (latestRow && typeof latestRow === 'object') {
      const existingCode = Number(
        (latestRow as Record<string, unknown>).version_code ??
          (latestRow as Record<string, unknown>).latest_version_code ??
          0,
      );
      if (Number.isFinite(existingCode) && existingCode > 0 && versionCode <= existingCode) {
        return jsonResponse(
          {
            error: `Duplicate or outdated version_code (${versionCode}). Must be greater than ${existingCode}.`,
            code: 'DUPLICATE_VERSION_CODE',
          },
          409,
          cors.headers,
        );
      }
    }

    // 4. Compute SHA-256 digest on server
    const digest = await crypto.subtle.digest('SHA-256', fileBuffer);
    const artifactSha256 = toHex(digest);
    const artifactSizeBytes = fileBytes.byteLength;

    // 5. Create GitHub Release (with existing-tag guard and network error handling)
    const releaseTag = `android-v${versionName}-${versionCode}`;
    const githubHeaders: Record<string, string> = {
      Authorization: `Bearer ${githubToken}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'QREZA-Admin-Release-Publisher',
    };

    let createdReleaseId: number | null = null;
    let uploadedAssetId: number | null = null;

    try {
      const existingTagResp = await fetchImpl(
        `https://api.github.com/repos/${githubRepo}/releases/tags/${encodeURIComponent(releaseTag)}`,
        { method: 'GET', headers: githubHeaders },
      );

      if (existingTagResp.ok) {
        return jsonResponse(
          {
            error: `GitHub release tag "${releaseTag}" already exists.`,
            code: 'DUPLICATE_RELEASE_TAG',
          },
          409,
          cors.headers,
        );
      }

      if (existingTagResp.status !== 404) {
        const ghCheckErr = (await existingTagResp.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        return jsonResponse(
          {
            error: redactSecrets(
              String(
                ghCheckErr.message ??
                  `GitHub release tag check failed (HTTP ${existingTagResp.status}).`,
              ),
              secrets,
            ),
            code: 'GITHUB_TAG_CHECK_FAILED',
          },
          502,
          cors.headers,
        );
      }

      const createReleaseResp = await fetchImpl(
        `https://api.github.com/repos/${githubRepo}/releases`,
        {
          method: 'POST',
          headers: {
            ...githubHeaders,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            tag_name: releaseTag,
            name: `QREZA Android v${versionName} (${versionCode})`,
            body: releaseNotes || `QREZA Android release ${versionName} (${versionCode})`,
            draft: false,
            prerelease: false,
          }),
        },
      );

      if (!createReleaseResp.ok) {
        const ghErrBody = (await createReleaseResp.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        if (isGitHubAlreadyExistsResponse(createReleaseResp.status, ghErrBody)) {
          return jsonResponse(
            {
              error: `GitHub release tag "${releaseTag}" already exists.`,
              code: 'DUPLICATE_RELEASE_TAG',
            },
            409,
            cors.headers,
          );
        }

        return jsonResponse(
          {
            error: redactSecrets(
              String(
                ghErrBody.message ??
                  `Failed to create GitHub Release (HTTP ${createReleaseResp.status}).`,
              ),
              secrets,
            ),
            code: 'GITHUB_RELEASE_CREATE_FAILED',
          },
          502,
          cors.headers,
        );
      }

      const createdRelease = (await createReleaseResp.json()) as {
        id: number;
        upload_url: string;
        tag_name: string;
      };
      createdReleaseId = createdRelease.id;

      // 6. Upload APK Release Asset
      const assetName = sanitizeAssetFileName(versionName, versionCode);
      const uploadBaseUrl = createdRelease.upload_url.replace(/\{.*$/, '');
      const uploadUrl = `${uploadBaseUrl}?name=${encodeURIComponent(assetName)}`;

      const uploadResp = await fetchImpl(uploadUrl, {
        method: 'POST',
        headers: {
          ...githubHeaders,
          'Content-Type': 'application/vnd.android.package-archive',
          'Content-Length': String(artifactSizeBytes),
        },
        body: fileBuffer,
      });

      if (!uploadResp.ok) {
        const cleanup = await rollbackGitHubReleaseArtifacts({
          fetchImpl,
          githubRepo,
          githubHeaders,
          releaseId: createdReleaseId,
          assetId: null,
        });
        const uploadErr = (await uploadResp.json().catch(() => ({}))) as Record<string, unknown>;
        return jsonResponse(
          {
            error: redactSecrets(
              String(
                uploadErr.message ??
                  `Failed to upload APK asset to GitHub Release (HTTP ${uploadResp.status}).`,
              ),
              secrets,
            ),
            code: 'GITHUB_ASSET_UPLOAD_FAILED',
            cleanup,
          },
          502,
          cors.headers,
        );
      }

      const uploadedAsset = (await uploadResp.json()) as {
        id?: number;
        browser_download_url?: string;
      };
      uploadedAssetId = typeof uploadedAsset.id === 'number' ? uploadedAsset.id : null;
      const releaseUrl = uploadedAsset.browser_download_url;

      if (!isValidGitHubReleaseDownloadUrl(releaseUrl, githubRepo, assetName)) {
        const cleanup = await rollbackGitHubReleaseArtifacts({
          fetchImpl,
          githubRepo,
          githubHeaders,
          releaseId: createdReleaseId,
          assetId: uploadedAssetId,
        });
        return jsonResponse(
          {
            error:
              'GitHub asset upload returned an invalid or external browser_download_url; release rolled back.',
            code: 'INVALID_ASSET_DOWNLOAD_URL',
            cleanup,
          },
          502,
          cors.headers,
        );
      }

      // 7. Register version in Supabase ONLY AFTER asset upload & provenance check succeeded
      const { data: publishResult, error: publishError } = await userClient.rpc(
        'admin_publish_app_version',
        {
          p_platform: 'android',
          p_version_name: versionName,
          p_version_code: versionCode,
          p_release_url: releaseUrl,
          p_github_release_tag: createdRelease.tag_name,
          p_artifact_sha256: artifactSha256,
          p_artifact_size_bytes: artifactSizeBytes,
          p_release_notes: releaseNotes || null,
          p_is_mandatory: isMandatory,
        },
      );

      if (publishError) {
        const cleanup = await rollbackGitHubReleaseArtifacts({
          fetchImpl,
          githubRepo,
          githubHeaders,
          releaseId: createdReleaseId,
          assetId: uploadedAssetId,
        });
        const conflict = isDuplicateError(publishError);
        return jsonResponse(
          {
            error: redactSecrets(
              publishError.message ||
                'Failed to record published version via admin_publish_app_version.',
              secrets,
            ),
            code: conflict
              ? 'CONFLICT_VERSION_ALREADY_PUBLISHED'
              : (publishError.code ?? 'DB_PUBLISH_FAILED'),
            cleanup,
          },
          conflict ? 409 : 502,
          cors.headers,
        );
      }

      return jsonResponse(
        {
          platform: 'android',
          version_name: versionName,
          version_code: versionCode,
          release_url: releaseUrl,
          github_release_tag: createdRelease.tag_name,
          artifact_sha256: artifactSha256,
          artifact_size_bytes: artifactSizeBytes,
          release_notes: releaseNotes || null,
          is_mandatory: isMandatory,
          container_verification: 'preliminary_zip_structure_only',
          publish_result: publishResult,
        },
        200,
        cors.headers,
      );
    } catch (err) {
      const cleanup = await rollbackGitHubReleaseArtifacts({
        fetchImpl,
        githubRepo,
        githubHeaders,
        releaseId: createdReleaseId,
        assetId: uploadedAssetId,
      });
      const rawMessage =
        err instanceof Error ? err.message : 'Unexpected network or server failure during release.';
      return jsonResponse(
        {
          error: redactSecrets(rawMessage, secrets),
          code: 'GITHUB_OR_PUBLISH_NETWORK_ERROR',
          cleanup,
        },
        502,
        cors.headers,
      );
    }
  };
}
