import { describe, it, expect } from 'vitest';
import {
  buildBackgroundModel,
  cleanBackgroundPixels,
  detectTrimBoundsFromPixels,
  scaleBoundingBox
} from '../../src/core/trim';

describe('trim.ts', () => {
  it('detects exact product bounds for a colored rectangle on white background', () => {
    const width = 20;
    const height = 20;
    const data = new Uint8ClampedArray(width * height * 4);

    // Fill with pure white #FFFFFF
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = 255;
    }

    // Draw colored rectangle from x=5..14, y=4..11 (width=10, height=8)
    for (let y = 4; y <= 11; y++) {
      for (let x = 5; x <= 14; x++) {
        const idx = (y * width + x) * 4;
        data[idx] = 30;
        data[idx + 1] = 100;
        data[idx + 2] = 200;
        data[idx + 3] = 255;
      }
    }

    const box = detectTrimBoundsFromPixels(data, width, height, 12);
    expect(box).toEqual({ x: 5, y: 4, width: 10, height: 8 });
  });

  it('returns full dimensions when there is no empty margin or image is uniform', () => {
    const width = 10;
    const height = 10;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = 255;
    }

    // Uniform image -> returns full dimensions
    const uniformBox = detectTrimBoundsFromPixels(data, width, height, 12);
    expect(uniformBox).toEqual({ x: 0, y: 0, width: 10, height: 10 });

    // Opposite corners have foreground -> full bounds
    data[4] = 0; // (1,0)
    const lastIdx = (width * height - 1) * 4;
    data[lastIdx] = 0;
    const fullBox = detectTrimBoundsFromPixels(data, width, height, 12);
    expect(fullBox.y).toBe(0);
    expect(fullBox.height).toBe(10);
  });

  it('handles transparent background reference and scales bounding box accurately', () => {
    const width = 10;
    const height = 10;
    const data = new Uint8ClampedArray(width * height * 4); // all 0 (transparent)
    const idx = (3 * width + 4) * 4;
    data[idx + 3] = 255; // single opaque pixel at (4,3)

    const box = detectTrimBoundsFromPixels(data, width, height, 12);
    expect(box).toEqual({ x: 4, y: 3, width: 1, height: 1 });

    const scaled = scaleBoundingBox(box, 10, 10, 100, 100);
    expect(scaled).toEqual({ x: 40, y: 30, width: 10, height: 10 });
  });

  it('trims a product on an unevenly lit grey backdrop and whitens that backdrop', () => {
    // Real phone photos: background drifts from 170 to 230 across the frame (way beyond the threshold)
    const width = 100;
    const height = 60;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const v = 170 + Math.round((60 * x) / (width - 1)) + ((x * 7 + y * 13) % 5) - 2; // gradient + noise
        const inProduct = x >= 20 && x < 35 && y >= 15 && y < 50;
        data[idx] = inProduct ? 150 : v;
        data[idx + 1] = inProduct ? 80 : v;
        data[idx + 2] = inProduct ? 20 : v;
        data[idx + 3] = 255;
      }
    }

    expect(detectTrimBoundsFromPixels(data, width, height, 12)).toEqual({ x: 20, y: 15, width: 15, height: 35 });

    const model = buildBackgroundModel(data, width, height);
    cleanBackgroundPixels(data, width, height, model, (x, y) => [x, y], [255, 255, 255], 12);
    const px = (x: number, y: number) => Array.from(data.slice((y * width + x) * 4, (y * width + x) * 4 + 3));
    for (const [x, y] of [[2, 2], [97, 30], [60, 55]]) {
      for (const c of px(x, y)) expect(c).toBeGreaterThanOrEqual(247);
    }
    expect(px(25, 30)).toEqual([150, 80, 20]); // product untouched
  });
});
