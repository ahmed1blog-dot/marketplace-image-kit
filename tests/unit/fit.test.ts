import { describe, it, expect } from 'vitest';
import { calculateFit } from '../../src/core/fit';

describe('calculateFit', () => {
  it('handles pad mode with portrait, landscape, and square images without exceeding frame', () => {
    // Portrait into square
    const p = calculateFit({
      srcWidth: 800,
      srcHeight: 1600,
      targetWidth: 1000,
      targetHeight: 1000,
      mode: 'pad'
    });
    expect(p.dw).toBe(500);
    expect(p.dh).toBe(1000);
    expect(p.dx).toBe(250);
    expect(p.dy).toBe(0);

    // Landscape into square
    const l = calculateFit({
      srcWidth: 1600,
      srcHeight: 800,
      targetWidth: 1000,
      targetHeight: 1000,
      mode: 'pad'
    });
    expect(l.dw).toBe(1000);
    expect(l.dh).toBe(500);
    expect(l.dx).toBe(0);
    expect(l.dy).toBe(250);

    // Square into square
    const s = calculateFit({
      srcWidth: 500,
      srcHeight: 500,
      targetWidth: 1000,
      targetHeight: 1000,
      mode: 'pad'
    });
    expect(s.dw).toBe(1000);
    expect(s.dh).toBe(1000);
    expect(s.dx).toBe(0);
    expect(s.dy).toBe(0);
  });

  it('handles cover mode by center-cropping source to fill target frame', () => {
    // Landscape into square
    const res1 = calculateFit({
      srcWidth: 2000,
      srcHeight: 1000,
      targetWidth: 1000,
      targetHeight: 1000,
      mode: 'cover'
    });
    expect(res1.sx).toBe(500);
    expect(res1.sy).toBe(0);
    expect(res1.sw).toBe(1000);
    expect(res1.sh).toBe(1000);
    expect(res1.dw).toBe(1000);
    expect(res1.dh).toBe(1000);

    // Portrait into square
    const res2 = calculateFit({
      srcWidth: 1000,
      srcHeight: 2000,
      targetWidth: 1000,
      targetHeight: 1000,
      mode: 'cover'
    });
    expect(res2.sx).toBe(0);
    expect(res2.sy).toBe(500);
    expect(res2.sw).toBe(1000);
    expect(res2.sh).toBe(1000);
  });

  it('handles smart-pad mode and achieves fill_ratio within <= 1% error', () => {
    const res = calculateFit({
      srcWidth: 1200,
      srcHeight: 1200,
      targetWidth: 2000,
      targetHeight: 2000,
      mode: 'smart-pad',
      fillRatio: 0.85,
      trimBox: { x: 200, y: 100, width: 600, height: 900 }
    });

    expect(res.sx).toBe(200);
    expect(res.sy).toBe(100);
    expect(res.sw).toBe(600);
    expect(res.sh).toBe(900);

    // Longest side on destination relative to target must be 0.85
    const achievedFill = Math.max(res.dw / 2000, res.dh / 2000);
    expect(Math.abs(achievedFill - 0.85)).toBeLessThanOrEqual(0.01);
    expect(res.dw).toBeLessThanOrEqual(2000);
    expect(res.dh).toBeLessThanOrEqual(2000);
  });
});
