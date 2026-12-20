import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { AutoCreateBatchResult } from '@/src/types';

export interface PersonalBatchValidationResult {
  valid: boolean;
  countMismatch: boolean;
  emptyBatch: boolean;
  missingSerialCount: number;
  invalidQrCount: number;
  /** Ephemeral validated QR payloads aligned with batch.cards indices. Never log or persist. */
  payloads: string[];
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

export interface GeneratePersonalCardsPdfOptions {
  batch: AutoCreateBatchResult;
  serviceName: string;
  language: 'ar' | 'en';
  onProgress?: (progress: PdfGenerationProgress) => void;
  /** Defaults to true in browser. Set false in automated tests to inspect buffer without DOM download. */
  download?: boolean;
  /** Optional text-to-image renderer hook (used by browser canvas by default, or injected in tests). */
  renderTextImage?: TextImageRenderer;
}

export interface GeneratePersonalCardsPdfResult {
  filename: string;
  pageCount: number;
  cardCount: number;
  bytes: ArrayBuffer;
}

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const MM_TO_PX = 3.7795275591; // 96 DPI base; scaled up by canvasScale for crisp print output.
const CANVAS_SCALE = 4;

export function isPersonalServiceCode(code?: string | null): boolean {
  return (code ?? '').trim().toLowerCase() === 'personal';
}

export function sanitizePdfFilename(batchCode: string): string {
  const cleaned = batchCode
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return `QREZA-Personal-Cards-${cleaned || 'BATCH'}.pdf`;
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
 * Validates that a Personal Card batch returned complete card data and usable QR payloads.
 * Strictly avoids leaking raw qr_token or public_url values in any returned field.
 */
export function validatePersonalBatchForExport(
  batch: AutoCreateBatchResult,
): PersonalBatchValidationResult {
  const expectedCount = Number.isInteger(batch.createdCount) ? batch.createdCount : 0;
  const actualCount = batch.cards.length;
  const emptyBatch = expectedCount <= 0 || actualCount === 0;
  const countMismatch = expectedCount <= 0 || actualCount !== expectedCount;

  let missingSerialCount = 0;
  let invalidQrCount = 0;
  const payloads: string[] = [];

  for (let i = 0; i < batch.cards.length; i += 1) {
    const card = batch.cards[i];
    const serial = (card.serialNumber ?? '').trim();
    if (!serial) {
      missingSerialCount += 1;
    }

    const publicUrl = (card.publicUrl ?? '').trim();
    const qrToken = (card.qrToken ?? '').trim();

    if (publicUrl) {
      if (isValidHttpUrl(publicUrl)) {
        payloads.push(publicUrl);
      } else {
        invalidQrCount += 1;
        payloads.push('');
      }
    } else if (qrToken) {
      payloads.push(qrToken);
    } else {
      invalidQrCount += 1;
      payloads.push('');
    }
  }

  return {
    valid: !emptyBatch && !countMismatch && missingSerialCount === 0 && invalidQrCount === 0,
    countMismatch,
    emptyBatch,
    missingSerialCount,
    invalidQrCount,
    payloads,
  };
}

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

function drawQrVector(
  doc: jsPDF,
  payload: string,
  x: number,
  y: number,
  boxSizeMm: number,
): void {
  const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
  const moduleCount = qr.modules.size;
  const quietZone = 3;
  const totalModules = moduleCount + quietZone * 2;
  const modSize = boxSizeMm / totalModules;

  // Ensure crisp pure-white QR background with full quiet zone.
  doc.setFillColor(255, 255, 255);
  doc.rect(x, y, boxSizeMm, boxSizeMm, 'F');

  doc.setFillColor(15, 23, 42); // Deep high-contrast slate/black for reliable phone scanning.
  const data = qr.modules.data;

  // Horizontal run-length merge dramatically reduces PDF vector count & size without altering pixels.
  for (let row = 0; row < moduleCount; row += 1) {
    let col = 0;
    while (col < moduleCount) {
      if (data[row * moduleCount + col]) {
        const startCol = col;
        while (col < moduleCount && data[row * moduleCount + col]) {
          col += 1;
        }
        const runLen = col - startCol;
        doc.rect(
          x + (startCol + quietZone) * modSize,
          y + (row + quietZone) * modSize,
          runLen * modSize,
          modSize + 0.008, // Tiny overlap prevents hairline anti-alias gaps in PDF viewers.
          'F',
        );
      } else {
        col += 1;
      }
    }
  }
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
    colorRgb?: [number, number, number];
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
      color: options.colorHex ?? '#1e293b',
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

  const [r, g, b] = options.colorRgb ?? [15, 23, 42];
  doc.setFont(options.fontFamily ?? 'helvetica', options.fontWeight === '400' ? 'normal' : 'bold');
  doc.setFontSize(options.fontSizePt);
  doc.setTextColor(r, g, b);
  doc.text(text, centerX, centerY, {
    align: 'center',
    baseline: 'middle',
    maxWidth: options.maxWidthMm,
  });
}

function triggerBrowserDownload(bytes: ArrayBuffer, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('Browser download API is unavailable in the current environment.');
  }
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  // Delay revocation slightly so mobile browsers complete handing off the download.
  window.setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
  }, 1500);
}

