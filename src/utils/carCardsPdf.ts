import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { jsPDF } from 'jspdf';
import carCardTemplateAssetUrl from '../../car_cod.png';
import type { AutoCreateBatchResult } from '@/src/types';
import {
  buildQrezaQrDesign,
  getQrezaQrHorizontalRuns,
  loadQrezaCenterMarkDataUrl,
  QREZA_QR_COLORS,
} from '@/src/utils/qrezaQr';
import {
  isNativeAndroidPdfSaverAvailable,
  QrezaPdfSaver,
  type QrezaPdfSaverPlugin,
} from '@/src/native/pdfSaver';

/**
 * Exact verified geometry of the unmodified root template `car_cod.png`.
 * Measured directly from the PNG pixel data (RGBA, 1536 x 831):
 * - White QR window strictly inside the orange rounded frame:
 *     x: [74..521] (448 px), y: [164..595] (432 px)
 *     center: (297.5, 379.5)
 * - Largest centered square strictly inside rounded white interior: 402 x 402 px.
 * - Selected QR box (including full ISO 4-module quiet zone): 380 x 380 px
 *   (minimum 17–21 px extra white margin to the orange rounded corner border).
 */
export const CAR_TEMPLATE_SPEC = {
  widthPx: 1536,
  heightPx: 831,
  aspectRatio: 1536 / 831,
  qrWindow: {
    innerLeftPx: 74,
    innerRightPx: 521,
    innerTopPx: 164,
    innerBottomPx: 595,
    centerXPx: 297.5,
    centerYPx: 379.5,
    boxSizePx: 380,
  },
} as const;

/**
 * A4 Portrait print sheet layout:
 * - Page: 210 x 297 mm (Portrait)
 * - Card slot: 150 x 75 mm (15 x 7.5 cm)
 * - 3 cards stacked vertically per page with crop guides and serial labels outside the artwork.
 * - Original `car_cod.png` aspect ratio (1536:831) preserved with ZERO stretching or cropping.
 */
export const CAR_PDF_LAYOUT = {
  pageWidthMm: 210,
  pageHeightMm: 297,
  cardSlotWidthMm: 150,
  cardSlotHeightMm: 75,
  cardsPerPage: 3,
  marginTopMm: 26,
  gapYMm: 14,
  get slotXMm(): number {
    return (this.pageWidthMm - this.cardSlotWidthMm) / 2; // 30 mm
  },
  get imageHeightMm(): number {
    return this.cardSlotHeightMm; // 75 mm
  },
  get imageWidthMm(): number {
    return this.cardSlotHeightMm * CAR_TEMPLATE_SPEC.aspectRatio; // ~138.628 mm
  },
  get imageOffsetXMm(): number {
    return (this.cardSlotWidthMm - this.imageWidthMm) / 2; // ~5.686 mm
  },
  get qrBoxSizeMm(): number {
    return (CAR_TEMPLATE_SPEC.qrWindow.boxSizePx / CAR_TEMPLATE_SPEC.heightPx) * this.imageHeightMm; // ~34.296 mm
  },
} as const;

export const CAR_CARD_TEMPLATE_URL = carCardTemplateAssetUrl;

export interface CarBatchValidationResult {
  valid: boolean;
  countMismatch: boolean;
  emptyBatch: boolean;
  missingSerialCount: number;
  invalidQrCount: number;
}

export type CarPdfErrorPhase = 'validation' | 'generation' | 'download' | 'save' | 'share';
export type CarPdfNativeShareStage = 'cache_write' | 'share_sheet';
export type CarPdfNativeSaveStage =
  | 'pick_destination'
  | 'open_stream'
  | 'write_chunk'
  | 'commit_verify';
export type CarPdfDeliveryMode = 'auto' | 'save' | 'share';
export type CarPdfDeliveryMethod =
  | 'browser_download'
  | 'native_saf_save'
  | 'native_share'
  | 'none';
export type CarPdfDeliveryStatus =
  | 'download_initiated'
  | 'saved_to_device'
  | 'save_canceled'
  | 'share_completed'
  | 'share_canceled'
  | 'none';

