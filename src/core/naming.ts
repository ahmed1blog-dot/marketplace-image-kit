import type { OutputFormat } from './types';

const ARABIC_DIACRITICS_AND_TATWEEL = /[\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const ARABIC_EASTERN_DIGITS = /[٠-٩]/g;
const EXTENDED_ARABIC_DIGITS = /[۰-۹]/g;

/**
 * Converts Eastern Arabic numerals to Latin digits (0-9).
 */
export function toLatinDigits(input: string): string {
  return input
    .replace(ARABIC_EASTERN_DIGITS, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(EXTENDED_ARABIC_DIGITS, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/**
 * Converts a filename stem (including Arabic characters) into a safe slug:
 * - Removes Arabic diacritics (tashkeel) and tatweel (kashida)
 * - Converts Arabic numerals to Latin digits
 * - Keeps Arabic letters, Latin letters, and digits
 * - Replaces spaces and underscores with hyphens
 * - Strips unsafe symbols and collapses multiple hyphens
 */
export function slugifyFilename(rawName: string): string {
  // Remove file extension if present
  const withoutExt = rawName.replace(/\.[^./\\]+$/, '');

  const normalized = toLatinDigits(withoutExt)
    .normalize('NFC')
    .replace(ARABIC_DIACRITICS_AND_TATWEEL, '')
    .toLowerCase()
    .trim();

  const slug = normalized
    // Replace whitespace and separators with hyphen
    .replace(/[\s_—–/\\]+/g, '-')
    // Keep Arabic letters (\u0621-\u063A, \u0641-\u064A, \u0671-\u06D3), Latin a-z, 0-9, and hyphen
    .replace(/[^\u0621-\u063A\u0641-\u064A\u0671-\u06D3a-z0-9-]/g, '')
    // Collapse consecutive hyphens
    .replace(/-+/g, '-')
    // Trim leading/trailing hyphens
    .replace(/^-+|-+$/g, '');

  return slug || 'image';
}

/**
 * Formats output filename according to specification:
 * `{original-slug}-{platform}-{w}x{h}.{ext}`
 */
export function buildOutputFilename(
  originalFileName: string,
  platformOrPresetId: string,
  width: number,
  height: number,
  format: OutputFormat
): string {
  const baseSlug = slugifyFilename(originalFileName);
  const platformSlug = slugifyFilename(platformOrPresetId);
  const ext = format === 'jpg' ? 'jpg' : format;
  return `${baseSlug}-${platformSlug}-${width}x${height}.${ext}`;
}
