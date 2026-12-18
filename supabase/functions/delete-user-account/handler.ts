import { evaluateCors } from './cors.ts';
import {
  extractJwtIssuedAtSeconds,
  generateIrreversibleRevokedDigest,
  redactSecrets,
  stripSensitiveTokenFields,
} from './security.ts';

export type ArchiveStatus =
  | 'pending'
  | 'archiving'
  | 'cards_suspended'
  | 'auth_deleted'
  | 'auth_deletion_failed';

export interface QueryResult<T = Record<string, unknown>> {
  data: T[] | null;
  error: { message?: string; code?: string } | null;
}

export interface TableQueryBuilder {
  select: (columns: string) => TableQueryBuilder;
  insert: (values: Record<string, unknown> | Record<string, unknown>[]) => TableQueryBuilder;
  update: (values: Record<string, unknown>) => TableQueryBuilder;
  delete: () => TableQueryBuilder;
  eq: (col: string, val: unknown) => TableQueryBuilder;
  in: (col: string, vals: unknown[]) => TableQueryBuilder;
  limit: (count: number) => TableQueryBuilder;
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: { message?: string; code?: string } | null }>;
  single: () => Promise<{ data: Record<string, unknown> | null; error: { message?: string; code?: string } | null }>;
  then: PromiseLike<QueryResult>['then'];
}

export interface MinimalCallerUserClient {
  auth: {
    getUser: () => Promise<{
      data: {
        user: {
          id: string;
          email?: string | null;
          phone?: string | null;
          created_at?: string | null;
          user_metadata?: Record<string, unknown> | null;
        } | null;
      };
      error: { message?: string } | null;
    }>;
  };
}

export interface MinimalReauthClient {
  auth: {
    signInWithPassword: (params: { email: string; password: string }) => Promise<{
      data: { user: { id: string } | null };
      error: { message?: string } | null;
    }>;
    verifyOtp: (params: { email: string; token: string; type: string }) => Promise<{
      data: { user: { id: string } | null };
      error: { message?: string } | null;
    }>;
  };
}

export interface MinimalServiceClient {
  from: (table: string) => TableQueryBuilder;
  auth: {
    admin: {
      getUserById: (uid: string) => Promise<{
        data: {
          user: {
            id: string;
            email?: string | null;
            phone?: string | null;
            created_at?: string | null;
            last_sign_in_at?: string | null;
            email_confirmed_at?: string | null;
            user_metadata?: Record<string, unknown> | null;
          } | null;
        };
        error: { message?: string } | null;
      }>;
      deleteUser: (uid: string) => Promise<{
        data: unknown;
        error: { message?: string; status?: number } | null;
      }>;
      signOut?: (jwt: string, scope?: 'global' | 'local' | 'others') => Promise<{
        error: { message?: string } | null;
      }>;
    };
  };
}

export interface DeleteAccountDependencies {
  getEnv: (key: string) => string | undefined;
  createUserClient: (
    supabaseUrl: string,
    supabaseAnonKey: string,
    authHeader: string,
  ) => MinimalCallerUserClient;
  createReauthClient: (supabaseUrl: string, supabaseAnonKey: string) => MinimalReauthClient;
  createServiceRoleClient: (supabaseUrl: string, serviceRoleKey: string) => MinimalServiceClient;
  now?: () => Date;
}

const inFlightUserIds = new Set<string>();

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

function pickStr(rec: Record<string, unknown> | null | undefined, keys: string[]): string {
  if (!rec) return '';
  for (const key of keys) {
    const val = rec[key];
    if (typeof val === 'string' && val.trim().length > 0) return val.trim();
  }
  return '';
}

async function safeSelectMany(
  client: MinimalServiceClient,
  table: string,
  columns: string,
  filterFn: (qb: TableQueryBuilder) => TableQueryBuilder,
): Promise<Record<string, unknown>[]> {
  try {
    const res = await filterFn(client.from(table).select(columns));
    if (res.error || !Array.isArray(res.data)) return [];
    return res.data;
  } catch {
    return [];
  }
}

async function writeAuditLogSafe(
  client: MinimalServiceClient,
  entry: Record<string, unknown>,
): Promise<void> {
  const sanitized = stripSensitiveTokenFields(entry);
  try {
    await client.from('admin_audit_logs').insert(sanitized);
  } catch {
    // Best-effort audit write; archive record preserves full operational state.
  }
}