export class CarPdfExportError extends Error {
  readonly phase: CarPdfErrorPhase;
  readonly nativeStage?: CarPdfNativeShareStage;
  readonly saveStage?: CarPdfNativeSaveStage;

  constructor(
    phase: CarPdfErrorPhase,
    message: string,
    options?: {
      cause?: unknown;
      nativeStage?: CarPdfNativeShareStage;
      saveStage?: CarPdfNativeSaveStage;
    },
  ) {
    super(message, options);
    this.name = 'CarPdfExportError';
    this.phase = phase;
    this.nativeStage = options?.nativeStage;
    this.saveStage = options?.saveStage;
  }
}

export function isCarPdfExportError(err: unknown): err is CarPdfExportError {
  return err instanceof CarPdfExportError;
}

export interface CarPdfGenerationProgress {
  processed: number;
  total: number;
  percent: number;
}

export interface CarPdfNativeShareDeps {
  writeFile?: (options: {
    path: string;
    data: string;
    directory: Directory;
    recursive: boolean;
  }) => Promise<{ uri: string }>;
  share?: (options: {
    title: string;
    files: string[];
    dialogTitle: string;
  }) => Promise<{ activityType?: string }>;
}

export interface GenerateCarCardsPdfOptions {
  batch: AutoCreateBatchResult;
  serviceCode?: string | null;
  serviceName?: string;
  language: 'ar' | 'en';
  onProgress?: (progress: CarPdfGenerationProgress) => void;
  /** Defaults to true. Set false in automated tests to inspect PDF bytes without DOM download. */
  download?: boolean;
  /**
   * Delivery strategy when `download` is true:
   * - `'auto'` (default): guaranteed native SAF save on Android, browser download on web.
   * - `'save'`: explicit SAF save (`ACTION_CREATE_DOCUMENT`).
   * - `'share'`: explicit separate share sheet (`Directory.Cache` + `Share.share`).
   */
  deliveryMode?: CarPdfDeliveryMode;
  /** Optional preloaded PNG data URL for `car_cod.png` (used only in non-browser tests). */
  templateDataUrl?: string;
  /** Optional preloaded PNG data URL for `src/assets/qreza_qr_center_mark.png` (used only in non-browser tests). */
  centerMarkDataUrl?: string;
  /** Optional platform override used only in automated tests. */
  platformOverride?: 'native' | 'android' | 'web';
  /** Optional native share dependency overrides used only in automated tests. */
  nativeShareDeps?: CarPdfNativeShareDeps;
  /** Optional native SAF saver dependency overrides used only in automated tests. */
  nativeSaveDeps?: Partial<QrezaPdfSaverPlugin>;
}

export interface GenerateCarCardsPdfResult {
  filename: string;
  pageCount: number;
  cardCount: number;
  bytes: ArrayBuffer;
  pdfGenerated: true;
  downloadInitiated: boolean;
  savedToDevice: boolean;
  savedDisplayName?: string;
  savedBytes?: number;
  shareCompleted: boolean;
  deliveryMethod: CarPdfDeliveryMethod;
  deliveryStatus: CarPdfDeliveryStatus;
  activityType?: string;
  /** Exact rendered dimensions for verification without exposing any card payload. */
  layout: {
    pageWidthMm: number;
    pageHeightMm: number;
    cardSlotWidthMm: number;
    cardSlotHeightMm: number;
    imageWidthMm: number;
    imageHeightMm: number;
    qrBoxSizeMm: number;
    cardsPerPage: number;
  };
}

const CAR_TEMPLATE_PDF_ALIAS = 'qreza-car-card-template';
const CENTER_MARK_PDF_ALIAS = 'qreza-car-qr-center-mark';

/** Returns true strictly for Car / Vehicle service codes. */
export function isCarServiceCode(code?: string | null): boolean {
  const normalized = (code ?? '').trim().toLowerCase();
  if (!normalized) return false;
  return (
    normalized === 'car' ||
    normalized === 'cars' ||
    normalized === 'vehicle' ||
    normalized === 'vehicles' ||
    normalized.includes('car') ||
    normalized.includes('vehicle')
  );
}

