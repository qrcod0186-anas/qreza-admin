import QRCode from 'qrcode';
import qrezaCenterMarkAssetUrl from '@/src/assets/qreza_qr_center_mark.png';

/** Highest standard QR error correction level (~30% recovery) for safe centered logo placement. */
export const QREZA_QR_ERROR_CORRECTION = 'H' as const;

/** Standard ISO/IEC 18004 quiet zone width in modules around the QR matrix. */
export const QREZA_QR_QUIET_ZONE = 4;

/** Extra outer frame margin (outside the quiet zone) reserved for subtle gold corner/frame accents. */
export const QREZA_QR_FRAME_PAD = 1.5;

/** Official unmodified center logo image dimensions (src/assets/qreza_qr_center_mark.png). */
export const QREZA_CENTER_MARK_WIDTH_PX = 862;
export const QREZA_CENTER_MARK_HEIGHT_PX = 737;
export const QREZA_CENTER_MARK_ASPECT =
  QREZA_CENTER_MARK_WIDTH_PX / QREZA_CENTER_MARK_HEIGHT_PX;

export const QREZA_CENTER_MARK_URL = qrezaCenterMarkAssetUrl;

/** Unified QREZA QR palette (high-contrast navy modules on pure white + subtle gold outer accents). */
export const QREZA_QR_COLORS = {
  navyHex: '#0B1F3A',
  navyRgb: [11, 31, 58] as readonly [number, number, number],
  goldHex: '#C9A227',
  goldRgb: [201, 162, 39] as readonly [number, number, number],
  whiteHex: '#FFFFFF',
  whiteRgb: [255, 255, 255] as readonly [number, number, number],
} as const;

export interface QrezaModuleRect {
  /** Inclusive 0-based matrix column index. */
  startCol: number;
  /** Inclusive 0-based matrix column index. */
  endCol: number;
  /** Inclusive 0-based matrix row index. */
  startRow: number;
  /** Inclusive 0-based matrix row index. */
  endRow: number;
  cols: number;
  rows: number;
}

export interface QrezaUnitRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface QrezaQrRun {
  row: number;
  startCol: number;
  length: number;
}

export interface QrezaQrDesign {
  moduleCount: number;
  version: number;
  errorCorrectionLevel: typeof QREZA_QR_ERROR_CORRECTION;
  quietZone: number;
  framePad: number;
  /** Offset from canvas origin (0,0) to QR matrix origin (0,0), in module units. */
  matrixOffset: number;
  /** Total canvas size including quiet zone and outer frame margin, in module units. */
  totalUnits: number;
  /** Raw QR module bitmap (length = moduleCount * moduleCount). */
  data: Uint8Array;
  /** Pure-white center safe box snapped to integer module coordinates. */
  centerBox: QrezaModuleRect;
  /** Safe box rectangle in canvas unit coordinates (including matrixOffset). */
  centerBoxUnits: QrezaUnitRect;
  /** Aspect-preserved official QREZA logo placement inside centerBoxUnits (padded by pure white). */
  logoRectUnits: QrezaUnitRect;
  /** Fraction of total QR modules occluded by the center white safe box (always well below H-level budget). */
  occludedAreaRatio: number;
}

/**
 * Returns true if the given matrix cell belongs to any of the three 7x7 finder patterns
 * plus their mandatory 1-module white separators (8x8 corner zones).
 */
export function isFinderZoneCell(row: number, col: number, moduleCount: number): boolean {
  const inTop = row >= 0 && row <= 7;
  const inBottom = row >= moduleCount - 8 && row <= moduleCount - 1;
  const inLeft = col >= 0 && col <= 7;
  const inRight = col >= moduleCount - 8 && col <= moduleCount - 1;
  return (inTop && inLeft) || (inTop && inRight) || (inBottom && inLeft);
}

/**
 * Checks whether a module rectangle overlaps any of the three finder zones (+1 separator).
 */
export function doesRectOverlapFinderZones(rect: QrezaModuleRect, moduleCount: number): boolean {
  for (let row = rect.startRow; row <= rect.endRow; row += 1) {
    for (let col = rect.startCol; col <= rect.endCol; col += 1) {
      if (isFinderZoneCell(row, col, moduleCount)) {
        return true;
      }
    }
  }
  return false;
}

export function isCellInCenterBox(row: number, col: number, box: QrezaModuleRect): boolean {
  return (
    row >= box.startRow &&
    row <= box.endRow &&
    col >= box.startCol &&
    col <= box.endCol
  );
}

