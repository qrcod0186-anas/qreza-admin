const SENSITIVE_KEY_PATTERN =
  /^(qr_token|qrToken|raw_token|rawToken|token_hash|tokenHash|secret|password|encrypted_password|access_token|refresh_token)$/i;

export function redactSecrets(input: string, secrets: Array<string | undefined>): string {
  let output = input;
  for (const secret of secrets) {
    if (secret && secret.length >= 6) {
      output = output.split(secret).join('[REDACTED]');
    }
  }
  output = output.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
  return output;
}

/**
 * Recursively strips raw QR tokens, password fields, and token hashes
 * before storing any JSONB snapshot inside archive or audit tables.
 */
export function stripSensitiveTokenFields<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripSensitiveTokenFields(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        continue;
      }
      out[k] = stripSensitiveTokenFields(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Generates an irreversible cryptographic replacement digest in memory so old QR tokens
 * are invalidated immediately when a card is suspended on account deletion.
 */
export async function generateIrreversibleRevokedDigest(): Promise<string> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `revoked_${hex}`;
}

export function extractJwtIssuedAtSeconds(jwt: string): number | null {
  try {
    const parts = jwt.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = atob(padded);
    const payload = JSON.parse(json) as { iat?: unknown };
    return typeof payload.iat === 'number' && Number.isFinite(payload.iat) ? payload.iat : null;
  } catch {
    return null;
  }
}