export function isCarNativePdfShareMode(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isCarNativePdfSaveMode(): boolean {
  return isNativeAndroidPdfSaverAvailable();
}

function sanitizeTokenSegment(raw: string): string {
  return raw
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function sanitizeCarCardsPdfFilename(batchCode: string): string {
  const cleanedBatch = sanitizeTokenSegment(batchCode) || 'BATCH';
  return `QREZA-Car-Template-Cards-${cleanedBatch}.pdf`;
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
 * Validates that every card in the batch has a serial number and a valid QR payload
 * matching the system's existing payload contract (`publicUrl` preferred, else `qrToken`).
 * Never returns or retains raw tokens or URLs.
 */
export function validateCarBatchForExport(batch: AutoCreateBatchResult): CarBatchValidationResult {
  const expectedCount = Number.isInteger(batch.createdCount) ? batch.createdCount : 0;
  const actualCount = batch.cards.length;
  const emptyBatch = expectedCount <= 0 || actualCount === 0;
  const countMismatch = expectedCount <= 0 || actualCount !== expectedCount;

  let missingSerialCount = 0;
  let invalidQrCount = 0;

  for (let i = 0; i < batch.cards.length; i += 1) {
    const card = batch.cards[i];
    if (!(card.serialNumber ?? '').trim()) {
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
 * Builds the single ephemeral QR payload array solely for the lifetime of this export.
 * Strictly reuses `publicUrl` from the backend response (never reconstructs URLs locally),
 * falling back to `qrToken` only when `publicUrl` is absent.
 */
function buildEphemeralPayloadsForCarExport(batch: AutoCreateBatchResult): string[] {
  const payloads = new Array<string>(batch.cards.length);
  for (let i = 0; i < batch.cards.length; i += 1) {
    const card = batch.cards[i];
    const publicUrl = (card.publicUrl ?? '').trim();
    const qrToken = (card.qrToken ?? '').trim();
    if (publicUrl) {
      if (!isValidHttpUrl(publicUrl)) {
        payloads.fill('');
        payloads.length = 0;
        throw new CarPdfExportError('validation', 'Car batch contains invalid QR URL payloads.');
      }
      payloads[i] = publicUrl;
    } else if (qrToken) {
      payloads[i] = qrToken;
    } else {
      payloads.fill('');
      payloads.length = 0;
      throw new CarPdfExportError('validation', 'Car batch contains missing QR payloads.');
    }
  }
  return payloads;
}

let cachedCarTemplateDataUrlPromise: Promise<string> | null = null;

/**
 * Loads the exact unmodified root `car_cod.png` asset as a PNG data URL once per session.
 * Never redraws, rescales, or alters the source image bytes.
 */
export async function loadCarCardTemplateDataUrl(): Promise<string> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    throw new Error('Car card template asset loader requires a browser environment.');
  }

  if (!cachedCarTemplateDataUrlPromise) {
    cachedCarTemplateDataUrlPromise = (async () => {
      const response = await fetch(CAR_CARD_TEMPLATE_URL);
      if (!response.ok) {
        throw new Error('Failed to load car_cod.png template asset.');
      }
      const blob = await response.blob();
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string' && reader.result.startsWith('data:image/png')) {
            resolve(reader.result);
          } else {
            reject(new Error('car_cod.png template asset is not a valid PNG.'));
          }
        };
        reader.onerror = () => {
          reject(new Error('Failed to read car_cod.png template asset.'));
        };
        reader.readAsDataURL(blob);
      });
    })().catch((err) => {
      cachedCarTemplateDataUrlPromise = null;
      throw err;
    });
  }

  return cachedCarTemplateDataUrlPromise;
}

/**
 * Computes exact QR placement rectangle (in mm) inside a rendered car template image box.
 * Always produces a true square centered on the verified white QR window of `car_cod.png`.
 */
