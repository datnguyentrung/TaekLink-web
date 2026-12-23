import type {
  MotionEngineConfig,
  MotionEngineHandle,
  MotionEngineSample,
  MotionEvent,
  MotionEventsSummary,
  MotionId,
  MotionOutcome,
  MotionPhase,
} from '../game/adventure/contracts/mission.contracts'

import type { RefinedPose } from './pose-refinement'

export type {
  AnalysisEligibility,
  AnalysisPolicy,
  BodyRegion,
  DeepPartial,
  KinematicConfig,
  LandmarkSource,
  MotionProfileName,
  MotionProfilePreset,
  PoseRefinementConfig,
  PoseRefinementEngine,
  RecoveryConfig,
  RefinedLandmark,
  RefinedPose,
  TrackingGapPolicy,
  TrackingState,
} from './pose-refinement'
export type { OneEuroConfig, OneEuroFilter1D, OneEuroFilter3D } from './one-euro-filter'

export type {
  MotionEngineConfig,
  MotionEngineHandle,
  MotionEngineSample,
  MotionEvent,
  MotionEventsSummary,
  MotionId,
  MotionOutcome,
  MotionPhase,
}

export type Exercise = 'raise' | 'run' | 'flick' | 'swing'
export type View = 'front' | 'side' | 'mixed'
export type Side = 'left' | 'right'
export type Status = 'valid' | 'invalid' | 'unscorable'

export type LandmarkProvenance =
  | 'OBSERVED'
  | 'FILTERED'
  | 'MODEL_ESTIMATED'
  | 'PREDICTED'
  | 'MISSING'

export type Point = {
  x: number
  y: number
  z?: number
  visibility?: number
  presence?: number
  provenance?: LandmarkProvenance
}

export type Frame = {
  t: number
  aspect: number
  people: Point[][]
  world?: Point[][]
  latency: number
  /** Optional source capture timestamp in ms (monotonic, distinct from completion time). */
  sourceTimeMs?: number
  /** Optional timestamp when inference finished in performance.now() ms. */
  completedAtMs?: number
  /** Optional preprocessing + transfer latency in ms. */
  preprocessLatencyMs?: number
  transferLatencyMs?: number
  /** Optional landmark provenance per index for the primary person. */
  provenance?: LandmarkProvenance[]
}

export type Config = {
  exercise: Exercise
  view: View
  version: string
  confidence: number
  smoothing: number
  start: number
  target: number
  reset: number
  minMs: number
  maxMs: number
  amplitude: number
}

export type Mark = {
  start: number
  peak: number
  end: number
  side: Side
  status: Status
  reason: string
}

export type Rep = Mark & { metrics: Record<string, number> }

export type Sample = {
  t: number
  points: Point[]
  confidence: number
  issue: string
  feedback: string
  phase: string
  side: Side
  joint: number
  targetY: number
  height: number
  angle: number
  reached: boolean
  events: Rep[]
  /** Refined pose output (raw + smoothed/predicted landmarks with provenance) for rendering & debugging. */
  refinedPose?: RefinedPose
}

export type PoseSource = TexImageSource | HTMLVideoElement | HTMLCanvasElement

export interface PoseDetector {
  detect(source: PoseSource, tMs: number): Frame
  close(): void
}

export type ModelVariant = 'lite' | 'full'
export type DelegateMode = 'GPU' | 'CPU'
export type WorkerMode = 'worker' | 'main-thread'
export type PerformanceProfileName = 'performance' | 'balanced' | 'economy'
export type DropReason =
  | 'scheduler_replaced'
  | 'camera_dropped'
  | 'duplicate_ts'
  | 'inference_error'
  | 'invalid_source'

export interface RuntimeConfig {
  modelVariant: ModelVariant
  modelAssetPath: string
  wasmRoot: string
  delegate: DelegateMode
  workerMode: WorkerMode
  inferenceWidth: number
  inferenceHeight: number
  targetCameraFps: number
  targetRenderFps: number
  profile: PerformanceProfileName
  benchmarkMs?: number
  fromCache?: boolean
}

export interface MediaPipePoseOptions {
  modelAssetPath: string
  wasmRoot: string
  /** Load the ES-module WASM loader (required inside a module Web Worker, where classic importScripts is unavailable). */
  useModuleLoader?: boolean
  numPoses?: number
  delegate?: DelegateMode
  /** Optional preferred model variant label for telemetry/logging. */
  modelVariant?: ModelVariant
  minPoseDetectionConfidence?: number
  minPosePresenceConfidence?: number
  minTrackingConfidence?: number
}

export interface PoseRefinementOptions {
  /** Base min cutoff frequency (Hz) when stationary. Lower = smoother. */
  minCutoff?: number
  /** Speed coefficient for One Euro Filter. Higher = less lag on fast motion. */
  beta?: number
  /** Derivative cutoff frequency (Hz). */
  dCutoff?: number
  /** Minimum visibility/presence confidence to accept an observed landmark. */
  minConfidence?: number
  /** Maximum consecutive ms a missing landmark may be extrapolated for display. */
  maxOcclusionMs?: number
  /** Enable motion-jump and bone-stretch outlier guards. */
  enableOutlierGuards?: boolean
}

