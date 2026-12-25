import type { Point } from '@/features/motion-core';

export type PhotoLabTab = 'capture' | 'analyze' | 'compare' | 'motion';

export type CaptureModeId = 'manual' | 'gesture' | 'kick' | 'hand-strike' | 'pose-hold';

export type TechniqueGroupId =
  | 'normal'
  | 'kick'
  | 'hand'
  | 'block'
  | 'stance'
  | 'balance'
  | 'poomsae'
  | 'free'
  | 'custom';

export type BodySide = 'left' | 'right' | 'both' | 'unknown';

export type GestureState =
  | 'IDLE'
  | 'HOLDING'
  | 'COUNTDOWN'
  | 'COOLDOWN';

export type TargetHeightPreset = 'head' | 'eye' | 'chest' | 'belly' | 'custom';
export type TargetSideMode = 'left' | 'right' | 'both';

export interface CaptureTarget {
  id: 'left' | 'right';
  /** Normalized center x (0..1) in image space. */
  x: number;
  /** Normalized center y (0..1) in image space. */
  y: number;
  /** Normalized radius relative to min(width, height). */
  radius: number;
  label: string;
}

export interface TargetConfig {
  sideMode: TargetSideMode;
  heightPreset: TargetHeightPreset;
  followBodyHeight: boolean;
  /** Normalized Y used when fixed or custom (0..1). */
  customY: number;
  /** Horizontal offset from frame center (0.15..0.46). */
  horizontalOffset: number;
  /** Radius in normalized units (0.04..0.18). */
  radius: number;
  /** Detection sensitivity (low | medium | high). */
  sensitivity: 'low' | 'medium' | 'high';
}

export type GestureId = 'single-fist' | 'double-fist' | 'open-palms' | 'cross-arms';
export type GestureAction = 'photo' | 'kick' | 'burst' | 'cancel';
export interface GestureBinding {
  action: GestureAction | 'off';
  holdMs: number;
}
export interface GestureConfig {
  bindings: Record<GestureId, GestureBinding>;
  debug: boolean;
}

export interface CameraSettings {
  aspectRatio: 'auto' | '16:9' | '4:3' | '1:1' | '9:16';
  mirror: boolean;
  zoom: number;
  countdownSec: 0 | 2 | 3 | 5 | 10;
  burstCount: number;
  burstIntervalMs: number;
  poseHoldSec: 1 | 2 | 3 | 4 | 5;
  guideAudio: boolean;
  shutterAudio: boolean;
  flash: boolean;
  showSkeleton: boolean;
  showLandmarkIds: boolean;
  showGrid: boolean;
  showCenterline: boolean;
  showSafeZone: boolean;
  showTargets: boolean;
}

export interface OverlayLayers {
  originalImage: boolean;
  skeleton: boolean;
  landmarkPoints: boolean;
  landmarkIds: boolean;
  landmarkNames: boolean;
  jointAngles: boolean;
  worldAngles: boolean;
  bodyCenterline: boolean;
  shoulderLine: boolean;
  hipLine: boolean;
  groundLine: boolean;
  balanceReference: boolean;
  targetOverlay: boolean;
  annotations: boolean;
}

export interface CustomAngleMeasurement {
  id: string;
  a: number;
  b: number;
  c: number;
  label: string;
  color: string;
  use3D?: boolean;
}

export interface CustomDistanceMeasurement {
  id: string;
  a: number;
  b: number;
  label: string;
  color: string;
}

export type AnnotationTool =
  | 'select'
  | 'line'
  | 'hline'
  | 'vline'
  | 'arrow'
  | 'circle'
  | 'rect'
  | 'target'
  | 'text';

export interface NormalizedPoint {
  x: number;
  y: number;
}

export interface AnnotationItem {
  id: string;
  type: Exclude<AnnotationTool, 'select'>;
  color: string;
  p1: NormalizedPoint;
  p2?: NormalizedPoint;
  text?: string;
}

export interface CalibrationConfig {
  enabled: boolean;
  referenceLengthCm: number;
  p1: NormalizedPoint | null;
  p2: NormalizedPoint | null;
}

export interface PhotoMetadata {
  id: string;
  sessionId: string;
  title: string;
  createdAt: number;
  captureMode: CaptureModeId;
  techniqueGroup: TechniqueGroupId;
  techniqueName?: string;
  side: BodySide;
  width: number;
  height: number;
  mirrored: boolean;
  favorite: boolean;
  tags: string[];
  note: string;
  albumId: string | null;
  analysisStatus: 'analyzed' | 'no-pose' | 'pending';
  hasWorldLandmarks: boolean;
  burstId?: string;
  burstIndex?: number;
  isBestShot?: boolean;
  bestShotScore?: number;
  softDeletedAt?: number | null;
  /** Source capture timestamp (ms) used to keep image & pose synchronized. */
  sourceTimeMs: number;
}

