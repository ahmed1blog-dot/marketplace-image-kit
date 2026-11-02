import type { BoundingBox, FitMode, FitResult } from './types';

export interface FitOptions {
  srcWidth: number;
  srcHeight: number;
  targetWidth: number;
  targetHeight: number;
  mode: FitMode;
  fillRatio?: number;
  trimBox?: BoundingBox;
}

/**
 * Pure calculation of source & destination rectangles for drawing on canvas.
 * - `pad`: fits entire source inside target, centering it.
 * - `cover`: fills entire target, center-cropping source.
 * - `smart-pad`: takes trimmed bounding box of product and scales it so its longest dimension relative to target equals `fillRatio` (default 0.85), centered on canvas.
 */
export function calculateFit(options: FitOptions): FitResult {
  const srcWidth = Math.max(1, options.srcWidth);
  const srcHeight = Math.max(1, options.srcHeight);
  const targetWidth = Math.max(1, options.targetWidth);
  const targetHeight = Math.max(1, options.targetHeight);
  const mode = options.mode;

  if (mode === 'cover') {
    const srcRatio = srcWidth / srcHeight;
    const targetRatio = targetWidth / targetHeight;

    let sw = srcWidth;
    let sh = srcHeight;
    let sx = 0;
    let sy = 0;

    if (srcRatio > targetRatio) {
      sw = srcHeight * targetRatio;
      sx = (srcWidth - sw) / 2;
    } else if (srcRatio < targetRatio) {
      sh = srcWidth / targetRatio;
      sy = (srcHeight - sh) / 2;
    }

    return {
      sx: Math.round(sx * 100) / 100,
      sy: Math.round(sy * 100) / 100,
      sw: Math.round(sw * 100) / 100,
      sh: Math.round(sh * 100) / 100,
      dx: 0,
      dy: 0,
      dw: targetWidth,
      dh: targetHeight
    };
  }

  if (mode === 'smart-pad') {
    const fillRatio = Math.min(1, Math.max(0.1, options.fillRatio ?? 0.85));
    const box: BoundingBox = options.trimBox ?? {
      x: 0,
      y: 0,
      width: srcWidth,
      height: srcHeight
    };

    const sw = Math.max(1, Math.min(srcWidth - box.x, box.width));
    const sh = Math.max(1, Math.min(srcHeight - box.y, box.height));
    const sx = Math.max(0, Math.min(srcWidth - 1, box.x));
    const sy = Math.max(0, Math.min(srcHeight - 1, box.y));

    const maxDw = targetWidth * fillRatio;
    const maxDh = targetHeight * fillRatio;
    const scale = Math.min(maxDw / sw, maxDh / sh);

    const dw = sw * scale;
    const dh = sh * scale;
    const dx = (targetWidth - dw) / 2;
    const dy = (targetHeight - dh) / 2;

    return {
      sx: Math.round(sx * 100) / 100,
      sy: Math.round(sy * 100) / 100,
      sw: Math.round(sw * 100) / 100,
      sh: Math.round(sh * 100) / 100,
      dx: Math.round(dx * 100) / 100,
      dy: Math.round(dy * 100) / 100,
      dw: Math.round(dw * 100) / 100,
      dh: Math.round(dh * 100) / 100
    };
  }

  // Default: 'pad'
  const scale = Math.min(targetWidth / srcWidth, targetHeight / srcHeight);
  const dw = srcWidth * scale;
  const dh = srcHeight * scale;
  const dx = (targetWidth - dw) / 2;
  const dy = (targetHeight - dh) / 2;

  return {
    sx: 0,
    sy: 0,
    sw: srcWidth,
    sh: srcHeight,
    dx: Math.round(dx * 100) / 100,
    dy: Math.round(dy * 100) / 100,
    dw: Math.round(dw * 100) / 100,
    dh: Math.round(dh * 100) / 100
  };
}
