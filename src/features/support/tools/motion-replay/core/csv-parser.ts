import { strFromU8, unzipSync } from 'fflate';
import {
  HAND_IMAGE_STRIDE,
  HAND_LANDMARK_COUNT,
  HAND_WORLD_STRIDE,
  POSE_IMAGE_STRIDE,
  POSE_LANDMARK_COUNT,
  POSE_WORLD_STRIDE,
  type CsvFileRole,
  type FrameMeta,
  type MotionSequence,
  type ParsedMotionDataset,
} from '../types';
import { classifyCsvByHeaderAndName } from './csv-classifier';

export interface ExtractedZipCsvEntry {
  role: CsvFileRole;
  fileName: string;
  byteSize: number;
  text: string;
}

export interface ExtractedZipResult {
  files: Partial<Record<CsvFileRole, ExtractedZipCsvEntry>>;
  ignoredCsvNames: string[];
}

/**
 * Single-pass streaming CSV row iterator (RFC-4180 quotes, UTF-8 BOM, CRLF/LF).
 * Avoids allocating a giant 2D array for large datasets (100k+ rows).
 */
export function forEachCsvRow(text: string, onRow: (row: string[], rowIndex: number) => void): void {
  const start = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const len = text.length;
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let hasContent = false;
  let rowIndex = 0;

  // Fast path: most lines in landmark CSVs contain no quotes.
  let pos = start;
  while (pos < len) {
    let lineEnd = len;
    for (let i = pos; i < len; i++) {
      const code = text.charCodeAt(i);
      if (code === 10 || code === 13) {
        lineEnd = i;
        break;
      }
    }

    const line = text.slice(pos, lineEnd);
    const hasQuote = line.indexOf('"') !== -1;

    if (!hasQuote && !inQuotes) {
      if (line.length > 0 && line.trim().length > 0) {
        onRow(line.split(','), rowIndex++);
      }
      pos = lineEnd + 1;
      if (text.charCodeAt(lineEnd) === 13 && text.charCodeAt(lineEnd + 1) === 10) {
        pos++;
      }
      continue;
    }

    // Quoted RFC-4180 fallback starting from current `pos`
    for (let i = pos; i < len; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            hasContent = true;
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
          if (ch !== ' ' && ch !== '\t' && ch !== '\r' && ch !== '\n') hasContent = true;
        }
        continue;
      }

      if (ch === '"') {
        inQuotes = true;
        hasContent = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field);
        if (hasContent || row.some((c) => c.trim().length > 0)) {
          onRow(row, rowIndex++);
        }
        row = [];
        field = '';
        hasContent = false;
      } else {
        field += ch;
        if (ch !== ' ' && ch !== '\t') hasContent = true;
      }
    }

    row.push(field);
    if (hasContent || row.some((c) => c.trim().length > 0)) {
      onRow(row, rowIndex++);
    }
    return;
  }
}

function parseFiniteNumber(raw: string | undefined): number {
  if (raw === undefined) return Number.NaN;
  const trimmed = raw.trim();
  if (!trimmed) return Number.NaN;
  const lower = trimmed.toLowerCase();
  if (lower === 'null' || lower === 'nan' || lower === 'none') return Number.NaN;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : Number.NaN;
}

function normalizeLabel(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'null' || trimmed.toUpperCase() === 'NONE') {
    return null;
  }
  return trimmed;
}

function parseBoolean(raw: string | undefined, defaultValue = true): boolean {
  if (raw === undefined) return defaultValue;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return defaultValue;
  if (trimmed === 'true' || trimmed === '1' || trimmed === 'yes') return true;
  if (trimmed === 'false' || trimmed === '0' || trimmed === 'no') return false;
  return defaultValue;
}