export interface PhotoAnalysisRecord {
  photoId: string;
  landmarks: Point[] | null;
  worldLandmarks: Point[] | null;
  handLandmarks: Point[][] | null;
  targets: CaptureTarget[];
  customAngles: CustomAngleMeasurement[];
  customDistances: CustomDistanceMeasurement[];
  annotations: AnnotationItem[];
  calibration?: CalibrationConfig;
  aspect: number;
}

export interface BurstFrameCandidate {
  id: string;
  tMs: number;
  score: number;
  sharpnessScore: number;
  extensionScore: number;
  heightScore: number;
  confidenceScore: number;
  completenessScore: number;
  proximityScore: number;
  blob: Blob;
  width: number;
  height: number;
  landmarks: Point[] | null;
  worldLandmarks: Point[] | null;
}

export interface MotionSequence {
  id: string;
  createdAt: number;
  label: string;
  techniqueGroup: TechniqueGroupId;
  frames: BurstFrameCandidate[];
  bestFrameIndex: number;
}

export interface PhotoAlbum {
  id: string;
  name: string;
  createdAt: number;
  category?: 'stance' | 'kick' | 'custom';
}

export const DEFAULT_PHOTO_ALBUMS: readonly Omit<PhotoAlbum, 'createdAt'>[] = [
  // 10 tấn (Stances)
  { id: 'album-stance-ap-seogi', name: 'Ap Seogi', category: 'stance' },
  { id: 'album-stance-ap-gubi', name: 'Ap Gubi', category: 'stance' },
  { id: 'album-stance-dwit-gubi', name: 'Dwit Gubi', category: 'stance' },
  { id: 'album-stance-juchum-seogi', name: 'Juchum Seogi', category: 'stance' },
  { id: 'album-stance-beom-seogi', name: 'Beom Seogi', category: 'stance' },
  { id: 'album-stance-moa-seogi', name: 'Moa Seogi', category: 'stance' },
  { id: 'album-stance-naranhi-seogi', name: 'Naranhi Seogi', category: 'stance' },
  { id: 'album-stance-kkoa-seogi', name: 'Kkoa Seogi', category: 'stance' },
  { id: 'album-stance-hakdari-seogi', name: 'Hakdari Seogi', category: 'stance' },
  { id: 'album-stance-yeop-seogi', name: 'Yeop Seogi', category: 'stance' },
  // 3 đòn chân (Kicks)
  { id: 'album-kick-ap-chagi', name: 'Ap Chagi', category: 'kick' },
  { id: 'album-kick-dollyeo-chagi', name: 'Dollyeo Chagi', category: 'kick' },
  { id: 'album-kick-yeop-chagi', name: 'Yeop Chagi', category: 'kick' },
];

export interface AnalysisPreset {
  id: string;
  name: string;
  techniqueGroup: TechniqueGroupId;
  description: string;
  isBuiltIn?: boolean;
  visibleLandmarks: number[];
  angles: Omit<CustomAngleMeasurement, 'id'>[];
  distances: Omit<CustomDistanceMeasurement, 'id'>[];
  targetConfig: TargetConfig;
  minConfidence: number;
  skeletonColor: string;
  referencePoseId?: string | null;
  notes?: string;
}

export interface ReferencePoseRecord {
  id: string;
  name: string;
  techniqueGroup: TechniqueGroupId;
  createdAt: number;
  landmarks: Point[];
  worldLandmarks?: Point[];
  aspect: number;
  thumbnailBlob?: Blob;
  sourcePhotoId?: string;
}

export type ComparisonMode =
  | 'side-by-side'
  | 'overlay'
  | 'slider'
  | 'skeleton-only'
  | 'mirror';

export interface LoadedPhotoSummary extends PhotoMetadata {
  thumbnailUrl: string;
}

export const TECHNIQUE_GROUP_LABELS: Record<TechniqueGroupId, string> = {
  normal: 'Chụp thông thường',
  kick: 'Đòn chân',
  hand: 'Đòn tay',
  block: 'Đòn gạt đỡ',
  stance: 'Tấn pháp',
  balance: 'Thăng bằng',
  poomsae: 'Poomsae',
  free: 'Tư thế tự do',
  custom: 'Tùy chỉnh',
};

export const CAPTURE_MODE_LABELS: Record<CaptureModeId, string> = {
  manual: 'Thủ công',
  gesture: 'Nút chụp',
  kick: 'Đòn chân',
  'hand-strike': 'Đòn tay',
  'pose-hold': 'Giữ tư thế',
};
