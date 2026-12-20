import type { Language } from '@/src/types';

export function formatDateTime(isoDate: string | null | undefined, lang: Language): string {
  if (!isoDate) return lang === 'ar' ? 'غير متوفر' : 'N/A';
  try {
    const date = new Date(isoDate);
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return isoDate;
  }
}

export function formatDateOnly(isoDate: string | null | undefined, lang: Language): string {
  if (!isoDate) return lang === 'ar' ? '—' : '—';
  try {
    const date = new Date(isoDate);
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    }).format(date);
  } catch {
    return isoDate;
  }
}

export function formatNumber(value: number | null | undefined, lang: Language): string {
  const safeValue = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat(lang === 'ar' ? 'ar-SA' : 'en-US').format(safeValue);
}

/**
 * Parses pasted lines or CSV serial text into deduplicated serial strings.
 */
export function parseSerialNumbersText(raw: string): string[] {
  const tokens = raw
    .split(/[\r\n,;]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0 && item.toLowerCase() !== 'serial' && item.toLowerCase() !== 'serial_number');
  return Array.from(new Set(tokens));
}
