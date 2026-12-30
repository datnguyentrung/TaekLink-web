import type {
  ArmLabel,
  Direction,
  KickLabel,
  Side,
  StanceLabel,
} from '../../poomsae-templates/types';
import type { DatasetFrameRow, PoseLandmarkRow } from '../types';

export type AgentType = 'STANCE' | 'ARM' | 'KICK';

export type TechniquePhase = 'START' | 'EXECUTING' | 'END' | 'HOLD' | 'NONE';

export type ReviewStatus =
  | 'AUTO_PROPOSED'
  | 'NEEDS_REVIEW'
  | 'VERIFIED'
  | 'REJECTED'
  | 'UNSUPPORTED_LABEL';

export type CollectorMode = 'manual' | 'auto' | 'gpu-batch' | 'inference-lab';

export type DatasetExportMode = 'verified' | 'draft';

export interface PosePoint3D {
  x: number | null;
  y: number | null;
  z: number | null;
  worldX: number | null;
  worldY: number | null;
  worldZ: number | null;
  visibility: number | null;
}

export interface ExtractedPoseFrame {
  frameIndex: number;
  timestampMs: number;
  poseDetected: boolean;
  landmarks: PosePoint3D[];
  /** Exact per-frame phase strings imported from dataset_frames.csv (e.g. START, PREPARING, CHAMBER, EXECUTING, END, HOLD, IDK, NONE). */
  framePhases?: {
    STANCE: string | null;
    ARM: string | null;
    KICK: string | null;
  };
}

export interface TemplateStep {
  poomsaeId: string;
  stepIndex: number;
  stanceLabel: string;
  stanceSide: string;
  armLabel: string;
  armSide: string;
  kickLabel: string;
  kickSide: string;
  direction: string;
  stanceSupported: boolean;
  armSupported: boolean;
  kickSupported: boolean;
  sideSupported: {
    stance: boolean;
    arm: boolean;
    kick: boolean;
  };
  directionSupported: boolean;
}

