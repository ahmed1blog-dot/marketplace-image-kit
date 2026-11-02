import type { BoundingBox } from './types';

type RGB = [number, number, number];

/** Background colour estimated at any pixel of the grid it was built from. */
export interface BackgroundModel {
  at(x: number, y: number): RGB;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s[s.length >> 1];
}

/** Median-smoothed RGB line along one image edge, so a stray pixel on the border does not skew the model. */
function edgeLine(data: Uint8ClampedArray, count: number, pixelAt: (i: number) => number): RGB[] {
  const raw = Array.from({ length: count }, (_, i) => {
    const idx = pixelAt(i) * 4;
    return [data[idx], data[idx + 1], data[idx + 2]] as RGB;
  });
  const r = 3;
  return raw.map((_, i) => {
    const win = raw.slice(Math.max(0, i - r), Math.min(count, i + r + 1));
    return [0, 1, 2].map((c) => median(win.map((p) => p[c]))) as RGB;
  });
}

/** Rows/columns skipped at each edge: real photos often have a darker or brighter rim (lens vignetting, JPEG edges). */
export function edgeInset(width: number, height: number): number {
  return Math.round(Math.min(width, height) * 0.04);
}

function residual(data: Uint8ClampedArray, idx: number, bg: RGB): number {
  return Math.max(Math.abs(data[idx] - bg[0]), Math.abs(data[idx + 1] - bg[1]), Math.abs(data[idx + 2] - bg[2]));
}

/**
 * Effective threshold: at least the user's value, raised to 3× the median background residual
 * so paper texture and sensor noise are not mistaken for product.
 */
export function adaptiveThreshold(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  model: BackgroundModel,
  threshold: number
): number {
  const samples: number[] = [];
  const step = Math.max(1, Math.floor((width * height) / 20000));
  for (let i = 0; i < width * height; i += step) {
    samples.push(residual(data, i * 4, model.at(i % width, Math.floor(i / width))));
  }
  return Math.max(threshold, 3 * median(samples));
}

/**
 * Models the background from the four image edges (Coons patch), so lighting gradients and
 * vignetting in real phone photos are treated as background instead of product.
 */
export function buildBackgroundModel(data: Uint8ClampedArray, width: number, height: number): BackgroundModel {
  const k = edgeInset(width, height);
  const top = edgeLine(data, width, (x) => k * width + x);
  const bottom = edgeLine(data, width, (x) => (height - 1 - k) * width + x);
  const left = edgeLine(data, height, (y) => y * width + k);
  const right = edgeLine(data, height, (y) => y * width + width - 1 - k);
  const [c00, c10, c01, c11] = [top[0], top[width - 1], bottom[0], bottom[width - 1]];
  const uDen = Math.max(1, width - 1);
  const vDen = Math.max(1, height - 1);

  return {
    at(x, y) {
      const xi = Math.min(width - 1, Math.max(0, Math.round(x)));
      const yi = Math.min(height - 1, Math.max(0, Math.round(y)));
      const u = xi / uDen;
      const v = yi / vDen;
      return [0, 1, 2].map(
        (c) =>
          (1 - v) * top[xi][c] + v * bottom[xi][c] + (1 - u) * left[yi][c] + u * right[yi][c] -
          ((1 - u) * (1 - v) * c00[c] + u * (1 - v) * c10[c] + (1 - u) * v * c01[c] + u * v * c11[c])
      ) as RGB;
    }
  };
}

/**
 * Pure bounding-box detection from RGBA pixel buffer.
 * Opaque images: compares each pixel against the edge-based background model (max channel distance > threshold).
 * Transparent images: any pixel with alpha above threshold is product.
 * Rows/columns holding only isolated noise pixels are ignored.
 */
