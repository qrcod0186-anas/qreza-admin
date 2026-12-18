import { evaluateCors } from './cors.ts';
import {
  redactSecrets,
  stripSensitiveTokenFields,
} from '../delete-user-account/security.ts';

export const PROTECTED_TABLES = new Set([
  'deleted_accounts_archive',
  'deleted_account_cards',
  'deleted_account_card_print_history',
  'qr_cards',
  'card_ownership_history',
  'admin_audit_logs',
  'profiles',
  'services',
  'admin_users',
  'card_activations',
]);

export const ALLOWED_CLEANUP_CATEGORY = 'expired_activation_attempts_30d';

export interface QueryResult<T = Record<string, unknown>> {
  data: T[] | null;
  count?: number | null;
  error: { message?: string; code?: string } | null;
}

export interface AdminTableQueryBuilder {
  select: (columns: string, options?: { count?: 'exact'; head?: boolean }) => AdminTableQueryBuilder;
  insert: (values: Record<string, unknown> | Record<string, unknown>[]) => AdminTableQueryBuilder;
  update: (values: Record<string, unknown>) => AdminTableQueryBuilder;
  delete: (options?: { count?: 'exact' }) => AdminTableQueryBuilder;
  eq: (col: string, val: unknown) => AdminTableQueryBuilder;
  in: (col: string, vals: unknown[]) => AdminTableQueryBuilder;
  lt: (col: string, val: unknown) => AdminTableQueryBuilder;
  order: (col: string, options?: { ascending?: boolean }) => AdminTableQueryBuilder;
  limit: (count: number) => AdminTableQueryBuilder;
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: { message?: string; code?: string } | null }>;
  single: () => Promise<{ data: Record<string, unknown> | null; error: { message?: string; code?: string } | null }>;
  then: PromiseLike<QueryResult>['then'];
}

export interface MinimalAdminCallerClient {
  auth: {
    getUser: () => Promise<{
      data: { user: { id: string; email?: string | null } | null };
      error: { message?: string } | null;
    }>;
  };
  rpc: (
    fn: string,
    params?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message?: string; code?: string } | null }>;
}

export interface MinimalAdminServiceClient {
  from: (table: string) => AdminTableQueryBuilder;
  auth: {
    admin: {
      deleteUser: (uid: string) => Promise<{
        data: unknown;
        error: { message?: string; status?: number } | null;
      }>;
    };
  };
}

export interface AdminDeletedAccountsDependencies {
  getEnv: (key: string) => string | undefined;
  createUserClient: (
    supabaseUrl: string,
    supabaseAnonKey: string,
    authHeader: string,
  ) => MinimalAdminCallerClient;
  createServiceRoleClient: (
    supabaseUrl: string,
    serviceRoleKey: string,
  ) => MinimalAdminServiceClient;
  now?: () => Date;
}

interface VerifiedAdminContext {
  userId: string;
  adminId: string;
  adminName: string;
  role: string;
  permissions: Record<string, unknown>;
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

function pickStr(rec: Record<string, unknown> | null | undefined, keys: string[]): string {
  if (!rec) return '';
  for (const key of keys) {
    const val = rec[key];
    if (typeof val === 'string' && val.trim().length > 0) return val.trim();
  }
  return '';
}

function hasPerm(ctx: VerifiedAdminContext, permission: string): boolean {
  if (ctx.role === 'super_admin') return true;
  const val = ctx.permissions[permission];
  return val === true || val === 'true';
}

async function verifyActiveAdmin(
  userClient: MinimalAdminCallerClient,
): Promise<{ ok: true; ctx: VerifiedAdminContext } | { ok: false; status: number; error: string }> {
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) {
    return { ok: false, status: 401, error: 'Invalid or expired session.' };
  }

  const { data: accessRaw, error: accessErr } = await userClient.rpc('admin_get_current_access');
  if (accessErr) {
    return { ok: false, status: 403, error: 'Failed to verify administrator permissions.' };
  }

