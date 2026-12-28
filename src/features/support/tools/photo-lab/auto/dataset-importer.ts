import type { Side } from '../../poomsae-templates/types';
import { generateTechniqueEventId } from './alignment-labeler';
import { segmentMotionFrames } from './motion-segmentation';
import { isSupportedArmLabel, isSupportedKickLabel, isSupportedStanceLabel } from './template-loader';
import {
  DEFAULT_ADAPTIVE_CUT_CONFIG,
  type AgentType,
  type AutoVideoSession,
  type ExtractedPoseFrame,
  type PosePoint3D,
  type TechniqueEvent,
} from './types';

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

const NUM_POSE_LANDMARKS = 33;

export interface DatasetImportSummary {
  frameCount: number;
  poseDetectedCount: number;
  matchedLandmarkFrames: number;
  stanceEventCount: number;
  armEventCount: number;
  kickEventCount: number;
  videoIds: string[];
  subjectIds: string[];
}

export interface ImportedDatasetResult {
  session: AutoVideoSession;
  summary: DatasetImportSummary;
}

interface ParsedFrameRecord {
  frameId: string;
  videoId: string;
  sequenceId: string;
  subjectId: string;
  sourceFrameIndex: number;
  timestampMs: number;
  poseDetected: boolean;
  stanceLabel: string | null;
  stanceSide: string | null;
  stancePhase: string | null;
  stancePhaseRaw: string | null;
  stanceEventId: string | null;
  armLabel: string | null;
  armSide: string | null;
  armPhase: string | null;
  armPhaseRaw: string | null;
  armEventId: string | null;
  kickLabel: string | null;
  kickSide: string | null;
  kickPhase: string | null;
  kickPhaseRaw: string | null;
  kickEventId: string | null;
}

/** RFC-4180 style CSV parser supporting quoted fields, escaped quotes, CRLF/LF. */
export function parseCsvRows(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];

    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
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
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }

  row.push(field);
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }

  return rows;
}

function normalizeNullableString(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'null' || trimmed.toUpperCase() === 'NONE') {
    return null;
  }
  return trimmed;
}

/** Keeps exact phase string (including NONE, PREPARING, CHAMBER, IDK, START, EXECUTING, END, HOLD). */
function normalizeRawPhase(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'null') {
    return null;
  }
  return trimmed.toUpperCase();
}

function parseNullableNumber(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'null') return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

function createEmptyLandmark(): PosePoint3D {
  return {
    x: null,
    y: null,
    z: null,
    worldX: null,
    worldY: null,
    worldZ: null,
    visibility: null,
  };
}

function buildColumnIndex(header: readonly string[], required: readonly string[], fileLabel: string): Map<string, number> {
  const index = new Map<string, number>();
  header.forEach((col, i) => {
    index.set(col.trim(), i);
  });

  const missing = required.filter((col) => !index.has(col));
  if (missing.length > 0) {
    throw new Error(`${fileLabel} thiếu cột bắt buộc: ${missing.join(', ')}`);
  }

  return index;
}

function parsePoseLandmarksByFrame(csvText: string): Map<string, PosePoint3D[]> {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('pose_landmarks.csv không có dữ liệu.');
  }

  const col = buildColumnIndex(rows[0], REQUIRED_LANDMARK_COLUMNS, 'pose_landmarks.csv');
  const frameIdIdx = col.get('frame_id')!;
  const lmIdxCol = col.get('landmark_index')!;
  const xIdx = col.get('x')!;
  const yIdx = col.get('y')!;
  const zIdx = col.get('z')!;
  const wxIdx = col.get('world_x')!;
  const wyIdx = col.get('world_y')!;
  const wzIdx = col.get('world_z')!;
  const visIdx = col.get('visibility')!;

  const byFrame = new Map<string, PosePoint3D[]>();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const frameId = r[frameIdIdx]?.trim();
    if (!frameId) continue;
    const lmIdx = Number(r[lmIdxCol]);
    if (!Number.isInteger(lmIdx) || lmIdx < 0 || lmIdx >= NUM_POSE_LANDMARKS) continue;

    let list = byFrame.get(frameId);
    if (!list) {
      list = Array.from({ length: NUM_POSE_LANDMARKS }, () => createEmptyLandmark());
      byFrame.set(frameId, list);
    }

    list[lmIdx] = {
      x: parseNullableNumber(r[xIdx]),
      y: parseNullableNumber(r[yIdx]),
      z: parseNullableNumber(r[zIdx]),
      worldX: parseNullableNumber(r[wxIdx]),
      worldY: parseNullableNumber(r[wyIdx]),
      worldZ: parseNullableNumber(r[wzIdx]),
      visibility: parseNullableNumber(r[visIdx]),
    };
  }

  return byFrame;
}

