export type CsvFileRole = 'dataset_frames' | 'pose_landmarks' | 'hand_landmarks';

export type FileSlotStatus = 'empty' | 'loading' | 'ready' | 'error';

export interface FileSlotState {
  role: CsvFileRole;
  status: FileSlotStatus;
  fileName: string | null;
  byteSize: number;
  rowCount: number;
  errorMessage: string | null;
  source: 'file' | 'zip' | null;
}

export interface FrameMeta {
  frameId: string;
  videoId: string;
  sequenceId: string;
  subjectId: string;
  frameIndex: number;
  timestampMs: number;
  poseDetected: boolean;
  stanceLabel: string | null;
  stanceSide: string | null;
  stancePhase: string | null;
  stanceEventId: string | null;
  armLabel: string | null;
  armSide: string | null;
  armPhase: string | null;
  armEventId: string | null;
  kickLabel: string | null;
  kickSide: string | null;
  kickPhase: string | null;
  kickEventId: string | null;
}

export type TechniqueAgent = 'STANCE' | 'ARM' | 'KICK';

export interface ReplayTechniqueSpan {
  id: string;
  agent: TechniqueAgent;
  label: string;
  side: string | null;
  eventId: string | null;
  startFrame: number;
  endFrame: number;
}

export const POSE_LANDMARK_COUNT = 33;
export const HAND_LANDMARK_COUNT = 21;

export const POSE_IMAGE_STRIDE = 4; // x, y, z, visibility
export const POSE_WORLD_STRIDE = 3; // wx, wy, wz
export const HAND_IMAGE_STRIDE = 4; // x, y, z, visibility
export const HAND_WORLD_STRIDE = 3; // wx, wy, wz

/**
 * Compact typed-array representation of a single sequence for zero-GC playback.
 * Missing coordinates are encoded as NaN; original coordinates are never normalized.
 */
export interface MotionSequence {
  id: string;
  label: string;
  videoId: string;
  subjectId: string;
  frameCount: number;
  fps: number;
  durationMs: number;
  startTimestampMs: number;
  timestampsMs: Float64Array;
  frames: FrameMeta[];
  /** Length: frameCount * 33 * 4 -> [x, y, z, visibility] */
  poseImage: Float32Array;
  /** Length: frameCount * 33 * 3 -> [world_x, world_y, world_z] */
  poseWorld: Float32Array;
  /** Length: frameCount * 21 * 4 -> [x, y, z, visibility] */
  leftHandImage: Float32Array;
  /** Length: frameCount * 21 * 4 -> [x, y, z, visibility] */
  rightHandImage: Float32Array;
  /** Length: frameCount * 21 * 3 -> [world_x, world_y, world_z] */
  leftHandWorld: Float32Array;
  /** Length: frameCount * 21 * 3 -> [world_x, world_y, world_z] */
  rightHandWorld: Float32Array;
  /** Length: frameCount -> 1 if frame has at least one finite left-hand point */
  hasLeftHand: Uint8Array;
  /** Length: frameCount -> 1 if frame has at least one finite right-hand point */
  hasRightHand: Uint8Array;
  hasPoseImage: boolean;
  hasPoseWorld: boolean;
  hasPoseVisibility: boolean;
  hasHandImage: boolean;
  hasHandWorld: boolean;
  leftHandFrameCount: number;
  rightHandFrameCount: number;
}

export interface ParsedDatasetStats {
  totalFrames: number;
  poseRows: number;
  handRows: number;
  parseDurationMs: number;
}

export interface ParsedMotionDataset {
  sequences: MotionSequence[];
  warnings: string[];
  stats: ParsedDatasetStats;
}

export interface LayerVisibility {
  pose: boolean;
  leftHand: boolean;
  rightHand: boolean;
}

export type ViewMode = '2d' | '3d';

export type LandmarkGroup = 'pose' | 'leftHand' | 'rightHand';

export interface SelectedLandmark {
  group: LandmarkGroup;
  index: number;
}

export interface DatasetCsvMeta {
  role: CsvFileRole;
  fileName: string;
  byteSize: number;
  rowCount: number;
  source: 'file' | 'zip';
}

export const CSV_ROLE_ORDER: readonly CsvFileRole[] = [
  'dataset_frames',
  'pose_landmarks',
  'hand_landmarks',
];

export const CSV_ROLE_LABELS: Record<CsvFileRole, { title: string; filename: string; required: boolean; hint: string }> = {
  dataset_frames: {
    title: 'Frames & Timestamps',
    filename: 'dataset_frames.csv',
    required: true,
    hint: 'frame_id, timestamp_ms, frame_index, nhãn (tùy chọn)',
  },
  pose_landmarks: {
    title: 'Pose Landmarks (33 điểm)',
    filename: 'pose_landmarks.csv',
    required: true,
    hint: 'frame_id, landmark_index (0–32), x/y/z, world_*, visibility',
  },
  hand_landmarks: {
    title: 'Hand Landmarks (21 điểm)',
    filename: 'hand_landmarks.csv',
    required: false,
    hint: 'Tùy chọn · frame_id, hand (LEFT/RIGHT), landmark_index (0–20), world_*',
  },
};
