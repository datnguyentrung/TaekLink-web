import { strToU8, zipSync } from 'fflate';
import { serializeExtendedDatasetFramesCsv } from '../auto/auto-export';
import type { ExtendedDatasetFrameRow } from '../auto/types';
import { serializePoseLandmarksCsv } from '../core/csv-builder';
import { formatFrameId, generateUniqueToken } from '../core/id-generator';
import type { PoseLandmarkRow } from '../types';
import {
  buildTimelineChips,
  estimateSmoothingDelayFrames,
  type TimelineChip,
} from './timeline-reconciler';
import {
  LOW_CONFIDENCE_LABEL,
  type ModelRunState,
  type PredictionViewMode,
  type SmoothingConfig,
  type StreamLandmarkFrame,
} from './types';

function resolvePhase(chip: TimelineChip, frameIndex: number): string {
  if (chip.isNone) return 'NONE';
  if (frameIndex === chip.startFrame) return 'START';
  if (frameIndex === chip.endFrame) return 'END';
  return 'EXECUTING';
}

function buildChipLookup(
  chips: readonly TimelineChip[],
  prefix: string,
  totalFrames: number,
  fillGaps: boolean,
): (TimelineChip & { eventId: string })[] {
  const byFrame = new Array<TimelineChip & { eventId: string }>(totalFrames);
  if (chips.length === 0) return byFrame;

  chips.forEach((chip, idx) => {
    const eventId = `${prefix}_${String(idx + 1).padStart(4, '0')}`;
    const start = Math.max(0, chip.startFrame);
    const end = Math.min(totalFrames - 1, chip.endFrame);
    for (let f = start; f <= end; f++) {
      byFrame[f] = { ...chip, eventId };
    }
  });

  if (fillGaps) {
    // Extend first chip backward to frame 0 (warm-up / leading frames)
    const firstValid = byFrame.findIndex((c) => Boolean(c));
    if (firstValid > 0) {
      for (let f = 0; f < firstValid; f++) {
        byFrame[f] = byFrame[firstValid];
      }
    }
    // Forward-fill any interior or trailing gaps using the previous valid chip
    for (let f = 1; f < totalFrames; f++) {
      if (!byFrame[f] && byFrame[f - 1]) {
        byFrame[f] = byFrame[f - 1];
      }
    }
  }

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
  viewMode: PredictionViewMode;
  compensateDelay: boolean;
  stride: 4 | 8;
  smoothingConfig: SmoothingConfig;
}

/**
 * Builds the exact 19-column `dataset_frames.csv` rows AND 9-column `pose_landmarks.csv` rows
 * (guaranteed 33 pose landmarks per frame) from a model's prediction timeline.
 * - Fills EVERY frame where `pose_detected = true` with a concrete model label (no null gaps
 *   from warm-up, stride boundaries, or LOW_CONFIDENCE): warm-up/leading frames inherit the
 *   earliest valid prediction, and LOW_CONFIDENCE falls back to the model's raw argmax label.
 * - Preserves `NONE` as `'NONE'` (true background / inactive).
 * - Keeps `null` only when `pose_detected = false`.
 */
export function buildInferenceDatasetRows(
  params: BuildInferenceDatasetFramesParams,
): { frameRows: ExtendedDatasetFrameRow[]; landmarkRows: PoseLandmarkRow[] } {
  const {
    model,
    frames,
    videoFileName = 'video',
    subjectId = 'INFER_LAB',
    viewMode,
    compensateDelay,
    stride,
    smoothingConfig,
  } = params;

  const totalFrames = frames.length;
  if (totalFrames === 0) return { frameRows: [], landmarkRows: [] };

  const effectiveMode: 'raw' | 'smoothed' = viewMode === 'raw' ? 'raw' : 'smoothed';
  const videoId = sanitizeFileSegment(videoFileName);
  const sequenceId = `${videoId}_${model.modelId}`;

  const buildHead = (head: 'stance' | 'arm' | 'kick') => {
    const align = {
      compensateDelay,
      smoothingExtraDelayFrames:
        effectiveMode === 'smoothed'
          ? estimateSmoothingDelayFrames(smoothingConfig, head, stride)
          : 0,
    };
    const chips = buildTimelineChips(model.predictions, head, effectiveMode, align);
    const rawChips =
      effectiveMode === 'smoothed'
        ? buildTimelineChips(model.predictions, head, 'raw', {
            compensateDelay,
            smoothingExtraDelayFrames: 0,
          })
        : chips;
    return {
      primary: buildChipLookup(chips, head.slice(0, 2).toUpperCase(), totalFrames, true),
      rawFallback: buildChipLookup(rawChips, head.slice(0, 2).toUpperCase(), totalFrames, true),
    };
  };

  const stanceByFrame = buildHead('stance');
  const armByFrame = buildHead('arm');
  const kickByFrame = buildHead('kick');

  const resolveField = (
    headLookup: {
      primary: (TimelineChip & { eventId: string })[];
      rawFallback: (TimelineChip & { eventId: string })[];
    },
    frameIndex: number,
    poseDetected: boolean,
  ): { label: string | null; side: string | null; phase: string | null; eventId: string | null } => {
    if (!poseDetected) {
      return { label: null, side: null, phase: null, eventId: null };
    }
    const chip = headLookup.primary[frameIndex];
    const fallback = headLookup.rawFallback[frameIndex];
    const chosen =
      chip && !chip.isLowConfidence && chip.label !== LOW_CONFIDENCE_LABEL
        ? chip
        : fallback && !fallback.isLowConfidence && fallback.label !== LOW_CONFIDENCE_LABEL
          ? fallback
          : chip;

    if (!chosen) {
      return { label: 'NONE', side: 'NONE', phase: 'NONE', eventId: 'NONE' };
    }
    if (chosen.isNone) {
      return { label: 'NONE', side: 'NONE', phase: 'NONE', eventId: 'NONE' };
    }
    return {
      label: chosen.label,
      side: 'NONE',
      phase: resolvePhase(chosen, frameIndex),
      eventId: chosen.eventId,
    };
  };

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
  const effectiveMode: 'raw' | 'smoothed' = params.viewMode === 'raw' ? 'raw' : 'smoothed';
  const baseName = sanitizeFileSegment(params.videoFileName ?? 'video');

  const metadata = {
    schemaVersion: 1,
    source: 'multi-model-inference-lab',
    modelId: params.model.modelId,
    displayName: params.model.metadata.display_name,
    viewMode: effectiveMode,
    compensateDelay: params.compensateDelay,
    stride: params.stride,
    filledAllPoseFrames: true,
    smoothingConfig: params.smoothingConfig,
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
  const filename = `taeklink-infer-${params.model.modelId}-${effectiveMode}-${baseName}-${generateUniqueToken()}.zip`;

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