function parseDatasetFrameRecords(csvText: string): ParsedFrameRecord[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('dataset_frames.csv không có dữ liệu.');
  }

  const col = buildColumnIndex(rows[0], REQUIRED_FRAME_COLUMNS, 'dataset_frames.csv');
  const get = (r: string[], name: string): string | undefined => {
    const idx = col.get(name);
    return idx === undefined ? undefined : r[idx];
  };

  const records: ParsedFrameRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const frameId = get(r, 'frame_id')?.trim();
    if (!frameId) continue;

    const rawFrameIndex = Number(get(r, 'frame_index'));
    const rawTs = Number(get(r, 'timestamp_ms'));
    const rawDetected = (get(r, 'pose_detected') ?? '').trim().toLowerCase();

    records.push({
      frameId,
      videoId: get(r, 'video_id')?.trim() || 'VIDEO',
      sequenceId: get(r, 'sequence_id')?.trim() || 'SEQ',
      subjectId: get(r, 'subject_id')?.trim() || 'UNKNOWN',
      sourceFrameIndex: Number.isFinite(rawFrameIndex) ? rawFrameIndex : i - 1,
      timestampMs: Number.isFinite(rawTs) ? rawTs : (i - 1) * (1000 / 30),
      poseDetected: rawDetected === 'true' || rawDetected === '1',
      stanceLabel: normalizeNullableString(get(r, 'stance_label')),
      stanceSide: normalizeNullableString(get(r, 'stance_side')),
      stancePhase: normalizeNullableString(get(r, 'stance_phase'))?.toUpperCase() ?? null,
      stancePhaseRaw: normalizeRawPhase(get(r, 'stance_phase')),
      stanceEventId: normalizeNullableString(get(r, 'stance_event_id')),
      armLabel: normalizeNullableString(get(r, 'arm_label')),
      armSide: normalizeNullableString(get(r, 'arm_side')),
      armPhase: normalizeNullableString(get(r, 'arm_phase'))?.toUpperCase() ?? null,
      armPhaseRaw: normalizeRawPhase(get(r, 'arm_phase')),
      armEventId: normalizeNullableString(get(r, 'arm_event_id')),
      kickLabel: normalizeNullableString(get(r, 'kick_label')),
      kickSide: normalizeNullableString(get(r, 'kick_side')),
      kickPhase: normalizeNullableString(get(r, 'kick_phase'))?.toUpperCase() ?? null,
      kickPhaseRaw: normalizeRawPhase(get(r, 'kick_phase')),
      kickEventId: normalizeNullableString(get(r, 'kick_event_id')),
    });
  }

  if (records.length === 0) {
    throw new Error('dataset_frames.csv không có dòng frame hợp lệ.');
  }

  return records;
}

function isLabelSupportedForAgent(agentType: AgentType, label: string): boolean {
  if (agentType === 'STANCE') return isSupportedStanceLabel(label);
  if (agentType === 'ARM') return isSupportedArmLabel(label);
  return isSupportedKickLabel(label);
}

function normalizeSide(raw: string | null): Side | null {
  if (!raw) return null;
  const upper = raw.toUpperCase();
  if (upper === 'LEFT' || upper === 'RIGHT' || upper === 'BOTH' || upper === 'NONE') {
    return upper;
  }
  return 'NONE';
}

function reconstructTrackEvents(
  records: readonly ParsedFrameRecord[],
  agentType: AgentType,
): TechniqueEvent[] {
  const events: TechniqueEvent[] = [];
  const usedIds = new Set<string>();

  const readTrack = (rec: ParsedFrameRecord) => {
    if (agentType === 'STANCE') {
      return {
        label: rec.stanceLabel,
        side: rec.stanceSide,
        phase: rec.stancePhase,
        eventId: rec.stanceEventId,
      };
    }
    if (agentType === 'ARM') {
      return {
        label: rec.armLabel,
        side: rec.armSide,
        phase: rec.armPhase,
        eventId: rec.armEventId,
      };
    }
    return {
      label: rec.kickLabel,
      side: rec.kickSide,
      phase: rec.kickPhase,
      eventId: rec.kickEventId,
    };
  };

  interface ActiveGroup {
    eventId: string | null;
    label: string;
    side: string | null;
    startFrame: number;
    endFrame: number;
    firstEndPhaseFrame: number | null;
    lastExecutingFrame: number | null;
  }

  let current: ActiveGroup | null = null;

  const flushCurrent = () => {
    if (!current) return;
    const baseId = current.eventId ?? generateTechniqueEventId(agentType);
    let eventId = baseId;
    let suffix = 2;
    while (usedIds.has(eventId)) {
      eventId = `${baseId}_${suffix++}`;
    }
    usedIds.add(eventId);

    const completionFrame = Math.max(
      current.startFrame,
      Math.min(
        current.endFrame,
        current.firstEndPhaseFrame ?? current.lastExecutingFrame ?? current.endFrame,
      ),
    );
    const supported = isLabelSupportedForAgent(agentType, current.label);

    events.push({
      eventId,
      agentType,
      label: current.label,
      side: normalizeSide(current.side),
      startFrame: current.startFrame,
      completionFrame,
      endFrame: current.endFrame,
      ...(agentType === 'KICK' && current.endFrame > completionFrame
        ? { retractionEndFrame: current.endFrame }
        : {}),
      confidence: 1,
      matchedTemplateStep: null,
      reviewStatus: supported ? 'VERIFIED' : 'UNSUPPORTED_LABEL',
      mismatchType: supported ? 'NONE' : 'UNSUPPORTED_LABEL',
    });

    current = null;
  };

  for (let i = 0; i < records.length; i++) {
    const t = readTrack(records[i]);
    if (!t.label) {
      flushCurrent();
      continue;
    }

    const sameGroup =
      current !== null &&
      (current.eventId !== null && t.eventId !== null
        ? current.eventId === t.eventId
        : current.label === t.label && current.side === t.side && t.phase !== 'START');

    if (!sameGroup) {
      flushCurrent();
      current = {
        eventId: t.eventId,
        label: t.label,
        side: t.side,
        startFrame: i,
        endFrame: i,
        firstEndPhaseFrame: t.phase === 'END' ? i : null,
        lastExecutingFrame: t.phase === 'EXECUTING' ? i : null,
      };
      continue;
    }

    current!.endFrame = i;
    if (t.phase === 'END' && current!.firstEndPhaseFrame === null) {
      current!.firstEndPhaseFrame = i;
    } else if (t.phase === 'EXECUTING') {
      current!.lastExecutingFrame = i;
    }
  }

  flushCurrent();
  return events;
}

