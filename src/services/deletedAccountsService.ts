import {
  callAdminRpc,
  getEdgeFunctionUrl,
  requireSupabase,
  SupabaseIntegrationError,
} from '@/src/lib/supabase';
import type {
  ArchiveDeletionStatus,
  AuditLogEntry,
  DataInitializationExecuteResult,
  DataInitializationPreview,
  DeletedAccountCardPrintHistoryRecord,
  DeletedAccountCardRecord,
  DeletedAccountRecord,
  DeletedAccountsDirectory,
  ReissueDeletedCardResult,
  ServiceResult,
} from '@/src/types';
import {
  asRecord,
  asRecordArray,
  pickNullableString,
  pickNumber,
  pickString,
  type DbRecord,
} from '@/src/utils/mappers';

export const ADMIN_DELETED_ACCOUNTS_ENDPOINT = 'admin-deleted-accounts';

const VALID_ARCHIVE_STATUSES: ArchiveDeletionStatus[] = [
  'pending',
  'archiving',
  'cards_suspended',
  'auth_deleted',
  'auth_deletion_failed',
];

function normalizeArchiveStatus(raw: string): ArchiveDeletionStatus {
  const lower = raw.toLowerCase();
  if (VALID_ARCHIVE_STATUSES.includes(lower as ArchiveDeletionStatus)) {
    return lower as ArchiveDeletionStatus;
  }
  return 'pending';
}

async function invokeDeletedAccountsEdge<T>(body: Record<string, unknown>): Promise<T> {
  const client = requireSupabase();
  const { data: sessionData, error: sessionErr } = await client.auth.getSession();
  const token = sessionData.session?.access_token;
  if (sessionErr || !token) {
    throw new SupabaseIntegrationError('Active administrator session is required.', '401');
  }

  const { url, anonKey } = getEdgeFunctionUrl(ADMIN_DELETED_ACCOUNTS_ENDPOINT);
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: anonKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const payload = asRecord(await response.json().catch(() => ({})));
  if (!response.ok) {
    const code =
      pickNullableString(payload, ['code']) ??
      (response.status === 403 ? '42501' : response.status === 404 ? 'EDGE_NOT_DEPLOYED' : String(response.status));
    const msg =
      pickNullableString(payload, ['error', 'message']) ??
      `Edge Function ${ADMIN_DELETED_ACCOUNTS_ENDPOINT} failed (${response.status})`;
    throw new SupabaseIntegrationError(msg, code);
  }

  return payload as T;
}

function mapAccountRow(rec: DbRecord): DeletedAccountRecord {
  return {
    id: pickString(rec, ['id']),
    originalUserId: pickString(rec, ['original_user_id', 'user_id']),
    fullName: pickString(rec, ['full_name', 'fullName', 'name'], ''),
    email: pickString(rec, ['email'], ''),
    phone: pickString(rec, ['phone', 'phone_number'], ''),
    deletionReason: pickString(rec, ['deletion_reason', 'reason'], ''),
    archiveStatus: normalizeArchiveStatus(pickString(rec, ['archive_status', 'status'], 'pending')),
    cardsCount: pickNumber(rec, ['cards_count'], 0),
    requestedAt: pickString(rec, ['requested_at', 'created_at'], ''),
    deletedAt: pickNullableString(rec, ['deleted_at']),
    lastError: pickNullableString(rec, ['last_error', 'error_message']),
    profileSnapshot: asRecord(rec.profile_snapshot),
  };
}

function mapCardRow(rec: DbRecord): DeletedAccountCardRecord {
  const archivedOwnership = asRecordArray(rec.ownership_snapshot);
  const liveOwnership = asRecordArray(rec.live_ownership_history);
  const mergedOwnership =
    liveOwnership.length > 0 ? liveOwnership : archivedOwnership;

  return {
    id: pickString(rec, ['id', 'deleted_account_card_id']),
    deletedAccountId: pickString(rec, ['deleted_account_id', 'archive_id']),
    originalUserId: pickString(rec, ['original_user_id', 'user_id']),
    cardId: pickString(rec, ['card_id']),
    serialNumber: pickString(rec, ['serial_number']),
    serviceId: pickNullableString(rec, ['service_id']),
    serviceCode: pickNullableString(rec, ['service_code']),
    serviceNameAr: pickString(rec, ['service_name_ar', 'service_name'], ''),
    serviceNameEn: pickString(rec, ['service_name_en', 'service_name'], ''),
    previousStatus: pickString(rec, ['previous_status'], 'active'),
    currentStatus: pickString(rec, ['current_status', 'status'], 'suspended'),
    activatedAt: pickNullableString(rec, ['activated_at']),
    deactivatedAt: pickNullableString(rec, ['deactivated_at']),
    suspensionReason: pickString(rec, ['suspension_reason', 'deactivation_reason'], ''),
    reissuedCount: pickNumber(rec, ['reissued_count'], 0),
    printCount: pickNumber(rec, ['print_count'], 0),
    lastReissuedAt: pickNullableString(rec, ['last_reissued_at']),
    lastPrintedAt: pickNullableString(rec, ['last_printed_at']),
    activationSnapshot: asRecordArray(rec.activation_snapshot),
    serviceSnapshot: asRecord(rec.service_snapshot),
    ownershipSnapshot: mergedOwnership,
  };
}