function toOddClamped(value: number, minOdd: number, maxOdd: number): number {
  const clampedMin = minOdd % 2 === 0 ? minOdd + 1 : minOdd;
  const clampedMax = maxOdd % 2 === 0 ? maxOdd - 1 : maxOdd;
  if (clampedMax <= clampedMin) {
    return clampedMax >= 1 ? clampedMax : 1;
  }
  let rounded = Math.round(value);
  if (rounded % 2 === 0) {
    rounded = rounded > value ? rounded - 1 : rounded + 1;
  }
  if (rounded < clampedMin) return clampedMin;
  if (rounded > clampedMax) return clampedMax;
  return rounded;
}

/**
 * Computes the centered white safe box and logo placement for a QR matrix of size `moduleCount`.
 * Guarantees zero overlap with any of the three 8x8 finder+separator zones while staying well below
 * error correction level H's ~30% recovery budget.
 */
function computeCenterSafeArea(moduleCount: number): {
  centerBox: QrezaModuleRect;
  logoPadUnits: number;
} {
  // Inner gap between the top/left and right/bottom 8x8 finder+separator zones is moduleCount - 16.
  const clearSpan = Math.max(1, moduleCount - 16);
  // Keep an extra 1-module visual buffer whenever the matrix is large enough (N >= 25).
  const maxSafeCols = moduleCount >= 25 ? Math.max(5, clearSpan - 2) : clearSpan;
  const maxSafeRows = maxSafeCols;

  // Target ~27% width, scaled to keep total occluded area ~5%–8% (well below H-level's ~30% limit).
  const targetCols = moduleCount * 0.27;
  const desiredCols = toOddClamped(targetCols, 5, Math.min(maxSafeCols, 13));

  const logoPadUnits = moduleCount >= 29 ? 0.55 : 0.4;
  const innerLogoWidth = Math.max(1, desiredCols - logoPadUnits * 2);
  const targetRows = innerLogoWidth / QREZA_CENTER_MARK_ASPECT + logoPadUnits * 2;
  let desiredRows = toOddClamped(targetRows, 5, Math.min(maxSafeRows, desiredCols));

  // Enforce overall occluded area ceiling <= 10.5% of matrix area.
  const maxAreaRatio = 0.105;
  let boxCols = desiredCols;
  let boxRows = desiredRows;
  while (
    (boxCols * boxRows) / (moduleCount * moduleCount) > maxAreaRatio &&
    (boxCols > 5 || boxRows > 5)
  ) {
    if (boxCols >= boxRows && boxCols > 5) {
      boxCols -= 2;
    } else if (boxRows > 5) {
      boxRows -= 2;
    } else {
      break;
    }
  }

  const startCol = Math.floor((moduleCount - boxCols) / 2);
  const startRow = Math.floor((moduleCount - boxRows) / 2);

  return {
    centerBox: {
      startCol,
      endCol: startCol + boxCols - 1,
      startRow,
      endRow: startRow + boxRows - 1,
      cols: boxCols,
      rows: boxRows,
    },
    logoPadUnits,
  };
}

/**
 * Generates the unified QREZA QR design specification for a given payload string.
 * Encodes the exact trimmed payload without modifying tokens/URLs or generating new codes.
 * Returns null if the payload is empty or cannot be encoded.
 */
export function buildQrezaQrDesign(payload: string): QrezaQrDesign | null {
  const trimmed = payload.trim();
  if (!trimmed) return null;

  try {
    const qr = QRCode.create(trimmed, { errorCorrectionLevel: QREZA_QR_ERROR_CORRECTION });
    const moduleCount = qr.modules.size;
    const quietZone = QREZA_QR_QUIET_ZONE;
    const framePad = QREZA_QR_FRAME_PAD;
    const matrixOffset = quietZone + framePad;
    const totalUnits = moduleCount + matrixOffset * 2;

    const { centerBox, logoPadUnits } = computeCenterSafeArea(moduleCount);

    const centerBoxUnits: QrezaUnitRect = {
      x: matrixOffset + centerBox.startCol,
      y: matrixOffset + centerBox.startRow,
      width: centerBox.cols,
      height: centerBox.rows,
    };

    const availW = Math.max(1, centerBoxUnits.width - logoPadUnits * 2);
    const availH = Math.max(1, centerBoxUnits.height - logoPadUnits * 2);

    let logoW = availW;
    let logoH = logoW / QREZA_CENTER_MARK_ASPECT;
    if (logoH > availH) {
      logoH = availH;
      logoW = logoH * QREZA_CENTER_MARK_ASPECT;
    }

    const logoRectUnits: QrezaUnitRect = {
      x: centerBoxUnits.x + (centerBoxUnits.width - logoW) / 2,
      y: centerBoxUnits.y + (centerBoxUnits.height - logoH) / 2,
      width: logoW,
      height: logoH,
    };

    const occludedAreaRatio = (centerBox.cols * centerBox.rows) / (moduleCount * moduleCount);

    return {
      moduleCount,
      version: qr.version,
      errorCorrectionLevel: QREZA_QR_ERROR_CORRECTION,
      quietZone,
      framePad,
      matrixOffset,
      totalUnits,
      data: new Uint8Array(qr.modules.data),
      centerBox,
      centerBoxUnits,
      logoRectUnits,
      occludedAreaRatio,
    };
  } catch {
    return null;
  }
}

