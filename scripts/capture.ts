// README screenshots, demo GIF, og-image and social preview. Needs the dev server running.
// Run: node scripts/capture.ts [photo1.png photo2.png ...]
import { chromium, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';

const BASE = process.env.CAPTURE_URL ?? 'http://localhost:5179';
const PHOTOS = process.argv.slice(2);
const PRESETS = ['amazon-main', 'noon-product', 'trendyol-product'];
const GIF = 'docs/.gif-frames';
mkdirSync('docs/screenshots', { recursive: true });
rmSync(GIF, { recursive: true, force: true });
mkdirSync(GIF, { recursive: true });

const browser = await chromium.launch();
async function open(w: number, h: number, dark = false) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: dark ? 'dark' : 'light', locale: 'ar-SA' });
  const page = await ctx.newPage();
  await page.goto(BASE);
  await page.evaluate(() => document.fonts.ready);
  return page;
}
async function runBatch(page: Page) {
  if (PHOTOS.length) await page.getByTestId('file-input').setInputFiles(PHOTOS);
  else await page.getByRole('button', { name: 'جرّب بصور تجريبية' }).click();
  await page.getByTestId('deselect-all-presets').click();
  for (const id of PRESETS) await page.locator(`[data-preset-id="${id}"] input[type="checkbox"]`).check();
  await page.getByTestId('process-btn').click();
  await page.getByTestId('result-card').nth((PHOTOS.length || 3) * PRESETS.length - 1).waitFor({ timeout: 60000 });
}
const toResults = (page: Page) => page.getByTestId('result-card').first().evaluate((el) => el.scrollIntoView({ block: 'center' }));

let p = await open(1000, 750);
await p.screenshot({ path: 'docs/screenshots/01-home-ar.png' });
await runBatch(p);
await toResults(p);
await p.screenshot({ path: 'docs/screenshots/02-results-ar.png' });
await p.context().close();

p = await open(1000, 750, true);
await runBatch(p);
await toResults(p);
await p.screenshot({ path: 'docs/screenshots/03-dark-mode.png' });
await p.context().close();

p = await open(1200, 630);
await p.screenshot({ path: 'public/og-image.png' });
await p.context().close();
p = await open(1280, 640);
await p.screenshot({ path: 'docs/social-preview.png' });
await p.context().close();

// GIF: key moments of one run, each held ~0.7s
p = await open(800, 600);
let i = 0;
const frame = () => p.screenshot({ path: `${GIF}/${String(i++).padStart(2, '0')}.png` });
await frame();
if (PHOTOS.length) await p.getByTestId('file-input').setInputFiles(PHOTOS);
await p.locator('[data-preset-id]').first().evaluate((el) => el.scrollIntoView({ block: 'start' }));
await frame();
await p.getByTestId('deselect-all-presets').click();
for (const id of PRESETS) await p.locator(`[data-preset-id="${id}"] input[type="checkbox"]`).check();
await frame();
await p.getByTestId('process-btn').evaluate((el) => el.scrollIntoView({ block: 'center' }));
await frame();
await p.getByTestId('process-btn').click();
await p.getByTestId('result-card').nth(PHOTOS.length * PRESETS.length - 1).waitFor({ timeout: 60000 });
await toResults(p);
await frame();
await p.mouse.wheel(0, 420);
await p.waitForTimeout(300);
await frame();
await browser.close();

execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '1.4', '-i', `${GIF}/%02d.png`,
  '-vf', 'split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer', '-loop', '0', 'docs/demo.gif'], { stdio: 'inherit' });
rmSync(GIF, { recursive: true, force: true });
console.log('✓ docs/screenshots, docs/demo.gif, public/og-image.png, docs/social-preview.png');
