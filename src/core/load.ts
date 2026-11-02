export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25MB
export const MAX_FILES_COUNT = 100;
export const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp'
]);

export interface FileValidationIssue {
  fileName: string;
  reason: 'unsupported_type' | 'file_too_large' | 'too_many_files' | 'corrupt_image';
}

export interface FileValidationResult {
  accepted: File[];
  rejected: FileValidationIssue[];
}

export function isSupportedImageFile(file: Pick<File, 'type' | 'name'>): boolean {
  if (ALLOWED_MIME_TYPES.has(file.type.toLowerCase())) {
    return true;
  }
  const ext = file.name.toLowerCase().split('.').pop() || '';
  return ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'webp';
}

/**
 * Validates selected/dropped files against MVP rules:
 * - Formats: JPG / PNG / WebP
 * - Max size per image: 25MB
 * - Max total images: 100
 */
export function validateImageFiles(
  incomingFiles: File[],
  currentCount = 0
): FileValidationResult {
  const accepted: File[] = [];
  const rejected: FileValidationIssue[] = [];
  let totalCount = currentCount;

  for (const file of incomingFiles) {
    if (!isSupportedImageFile(file)) {
      rejected.push({ fileName: file.name, reason: 'unsupported_type' });
      continue;
    }
    if (file.size > MAX_FILE_SIZE_BYTES || file.size <= 0) {
      rejected.push({ fileName: file.name, reason: 'file_too_large' });
      continue;
    }
    if (totalCount >= MAX_FILES_COUNT) {
      rejected.push({ fileName: file.name, reason: 'too_many_files' });
      continue;
    }
    accepted.push(file);
    totalCount++;
  }

  return { accepted, rejected };
}

/**
 * Loads a File or Blob into an ImageBitmap while automatically correcting mobile EXIF orientation.
 */
export async function loadImageBitmap(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob, {
    imageOrientation: 'from-image',
    premultiplyAlpha: 'default'
  });
}
