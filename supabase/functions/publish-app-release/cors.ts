export interface CorsEvaluationResult {
  allowed: boolean;
  configured: boolean;
  reason?: 'ALLOWED_ORIGIN_NOT_CONFIGURED' | 'ORIGIN_NOT_ALLOWED';
  headers: Record<string, string>;
}

const BASE_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
};

export function normalizeOrigin(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export function parseAllowedOrigins(rawEnv: string | undefined): string[] {
  if (!rawEnv) return [];
  return rawEnv
    .split(',')
    .map((item) => normalizeOrigin(item))
    .filter(Boolean);
}

/**
 * Strict fail-closed CORS evaluator:
 * - Never substitutes configured[0] for unknown browser origins.
 * - Never falls back to wildcard '*' or arbitrary request Origin when ALLOWED_ORIGIN is unset.
 * - Rejects unconfigured production environments cleanly.
 */
export function evaluateCors(req: Request, allowedOriginEnv: string | undefined): CorsEvaluationResult {
  const configuredOrigins = parseAllowedOrigins(allowedOriginEnv);
  const rawRequestOrigin = req.headers.get('origin');
  const normalizedRequestOrigin = rawRequestOrigin ? normalizeOrigin(rawRequestOrigin) : '';

  if (configuredOrigins.length === 0) {
    return {
      allowed: false,
      configured: false,
      reason: 'ALLOWED_ORIGIN_NOT_CONFIGURED',
      headers: { ...BASE_CORS_HEADERS },
    };
  }

  if (normalizedRequestOrigin) {
    if (!configuredOrigins.includes(normalizedRequestOrigin)) {
      return {
        allowed: false,
        configured: true,
        reason: 'ORIGIN_NOT_ALLOWED',
        headers: { ...BASE_CORS_HEADERS },
      };
    }

    return {
      allowed: true,
      configured: true,
      headers: {
        ...BASE_CORS_HEADERS,
        'Access-Control-Allow-Origin': normalizedRequestOrigin,
      },
    };
  }

  // Non-browser caller without Origin header (e.g. direct server/CLI call)
  return {
    allowed: true,
    configured: true,
    headers: { ...BASE_CORS_HEADERS },
  };
}
