export interface ApkStructureCheckResult {
  valid: boolean;
  reason?: string;
}

export interface GitHubRollbackStatus {
  attempted: boolean;
  assetDeleted: boolean;
  releaseDeleted: boolean;
}

/**
 * Preliminary APK container check ONLY.
 * Validates ZIP Local File Header (`PK\x03\x04`) and ZIP End of Central Directory (`PK\x05\x06`).
 * IMPORTANT: This is NOT cryptographic APK signature verification (v1/v2/v3/v4).
 */
export function verifyApkContainerStructure(bytes: Uint8Array): ApkStructureCheckResult {
  if (bytes.length < 22) {
    return {
      valid: false,
      reason: 'Uploaded file is too small to be a valid APK/ZIP container.',
    };
  }

  const hasLocalHeader =
    bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  if (!hasLocalHeader) {
    return {
      valid: false,
      reason: 'Uploaded file failed preliminary APK container check: missing ZIP local file header.',
    };
  }

  // ZIP End of Central Directory (PK\x05\x06) must reside within the trailing 65,557 bytes.
  const searchStart = Math.max(0, bytes.length - 65557);
  let eocdIndex = -1;
  for (let i = bytes.length - 22; i >= searchStart; i -= 1) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdIndex = i;
      break;
    }
  }

  if (eocdIndex === -1) {
    return {
      valid: false,
      reason:
        'Uploaded file failed preliminary APK container check: missing ZIP central directory trailer.',
    };
  }

  const commentLength = bytes[eocdIndex + 20] | (bytes[eocdIndex + 21] << 8);
  if (eocdIndex + 22 + commentLength > bytes.length) {
    return {
      valid: false,
      reason:
        'Uploaded file failed preliminary APK container check: truncated ZIP central directory.',
    };
  }

  return { valid: true };
}

export function sanitizeAssetFileName(versionName: string, versionCode: number): string {
  const cleanVersion = versionName.replace(/[^0-9A-Za-z._-]/g, '_');
  return `qreza-android-v${cleanVersion}-${versionCode}.apk`;
}

/**
 * Ensures the returned download URL strictly points to GitHub Releases on the configured repository
 * and matches the expected uploaded APK asset filename.
 */
export function isValidGitHubReleaseDownloadUrl(
  rawUrl: string | undefined,
  githubRepo: string,
  expectedAssetName: string,
): rawUrl is string {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'github.com') {
      return false;
    }
    const prefix = `/${githubRepo}/releases/download/`;
    if (!parsed.pathname.startsWith(prefix)) {
      return false;
    }
    const rest = parsed.pathname.slice(prefix.length);
    const segments = rest.split('/').filter(Boolean);
    if (segments.length < 2) {
      return false;
    }
    const lastSegment = decodeURIComponent(segments[segments.length - 1]);
    return lastSegment === expectedAssetName;
  } catch {
    return false;
  }
}

export function redactSecrets(input: string, secrets: Array<string | undefined>): string {
  let output = input;
  for (const secret of secrets) {
    if (secret && secret.length >= 6) {
      output = output.split(secret).join('[REDACTED]');
    }
  }
  output = output.replace(/\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]+\b/g, '[REDACTED]');
  output = output.replace(/\bgithub_pat_[A-Za-z0-9_]+\b/g, '[REDACTED]');
  output = output.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
  return output;
}

export async function rollbackGitHubReleaseArtifacts(params: {
  fetchImpl: typeof fetch;
  githubRepo: string;
  githubHeaders: Record<string, string>;
  releaseId: number | null;
  assetId: number | null;
}): Promise<GitHubRollbackStatus> {
  const { fetchImpl, githubRepo, githubHeaders, releaseId, assetId } = params;
  if (releaseId === null && assetId === null) {
    return { attempted: false, assetDeleted: false, releaseDeleted: false };
  }

  let assetDeleted = false;
  if (assetId !== null) {
    try {
      const resp = await fetchImpl(
        `https://api.github.com/repos/${githubRepo}/releases/assets/${assetId}`,
        { method: 'DELETE', headers: githubHeaders },
      );
      assetDeleted = resp.ok || resp.status === 404;
    } catch {
      assetDeleted = false;
    }
  }

  let releaseDeleted = false;
  if (releaseId !== null) {
    try {
      const resp = await fetchImpl(
        `https://api.github.com/repos/${githubRepo}/releases/${releaseId}`,
        { method: 'DELETE', headers: githubHeaders },
      );
      releaseDeleted = resp.ok || resp.status === 404;
    } catch {
      releaseDeleted = false;
    }
  }

  return {
    attempted: true,
    assetDeleted,
    releaseDeleted,
  };
}
