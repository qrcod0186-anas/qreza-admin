import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabaseConfigError: string | null = isSupabaseConfigured
  ? null
  : 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY environment variables.';

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export class SupabaseIntegrationError extends Error {
  readonly code?: string;
  readonly isPermissionError: boolean;

  constructor(message: string, code?: string) {
    super(message);
    this.name = 'SupabaseIntegrationError';
    this.code = code;
    this.isPermissionError =
      code === '42501' ||
      code === 'PGRST301' ||
      message.toLowerCase().includes('permission') ||
      message.toLowerCase().includes('not authorized') ||
      message.toLowerCase().includes('forbidden') ||
      message.toLowerCase().includes('super_admin');
  }
}

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new SupabaseIntegrationError(
      supabaseConfigError ?? 'Supabase client is not configured.',
      'SUPABASE_NOT_CONFIGURED',
    );
  }
  return supabase;
}

export function getEdgeFunctionUrl(functionName: string): { url: string; anonKey: string } {
  requireSupabase();
  const baseUrl = supabaseUrl.replace(/\/+$/, '');
  return {
    url: `${baseUrl}/functions/v1/${encodeURIComponent(functionName)}`,
    anonKey: supabaseAnonKey,
  };
}

/**
 * Calls a Supabase RPC function and surfaces real errors without any mock/demo fallback.
 */
export async function callAdminRpc<T>(
  fnName: string,
  params?: Record<string, unknown>,
): Promise<T> {
  const client = requireSupabase();
  const { data, error } = params
    ? await client.rpc(fnName, params)
    : await client.rpc(fnName);

  if (error) {
    throw new SupabaseIntegrationError(
      error.message || `RPC ${fnName} failed`,
      error.code,
    );
  }

  return data as T;
}

/**
 * Calls a read RPC with optional filter params; if PostgREST reports a parameter
 * signature mismatch (PGRST202), retries once with no arguments so client-side
 * filtering can still work over real database records.
 */
export async function callListRpc<T>(
  fnName: string,
  params?: Record<string, unknown>,
): Promise<T> {
  const client = requireSupabase();
  const hasParams = params && Object.keys(params).length > 0;
  const firstAttempt = hasParams
    ? await client.rpc(fnName, params)
    : await client.rpc(fnName);

  if (!firstAttempt.error) {
    return firstAttempt.data as T;
  }

  if (
    hasParams &&
    (firstAttempt.error.code === 'PGRST202' ||
      firstAttempt.error.message.includes('Could not find the function'))
  ) {
    const fallbackAttempt = await client.rpc(fnName);
    if (!fallbackAttempt.error) {
      return fallbackAttempt.data as T;
    }
    throw new SupabaseIntegrationError(
      fallbackAttempt.error.message || `RPC ${fnName} failed`,
      fallbackAttempt.error.code,
    );
  }

  throw new SupabaseIntegrationError(
    firstAttempt.error.message || `RPC ${fnName} failed`,
    firstAttempt.error.code,
  );
}
