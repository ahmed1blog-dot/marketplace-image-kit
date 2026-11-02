export type FitMode = 'pad' | 'cover' | 'smart-pad';
export type OutputFormat = 'jpg' | 'webp' | 'png';

export interface Preset {
  id: string;
  platform: string;
  label_ar: string;
  label_en: string;
  width: number;
  height: number;
  fit: FitMode;
  fill_ratio: number;
  background: string;
  format: OutputFormat;
  max_bytes: number | null;
  notes_ar: string;
  source_url: string;
  verified: boolean;
  verified_at: string;
  custom?: boolean;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FitResult {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}
