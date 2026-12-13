import { zipSync, type Zippable } from 'fflate';

export interface ZipFileEntry {
  path: string;
  data: Uint8Array;
}

export function buildZipBytes(entries: ZipFileEntry[]): Uint8Array {
  const tree: Zippable = {};
  for (const entry of entries) {
    tree[entry.path] = entry.data;
  }
  return zipSync(tree, { level: 6 });
}

export function buildZipBlob(entries: ZipFileEntry[]): Blob {
  const bytes = buildZipBytes(entries);
  const copy = new Uint8Array(bytes);
  return new Blob([copy], { type: 'application/zip' });
}