export function computeCarTemplateQrRect(
  imgX: number,
  imgY: number,
  imgWidthMm: number,
  imgHeightMm: number,
): { x: number; y: number; size: number } {
  const { centerXPx, centerYPx, boxSizePx } = CAR_TEMPLATE_SPEC.qrWindow;
  const centerX = imgX + (centerXPx / CAR_TEMPLATE_SPEC.widthPx) * imgWidthMm;
  const centerY = imgY + (centerYPx / CAR_TEMPLATE_SPEC.heightPx) * imgHeightMm;
  const size = (boxSizePx / CAR_TEMPLATE_SPEC.heightPx) * imgHeightMm;
  return {
    x: centerX - size / 2,
    y: centerY - size / 2,
    size,
  };
}

/**
 * Draws the pure vector QR code (ISO/IEC 18004 level H + 4-module quiet zone)
 * centered inside the template's white window using the unmodified official QREZA center mark.
 */
function drawCarCardVectorQr(
  doc: jsPDF,
  payload: string,
  centerMarkDataUrl: string,
  qrX: number,
  qrY: number,
  qrBoxSizeMm: number,
): void {
  const design = buildQrezaQrDesign(payload);
  if (!design) {
    throw new Error('Failed to encode QR payload for car card.');
  }

  const totalMatrixUnits = design.moduleCount + design.quietZone * 2;
  const unitSize = qrBoxSizeMm / totalMatrixUnits;
  const { navyRgb, whiteRgb } = QREZA_QR_COLORS;

  // Crisp pure-white quiet zone backing strictly inside the rounded white window.
  doc.setFillColor(whiteRgb[0], whiteRgb[1], whiteRgb[2]);
  doc.rect(qrX, qrY, qrBoxSizeMm, qrBoxSizeMm, 'F');

  // High-contrast navy modules merged per row (all 3 finder patterns remain untouched).
  const runs = getQrezaQrHorizontalRuns(design);
  doc.setFillColor(navyRgb[0], navyRgb[1], navyRgb[2]);
  for (let i = 0; i < runs.length; i += 1) {
    const run = runs[i];
    const rx = qrX + (design.quietZone + run.startCol) * unitSize;
    const ry = qrY + (design.quietZone + run.row) * unitSize;
    doc.rect(rx, ry, run.length * unitSize, unitSize, 'F');
  }

  // White safe area for centered official QREZA mark (occluded area <= 10.5%, well below ECC-H ~30%).
  const box = design.centerBox;
  const safeX = qrX + (design.quietZone + box.startCol) * unitSize;
  const safeY = qrY + (design.quietZone + box.startRow) * unitSize;
  const safeW = box.cols * unitSize;
  const safeH = box.rows * unitSize;
  const safeRadius = Math.min(0.75, Math.min(safeW, safeH) * 0.14);

  doc.setFillColor(whiteRgb[0], whiteRgb[1], whiteRgb[2]);
  doc.roundedRect(safeX, safeY, safeW, safeH, safeRadius, safeRadius, 'F');

  // Convert logo rect from full-canvas units (which included framePad) into quiet-zone matrix units.
  const logoXUnits = design.logoRectUnits.x - design.framePad;
  const logoYUnits = design.logoRectUnits.y - design.framePad;
  const logoX = qrX + logoXUnits * unitSize;
  const logoY = qrY + logoYUnits * unitSize;
  const logoW = design.logoRectUnits.width * unitSize;
  const logoH = design.logoRectUnits.height * unitSize;

  doc.addImage(centerMarkDataUrl, 'PNG', logoX, logoY, logoW, logoH, CENTER_MARK_PDF_ALIAS, 'FAST');
}

function drawCropMarks(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const markLen = 4.0;
  const offset = 1.6;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.2);

  // Subtle dashed trim guide rectangle (exact 150 x 75 mm slot).
  doc.setLineDashPattern([1.6, 1.6], 0);
  doc.rect(x, y, width, height, 'S');
  doc.setLineDashPattern([], 0);

  // Solid outer corner crop ticks for crisp manual or guillotine cutting.
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.28);
  // Top-left
  doc.line(x - offset - markLen, y, x - offset, y);
  doc.line(x, y - offset - markLen, x, y - offset);
  // Top-right
  doc.line(x + width + offset, y, x + width + offset + markLen, y);
  doc.line(x + width, y - offset - markLen, x + width, y - offset);
  // Bottom-left
  doc.line(x - offset - markLen, y + height, x - offset, y + height);
  doc.line(x, y + height + offset, x, y + height + offset + markLen);
  // Bottom-right
  doc.line(x + width + offset, y + height, x + width + offset + markLen, y + height);
  doc.line(x + width, y + height + offset, x + width, y + height + offset + markLen);
}

