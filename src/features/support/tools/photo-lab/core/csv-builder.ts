import { strToU8, zipSync, type Zippable } from 'fflate';
import type { DatasetFrameRow, PoseLandmarkRow } from '../types';
import { generateUniqueToken } from './id-generator';

export const DATASET_FRAMES_HEADER =
  'frame_id,video_id,sequence_id,subject_id,frame_index,timestamp_ms,pose_detected,stance_label,stance_side,stance_phase,stance_event_id,arm_label,arm_side,arm_phase,arm_event_id,kick_label,kick_side,kick_phase,kick_event_id';

export const POSE_LANDMARKS_HEADER =
  'frame_id,landmark_index,x,y,z,world_x,world_y,world_z,visibility';

function escapeCsvField(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function formatLandmarkValue(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return 'null';
  }
  return value.toFixed(6);
}

export function serializeDatasetFramesCsv(rows: readonly DatasetFrameRow[]): string {
  const lines = new Array<string>(rows.length + 1);
  lines[0] = DATASET_FRAMES_HEADER;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const timestamp = Number.isFinite(row.timestamp_ms) ? String(Math.round(row.timestamp_ms * 1000) / 1000) : '0';
    // Columns 8..19 (stance_*, arm_*, kick_*) must remain completely empty.
    lines[i + 1] =
      `${escapeCsvField(row.frame_id)},` +
      `${escapeCsvField(row.video_id)},` +
      `${escapeCsvField(row.sequence_id)},` +
      `${escapeCsvField(row.subject_id)},` +
      `${row.frame_index},` +
      `${timestamp},` +
      `${row.pose_detected ? 'true' : 'false'}` +
      ',,,,,,,,,,,,';
  }

  return lines.join('\n');
}

export function serializePoseLandmarksCsv(rows: readonly PoseLandmarkRow[]): string {
  const lines = new Array<string>(rows.length + 1);
  lines[0] = POSE_LANDMARKS_HEADER;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    lines[i + 1] =
      `${escapeCsvField(row.frame_id)},` +
      `${row.landmark_index},` +
      `${formatLandmarkValue(row.x)},` +
      `${formatLandmarkValue(row.y)},` +
      `${formatLandmarkValue(row.z)},` +
      `${formatLandmarkValue(row.world_x)},` +
      `${formatLandmarkValue(row.world_y)},` +
      `${formatLandmarkValue(row.world_z)},` +
      `${formatLandmarkValue(row.visibility)}`;
  }

  return lines.join('\n');
}

function sanitizeVideoEntryName(filename: string): string {
  const base = filename.split(/[/\\]/).pop()?.trim() ?? '';
  const cleaned = base.replace(/\p{Cc}/gu, '').trim();
  if (!cleaned) {
    return 'source_video.mp4';
  }
  if (cleaned === 'dataset_frames.csv' || cleaned === 'pose_landmarks.csv') {
    return `video_${cleaned}`;
  }
  return cleaned;
}

export interface SourceVideoEntry {
  filename: string;
  data: Uint8Array;
}

export function buildDatasetZip(
  frames: readonly DatasetFrameRow[],
  landmarks: readonly PoseLandmarkRow[],
  sourceVideo?: SourceVideoEntry,
): { blob: Blob; filename: string; byteLength: number } {
  const framesCsv = serializeDatasetFramesCsv(frames);
  const landmarksCsv = serializePoseLandmarksCsv(landmarks);

  const files: Zippable = {
    'dataset_frames.csv': [strToU8(framesCsv), { level: 6 }],
    'pose_landmarks.csv': [strToU8(landmarksCsv), { level: 6 }],
  };

  if (sourceVideo) {
    files[sanitizeVideoEntryName(sourceVideo.filename)] = [sourceVideo.data, { level: 0 }];
  }

  const zipped = zipSync(files);

  const bytes = new Uint8Array(zipped);
  const blob = new Blob([bytes], { type: 'application/zip' });
  const filename = `pose-dataset-${generateUniqueToken()}.zip`;

  return {
    blob,
    filename,
    byteLength: bytes.byteLength,
  };
}
