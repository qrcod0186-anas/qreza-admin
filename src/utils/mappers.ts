export type DbRecord = Record<string, unknown>;

export function asRecord(value: unknown): DbRecord {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as DbRecord;
  }
  return {};
}

export function asRecordArray(value: unknown): DbRecord[] {
  if (Array.isArray(value)) {
    return value.filter(
      (item): item is DbRecord => Boolean(item && typeof item === 'object' && !Array.isArray(item)),
    );
  }
  if (value && typeof value === 'object') {
    const rec = value as DbRecord;
    const nested = rec.items ?? rec.data ?? rec.rows ?? rec.results;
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
