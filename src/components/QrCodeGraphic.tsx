import { useMemo } from 'react';
import QRCode from 'qrcode';

interface QrCodeGraphicProps {
  /** Ephemeral URL or token encoded inside QR modules. Never rendered as text or DOM attribute. */
  payload: string;
  /** Safe card serial number for accessible label only. */
  serialNumber: string;
  size?: number;
  className?: string;
}

/**
 * Synchronous pure-vector QR code SVG renderer using qrcode's matrix generator.
 * Keeps sensitive QR payloads strictly in memory and inside visual QR modules only.
 */
export function QrCodeGraphic({
  payload,
  serialNumber,
  size = 128,
  className,
}: QrCodeGraphicProps) {
  const svgData = useMemo(() => {
    const trimmed = payload.trim();
    if (!trimmed) return null;

    try {
      const qr = QRCode.create(trimmed, { errorCorrectionLevel: 'M' });
      const count = qr.modules.size;
      const data = qr.modules.data;
      const quietZone = 2;
      const total = count + quietZone * 2;

      const commands: string[] = [];
      for (let row = 0; row < count; row += 1) {
        for (let col = 0; col < count; col += 1) {
          if (data[row * count + col]) {
            commands.push(`M${col + quietZone},${row + quietZone}h1v1h-1z`);
          }
        }
      }

      return {
        viewBox: `0 0 ${total} ${total}`,
        path: commands.join(''),
      };
    } catch {
      return null;
    }
  }, [payload]);

  if (!svgData) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex items-center justify-center rounded border border-dashed border-slate-300 bg-slate-50 text-[10px] text-slate-400"
      >
        QR
      </div>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={svgData.viewBox}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`QR ${serialNumber}`}
      className={className}
    >
      <rect width="100%" height="100%" fill="#ffffff" />
      <path d={svgData.path} fill="#0f172a" />
    </svg>
  );
}