function mapPrintHistoryRow(rec: DbRecord): DeletedAccountCardPrintHistoryRecord {
  return {
    id: pickString(rec, ['id'], `print_${Math.random().toString(36).slice(2, 8)}`),
    deletedAccountCardId: pickString(rec, ['deleted_account_card_id']),
    deletedAccountId: pickString(rec, ['deleted_account_id']),
    cardId: pickString(rec, ['card_id']),
    serialNumber: pickString(rec, ['serial_number']),
    printedByAdminId: pickString(rec, ['printed_by_admin_id']),
    printedByName: pickString(rec, ['printed_by_name', 'admin_name'], ''),
    reason: pickString(rec, ['reason'], ''),
    copiesCount: pickNumber(rec, ['copies_count'], 1),
    actionType: pickString(rec, ['action_type']) === 'reprint' ? 'reprint' : 'reissue_and_print',
    result: pickString(rec, ['result']) === 'failed' ? 'failed' : 'success',
    createdAt: pickString(rec, ['created_at'], ''),
  };
}

function mapAuditRow(rec: DbRecord): AuditLogEntry {
  const actionType = pickString(rec, ['action_type', 'action'], 'operation');
  return {
    id: pickString(rec, ['id', 'log_id']),
    adminId: pickString(rec, ['admin_id', 'actor_id']),
    adminName: pickString(rec, ['admin_name', 'actor_name', 'admin_id'], 'System'),
    adminRole: pickString(rec, ['admin_role'], 'admin'),
    actionType,
    entityType: pickString(rec, ['entity_type', 'target_type'], 'deleted_account'),
    entityLabel: pickString(rec, ['entity_label', 'entity_id'], '—'),
    executedAt: pickString(rec, ['created_at', 'executed_at']),
    summaryAr: pickString(rec, ['summary_ar', 'summary'], actionType),
    summaryEn: pickString(rec, ['summary_en', 'summary'], actionType),
    metadata: asRecord(rec.metadata),
  };
}

function extractReissuePayload(raw: unknown): DbRecord {
  const first = Array.isArray(raw) ? raw[0] : raw;
  const outer = asRecord(first);
  if (
    outer.qr_token !== undefined ||
    outer.qrToken !== undefined ||
    outer.public_url !== undefined ||
    outer.serial_number !== undefined
  ) {
    return outer;
  }
  const nestedFn = outer.admin_reissue_deleted_account_card;
  if (nestedFn && typeof nestedFn === 'object' && !Array.isArray(nestedFn)) {
    return asRecord(nestedFn);
  }
  const nestedData = outer.data;
  if (nestedData && typeof nestedData === 'object' && !Array.isArray(nestedData)) {
    return asRecord(nestedData);
  }
  return outer;
}

