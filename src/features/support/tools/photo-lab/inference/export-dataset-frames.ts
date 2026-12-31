import { strToU8, zipSync } from 'fflate';
import { serializeExtendedDatasetFramesCsv } from '../auto/auto-export';
import type { ExtendedDatasetFrameRow } from '../auto/types';
import { serializePoseLandmarksCsv } from '../core/csv-builder';
import { formatFrameId, generateUniqueToken } from '../core/id-generator';
import type { PoseLandmarkRow } from '../types';
import type { ActionEvent, FramePrediction, ModelRunState, StreamLandmarkFrame } from './types';

interface FrameLabel {
  label: string | null;
  side: string | null;
  phase: string | null;
  eventId: string | null;
}

const NO_POSE: FrameLabel = { label: null, side: null, phase: null, eventId: null };
const BACKGROUND: FrameLabel = { label: 'NONE', side: 'NONE', phase: 'NONE', eventId: 'NONE' };

/** Phase của model -> từ vựng `*_phase` của dataset; notebook train gộp ngược lại đúng lớp cũ. */
const DATASET_PHASE: Record<string, string> = {
  PREP: 'PREPARING',
  EXECUTING: 'EXECUTING',
  END: 'END',
  MOVING: 'EXECUTING',
  HOLD: 'END',
};

/** Trải các động tác của một nhóm thành nhãn từng frame. */
function labelsByFrame(
  events: readonly ActionEvent[],
  group: 'stance' | 'arm' | 'kick',
  totalFrames: number,
  predictions: readonly FramePrediction[],
): FrameLabel[] {
  const modelPhases = new Map<number, string>();
  for (const prediction of predictions) {
    const phase = prediction.heads[group]?.phase;
    if (phase) modelPhases.set(prediction.frame_index, phase);
  }
  const byFrame = new Array<FrameLabel>(totalFrames).fill(BACKGROUND);
  events
    .filter((e) => e.group === group)
    .forEach((event, idx) => {
      const eventId = `${group.slice(0, 2).toUpperCase()}_${String(idx + 1).padStart(4, '0')}`;
      const end = Math.min(totalFrames - 1, event.end_frame);
      for (let f = Math.max(0, event.start_frame); f <= end; f++) {
        // Model có head phase: dùng phase của model, 'IDK' khi nó không chắc là đang trong động tác.
        // Model cũ: suy ra từ biên của động tác.
        const phase =
          modelPhases.size > 0
            ? (DATASET_PHASE[modelPhases.get(f) ?? ''] ?? 'IDK')
            : f === event.start_frame
              ? 'START'
              : f === event.end_frame
                ? 'END'
                : 'EXECUTING';
        byFrame[f] = { label: event.label, side: event.side, phase, eventId };
      }
    });
  return byFrame;
}

function sanitizeFileSegment(name: string): string {
  return (
    name
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'video'
  );
}

function finiteOrNull(value: number | undefined | null): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export interface BuildInferenceDatasetFramesParams {
  model: ModelRunState;
  frames: readonly StreamLandmarkFrame[];
  videoFileName?: string;
  subjectId?: string;
}

/**
 * Builds the exact 19-column `dataset_frames.csv` rows AND 9-column `pose_landmarks.csv` rows
 * (guaranteed 33 pose landmarks per frame) from the actions a model reported.
 * - Frames inside an action get its label, side, phase and event id.
 * - Every other frame with a pose is `'NONE'`; `null` only when `pose_detected = false`.
 */