async function invalidateAndSuspendCard(
  client: MinimalServiceClient,
  cardId: string,
  revokedDigest: string,
  reason: string,
  nowIso: string,
): Promise<{ ok: boolean; error?: string }> {
  // Attempt to invalidate token hash and suspend card without touching serial_number or deleting row.
  const payloads: Array<Record<string, unknown>> = [
    {
      status: 'suspended',
      qr_token_hash: revokedDigest,
      qr_token: null,
      revoked_at: nowIso,
      suspension_reason: reason,
      updated_at: nowIso,
    },
    {
      status: 'suspended',
      token_hash: revokedDigest,
      qr_token: null,
      updated_at: nowIso,
    },
    {
      status: 'suspended',
      qr_token_hash: revokedDigest,
      updated_at: nowIso,
    },
    {
      status: 'suspended',
      updated_at: nowIso,
    },
  ];

  let lastError = 'Failed to suspend card in qr_cards.';
  for (const payload of payloads) {
    try {
      const res = await client.from('qr_cards').update(payload).eq('id', cardId);
      if (!res.error) {
        return { ok: true };
      }
      lastError = res.error.message || lastError;
    } catch (err) {
      lastError = err instanceof Error ? err.message : lastError;
    }
  }
  return { ok: false, error: lastError };
}