function uint8ArrayToBase64(view: Uint8Array): string {
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < view.length; i += chunkSize) {
    const slice = view.subarray(i, Math.min(i + chunkSize, view.length));
    chunks.push(String.fromCharCode(...slice));
  }
  return btoa(chunks.join(''));
}

function arrayBufferToBase64(bytes: ArrayBuffer): string {
  return uint8ArrayToBase64(new Uint8Array(bytes));
}

function hasPdfMagicHeader(view: Uint8Array): boolean {
  // "%PDF-"
  return (
    view.length >= 5 &&
    view[0] === 0x25 &&
    view[1] === 0x50 &&
    view[2] === 0x44 &&
    view[3] === 0x46 &&
    view[4] === 0x2d
  );
}

/** Chunk size aligned to multiple of 3 bytes (43,690 * 3 = 131,070) for padding-free Base64 streaming. */
const NATIVE_PDF_STREAM_CHUNK_BYTES = 131_070;

export async function triggerCarPdfNativeSave(
  bytes: ArrayBuffer,
  filename: string,
  deps?: Partial<QrezaPdfSaverPlugin>,
): Promise<{
  deliveryStatus: 'saved_to_device' | 'save_canceled';
  savedToDevice: boolean;
  savedDisplayName?: string;
  savedBytes?: number;
}> {
  const view = new Uint8Array(bytes);
  if (view.byteLength <= 0 || !hasPdfMagicHeader(view)) {
    throw new CarPdfExportError('save', 'Generated data is not a valid PDF document.', {
      saveStage: 'open_stream',
    });
  }

  const saver: QrezaPdfSaverPlugin = {
    pickPdfDestination:
      deps?.pickPdfDestination ?? ((opts) => QrezaPdfSaver.pickPdfDestination(opts)),
    beginPdfWrite: deps?.beginPdfWrite ?? ((opts) => QrezaPdfSaver.beginPdfWrite(opts)),
    writePdfChunk: deps?.writePdfChunk ?? ((opts) => QrezaPdfSaver.writePdfChunk(opts)),
    commitPdfWrite: deps?.commitPdfWrite ?? ((opts) => QrezaPdfSaver.commitPdfWrite(opts)),
    abortPdfWrite: deps?.abortPdfWrite ?? ((opts) => QrezaPdfSaver.abortPdfWrite(opts)),
  };

  let pickedUri: string | undefined;
  let pickedDisplayName: string | undefined;
  try {
    const picked = await saver.pickPdfDestination({ filename });
    if (!picked || picked.status === 'canceled' || !picked.uri) {
      return { deliveryStatus: 'save_canceled', savedToDevice: false };
    }
    pickedUri = picked.uri;
    pickedDisplayName = picked.displayName;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to open Android save dialog.';
    throw new CarPdfExportError('save', msg, { cause: err, saveStage: 'pick_destination' });
  }

  let sessionId: string | undefined;
  try {
    const begun = await saver.beginPdfWrite({
      uri: pickedUri,
      totalBytes: view.byteLength,
    });
    if (!begun?.sessionId) {
      throw new Error('Missing native PDF write session identifier.');
    }
    sessionId = begun.sessionId;
  } catch (err) {
    try {
      await saver.abortPdfWrite({ uri: pickedUri });
    } catch {
      // Best-effort cleanup of empty document.
    }
    const msg = err instanceof Error ? err.message : 'Unable to open destination file stream.';
    throw new CarPdfExportError('save', msg, { cause: err, saveStage: 'open_stream' });
  }

  try {
    for (let offset = 0; offset < view.byteLength; offset += NATIVE_PDF_STREAM_CHUNK_BYTES) {
      const end = Math.min(offset + NATIVE_PDF_STREAM_CHUNK_BYTES, view.byteLength);
      const base64Chunk = uint8ArrayToBase64(view.subarray(offset, end));
      await saver.writePdfChunk({
        sessionId,
        data: base64Chunk,
      });
    }
  } catch (err) {
    try {
      await saver.abortPdfWrite({ sessionId, uri: pickedUri });
    } catch {
      // Best-effort cleanup of partial document.
    }
    const msg = err instanceof Error ? err.message : 'Failed while writing PDF bytes to device.';
    throw new CarPdfExportError('save', msg, { cause: err, saveStage: 'write_chunk' });
  }

  try {
    const committed = await saver.commitPdfWrite({ sessionId });
    if (!committed?.saved || committed.status !== 'saved' || committed.bytesWritten !== view.byteLength) {
      throw new Error('Saved PDF verification failed.');
    }
    return {
      deliveryStatus: 'saved_to_device',
      savedToDevice: true,
      savedDisplayName: committed.displayName || pickedDisplayName || filename,
      savedBytes: committed.bytesWritten,
    };
  } catch (err) {
    try {
      await saver.abortPdfWrite({ sessionId, uri: pickedUri });
    } catch {
      // Best-effort cleanup of unverified document.
    }
    const msg = err instanceof Error ? err.message : 'Could not verify saved PDF on device.';
    throw new CarPdfExportError('save', msg, { cause: err, saveStage: 'commit_verify' });
  }
}

