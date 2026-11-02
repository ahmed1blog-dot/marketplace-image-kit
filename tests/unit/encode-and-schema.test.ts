import { describe, it, expect, vi } from 'vitest';
import { encodeWithMaxBytes, formatToMimeType } from '../../src/core/encode';
import { validateImageFiles, isSupportedImageFile } from '../../src/core/load';
import { buildMarketplaceZip } from '../../src/core/zip';
import { computeStepDownDimensions } from '../../src/core/render';
import { unzipSync } from 'fflate';
import presets from '../../src/data/presets.json';

describe('encode.ts', () => {
  it('maps output formats to MIME types', () => {
    expect(formatToMimeType('jpg')).toBe('image/jpeg');
    expect(formatToMimeType('webp')).toBe('image/webp');
    expect(formatToMimeType('png')).toBe('image/png');
  });

  it('lowers quality to fit under maxBytes when needed', async () => {
    // Fake encoder whose size is proportional to quality * 1000
    const fakeEncoder = async (_mime: string, q = 0.9) => {
      const byteLength = Math.round(q * 1000);
      return new Blob([new Uint8Array(byteLength)]);
    };

    const res = await encodeWithMaxBytes(fakeEncoder, {
      format: 'jpg',
      initialQuality: 0.9,
      minQuality: 0.7,
      maxBytes: 800
    });

    expect(res.exceededMaxBytes).toBe(false);
    expect(res.blob.size).toBeLessThanOrEqual(800);
    expect(res.qualityUsed).toBeGreaterThanOrEqual(0.7);
    expect(res.qualityUsed).toBeLessThanOrEqual(0.8);
  });

  it('flags exceededMaxBytes when even 0.7 quality is larger than maxBytes', async () => {
    const fakeEncoder = async (_mime: string, q = 0.9) => {
      return new Blob([new Uint8Array(Math.round(q * 2000))]);
    };

    const res = await encodeWithMaxBytes(fakeEncoder, {
      format: 'webp',
      initialQuality: 0.9,
      minQuality: 0.7,
      maxBytes: 1000
    });

    expect(res.exceededMaxBytes).toBe(true);
    expect(res.qualityUsed).toBe(0.7);
  });

  it('handles PNG lossless encoding and checks maxBytes', async () => {
    const fakeEncoder = async () => new Blob([new Uint8Array(500)]);
    const okRes = await encodeWithMaxBytes(fakeEncoder, {
      format: 'png',
      maxBytes: 600
    });
    expect(okRes.exceededMaxBytes).toBe(false);

    const overRes = await encodeWithMaxBytes(fakeEncoder, {
      format: 'png',
      maxBytes: 400
    });
    expect(overRes.exceededMaxBytes).toBe(true);
  });
});

