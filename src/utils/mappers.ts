import type { PlatformService } from '@/src/types';

export type DbRecord = Record<string, unknown>;

export function asRecord(value: unknown): DbRecord {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as DbRecord;
  }
  return {};
}

export function asRecordArray(value: unknown, preferredKeys: string[] = []): DbRecord[] {
  if (Array.isArray(value)) {
    return value.filter(
      (item): item is DbRecord => Boolean(item && typeof item === 'object' && !Array.isArray(item)),
    );
  }
  if (value && typeof value === 'object') {
    const rec = value as DbRecord;
    for (const key of preferredKeys) {
      const candidate = rec[key];
      if (Array.isArray(candidate)) {
        return candidate.filter(
          (item): item is DbRecord => Boolean(item && typeof item === 'object' && !Array.isArray(item)),
        );
      }
    }
    const nested = rec.items ?? rec.data ?? rec.rows ?? rec.results ?? rec.cards ?? rec.services;
    if (Array.isArray(nested)) {
      return nested.filter(
        (item): item is DbRecord => Boolean(item && typeof item === 'object' && !Array.isArray(item)),
      );
    }
  }
  return [];
}

export function pickString(rec: DbRecord, keys: string[], fallback = ''): string {
  for (const key of keys) {
    const val = rec[key];
    if (typeof val === 'string') return val;
    if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  }
  return fallback;
}

export function pickNullableString(rec: DbRecord, keys: string[]): string | null {
  for (const key of keys) {
    const val = rec[key];
    if (typeof val === 'string' && val.length > 0) return val;
    if (typeof val === 'number') return String(val);
  }
  return null;
}

export function pickNumber(rec: DbRecord, keys: string[], fallback = 0): number {
  for (const key of keys) {
    const val = rec[key];
    if (typeof val === 'number' && !Number.isNaN(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val);
      if (!Number.isNaN(parsed)) return parsed;
    }
  }
  return fallback;
}

export function pickBoolean(rec: DbRecord, keys: string[], fallback = false): boolean {
  for (const key of keys) {
    const val = rec[key];
    if (typeof val === 'boolean') return val;
    if (val === 'true' || val === 1) return true;
    if (val === 'false' || val === 0) return false;
  }
  return fallback;
}

export function pickStringArray(rec: DbRecord, keys: string[]): string[] {
  for (const key of keys) {
    const val = rec[key];
    if (Array.isArray(val)) {
      return val.filter((item): item is string => typeof item === 'string');
    }
  }
  return [];
}

/**
 * Maps a raw public.services / admin_list_services / admin_upsert_service record
 * into PlatformService without substituting placeholder defaults for missing names or codes.
 */
export function mapServiceRecord(rec: DbRecord): PlatformService {
  return {
    id: pickString(rec, ['id', 'service_id'], ''),
    serviceCode: pickString(rec, ['service_code', 'serviceCode', 'slug', 'code'], ''),
    nameAr: pickString(rec, ['service_name_ar', 'serviceNameAr', 'name_ar', 'nameAr'], ''),
    nameEn: pickString(rec, ['service_name_en', 'serviceNameEn', 'name_en', 'nameEn'], ''),
    isActive: pickBoolean(rec, ['is_active', 'isActive', 'active'], true),
    sortOrder: pickNumber(rec, ['sort_order', 'sortOrder', 'display_order', 'displayOrder'], 0),
    linkedCardsCount: pickNumber(rec, ['linked_cards_count', 'linkedCardsCount', 'total_cards'], 0),
    activeCardsCount: pickNumber(rec, ['active_cards_count', 'activeCardsCount', 'active_cards'], 0),
    createdAt: pickString(rec, ['created_at', 'createdAt'], ''),
    updatedAt: pickString(rec, ['updated_at', 'updatedAt', 'created_at'], ''),
  };
}
