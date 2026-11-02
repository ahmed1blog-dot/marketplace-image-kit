import { test, expect } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { unzipSync } from 'fflate';

function readJpegDimensions(buf: Uint8Array): { width: number; height: number } {
  let offset = 2; // Skip SOI 0xFFD8
  while (offset < buf.length) {
    if (buf[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = buf[offset + 1];
    // SOF0 / SOF1 / SOF2 markers
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = (buf[offset + 5] << 8) | buf[offset + 6];
      const width = (buf[offset + 7] << 8) | buf[offset + 8];
      return { width, height };
    }
    const len = (buf[offset + 2] << 8) | buf[offset + 3];
    offset += 2 + len;
  }
  throw new Error('Could not parse JPEG SOF dimensions');
}

test('uploads 3 fixture images, selects 3 presets, downloads ZIP, and verifies 9 images with exact dimensions', async ({
  page
}) => {
  const networkRequests: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith('http://127.0.0.1:4173') && !url.startsWith('blob:') && !url.startsWith('data:')) {
      networkRequests.push(url);
    }
  });

  await page.goto('/');
  await expect(page.locator('h1.brand-title')).toHaveText('مقاسات صور المتاجر');

  // Upload 3 fixture images
  const fixturesDir = path.resolve(process.cwd(), 'tests/fixtures');
  const files = [
    path.join(fixturesDir, 'عطر-ملكي.png'),
    path.join(fixturesDir, 'قهوة-سعودية.png'),
    path.join(fixturesDir, 'ساعة-فاخرة.png')
  ];

  const fileInput = page.getByTestId('file-input');
  await fileInput.setInputFiles(files);

  // Deselect all presets first, then select exactly 3 presets:
  // 1) salla-product (1000x1000)
  // 2) amazon-main (2000x2000)
  // 3) trendyol-product (1200x1800)
  await page.getByTestId('deselect-all-presets').click();

  await page.locator('[data-preset-id="salla-product"] input[type="checkbox"]').check();
  await page.locator('[data-preset-id="amazon-main"] input[type="checkbox"]').check();
  await page.locator('[data-preset-id="trendyol-product"] input[type="checkbox"]').check();

  // Trigger batch processing
  await page.getByTestId('process-btn').click();

  // Wait for 9 result cards to appear
  await expect(page.getByTestId('result-card')).toHaveCount(9, { timeout: 15000 });

  // Download ZIP and inspect contents
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('download-zip-btn').click();
  const download = await downloadPromise;
  const zipPath = await download.path();
  expect(zipPath).toBeTruthy();

  const zipBytes = new Uint8Array(fs.readFileSync(zipPath!));
  const unzipped = unzipSync(zipBytes);
  const entryNames = Object.keys(unzipped);

  expect(entryNames).toHaveLength(9);

  for (const name of entryNames) {
    const fileData = unzipped[name];
    const dims = readJpegDimensions(fileData);

    if (name.startsWith('salla/')) {
      expect(dims).toEqual({ width: 1000, height: 1000 });
    } else if (name.startsWith('amazon/')) {
      expect(dims).toEqual({ width: 2000, height: 2000 });
    } else if (name.startsWith('trendyol/')) {
      expect(dims).toEqual({ width: 1200, height: 1800 });
    } else {
      throw new Error(`Unexpected folder in ZIP: ${name}`);
    }
  }

  // Ensure zero external network requests carrying user data
  expect(networkRequests).toEqual([]);
});