export const deletedAccountsService = {
  async getArchiveDirectory(): Promise<ServiceResult<DeletedAccountsDirectory>> {
    const raw = await invokeDeletedAccountsEdge<DbRecord>({ action: 'list_archive' });
    const summaryRec = asRecord(raw.summary);

    const accounts = asRecordArray(raw, ['accounts']).map(mapAccountRow);
    const cards = asRecordArray(raw, ['cards']).map(mapCardRow);
    const printHistory = asRecordArray(raw, ['print_history']).map(mapPrintHistoryRow);
    const auditLogs = asRecordArray(raw, ['audit_logs']).map(mapAuditRow);

    return {
      data: {
        summary: {
          deletedAccountsCount: pickNumber(summaryRec, ['deletedAccountsCount'], accounts.length),
          archivedCardsCount: pickNumber(summaryRec, ['archivedCardsCount'], cards.length),
          suspendedCardsCount: pickNumber(
            summaryRec,
            ['suspendedCardsCount'],
            cards.filter((c) => c.currentStatus === 'suspended').length,
          ),
          reissuedCardsCount: pickNumber(
            summaryRec,
            ['reissuedCardsCount'],
            cards.filter((c) => c.reissuedCount > 0).length,
          ),
          failedAuthDeletionsCount: pickNumber(
            summaryRec,
            ['failedAuthDeletionsCount'],
            accounts.filter((a) => a.archiveStatus !== 'auth_deleted').length,
          ),
        },
        accounts,
        cards,
        printHistory,
        auditLogs,
      },
      isDemoData: false,
    };
  },

  async completeAuthDeletion(archiveId: string): Promise<ServiceResult<{ archiveStatus: string; deletedAt: string }>> {
    if (!archiveId.trim()) {
      throw new SupabaseIntegrationError('archive_id is required.', 'VALIDATION_ERROR');
    }
    const raw = await invokeDeletedAccountsEdge<DbRecord>({
      action: 'complete_auth_deletion',
      archive_id: archiveId.trim(),
    });
    return {
      data: {
        archiveStatus: pickString(raw, ['archive_status'], 'auth_deleted'),
        deletedAt: pickString(raw, ['deleted_at'], ''),
      },
      isDemoData: false,
    };
  },

  async reissueAndLogCardQr(params: {
    deletedAccountCardId: string;
    cardId: string;
    serialNumber: string;
    reason: string;
    copiesCount: number;
  }): Promise<ServiceResult<ReissueDeletedCardResult>> {
    const cleanReason = params.reason.trim();
    if (cleanReason.length < 3) {
      throw new SupabaseIntegrationError(
        'Reissue reason must be at least 3 characters.',
        'VALIDATION_ERROR',
      );
    }
    if (!Number.isInteger(params.copiesCount) || params.copiesCount < 1 || params.copiesCount > 100) {
      throw new SupabaseIntegrationError(
        'Copies count must be between 1 and 100.',
        'VALIDATION_ERROR',
      );
    }

    let rawRpc: unknown;
    try {
      rawRpc = await callAdminRpc<unknown>('admin_reissue_deleted_account_card', {
        p_deleted_account_card_id: params.deletedAccountCardId,
        p_reason: cleanReason,
      });
    } catch (rpcErr) {
      // Log failed attempt without ever touching raw tokens
      await invokeDeletedAccountsEdge({
        action: 'record_card_print',
        deleted_account_card_id: params.deletedAccountCardId,
        reason: cleanReason,
        copies_count: params.copiesCount,
        action_type: 'reissue_and_print',
        result: 'failed',
      }).catch(() => undefined);
      throw rpcErr;
    }

    const payload = extractReissuePayload(rawRpc);
    const qrToken = pickString(payload, ['qr_token', 'qrToken', 'token']);
    const publicUrl = pickString(payload, ['public_url', 'publicUrl']);
    const serialNumber = pickString(payload, ['serial_number', 'serialNumber'], params.serialNumber);
    const cardStatus = pickString(payload, ['card_status', 'status'], 'suspended');

    if (!qrToken && !publicUrl) {
      throw new SupabaseIntegrationError(
        'RPC admin_reissue_deleted_account_card returned no QR payload.',
        'INVALID_RPC_RESPONSE',
      );
    }

    // Record successful reissue & print audit trail without passing any QR token
    await invokeDeletedAccountsEdge({
      action: 'record_card_print',
      deleted_account_card_id: params.deletedAccountCardId,
      reason: cleanReason,
      copies_count: params.copiesCount,
      action_type: 'reissue_and_print',
      result: 'success',
    });

    return {
      data: {
        deletedAccountCardId: params.deletedAccountCardId,
        cardId: pickString(payload, ['card_id', 'cardId'], params.cardId),
        serialNumber,
        qrToken,
        publicUrl,
        cardStatus: cardStatus === 'available' || cardStatus === 'active' ? 'suspended' : cardStatus,
        reissuedAt: pickString(payload, ['reissued_at'], new Date().toISOString()),
        copiesCount: params.copiesCount,
        reason: cleanReason,
      },
      isDemoData: false,
    };
  },

  async previewDataInitialization(): Promise<ServiceResult<DataInitializationPreview>> {
    const raw = await invokeDeletedAccountsEdge<DbRecord>({
      action: 'preview_data_initialization',
    });
    const preserved = Array.isArray(raw.preserved_tables)
      ? raw.preserved_tables.filter((x): x is string => typeof x === 'string')
      : [];
    return {
      data: {
        candidateCategory: pickString(raw, ['candidate_category'], 'expired_activation_attempts_30d'),
        candidateCount: pickNumber(raw, ['candidate_count'], 0),
        estimatedBytes: pickNumber(raw, ['estimated_bytes'], 0),
        cutoffAt: pickString(raw, ['cutoff_at'], ''),
        preservedTables: preserved,
      },
      isDemoData: false,
    };
  },

  async executeDataInitialization(params: {
    targetCategory: string;
    confirmPhrase: string;
    reason: string;
  }): Promise<ServiceResult<DataInitializationExecuteResult>> {
    const raw = await invokeDeletedAccountsEdge<DbRecord>({
      action: 'execute_data_initialization',
      target_category: params.targetCategory,
      confirm_phrase: params.confirmPhrase,
      reason: params.reason.trim(),
    });
    const preserved = Array.isArray(raw.preserved_tables)
      ? raw.preserved_tables.filter((x): x is string => typeof x === 'string')
      : [];
    return {
      data: {
        success: Boolean(raw.success),
        targetCategory: pickString(raw, ['target_category'], params.targetCategory),
        deletedCount: pickNumber(raw, ['deleted_count'], 0),
        estimatedBytesFreed: pickNumber(raw, ['estimated_bytes_freed'], 0),
        cutoffAt: pickString(raw, ['cutoff_at'], ''),
        preservedTables: preserved,
      },
      isDemoData: false,
    };
  },
};