describe('load.ts & zip.ts & render.ts helpers', () => {
  it('validates supported image files, size limits, and batch count', () => {
    const validFile = new File([new Uint8Array(100)], 'photo.jpg', {
      type: 'image/jpeg'
    });
    const invalidType = new File([new Uint8Array(100)], 'doc.pdf', {
      type: 'application/pdf'
    });
    const emptyFile = new File([], 'empty.png', { type: 'image/png' });

    expect(isSupportedImageFile(validFile)).toBe(true);
    expect(isSupportedImageFile(invalidType)).toBe(false);

    const result = validateImageFiles([validFile, invalidType, emptyFile], 0);
    expect(result.accepted).toHaveLength(1);
    expect(result.rejected).toHaveLength(2);

    const overCount = validateImageFiles([validFile], 100);
    expect(overCount.accepted).toHaveLength(0);
    expect(overCount.rejected[0].reason).toBe('too_many_files');
  });

  it('creates a valid ZIP archive organized by platform folder and deduplicates filenames', () => {
    const zipBytes = buildMarketplaceZip([
      {
        folder: 'amazon',
        fileName: 'item-2000x2000.jpg',
        data: new Uint8Array([1, 2, 3])
      },
      {
        folder: 'amazon',
        fileName: 'item-2000x2000.jpg',
        data: new Uint8Array([4, 5, 6])
      },
      {
        folder: 'salla',
        fileName: 'item-1000x1000.jpg',
        data: new Uint8Array([7, 8])
      }
    ]);

    const unzipped = unzipSync(zipBytes);
    expect(Object.keys(unzipped)).toEqual([
      'amazon/item-2000x2000.jpg',
      'amazon/item-2000x2000-2.jpg',
      'salla/item-1000x1000.jpg'
    ]);
  });

  it('computes multi-step 0.5x downscaling dimensions and renders with mocked OffscreenCanvas', async () => {
    const steps = computeStepDownDimensions(4000, 4000, 800, 800);
    expect(steps).toEqual([
      { width: 2000, height: 2000 },
      { width: 1000, height: 1000 }
    ]);

    // Mock OffscreenCanvas for renderPresetImage and computeAutoTrimBox
    class FakeOffscreenCanvas {
      width: number;
      height: number;
      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
      }
      getContext() {
        return {
          imageSmoothingEnabled: true,
          imageSmoothingQuality: 'high',
          fillStyle: '#FFFFFF',
          fillRect: () => {},
          clearRect: () => {},
          drawImage: () => {},
          getImageData: (_x: number, _y: number, w: number, h: number) => ({
            data: new Uint8ClampedArray(w * h * 4)
          })
        };
      }
      async convertToBlob() {
        return new Blob([new Uint8Array(120)], { type: 'image/jpeg' });
      }
    }

    vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);

    const { renderPresetImage } = await import('../../src/core/render');
    const fakeBitmap = {
      width: 3000,
      height: 3000,
      close: () => {}
    } as unknown as ImageBitmap;

    const out1 = await renderPresetImage(fakeBitmap, {
      targetWidth: 600,
      targetHeight: 600,
      fit: 'smart-pad',
      fillRatio: 0.85,
      background: '#FFFFFF',
      format: 'jpg',
      quality: 0.9,
      maxBytes: 500000,
      trimThreshold: 12
    });
    expect(out1.width).toBe(600);
    expect(out1.height).toBe(600);
    expect(out1.exceededMaxBytes).toBe(false);

    const out2 = await renderPresetImage(fakeBitmap, {
      targetWidth: 2000,
      targetHeight: 2000,
      fit: 'pad',
      fillRatio: 0.85,
      background: 'transparent',
      format: 'png',
      quality: 0.9,
      maxBytes: null,
      trimThreshold: 12
    });
    expect(out2.width).toBe(2000);

    vi.unstubAllGlobals();
  });
});

describe('presets.json schema validation', () => {
  it('ensures every preset matches required schema and has valid properties', () => {
    expect(presets.length).toBeGreaterThanOrEqual(12);
    for (const p of presets) {
      expect(typeof p.id).toBe('string');
      expect(p.id.length).toBeGreaterThan(0);
      expect(typeof p.platform).toBe('string');
      expect(typeof p.label_ar).toBe('string');
      expect(typeof p.label_en).toBe('string');
      expect(p.width).toBeGreaterThan(0);
      expect(p.height).toBeGreaterThan(0);
      expect(['pad', 'cover', 'smart-pad']).toContain(p.fit);
      expect(p.fill_ratio).toBeGreaterThan(0);
      expect(p.fill_ratio).toBeLessThanOrEqual(1);
      expect(p.background).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(['jpg', 'webp', 'png']).toContain(p.format);
      expect(
        p.max_bytes === null || (typeof p.max_bytes === 'number' && p.max_bytes > 0)
      ).toBe(true);
      expect(typeof p.notes_ar).toBe('string');
      expect(p.source_url).toMatch(/^https:\/\//);
      expect(typeof p.verified).toBe('boolean');
      expect(p.verified_at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});
