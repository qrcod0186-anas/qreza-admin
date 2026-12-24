import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { jsPDF } from 'jspdf';
import type { AutoCreateBatchResult } from '@/src/types';
import {
  buildQrezaQrDesign,
  getQrezaCornerBrackets,
  getQrezaQrHorizontalRuns,
  loadQrezaCenterMarkDataUrl,
  QREZA_QR_COLORS,
} from '@/src/utils/qrezaQr';

export interface BatchExportValidationResult {
  valid: boolean;
  countMismatch: boolean;
  emptyBatch: boolean;
  missingSerialCount: number;
  invalidQrCount: number;
}

/** Backwards-compatible alias retained for any existing imports. */
export type PersonalBatchValidationResult = BatchExportValidationResult;

export type PdfExportErrorPhase = 'validation' | 'generation' | 'download';

/**
 * Typed error distinguishing validation failures, PDF generation failures,
 * and synchronous browser download handoff failures without exposing QR payloads.
 */
export class PdfExportError extends Error {
  readonly phase: PdfExportErrorPhase;

  constructor(phase: PdfExportErrorPhase, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'PdfExportError';
    this.phase = phase;
  }
}

export function isPdfExportError(err: unknown): err is PdfExportError {
  return err instanceof PdfExportError;
}

export interface PdfGenerationProgress {
  processed: number;
  total: number;
  percent: number;
}

export interface RenderedTextImage {
  dataUrl: string;
  widthMm: number;
  heightMm: number;
}

export type TextImageRenderer = (
  text: string,
  options: {
    fontSizePt: number;
    fontWeight?: '400' | '600' | '700';
    color?: string;
    rtl?: boolean;
    maxWidthMm?: number;
  },
) => RenderedTextImage | null;

export interface GenerateCardsPdfOptions {
  batch: AutoCreateBatchResult;
  /** Service code from platform_services (e.g. 'personal', 'restaurant', 'cars'). */
  serviceCode?: string | null;
  /** Display name of the service in the active language. */
  serviceName: string;
  language: 'ar' | 'en';
  onProgress?: (progress: PdfGenerationProgress) => void;
  /** Defaults to true in browser. Set false in automated tests to inspect buffer without DOM download. */
  download?: boolean;
  /** Optional text-to-image renderer hook (used by browser canvas by default, or injected in tests). */
  renderTextImage?: TextImageRenderer;
  /**
   * Optional preloaded PNG data URL for the official unmodified `src/assets/qreza_qr_center_mark.png`.
   * Browser callers omit this and load directly from the bundled official asset.
   */
  centerMarkDataUrl?: string;
}

/** Backwards-compatible alias retained for any existing imports. */
export type GeneratePersonalCardsPdfOptions = GenerateCardsPdfOptions;

export interface GenerateCardsPdfResult {
  filename: string;
  pageCount: number;
  cardCount: number;
  bytes: ArrayBuffer;
  /** True once PDF bytes have been successfully constructed in memory. */
  pdfGenerated: true;
  /** True only when the browser download request was synchronously initiated without error. */
  downloadInitiated: boolean;
}

/** Backwards-compatible alias retained for any existing imports. */
export type GeneratePersonalCardsPdfResult = GenerateCardsPdfResult;

export interface BrowserDownloadDeps {
  createBlob?: (bytes: ArrayBuffer) => Blob;
  createObjectURL?: (blob: Blob) => string;
  revokeObjectURL?: (url: string) => void;
  createElement?: (tagName: 'a') => HTMLAnchorElement;
  appendChild?: (node: Node) => void;
  removeChild?: (node: Node) => void;
  scheduleRevoke?: (callback: () => void, delayMs: number) => void;
}

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const MM_TO_PX = 3.7795275591; // 96 DPI base; scaled up by canvasScale for crisp print output.
const CANVAS_SCALE = 4;
const CENTER_MARK_PDF_ALIAS = 'qreza-qr-center-mark';

export function isPersonalServiceCode(code?: string | null): boolean {
  return (code ?? '').trim().toLowerCase() === 'personal';
}

