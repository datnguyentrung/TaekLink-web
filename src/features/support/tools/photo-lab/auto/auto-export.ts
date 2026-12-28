import { strToU8, zipSync } from 'fflate';
import {
  DATASET_FRAMES_HEADER,
  POSE_LANDMARKS_HEADER,
  serializePoseLandmarksCsv,
} from '../core/csv-builder';
import { formatFrameId, generateUniqueToken } from '../core/id-generator';
import type { PoseLandmarkRow } from '../types';
import { computeDatasetCoverageStats } from './coverage-stats';
import { isSupportedArmLabel, isSupportedKickLabel, isSupportedStanceLabel } from './template-loader';
import type {
  AdaptiveSegment,
  AgentType,
  AutoVideoSession,
  DatasetExportMode,
  ExportBundleResult,
  ExtendedDatasetFrameRow,
  TechniqueEvent,
} from './types';

function escapeCsvField(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function formatNullableCsv(value: string | null | undefined): string {
  if (value === null || value === undefined) return 'null';
  return escapeCsvField(value);
}

function resolvePhase(ev: TechniqueEvent, frameIndex: number): string {
  if (frameIndex === ev.startFrame) return 'START';
  if (frameIndex === ev.completionFrame) return 'END';
  if (frameIndex > ev.startFrame && frameIndex < ev.completionFrame) return 'EXECUTING';
  if (ev.agentType === 'KICK' && ev.retractionEndFrame && frameIndex > ev.completionFrame && frameIndex <= ev.retractionEndFrame) {
    return 'EXECUTING';
  }
  return 'HOLD';
}

function isExportableEvent(ev: TechniqueEvent, mode: DatasetExportMode): boolean {
  if (ev.reviewStatus === 'REJECTED') return false;
  if (ev.reviewStatus === 'UNSUPPORTED_LABEL') return false;
  if (!ev.label) return false;

  const supported =
    ev.agentType === 'STANCE'
      ? isSupportedStanceLabel(ev.label)
      : ev.agentType === 'ARM'
        ? isSupportedArmLabel(ev.label)
        : isSupportedKickLabel(ev.label);
  if (!supported) return false;

  if (mode === 'verified') {
    return ev.reviewStatus === 'VERIFIED';
  }
  return true;
}

function findActiveEvent(
  events: readonly TechniqueEvent[],
  agentType: AgentType,
  frameIndex: number,
  mode: DatasetExportMode,
): { event: TechniqueEvent | null; phase: string | null; maskedUnknown: boolean } {
  const overlapping = events.filter((ev) => {
    if (ev.agentType !== agentType) return false;
    if (ev.reviewStatus === 'REJECTED') return false;
    const end = ev.agentType === 'KICK' ? Math.max(ev.endFrame, ev.retractionEndFrame ?? ev.endFrame) : ev.endFrame;
    return frameIndex >= ev.startFrame && frameIndex <= end;
  });

  if (overlapping.length === 0) {
    // True background / not applicable
    return { event: null, phase: null, maskedUnknown: false };
  }

  // Prefer highest confidence / most recently started if multiple overlap
  const ev = overlapping.sort((a, b) => b.startFrame - a.startFrame || b.confidence - a.confidence)[0];

  if (!isExportableEvent(ev, mode)) {
    // Mask unknown / unverified / unsupported as null — NEVER coerce to NONE!
    return { event: null, phase: null, maskedUnknown: true };
  }

  return {
    event: ev,
    phase: resolvePhase(ev, frameIndex),
    maskedUnknown: false,
  };
}

/**
 * Serializes exact 19-column `dataset_frames.csv` for Mode Auto.
 * - Preserves `NONE` as true background / not applicable.
 * - Writes `null` for unknown / unverified / masked target fields.
 */
export function serializeExtendedDatasetFramesCsv(rows: readonly ExtendedDatasetFrameRow[]): string {
  const lines = new Array<string>(rows.length + 1);
  lines[0] = DATASET_FRAMES_HEADER;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const timestamp = Number.isFinite(r.timestamp_ms) ? String(Math.round(r.timestamp_ms * 1000) / 1000) : '0';
    lines[i + 1] = [
      escapeCsvField(r.frame_id),
      escapeCsvField(r.video_id),
      escapeCsvField(r.sequence_id),
      escapeCsvField(r.subject_id),
      String(r.frame_index),
      timestamp,
      r.pose_detected ? 'true' : 'false',
      formatNullableCsv(r.stance_label),
      formatNullableCsv(r.stance_side),
      formatNullableCsv(r.stance_phase),
      formatNullableCsv(r.stance_event_id),
      formatNullableCsv(r.arm_label),
      formatNullableCsv(r.arm_side),
      formatNullableCsv(r.arm_phase),
      formatNullableCsv(r.arm_event_id),
      formatNullableCsv(r.kick_label),
      formatNullableCsv(r.kick_side),
      formatNullableCsv(r.kick_phase),
      formatNullableCsv(r.kick_event_id),
    ].join(',');
  }

  return lines.join('\n');
}

