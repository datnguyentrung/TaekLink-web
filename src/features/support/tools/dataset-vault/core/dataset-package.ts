import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import {
  ARM_LABELS,
  KICK_LABELS,
  SIDES,
  STANCE_LABELS,
} from '../../poomsae-templates/types.ts';
import type { DatasetPackageFiles, DatasetSourceType } from '../types';

export const FRAMES_FILENAME = 'dataset_frames.csv';
export const LANDMARKS_FILENAME = 'pose_landmarks.csv';

export const VALID_PHASES = [
  'NONE',
  'START',
  'PREPARING',
  'CHAMBER',
  'EXECUTING',
  'END',
  'HOLD',
  'IDK',
] as const;

const EXTRA_STANCE_LABELS = ['KHAC'] as const;
const EXTRA_ARM_LABELS = [
  'DAM',
  'DO_HA',
  'DO_TRUNG',
  'DO_THUONG',
  'DO_1TAY',
  'DO_2TAY',
  'KHAC',
] as const;

const VALID_STANCE_LABELS = new Set<string>([...STANCE_LABELS, ...EXTRA_STANCE_LABELS, 'IDK']);
const VALID_ARM_LABELS = new Set<string>([...ARM_LABELS, ...EXTRA_ARM_LABELS, 'IDK']);
const VALID_KICK_LABELS = new Set<string>([...KICK_LABELS, 'IDK']);
const VALID_SIDES = new Set<string>([...SIDES, 'IDK']);
const VALID_PHASES_SET = new Set<string>(VALID_PHASES);
const VALID_BOOLEANS = new Set<string>(['true', 'false']);

const ENUM_COLUMN_RULES: readonly { column: string; allowed: Set<string>; allowEmpty: boolean }[] = [
  { column: 'pose_detected', allowed: VALID_BOOLEANS, allowEmpty: false },
  { column: 'stance_label', allowed: VALID_STANCE_LABELS, allowEmpty: true },
  { column: 'stance_side', allowed: VALID_SIDES, allowEmpty: true },
  { column: 'stance_phase', allowed: VALID_PHASES_SET, allowEmpty: true },
  { column: 'arm_label', allowed: VALID_ARM_LABELS, allowEmpty: true },
  { column: 'arm_side', allowed: VALID_SIDES, allowEmpty: true },
  { column: 'arm_phase', allowed: VALID_PHASES_SET, allowEmpty: true },
  { column: 'kick_label', allowed: VALID_KICK_LABELS, allowEmpty: true },
  { column: 'kick_side', allowed: VALID_SIDES, allowEmpty: true },
  { column: 'kick_phase', allowed: VALID_PHASES_SET, allowEmpty: true },
];

const REQUIRED_FRAME_COLUMNS = [
  'frame_id',
  'video_id',
  'sequence_id',
  'subject_id',
  'frame_index',
  'timestamp_ms',
  'pose_detected',
] as const;

const REQUIRED_LANDMARK_COLUMNS = [
  'frame_id',
  'landmark_index',
  'x',
  'y',
  'z',
  'world_x',
  'world_y',
  'world_z',
  'visibility',
] as const;

function normalizeLineEndings(raw: string): string {
  return raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function splitNonEmptyLines(csv: string): string[] {
  const lines = normalizeLineEndings(csv).split('\n');
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
    lines.pop();
  }
  return lines;
}

function parseHeaderColumns(headerLine: string): string[] {
  return headerLine.split(',').map((col) => col.trim());
}

function assertRequiredColumns(
  headerLine: string,
  required: readonly string[],
  label: string,
): void {
  const cols = new Set(parseHeaderColumns(headerLine));
  const missing = required.filter((col) => !cols.has(col));
  if (missing.length > 0) {
    throw new Error(`${label} thiếu cột bắt buộc: ${missing.join(', ')}`);
  }
}

