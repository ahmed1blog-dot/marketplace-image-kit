import { describe, it, expect } from 'vitest';
import {
  slugifyFilename,
  buildOutputFilename,
  toLatinDigits
} from '../../src/core/naming';

describe('naming.ts', () => {
  it('converts Eastern Arabic digits to Latin digits', () => {
    expect(toLatinDigits('١٢٣٤٥٦٧٨٩٠')).toBe('1234567890');
  });

  it('normalizes Arabic filenames with diacritics, tatweel, symbols, and spaces', () => {
    const raw = 'عِطْرُ العُــود الفَاخِر!! (نسخة ١) @2026.JPG';
    const slug = slugifyFilename(raw);
    expect(slug).toBe('عطر-العود-الفاخر-نسخة-1-2026');
  });

  it('falls back to "image" when filename has only symbols', () => {
    expect(slugifyFilename('$$$###.png')).toBe('image');
  });

  it('builds standardized output filename with platform and dimensions', () => {
    const out = buildOutputFilename(
      'قهوة عربية.png',
      'amazon-main',
      2000,
      2000,
      'jpg'
    );
    expect(out).toBe('قهوة-عربية-amazon-main-2000x2000.jpg');
  });
});