export function buildAutoDatasetRows(
  sessions: readonly AutoVideoSession[],
  mode: DatasetExportMode,
  onlySegment?: { sessionId: string; segmentId: string },
): { frameRows: ExtendedDatasetFrameRow[]; landmarkRows: PoseLandmarkRow[] } {
  const frameRows: ExtendedDatasetFrameRow[] = [];
  const landmarkRows: PoseLandmarkRow[] = [];

  for (const session of sessions) {
    if (onlySegment && session.id !== onlySegment.sessionId) continue;

    const targetSegments: readonly AdaptiveSegment[] = onlySegment
      ? session.segments.filter((s) => s.id === onlySegment.segmentId)
      : session.segments;

    for (const seg of targetSegments) {
      for (let fIdx = seg.startFrame; fIdx <= seg.endFrame; fIdx++) {
        const frame = session.frames[fIdx];
        if (!frame) continue;

        const frameId = formatFrameId(session.videoId, frame.frameIndex);

        const st = findActiveEvent(session.events, 'STANCE', frame.frameIndex, mode);
        const ar = findActiveEvent(session.events, 'ARM', frame.frameIndex, mode);
        const kk = findActiveEvent(session.events, 'KICK', frame.frameIndex, mode);

        // If frame has no pose detected, unknown targets must stay null (never coerced to NONE)
        const poseOk = frame.poseDetected;

        frameRows.push({
          frame_id: frameId,
          video_id: session.videoId,
          sequence_id: seg.sequenceId,
          subject_id: session.subjectId,
          frame_index: frame.frameIndex,
          timestamp_ms: frame.timestampMs,
          pose_detected: poseOk,

          stance_label: !poseOk || st.maskedUnknown ? null : st.event ? st.event.label : 'NONE',
          stance_side: !poseOk || st.maskedUnknown ? null : st.event ? st.event.side : 'NONE',
          stance_phase: !poseOk || st.maskedUnknown ? null : st.event ? st.phase : 'NONE',
          stance_event_id: !poseOk || st.maskedUnknown ? null : st.event ? st.event.eventId : 'NONE',

          arm_label: !poseOk || ar.maskedUnknown ? null : ar.event ? ar.event.label : 'NONE',
          arm_side: !poseOk || ar.maskedUnknown ? null : ar.event ? ar.event.side : 'NONE',
          arm_phase: !poseOk || ar.maskedUnknown ? null : ar.event ? ar.phase : 'NONE',
          arm_event_id: !poseOk || ar.maskedUnknown ? null : ar.event ? ar.event.eventId : 'NONE',

          kick_label: !poseOk || kk.maskedUnknown ? null : kk.event ? kk.event.label : 'NONE',
          kick_side: !poseOk || kk.maskedUnknown ? null : kk.event ? kk.event.side : 'NONE',
          kick_phase: !poseOk || kk.maskedUnknown ? null : kk.event ? kk.phase : 'NONE',
          kick_event_id: !poseOk || kk.maskedUnknown ? null : kk.event ? kk.event.eventId : 'NONE',
        });

        // Guarantee exactly 33 Pose Landmark rows per frame (NO Hand Landmarks)
        for (let lmIdx = 0; lmIdx < 33; lmIdx++) {
          const lm = frame.landmarks[lmIdx];
          landmarkRows.push({
            frame_id: frameId,
            landmark_index: lmIdx,
            x: poseOk && lm ? lm.x : null,
            y: poseOk && lm ? lm.y : null,
            z: poseOk && lm ? lm.z : null,
            world_x: poseOk && lm ? lm.worldX : null,
            world_y: poseOk && lm ? lm.worldY : null,
            world_z: poseOk && lm ? lm.worldZ : null,
            visibility: poseOk && lm ? lm.visibility : null,
          });
        }
      }
    }
  }

  return { frameRows, landmarkRows };
}