function assertValidEnums(frameLines: readonly string[]): void {
  if (frameLines.length <= 1) return;
  const cols = parseHeaderColumns(frameLines[0]);
  const colIndexMap = new Map<string, number>();
  cols.forEach((c, i) => colIndexMap.set(c, i));

  const seenInvalid = new Map<string, number>();
  let totalInvalidCells = 0;

  for (let rowIdx = 1; rowIdx < frameLines.length; rowIdx++) {
    const line = frameLines[rowIdx];
    if (!line.trim()) continue;
    const cells = line.split(',');

    for (const rule of ENUM_COLUMN_RULES) {
      const colIdx = colIndexMap.get(rule.column);
      if (colIdx === undefined) continue;
      const raw = (cells[colIdx] ?? '').trim();

      if (rule.allowEmpty && (raw === '' || raw.toLowerCase() === 'null')) {
        continue;
      }

      const checkValue = rule.column === 'pose_detected' ? raw.toLowerCase() : raw;
      if (!rule.allowed.has(checkValue)) {
        totalInvalidCells++;
        const key = `${rule.column}="${raw || '(trống)'}"`;
        if (!seenInvalid.has(key)) {
          seenInvalid.set(key, rowIdx + 1);
        }
      }
    }
  }

  if (seenInvalid.size > 0) {
    const examples = Array.from(seenInvalid.entries())
      .slice(0, 8)
      .map(([desc, lineNo]) => `${desc} (dòng ${lineNo})`)
      .join(', ');
    const more =
      seenInvalid.size > 8 ? ` và ${seenInvalid.size - 8} giá trị khác` : '';
    throw new Error(
      `Không thể lưu: ${FRAMES_FILENAME} chứa ${totalInvalidCells} ô enum không hợp lệ: ${examples}${more}.`,
    );
  }
}

function countFrameStats(lines: readonly string[]): {
  frameCount: number;
  poseDetectedCount: number;
} {
  if (lines.length <= 1) return { frameCount: 0, poseDetectedCount: 0 };
  const cols = parseHeaderColumns(lines[0]);
  const detectedIdx = cols.indexOf('pose_detected');
  let frameCount = 0;
  let poseDetectedCount = 0;

  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    frameCount++;
    if (detectedIdx >= 0) {
      const val = lines[i].split(',')[detectedIdx]?.trim().toLowerCase();
      if (val === 'true' || val === '1') poseDetectedCount++;
    }
  }

  return { frameCount, poseDetectedCount };
}

function countDataRows(lines: readonly string[]): number {
  let count = 0;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim()) count++;
  }
  return count;
}

function getUtf8ByteLength(text: string): number {
  return strToU8(text).byteLength;
}

function findCsvEntryName(entries: Record<string, Uint8Array>, targetBasename: string): string | null {
  const exact: string[] = [];
  const prefixMatch: string[] = [];
  const targetLower = targetBasename.toLowerCase();
  const stemLower = targetLower.replace(/\.csv$/, '');

  for (const rawName of Object.keys(entries)) {
    const normalized = rawName.replace(/\\/g, '/');
    if (normalized.endsWith('/') || normalized.includes('__MACOSX/')) continue;
    const base = normalized.split('/').pop()?.toLowerCase() ?? '';
    if (base === targetLower) {
      exact.push(rawName);
    } else if (base.endsWith('.csv') && base.includes(stemLower)) {
      prefixMatch.push(rawName);
    }
  }

  return exact[0] ?? prefixMatch[0] ?? null;
}

export function sanitizeDatasetId(name: string): string {
  const ascii = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const stamp = Date.now().toString(36);
  return `${ascii || 'dataset'}-${stamp}`;
}