/**
 * Computes horizontal run-length merged dark modules excluding the centered white safe box.
 * Shared by both SVG rendering and PDF vector rendering so every card is identical.
 */
export function getQrezaQrHorizontalRuns(design: QrezaQrDesign): QrezaQrRun[] {
  const { moduleCount, data, centerBox } = design;
  const runs: QrezaQrRun[] = [];

  for (let row = 0; row < moduleCount; row += 1) {
    let col = 0;
    while (col < moduleCount) {
      const isDark =
        Boolean(data[row * moduleCount + col]) && !isCellInCenterBox(row, col, centerBox);
      if (isDark) {
        const startCol = col;
        while (
          col < moduleCount &&
          Boolean(data[row * moduleCount + col]) &&
          !isCellInCenterBox(row, col, centerBox)
        ) {
          col += 1;
        }
        runs.push({ row, startCol, length: col - startCol });
      } else {
        col += 1;
      }
    }
  }

  return runs;
}

/**
 * Generates an SVG path string of all dark modules (excluding center safe box) in canvas unit space.
 */
export function buildQrezaQrSvgPath(design: QrezaQrDesign): string {
  const runs = getQrezaQrHorizontalRuns(design);
  const offset = design.matrixOffset;
  const commands: string[] = new Array(runs.length);
  for (let i = 0; i < runs.length; i += 1) {
    const run = runs[i];
    commands[i] = `M${run.startCol + offset},${run.row + offset}h${run.length}v1h-${run.length}z`;
  }
  return commands.join('');
}

let cachedCenterMarkDataUrlPromise: Promise<string> | null = null;

/**
 * Loads the official unmodified `src/assets/qreza_qr_center_mark.png` as a raw base64 PNG data URL
 * in the browser so jsPDF embeds the exact original PNG bytes and alpha channel once per document.
 * Never alters or redraws the image and never writes to localStorage/sessionStorage.
 */
export async function loadQrezaCenterMarkDataUrl(): Promise<string> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    throw new Error('Official QREZA center logo asset loader requires a browser environment.');
  }

  if (!cachedCenterMarkDataUrlPromise) {
    cachedCenterMarkDataUrlPromise = (async () => {
      const response = await fetch(QREZA_CENTER_MARK_URL);
      if (!response.ok) {
        throw new Error('Failed to load official QREZA center logo asset.');
      }
      const blob = await response.blob();
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string' && reader.result.startsWith('data:image/png')) {
            resolve(reader.result);
          } else {
            reject(new Error('Official QREZA center logo asset is not a valid PNG.'));
          }
        };
        reader.onerror = () => {
          reject(new Error('Failed to read official QREZA center logo asset.'));
        };
        reader.readAsDataURL(blob);
      });
    })().catch((err) => {
      // Allow retrying on subsequent PDF export attempts after transient failure.
      cachedCenterMarkDataUrlPromise = null;
      throw err;
    });
  }

  return cachedCenterMarkDataUrlPromise;
}

/**
 * Computes corner bracket geometry (in canvas unit coordinates) strictly outside the quiet zone.
 */
export function getQrezaCornerBrackets(design: QrezaQrDesign): Array<{
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  x3: number;
  y3: number;
}> {
  const inset = 0.55;
  const max = design.totalUnits - inset;
  const arm = Math.max(2.6, Math.min(4.6, design.totalUnits * 0.085));

  return [
    // Top-left
    { x1: inset, y1: inset + arm, x2: inset, y2: inset, x3: inset + arm, y3: inset },
    // Top-right
    { x1: max - arm, y1: inset, x2: max, y2: inset, x3: max, y3: inset + arm },
    // Bottom-right
    { x1: max, y1: max - arm, x2: max, y2: max, x3: max - arm, y3: max },
    // Bottom-left
    { x1: inset + arm, y1: max, x2: inset, y2: max, x3: inset, y3: max - arm },
  ];
}
