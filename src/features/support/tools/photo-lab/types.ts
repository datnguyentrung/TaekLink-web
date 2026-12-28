export type PoseModelVariant = 'full' | 'lite';
export type PoseDelegate = 'GPU' | 'CPU';

export interface CutSegment {
  id: string;
  index: number;
  startSec: number;
  endSec: number;
  videoId: string;
  sequenceId: string;
  enabled: boolean;
}

export interface DatasetFrameRow {
  frame_id: string;
  video_id: string;
  sequence_id: string;
  subject_id: string;
  frame_index: number;
  timestamp_ms: number;
  pose_detected: boolean;
}

export interface PoseLandmarkRow {
  frame_id: string;
  landmark_index: number;
  x: number | null;
  y: number | null;
  z: number | null;
  world_x: number | null;
  world_y: number | null;
  world_z: number | null;
  visibility: number | null;
}

export interface AnalysisConfig {
  subjectId: string;
  fps: number;
  modelVariant: PoseModelVariant;
  delegate: PoseDelegate;
}

export type AnalysisPhase = 'loading-model' | 'extracting' | 'packaging';

export interface AnalysisProgress {
  phase: AnalysisPhase;
  segmentIndex: number;
  totalSegments: number;
  frameIndex: number;
  totalFrames: number;
  detectedFrames: number;
  percent: number;
  message: string;
  activeDelegate: PoseDelegate;
  gpuRenderer: string | null;
  fallbackReason?: string;
}

export interface AnalysisResult {
  zipBlob: Blob;
  zipFilename: string;
  byteLength: number;
  segmentCount: number;
  frameCount: number;
  detectedFrameCount: number;
  landmarkRowCount: number;
  sampleFrames: DatasetFrameRow[];
  activeDelegate: PoseDelegate;
  gpuRenderer: string | null;
  fallbackReason?: string;
}
