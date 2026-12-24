import { evaluateCors } from './cors.ts';

export interface AuthUserSummary {
  user_id: string;
  email: string | null;
  phone: string | null;
  full_name: string | null;
  email_confirmed_at: string | null;
  created_at: string | null;
  last_sign_in_at: string | null;
  banned_until: string | null;
}

export interface MinimalUserClient {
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

export interface MinimalAdminAuthUser {
  id: string;
  email?: string | null;
  phone?: string | null;
  email_confirmed_at?: string | null;
  created_at?: string | null;
  last_sign_in_at?: string | null;
  banned_until?: string | null;
  user_metadata?: Record<string, unknown> | null;
}

export interface MinimalServiceAdminClient {
  auth: {
    admin: {
      listUsers: (params: { page: number; perPage: number }) => Promise<{
        data: { users?: MinimalAdminAuthUser[] } | null;
        error: { message?: string } | null;
      }>;
    };
  };
}

export interface AdminListAuthUsersDependencies {
  getEnv: (key: string) => string | undefined;
  createUserClient: (
    supabaseUrl: string,
    supabaseAnonKey: string,
    authHeader: string,
  ) => MinimalUserClient;
  createServiceRoleClient: (
    supabaseUrl: string,
    serviceRoleKey: string,
  ) => MinimalServiceAdminClient;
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
      'Cache-Control': 'no-store',
    },
  });
}

function redactSecrets(input: string, secrets: Array<string | undefined>): string {
  let output = input;
  for (const secret of secrets) {
    if (secret && secret.length >= 6) {
      output = output.split(secret).join('[REDACTED]');
    }
  }
  output = output.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
  return output;
}

function pickMetadataName(meta: Record<string, unknown> | null | undefined): string | null {
  if (!meta || typeof meta !== 'object') return null;
  for (const key of ['full_name', 'name', 'display_name']) {
    const val = meta[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return null;
}

export function createAdminListAuthUsersHandler(deps: AdminListAuthUsersDependencies) {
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

    if (req.method !== 'GET' && req.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed.' }, 405, cors.headers);
    }

    const supabaseUrl = deps.getEnv('SUPABASE_URL')?.trim();
    const supabaseAnonKey = deps.getEnv('SUPABASE_ANON_KEY')?.trim();
    const serviceRoleKey = deps.getEnv('SUPABASE_SERVICE_ROLE_KEY')?.trim();

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return jsonResponse(
        {
          error: 'Server Supabase configuration for admin Auth lookup is incomplete.',
          code: 'SERVER_CONFIG_MISSING',
        },
        503,
        cors.headers,
      );
    }

    const secrets = [serviceRoleKey, supabaseAnonKey];
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonResponse({ error: 'Missing Authorization Bearer token.' }, 401, cors.headers);
    }

    // 1. Authenticate caller via user JWT
    const userClient = deps.createUserClient(supabaseUrl, supabaseAnonKey, authHeader);
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) {
      return jsonResponse({ error: 'Invalid or expired session.' }, 401, cors.headers);
    }

    // 2. Enforce active admin verification + users.manage permission via DB RPC
    const { data: accessRaw, error: accessError } = await userClient.rpc('admin_get_current_access');
    if (accessError) {
      return jsonResponse(
        {
          error: redactSecrets(
            accessError.message || 'Permission verification failed.',
            secrets,
          ),
        },
        403,
        cors.headers,
      );
    }

    const accessRow = Array.isArray(accessRaw) ? accessRaw[0] : accessRaw;
    const accessRec =
      accessRow && typeof accessRow === 'object' ? (accessRow as Record<string, unknown>) : {};
    const isActiveAdmin = accessRec.is_active === true;
    const role = typeof accessRec.role === 'string' ? accessRec.role.toLowerCase() : '';
    const rawPerms = accessRec.permissions;
    const hasUsersManage = Array.isArray(rawPerms)
      ? rawPerms.some((p) => typeof p === 'string' && p.trim() === 'users.manage')
      : rawPerms && typeof rawPerms === 'object'
        ? (() => {
            const val = (rawPerms as Record<string, unknown>)['users.manage'];
            return val === true || val === 'true' || val === 1;
          })()
        : false;
    const canManageUsers = role === 'super_admin' || hasUsersManage;

    if (!isActiveAdmin || !canManageUsers) {
      return jsonResponse(
        { error: 'Permission denied: active admin with users.manage is required.' },
        403,
        cors.headers,
      );
    }

    // Optional targeted user_ids filter from POST JSON body
    let requestedUserIds: Set<string> | null = null;
    if (req.method === 'POST') {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      if (Array.isArray(body.user_ids)) {
        const cleanIds = body.user_ids
          .filter((id): id is string => typeof id === 'string')
          .map((id) => id.trim())
          .filter((id) => id.length > 0 && id.length <= 128);
        if (cleanIds.length > 0) {
          requestedUserIds = new Set(cleanIds);
        }
      }
    }

    // 3. Server-only Auth Admin API lookup (never exposed to browser)
    try {
      const adminClient = deps.createServiceRoleClient(supabaseUrl, serviceRoleKey);
      const users: AuthUserSummary[] = [];
      const seenUserIds = new Set<string>();
      const perPage = 1000;
      const maxPages = 50;
      let truncated = false;
      let pagesScanned = 0;

      for (let page = 1; page <= maxPages; page += 1) {
        const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage });
        if (error) {
          return jsonResponse(
            {
              error: redactSecrets(error.message || 'Failed to read Auth users.', secrets),
              code: 'AUTH_ADMIN_LIST_FAILED',
            },
            502,
            cors.headers,
          );
        }

        pagesScanned = page;
        const batch = data?.users ?? [];
        for (const u of batch) {
          const cleanId = typeof u.id === 'string' ? u.id.trim() : '';
          if (!cleanId || seenUserIds.has(cleanId)) {
            continue;
          }
          seenUserIds.add(cleanId);
          if (requestedUserIds && !requestedUserIds.has(cleanId)) {
            continue;
          }
          users.push({
            user_id: cleanId,
            email: typeof u.email === 'string' && u.email.length > 0 ? u.email : null,
            phone: typeof u.phone === 'string' && u.phone.length > 0 ? u.phone : null,
            full_name: pickMetadataName(u.user_metadata),
            email_confirmed_at: u.email_confirmed_at ?? null,
            created_at: u.created_at ?? null,
            last_sign_in_at: u.last_sign_in_at ?? null,
            banned_until: u.banned_until ?? null,
          });
        }

        const pagingMeta = data as { nextPage?: number | null; lastPage?: number | null } | null;
        if (batch.length < perPage || pagingMeta?.nextPage === null) {
          break;
        }
        if (typeof pagingMeta?.lastPage === 'number' && page >= pagingMeta.lastPage) {
          break;
        }
        if (requestedUserIds && seenUserIds.size >= requestedUserIds.size) {
          // Only stop early if every requested id has actually been matched in users[]
          if (users.length >= requestedUserIds.size) {
            break;
          }
        }
        if (page === maxPages) {
          truncated = true;
        }
      }

      return jsonResponse(
        { users, count: users.length, pages_scanned: pagesScanned, truncated },
        200,
        cors.headers,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected server error reading Auth users.';
      return jsonResponse(
        { error: redactSecrets(msg, secrets), code: 'AUTH_ADMIN_ERROR' },
        502,
        cors.headers,
      );
    }
  };
}