function sanitizeTokenSegment(raw: string): string {
  return raw
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Resolves a clean, safe English service label for PDF filenames and document metadata.
 */
export function resolveServiceFilenameToken(serviceCode?: string | null): string {
  const normalized = (serviceCode ?? '').trim().toLowerCase();
  if (!normalized) return '';
  if (normalized === 'personal') return 'Personal';
  if (
    normalized === 'restaurant' ||
    normalized === 'restaurants' ||
    normalized === 'restaurant_table' ||
    normalized === 'restaurant_tables' ||
    normalized === 'table' ||
    normalized === 'tables' ||
    normalized === 'menu' ||
    normalized.includes('restaurant')
  ) {
    return 'Restaurant';
  }
  if (
    normalized === 'car' ||
    normalized === 'cars' ||
    normalized === 'vehicle' ||
    normalized === 'vehicles' ||
    normalized.includes('car')
  ) {
    return 'Car';
  }

  const cleaned = sanitizeTokenSegment(normalized);
  if (!cleaned) return '';
  return cleaned
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join('-');
}

/**
 * Produces a safe PDF filename such as:
 * - QREZA-Restaurant-Cards-BATCH01.pdf
 * - QREZA-Personal-Cards-BATCH01.pdf
 * - QREZA-Car-Cards-BATCH01.pdf
 * - QREZA-Cards-BATCH01.pdf (fallback when serviceCode is omitted)
 */
export function sanitizeCardsPdfFilename(batchCode: string, serviceCode?: string | null): string {
  const cleanedBatch = sanitizeTokenSegment(batchCode) || 'BATCH';
  const serviceToken = resolveServiceFilenameToken(serviceCode);
  return serviceToken
    ? `QREZA-${serviceToken}-Cards-${cleanedBatch}.pdf`
    : `QREZA-Cards-${cleanedBatch}.pdf`;
}

/** Backwards-compatible Personal Cards filename helper. */
export function sanitizePdfFilename(batchCode: string): string {
  return sanitizeCardsPdfFilename(batchCode, 'personal');
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Validates that a card batch returned complete card data and usable QR payloads.
 * Strictly returns aggregate validation flags/counts only — NEVER returns or retains
 * qrToken, publicUrl, or any raw QR payload array.
 */
export function validateBatchForExport(batch: AutoCreateBatchResult): BatchExportValidationResult {
  const expectedCount = Number.isInteger(batch.createdCount) ? batch.createdCount : 0;
  const actualCount = batch.cards.length;
  const emptyBatch = expectedCount <= 0 || actualCount === 0;
  const countMismatch = expectedCount <= 0 || actualCount !== expectedCount;

  let missingSerialCount = 0;
  let invalidQrCount = 0;

  for (let i = 0; i < batch.cards.length; i += 1) {
    const card = batch.cards[i];
    const serial = (card.serialNumber ?? '').trim();
    if (!serial) {
      missingSerialCount += 1;
    }

    const publicUrl = (card.publicUrl ?? '').trim();
    const qrToken = (card.qrToken ?? '').trim();

    if (publicUrl) {
      if (!isValidHttpUrl(publicUrl)) {
        invalidQrCount += 1;
      }
    } else if (!qrToken) {
      invalidQrCount += 1;
    }
  }

  return {
    valid: !emptyBatch && !countMismatch && missingSerialCount === 0 && invalidQrCount === 0,
    countMismatch,
    emptyBatch,
    missingSerialCount,
    invalidQrCount,
  };
}

/**
 * Resolves the single ephemeral QR payload array strictly for the duration of one PDF export.
 * Not exported: callers outside this module must never hold a separate payloads array.
 */
function buildEphemeralPayloadsForExport(batch: AutoCreateBatchResult): string[] {
  const payloads = new Array<string>(batch.cards.length);
  for (let i = 0; i < batch.cards.length; i += 1) {
    const card = batch.cards[i];
    const publicUrl = (card.publicUrl ?? '').trim();
    const qrToken = (card.qrToken ?? '').trim();
    if (publicUrl) {
      if (!isValidHttpUrl(publicUrl)) {
        payloads.fill('');
        payloads.length = 0;
        throw new PdfExportError('validation', 'Batch contains invalid QR URL payloads.');
      }
      payloads[i] = publicUrl;
    } else if (qrToken) {
      payloads[i] = qrToken;
    } else {
      payloads.fill('');
      payloads.length = 0;
      throw new PdfExportError('validation', 'Batch contains missing QR payloads.');
    }
  }
  return payloads;
}

/** Backwards-compatible alias retained for any existing imports. */
export const validatePersonalBatchForExport = validateBatchForExport;

function createBrowserTextImageRenderer(): TextImageRenderer {
  const cache = new Map<string, RenderedTextImage | null>();

  return (text, options) => {
    if (typeof document === 'undefined') return null;

    const fontWeight = options.fontWeight ?? '600';
    const color = options.color ?? '#111827';
    const rtl = options.rtl ?? ARABIC_CHAR_RE.test(text);
    const maxWidthMm = options.maxWidthMm ?? 52;
    const key = `${text}|${options.fontSizePt}|${fontWeight}|${color}|${rtl}|${maxWidthMm}`;

    if (cache.has(key)) {
      return cache.get(key) ?? null;
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      cache.set(key, null);
      return null;
    }

    const fontSizePx = options.fontSizePt * (MM_TO_PX / 2.83464567) * CANVAS_SCALE;
    const fontFamily = '"IBM Plex Sans Arabic", "Segoe UI", Tahoma, Arial, sans-serif';
    ctx.font = `${fontWeight} ${fontSizePx}px ${fontFamily}`;

    const metrics = ctx.measureText(text);
    const padX = Math.ceil(fontSizePx * 0.25);
    const padY = Math.ceil(fontSizePx * 0.35);
    const measuredWidth = Math.max(1, Math.ceil(metrics.width));
    const maxWidthPx = Math.max(1, Math.floor(maxWidthMm * MM_TO_PX * CANVAS_SCALE));
    const targetTextWidth = Math.min(measuredWidth, maxWidthPx - padX * 2);

    canvas.width = Math.max(2, targetTextWidth + padX * 2);
    canvas.height = Math.max(2, Math.ceil(fontSizePx * 1.45) + padY * 2);

    // Fill pure white background so print output never gets alpha artifacts.
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.font = `${fontWeight} ${fontSizePx}px ${fontFamily}`;
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = 'center';

    ctx.fillText(text, canvas.width / 2, canvas.height / 2, targetTextWidth);

    const rendered: RenderedTextImage = {
      dataUrl: canvas.toDataURL('image/png'),
      widthMm: canvas.width / (MM_TO_PX * CANVAS_SCALE),
      heightMm: canvas.height / (MM_TO_PX * CANVAS_SCALE),
    };

    cache.set(key, rendered);
    return rendered;
  };
}

/**
 * Draws the unified QREZA QR design onto the PDF page at (x, y) with side length `boxSizeMm`.
 * Shares exact geometry, colors, ECC level H, 4-module quiet zone, outer gold corner accents,
 * and centered official `qreza_qr_center_mark.png` with `QrCodeGraphic`.
 */
function drawUnifiedQrezaQr(
  doc: jsPDF,
  payload: string,
  centerMarkDataUrl: string,
  x: number,
  y: number,
  boxSizeMm: number,
): void {
  const design = buildQrezaQrDesign(payload);
  if (!design) {
    throw new Error('Failed to encode QR payload for card.');
  }

  const unitSize = boxSizeMm / design.totalUnits;
  const { navyRgb, goldRgb, whiteRgb } = QREZA_QR_COLORS;

  // 1. Pure white QR surface including full 4-module quiet zone.
  doc.setFillColor(whiteRgb[0], whiteRgb[1], whiteRgb[2]);
  doc.rect(x, y, boxSizeMm, boxSizeMm, 'F');

  // 2. Subtle gold outer frame hairline (strictly outside the 4-module quiet zone).
  const frameInsetUnits = 0.55;
  const frameInsetMm = frameInsetUnits * unitSize;
  const frameSpanMm = boxSizeMm - frameInsetMm * 2;
  doc.setDrawColor(232, 214, 152); // Soft royal gold equivalent to #C9A227 @ ~42% on white.
  doc.setLineWidth(Math.max(0.14, 0.22 * unitSize));
  doc.roundedRect(
    x + frameInsetMm,
    y + frameInsetMm,
    frameSpanMm,
    frameSpanMm,
    1.4 * unitSize,
    1.4 * unitSize,
    'S',
  );

  // 3. Subtle gold corner brackets (strictly outside the 4-module quiet zone).
  const brackets = getQrezaCornerBrackets(design);
  doc.setDrawColor(goldRgb[0], goldRgb[1], goldRgb[2]);
  doc.setLineWidth(Math.max(0.28, 0.42 * unitSize));
  doc.setLineCap('round');
  doc.setLineJoin('round');
  for (let i = 0; i < brackets.length; i += 1) {
    const b = brackets[i];
    doc.line(
      x + b.x1 * unitSize,
      y + b.y1 * unitSize,
      x + b.x2 * unitSize,
      y + b.y2 * unitSize,
    );
    doc.line(
      x + b.x2 * unitSize,
      y + b.y2 * unitSize,
      x + b.x3 * unitSize,
      y + b.y3 * unitSize,
    );
  }
  doc.setLineCap('butt');
  doc.setLineJoin('miter');

  // 4. Dark navy QR modules (horizontal run-length merged; finder zones stay 100% navy on white).
  doc.setFillColor(navyRgb[0], navyRgb[1], navyRgb[2]);
  const runs = getQrezaQrHorizontalRuns(design);
  const offset = design.matrixOffset;
  for (let i = 0; i < runs.length; i += 1) {
    const run = runs[i];
    doc.rect(
      x + (run.startCol + offset) * unitSize,
      y + (run.row + offset) * unitSize,
      run.length * unitSize,
      unitSize + 0.008, // Tiny overlap prevents hairline anti-alias gaps in PDF viewers.
      'F',
    );
  }

  // 5. Pure white safe box in the center (strictly clear of all 3 finder patterns).
  const safeBox = design.centerBoxUnits;
  const safeRadiusMm =
    Math.min(0.85, Math.min(safeBox.width, safeBox.height) * 0.14) * unitSize;
  doc.setFillColor(whiteRgb[0], whiteRgb[1], whiteRgb[2]);
  doc.roundedRect(
    x + safeBox.x * unitSize,
    y + safeBox.y * unitSize,
    safeBox.width * unitSize,
    safeBox.height * unitSize,
    safeRadiusMm,
    safeRadiusMm,
    'F',
  );

  // 6. Official unmodified QREZA golden center mark (reused via alias so bytes are embedded once).
  const logoRect = design.logoRectUnits;
  doc.addImage(
    centerMarkDataUrl,
    'PNG',
    x + logoRect.x * unitSize,
    y + logoRect.y * unitSize,
    logoRect.width * unitSize,
    logoRect.height * unitSize,
    CENTER_MARK_PDF_ALIAS,
    'FAST',
  );
}

function drawCenteredTextLine(
  doc: jsPDF,
  text: string,
  centerX: number,
  centerY: number,
  options: {
    fontSizePt: number;
    fontWeight?: '400' | '600' | '700';
    fontFamily?: 'helvetica' | 'courier';
    colorRgb?: readonly [number, number, number];
    colorHex?: string;
    maxWidthMm: number;
    renderTextImage: TextImageRenderer;
  },
): void {
  const isArabic = ARABIC_CHAR_RE.test(text);
  if (isArabic) {
    const img = options.renderTextImage(text, {
      fontSizePt: options.fontSizePt,
      fontWeight: options.fontWeight ?? '600',
      color: options.colorHex ?? '#0B1F3A',
      rtl: true,
      maxWidthMm: options.maxWidthMm,
    });
    if (img) {
      doc.addImage(
        img.dataUrl,
        'PNG',
        centerX - img.widthMm / 2,
        centerY - img.heightMm / 2,
        img.widthMm,
        img.heightMm,
        undefined,
        'FAST',
      );
      return;
    }
    // Headless/non-canvas fallback avoids crashing without exposing sensitive data.
    return;
  }

  const [r, g, b] = options.colorRgb ?? QREZA_QR_COLORS.navyRgb;
  doc.setFont(options.fontFamily ?? 'helvetica', options.fontWeight === '400' ? 'normal' : 'bold');
  doc.setFontSize(options.fontSizePt);
  doc.setTextColor(r, g, b);
  doc.text(text, centerX, centerY, {
    align: 'center',
    baseline: 'middle',
    maxWidth: options.maxWidthMm,
  });
}

const OBJECT_URL_REVOKE_DELAY_MS = 10_000;

/**
 * Synchronously prepares a Blob URL, attaches a temporary anchor element, and initiates a
 * browser download request. Does NOT confirm the user saved the file to disk.
 * Cleans up the DOM element immediately and revokes the object URL immediately on error
 * or after a safe handoff window on success.
 */
export function triggerPdfBrowserDownload(
  bytes: ArrayBuffer,
  filename: string,
  deps: BrowserDownloadDeps = {},
): { downloadInitiated: true } {
  const createBlob =
    deps.createBlob ?? ((buf: ArrayBuffer) => new Blob([buf], { type: 'application/pdf' }));
  const createObjectURL =
    deps.createObjectURL ??
    (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? (blob: Blob) => URL.createObjectURL(blob)
      : null);
  const revokeObjectURL =
    deps.revokeObjectURL ??
    (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function'
      ? (url: string) => URL.revokeObjectURL(url)
      : null);
  const createElement =
    deps.createElement ??
    (typeof document !== 'undefined' ? (tag: 'a') => document.createElement(tag) : null);
  const appendChild =
    deps.appendChild ??
    (typeof document !== 'undefined' && document.body
      ? (node: Node) => {
          document.body.appendChild(node);
        }
      : null);
  const removeChild =
    deps.removeChild ??
    (typeof document !== 'undefined' && document.body
      ? (node: Node) => {
          document.body.removeChild(node);
        }
      : null);
  const scheduleRevoke =
    deps.scheduleRevoke ??
    ((cb: () => void, delayMs: number) => {
      if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
        window.setTimeout(cb, delayMs);
      } else {
        setTimeout(cb, delayMs);
      }
    });

  if (!createObjectURL || !revokeObjectURL || !createElement || !appendChild || !removeChild) {
    throw new PdfExportError(
      'download',
      'Browser download API is unavailable in the current environment.',
    );
  }

  let blobUrl: string | null = null;
  let link: HTMLAnchorElement | null = null;
  let appended = false;

  try {
    const blob = createBlob(bytes);
    blobUrl = createObjectURL(blob);
    link = createElement('a');
    if (!link || typeof link.click !== 'function') {
      throw new Error('Could not create downloadable anchor element.');
    }
    link.href = blobUrl;
    link.download = filename;
    link.rel = 'noopener';
    if (link.style) {
      link.style.display = 'none';
    }
    appendChild(link);
    appended = true;
    link.click();
  } catch (err) {
    if (blobUrl) {
      try {
        revokeObjectURL(blobUrl);
      } catch {
        // Ignore secondary revoke failures so the primary download error surfaces.
      }
      blobUrl = null;
    }
    const reason = err instanceof Error ? err.message : 'Download initiation failed.';
    throw new PdfExportError('download', reason, { cause: err });
  } finally {
    if (appended && link) {
      try {
        removeChild(link);
      } catch {
        // Ignore DOM cleanup failure if node was already detached.
      }
    }
  }

  // Delay revocation so desktop/mobile download managers finish reading the blob URL.
  const urlToRevoke = blobUrl;
  if (urlToRevoke) {
    scheduleRevoke(() => {
      try {
        revokeObjectURL(urlToRevoke);
      } catch {
        // Safe to ignore once browser handoff window has elapsed.
      }
    }, OBJECT_URL_REVOKE_DELAY_MS);
  }

  return { downloadInitiated: true };
}

function arrayBufferToBase64(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < view.length; i += chunkSize) {
    binary += String.fromCharCode(...view.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Native Android handoff via app-private Cache directory + Android Share/Save sheet.
 * Standard Android WebView does not download blob: URLs via <a download>; this avoids
 * broad storage permissions and keeps web browser behavior unchanged.
 */
async function triggerNativePdfShare(
  bytes: ArrayBuffer,
  filename: string,
): Promise<{ downloadInitiated: true }> {
  let base64Data: string | null = null;
  try {
    base64Data = arrayBufferToBase64(bytes);
    const writeResult = await Filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });
    base64Data = null;

    await Share.share({
      title: filename,
      url: writeResult.uri,
      dialogTitle: filename,
    });

    return { downloadInitiated: true };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Native PDF share handoff failed.';
    throw new PdfExportError('download', reason, { cause: err });
  } finally {
    base64Data = null;
  }
}

/**
 * Generates an A4 print-ready PDF containing all cards in ANY QREZA batch (3x3 = 9 cards per page,
 * supporting up to 5000 cards with non-blocking progress updates).
 * Uses the unified QREZA QR design (ECC H, 4-module quiet zone, dark navy modules, subtle gold
 * outer accents, and centered official `qreza_qr_center_mark.png`).
 * Raw tokens and URLs are NEVER rendered as copyable text, metadata, or annotations inside the PDF.
 */
export async function generateCardsPdf(
  options: GenerateCardsPdfOptions,
): Promise<GenerateCardsPdfResult> {
  const { batch, serviceCode, serviceName, language, onProgress, download = true } = options;
  const validation = validateBatchForExport(batch);

  if (!validation.valid) {
    if (validation.countMismatch || validation.emptyBatch) {
      throw new PdfExportError(
        'validation',
        `Batch card count mismatch: expected ${batch.createdCount}, received ${batch.cards.length}.`,
      );
    }
    throw new PdfExportError(
      'validation',
      'Batch contains missing serial numbers or invalid QR payloads.',
    );
  }

  const centerMarkDataUrl = options.centerMarkDataUrl ?? (await loadQrezaCenterMarkDataUrl());
  if (!centerMarkDataUrl || !centerMarkDataUrl.startsWith('data:image/png')) {
    throw new PdfExportError('generation', 'Official QREZA center logo asset is unavailable.');
  }

  const filename = sanitizeCardsPdfFilename(batch.batchCode, serviceCode);
  const totalCards = batch.cards.length;
  const serviceToken = resolveServiceFilenameToken(serviceCode);
  const safeServiceLabel =
    serviceName.trim() ||
    (language === 'ar'
      ? serviceToken === 'Restaurant'
        ? 'بطاقات المطاعم'
        : serviceToken === 'Car'
          ? 'بطاقات السيارات'
          : serviceToken === 'Personal'
            ? 'الكارت الشخصي'
            : 'بطاقات QREZA'
      : serviceToken
        ? `${serviceToken} Card`
        : 'QREZA Card');
  const safeBatchCode = batch.batchCode.trim() || '—';
  const renderTextImage = options.renderTextImage ?? createBrowserTextImageRenderer();

  // A4 Portrait (210 x 297 mm) — 3 columns x 3 rows = 9 large scannable cards per page.
  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 12;
  const marginTop = 21;
  const marginBottom = 15;
  const gapX = 6;
  const gapY = 6;
  const cols = 3;
  const rows = 3;
  const cardsPerPage = cols * rows;

  const usableWidth = pageWidth - marginX * 2;
  const usableHeight = pageHeight - marginTop - marginBottom;
  const cardWidth = (usableWidth - gapX * (cols - 1)) / cols; // 58 mm
  const cardHeight = (usableHeight - gapY * (rows - 1)) / rows; // ~83 mm
  const totalPages = Math.ceil(totalCards / cardsPerPage);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
    putOnlyUsedFonts: true,
  });

  // Never include tokens or URLs inside document metadata.
  const metadataService = serviceToken || 'QR';
  doc.setProperties({
    title: `QREZA ${metadataService} Cards - ${safeBatchCode}`,
    subject: `QREZA ${metadataService} Card QR Print Sheet`,
    creator: 'QREZA Admin',
  });

  const drawPageChrome = (pageIndex: number) => {
    // Pure white page background
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageWidth, pageHeight, 'F');

    const headerTitle =
      language === 'ar'
        ? `بطاقات QREZA — ${safeServiceLabel}`
        : `QREZA Cards — ${safeServiceLabel}`;

    if (ARABIC_CHAR_RE.test(headerTitle)) {
      const headerImg = renderTextImage(headerTitle, {
        fontSizePt: 11,
        fontWeight: '700',
        color: QREZA_QR_COLORS.navyHex,
        rtl: true,
        maxWidthMm: 120,
      });
      if (headerImg) {
        doc.addImage(
          headerImg.dataUrl,
          'PNG',
          pageWidth - marginX - headerImg.widthMm,
          10 - headerImg.heightMm / 2,
          headerImg.widthMm,
          headerImg.heightMm,
          undefined,
          'FAST',
        );
      }
      doc.setFont('courier', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(safeBatchCode, marginX, 10, { align: 'left', baseline: 'middle' });
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(
        QREZA_QR_COLORS.navyRgb[0],
        QREZA_QR_COLORS.navyRgb[1],
        QREZA_QR_COLORS.navyRgb[2],
      );
      doc.text(headerTitle, marginX, 10, { align: 'left', baseline: 'middle', maxWidth: 120 });

      doc.setFont('courier', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(safeBatchCode, pageWidth - marginX, 10, { align: 'right', baseline: 'middle' });
    }

    // Gold hairline separator below header
    doc.setDrawColor(
      QREZA_QR_COLORS.goldRgb[0],
      QREZA_QR_COLORS.goldRgb[1],
      QREZA_QR_COLORS.goldRgb[2],
    );
    doc.setLineWidth(0.35);
    doc.line(marginX, 15.5, pageWidth - marginX, 15.5);

    // Footer separator
    const footerLineY = pageHeight - 11.5;
    doc.setDrawColor(218, 210, 188);
    doc.setLineWidth(0.25);
    doc.line(marginX, footerLineY, pageWidth - marginX, footerLineY);

    // Footer batch (left) + page number (right)
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`QREZA · ${safeBatchCode}`, marginX, pageHeight - 7, {
      align: 'left',
      baseline: 'middle',
    });

    const pageText =
      language === 'ar'
        ? `صفحة ${pageIndex + 1} من ${totalPages}`
        : `Page ${pageIndex + 1} of ${totalPages}`;
    if (ARABIC_CHAR_RE.test(pageText)) {
      const pageImg = renderTextImage(pageText, {
        fontSizePt: 8,
        fontWeight: '600',
        color: '#475569',
        rtl: true,
        maxWidthMm: 50,
      });
      if (pageImg) {
        doc.addImage(
          pageImg.dataUrl,
          'PNG',
          pageWidth - marginX - pageImg.widthMm,
          pageHeight - 7 - pageImg.heightMm / 2,
          pageImg.widthMm,
          pageImg.heightMm,
          undefined,
          'FAST',
        );
      }
    } else {
      doc.text(pageText, pageWidth - marginX, pageHeight - 7, {
        align: 'right',
        baseline: 'middle',
      });
    }
  };

  let payloads: string[] | null = null;
  let bytes: ArrayBuffer | null = null;
  try {
    // Allocate the single ephemeral payload array ONLY right before PDF drawing begins.
    payloads = buildEphemeralPayloadsForExport(batch);
    const yieldInterval = totalCards > 1000 ? 15 : 25;

    for (let index = 0; index < totalCards; index += 1) {
      const pageIndex = Math.floor(index / cardsPerPage);
      const indexInPage = index % cardsPerPage;

      if (indexInPage === 0) {
        if (pageIndex > 0) {
          doc.addPage('a4', 'portrait');
        }
        drawPageChrome(pageIndex);
      }

      const col = indexInPage % cols;
      const row = Math.floor(indexInPage / cols);
      const cardX = marginX + col * (cardWidth + gapX);
      const cardY = marginTop + row * (cardHeight + gapY);
      const centerX = cardX + cardWidth / 2;

      // Pure white card container with subtle hairline border (never split across pages).
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(216, 206, 178);
      doc.setLineWidth(0.3);
      doc.roundedRect(cardX, cardY, cardWidth, cardHeight, 2.2, 2.2, 'FD');

      // Subtle royal gold accent hairline across card top.
      doc.setDrawColor(
        QREZA_QR_COLORS.goldRgb[0],
        QREZA_QR_COLORS.goldRgb[1],
        QREZA_QR_COLORS.goldRgb[2],
      );
      doc.setLineWidth(0.55);
      doc.line(cardX + 9, cardY + 2.4, cardX + cardWidth - 9, cardY + 2.4);

      // Large crisp unified QREZA vector QR with centered official mark (no text inside QR center).
      const qrBoxSize = 48;
      const qrX = cardX + (cardWidth - qrBoxSize) / 2;
      const qrY = cardY + 4.4;
      const cardPayload = payloads[index];
      // Drop reference from the working array as soon as it is passed into vector encoding.
      payloads[index] = '';
      drawUnifiedQrezaQr(doc, cardPayload, centerMarkDataUrl, qrX, qrY, qrBoxSize);

      // Thin subtle divider below QR.
      doc.setDrawColor(232, 226, 208);
      doc.setLineWidth(0.2);
      doc.line(cardX + 7, cardY + 54.0, cardX + cardWidth - 7, cardY + 54.0);

      // Strictly ONLY the 4 allowed lines below each QR: QREZA, Serial Number, Service Name, Batch Code.
      const card = batch.cards[index];
      drawCenteredTextLine(doc, 'QREZA', centerX, cardY + 58.2, {
        fontSizePt: 9.2,
        fontWeight: '700',
        fontFamily: 'helvetica',
        colorRgb: QREZA_QR_COLORS.navyRgb,
        maxWidthMm: cardWidth - 6,
        renderTextImage,
      });

      drawCenteredTextLine(doc, card.serialNumber.trim(), centerX, cardY + 64.6, {
        fontSizePt: 7.3,
        fontWeight: '700',
        fontFamily: 'courier',
        colorRgb: QREZA_QR_COLORS.navyRgb,
        maxWidthMm: cardWidth - 5,
        renderTextImage,
      });

      drawCenteredTextLine(doc, safeServiceLabel, centerX, cardY + 70.8, {
        fontSizePt: 8.3,
        fontWeight: '600',
        colorRgb: [51, 65, 85],
        colorHex: '#334155',
        maxWidthMm: cardWidth - 6,
        renderTextImage,
      });

      drawCenteredTextLine(doc, safeBatchCode, centerX, cardY + 76.8, {
        fontSizePt: 6.2,
        fontWeight: '400',
        fontFamily: 'courier',
        colorRgb: [100, 116, 139],
        maxWidthMm: cardWidth - 5,
        renderTextImage,
      });

      const processed = index + 1;
      if (processed === totalCards || processed % yieldInterval === 0) {
        onProgress?.({
          processed,
          total: totalCards,
          percent: Math.round((processed / totalCards) * 100),
        });
        // Yield to event loop so large batches remain responsive and update progress UI smoothly.
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 0);
        });
      }
    }

    bytes = doc.output('arraybuffer');
  } catch (err) {
    if (isPdfExportError(err)) {
      throw err;
    }
    const reason = err instanceof Error ? err.message : 'PDF generation failed.';
    throw new PdfExportError('generation', reason, { cause: err });
  } finally {
    // Wipe the exact original ephemeral payload array in place regardless of success or failure.
    // Note: JS strings are immutable and V8 GC timing cannot be forced; this drops references only.
    if (payloads) {
      payloads.fill('');
      payloads.length = 0;
      payloads = null;
    }
  }

  let downloadInitiated = false;
  if (download) {
    if (Capacitor.isNativePlatform()) {
      const handoff = await triggerNativePdfShare(bytes, filename);
      downloadInitiated = handoff.downloadInitiated;
    } else {
      const handoff = triggerPdfBrowserDownload(bytes, filename);
      downloadInitiated = handoff.downloadInitiated;
    }
  }

  return {
    filename,
    pageCount: totalPages,
    cardCount: totalCards,
    bytes,
    pdfGenerated: true,
    downloadInitiated,
  };
}

/**
 * Backwards-compatible wrapper for Personal Card batches.
 */
export async function generatePersonalCardsPdf(
  options: GenerateCardsPdfOptions,
): Promise<GenerateCardsPdfResult> {
  return generateCardsPdf({
    ...options,
    serviceCode: options.serviceCode ?? 'personal',
  });
}