export function buildAutoDatasetZip(params: {
  sessions: readonly AutoVideoSession[];
  mode: DatasetExportMode;
  onlySegment?: { sessionId: string; segmentId: string };
}): ExportBundleResult {
  const { sessions, mode, onlySegment } = params;
  const { frameRows, landmarkRows } = buildAutoDatasetRows(sessions, mode, onlySegment);
  const stats = computeDatasetCoverageStats(
    onlySegment ? sessions.filter((s) => s.id === onlySegment.sessionId) : sessions,
    frameRows,
  );

  const framesCsv = serializeExtendedDatasetFramesCsv(frameRows);
  const landmarksCsv = serializePoseLandmarksCsv(landmarkRows);

  // Separate metadata JSON keeps dataset_frames.csv (19 cols) and pose_landmarks.csv (9 cols) strictly unchanged.
  const metadata = {
    schemaVersion: 1,
    exportMode: mode,
    groundTruthEligible: mode === 'verified',
    notice:
      mode === 'verified'
        ? 'Verified Dataset: chỉ xuất các event có reviewStatus=VERIFIED. Các event chưa kiểm chứng được mask thành null.'
        : 'Draft Dataset: chỉ dùng để kiểm duyệt tiếp, KHÔNG sử dụng trực tiếp làm Ground Truth.',
    exportedAt: new Date().toISOString(),
    videos: sessions
      .filter((s) => !onlySegment || s.id === onlySegment.sessionId)
      .map((s) => ({
        videoId: s.videoId,
        fileName: s.fileName,
        subjectId: s.subjectId,
        poomsaeId: s.poomsaeId,
        durationSec: s.durationSec,
        fps: s.fps,
        cutConfig: s.cutConfig,
        segments: (onlySegment ? s.segments.filter((seg) => seg.id === onlySegment.segmentId) : s.segments),
        events: s.events,
      })),
    stats,
  };

  const zipped = zipSync(
    {
      'dataset_frames.csv': strToU8(framesCsv),
      'pose_landmarks.csv': strToU8(landmarksCsv),
      'auto_metadata.json': strToU8(JSON.stringify(metadata, null, 2)),
    },
    { level: 6 },
  );

  const bytes = new Uint8Array(zipped);
  const blob = new Blob([bytes], { type: 'application/zip' });
  const prefix = mode === 'verified' ? 'taeklink-verified' : 'taeklink-draft';
  const filename = onlySegment
    ? `${prefix}-${onlySegment.segmentId}-${generateUniqueToken()}.zip`
    : `${prefix}-batch-${generateUniqueToken()}.zip`;

  return {
    blob,
    filename,
    byteLength: bytes.byteLength,
    mode,
    frameRows,
    landmarkRows,
    stats,
  };
}

export { DATASET_FRAMES_HEADER, POSE_LANDMARKS_HEADER };
