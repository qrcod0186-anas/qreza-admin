import type { User } from '@supabase/supabase-js';
import { requireSupabase } from '@/src/lib/supabase';
import { extractPermissions, normalizeAdminRole } from '@/src/services/adminManagementService';
import type { AdminAccount } from '@/src/types';
import { asRecord, pickBoolean, pickNullableString } from '@/src/utils/mappers';

export type CurrentAdminVerificationResult =
  | { status: 'active_admin'; admin: AdminAccount }
  | { status: 'unauthorized'; reason: string }
  | { status: 'session_expired'; message: string }
  | { status: 'error'; message: string; code?: string };

interface RpcErrorLike {
  message?: string;
  code?: string;
  details?: string;
  hint?: string;
}

function classifyRpcError(error: RpcErrorLike): CurrentAdminVerificationResult {
  const message = error.message ?? 'Failed to verify administrator access.';
  const lower = message.toLowerCase();
  const code = error.code;

  if (
    code === 'PGRST301' ||
    lower.includes('jwt expired') ||
    lower.includes('invalid jwt') ||
    lower.includes('bad_jwt') ||
    lower.includes('refresh_token_not_found') ||
    lower.includes('session_not_found')
  ) {
    return { status: 'session_expired', message };
  }

  // Missing RPC, schema error, function execute denial, or network/transient 5xx failure -> 'error'
  if (
    code === 'PGRST202' ||
    code === '42883' ||
    lower.includes('could not find the function') ||
    lower.includes('permission denied for function') ||
    lower.includes('permission denied for table') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed') ||
    lower.includes('timeout') ||
    lower.includes('econnrefused') ||
    lower.includes('500') ||
    lower.includes('502') ||
    lower.includes('503') ||
    lower.includes('504')
  ) {
    return { status: 'error', message, code };
  }

  // Explicit active-admin rejection thrown by admin_get_current_access()
  if (
    code === 'P0001' ||
    code === '42501' ||
    lower.includes('not an active admin') ||
    lower.includes('inactive admin') ||
    lower.includes('admin access required') ||
    lower.includes('not authorized') ||
    lower.includes('unauthorized') ||
    lower.includes('forbidden')
  ) {
    return { status: 'unauthorized', reason: message };
  }

  return { status: 'error', message, code };
}

function resolveDisplayName(rec: Record<string, unknown>, user: User): string {
  const fromRpc = pickNullableString(rec, ['full_name', 'name', 'display_name']);
  if (fromRpc) return fromRpc;

  const meta = user.user_metadata;
  if (meta && typeof meta === 'object') {
    const metaRec = meta as Record<string, unknown>;
    const metaName = pickNullableString(metaRec, ['full_name', 'name', 'display_name']);
    if (metaName) return metaName;
  }

  return user.email ?? 'Admin';
}

export const currentAdminService = {
  async getCurrentAccess(user: User): Promise<CurrentAdminVerificationResult> {
    const client = requireSupabase();

    try {
      const { data, error } = await client.rpc('admin_get_current_access');

      if (error) {
        return classifyRpcError(error);
      }

      const row = Array.isArray(data) ? data[0] : data;
      if (!row || typeof row !== 'object') {
        return { status: 'unauthorized', reason: 'no_active_admin' };
      }

      const rec = asRecord(row);
      if (Object.keys(rec).length === 0) {
        return { status: 'unauthorized', reason: 'no_active_admin' };
      }

      const isActive = pickBoolean(rec, ['is_active'], false);
      if (!isActive) {
        return { status: 'unauthorized', reason: 'inactive_admin' };
      }

      const rpcUserId = pickNullableString(rec, ['user_id']);
      if (rpcUserId && rpcUserId.toLowerCase() !== user.id.toLowerCase()) {
        return { status: 'unauthorized', reason: 'user_mismatch' };
      }

      const rawRole = pickNullableString(rec, ['role']);
      if (!rawRole) {
        return { status: 'unauthorized', reason: 'missing_role' };
      }

      const role = normalizeAdminRole(rawRole);
      const permissions = extractPermissions(rec.permissions, role);

      const admin: AdminAccount = {
        id: pickNullableString(rec, ['id', 'admin_id']) ?? rpcUserId ?? user.id,
        userId: rpcUserId ?? user.id,
        fullName: resolveDisplayName(rec, user),
        email: pickNullableString(rec, ['email']) ?? user.email ?? '',
        role,
        isActive: true,
        permissions,
        lastLoginAt: pickNullableString(rec, ['last_login_at', 'updated_at']) ?? user.last_sign_in_at ?? null,
        createdAt: pickNullableString(rec, ['created_at']) ?? user.created_at ?? new Date().toISOString(),
      };

      return { status: 'active_admin', admin };
    } catch (err) {
      if (err && typeof err === 'object') {
        return classifyRpcError(err as RpcErrorLike);
      }
      return {
        status: 'error',
        message: err instanceof Error ? err.message : 'Network error verifying admin access.',
      };
    }
  },
};
