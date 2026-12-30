import type { CsvFileRole } from '../types';

/** Parse the first CSV header line into trimmed, lowercased column names (strips UTF-8 BOM). */
export function extractHeaderColumns(textOrHeaderLine: string): string[] {
  const cleaned = textOrHeaderLine.replace(/^\uFEFF/, '');
  let end = cleaned.length;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === '\n' || ch === '\r') {
      end = i;
      break;
    }
  }
  const line = cleaned.slice(0, end);
  if (!line.trim()) return [];

  const cols: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cols.push(field.trim().toLowerCase());
      field = '';
    } else {
      field += ch;
    }
  }
  cols.push(field.trim().toLowerCase());
  return cols.filter((c) => c.length > 0);
}

/**
 * Classifies a CSV file by header structure first, then falls back to filename matching
 * so files can be uploaded in any order or with renamed filenames.
 */
export function classifyCsvByHeaderAndName(fileName: string, headerText: string): CsvFileRole | null {
  const cols = new Set(extractHeaderColumns(headerText));

  if (cols.has('frame_id')) {
    if (
      cols.has('landmark_index') &&
      (cols.has('hand') || cols.has('handedness') || cols.has('side'))
    ) {
      return 'hand_landmarks';
    }
    if (
      cols.has('landmark_index') &&
      (cols.has('x') || cols.has('world_x') || cols.has('y') || cols.has('world_y'))
    ) {
      return 'pose_landmarks';
    }
    if (cols.has('timestamp_ms') || cols.has('frame_index') || cols.has('pose_detected')) {
      return 'dataset_frames';
    }
  }

  const base = fileName.replace(/\\/g, '/').split('/').pop()?.toLowerCase() ?? '';
  if (!base.endsWith('.csv')) return null;

  if (base.includes('hand_landmark') || base.includes('hand-landmark') || base.includes('hands')) {
    return 'hand_landmarks';
  }
  if (base.includes('pose_landmark') || base.includes('pose-landmark') || base.includes('pose')) {
    return 'pose_landmarks';
  }
  if (base.includes('dataset_frame') || base.includes('dataset-frame') || base.includes('frames')) {
    return 'dataset_frames';
  }

  return null;
}

/** Counts non-empty data rows in CSV text (excluding header) without allocating row arrays. */
export function countCsvDataRows(text: string): number {
  const cleaned = text.replace(/^\uFEFF/, '');
  let count = 0;
  let sawHeader = false;
  let hasContent = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && cleaned[i + 1] === '\n') i++;
      if (hasContent) {
        if (!sawHeader) sawHeader = true;
        else count++;
      }
      hasContent = false;
    } else if (ch !== ' ' && ch !== '\t') {
      hasContent = true;
    }
  }

  if (hasContent && sawHeader) {
    count++;
  }
  return count;
}