  const row = Array.isArray(accessRaw) ? accessRaw[0] : accessRaw;
  const rec = row && typeof row === 'object' ? (row as Record<string, unknown>) : {};
  const isActive = rec.is_active === true;
  const role = typeof rec.role === 'string' ? rec.role.toLowerCase() : '';
  const permissions =
    rec.permissions && typeof rec.permissions === 'object'
      ? (rec.permissions as Record<string, unknown>)
      : {};

  if (!isActive || !role) {
    return { ok: false, status: 403, error: 'Active administrator access is required.' };
  }

  return {
    ok: true,
    ctx: {
      userId: userData.user.id,
      adminId: pickStr(rec, ['id', 'admin_id']) || userData.user.id,
      adminName:
        pickStr(rec, ['full_name', 'name', 'email']) || userData.user.email || userData.user.id,
      role,
      permissions,
    },
  };
}

async function safeSelect(
  client: MinimalAdminServiceClient,
  table: string,
  columns: string,
  build?: (qb: AdminTableQueryBuilder) => AdminTableQueryBuilder,
): Promise<Record<string, unknown>[]> {
  try {
    const base = client.from(table).select(columns);
    const res = await (build ? build(base) : base);
    if (res.error || !Array.isArray(res.data)) return [];
    return res.data;
  } catch {
    return [];
  }
}

async function writeAuditLogSafe(
  client: MinimalAdminServiceClient,
  entry: Record<string, unknown>,
): Promise<void> {
  const sanitized = stripSensitiveTokenFields(entry);
  try {
    await client.from('admin_audit_logs').insert(sanitized);
  } catch {
    // Non-fatal fallback
  }
}

const RELEVANT_AUDIT_ACTIONS = new Set([
  'account_archived',
  'card_suspended_on_account_deletion',
  'auth_deletion_failed',
  'account_auth_deleted',
  'account_deletion_completed',
  'deleted_card_qr_reissued',
  'deleted_card_reprinted',
  'data_initialization_executed',
]);

