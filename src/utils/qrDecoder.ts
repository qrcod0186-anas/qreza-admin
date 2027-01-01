import jsQR from 'jsqr';

export const DEFAULT_MAX_SCAN_DIMENSION = 720;

export function decodeImageDataWithJsQr(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): string | null {
  if (width <= 0 || height <= 0 || data.length < width * height * 4) {
    return null;
  }

  const decoded = jsQR(data, width, height, { inversionAttempts: 'attemptBoth' });
  const trimmed = decoded?.data?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

export function captureVideoFrameToCanvas(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  maxDimension: number = DEFAULT_MAX_SCAN_DIMENSION,
): { width: number; height: number } | null {
  if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return null;
  }

  const longestSide = Math.max(video.videoWidth, video.videoHeight);
  const scale = longestSide > maxDimension ? maxDimension / longestSide : 1;
  const targetWidth = Math.max(1, Math.round(video.videoWidth * scale));
  const targetHeight = Math.max(1, Math.round(video.videoHeight * scale));

  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }

  ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
  return { width: targetWidth, height: targetHeight };
}

export function decodeCanvasQr(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): string | null {
  const imageData = ctx.getImageData(0, 0, width, height);
  return decodeImageDataWithJsQr(imageData.data, width, height);
}