function isShareCanceledError(err: unknown): boolean {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : '';
  return /cancel|dismiss|abort/i.test(message);
}

async function triggerCarPdfNativeShare(
  bytes: ArrayBuffer,
  filename: string,
  deps?: CarPdfNativeShareDeps,
): Promise<{
  deliveryStatus: 'share_completed' | 'share_canceled';
  shareCompleted: boolean;
  activityType?: string;
}> {
  const writeFile =
    deps?.writeFile ??
    ((opts: { path: string; data: string; directory: Directory; recursive: boolean }) =>
      Filesystem.writeFile(opts));
  const share =
    deps?.share ??
    ((opts: { title: string; files: string[]; dialogTitle: string }) => Share.share(opts));

  let fileUri: string;
  try {
    const base64Data = arrayBufferToBase64(bytes);
    const written = await writeFile({
      path: `exports/${filename}`,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });
    fileUri = written.uri;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to write PDF to cache.';
    throw new CarPdfExportError('share', msg, { cause: err, nativeStage: 'cache_write' });
  }

  try {
    const result = await share({
      title: filename,
      files: [fileUri],
      dialogTitle: filename,
    });
    return {
      deliveryStatus: 'share_completed',
      shareCompleted: true,
      activityType: result?.activityType,
    };
  } catch (err) {
    if (isShareCanceledError(err)) {
      return { deliveryStatus: 'share_canceled', shareCompleted: false };
    }
    const msg = err instanceof Error ? err.message : 'Failed to open Android share sheet.';
    throw new CarPdfExportError('share', msg, { cause: err, nativeStage: 'share_sheet' });
  }
}

function triggerCarPdfBrowserDownload(bytes: ArrayBuffer, filename: string): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new CarPdfExportError('download', 'Browser download API is unavailable.');
  }
  try {
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // Ignore revoke errors.
      }
    }, 60_000);
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Browser PDF download handoff failed.';
    throw new CarPdfExportError('download', msg, { cause: err });
  }
}

/**
 * Independent PDF generator strictly for QREZA Car cards using the unmodified `car_cod.png` template.
 * - A4 Portrait (210 x 297 mm)
 * - 3 cards stacked vertically per page
 * - Exact 150 x 75 mm (15 x 7.5 cm) cut slot per card with aspect-preserved template (138.63 x 75 mm)
 * - Real unique vector QR code placed strictly inside the verified white window
 * - Never modifies `src/utils/personalCardsPdf.ts` and never prints raw tokens or metadata secrets
 */