export function createAdminDeletedAccountsHandler(deps: AdminDeletedAccountsDependencies) {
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

    const userClient = deps.createUserClient(supabaseUrl, supabaseAnonKey, authHeader);
    const adminCheck = await verifyActiveAdmin(userClient);
    if (!adminCheck.ok) {
      return jsonResponse({ error: adminCheck.error }, adminCheck.status, cors.headers);
    }
    const admin = adminCheck.ctx;

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action.trim() : 'list_archive';
    const serviceClient = deps.createServiceRoleClient(supabaseUrl, serviceRoleKey);

    try {
      // =======================================================================
      // ACTION 1: list_archive (Reads strictly from archive + live card status)
      // =======================================================================
      if (action === 'list_archive') {
        const canViewArchive =
          hasPerm(admin, 'users.manage') ||
          hasPerm(admin, 'cards.manage') ||
          hasPerm(admin, 'audit.view') ||
          hasPerm(admin, 'admins.manage') ||
          hasPerm(admin, 'settings.manage');

        if (!canViewArchive) {
          return jsonResponse(
            { error: 'Permission denied: admin permission required to view deleted accounts archive.' },
            403,
            cors.headers,
          );
        }

        const [accountsRaw, archiveCardsRaw, printHistoryRaw, auditRaw] = await Promise.all([
          safeSelect(serviceClient, 'deleted_accounts_archive', '*', (qb) =>
            qb.order('created_at', { ascending: false }).limit(500),
          ),
          safeSelect(serviceClient, 'deleted_account_cards', '*', (qb) =>
            qb.order('created_at', { ascending: false }).limit(2000),
          ),
          safeSelect(serviceClient, 'deleted_account_card_print_history', '*', (qb) =>
            qb.order('created_at', { ascending: false }).limit(2000),
          ),
          safeSelect(serviceClient, 'admin_audit_logs', '*', (qb) =>
            qb.order('created_at', { ascending: false }).limit(500),
          ),
        ]);

        const cardIds = Array.from(
          new Set(
            archiveCardsRaw
              .map((c) => pickStr(c, ['card_id']))
              .filter(Boolean),
          ),
        );

        // Select safe columns ONLY from qr_cards — never select qr_token or token_hash.
        const [liveCardsRaw, ownershipRaw] =
          cardIds.length > 0
            ? await Promise.all([
                safeSelect(
                  serviceClient,
                  'qr_cards',
                  'id, serial_number, status, owner_id, activated_at, last_scan_at, scan_count, updated_at',
                  (qb) => qb.in('id', cardIds),
                ),
                safeSelect(serviceClient, 'card_ownership_history', '*', (qb) =>
                  qb.in('card_id', cardIds).order('created_at', { ascending: false }),
                ),
              ])
            : [[], []];

        const liveCardById = new Map<string, Record<string, unknown>>();
        for (const c of liveCardsRaw) {
          const cid = pickStr(c, ['id']);
          if (cid) liveCardById.set(cid, c);
        }

        const ownershipByCardId = new Map<string, Record<string, unknown>[]>();
        for (const own of ownershipRaw) {
          const cid = pickStr(own, ['card_id']);
          if (!cid) continue;
          const list = ownershipByCardId.get(cid) ?? [];
          list.push(stripSensitiveTokenFields(own));
          ownershipByCardId.set(cid, list);
        }

        const sanitizedPrintHistory = printHistoryRaw.map((p) => stripSensitiveTokenFields(p));
        const printCountByCardArchiveId = new Map<string, number>();
        const reissuePrintCountByCardArchiveId = new Map<string, number>();

        for (const p of sanitizedPrintHistory) {
          const archiveCardId = pickStr(p, ['deleted_account_card_id']);
          if (!archiveCardId) continue;
          printCountByCardArchiveId.set(
            archiveCardId,
            (printCountByCardArchiveId.get(archiveCardId) ?? 0) + 1,
          );
          if (pickStr(p, ['action_type']) === 'reissue_and_print') {
            reissuePrintCountByCardArchiveId.set(
              archiveCardId,
              (reissuePrintCountByCardArchiveId.get(archiveCardId) ?? 0) + 1,
            );
          }
        }

        const sanitizedCards = archiveCardsRaw.map((cardRow) => {
          const clean = stripSensitiveTokenFields(cardRow);
          const cardId = pickStr(clean, ['card_id']);
          const archiveCardId = pickStr(clean, ['id']);
          const liveCard = cardId ? liveCardById.get(cardId) : undefined;
          const liveStatus = pickStr(liveCard, ['status']) || pickStr(clean, ['current_status']) || 'suspended';
          const storedReissuedCount = Number(clean.reissued_count ?? 0);
          const effectiveReissuedCount = Math.max(
            Number.isFinite(storedReissuedCount) ? storedReissuedCount : 0,
            reissuePrintCountByCardArchiveId.get(archiveCardId) ?? 0,
          );

          return {
            ...clean,
            current_status: liveStatus,
            serial_number: pickStr(clean, ['serial_number']) || pickStr(liveCard, ['serial_number']),
            reissued_count: effectiveReissuedCount,
            print_count: printCountByCardArchiveId.get(archiveCardId) ?? 0,
            live_ownership_history: cardId ? ownershipByCardId.get(cardId) ?? [] : [],
          };
        });

        const sanitizedAccounts = accountsRaw.map((acc) => stripSensitiveTokenFields(acc));
        const relevantAudits = auditRaw
          .filter((a) => RELEVANT_AUDIT_ACTIONS.has(pickStr(a, ['action_type', 'action'])))
          .map((a) => stripSensitiveTokenFields(a));

        const summary = {
          deletedAccountsCount: sanitizedAccounts.length,
          archivedCardsCount: sanitizedCards.length,
          suspendedCardsCount: sanitizedCards.filter((c) => c.current_status === 'suspended').length,
          reissuedCardsCount: sanitizedCards.filter((c) => c.reissued_count > 0).length,
          failedAuthDeletionsCount: sanitizedAccounts.filter((a) => {
            const st = pickStr(a, ['archive_status']);
            return st === 'auth_deletion_failed' || st === 'cards_suspended' || st === 'archiving' || st === 'pending';
          }).length,
        };

        return jsonResponse(
          {
            summary,
            accounts: sanitizedAccounts,
            cards: sanitizedCards,
            print_history: sanitizedPrintHistory,
            audit_logs: relevantAudits,
          },
          200,
          cors.headers,
        );
      }

      // =======================================================================
      // ACTION 2: complete_auth_deletion (Safe admin retry/completion)
      // =======================================================================
      if (action === 'complete_auth_deletion') {
        if (!hasPerm(admin, 'users.manage')) {
          return jsonResponse(
            { error: 'Permission denied: users.manage permission is required to complete Auth deletion.' },
            403,
            cors.headers,
          );
        }

        const archiveId = typeof body.archive_id === 'string' ? body.archive_id.trim() : '';
        if (!archiveId) {
          return jsonResponse({ error: 'archive_id is required.' }, 400, cors.headers);
        }

        const archiveRows = await safeSelect(
          serviceClient,
          'deleted_accounts_archive',
          '*',
          (qb) => qb.eq('id', archiveId).limit(1),
        );
        const archive = archiveRows[0];
        if (!archive) {
          return jsonResponse({ error: 'Deleted account archive record not found.' }, 404, cors.headers);
        }

        const currentStatus = pickStr(archive, ['archive_status']);
        if (currentStatus === 'auth_deleted') {
          return jsonResponse(
            { error: 'Auth deletion is already completed for this archive.', code: 'ALREADY_COMPLETED' },
            409,
            cors.headers,
          );
        }

        const originalUserId = pickStr(archive, ['original_user_id']);
        if (!originalUserId) {
          return jsonResponse({ error: 'Archive record is missing original_user_id.' }, 400, cors.headers);
        }

        // Prevent accidental deletion of admin account via retry
        const adminTargetRows = await safeSelect(
          serviceClient,
          'admin_users',
          'id, user_id',
          (qb) => qb.eq('user_id', originalUserId).limit(1),
        );
        if (adminTargetRows.length > 0) {
          return jsonResponse(
            { error: 'Target account belongs to admin_users; blocked.', code: 'ADMIN_ACCOUNT_PROTECTED' },
            403,
            cors.headers,
          );
        }

        const nowIso = nowFn().toISOString();

        // Ensure all archived cards remain suspended and clean any remaining FK blockers
        const linkedCards = await safeSelect(
          serviceClient,
          'deleted_account_cards',
          'id, card_id',
          (qb) => qb.eq('deleted_account_id', archiveId),
        );
        for (const c of linkedCards) {
          const cardId = pickStr(c, ['card_id']);
          if (cardId) {
            await serviceClient
              .from('qr_cards')
              .update({ status: 'suspended', updated_at: nowIso })
              .eq('id', cardId);
          }
        }
        await serviceClient
          .from('card_activation_attempts')
          .delete()
          .eq('user_id', originalUserId);
        await serviceClient.from('card_activations').delete().eq('user_id', originalUserId);

        const { error: authDelErr } = await serviceClient.auth.admin.deleteUser(originalUserId);
        const alreadyGoneInAuth =
          Boolean(authDelErr) &&
          (authDelErr?.status === 404 ||
            (authDelErr?.message ?? '').toLowerCase().includes('user not found'));

        if (authDelErr && !alreadyGoneInAuth) {
          const safeErr = redactSecrets(authDelErr.message || 'Auth deletion retry failed.', secrets);
          await serviceClient
            .from('deleted_accounts_archive')
            .update({
              archive_status: 'auth_deletion_failed',
              last_error: safeErr,
              updated_at: nowIso,
            })
            .eq('id', archiveId);

          await writeAuditLogSafe(serviceClient, {
            admin_id: admin.adminId,
            admin_name: admin.adminName,
            action_type: 'auth_deletion_failed',
            entity_type: 'deleted_account',
            entity_id: archiveId,
            entity_label: pickStr(archive, ['email']) || originalUserId,
            summary_ar: 'فشل استكمال حذف Auth لحساب مؤرشف',
            summary_en: 'Failed admin retry of Auth user deletion for archived account',
            metadata: { original_user_id: originalUserId, error: safeErr },
            created_at: nowIso,
          });

          return jsonResponse(
            {
              error: safeErr,
              code: 'AUTH_DELETION_FAILED',
              archive_status: 'auth_deletion_failed',
            },
            502,
            cors.headers,
          );
        }

        await serviceClient
          .from('deleted_accounts_archive')
          .update({
            archive_status: 'auth_deleted',
            deleted_at: nowIso,
            last_error: null,
            updated_at: nowIso,
          })
          .eq('id', archiveId);

        await writeAuditLogSafe(serviceClient, {
          admin_id: admin.adminId,
          admin_name: admin.adminName,
          action_type: 'account_deletion_completed',
          entity_type: 'deleted_account',
          entity_id: archiveId,
          entity_label: pickStr(archive, ['email']) || originalUserId,
          summary_ar: 'استكمال حذف Auth نهائيًا لحساب مؤرشف',
          summary_en: 'Admin completed Auth user deletion for archived account',
          metadata: {
            original_user_id: originalUserId,
            already_absent_in_auth: alreadyGoneInAuth,
          },
          created_at: nowIso,
        });

        return jsonResponse(
          {
            success: true,
            archive_id: archiveId,
            archive_status: 'auth_deleted',
            deleted_at: nowIso,
          },
          200,
          cors.headers,
        );
      }

      // =======================================================================
      // ACTION 3: record_card_print (Log reissue / reprint without raw tokens)
      // =======================================================================
      if (action === 'record_card_print') {
        if (!hasPerm(admin, 'cards.manage')) {
          return jsonResponse(
            { error: 'Permission denied: cards.manage permission is required.' },
            403,
            cors.headers,
          );
        }

        const archiveCardId =
          typeof body.deleted_account_card_id === 'string'
            ? body.deleted_account_card_id.trim()
            : '';
        const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
        const actionType =
          body.action_type === 'reprint' ? 'reprint' : 'reissue_and_print';
        const result = body.result === 'failed' ? 'failed' : 'success';
        const copiesCount = Number(body.copies_count ?? 1);

        if (!archiveCardId || reason.length < 3) {
          return jsonResponse(
            { error: 'deleted_account_card_id and a valid reason (>= 3 chars) are required.' },
            400,
            cors.headers,
          );
        }
        if (!Number.isInteger(copiesCount) || copiesCount < 1 || copiesCount > 100) {
          return jsonResponse(
            { error: 'copies_count must be an integer between 1 and 100.' },
            400,
            cors.headers,
          );
        }

        const cardArchiveRows = await safeSelect(
          serviceClient,
          'deleted_account_cards',
          '*',
          (qb) => qb.eq('id', archiveCardId).limit(1),
        );
        const cardArchive = cardArchiveRows[0];
        if (!cardArchive) {
          return jsonResponse({ error: 'Archived card record not found.' }, 404, cors.headers);
        }

        const deletedAccountId = pickStr(cardArchive, ['deleted_account_id']);
        const parentAccounts = deletedAccountId
          ? await safeSelect(
              serviceClient,
              'deleted_accounts_archive',
              'id, archive_status, email',
              (qb) => qb.eq('id', deletedAccountId).limit(1),
            )
          : [];
        const parentAccount = parentAccounts[0];
        if (pickStr(parentAccount, ['archive_status']) !== 'auth_deleted') {
          return jsonResponse(
            {
              error: 'QR reissue/printing is only permitted after Auth deletion (archive_status = auth_deleted).',
              code: 'REISSUE_REQUIRES_AUTH_DELETED',
            },
            403,
            cors.headers,
          );
        }

        const nowIso = nowFn().toISOString();
        const serialNumber = pickStr(cardArchive, ['serial_number']);
        const cardId = pickStr(cardArchive, ['card_id']);

        // Never store qr_token or any token fields inside print history or audit logs.
        const historyPayload = stripSensitiveTokenFields({
          deleted_account_card_id: archiveCardId,
          deleted_account_id: deletedAccountId || null,
          card_id: cardId || null,
          serial_number: serialNumber,
          printed_by_admin_id: admin.adminId,
          printed_by_user_id: admin.userId,
          printed_by_name: admin.adminName,
          reason: reason.slice(0, 500),
          copies_count: copiesCount,
          action_type: actionType,
          result,
          created_at: nowIso,
        });

        const { data: insertedHistory, error: historyErr } = await serviceClient
          .from('deleted_account_card_print_history')
          .insert(historyPayload)
          .single();

        if (historyErr) {
          return jsonResponse(
            { error: redactSecrets(historyErr.message || 'Failed to record print history.', secrets) },
            500,
            cors.headers,
          );
        }

        if (result === 'success' && actionType === 'reissue_and_print') {
          const prevCount = Number(cardArchive.reissued_count ?? 0);
          await serviceClient
            .from('deleted_account_cards')
            .update({
              reissued_count: (Number.isFinite(prevCount) ? prevCount : 0) + 1,
              last_reissued_at: nowIso,
              last_printed_at: nowIso,
              current_status: 'suspended',
              updated_at: nowIso,
            })
            .eq('id', archiveCardId);
        }

        await writeAuditLogSafe(serviceClient, {
          admin_id: admin.adminId,
          admin_name: admin.adminName,
          action_type:
            actionType === 'reissue_and_print'
              ? 'deleted_card_qr_reissued'
              : 'deleted_card_reprinted',
          entity_type: 'qr_card',
          entity_id: cardId || archiveCardId,
          entity_label: serialNumber || archiveCardId,
          summary_ar:
            actionType === 'reissue_and_print'
              ? `إعادة إصدار وطباعة QR للكارت ${serialNumber} (الحالة: موقوف)`
              : `إعادة طباعة ملصق QR للكارت ${serialNumber}`,
          summary_en:
            actionType === 'reissue_and_print'
              ? `Reissued and printed QR for archived suspended card ${serialNumber}`
              : `Reprinted QR label for archived suspended card ${serialNumber}`,
          metadata: {
            deleted_account_card_id: archiveCardId,
            deleted_account_id: deletedAccountId,
            serial_number: serialNumber,
            copies_count: copiesCount,
            reason,
            result,
            card_status_preserved: 'suspended',
          },
          created_at: nowIso,
        });

        return jsonResponse(
          {
            success: true,
            history: stripSensitiveTokenFields(insertedHistory ?? historyPayload),
          },
          200,
          cors.headers,
        );
      }

      // =======================================================================
      // ACTION 4 & 5: preview_data_initialization & execute_data_initialization
      // Strictly preserves all archive, card, ownership, and audit tables.
      // =======================================================================
      if (action === 'preview_data_initialization' || action === 'execute_data_initialization') {
        if (!hasPerm(admin, 'admins.manage') && !hasPerm(admin, 'settings.manage')) {
          return jsonResponse(
            { error: 'Permission denied: admins.manage or settings.manage permission is required.' },
            403,
            cors.headers,
          );
        }

        // Explicitly reject any attempt to target protected tables
        const requestedTable =
          typeof body.target_table === 'string' ? body.target_table.trim().toLowerCase() : '';
        if (requestedTable && PROTECTED_TABLES.has(requestedTable)) {
          return jsonResponse(
            {
              error: `Forbidden: "${requestedTable}" is permanently protected and cannot be deleted during data initialization.`,
              code: 'PROTECTED_TABLE_FORBIDDEN',
            },
            403,
            cors.headers,
          );
        }

        const cutoffDate = new Date(nowFn().getTime() - 30 * 24 * 60 * 60 * 1000);
        const cutoffIso = cutoffDate.toISOString();

        // Only query provably disposable temporary telemetry: expired card_activation_attempts > 30 days
        const candidateRows = await safeSelect(
          serviceClient,
          'card_activation_attempts',
          '*',
          (qb) => qb.lt('created_at', cutoffIso).limit(5000),
        );

        const candidateCount = candidateRows.length;
        const estimatedBytes = candidateRows.reduce(
          (sum, row) => sum + JSON.stringify(row).length,
          0,
        );

        const preservedTables = Array.from(PROTECTED_TABLES);

        if (action === 'preview_data_initialization') {
          return jsonResponse(
            {
              candidate_category: ALLOWED_CLEANUP_CATEGORY,
              candidate_count: candidateCount,
              estimated_bytes: estimatedBytes,
              cutoff_at: cutoffIso,
              preserved_tables: preservedTables,
            },
            200,
            cors.headers,
          );
        }

        // execute_data_initialization checks
        const targetCategory =
          typeof body.target_category === 'string' ? body.target_category.trim() : '';
        const confirmPhrase =
          typeof body.confirm_phrase === 'string' ? body.confirm_phrase.trim() : '';
        const reason = typeof body.reason === 'string' ? body.reason.trim() : '';

        if (targetCategory !== ALLOWED_CLEANUP_CATEGORY) {
          return jsonResponse(
            {
              error: 'Forbidden cleanup category: only verified temporary activation attempts older than 30 days can be purged.',
              code: 'PROTECTED_TABLE_FORBIDDEN',
            },
            403,
            cors.headers,
          );
        }

        if (confirmPhrase !== 'INITIALIZE' || reason.length < 3) {
          return jsonResponse(
            {
              error: 'Explicit confirmation phrase ("INITIALIZE") and reason (>= 3 chars) are required.',
              code: 'CONFIRMATION_REQUIRED',
            },
            400,
            cors.headers,
          );
        }

        const nowIso = nowFn().toISOString();
        let deletedCount = 0;

        if (candidateCount > 0) {
          const delRes = await serviceClient
            .from('card_activation_attempts')
            .delete({ count: 'exact' })
            .lt('created_at', cutoffIso);
          if (delRes.error) {
            return jsonResponse(
              { error: redactSecrets(delRes.error.message || 'Cleanup failed.', secrets) },
              500,
              cors.headers,
            );
          }
          deletedCount = delRes.count ?? candidateCount;
        }

        await writeAuditLogSafe(serviceClient, {
          admin_id: admin.adminId,
          admin_name: admin.adminName,
          action_type: 'data_initialization_executed',
          entity_type: 'maintenance',
          entity_id: ALLOWED_CLEANUP_CATEGORY,
          entity_label: 'card_activation_attempts (>30d)',
          summary_ar: `تهيئة بيانات مؤقتة محددة: حذف ${deletedCount} من محاولات التفعيل القديمة (>30 يومًا) مع بقاء الأرشيف والكروت محفوظة`,
          summary_en: `Executed scoped data initialization: removed ${deletedCount} expired activation attempts (>30d) while preserving all archives and cards`,
          metadata: {
            target_category: ALLOWED_CLEANUP_CATEGORY,
            deleted_count: deletedCount,
            estimated_bytes_freed: estimatedBytes,
            cutoff_at: cutoffIso,
            reason,
            preserved_tables: preservedTables,
          },
          created_at: nowIso,
        });

        return jsonResponse(
          {
            success: true,
            target_category: ALLOWED_CLEANUP_CATEGORY,
            deleted_count: deletedCount,
            estimated_bytes_freed: estimatedBytes,
            cutoff_at: cutoffIso,
            preserved_tables: preservedTables,
          },
          200,
          cors.headers,
        );
      }

      return jsonResponse({ error: `Unsupported action: ${action}` }, 400, cors.headers);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected server error.';
      return jsonResponse({ error: redactSecrets(msg, secrets) }, 500, cors.headers);
    }
  };
}