export function buildInferenceDatasetRows(
  params: BuildInferenceDatasetFramesParams,
): { frameRows: ExtendedDatasetFrameRow[]; landmarkRows: PoseLandmarkRow[] } {
  const { model, frames, videoFileName = 'video', subjectId = 'INFER_LAB' } = params;

  const totalFrames = frames.length;
  if (totalFrames === 0) return { frameRows: [], landmarkRows: [] };

  const videoId = sanitizeFileSegment(videoFileName);
  const sequenceId = `${videoId}_${model.modelId}`;

  const stanceByFrame = labelsByFrame(model.events, 'stance', totalFrames, model.predictions);
  const armByFrame = labelsByFrame(model.events, 'arm', totalFrames, model.predictions);
  const kickByFrame = labelsByFrame(model.events, 'kick', totalFrames, model.predictions);
  const resolveField = (byFrame: FrameLabel[], frameIndex: number, poseDetected: boolean) =>
    poseDetected ? (byFrame[frameIndex] ?? BACKGROUND) : NO_POSE;

  const frameRows: ExtendedDatasetFrameRow[] = [];
  const landmarkRows: PoseLandmarkRow[] = [];

  for (const frame of frames) {
    const frameId = formatFrameId(videoId, frame.frameIndex);
    const st = resolveField(stanceByFrame, frame.frameIndex, frame.poseDetected);
    const ar = resolveField(armByFrame, frame.frameIndex, frame.poseDetected);
    const kk = resolveField(kickByFrame, frame.frameIndex, frame.poseDetected);

    frameRows.push({
      frame_id: frameId,
      video_id: videoId,
      sequence_id: sequenceId,
      subject_id: subjectId,
      frame_index: frame.frameIndex,
      timestamp_ms: frame.timestampMs,
      pose_detected: frame.poseDetected,
      stance_label: st.label,
      stance_side: st.side,
      stance_phase: st.phase,
      stance_event_id: st.eventId,
      arm_label: ar.label,
      arm_side: ar.side,
      arm_phase: ar.phase,
      arm_event_id: ar.eventId,
      kick_label: kk.label,
      kick_side: kk.side,
      kick_phase: kk.phase,
      kick_event_id: kk.eventId,
    });

    // Guarantee exactly 33 Pose Landmark rows per frame (reusing the exact 9-col schema)
    const imgLm = frame.imageLandmarks;
    const worldLm = frame.worldLandmarks;
    for (let lmIdx = 0; lmIdx < 33; lmIdx++) {
      if (!frame.poseDetected) {
        landmarkRows.push({
          frame_id: frameId,
          landmark_index: lmIdx,
          x: null,
          y: null,
          z: null,
          world_x: null,
          world_y: null,
          world_z: null,
          visibility: null,
        });
        continue;
      }

      const w = worldLm?.[lmIdx];
      const has4 = Boolean(imgLm && imgLm.length >= 33 * 4);
      const x = has4 ? finiteOrNull(imgLm![lmIdx * 4]) : null;
      const y = has4 ? finiteOrNull(imgLm![lmIdx * 4 + 1]) : null;
      const z = has4 ? finiteOrNull(imgLm![lmIdx * 4 + 2]) : null;
      const imgVis = has4 ? finiteOrNull(imgLm![lmIdx * 4 + 3]) : null;
      const wx = finiteOrNull(w?.[0]);
      const wy = finiteOrNull(w?.[1]);
      const wz = finiteOrNull(w?.[2]);
      const wVis = finiteOrNull(w?.[3]);

      landmarkRows.push({
        frame_id: frameId,
        landmark_index: lmIdx,
        x,
        y,
        z,
        world_x: wx,
        world_y: wy,
        world_z: wz,
        visibility: imgVis ?? wVis,
      });
    }
  }

  return { frameRows, landmarkRows };
}

export function buildDatasetFramesRowsFromInference(
  params: BuildInferenceDatasetFramesParams,
): ExtendedDatasetFrameRow[] {
  return buildInferenceDatasetRows(params).frameRows;
}

export function buildInferenceDatasetZip(params: BuildInferenceDatasetFramesParams): {
  blob: Blob;
  filename: string;
  byteLength: number;
  frameRows: ExtendedDatasetFrameRow[];
  landmarkRows: PoseLandmarkRow[];
} {
  const { frameRows, landmarkRows } = buildInferenceDatasetRows(params);
  const framesCsv = serializeExtendedDatasetFramesCsv(frameRows);
  const landmarksCsv = serializePoseLandmarksCsv(landmarkRows);
  const baseName = sanitizeFileSegment(params.videoFileName ?? 'video');

  const metadata = {
    schemaVersion: 2,
    source: 'multi-model-inference-lab',
    modelId: params.model.modelId,
    displayName: params.model.metadata.display_name,
    frameCount: frameRows.length,
    landmarkRowCount: landmarkRows.length,
    exportedAt: new Date().toISOString(),
  };

  const zipped = zipSync(
    {
      'dataset_frames.csv': strToU8(framesCsv),
      'pose_landmarks.csv': strToU8(landmarksCsv),
      'inference_metadata.json': strToU8(JSON.stringify(metadata, null, 2)),
    },
    { level: 6 },
  );

  const bytes = new Uint8Array(zipped);
  const blob = new Blob([bytes], { type: 'application/zip' });
  const filename = `taeklink-infer-${params.model.modelId}-${baseName}-${generateUniqueToken()}.zip`;

  return {
    blob,
    filename,
    byteLength: bytes.byteLength,
    frameRows,
    landmarkRows,
  };
}

export function exportDatasetZipFromInference(
  params: BuildInferenceDatasetFramesParams,
): { filename: string; frameCount: number; landmarkRowCount: number } {
  const bundle = buildInferenceDatasetZip(params);
  const url = URL.createObjectURL(bundle.blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = bundle.filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return {
    filename: bundle.filename,
    frameCount: bundle.frameRows.length,
    landmarkRowCount: bundle.landmarkRows.length,
  };
}