/**
 * Generates an A4 print-ready PDF containing all Personal Cards in a batch (3x3 = 9 cards per page).
 * Vector QR codes are encoded directly from validated server-returned public_url (fallback: qr_token).
 * Raw tokens and URLs are NEVER rendered as copyable text, metadata, or annotations inside the PDF.
 */
export async function generatePersonalCardsPdf(
  options: GeneratePersonalCardsPdfOptions,
): Promise<GeneratePersonalCardsPdfResult> {
  const { batch, serviceName, language, onProgress, download = true } = options;
  const validation = validatePersonalBatchForExport(batch);

  if (!validation.valid) {
    if (validation.countMismatch || validation.emptyBatch) {
      throw new Error(
        `Batch card count mismatch: expected ${batch.createdCount}, received ${batch.cards.length}.`,
      );
    }
    throw new Error('Batch contains missing serial numbers or invalid QR payloads.');
  }

  const filename = sanitizePdfFilename(batch.batchCode);
  const totalCards = batch.cards.length;
  const safeServiceLabel =
    serviceName.trim() || (language === 'ar' ? 'الكارت الشخصي' : 'Personal Card');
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
  doc.setProperties({
    title: `QREZA Personal Cards - ${safeBatchCode}`,
    subject: 'QREZA Personal Card QR Print Sheet',
    creator: 'QREZA Admin',
  });

  const drawPageChrome = (pageIndex: number) => {
    // Pure white page background
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageWidth, pageHeight, 'F');

    // Subtle header bar with thin royal gold hairline
    const headerTitle =
      language === 'ar' ? 'بطاقات QREZA الشخصية' : 'QREZA Personal Cards';

    if (ARABIC_CHAR_RE.test(headerTitle)) {
      const headerImg = renderTextImage(headerTitle, {
        fontSizePt: 11.5,
        fontWeight: '700',
        color: '#0f172a',
        rtl: true,
        maxWidthMm: 95,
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
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(headerTitle, marginX, 10, { align: 'left', baseline: 'middle' });

      doc.setFont('courier', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(safeBatchCode, pageWidth - marginX, 10, { align: 'right', baseline: 'middle' });
    }

    // Gold hairline separator below header
    doc.setDrawColor(196, 158, 56);
    doc.setLineWidth(0.35);
    doc.line(marginX, 15.5, pageWidth - marginX, 15.5);

    // Footer separator
    const footerLineY = pageHeight - 11.5;
    doc.setDrawColor(218, 210, 188);
    doc.setLineWidth(0.25);
    doc.line(marginX, footerLineY, pageWidth - marginX, footerLineY);

    // Footer batch & total count (left) + page number (right)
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

  let payloads: string[] | null = validation.payloads;
  try {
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

      // Card container (white background, crisp hairline border, rounded corners — never split across pages)
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(209, 200, 173);
      doc.setLineWidth(0.3);
      doc.roundedRect(cardX, cardY, cardWidth, cardHeight, 2.2, 2.2, 'FD');

      // Subtle royal gold accent hairline across card top
      doc.setDrawColor(196, 158, 56);
      doc.setLineWidth(0.6);
      doc.line(cardX + 8, cardY + 2.6, cardX + cardWidth - 8, cardY + 2.6);

      // Large crisp vector QR graphic
      const qrBoxSize = 46;
      const qrX = cardX + (cardWidth - qrBoxSize) / 2;
      const qrY = cardY + 5.2;
      drawQrVector(doc, payloads[index], qrX, qrY, qrBoxSize);

      // Thin subtle divider below QR
      doc.setDrawColor(232, 226, 208);
      doc.setLineWidth(0.2);
      doc.line(cardX + 7, cardY + 53.2, cardX + cardWidth - 7, cardY + 53.2);

      // Strictly ONLY the 4 allowed lines below each QR: QREZA, Serial Number, Service Name, Batch Code.
      const card = batch.cards[index];
      drawCenteredTextLine(doc, 'QREZA', centerX, cardY + 57.6, {
        fontSizePt: 9.5,
        fontWeight: '700',
        fontFamily: 'helvetica',
        colorRgb: [15, 23, 42],
        maxWidthMm: cardWidth - 6,
        renderTextImage,
      });

      drawCenteredTextLine(doc, card.serialNumber.trim(), centerX, cardY + 64.2, {
        fontSizePt: 7.4,
        fontWeight: '700',
        fontFamily: 'courier',
        colorRgb: [15, 23, 42],
        maxWidthMm: cardWidth - 5,
        renderTextImage,
      });

      drawCenteredTextLine(doc, safeServiceLabel, centerX, cardY + 70.6, {
        fontSizePt: 8.5,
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

    const bytes = doc.output('arraybuffer');

    if (download) {
      triggerBrowserDownload(bytes, filename);
    }

    return {
      filename,
      pageCount: totalPages,
      cardCount: totalCards,
      bytes,
    };
  } finally {
    // Wipe ephemeral payload array from memory immediately after generation completes or fails.
    if (payloads) {
      payloads.fill('');
      payloads = null;
    }
  }
}