function parseHandSide(raw: string | undefined): 'LEFT' | 'RIGHT' | null {
  if (raw === undefined) return null;
  const norm = raw.trim().toUpperCase();
  if (norm === 'LEFT' || norm === 'L' || norm === '0') return 'LEFT';
  if (norm === 'RIGHT' || norm === 'R' || norm === '1') return 'RIGHT';
  return null;
}

function buildColMap(header: readonly string[]): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < header.length; i++) {
    map.set(header[i].trim().toLowerCase(), i);
  }
  return map;
}

function computeMedianFps(timestampsMs: Float64Array): number {
  if (timestampsMs.length < 2) return 30;
  const deltas: number[] = [];
  const step = timestampsMs.length > 5000 ? Math.floor(timestampsMs.length / 5000) : 1;
  for (let i = step; i < timestampsMs.length; i += step) {
    const dt = (timestampsMs[i] - timestampsMs[i - step]) / step;
    if (dt > 0.5 && dt < 2000 && Number.isFinite(dt)) {
      deltas.push(dt);
    }
  }
  if (deltas.length === 0) return 30;
  deltas.sort((a, b) => a - b);
  const medianDt = deltas[Math.floor(deltas.length / 2)];
  return Math.max(1, Math.min(240, Math.round((1000 / medianDt) * 100) / 100));
}

function getBasename(path: string): string {
  const norm = path.replace(/\\/g, '/');
  return norm.split('/').pop() ?? path;
}

/**
 * Extracts and auto-classifies dataset CSV files from a ZIP archive.
 * Ignores folders and macOS metadata entries.
 */
export function extractCsvTextsFromZip(zipBytes: Uint8Array): ExtractedZipResult {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zipBytes);
  } catch {
    throw new Error('Không thể giải nén file ZIP. Vui lòng kiểm tra định dạng file hợp lệ.');
  }

  const files: Partial<Record<CsvFileRole, ExtractedZipCsvEntry>> = {};
  const ignoredCsvNames: string[] = [];

  for (const [entryPath, bytes] of Object.entries(entries)) {
    const normalized = entryPath.replace(/\\/g, '/');
    if (normalized.endsWith('/') || normalized.includes('__MACOSX/')) continue;
    const fileName = getBasename(normalized);
    if (!fileName.toLowerCase().endsWith('.csv') || fileName.startsWith('.')) continue;

    // Inspect only the first chunk for header classification
    const headerSample = strFromU8(bytes.subarray(0, Math.min(bytes.byteLength, 2048)));
    const role = classifyCsvByHeaderAndName(fileName, headerSample);
    if (!role) {
      ignoredCsvNames.push(fileName);
      continue;
    }

    // Prefer exact canonical name if duplicate role appears inside ZIP
    const existing = files[role];
    if (existing) {
      const canonical = `${role}.csv`;
      if (existing.fileName.toLowerCase() === canonical) continue;
    }

    files[role] = {
      role,
      fileName,
      byteSize: bytes.byteLength,
      text: strFromU8(bytes),
    };
  }

  return { files, ignoredCsvNames };
}

export interface ParseMotionDatasetInput {
  framesCsv: string;
  poseCsv: string;
  handCsv?: string | null;
}

/**
 * Parses dataset_frames.csv, pose_landmarks.csv, and optional hand_landmarks.csv
 * into compact typed-array sequences without normalizing original coordinates.
 */