export async function generateCarCardsPdf(
  options: GenerateCarCardsPdfOptions,
): Promise<GenerateCarCardsPdfResult> {
  const { batch, onProgress, download = true } = options;

  const validation = validateCarBatchForExport(batch);
  if (!validation.valid) {
    if (validation.countMismatch || validation.emptyBatch) {
      throw new CarPdfExportError(
        'validation',
        `Car batch card count mismatch: expected ${batch.createdCount}, received ${batch.cards.length}.`,
      );
    }
    throw new CarPdfExportError(
      'validation',
      'Car batch contains missing serial numbers or invalid QR payloads.',
    );
  }

  const templateDataUrl = options.templateDataUrl ?? (await loadCarCardTemplateDataUrl());
  if (!templateDataUrl || !templateDataUrl.startsWith('data:image/png')) {
    throw new CarPdfExportError('generation', 'Original car_cod.png template image is unavailable.');
  }

  const centerMarkDataUrl = options.centerMarkDataUrl ?? (await loadQrezaCenterMarkDataUrl());
  if (!centerMarkDataUrl || !centerMarkDataUrl.startsWith('data:image/png')) {
    throw new CarPdfExportError('generation', 'Official QREZA center logo asset is unavailable.');
  }

  const filename = sanitizeCarCardsPdfFilename(batch.batchCode);
  const safeBatchCode = batch.batchCode.trim() || 'BATCH';
  const totalCards = batch.cards.length;
  const {
    pageWidthMm,
    pageHeightMm,
    cardSlotWidthMm,
    cardSlotHeightMm,
    cardsPerPage,
    marginTopMm,
    gapYMm,
    slotXMm,
    imageWidthMm,
    imageHeightMm,
    imageOffsetXMm,
    qrBoxSizeMm,
  } = CAR_PDF_LAYOUT;
  const totalPages = Math.ceil(totalCards / cardsPerPage);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
    putOnlyUsedFonts: true,
  });

  // Strictly NO raw tokens, URLs, or secrets in PDF metadata.
  doc.setProperties({
    title: `QREZA Car Cards - ${safeBatchCode}`,
    subject: 'QREZA Car Card Template Print Sheet (15 x 7.5 cm)',
    creator: 'QREZA Admin',
  });

  const drawPageChrome = (pageIndex: number) => {
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageWidthMm, pageHeightMm, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(
      QREZA_QR_COLORS.navyRgb[0],
      QREZA_QR_COLORS.navyRgb[1],
      QREZA_QR_COLORS.navyRgb[2],
    );
    doc.text('QREZA — Car Cards Print Sheet (15 x 7.5 cm)', 16, 11, {
      align: 'left',
      baseline: 'middle',
    });

    doc.setFont('courier', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(safeBatchCode, pageWidthMm - 16, 11, {
      align: 'right',
      baseline: 'middle',
    });

    // Subtle orange/gold hairline under header
    doc.setDrawColor(249, 142, 40);
    doc.setLineWidth(0.4);
    doc.line(16, 16, pageWidthMm - 16, 16);

    // Footer separator + safe metadata
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(16, pageHeightMm - 12, pageWidthMm - 16, pageHeightMm - 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`QREZA Car Template · ${safeBatchCode}`, 16, pageHeightMm - 7.5, {
      align: 'left',
      baseline: 'middle',
    });
    doc.text(`Page ${pageIndex + 1} of ${totalPages}`, pageWidthMm - 16, pageHeightMm - 7.5, {
      align: 'right',
      baseline: 'middle',
    });
  };

  let payloads: string[] | null = null;
  let bytes: ArrayBuffer | null = null;

  try {
    payloads = buildEphemeralPayloadsForCarExport(batch);
    const yieldInterval = 12;

    for (let index = 0; index < totalCards; index += 1) {
      const pageIndex = Math.floor(index / cardsPerPage);
      const indexInPage = index % cardsPerPage;

      if (indexInPage === 0) {
        if (pageIndex > 0) {
          doc.addPage('a4', 'portrait');
        }
        drawPageChrome(pageIndex);
      }

      const slotY = marginTopMm + indexInPage * (cardSlotHeightMm + gapYMm);
      const imgX = slotXMm + imageOffsetXMm;
      const imgY = slotY;

      // Exact 150 x 75 mm cut box + crop marks around the card slot.
      drawCropMarks(doc, slotXMm, slotY, cardSlotWidthMm, cardSlotHeightMm);

      // Draw exact unmodified `car_cod.png` preserving its native 1536:831 aspect ratio.
      doc.addImage(
        templateDataUrl,
        'PNG',
        imgX,
        imgY,
        imageWidthMm,
        imageHeightMm,
        CAR_TEMPLATE_PDF_ALIAS,
        'FAST',
      );

      // Insert real unique vector QR code strictly inside the verified white window.
      const qrRect = computeCarTemplateQrRect(imgX, imgY, imageWidthMm, imageHeightMm);
      const cardPayload = payloads[index];
      // Clear reference from working array immediately after reading.
      payloads[index] = '';
      drawCarCardVectorQr(doc, cardPayload, centerMarkDataUrl, qrRect.x, qrRect.y, qrRect.size);

      // Print ONLY the safe serial number in the trim margin below the card (never raw tokens/URLs).
      const card = batch.cards[index];
      doc.setFont('courier', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(card.serialNumber.trim(), pageWidthMm / 2, slotY + cardSlotHeightMm + 4.4, {
        align: 'center',
        baseline: 'middle',
      });

      const processed = index + 1;
      if (processed === totalCards || processed % yieldInterval === 0) {
        onProgress?.({
          processed,
          total: totalCards,
          percent: Math.round((processed / totalCards) * 100),
        });
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 0);
        });
      }
    }

    bytes = doc.output('arraybuffer');
  } catch (err) {
    if (isCarPdfExportError(err)) {
      throw err;
    }
    const reason = err instanceof Error ? err.message : 'Car PDF generation failed.';
    throw new CarPdfExportError('generation', reason, { cause: err });
  } finally {
    if (payloads) {
      payloads.fill('');
      payloads.length = 0;
      payloads = null;
    }
  }

  let deliveryMethod: CarPdfDeliveryMethod = 'none';
  let deliveryStatus: CarPdfDeliveryStatus = 'none';
  let downloadInitiated = false;
  let savedToDevice = false;
  let savedDisplayName: string | undefined;
  let savedBytes: number | undefined;
  let shareCompleted = false;
  let activityType: string | undefined;

  if (download) {
    const mode = options.deliveryMode ?? 'auto';
    const isAndroidNative = options.platformOverride
      ? options.platformOverride === 'android'
      : isCarNativePdfSaveMode();
    const isAnyNative = options.platformOverride
      ? options.platformOverride === 'native' || options.platformOverride === 'android'
      : isCarNativePdfShareMode();

    if (mode === 'save' || (mode === 'auto' && isAndroidNative)) {
      deliveryMethod = 'native_saf_save';
      const saved = await triggerCarPdfNativeSave(bytes, filename, options.nativeSaveDeps);
      deliveryStatus = saved.deliveryStatus;
      savedToDevice = saved.savedToDevice;
      savedDisplayName = saved.savedDisplayName;
      savedBytes = saved.savedBytes;
    } else if (mode === 'share' || (mode === 'auto' && isAnyNative)) {
      deliveryMethod = 'native_share';
      const handoff = await triggerCarPdfNativeShare(bytes, filename, options.nativeShareDeps);
      deliveryStatus = handoff.deliveryStatus;
      shareCompleted = handoff.shareCompleted;
      activityType = handoff.activityType;
    } else {
      deliveryMethod = 'browser_download';
      downloadInitiated = triggerCarPdfBrowserDownload(bytes, filename);
      deliveryStatus = downloadInitiated ? 'download_initiated' : 'none';
    }
  }

  return {
    filename,
    pageCount: totalPages,
    cardCount: totalCards,
    bytes,
    pdfGenerated: true,
    downloadInitiated,
    savedToDevice,
    savedDisplayName,
    savedBytes,
    shareCompleted,
    deliveryMethod,
    deliveryStatus,
    activityType,
    layout: {
      pageWidthMm,
      pageHeightMm,
      cardSlotWidthMm,
      cardSlotHeightMm,
      imageWidthMm,
      imageHeightMm,
      qrBoxSizeMm,
      cardsPerPage,
    },
  };
}