export interface TemplateValidationIssue {
  line: number;
  poomsaeId: string;
  stepIndex: number | null;
  field: string;
  value: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface TemplateValidationReport {
  poomsaeIds: string[];
  templatesById: Record<string, TemplateStep[]>;
  totalRows: number;
  valid: boolean;
  issues: TemplateValidationIssue[];
  unsupportedLabels: {
    stance: string[];
    arm: string[];
    kick: string[];
  };
}

export interface MotionGroupFrameMetrics {
  frameIndex: number;
  timestampMs: number;
  upperVelocity: number;
  lowerVelocity: number;
  rootVelocity: number;
  upperAngularVelocity: number;
  lowerAngularVelocity: number;
  rootHeadingVelocity: number;
  upperEnergy: number;
  lowerEnergy: number;
  rootEnergy: number;
  upperActive: boolean;
  lowerActive: boolean;
  rootActive: boolean;
  upperStable: boolean;
  lowerStable: boolean;
  rootStable: boolean;
  occludedUpper: boolean;
  occludedLower: boolean;
  occludedRoot: boolean;
  isChangePoint: boolean;
}

export interface MotionSpan {
  id: string;
  group: 'upper' | 'lower' | 'root';
  side: 'LEFT' | 'RIGHT' | 'BOTH' | 'NONE';
  startFrame: number;
  peakFrame: number;
  completionFrame: number;
  endFrame: number;
  peakVelocity: number;
  peakEnergy: number;
  confidence: number;
  occludedRatio: number;
}

export interface MotionSegmentationResult {
  frameCount: number;
  durationMs: number;
  estimatedFps: number;
  metrics: MotionGroupFrameMetrics[];
  upperSpans: MotionSpan[];
  lowerSpans: MotionSpan[];
  rootSpans: MotionSpan[];
  changePointFrames: number[];
  thresholds: {
    upperHigh: number;
    upperLow: number;
    lowerHigh: number;
    lowerLow: number;
    rootHigh: number;
    rootLow: number;
  };
  missingLandmarkRatio: number;
}

export type TechniqueLabel = StanceLabel | ArmLabel | KickLabel | string;

export interface TechniqueEvent {
  eventId: string;
  agentType: AgentType;
  /** Observed / proposed label. Raw unsupported label is preserved without coercion. */
  label: TechniqueLabel | null;
  /** Anatomical side strictly derived from MediaPipe left/right landmark indices. */
  side: Side | null;
  startFrame: number;
  completionFrame: number;
  endFrame: number;
  /** For kicks: frame when the kicking foot returns/lands after apex. */
  retractionEndFrame?: number;
  /** Heuristic relative confidence in [0, 1] — NOT a calibrated probability. */
  confidence: number;
  matchedTemplateStep: number | null;
  reviewStatus: ReviewStatus;
  /** Expected value from Poomsae template (kept separate from observed label). */
  expectedLabel?: string | null;
  expectedSide?: string | null;
  expectedDirection?: Direction | string | null;
  mismatchType?:
    | 'NONE'
    | 'WRONG_LABEL'
    | 'WRONG_SIDE'
    | 'MISSING_STEP'
    | 'EXTRA_EVENT'
    | 'UNSUPPORTED_LABEL'
    | 'LOW_CONFIDENCE'
    | 'OCCLUDED';
  note?: string;
}

export interface CombinationGroup {
  id: string;
  index: number;
  startFrame: number;
  endFrame: number;
  startMs: number;
  endMs: number;
  eventIds: string[];
  templateSteps: number[];
  hasKick: boolean;
}

export interface AdaptiveCutConfig {
  targetDurationMs: number;
  preferredMinDurationMs: number;
  preferredMaxDurationMs: number;
  minCombinations: number;
  maxCombinations: number;
}

export const DEFAULT_ADAPTIVE_CUT_CONFIG: AdaptiveCutConfig = {
  targetDurationMs: 10_000,
  preferredMinDurationMs: 5_000,
  preferredMaxDurationMs: 15_000,
  minCombinations: 3,
  maxCombinations: 5,
};

export interface AdaptiveSegment {
  id: string;
  index: number;
  videoId: string;
  sequenceId: string;
  startFrame: number;
  endFrame: number;
  startMs: number;
  endMs: number;
  durationMs: number;
  combinationCount: number;
  combinationIds: string[];
  /** Events whose start..end overlaps this segment (may continue a stance from previous segment). */
  eventIds: string[];
  /** Stance event carried over from previous segment if cut inside a stable hold. */
  continuedStanceEventId: string | null;
  exceedsPreferredMax: boolean;
  isFinalPartial: boolean;
  cutReason: string;
}

export interface ExtendedDatasetFrameRow extends DatasetFrameRow {
  stance_label: string | null;
  stance_side: string | null;
  stance_phase: string | null;
  stance_event_id: string | null;
  arm_label: string | null;
  arm_side: string | null;
  arm_phase: string | null;
  arm_event_id: string | null;
  kick_label: string | null;
  kick_side: string | null;
  kick_phase: string | null;
  kick_event_id: string | null;
}

export interface AutoVideoSession {
  id: string;
  fileName: string;
  videoUrl: string;
  videoId: string;
  subjectId: string;
  poomsaeId: string;
  durationSec: number;
  fps: number;
  frames: ExtractedPoseFrame[];
  segmentation: MotionSegmentationResult;
  events: TechniqueEvent[];
  combinations: CombinationGroup[];
  segments: AdaptiveSegment[];
  cutConfig: AdaptiveCutConfig;
  templateSteps: TemplateStep[];
  status: 'pending' | 'analyzing' | 'ready' | 'error';
  errorMessage?: string;
}

export interface LabelCoverageItem {
  agentType: AgentType;
  label: string;
  eventCount: number;
  verifiedCount: number;
  leftCount: number;
  rightCount: number;
  bothCount: number;
  noneCount: number;
  insufficient: boolean;
  supported: boolean;
}

export interface DatasetCoverageStats {
  videoCount: number;
  subjectCount: number;
  sampleCount: number;
  frameCount: number;
  eventCount: number;
  verifiedEventCount: number;
  needsReviewEventCount: number;
  rejectedEventCount: number;
  unsupportedEventCount: number;
  verifiedRatio: number;
  missingLandmarkRatio: number;
  sideDistribution: {
    LEFT: number;
    RIGHT: number;
    BOTH: number;
    NONE: number;
    UNKNOWN: number;
  };
  phaseDistribution: {
    START: number;
    EXECUTING: number;
    END: number;
    HOLD: number;
    NONE: number;
  };
  labels: LabelCoverageItem[];
  insufficientLabels: string[];
  unsupportedLabels: string[];
}

export interface ExportBundleResult {
  blob: Blob;
  filename: string;
  byteLength: number;
  mode: DatasetExportMode;
  frameRows: ExtendedDatasetFrameRow[];
  landmarkRows: PoseLandmarkRow[];
  stats: DatasetCoverageStats;
}
