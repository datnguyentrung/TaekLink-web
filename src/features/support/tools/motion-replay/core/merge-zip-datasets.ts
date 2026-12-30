import { extractCsvTextsFromZip } from './csv-parser';
import { CSV_ROLE_ORDER, type CsvFileRole } from '../types';

function mergeCsvTexts(texts: string[]): string | null {
  const nonEmpty = texts.map((t) => t.replace(/^\uFEFF/, '')).filter((t) => t.trim().length > 0);
  if (nonEmpty.length === 0) return null;

  let header: string | null = null;
  const dataLines: string[] = [];

  for (const raw of nonEmpty) {
    const lines = raw.split(/\r?\n/);
    let sawHeader = false;
    for (const line of lines) {
      if (!line.trim()) continue;
      if (!sawHeader) {
        if (header === null) {
          header = line;
        }
        sawHeader = true;
        continue;
      }
      dataLines.push(line);
    }
  }

  if (header === null) return null;
  return [header, ...dataLines].join('\n');
}

/**
 * Merges one or more segment dataset ZIPs into files ready for `useDatasetLoader.handleFiles`.
 * Single ZIP is returned as-is; 2+ ZIPs are extracted and concatenated into multi-sequence CSVs.
 */
export async function mergeDatasetZipsToCsvFiles(zipFiles: File[]): Promise<File[]> {
  if (zipFiles.length <= 1) {
    return zipFiles;
  }

  const buckets: Record<CsvFileRole, string[]> = {
    dataset_frames: [],
    pose_landmarks: [],
    hand_landmarks: [],
  };

  for (const zipFile of zipFiles) {
    const buffer = await zipFile.arrayBuffer();
    const extracted = extractCsvTextsFromZip(new Uint8Array(buffer));
    for (const role of CSV_ROLE_ORDER) {
      const entry = extracted.files[role];
      if (entry?.text) {
        buckets[role].push(entry.text);
      }
    }
  }

  const mergedFiles: File[] = [];
  for (const role of CSV_ROLE_ORDER) {
    const merged = mergeCsvTexts(buckets[role]);
    if (!merged) continue;
    mergedFiles.push(new File([merged], `${role}.csv`, { type: 'text/csv;charset=utf-8' }));
  }

  if (mergedFiles.length === 0) {
    throw new Error('Các file ZIP kết quả không chứa CSV hợp lệ.');
  }

  return mergedFiles;
}