export function parseMotionDataset(input: ParseMotionDatasetInput): ParsedMotionDataset {
  const startPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const warnings: string[] = [];

  if (!input.framesCsv.trim()) {
    throw new Error('dataset_frames.csv rỗng hoặc không có dữ liệu.');
  }
  if (!input.poseCsv.trim()) {
    throw new Error('pose_landmarks.csv rỗng hoặc không có dữ liệu.');
  }

  // 1. Parse dataset_frames.csv
  const groupedFrames = new Map<string, FrameMeta[]>();
  const seenFrameIds = new Set<string>();
  let duplicateFrameCount = 0;
  let missingTimestampCount = 0;
  let frameRowCount = 0;

  let fCol: Map<string, number> | null = null;
  let fIdIdx = -1;
  let fVidIdx = -1;
  let fSeqIdx = -1;
  let fSubjIdx = -1;
  let fFrameIdx = -1;
  let fTsIdx = -1;
  let fDetIdx = -1;
  let fStanceLabel = -1;
  let fStanceSide = -1;
  let fStancePhase = -1;
  let fStanceEventId = -1;
  let fArmLabel = -1;
  let fArmSide = -1;
  let fArmPhase = -1;
  let fArmEventId = -1;
  let fKickLabel = -1;
  let fKickSide = -1;
  let fKickPhase = -1;
  let fKickEventId = -1;

  forEachCsvRow(input.framesCsv, (row, rowIndex) => {
    if (rowIndex === 0) {
      fCol = buildColMap(row);
      fIdIdx = fCol.get('frame_id') ?? -1;
      fTsIdx = fCol.get('timestamp_ms') ?? -1;
      fFrameIdx = fCol.get('frame_index') ?? -1;
      if (fIdIdx < 0) {
        throw new Error('dataset_frames.csv thiếu cột bắt buộc: frame_id');
      }
      if (fTsIdx < 0 && fFrameIdx < 0) {
        throw new Error('dataset_frames.csv thiếu cột timestamp_ms hoặc frame_index');
      }
      fVidIdx = fCol.get('video_id') ?? -1;
      fSeqIdx = fCol.get('sequence_id') ?? -1;
      fSubjIdx = fCol.get('subject_id') ?? -1;
      fDetIdx = fCol.get('pose_detected') ?? -1;
      fStanceLabel = fCol.get('stance_label') ?? -1;
      fStanceSide = fCol.get('stance_side') ?? -1;
      fStancePhase = fCol.get('stance_phase') ?? -1;
      fStanceEventId = fCol.get('stance_event_id') ?? -1;
      fArmLabel = fCol.get('arm_label') ?? -1;
      fArmSide = fCol.get('arm_side') ?? -1;
      fArmPhase = fCol.get('arm_phase') ?? -1;
      fArmEventId = fCol.get('arm_event_id') ?? -1;
      fKickLabel = fCol.get('kick_label') ?? -1;
      fKickSide = fCol.get('kick_side') ?? -1;
      fKickPhase = fCol.get('kick_phase') ?? -1;
      fKickEventId = fCol.get('kick_event_id') ?? -1;
      return;
    }

    const frameId = row[fIdIdx]?.trim();
    if (!frameId) return;
    if (seenFrameIds.has(frameId)) {
      duplicateFrameCount++;
      return;
    }
    seenFrameIds.add(frameId);

    const videoId = (fVidIdx >= 0 ? row[fVidIdx]?.trim() : '') || 'VIDEO';
    const sequenceId = (fSeqIdx >= 0 ? row[fSeqIdx]?.trim() : '') || videoId || 'SEQ_0';
    const subjectId = (fSubjIdx >= 0 ? row[fSubjIdx]?.trim() : '') || '';
    const parsedFrameIndex = fFrameIdx >= 0 ? parseFiniteNumber(row[fFrameIdx]) : Number.NaN;
    const frameIndex = Number.isFinite(parsedFrameIndex) ? Math.round(parsedFrameIndex) : frameRowCount;
    const rawTs = fTsIdx >= 0 ? parseFiniteNumber(row[fTsIdx]) : Number.NaN;
    const timestampMs = Number.isFinite(rawTs) ? rawTs : Number.NaN;
    if (!Number.isFinite(timestampMs)) {
      missingTimestampCount++;
    }

    const meta: FrameMeta = {
      frameId,
      videoId,
      sequenceId,
      subjectId,
      frameIndex,
      timestampMs,
      poseDetected: fDetIdx >= 0 ? parseBoolean(row[fDetIdx], true) : true,
      stanceLabel: fStanceLabel >= 0 ? normalizeLabel(row[fStanceLabel]) : null,
      stanceSide: fStanceSide >= 0 ? normalizeLabel(row[fStanceSide]) : null,
      stancePhase: fStancePhase >= 0 ? normalizeLabel(row[fStancePhase]) : null,
      stanceEventId: fStanceEventId >= 0 ? normalizeLabel(row[fStanceEventId]) : null,
      armLabel: fArmLabel >= 0 ? normalizeLabel(row[fArmLabel]) : null,
      armSide: fArmSide >= 0 ? normalizeLabel(row[fArmSide]) : null,
      armPhase: fArmPhase >= 0 ? normalizeLabel(row[fArmPhase]) : null,
      armEventId: fArmEventId >= 0 ? normalizeLabel(row[fArmEventId]) : null,
      kickLabel: fKickLabel >= 0 ? normalizeLabel(row[fKickLabel]) : null,
      kickSide: fKickSide >= 0 ? normalizeLabel(row[fKickSide]) : null,
      kickPhase: fKickPhase >= 0 ? normalizeLabel(row[fKickPhase]) : null,
      kickEventId: fKickEventId >= 0 ? normalizeLabel(row[fKickEventId]) : null,
    };

    const groupKey = `${videoId}::${sequenceId}`;
    let list = groupedFrames.get(groupKey);
    if (!list) {
      list = [];
      groupedFrames.set(groupKey, list);
    }
    list.push(meta);
    frameRowCount++;
  });

  if (frameRowCount === 0) {
    throw new Error('dataset_frames.csv không chứa dòng frame hợp lệ nào.');
  }
  if (duplicateFrameCount > 0) {
    warnings.push(`Đã bỏ qua ${duplicateFrameCount} frame_id bị trùng lặp trong dataset_frames.csv.`);
  }
  if (missingTimestampCount > 0) {
    warnings.push(`Có ${missingTimestampCount} frame thiếu timestamp_ms — đã tự nội suy từ frame_index (mặc định 30 FPS).`);
  }

  // 2. Allocate typed-array sequences & build frame_id -> (seqIdx, localIdx) lookup
  const sequences: MotionSequence[] = [];
  const frameLookup = new Map<string, { seqIdx: number; localIdx: number }>();

  for (const [groupKey, frames] of groupedFrames.entries()) {
    // Sort strictly by frameIndex / timestamp to preserve original sequence order
    frames.sort((a, b) => {
      const aHasTs = Number.isFinite(a.timestampMs);
      const bHasTs = Number.isFinite(b.timestampMs);
      if (aHasTs && bHasTs && a.timestampMs !== b.timestampMs) {
        return a.timestampMs - b.timestampMs;
      }
      return a.frameIndex - b.frameIndex;
    });

    const count = frames.length;
    const timestampsMs = new Float64Array(count);

    // Infer missing timestamps from neighboring valid deltas or 33.333ms (30fps)
    let defaultStepMs = 1000 / 30;
    const validDeltas: number[] = [];
    for (let i = 1; i < count; i++) {
      const prev = frames[i - 1].timestampMs;
      const curr = frames[i].timestampMs;
      const di = frames[i].frameIndex - frames[i - 1].frameIndex;
      if (Number.isFinite(prev) && Number.isFinite(curr) && curr > prev && di > 0) {
        validDeltas.push((curr - prev) / di);
        if (validDeltas.length >= 200) break;
      }
    }
    if (validDeltas.length > 0) {
      validDeltas.sort((a, b) => a - b);
      defaultStepMs = validDeltas[Math.floor(validDeltas.length / 2)];
    }

    for (let i = 0; i < count; i++) {
      const f = frames[i];
      if (!Number.isFinite(f.timestampMs)) {
        if (i > 0) {
          const di = Math.max(1, f.frameIndex - frames[i - 1].frameIndex);
          f.timestampMs = timestampsMs[i - 1] + defaultStepMs * di;
        } else {
          f.timestampMs = f.frameIndex * defaultStepMs;
        }
      }
      timestampsMs[i] = f.timestampMs;
    }

    const startTimestampMs = timestampsMs[0] ?? 0;
    const endTimestampMs = timestampsMs[count - 1] ?? startTimestampMs;
    const durationMs = Math.max(0, endTimestampMs - startTimestampMs);
    const fps = computeMedianFps(timestampsMs);

    const poseImage = new Float32Array(count * POSE_LANDMARK_COUNT * POSE_IMAGE_STRIDE);
    const poseWorld = new Float32Array(count * POSE_LANDMARK_COUNT * POSE_WORLD_STRIDE);
    const leftHandImage = new Float32Array(count * HAND_LANDMARK_COUNT * HAND_IMAGE_STRIDE);
    const rightHandImage = new Float32Array(count * HAND_LANDMARK_COUNT * HAND_IMAGE_STRIDE);
    const leftHandWorld = new Float32Array(count * HAND_LANDMARK_COUNT * HAND_WORLD_STRIDE);
    const rightHandWorld = new Float32Array(count * HAND_LANDMARK_COUNT * HAND_WORLD_STRIDE);
    poseImage.fill(Number.NaN);
    poseWorld.fill(Number.NaN);
    leftHandImage.fill(Number.NaN);
    rightHandImage.fill(Number.NaN);
    leftHandWorld.fill(Number.NaN);
    rightHandWorld.fill(Number.NaN);

    const seqIdx = sequences.length;
    for (let localIdx = 0; localIdx < count; localIdx++) {
      frameLookup.set(frames[localIdx].frameId, { seqIdx, localIdx });
    }

    const first = frames[0];
    const label =
      first.videoId && first.sequenceId && first.videoId !== first.sequenceId
        ? `${first.videoId} · ${first.sequenceId}`
        : first.videoId || first.sequenceId || groupKey;

    sequences.push({
      id: groupKey,
      label,
      videoId: first.videoId,
      subjectId: first.subjectId,
      frameCount: count,
      fps,
      durationMs,
      startTimestampMs,
      timestampsMs,
      frames,
      poseImage,
      poseWorld,
      leftHandImage,
      rightHandImage,
      leftHandWorld,
      rightHandWorld,
      hasLeftHand: new Uint8Array(count),
      hasRightHand: new Uint8Array(count),
      hasPoseImage: false,
      hasPoseWorld: false,
      hasPoseVisibility: false,
      hasHandImage: false,
      hasHandWorld: false,
      leftHandFrameCount: 0,
      rightHandFrameCount: 0,
    });
  }

  // 3. Parse pose_landmarks.csv
  let poseRows = 0;
  let unknownPoseFrameCount = 0;
  let invalidPoseIndexCount = 0;

  let pIdIdx = -1;
  let pLmIdx = -1;
  let pX = -1;
  let pY = -1;
  let pZ = -1;
  let pWX = -1;
  let pWY = -1;
  let pWZ = -1;
  let pVis = -1;

  forEachCsvRow(input.poseCsv, (row, rowIndex) => {
    if (rowIndex === 0) {
      const col = buildColMap(row);
      pIdIdx = col.get('frame_id') ?? -1;
      pLmIdx = col.get('landmark_index') ?? -1;
      pX = col.get('x') ?? -1;
      pY = col.get('y') ?? -1;
      pZ = col.get('z') ?? -1;
      pWX = col.get('world_x') ?? -1;
      pWY = col.get('world_y') ?? -1;
      pWZ = col.get('world_z') ?? -1;
      pVis = col.get('visibility') ?? -1;

      if (pIdIdx < 0 || pLmIdx < 0) {
        throw new Error('pose_landmarks.csv thiếu cột bắt buộc: frame_id, landmark_index');
      }
      if ((pX < 0 || pY < 0) && (pWX < 0 || pWY < 0)) {
        throw new Error('pose_landmarks.csv phải có ít nhất cặp (x, y) hoặc (world_x, world_y).');
      }
      return;
    }

    const frameId = row[pIdIdx]?.trim();
    if (!frameId) return;
    const ref = frameLookup.get(frameId);
    if (!ref) {
      unknownPoseFrameCount++;
      return;
    }

    const lmIdx = Number(row[pLmIdx]);
    if (!Number.isInteger(lmIdx) || lmIdx < 0 || lmIdx >= POSE_LANDMARK_COUNT) {
      invalidPoseIndexCount++;
      return;
    }

    const seq = sequences[ref.seqIdx];
    const imgBase = (ref.localIdx * POSE_LANDMARK_COUNT + lmIdx) * POSE_IMAGE_STRIDE;
    const wrlBase = (ref.localIdx * POSE_LANDMARK_COUNT + lmIdx) * POSE_WORLD_STRIDE;

    if (pX >= 0 && pY >= 0) {
      const x = parseFiniteNumber(row[pX]);
      const y = parseFiniteNumber(row[pY]);
      const z = pZ >= 0 ? parseFiniteNumber(row[pZ]) : Number.NaN;
      seq.poseImage[imgBase] = x;
      seq.poseImage[imgBase + 1] = y;
      seq.poseImage[imgBase + 2] = z;
      if (Number.isFinite(x) && Number.isFinite(y)) {
        seq.hasPoseImage = true;
      }
    }

    if (pVis >= 0) {
      const vis = parseFiniteNumber(row[pVis]);
      seq.poseImage[imgBase + 3] = vis;
      if (Number.isFinite(vis)) {
        seq.hasPoseVisibility = true;
      }
    }

    if (pWX >= 0 && pWY >= 0) {
      const wx = parseFiniteNumber(row[pWX]);
      const wy = parseFiniteNumber(row[pWY]);
      const wz = pWZ >= 0 ? parseFiniteNumber(row[pWZ]) : 0;
      seq.poseWorld[wrlBase] = wx;
      seq.poseWorld[wrlBase + 1] = wy;
      seq.poseWorld[wrlBase + 2] = Number.isFinite(wz) ? wz : 0;
      if (Number.isFinite(wx) && Number.isFinite(wy)) {
        seq.hasPoseWorld = true;
      }
    }

    poseRows++;
  });

  if (unknownPoseFrameCount > 0) {
    warnings.push(`Có ${unknownPoseFrameCount} dòng trong pose_landmarks.csv không khớp với frame_id nào.`);
  }
  if (invalidPoseIndexCount > 0) {
    warnings.push(`Có ${invalidPoseIndexCount} dòng trong pose_landmarks.csv có landmark_index ngoài [0–32].`);
  }

  // 4. Parse optional hand_landmarks.csv
  let handRows = 0;
  let unknownHandFrameCount = 0;
  let invalidHandRowCount = 0;

  if (input.handCsv && input.handCsv.trim()) {
    let hIdIdx = -1;
    let hSideIdx = -1;
    let hLmIdx = -1;
    let hX = -1;
    let hY = -1;
    let hZ = -1;
    let hWX = -1;
    let hWY = -1;
    let hWZ = -1;
    let hVis = -1;

    forEachCsvRow(input.handCsv, (row, rowIndex) => {
      if (rowIndex === 0) {
        const col = buildColMap(row);
        hIdIdx = col.get('frame_id') ?? -1;
        hSideIdx = col.get('hand') ?? col.get('handedness') ?? col.get('side') ?? -1;
        hLmIdx = col.get('landmark_index') ?? -1;
        hX = col.get('x') ?? -1;
        hY = col.get('y') ?? -1;
        hZ = col.get('z') ?? -1;
        hWX = col.get('world_x') ?? -1;
        hWY = col.get('world_y') ?? -1;
        hWZ = col.get('world_z') ?? -1;
        hVis = col.get('visibility') ?? -1;

        if (hIdIdx < 0 || hSideIdx < 0 || hLmIdx < 0) {
          throw new Error('hand_landmarks.csv thiếu cột bắt buộc: frame_id, hand (hoặc handedness/side), landmark_index');
        }
        if ((hX < 0 || hY < 0) && (hWX < 0 || hWY < 0)) {
          throw new Error('hand_landmarks.csv phải có ít nhất cặp (x, y) hoặc (world_x, world_y).');
        }
        return;
      }

      const frameId = row[hIdIdx]?.trim();
      if (!frameId) return;
      const ref = frameLookup.get(frameId);
      if (!ref) {
        unknownHandFrameCount++;
        return;
      }

      const side = parseHandSide(row[hSideIdx]);
      const lmIdx = Number(row[hLmIdx]);
      if (!side || !Number.isInteger(lmIdx) || lmIdx < 0 || lmIdx >= HAND_LANDMARK_COUNT) {
        invalidHandRowCount++;
        return;
      }

      const seq = sequences[ref.seqIdx];
      const isLeft = side === 'LEFT';
      const imgBuf = isLeft ? seq.leftHandImage : seq.rightHandImage;
      const wrlBuf = isLeft ? seq.leftHandWorld : seq.rightHandWorld;
      const flagArr = isLeft ? seq.hasLeftHand : seq.hasRightHand;

      const imgBase = (ref.localIdx * HAND_LANDMARK_COUNT + lmIdx) * HAND_IMAGE_STRIDE;
      const wrlBase = (ref.localIdx * HAND_LANDMARK_COUNT + lmIdx) * HAND_WORLD_STRIDE;
      let hasFinite = false;

      if (hX >= 0 && hY >= 0) {
        const x = parseFiniteNumber(row[hX]);
        const y = parseFiniteNumber(row[hY]);
        const z = hZ >= 0 ? parseFiniteNumber(row[hZ]) : Number.NaN;
        imgBuf[imgBase] = x;
        imgBuf[imgBase + 1] = y;
        imgBuf[imgBase + 2] = z;
        if (Number.isFinite(x) && Number.isFinite(y)) {
          seq.hasHandImage = true;
          hasFinite = true;
        }
      }

      if (hVis >= 0) {
        imgBuf[imgBase + 3] = parseFiniteNumber(row[hVis]);
      }

      if (hWX >= 0 && hWY >= 0) {
        const wx = parseFiniteNumber(row[hWX]);
        const wy = parseFiniteNumber(row[hWY]);
        const wz = hWZ >= 0 ? parseFiniteNumber(row[hWZ]) : 0;
        wrlBuf[wrlBase] = wx;
        wrlBuf[wrlBase + 1] = wy;
        wrlBuf[wrlBase + 2] = Number.isFinite(wz) ? wz : 0;
        if (Number.isFinite(wx) && Number.isFinite(wy)) {
          seq.hasHandWorld = true;
          hasFinite = true;
        }
      }

      if (hasFinite && flagArr[ref.localIdx] === 0) {
        flagArr[ref.localIdx] = 1;
        if (isLeft) seq.leftHandFrameCount++;
        else seq.rightHandFrameCount++;
      }

      handRows++;
    });

    if (unknownHandFrameCount > 0) {
      warnings.push(`Có ${unknownHandFrameCount} dòng trong hand_landmarks.csv không khớp với frame_id nào.`);
    }
    if (invalidHandRowCount > 0) {
      warnings.push(`Có ${invalidHandRowCount} dòng trong hand_landmarks.csv không hợp lệ (hand hoặc landmark_index).`);
    }
  }

  const endPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    sequences,
    warnings,
    stats: {
      totalFrames: frameRowCount,
      poseRows,
      handRows,
      parseDurationMs: Math.round((endPerf - startPerf) * 10) / 10,
    },
  };
}