export function extractAndValidateDatasetPackage(input: {
  zipBytes?: Uint8Array;
  framesCsv?: string;
  landmarksCsv?: string;
}): DatasetPackageFiles {
  let rawFrames: string | undefined;
  let rawLandmarks: string | undefined;
  let sourceType: DatasetSourceType = 'csv';

  if (input.zipBytes) {
    sourceType = 'zip';
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(input.zipBytes);
    } catch {
      throw new Error('Không thể giải nén file ZIP. Vui lòng kiểm tra file hợp lệ.');
    }

    const framesKey = findCsvEntryName(entries, FRAMES_FILENAME);
    const landmarksKey = findCsvEntryName(entries, LANDMARKS_FILENAME);
    const missing: string[] = [];
    if (!framesKey) missing.push(FRAMES_FILENAME);
    if (!landmarksKey) missing.push(LANDMARKS_FILENAME);

    if (missing.length > 0) {
      throw new Error(`File ZIP phải chứa đủ 2 file CSV. Đang thiếu: ${missing.join(', ')}`);
    }

    rawFrames = strFromU8(entries[framesKey!]);
    rawLandmarks = strFromU8(entries[landmarksKey!]);
  } else {
    rawFrames = input.framesCsv;
    rawLandmarks = input.landmarksCsv;
  }

  if (!rawFrames || !rawFrames.trim()) {
    throw new Error(`Thiếu dữ liệu ${FRAMES_FILENAME}.`);
  }
  if (!rawLandmarks || !rawLandmarks.trim()) {
    throw new Error(`Thiếu dữ liệu ${LANDMARKS_FILENAME}.`);
  }

  const frameLines = splitNonEmptyLines(rawFrames);
  const landmarkLines = splitNonEmptyLines(rawLandmarks);

  if (frameLines.length < 2) {
    throw new Error(`${FRAMES_FILENAME} phải có header và ít nhất 1 dòng dữ liệu.`);
  }
  if (landmarkLines.length < 2) {
    throw new Error(`${LANDMARKS_FILENAME} phải có header và ít nhất 1 dòng dữ liệu.`);
  }

  assertRequiredColumns(frameLines[0], REQUIRED_FRAME_COLUMNS, FRAMES_FILENAME);
  assertRequiredColumns(landmarkLines[0], REQUIRED_LANDMARK_COLUMNS, LANDMARKS_FILENAME);
  assertValidEnums(frameLines);

  const normalizedFrames = `${frameLines.join('\n')}\n`;
  const normalizedLandmarks = `${landmarkLines.join('\n')}\n`;
  const { frameCount, poseDetectedCount } = countFrameStats(frameLines);
  const landmarkRowCount = countDataRows(landmarkLines);

  return {
    framesCsv: normalizedFrames,
    landmarksCsv: normalizedLandmarks,
    sourceType,
    frameCount,
    poseDetectedCount,
    landmarkRowCount,
    framesBytes: getUtf8ByteLength(normalizedFrames),
    landmarksBytes: getUtf8ByteLength(normalizedLandmarks),
  };
}

export function mergeDatasetsToZipBytes(
  datasets: readonly {
    name: string;
    framesCsv: string;
    landmarksCsv: string;
  }[],
): {
  bytes: Uint8Array;
  totalFrames: number;
  totalLandmarks: number;
} {
  if (datasets.length === 0) {
    throw new Error('Vui lòng chọn ít nhất 1 bộ dataset để xuất.');
  }

  let framesHeader: string | null = null;
  let landmarksHeader: string | null = null;
  const mergedFrameRows: string[] = [];
  const mergedLandmarkRows: string[] = [];

  for (const ds of datasets) {
    const fLines = splitNonEmptyLines(ds.framesCsv);
    const lLines = splitNonEmptyLines(ds.landmarksCsv);

    if (fLines.length === 0 || lLines.length === 0) {
      throw new Error(`Bộ dataset "${ds.name}" thiếu dữ liệu CSV.`);
    }

    if (framesHeader === null) {
      framesHeader = fLines[0];
    } else if (fLines[0] !== framesHeader) {
      throw new Error(
        `Header của ${FRAMES_FILENAME} trong "${ds.name}" không khớp với bộ dataset đầu tiên.`,
      );
    }

    if (landmarksHeader === null) {
      landmarksHeader = lLines[0];
    } else if (lLines[0] !== landmarksHeader) {
      throw new Error(
        `Header của ${LANDMARKS_FILENAME} trong "${ds.name}" không khớp với bộ dataset đầu tiên.`,
      );
    }

    for (let i = 1; i < fLines.length; i++) {
      if (fLines[i].trim()) mergedFrameRows.push(fLines[i]);
    }
    for (let i = 1; i < lLines.length; i++) {
      if (lLines[i].trim()) mergedLandmarkRows.push(lLines[i]);
    }
  }

  const finalFrames = `${framesHeader}\n${mergedFrameRows.join('\n')}\n`;
  const finalLandmarks = `${landmarksHeader}\n${mergedLandmarkRows.join('\n')}\n`;

  const zipped = zipSync({
    [FRAMES_FILENAME]: [strToU8(finalFrames), { level: 6 }],
    [LANDMARKS_FILENAME]: [strToU8(finalLandmarks), { level: 6 }],
  });

  return {
    bytes: new Uint8Array(zipped),
    totalFrames: mergedFrameRows.length,
    totalLandmarks: mergedLandmarkRows.length,
  };
}
