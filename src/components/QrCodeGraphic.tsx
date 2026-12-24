import { useMemo } from 'react';
import {
  buildQrezaQrDesign,
  buildQrezaQrSvgPath,
  getQrezaCornerBrackets,
  QREZA_CENTER_MARK_URL,
  QREZA_QR_COLORS,
} from '@/src/utils/qrezaQr';

interface QrCodeGraphicProps {
  /** Ephemeral URL or token encoded inside QR modules. Never rendered as text or DOM attribute. */
  payload: string;
  /** Safe card serial number for accessible label only. */
  serialNumber: string;
  size?: number;
  className?: string;
}

/**
 * Unified pure-vector QREZA QR renderer used across preview and print views for all card types.
 * Uses error correction level H, 4-module quiet zone, dark navy modules, subtle gold outer corner
 * and frame accents strictly outside the quiet zone, and the official QREZA center mark on white.
 */
export function QrCodeGraphic({
  payload,
  serialNumber,
  size = 128,
  className,
}: QrCodeGraphicProps) {
  const rendered = useMemo(() => {
    const design = buildQrezaQrDesign(payload);
    if (!design) return null;

    return {
      design,
      path: buildQrezaQrSvgPath(design),
      brackets: getQrezaCornerBrackets(design),
    };
  }, [payload]);

  if (!rendered) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex items-center justify-center rounded border border-dashed border-slate-300 bg-white text-[10px] text-slate-400"
      >
        QR
      </div>
    );
  }

  const { design, path, brackets } = rendered;
  const { totalUnits, centerBoxUnits, logoRectUnits } = design;
  const frameInset = 0.55;
  const frameSpan = totalUnits - frameInset * 2;
  const frameCornerRadius = 1.4;
  const safeBoxRadius = Math.min(0.85, Math.min(centerBoxUnits.width, centerBoxUnits.height) * 0.14);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${totalUnits} ${totalUnits}`}
      role="img"
      aria-label={`QR ${serialNumber}`}
      className={className}
    >
      {/* Pure white card/QR surface including full 4-module quiet zone */}
      <rect width={totalUnits} height={totalUnits} fill={QREZA_QR_COLORS.whiteHex} />

      {/* Subtle gold outer frame hairline (strictly outside quiet zone) */}
      <rect
        x={frameInset}
        y={frameInset}
        width={frameSpan}
        height={frameSpan}
        rx={frameCornerRadius}
        ry={frameCornerRadius}
        fill="none"
        stroke={QREZA_QR_COLORS.goldHex}
        strokeWidth={0.22}
        strokeOpacity={0.42}
      />

      {/* Subtle gold corner accents (strictly outside quiet zone) */}
      <g
        fill="none"
        stroke={QREZA_QR_COLORS.goldHex}
        strokeWidth={0.42}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {brackets.map((b, idx) => (
          <path key={idx} d={`M${b.x1},${b.y1}L${b.x2},${b.y2}L${b.x3},${b.y3}`} />
        ))}
      </g>

      {/* Dark navy QR modules (all 3 finder patterns remain 100% crisp navy on pure white) */}
      <path d={path} fill={QREZA_QR_COLORS.navyHex} shapeRendering="crispEdges" />

      {/* Pure white safe area around the centered official QREZA mark */}
      <rect
        x={centerBoxUnits.x}
        y={centerBoxUnits.y}
        width={centerBoxUnits.width}
        height={centerBoxUnits.height}
        rx={safeBoxRadius}
        ry={safeBoxRadius}
        fill={QREZA_QR_COLORS.whiteHex}
      />

      {/* Official unmodified QREZA golden center mark (no text beneath it inside QR center) */}
      <image
        href={QREZA_CENTER_MARK_URL}
        x={logoRectUnits.x}
        y={logoRectUnits.y}
        width={logoRectUnits.width}
        height={logoRectUnits.height}
        preserveAspectRatio="xMidYMid meet"
      />
    </svg>
  );
}
