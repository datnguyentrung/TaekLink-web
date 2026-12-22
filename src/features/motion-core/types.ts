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

export type Point = {
  x: number
  y: number
  z?: number
  visibility?: number
  presence?: number
}

export type Frame = {
  t: number
  aspect: number
  people: Point[][]
  world?: Point[][]
  latency: number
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

export interface MediaPipePoseOptions {
  modelAssetPath: string
  wasmRoot: string
  numPoses?: number
  delegate?: 'CPU' | 'GPU'
  minPoseDetectionConfidence?: number
  minPosePresenceConfidence?: number
  minTrackingConfidence?: number
}

export type LiveMotionStatus = 'calibrating' | 'active' | 'tracking_lost'

export interface LiveMotionUpdate {
  status: LiveMotionStatus
  frame: Frame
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
}

export interface MotionSessionHandle {
  stop: () => void
  finished: Promise<void>
}