export interface PredictionOptions {
  /** Minimum prediction horizon in ms. */
  minHorizonMs?: number
  /** Maximum prediction horizon in ms (recommended 20-40ms). */
  maxHorizonMs?: number
  /** Alpha-Beta filter gains for velocity smoothing. */
  alpha?: number
  beta?: number
  /** Stop predicting if pose age exceeds this value in ms. */
  maxPoseAgeMs?: number
  /** Minimum confidence required to enable prediction. */
  minConfidence?: number
}

export interface ProvenanceCounts {
  OBSERVED: number
  FILTERED: number
  MODEL_ESTIMATED: number
  PREDICTED: number
  MISSING: number
}

export interface DualPoseOutput {
  /** Raw pose stream from single MediaPipe inference. */
  raw: Frame
  /** Visual pipeline: adaptive smoothing + occlusion recovery + bounded prediction. */
  visual: Frame
  /** Assessment pipeline: observed / lightly filtered reliable landmarks only. */
  assessment: Frame
  /** Per-landmark provenance for the visual stream (primary person). */
  visualProvenance: LandmarkProvenance[]
  /** Per-landmark provenance for the assessment stream (primary person). */
  assessmentProvenance: LandmarkProvenance[]
  /** Summary counts for telemetry. */
  provenanceCounts: ProvenanceCounts
  /** Refinement + prediction processing latency in ms. */
  refinementLatencyMs: number
  /** Whether the assessment frame contains purely predicted/unreliable peak data. */
  hasReliableRequiredLandmarks: boolean
  /** Current tracking pose age in ms when computed. */
  poseAgeMs: number
}

export interface ProfileSwitchEvent {
  t: number
  from: PerformanceProfileName
  to: PerformanceProfileName
  reason: string
}

export interface TelemetrySnapshot {
  enabled: boolean
  elapsedMs: number
  sourceFps: number
  capturedFrames: number
  processedFrames: number
  droppedFrames: number
  droppedByReason: Record<DropReason, number>
  inferenceFps: number
  renderFps: number
  latencyMs: {
    capture: number
    preprocess: number
    transfer: number
    inference: number
    refinement: number
    assessment: number
    render: number
    endToEnd: number
    p50: number
    p95: number
    p99: number
    max: number
  }
  poseAgeMs: number
  sampleIntervalMs: {
    avg: number
    maxGap: number
  }
  runtime: {
    model: ModelVariant
    delegate: DelegateMode
    workerMode: WorkerMode
    profile: PerformanceProfileName
    inferenceWidth: number
    inferenceHeight: number
  }
  profileSwitches: ProfileSwitchEvent[]
  landmarkConfidenceAvg: number
  provenance: ProvenanceCounts
  reps: {
    total: number
    valid: number
    invalid: number
    unscorable: number
    rejectionReasons: Record<string, number>
  }
  trackingInsufficient: boolean
}

export type LiveMotionStatus = 'calibrating' | 'active' | 'tracking_lost'

export interface LiveMotionUpdate {
  status: LiveMotionStatus
  frame: Frame
  /** Optional smoothed/predicted frame specifically for visual overlay rendering. */
  visualFrame?: Frame
  sample: Sample
  reps: Rep[]
  events: MotionEvent[]
  prompt: string
  countdown?: number
  startedAt?: number
  processed: number
  dropped: number
  fps: number
  cameraFps?: number
  delegate?: DelegateMode
  workerMode?: WorkerMode
  modelVariant?: ModelVariant
  profile?: PerformanceProfileName
  droppedByReason?: Record<DropReason, number>
  telemetry?: TelemetrySnapshot
}

export interface MotionSessionOptions {
  video: HTMLVideoElement
  config: Config
  pose: PoseDetector
  facingMode?: 'user' | 'environment'
  sourceVideoUrl?: string
  calibrationMs?: number
  onUpdate: (update: LiveMotionUpdate) => void
  signal?: AbortSignal
  getRotation?: () => number
  preferFastCapture?: boolean
  fastExposure?: boolean
  /** Optional cap on inference frame edge (e.g. 720, 480, 360). */
  maxInferenceEdge?: number
  /** Optional callback to run dual visual/assessment pipeline on raw frames. */
  enableDualPipeline?: boolean
  /** Optional telemetry toggle. */
  enableTelemetry?: boolean
  /** Optional metadata for telemetry reporting. */
  runtimeMeta?: Partial<TelemetrySnapshot['runtime']>
  /** Optional throttled UI update handler; if omitted, onUpdate fires on every processed frame. */
  onVisualUpdate?: (update: LiveMotionUpdate) => void
}

export interface MotionSessionHandle {
  stop: () => void
  finished: Promise<void>
}