export function createDeleteUserAccountHandler(deps: DeleteAccountDependencies) {
  const nowFn = deps.now ?? (() => new Date());

  return async (req: Request): Promise<Response> => {
    const cors = evaluateCors(req, deps.getEnv('ALLOWED_ORIGIN'));
    if (!cors.allowed) {
      return jsonResponse(
        {
          error: cors.configured
            ? 'Origin is not permitted by ALLOWED_ORIGIN.'
            : 'Server CORS configuration (ALLOWED_ORIGIN) is missing.',
          code: cors.reason,
        },
        cors.configured ? 403 : 500,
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
    const serviceRoleKey = deps.getEnv('SUPABASE_SERVICE_ROLE_KEY')?.trim();

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return jsonResponse(
        { error: 'Server Supabase configuration is incomplete.', code: 'SERVER_CONFIG_MISSING' },
        503,
        cors.headers,
      );
    }

    const secrets = [serviceRoleKey, supabaseAnonKey];
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonResponse({ error: 'Missing Authorization Bearer token.' }, 401, cors.headers);
    }
    const callerJwt = authHeader.slice(7).trim();

    // =========================================================================
    // PHASE A: Authentication, Re-Authentication, Admin Guard, Concurrency Lock
    // =========================================================================
    const userClient = deps.createUserClient(supabaseUrl, supabaseAnonKey, authHeader);
    const { data: callerData, error: callerError } = await userClient.auth.getUser();
    const callerUser = callerData.user;
    if (callerError || !callerUser) {
      return jsonResponse({ error: 'Invalid or expired session.' }, 401, cors.headers);
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const requestedTargetId =
      typeof body.target_user_id === 'string' && body.target_user_id.trim().length > 0
        ? body.target_user_id.trim()
        : callerUser.id;

    // Never trust user_id supplied from browser without strict match to authenticated caller.
    if (requestedTargetId !== callerUser.id) {
      return jsonResponse(
        {
          error: 'Target user mismatch: you may only delete your own authenticated account.',
          code: 'USER_MISMATCH',
        },
        403,
        cors.headers,
      );
    }

    const targetUserId = callerUser.id;
    const deletionReason =
      typeof body.reason === 'string' && body.reason.trim().length > 0
        ? body.reason.trim().slice(0, 500)
        : 'user_requested_account_deletion';

    // Re-authentication check before destructive account deletion
    const password = typeof body.password === 'string' ? body.password : '';
    const otpToken = typeof body.otp_token === 'string' ? body.otp_token.trim() : '';
    const reauthMethod = typeof body.reauth_method === 'string' ? body.reauth_method.trim() : '';
    const confirmEmail =
      typeof body.confirm_email === 'string' ? body.confirm_email.trim().toLowerCase() : '';

    let reauthenticated = false;
    const reauthClient = deps.createReauthClient(supabaseUrl, supabaseAnonKey);

    if (password && callerUser.email) {
      const { data: reauthData, error: reauthErr } = await reauthClient.auth.signInWithPassword({
        email: callerUser.email,
        password,
      });
      if (!reauthErr && reauthData.user?.id === targetUserId) {
        reauthenticated = true;
      }
    } else if (otpToken && callerUser.email) {
      const { data: otpData, error: otpErr } = await reauthClient.auth.verifyOtp({
        email: callerUser.email,
        token: otpToken,
        type: 'email',
      });
      if (!otpErr && otpData.user?.id === targetUserId) {
        reauthenticated = true;
      }
    } else if (
      reauthMethod === 'recent_reauth' &&
      callerUser.email &&
      confirmEmail === callerUser.email.toLowerCase()
    ) {
      const iat = extractJwtIssuedAtSeconds(callerJwt);
      const nowSec = Math.floor(nowFn().getTime() / 1000);
      if (iat !== null && nowSec - iat <= 300 && iat <= nowSec + 30) {
        reauthenticated = true;
      }
    }

    if (!reauthenticated) {
      return jsonResponse(
        {
          error: 'Recent re-authentication (password, OTP, or fresh login) is required before deleting an account.',
          code: 'REAUTH_REQUIRED',
        },
        401,
        cors.headers,
      );
    }

    if (inFlightUserIds.has(targetUserId)) {
      return jsonResponse(
        { error: 'Account deletion is already in progress.', code: 'DELETION_IN_PROGRESS' },
        409,
        cors.headers,
      );
    }

    inFlightUserIds.add(targetUserId);
    const serviceClient = deps.createServiceRoleClient(supabaseUrl, serviceRoleKey);

    try {
      // Block deleting any administrator account without a separate explicit admin offboarding flow
      const adminRows = await safeSelectMany(
        serviceClient,
        'admin_users',
        'id, user_id, role, is_active',
        (qb) => qb.eq('user_id', targetUserId).limit(1),
      );
      if (adminRows.length > 0) {
        return jsonResponse(
          {
            error: 'Admin accounts cannot be deleted through standard account deletion.',
            code: 'ADMIN_ACCOUNT_PROTECTED',
          },
          403,
          cors.headers,
        );
      }

      // Check existing archive state to prevent duplicate/concurrent deletions
      const existingArchives = await safeSelectMany(
        serviceClient,
        'deleted_accounts_archive',
        'id, original_user_id, archive_status, cards_count, deleted_at, updated_at',
        (qb) => qb.eq('original_user_id', targetUserId).limit(1),
      );
      const existingArchive = existingArchives[0];
      if (existingArchive) {
        const status = pickStr(existingArchive, ['archive_status']);
        if (status === 'auth_deleted') {
          return jsonResponse(
            {
              error: 'Account has already been archived and deleted.',
              code: 'ALREADY_DELETED',
              archive_id: existingArchive.id,
            },
            409,
            cors.headers,
          );
        }
        if (status === 'archiving' || status === 'pending') {
          return jsonResponse(
            {
              error: 'Account archival is already running.',
              code: 'DELETION_IN_PROGRESS',
              archive_id: existingArchive.id,
            },
            409,
            cors.headers,
          );
        }
      }

      const nowIso = nowFn().toISOString();
      let archiveId = pickStr(existingArchive, ['id']);
      let cardsCount = Number(existingArchive?.cards_count ?? 0);

      // =========================================================================
      // PHASE B & C: Archive Account + Cards + Snapshots, Suspend Cards & Clear FKs
      // Skip re-archiving if resuming from cards_suspended / auth_deletion_failed
      // =========================================================================
      if (!existingArchive) {
        const { data: authLookup } = await serviceClient.auth.admin.getUserById(targetUserId);
        const authUser = authLookup.user;

        const profileRows = await safeSelectMany(
          serviceClient,
          'profiles',
          '*',
          (qb) => qb.eq('user_id', targetUserId).limit(1),
        );
        const fallbackProfileRows =
          profileRows.length > 0
            ? profileRows
            : await safeSelectMany(serviceClient, 'profiles', '*', (qb) =>
                qb.eq('id', targetUserId).limit(1),
              );
        const profile = fallbackProfileRows[0] ?? {};

        const fullName =
          pickStr(profile, ['full_name', 'fullName', 'name', 'display_name']) ||
          pickStr(authUser?.user_metadata ?? {}, ['full_name', 'name', 'display_name']);
        const email = authUser?.email ?? callerUser.email ?? pickStr(profile, ['email']) ?? '';
        const phone =
          pickStr(profile, ['phone', 'phone_number', 'mobile']) || authUser?.phone || '';

        // 1. Collect all user activations & owned cards
        const activations = await safeSelectMany(
          serviceClient,
          'card_activations',
          '*',
          (qb) => qb.eq('user_id', targetUserId),
        );
        const ownedCardsDirect = await safeSelectMany(
          serviceClient,
          'qr_cards',
          'id, serial_number, batch_id, service_id, status, owner_id, activated_at, last_scan_at, scan_count, created_at, updated_at, notes',
          (qb) => qb.eq('owner_id', targetUserId),
        );

        const cardIdSet = new Set<string>();
        const activationsByCard = new Map<string, Record<string, unknown>[]>();

        for (const act of activations) {
          const cid = pickStr(act, ['card_id']);
          if (!cid) continue;
          cardIdSet.add(cid);
          const list = activationsByCard.get(cid) ?? [];
          list.push(act);
          activationsByCard.set(cid, list);
        }
        for (const c of ownedCardsDirect) {
          const cid = pickStr(c, ['id']);
          if (cid) cardIdSet.add(cid);
        }

        const uniqueCardIds = Array.from(cardIdSet);
        cardsCount = uniqueCardIds.length;

        const cards =
          uniqueCardIds.length > 0
            ? await safeSelectMany(
                serviceClient,
                'qr_cards',
                'id, serial_number, batch_id, service_id, status, owner_id, activated_at, last_scan_at, scan_count, created_at, updated_at, notes',
                (qb) => qb.in('id', uniqueCardIds),
              )
            : [];
        const cardById = new Map<string, Record<string, unknown>>();
        for (const c of cards) {
          const cid = pickStr(c, ['id']);
          if (cid) cardById.set(cid, c);
        }

        // Fetch referenced services metadata
        const serviceIds = Array.from(
          new Set(
            [
              ...cards.map((c) => pickStr(c, ['service_id'])),
              ...activations.map((a) => pickStr(a, ['service_id'])),
            ].filter(Boolean),
          ),
        );
        const services =
          serviceIds.length > 0
            ? await safeSelectMany(serviceClient, 'services', '*', (qb) =>
                qb.in('id', serviceIds),
              )
            : [];
        const serviceById = new Map<string, Record<string, unknown>>();
        for (const srv of services) {
          const sid = pickStr(srv, ['id']);
          if (sid) serviceById.set(sid, srv);
        }

        // Fetch car_vehicle_profiles (and display flags) associated with user or cards
        const carProfilesByUser = await safeSelectMany(
          serviceClient,
          'car_vehicle_profiles',
          '*',
          (qb) => qb.eq('user_id', targetUserId),
        );
        const carProfilesByCard =
          uniqueCardIds.length > 0
            ? await safeSelectMany(serviceClient, 'car_vehicle_profiles', '*', (qb) =>
                qb.in('card_id', uniqueCardIds),
              )
            : [];
        const carProfilesMerged = [...carProfilesByUser, ...carProfilesByCard];

        // Fetch ownership history snapshot (we NEVER delete card_ownership_history)
        const ownershipRows =
          uniqueCardIds.length > 0
            ? await safeSelectMany(serviceClient, 'card_ownership_history', '*', (qb) =>
                qb.in('card_id', uniqueCardIds),
              )
            : [];
        const ownershipByCard = new Map<string, Record<string, unknown>[]>();
        for (const own of ownershipRows) {
          const cid = pickStr(own, ['card_id']);
          if (!cid) continue;
          const list = ownershipByCard.get(cid) ?? [];
          list.push(own);
          ownershipByCard.set(cid, list);
        }

        // 2. Insert archive master row into deleted_accounts_archive
        const archiveInsertPayload = stripSensitiveTokenFields({
          original_user_id: targetUserId,
          email: email || null,
          phone: phone || null,
          full_name: fullName || null,
          deletion_reason: deletionReason,
          archive_status: 'archiving' as ArchiveStatus,
          cards_count: cardsCount,
          requested_at: nowIso,
          created_at: nowIso,
          updated_at: nowIso,
          profile_snapshot: {
            profile,
            auth_created_at: authUser?.created_at ?? null,
            auth_last_sign_in_at: authUser?.last_sign_in_at ?? null,
            email_confirmed_at: authUser?.email_confirmed_at ?? null,
          },
        });

        const { data: createdArchive, error: archiveInsertErr } = await serviceClient
          .from('deleted_accounts_archive')
          .insert(archiveInsertPayload)
          .single();

        if (archiveInsertErr || !createdArchive) {
          return jsonResponse(
            {
              error: redactSecrets(
                archiveInsertErr?.message || 'Failed to create deleted account archive record.',
                secrets,
              ),
              code: 'ARCHIVE_INSERT_FAILED',
            },
            500,
            cors.headers,
          );
        }

        archiveId = pickStr(createdArchive, ['id']);

        // 3. Save every card into deleted_account_cards (NO raw QR token)
        if (uniqueCardIds.length > 0) {
          const cardArchiveRows = uniqueCardIds.map((cardId) => {
            const card = cardById.get(cardId) ?? {};
            const cardActs = activationsByCard.get(cardId) ?? [];
            const latestAct = cardActs[0] ?? {};
            const serviceId =
              pickStr(card, ['service_id']) || pickStr(latestAct, ['service_id']);
            const srv = serviceId ? serviceById.get(serviceId) ?? {} : {};
            const matchingCarProfiles = carProfilesMerged.filter(
              (cp) =>
                pickStr(cp, ['card_id']) === cardId ||
                (!pickStr(cp, ['card_id']) && pickStr(cp, ['user_id']) === targetUserId),
            );
            const cardOwnership = ownershipByCard.get(cardId) ?? [];

            return stripSensitiveTokenFields({
              deleted_account_id: archiveId,
              original_user_id: targetUserId,
              card_id: cardId,
              serial_number:
                pickStr(card, ['serial_number']) || pickStr(latestAct, ['serial_number']),
              service_id: serviceId || null,
              service_code: pickStr(srv, ['service_code', 'code']) || null,
              service_name_ar:
                pickStr(srv, ['service_name_ar', 'name_ar']) ||
                pickStr(latestAct, ['service_name_ar']) ||
                null,
              service_name_en:
                pickStr(srv, ['service_name_en', 'name_en']) ||
                pickStr(latestAct, ['service_name_en']) ||
                null,
              previous_status: pickStr(card, ['status']) || 'active',
              current_status: 'suspended',
              activated_at:
                pickStr(card, ['activated_at']) || pickStr(latestAct, ['activated_at']) || null,
              deactivated_at: nowIso,
              suspension_reason: `Account deleted: ${deletionReason}`,
              reissued_count: 0,
              activation_snapshot: cardActs,
              service_snapshot: {
                service: srv,
                car_vehicle_profiles: matchingCarProfiles,
              },
              ownership_snapshot: cardOwnership,
              created_at: nowIso,
              updated_at: nowIso,
            });
          });

          const { error: cardsInsertErr } = await serviceClient
            .from('deleted_account_cards')
            .insert(cardArchiveRows);

          if (cardsInsertErr) {
            await serviceClient
              .from('deleted_accounts_archive')
              .update({
                archive_status: 'auth_deletion_failed',
                last_error: redactSecrets(
                  cardsInsertErr.message || 'Failed archiving user cards.',
                  secrets,
                ),
                updated_at: nowIso,
              })
              .eq('id', archiveId);

            return jsonResponse(
              {
                error: 'Failed to archive user cards; Auth deletion aborted.',
                code: 'ARCHIVE_CARDS_FAILED',
                archive_id: archiveId,
              },
              500,
              cors.headers,
            );
          }
        }

        // Phase C: Suspend every card, invalidate old QR token, preserve serial_number
        for (const cardId of uniqueCardIds) {
          const revokedDigest = await generateIrreversibleRevokedDigest();
          const suspRes = await invalidateAndSuspendCard(
            serviceClient,
            cardId,
            revokedDigest,
            `Account deleted (${deletionReason})`,
            nowIso,
          );
          if (!suspRes.ok) {
            await serviceClient
              .from('deleted_accounts_archive')
              .update({
                archive_status: 'auth_deletion_failed',
                last_error: redactSecrets(suspRes.error || 'Card suspension failed.', secrets),
                updated_at: nowIso,
              })
              .eq('id', archiveId);

            return jsonResponse(
              {
                error: 'Failed to suspend one or more cards; Auth deletion aborted safely.',
                code: 'CARD_SUSPEND_FAILED',
                archive_id: archiveId,
              },
              500,
              cors.headers,
            );
          }

          await writeAuditLogSafe(serviceClient, {
            admin_id: null,
            actor_id: targetUserId,
            action_type: 'card_suspended_on_account_deletion',
            entity_type: 'qr_card',
            entity_id: cardId,
            entity_label: pickStr(cardById.get(cardId), ['serial_number']) || cardId,
            summary_ar: 'إيقاف البطاقة وإبطال رمز QR عند حذف حساب المالك',
            summary_en: 'Card suspended and QR token invalidated upon owner account deletion',
            metadata: {
              deleted_account_id: archiveId,
              previous_status: pickStr(cardById.get(cardId), ['status']) || 'active',
              new_status: 'suspended',
            },
            created_at: nowIso,
          });
        }

        // Safely clear FK-blocking activation / attempt rows AFTER archiving snapshots above.
        // Never delete qr_cards, card_ownership_history, or admin_audit_logs.
        await serviceClient
          .from('card_activation_attempts')
          .delete()
          .eq('user_id', targetUserId);
        await serviceClient.from('card_activations').delete().eq('user_id', targetUserId);

        await serviceClient
          .from('deleted_accounts_archive')
          .update({
            archive_status: 'cards_suspended' as ArchiveStatus,
            updated_at: nowIso,
          })
          .eq('id', archiveId);

        await writeAuditLogSafe(serviceClient, {
          admin_id: null,
          actor_id: targetUserId,
          action_type: 'account_archived',
          entity_type: 'deleted_account',
          entity_id: archiveId,
          entity_label: email || targetUserId,
          summary_ar: `أرشفة الحساب المحذوف (${cardsCount} بطاقة)`,
          summary_en: `Archived user account (${cardsCount} cards suspended)`,
          metadata: {
            original_user_id: targetUserId,
            cards_count: cardsCount,
            reason: deletionReason,
          },
          created_at: nowIso,
        });
      }

      // =========================================================================
      // PHASE D: Delete Auth User via Supabase Auth Admin API
      // =========================================================================
      if (typeof serviceClient.auth.admin.signOut === 'function') {
        try {
          await serviceClient.auth.admin.signOut(callerJwt, 'global');
        } catch {
          // Ignore non-fatal global signout error before deleteUser
        }
      }

      const { error: deleteAuthErr } = await serviceClient.auth.admin.deleteUser(targetUserId);
      const completedAtIso = nowFn().toISOString();

      if (deleteAuthErr) {
        const safeErrMsg = redactSecrets(
          deleteAuthErr.message || 'Auth user deletion failed.',
          secrets,
        );
        await serviceClient
          .from('deleted_accounts_archive')
          .update({
            archive_status: 'auth_deletion_failed' as ArchiveStatus,
            last_error: safeErrMsg,
            updated_at: completedAtIso,
          })
          .eq('id', archiveId);

        await writeAuditLogSafe(serviceClient, {
          admin_id: null,
          actor_id: targetUserId,
          action_type: 'auth_deletion_failed',
          entity_type: 'deleted_account',
          entity_id: archiveId,
          entity_label: targetUserId,
          summary_ar: 'فشل حذف حساب Auth بعد أرشفة الحساب وإيقاف الكروت',
          summary_en: 'Auth deletion failed after account archival and card suspension',
          metadata: {
            original_user_id: targetUserId,
            cards_count: cardsCount,
            error: safeErrMsg,
          },
          created_at: completedAtIso,
        });

        return jsonResponse(
          {
            error: 'Account archived and cards suspended, but Auth deletion failed.',
            code: 'AUTH_DELETION_FAILED',
            archive_id: archiveId,
            archive_status: 'auth_deletion_failed',
            cards_count: cardsCount,
          },
          502,
          cors.headers,
        );
      }

      await serviceClient
        .from('deleted_accounts_archive')
        .update({
          archive_status: 'auth_deleted' as ArchiveStatus,
          deleted_at: completedAtIso,
          last_error: null,
          updated_at: completedAtIso,
        })
        .eq('id', archiveId);

      await writeAuditLogSafe(serviceClient, {
        admin_id: null,
        actor_id: targetUserId,
        action_type: 'account_auth_deleted',
        entity_type: 'deleted_account',
        entity_id: archiveId,
        entity_label: targetUserId,
        summary_ar: 'اكتمال حذف حساب Auth وتأكيد أرشفة الحساب والكروت',
        summary_en: 'Completed Auth user deletion and finalized account archive',
        metadata: {
          original_user_id: targetUserId,
          cards_count: cardsCount,
          deleted_at: completedAtIso,
        },
        created_at: completedAtIso,
      });

      return jsonResponse(
        {
          success: true,
          archive_id: archiveId,
          archive_status: 'auth_deleted',
          cards_count: cardsCount,
          deleted_at: completedAtIso,
        },
        200,
        cors.headers,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected server error.';
      return jsonResponse(
        { error: redactSecrets(msg, secrets), code: 'DELETE_ACCOUNT_ERROR' },
        500,
        cors.headers,
      );
    } finally {
      inFlightUserIds.delete(targetUserId);
    }
  };
}