export function detectTrimBoundsFromPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 12
): BoundingBox {
  if (width <= 0 || height <= 0 || data.length < width * height * 4) {
    return { x: 0, y: 0, width: Math.max(1, width), height: Math.max(1, height) };
  }

  const model = data[3] <= threshold ? null : buildBackgroundModel(data, width, height);
  const limit = model ? adaptiveThreshold(data, width, height, model, threshold) : threshold;
  const rim = model ? edgeInset(width, height) : 0;
  const rowCount = new Uint32Array(height);
  const colCount = new Uint32Array(width);

  for (let y = rim; y < height - rim; y++) {
    for (let x = rim; x < width - rim; x++) {
      const idx = (y * width + x) * 4;
      const a = data[idx + 3];
      let isForeground: boolean;
      if (!model) {
        // Corner is transparent: any non-transparent pixel is foreground
        isForeground = a > threshold;
      } else if (a <= threshold) {
        // Transparent pixel when corner is opaque counts as different
        isForeground = true;
      } else {
        isForeground = residual(data, idx, model.at(x, y)) > limit;
      }
      if (isForeground) {
        rowCount[y]++;
        colCount[x]++;
      }
    }
  }

  // A row/column only counts when enough of it is product, so scattered noise pixels and
  // backdrop folds (much sparser than the product itself) are ignored
  const peak = (counts: Uint32Array) => counts.reduce((m, n) => Math.max(m, n), 0);
  const rowMin = Math.max(1, Math.round(width * 0.015), Math.round(peak(rowCount) * 0.08));
  const colMin = Math.max(1, Math.round(height * 0.015), Math.round(peak(colCount) * 0.08));
  const first = (counts: Uint32Array, min: number) => counts.findIndex((n) => n >= min);
  const last = (counts: Uint32Array, min: number) =>
    counts.length - 1 - [...counts].reverse().findIndex((n) => n >= min);
  let minX = first(colCount, colMin);
  let minY = first(rowCount, rowMin);

  // If image is completely uniform, return full dimensions
  if (minX < 0 || minY < 0) {
    return { x: 0, y: 0, width, height };
  }

  let maxX = last(colCount, colMin);
  let maxY = last(rowCount, rowMin);
  // Product touching the skipped rim reaches the real edge
  if (minX <= rim) minX = 0;
  if (minY <= rim) minY = 0;
  if (maxX >= width - 1 - rim) maxX = width - 1;
  if (maxY >= height - 1 - rim) maxY = height - 1;
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

/**
 * Flat-field background cleanup on an RGBA buffer: pixels close to the modelled background are
 * divided by it and multiplied by the target colour (so the backdrop becomes exactly the target),
 * product pixels stay untouched, and soft shadows blend in between.
 * `toModel` maps buffer coordinates to the model's grid.
 */
export function cleanBackgroundPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  model: BackgroundModel,
  toModel: (x: number, y: number) => [number, number],
  target: RGB,
  threshold = 12
): void {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const [mx, my] = toModel(x, y);
      const bg = model.at(mx, my);
      const d = residual(data, idx, bg);
      const t = Math.min(1, Math.max(0, (d - threshold) / (2 * threshold)));
      if (t >= 1) continue;
      for (let c = 0; c < 3; c++) {
        const flat = (data[idx + c] * target[c]) / Math.max(1, bg[c]);
        data[idx + c] = flat * (1 - t) + data[idx + c] * t;
      }
    }
  }
}

/**
 * Scales a bounding box computed on a temporary downscaled canvas (e.g. max 512px wide)
 * back to the original image dimensions.
 */
export function scaleBoundingBox(
  box: BoundingBox,
  sampleWidth: number,
  sampleHeight: number,
  originalWidth: number,
  originalHeight: number
): BoundingBox {
  if (sampleWidth <= 0 || sampleHeight <= 0) {
    return { x: 0, y: 0, width: originalWidth, height: originalHeight };
  }

  const scaleX = originalWidth / sampleWidth;
  const scaleY = originalHeight / sampleHeight;

  const x = Math.max(0, Math.floor(box.x * scaleX));
  const y = Math.max(0, Math.floor(box.y * scaleY));
  const right = Math.min(originalWidth, Math.ceil((box.x + box.width) * scaleX));
  const bottom = Math.min(originalHeight, Math.ceil((box.y + box.height) * scaleY));

  return {
    x,
    y,
    width: Math.max(1, right - x),
    height: Math.max(1, bottom - y)
  };
}

export interface AutoTrim {
  box: BoundingBox;
  /** Background model on the downscaled sample; null for transparent sources. */
  model: BackgroundModel | null;
  /** Original-pixel → sample-grid scale factor. */
  sampleScale: number;
  /** Threshold actually used (raised for noisy backdrops); reuse it for background cleanup. */
  threshold: number;
}

/**
 * Computes auto-trim bounding box from an ImageBitmap using an OffscreenCanvas
 * downscaled to at most 512px width for speed, then maps coordinates back.
 */
export function computeAutoTrim(bitmap: ImageBitmap, threshold = 12): AutoTrim {
  const origW = bitmap.width;
  const origH = bitmap.height;
  const maxSampleW = 512;

  const sampleW = origW > maxSampleW ? maxSampleW : origW;
  const sampleH = Math.max(1, Math.round((origH * sampleW) / origW));
  const full: AutoTrim = { box: { x: 0, y: 0, width: origW, height: origH }, model: null, sampleScale: 1, threshold };

  const canvas = new OffscreenCanvas(sampleW, sampleH);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return full;

  ctx.filter = 'blur(1px)'; // soften sensor noise and paper texture
  ctx.drawImage(bitmap, 0, 0, sampleW, sampleH);
  const { data } = ctx.getImageData(0, 0, sampleW, sampleH);
  const sampleBox = detectTrimBoundsFromPixels(data, sampleW, sampleH, threshold);
  const model = data[3] <= threshold ? null : buildBackgroundModel(data, sampleW, sampleH);

  return {
    box: scaleBoundingBox(sampleBox, sampleW, sampleH, origW, origH),
    model,
    sampleScale: sampleW / origW,
    threshold: model ? adaptiveThreshold(data, sampleW, sampleH, model, threshold) : threshold
  };
}
