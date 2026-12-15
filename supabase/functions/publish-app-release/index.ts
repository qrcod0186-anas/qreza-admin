import { createClient } from 'jsr:@supabase/supabase-js@2';

const MAX_APK_BYTES = 200 * 1024 * 1024; // 200 MB
const SEMVER_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function buildCorsHeaders(req: Request): Record<string, string> {
  const configured = (Deno.env.get('ALLOWED_ORIGIN') ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const requestOrigin = req.headers.get('origin')?.trim() ?? '';

  const allowedOrigin =
    configured.length > 0
      ? configured.includes(requestOrigin)
        ? requestOrigin
        : configured[0]
      : requestOrigin;

  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };

  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
  }

  return headers;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function isZipMagicHeader(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

function sanitizeAssetFileName(versionName: string, versionCode: number): string {
  const cleanVersion = versionName.replace(/[^0-9A-Za-z._-]/g, '_');
  return `qreza-android-v${cleanVersion}-${versionCode}.apk`;
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405, corsHeaders);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')?.trim();
  const githubToken = Deno.env.get('GITHUB_TOKEN')?.trim();
  const githubRepo = Deno.env.get('GITHUB_APP_REPO')?.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    return jsonResponse(
      { error: 'Server Supabase configuration is missing.' },
      500,
      corsHeaders,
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
      corsHeaders,
    );
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Missing Authorization Bearer token.' }, 401, corsHeaders);
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: {
        Authorization: authHeader,
      },
    },
  });

  // 1. Verify authenticated user & active admin permission (settings.manage)
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) {
    return jsonResponse({ error: 'Invalid or expired user session.' }, 401, corsHeaders);
  }

  const { data: accessRaw, error: accessError } = await userClient.rpc('admin_get_current_access');
  if (accessError) {
    return jsonResponse(
      { error: accessError.message || 'Failed to verify administrator permissions.' },
      403,
      corsHeaders,
    );
  }

  const accessRow = Array.isArray(accessRaw) ? accessRaw[0] : accessRaw;
  const isActiveAdmin = Boolean(accessRow && typeof accessRow === 'object' && accessRow.is_active === true);
  const perms =
    accessRow && typeof accessRow === 'object' && accessRow.permissions && typeof accessRow.permissions === 'object'
      ? (accessRow.permissions as Record<string, unknown>)
      : {};
  const canManageSettings = perms['settings.manage'] === true;

  if (!isActiveAdmin || !canManageSettings) {
    return jsonResponse(
      { error: 'Permission denied: active admin with settings.manage is required.' },
      403,
      corsHeaders,
    );
  }

  // 2. Parse & validate APK multipart payload
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return jsonResponse({ error: 'Invalid multipart/form-data payload.' }, 400, corsHeaders);
  }

  const platform = String(formData.get('platform') ?? '').trim().toLowerCase();
  if (platform !== 'android') {
    return jsonResponse({ error: 'Only Android APK releases are supported on this endpoint.' }, 400, corsHeaders);
  }

  const fileEntry = formData.get('file');
  if (!(fileEntry instanceof File)) {
    return jsonResponse({ error: 'APK file field "file" is required.' }, 400, corsHeaders);
  }

  if (!fileEntry.name.toLowerCase().endsWith('.apk')) {
    return jsonResponse({ error: 'Uploaded file must have a .apk extension.' }, 400, corsHeaders);
  }

  if (fileEntry.size <= 0 || fileEntry.size > MAX_APK_BYTES) {
    return jsonResponse(
      { error: `APK file size must be between 1 byte and ${MAX_APK_BYTES} bytes.` },
      400,
      corsHeaders,
    );
  }

  const versionName = String(formData.get('version_name') ?? '').trim();
  const versionCode = Number(String(formData.get('version_code') ?? '').trim());
  const releaseNotes = String(formData.get('release_notes') ?? '').trim();
  const isMandatory = String(formData.get('is_mandatory') ?? 'false').trim().toLowerCase() === 'true';

  if (!SEMVER_PATTERN.test(versionName)) {
    return jsonResponse({ error: 'Invalid version_name format (expected e.g. 1.2.0).' }, 400, corsHeaders);
  }

  if (!Number.isInteger(versionCode) || versionCode <= 0) {
    return jsonResponse({ error: 'version_code must be a positive integer.' }, 400, corsHeaders);
  }

  const fileBuffer = await fileEntry.arrayBuffer();
  const fileBytes = new Uint8Array(fileBuffer);
  if (!isZipMagicHeader(fileBytes)) {
    return jsonResponse(
      { error: 'Uploaded file does not have a valid APK/ZIP header signature.' },
      400,
      corsHeaders,
    );
  }

  // 3. Prevent duplicate / lower version_code before creating any GitHub Release
  const { data: latestRaw, error: checkError } = await userClient.rpc('check_app_update', {
    p_platform: 'android',
    p_current_version_code: 0,
  });

  if (checkError) {
    return jsonResponse(
      { error: checkError.message || 'Failed to check existing Android version.' },
      502,
      corsHeaders,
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
        corsHeaders,
      );
    }
  }

  // 4. Compute SHA-256 digest on server
  const digest = await crypto.subtle.digest('SHA-256', fileBuffer);
  const artifactSha256 = toHex(digest);
  const artifactSizeBytes = fileBytes.byteLength;

  // 5. Create GitHub Release (checking existing tag first)
  const releaseTag = `android-v${versionName}-${versionCode}`;
  const githubHeaders = {
    Authorization: `Bearer ${githubToken}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'QREZA-Admin-Release-Publisher',
  };

  const existingTagResp = await fetch(
    `https://api.github.com/repos/${githubRepo}/releases/tags/${encodeURIComponent(releaseTag)}`,
    { method: 'GET', headers: githubHeaders },
  );

  if (existingTagResp.ok) {
    return jsonResponse(
      { error: `GitHub release tag "${releaseTag}" already exists.`, code: 'DUPLICATE_RELEASE_TAG' },
      409,
      corsHeaders,
    );
  }

  const createReleaseResp = await fetch(`https://api.github.com/repos/${githubRepo}/releases`, {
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
  });

  if (!createReleaseResp.ok) {
    const ghErrBody = await createReleaseResp.json().catch(() => ({}));
    return jsonResponse(
      {
        error:
          (ghErrBody as { message?: string }).message ??
          `Failed to create GitHub Release (HTTP ${createReleaseResp.status}).`,
        code: 'GITHUB_RELEASE_CREATE_FAILED',
      },
      502,
      corsHeaders,
    );
  }

  const createdRelease = (await createReleaseResp.json()) as {
    id: number;
    upload_url: string;
    tag_name: string;
  };

  // 6. Upload APK Release Asset
  const assetName = sanitizeAssetFileName(versionName, versionCode);
  const uploadBaseUrl = createdRelease.upload_url.replace(/\{.*$/, '');
  const uploadUrl = `${uploadBaseUrl}?name=${encodeURIComponent(assetName)}`;

  const uploadResp = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      ...githubHeaders,
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Length': String(artifactSizeBytes),
    },
    body: fileBuffer,
  });

  if (!uploadResp.ok) {
    // Cleanup orphan GitHub release if APK upload failed; NEVER publish to database.
    await fetch(`https://api.github.com/repos/${githubRepo}/releases/${createdRelease.id}`, {
      method: 'DELETE',
      headers: githubHeaders,
    }).catch(() => undefined);

    const uploadErr = await uploadResp.json().catch(() => ({}));
    return jsonResponse(
      {
        error:
          (uploadErr as { message?: string }).message ??
          `Failed to upload APK asset to GitHub Release (HTTP ${uploadResp.status}).`,
        code: 'GITHUB_ASSET_UPLOAD_FAILED',
      },
      502,
      corsHeaders,
    );
  }

  const uploadedAsset = (await uploadResp.json()) as { browser_download_url?: string };
  const releaseUrl = uploadedAsset.browser_download_url;

  if (!releaseUrl) {
    await fetch(`https://api.github.com/repos/${githubRepo}/releases/${createdRelease.id}`, {
      method: 'DELETE',
      headers: githubHeaders,
    }).catch(() => undefined);

    return jsonResponse(
      { error: 'GitHub asset upload succeeded without returning browser_download_url.' },
      502,
      corsHeaders,
    );
  }

  // 7. Register version in Supabase ONLY AFTER asset upload succeeded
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
    return jsonResponse(
      {
        error: publishError.message || 'Failed to record published version via admin_publish_app_version.',
        code: publishError.code ?? 'DB_PUBLISH_FAILED',
      },
      502,
      corsHeaders,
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
      publish_result: publishResult,
    },
    200,
    corsHeaders,
  );
});