/**
 * Reconstructs a reviewable AutoVideoSession directly from `dataset_frames.csv`,
 * `pose_landmarks.csv`, and its matching source video URL.
 * Events and milestones are derived strictly from `dataset_frames.csv` — no template alignment.
 */
export function buildSessionFromDatasetCsv(params: {
  datasetFramesCsv: string;
  poseLandmarksCsv: string;
  videoUrl: string;
  fileName: string;
}): ImportedDatasetResult {
  const { datasetFramesCsv, poseLandmarksCsv, videoUrl, fileName } = params;

  const rawRecords = parseDatasetFrameRecords(datasetFramesCsv);
  const landmarksByFrame = parsePoseLandmarksByFrame(poseLandmarksCsv);

  // Preserve original order when timestamps match (e.g., multi-segment datasets)
  const records = rawRecords
    .map((rec, order) => ({ rec, order }))
    .sort((a, b) => a.rec.timestampMs - b.rec.timestampMs || a.order - b.order)
    .map((entry) => entry.rec);

  let matchedLandmarkFrames = 0;
  let poseDetectedCount = 0;
  const videoIdSet = new Set<string>();
  const subjectIdSet = new Set<string>();

  const frames: ExtractedPoseFrame[] = records.map((rec, idx) => {
    videoIdSet.add(rec.videoId);
    subjectIdSet.add(rec.subjectId);
    if (rec.poseDetected) poseDetectedCount++;

    const lm = landmarksByFrame.get(rec.frameId);
    if (lm) matchedLandmarkFrames++;

    return {
      frameIndex: idx,
      timestampMs: rec.timestampMs,
      poseDetected: rec.poseDetected,
      landmarks: lm ?? Array.from({ length: NUM_POSE_LANDMARKS }, () => createEmptyLandmark()),
      framePhases: {
        STANCE: rec.stancePhaseRaw,
        ARM: rec.armPhaseRaw,
        KICK: rec.kickPhaseRaw,
      },
    };
  });

  const stanceEvents = reconstructTrackEvents(records, 'STANCE');
  const armEvents = reconstructTrackEvents(records, 'ARM');
  const kickEvents = reconstructTrackEvents(records, 'KICK');
  const events = [...stanceEvents, ...armEvents, ...kickEvents].sort(
    (a, b) => a.startFrame - b.startFrame || a.agentType.localeCompare(b.agentType),
  );

  const segmentation = segmentMotionFrames(frames);
  const lastTimestampMs = frames[frames.length - 1]?.timestampMs ?? 0;
  const durationSec = Math.max(lastTimestampMs / 1000, segmentation.durationMs / 1000);
  const fps = segmentation.estimatedFps || 30;

  const session: AutoVideoSession = {
    id: `imported_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    fileName,
    videoUrl,
    videoId: records[0].videoId,
    subjectId: records[0].subjectId,
    poomsaeId: 'IMPORTED',
    durationSec,
    fps,
    frames,
    segmentation,
    events,
    combinations: [],
    segments: [],
    cutConfig: DEFAULT_ADAPTIVE_CUT_CONFIG,
    templateSteps: [],
    status: 'ready',
  };

  return {
    session,
    summary: {
      frameCount: frames.length,
      poseDetectedCount,
      matchedLandmarkFrames,
      stanceEventCount: stanceEvents.length,
      armEventCount: armEvents.length,
      kickEventCount: kickEvents.length,
      videoIds: Array.from(videoIdSet),
      subjectIds: Array.from(subjectIdSet),
    },
  };
}
