import { zipSync, type Zippable } from 'fflate';

export interface ZipEntryInput {
  folder: string;
  fileName: string;
  data: Uint8Array;
}

/**
 * Builds a structured ZIP archive with a subfolder per platform/preset.
 * Uses level 0 (store) since JPG/PNG/WebP images are already compressed,
 * making ZIP creation instantaneous and low-CPU.
 */
export function buildMarketplaceZip(entries: ZipEntryInput[]): Uint8Array {
  const tree: Zippable = {};
  const usedPaths = new Set<string>();

  for (const entry of entries) {
    const cleanFolder = entry.folder.replace(/^\/+|\/+$/g, '') || 'general';
    let fileName = entry.fileName;
    let fullPath = `${cleanFolder}/${fileName}`;

    // Deduplicate identical filenames inside the same folder
    let counter = 2;
    while (usedPaths.has(fullPath)) {
      const dotIdx = entry.fileName.lastIndexOf('.');
      if (dotIdx > 0) {
        fileName = `${entry.fileName.slice(0, dotIdx)}-${counter}${entry.fileName.slice(dotIdx)}`;
      } else {
        fileName = `${entry.fileName}-${counter}`;
      }
      fullPath = `${cleanFolder}/${fileName}`;
      counter++;
    }

    usedPaths.add(fullPath);
    tree[fullPath] = [entry.data, { level: 0 }];
  }

  return zipSync(tree);
}
