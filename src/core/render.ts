import { calculateFit } from './fit';
import { cleanBackgroundPixels, computeAutoTrim } from './trim';
import { encodeWithMaxBytes, type EncodeResult } from './encode';
import type { FitMode, OutputFormat } from './types';

export interface RenderOptions {
  targetWidth: number;
  targetHeight: number;
  fit: FitMode;
  fillRatio: number;
  background: string; // Hex color like '#FFFFFF' or 'transparent'
  format: OutputFormat;
  quality: number;
  maxBytes: number | null;
  trimThreshold: number;
}

export interface RenderOutput extends EncodeResult {
  previewBlob: Blob;
  width: number;
  height: number;
}

/**
 * Computes step-down dimensions when downscaling by more than half (each step x0.5)
 * to avoid aliasing / blurriness.
 */
export function computeStepDownDimensions(
  srcW: number,
  srcH: number,
  destW: number,
  destH: number
): Array<{ width: number; height: number }> {
  const steps: Array<{ width: number; height: number }> = [];
  let curW = Math.round(srcW);
  let curH = Math.round(srcH);

  while (curW * 0.5 > destW && curH * 0.5 > destH) {
    curW = Math.max(destW, Math.round(curW * 0.5));
    curH = Math.max(destH, Math.round(curH * 0.5));
    steps.push({ width: curW, height: curH });
  }

  return steps;
}

/**
 * Renders an ImageBitmap onto an OffscreenCanvas using multi-step downscaling,
 * fills background (forcing opaque white if JPG + transparent chosen),
 * encodes output respecting `maxBytes`, and generates a lightweight 400px thumbnail Blob for UI preview.
 */
export async function renderPresetImage(
  bitmap: ImageBitmap,
  options: RenderOptions
): Promise<RenderOutput> {
  const trim =
    options.fit === 'smart-pad'
      ? computeAutoTrim(bitmap, options.trimThreshold)
      : undefined;

  let fitRect = calculateFit({
    srcWidth: bitmap.width,
    srcHeight: bitmap.height,
    targetWidth: options.targetWidth,
    targetHeight: options.targetHeight,
    mode: options.fit,
    fillRatio: options.fillRatio,
    trimBox: trim?.box
  });

  const canvas = new OffscreenCanvas(options.targetWidth, options.targetHeight);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D context on OffscreenCanvas');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Background handling: JPG does not support transparency, fallback to #FFFFFF
  const wantsTransparent =
    options.background === 'transparent' && options.format !== 'jpg';
  const fill = options.background === 'transparent' ? '#FFFFFF' : options.background;

  if (!wantsTransparent) {
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, options.targetWidth, options.targetHeight);
  } else {
    ctx.clearRect(0, 0, options.targetWidth, options.targetHeight);
  }

  // Smart Pad on an opaque backdrop: turn the photo's own (often grey, uneven) background into
  // the target colour inside the crop, so the product sits on a seamless backdrop.
  let source: CanvasImageSource = bitmap;
  const target = /^#[0-9a-f]{6}$/i.test(fill)
    ? ([1, 3, 5].map((i) => parseInt(fill.slice(i, i + 2), 16)) as [number, number, number])
    : null;
  if (trim?.model && !wantsTransparent && target) {
    const cw = Math.max(1, Math.round(fitRect.sw));
    const ch = Math.max(1, Math.round(fitRect.sh));
    const crop = new OffscreenCanvas(cw, ch);
    const cctx = crop.getContext('2d', { willReadFrequently: true })!;
    cctx.drawImage(bitmap, fitRect.sx, fitRect.sy, fitRect.sw, fitRect.sh, 0, 0, cw, ch);
    const img = cctx.getImageData(0, 0, cw, ch);
    const { sx, sy } = fitRect;
    const k = trim.sampleScale;
    cleanBackgroundPixels(img.data, cw, ch, trim.model, (x, y) => [(sx + x) * k, (sy + y) * k], target, trim.threshold);
    cctx.putImageData(img, 0, 0);
    source = crop;
    fitRect = { ...fitRect, sx: 0, sy: 0, sw: cw, sh: ch };
  }

  // Multi-step downscaling if source region is >2x larger than destination
  const steps = computeStepDownDimensions(
    fitRect.sw,
    fitRect.sh,
    fitRect.dw,
    fitRect.dh
  );

  if (steps.length === 0) {
    ctx.drawImage(
      source,
      fitRect.sx,
      fitRect.sy,
      fitRect.sw,
      fitRect.sh,
      fitRect.dx,
      fitRect.dy,
      fitRect.dw,
      fitRect.dh
    );
  } else {
    let prevCanvas = new OffscreenCanvas(steps[0].width, steps[0].height);
    let prevCtx = prevCanvas.getContext('2d')!;
    prevCtx.imageSmoothingEnabled = true;
    prevCtx.imageSmoothingQuality = 'high';
    prevCtx.drawImage(
      source,
      fitRect.sx,
      fitRect.sy,
      fitRect.sw,
      fitRect.sh,
      0,
      0,
      steps[0].width,
      steps[0].height
    );

    for (let i = 1; i < steps.length; i++) {
      const nextStep = steps[i];
      const nextCanvas = new OffscreenCanvas(nextStep.width, nextStep.height);
      const nextCtx = nextCanvas.getContext('2d')!;
      nextCtx.imageSmoothingEnabled = true;
      nextCtx.imageSmoothingQuality = 'high';
      nextCtx.drawImage(
        prevCanvas,
        0,
        0,
        prevCanvas.width,
        prevCanvas.height,
        0,
        0,
        nextStep.width,
        nextStep.height
      );
      prevCanvas = nextCanvas;
    }

    ctx.drawImage(
      prevCanvas,
      0,
      0,
      prevCanvas.width,
      prevCanvas.height,
      fitRect.dx,
      fitRect.dy,
      fitRect.dw,
      fitRect.dh
    );
  }

  const encoded = await encodeWithMaxBytes(
    (mimeType, quality) => canvas.convertToBlob({ type: mimeType, quality }),
    {
      format: options.format,
      initialQuality: options.quality,
      minQuality: 0.7,
      maxBytes: options.maxBytes
    }
  );

  // Create lightweight preview thumbnail (max 400px width) to save memory in UI
  const thumbW = Math.min(400, options.targetWidth);
  const thumbH = Math.max(
    1,
    Math.round((options.targetHeight * thumbW) / options.targetWidth)
  );
  const thumbCanvas = new OffscreenCanvas(thumbW, thumbH);
  const thumbCtx = thumbCanvas.getContext('2d')!;
  thumbCtx.imageSmoothingEnabled = true;
  thumbCtx.imageSmoothingQuality = 'high';
  thumbCtx.drawImage(canvas, 0, 0, thumbW, thumbH);
  const previewBlob = await thumbCanvas.convertToBlob({
    type: wantsTransparent ? 'image/png' : 'image/webp',
    quality: 0.8
  });

  return {
    ...encoded,
    previewBlob,
    width: options.targetWidth,
    height: options.targetHeight
  };
}
