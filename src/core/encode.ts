import type { OutputFormat } from './types';

export interface EncodeOptions {
  format: OutputFormat;
  initialQuality?: number;
  minQuality?: number;
  maxBytes?: number | null;
}

export interface EncodeResult {
  blob: Blob;
  qualityUsed: number;
  exceededMaxBytes: boolean;
}

export type BlobEncoderFn = (mimeType: string, quality?: number) => Promise<Blob>;

export function formatToMimeType(format: OutputFormat): string {
  switch (format) {
    case 'jpg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'png':
      return 'image/png';
  }
}

/**
 * Encodes an image using the provided encoder function (e.g. OffscreenCanvas.convertToBlob)
 * while respecting `maxBytes`:
 * - Starts at `initialQuality` (default 0.9).
 * - If size exceeds `maxBytes` and format supports lossy quality (jpg/webp),
 *   gradually lowers quality down to `minQuality` (default 0.7) using binary/stepped search.
 * - If still larger than `maxBytes` at 0.7 (or if PNG), returns the 0.7 result with `exceededMaxBytes: true`.
 */
export async function encodeWithMaxBytes(
  encodeFn: BlobEncoderFn,
  options: EncodeOptions
): Promise<EncodeResult> {
  const mimeType = formatToMimeType(options.format);
  const initialQuality = options.initialQuality ?? 0.9;
  const minQuality = options.minQuality ?? 0.7;
  const maxBytes = options.maxBytes ?? null;

  if (options.format === 'png') {
    const blob = await encodeFn(mimeType);
    const exceeded = maxBytes !== null && maxBytes > 0 && blob.size > maxBytes;
    return {
      blob,
      qualityUsed: 1,
      exceededMaxBytes: exceeded
    };
  }

  const firstBlob = await encodeFn(mimeType, initialQuality);
  if (maxBytes === null || maxBytes <= 0 || firstBlob.size <= maxBytes) {
    return {
      blob: firstBlob,
      qualityUsed: initialQuality,
      exceededMaxBytes: false
    };
  }

  // Test minimum acceptable quality (0.7) first to know if it's achievable
  const minBlob = await encodeFn(mimeType, minQuality);
  if (minBlob.size > maxBytes) {
    return {
      blob: minBlob,
      qualityUsed: minQuality,
      exceededMaxBytes: true
    };
  }

  // Binary search between minQuality (0.7) and initialQuality (0.9) for 4 iterations
  let low = minQuality;
  let high = initialQuality;
  let bestBlob = minBlob;
  let bestQuality = minQuality;

  for (let i = 0; i < 4; i++) {
    const mid = Math.round(((low + high) / 2) * 100) / 100;
    if (mid <= low || mid >= high) break;

    const candidate = await encodeFn(mimeType, mid);
    if (candidate.size <= maxBytes) {
      bestBlob = candidate;
      bestQuality = mid;
      low = mid;
    } else {
      high = mid;
    }
  }

  return {
    blob: bestBlob,
    qualityUsed: bestQuality,
    exceededMaxBytes: false
  };
}
