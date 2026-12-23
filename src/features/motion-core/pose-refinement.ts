/**
 * Pose Refinement & Occlusion Recovery Engine (`src/features/motion-core/pose-refinement.ts`)
 *
 * Domain-independent pipeline:
 *   MediaPipe -> Raw Pose -> Pose Refinement Engine -> Refined Pose -> Renderer / Analysis
 *
 * Provides:
 * - Named Motion Profiles (RESPONSIVE / BALANCED / STABLE / PRECISION) as benchmark baselines
 * - Dual independent outputs on the same frame/timestamp (no double smoothing):
 *     - `landmarks`: render pose (smooth, allows MODEL_ESTIMATED + bounded TEMPORAL_PREDICTED)
 *     - `analysisLandmarks`: analysis pose (lighter independent filter, no TEMPORAL_PREDICTED)
 * - Confidence evaluation (visibility, presence, coord validity, temporal stability)
 * - Occlusion recovery (reusing low-visibility model-estimated landmarks when plausible)
 * - Scale-invariant bone-ratio references (boneLen / torsoLen) allowing valid 2D foreshortening
 * - Motion-aware jump validation & adaptive recovery blending
 * - Frame-rate independent timing using actual timestamp deltas
 * - Shared TrackingGapPolicy & partial-body region presets
 */

import { createOneEuroFilter3D, type OneEuroConfig, type OneEuroFilter3D } from './one-euro-filter'
import type { Frame, Point } from './types'

export type LandmarkSource =
  | 'OBSERVED'
  | 'MODEL_ESTIMATED'
  | 'TEMPORAL_PREDICTED'
  | 'UNAVAILABLE'

export type BodyRegion = 'full' | 'upper' | 'lower'

export const BODY_REGION_LANDMARKS: Record<BodyRegion, readonly number[]> = {
  upper: [11, 12, 13, 14, 15, 16, 23, 24],
  lower: [23, 24, 25, 26, 27, 28],
  full: [11, 12, 23, 24, 25, 26, 27, 28],
}

export type TrackingState = 'TRACKING' | 'RECOVERING' | 'LOST'

export type MotionProfileName = 'RESPONSIVE' | 'BALANCED' | 'STABLE' | 'PRECISION'

export interface TrackingGapPolicy {
  /** Max elapsed ms of brief tracking/confidence loss before aborting an active attempt. */
  maxBriefGapMs: number
  /** Max elapsed ms before fully interrupting active attempts and resetting engine state. */
  maxInterruptMs: number
  /** Max consecutive gap/blur frames allowed inside a brief recovery window. */
  maxConsecutiveGapFrames: number
  /** Allow MODEL_ESTIMATED landmarks to keep rep detection / peak candidates alive. */
  allowEstimatedForDetection: boolean
  /** Minimum presence required when using MODEL_ESTIMATED for detection continuity. */
  minEstimatedPresence: number
  /** Require OBSERVED evidence at peak before emitting a `valid` score. */
  requireObservedForValidScore: boolean
  /** Minimum ms after completing a rep before the same side may arm again (prevents duplicates). */
  minRearmMs: number
}

export interface RefinedLandmark {
  x: number
  y: number
  z: number
  rawVisibility: number
  rawPresence: number
  confidence: number
  source: LandmarkSource
  /** Milliseconds elapsed since the last reliable OBSERVED reading for this landmark. */
  ageMs: number
  /** Safe for visual skeleton rendering (may include estimated/predicted joints). */
  renderable: boolean
  /** Safe for strict technical analysis (high-confidence observed joint). */
  analyzable: boolean
}

export interface RefinedPose {
  t: number
  aspect: number
  /** Render pose: smoothed with `renderOneEuro`, includes bounded predicted/estimated joints. */
  landmarks: RefinedLandmark[]
  /** Analysis pose: independently filtered from raw with `analysisOneEuro`, never TEMPORAL_PREDICTED. */
  analysisLandmarks: RefinedLandmark[]
  raw: Point[]
  world?: Point[]
  trackingState: TrackingState
  overallConfidence: number
  observedCount: number
  estimatedCount: number
  predictedCount: number
  latencyMs: number
}

export interface KinematicConfig {
  /** Max allowed relative stretch above calibrated scale-invariant bone ratio. */
  maxBoneStretchRatio: number
  /**
   * @deprecated Kept as alias for `maxBoneStretchRatio` for backward compatibility.
   */
  maxBoneRatioDelta?: number
  /** Base motion-aware jump budget in torso-lengths per second when stationary. */
  baseJumpTorsoPerSec: number
  /** Additional jump budget multiplier applied to current estimated speed. */
  velocityJumpMargin: number
  /** Absolute fallback speed ceiling (normalized units / sec) before torso calibration. */
  maxJumpPerSec: number
  /** EMA alpha used when calibrating reference bone ratios from reliable OBSERVED frames. */
  boneCalibrationAlpha: number
  /** Minimum confidence required on both joints to update a bone ratio reference. */
  boneCalibrationMinConfidence: number
  /** Reject bone ratio samples deviating more than this fraction from the established ratio. */
  boneOutlierRejectRatio: number
}

export interface RecoveryConfig {
  /** Upper bound for adaptive recovery blend duration on slow/long gaps. */
  recoveryBlendMs: number
  /** Confidence at or above which recovery snaps quickly instead of blending slowly. */
  fastSnapConfidence: number
  /** Speed (normalized units / sec) above which recovery prioritizes tracking responsiveness. */
  fastSnapSpeed: number
  /** Gap duration (ms) below which brief recovery avoids peak clipping. */
  briefGapNoClipMs: number
}

export interface PoseRefinementConfig {
  profile: MotionProfileName
  observedVisibilityThreshold: number
  observedPresenceThreshold: number
  estimatedMinPresence: number
  renderConfidenceThreshold: number
  analysisConfidenceThreshold: number
  /** Maximum duration a missing landmark may be TEMPORAL_PREDICTED. */
  predictionMaxMs: number
  /** Maximum duration the whole body may remain RECOVERING when MediaPipe returns empty. */
  personLostTimeoutMs: number
  /** @deprecated Prefer `recovery.recoveryBlendMs`. */
  recoveryBlendMs: number
  /** Clamp predicted velocity magnitude (normalized units / sec). */
  maxPredictedVelocity: number
  /** Exponential damping applied to predicted velocity during occlusion. */
  velocityDecayPerSec: number
  /** Max torso centroid jump (normalized units) before assuming a person swap and resetting. */
  personSwapJumpThreshold: number
  /** One Euro baseline for the render pose (backward-compatible alias: `oneEuro`). */
  oneEuro: OneEuroConfig
  /** Independent One Euro baseline for the analysis pose (no double smoothing). */
  analysisOneEuro: OneEuroConfig
  kinematic: KinematicConfig
  recovery: RecoveryConfig
  trackingGap: TrackingGapPolicy
}

export interface MotionProfilePreset {
  oneEuro: OneEuroConfig
  analysisOneEuro: OneEuroConfig
  kinematic: Partial<KinematicConfig>
  recovery: Partial<RecoveryConfig>
  trackingGap: TrackingGapPolicy
}

/**
 * Shared baseline benchmark presets for normalized [0..1] MediaPipe coordinates.
 * Treat these as starting baselines to validate via PoseReplayHarness and real device clips.
 */
export const MOTION_PROFILES: Record<MotionProfileName, MotionProfilePreset> = {
  RESPONSIVE: {
    oneEuro: { minCutoff: 3.5, beta: 18.0, dCutoff: 1.5 },
    analysisOneEuro: { minCutoff: 7.0, beta: 34.0, dCutoff: 2.0 },
    kinematic: {
      maxBoneStretchRatio: 0.5,
      baseJumpTorsoPerSec: 10.0,
      velocityJumpMargin: 2.2,
      maxJumpPerSec: 10.5,
    },
    recovery: {
      recoveryBlendMs: 55,
      fastSnapConfidence: 0.68,
      fastSnapSpeed: 0.85,
      briefGapNoClipMs: 75,
    },
    trackingGap: {
      maxBriefGapMs: 145,
      maxInterruptMs: 300,
      maxConsecutiveGapFrames: 2,
      allowEstimatedForDetection: true,
      minEstimatedPresence: 0.55,
      requireObservedForValidScore: true,
      minRearmMs: 60,
    },
  },
  BALANCED: {
    oneEuro: { minCutoff: 2.4, beta: 12.0, dCutoff: 1.2 },
    analysisOneEuro: { minCutoff: 7.0, beta: 34.0, dCutoff: 2.0 },
    kinematic: {
      maxBoneStretchRatio: 0.45,
      baseJumpTorsoPerSec: 8.5,
      velocityJumpMargin: 2.0,
      maxJumpPerSec: 8.5,
    },
    recovery: {
      recoveryBlendMs: 90,
      fastSnapConfidence: 0.72,
      fastSnapSpeed: 1.0,
      briefGapNoClipMs: 60,
    },
    trackingGap: {
      maxBriefGapMs: 230,
      maxInterruptMs: 300,
      maxConsecutiveGapFrames: 2,
      allowEstimatedForDetection: true,
      minEstimatedPresence: 0.6,
      requireObservedForValidScore: true,
      minRearmMs: 80,
    },
  },
  STABLE: {
    oneEuro: { minCutoff: 1.4, beta: 4.0, dCutoff: 1.0 },
    analysisOneEuro: { minCutoff: 2.2, beta: 8.0, dCutoff: 1.2 },
    kinematic: {
      maxBoneStretchRatio: 0.4,
      baseJumpTorsoPerSec: 4.0,
      velocityJumpMargin: 1.75,
      maxJumpPerSec: 6.5,
    },
    recovery: {
      recoveryBlendMs: 140,
      fastSnapConfidence: 0.82,
      fastSnapSpeed: 1.5,
      briefGapNoClipMs: 35,
    },
    trackingGap: {
      maxBriefGapMs: 200,
      maxInterruptMs: 300,
      maxConsecutiveGapFrames: 2,
      allowEstimatedForDetection: false,
      minEstimatedPresence: 0.65,
      requireObservedForValidScore: true,
      minRearmMs: 100,
    },
  },
  PRECISION: {
    oneEuro: { minCutoff: 2.8, beta: 14.0, dCutoff: 1.3 },
    analysisOneEuro: { minCutoff: 7.0, beta: 32.0, dCutoff: 2.0 },
    kinematic: {
      maxBoneStretchRatio: 0.42,
      baseJumpTorsoPerSec: 5.0,
      velocityJumpMargin: 2.0,
      maxJumpPerSec: 8.0,
    },
    recovery: {
      recoveryBlendMs: 80,
      fastSnapConfidence: 0.7,
      fastSnapSpeed: 0.9,
      briefGapNoClipMs: 50,
    },
    trackingGap: {
      maxBriefGapMs: 160,
      maxInterruptMs: 300,
      maxConsecutiveGapFrames: 1,
      allowEstimatedForDetection: false,
      minEstimatedPresence: 0.7,
      requireObservedForValidScore: true,
      minRearmMs: 80,
    },
  },
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K]
}

export const DEFAULT_POSE_REFINEMENT_CONFIG: PoseRefinementConfig = {
  profile: 'BALANCED',
  observedVisibilityThreshold: 0.5,
  observedPresenceThreshold: 0.5,
  estimatedMinPresence: 0.25,
  renderConfidenceThreshold: 0.25,
  analysisConfidenceThreshold: 0.5,
  predictionMaxMs: 250,
  personLostTimeoutMs: 350,
  recoveryBlendMs: MOTION_PROFILES.BALANCED.recovery.recoveryBlendMs ?? 90,
  maxPredictedVelocity: 5.0,
  velocityDecayPerSec: 4.0,
  personSwapJumpThreshold: 0.45,
  oneEuro: { ...MOTION_PROFILES.BALANCED.oneEuro },
  analysisOneEuro: { ...MOTION_PROFILES.BALANCED.analysisOneEuro },
  kinematic: {
    maxBoneStretchRatio: 0.45,
    baseJumpTorsoPerSec: 5.5,
    velocityJumpMargin: 2.0,
    maxJumpPerSec: 8.5,
    boneCalibrationAlpha: 0.12,
    boneCalibrationMinConfidence: 0.7,
    boneOutlierRejectRatio: 0.5,
  },
  recovery: {
    recoveryBlendMs: 90,
    fastSnapConfidence: 0.72,
    fastSnapSpeed: 1.0,
    briefGapNoClipMs: 60,
  },
  trackingGap: { ...MOTION_PROFILES.BALANCED.trackingGap },
}

export interface AnalysisPolicy {
  region?: BodyRegion
  requiredLandmarks: readonly number[]
  minConfidence: number
  allowModelEstimated?: boolean
  allowTemporalPredicted?: boolean
  maxAgeMs?: number
}

export interface AnalysisEligibility {
  eligible: boolean
  confidence: number
  missingLandmarks: number[]
  unreliableLandmarks: number[]
  reason: string
}

export interface PoseRefinementEngine {
  readonly config: PoseRefinementConfig
  refine(frame: Frame): RefinedPose
  evaluateAnalysis(pose: RefinedPose, policy: AnalysisPolicy): AnalysisEligibility
  reset(): void
}

const BONE_PAIRS: readonly (readonly [number, number])[] = [
  [11, 12],
  [23, 24],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
]

const NUM_LANDMARKS = 33
const OBSERVED_BOUNDS = { min: -0.1, max: 1.1 }
const ESTIMATED_BOUNDS = { min: -0.15, max: 1.15 }

interface LandmarkHistory {
  // Render filter state
  x: number
  y: number
  z: number
  // Independent analysis filter state (no double smoothing)
  ax: number
  ay: number
  az: number
  // Velocity estimated from raw/analysis motion
  vx: number
  vy: number
  vz: number
  lastObservedAt: number
  lastUpdatedAt: number
  lastSource: LandmarkSource
  lastConfidence: number
  rawVisibility: number
  rawPresence: number
  recoveryStartAt?: number
  recoveryBlendDurationMs?: number
  renderFilter: OneEuroFilter3D
  analysisFilter: OneEuroFilter3D
}

function mergeConfig(overrides?: DeepPartial<PoseRefinementConfig>): PoseRefinementConfig {
  const profileName: MotionProfileName = overrides?.profile ?? DEFAULT_POSE_REFINEMENT_CONFIG.profile
  const preset = MOTION_PROFILES[profileName]
  const baseKinematic: KinematicConfig = {
    ...DEFAULT_POSE_REFINEMENT_CONFIG.kinematic,
    ...preset.kinematic,
    ...overrides?.kinematic,
  }
  if (overrides?.kinematic?.maxBoneRatioDelta !== undefined && overrides?.kinematic?.maxBoneStretchRatio === undefined) {
    baseKinematic.maxBoneStretchRatio = overrides.kinematic.maxBoneRatioDelta
  }
  const recovery: RecoveryConfig = {
    ...DEFAULT_POSE_REFINEMENT_CONFIG.recovery,
    ...preset.recovery,
    ...(overrides?.recoveryBlendMs !== undefined ? { recoveryBlendMs: overrides.recoveryBlendMs } : {}),
    ...overrides?.recovery,
  }
  const trackingGap: TrackingGapPolicy = {
    ...preset.trackingGap,
    ...overrides?.trackingGap,
  }
  return {
    ...DEFAULT_POSE_REFINEMENT_CONFIG,
    ...overrides,
    profile: profileName,
    recoveryBlendMs: recovery.recoveryBlendMs,
    oneEuro: {
      ...preset.oneEuro,
      ...overrides?.oneEuro,
    },
    analysisOneEuro: {
      ...preset.analysisOneEuro,
      ...overrides?.analysisOneEuro,
    },
    kinematic: baseKinematic,
    recovery,
    trackingGap,
  }
}

function dist2D(ax: number, ay: number, bx: number, by: number, aspect: number): number {
  return Math.hypot((ax - bx) * aspect, ay - by)
}

function isFinitePoint(p: Point | undefined): p is Point {
  return (
    !!p &&
    Number.isFinite(p.x) &&
    Number.isFinite(p.y) &&
    (p.z === undefined || Number.isFinite(p.z))
  )
}

function inBounds(p: Point, bounds: { min: number; max: number }): boolean {
  return p.x >= bounds.min && p.x <= bounds.max && p.y >= bounds.min && p.y <= bounds.max
}

function clampVelocity(v: number, maxV: number): number {
  return Math.max(-maxV, Math.min(maxV, v))
}

function boneKey(a: number, b: number): string {
  return `${a}-${b}`
}

function torsoCentroid(points: readonly { x: number; y: number }[]): { x: number; y: number } | null {
  const indices = [11, 12, 23, 24]
  let sx = 0
  let sy = 0
  let count = 0
  for (const idx of indices) {
    const p = points[idx]
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      sx += p.x
      sy += p.y
      count++
    }
  }
  return count >= 2 ? { x: sx / count, y: sy / count } : null
}

function computeTorsoLength(
  points: readonly ({ x: number; y: number; confidence?: number; source?: LandmarkSource } | undefined)[],
  aspect: number,
  minConfidence = 0,
): number | null {
  const ls = points[11]
  const rs = points[12]
  const lh = points[23]
  const rh = points[24]
  if (!ls || !rs || !lh || !rh) return null
  if (!Number.isFinite(ls.x + ls.y + rs.x + rs.y + lh.x + lh.y + rh.x + rh.y)) return null
  if (minConfidence > 0) {
    for (const pt of [ls, rs, lh, rh]) {
      if ((pt.confidence ?? 1) < minConfidence || (pt.source !== undefined && pt.source !== 'OBSERVED')) {
        return null
      }
    }
  }
  const mx1 = (ls.x + rs.x) / 2
  const my1 = (ls.y + rs.y) / 2
  const mx2 = (lh.x + rh.x) / 2
  const my2 = (lh.y + rh.y) / 2
  const len = dist2D(mx1, my1, mx2, my2, aspect)
  return len >= 0.05 && Number.isFinite(len) ? len : null
}

function unavailableLandmark(rawVisibility = 0, rawPresence = 0, ageMs = Infinity): RefinedLandmark {
  return {
    x: 0,
    y: 0,
    z: 0,
    rawVisibility,
    rawPresence,
    confidence: 0,
    source: 'UNAVAILABLE',
    ageMs,
    renderable: false,
    analyzable: false,
  }
}

export function createPoseRefinementEngine(
  overrides?: DeepPartial<PoseRefinementConfig>,
): PoseRefinementEngine {
  const cfg = mergeConfig(overrides)
  let history: (LandmarkHistory | undefined)[] = []
  /** Scale-invariant bone length ratios (boneLen / torsoLen). */
  let boneRatios = new Map<string, number>()
  let lastTorsoLen: number | null = null
  let lastFrameAt: number | undefined
  let lastPersonAt: number | undefined
  let lastCentroid: { x: number; y: number } | null = null
  let lastAspect = 1

  function reset() {
    history = []
    boneRatios = new Map()
    lastTorsoLen = null
    lastFrameAt = undefined
    lastPersonAt = undefined
    lastCentroid = null
    lastAspect = 1
  }

  function makeUnavailablePose(frame: Frame, startMs: number): RefinedPose {
    return {
      t: frame.t,
      aspect: frame.aspect,
      landmarks: [],
      analysisLandmarks: [],
      raw: frame.people[0] ?? [],
      world: frame.world?.[0],
      trackingState: 'LOST',
      overallConfidence: 0,
      observedCount: 0,
      estimatedCount: 0,
      predictedCount: 0,
      latencyMs: performance.now() - startMs,
    }
  }

  function predictFromHistory(
    h: LandmarkHistory,
    t: number,
    dtSec: number,
  ): RefinedLandmark | null {
    const ageMs = t - h.lastObservedAt
    if (ageMs < 0 || ageMs > cfg.predictionMaxMs) {
      return null
    }
    const decay = Math.exp(-cfg.velocityDecayPerSec * Math.max(0, dtSec))
    const vx = clampVelocity(h.vx * decay, cfg.maxPredictedVelocity)
    const vy = clampVelocity(h.vy * decay, cfg.maxPredictedVelocity)
    const vz = clampVelocity(h.vz * decay, cfg.maxPredictedVelocity)
    const x = h.x + vx * dtSec
    const y = h.y + vy * dtSec
    const z = h.z + vz * dtSec
    if (!Number.isFinite(x + y + z)) return null

    const lifeRatio = 1 - ageMs / cfg.predictionMaxMs
    const confidence = Math.max(0, Math.min(0.65, h.lastConfidence * 0.75 * lifeRatio))

    h.x = x
    h.y = y
    h.z = z
    h.vx = vx
    h.vy = vy
    h.vz = vz
    h.lastUpdatedAt = t
    h.lastSource = 'TEMPORAL_PREDICTED'

    return {
      x,
      y,
      z,
      rawVisibility: h.rawVisibility,
      rawPresence: h.rawPresence,
      confidence,
      source: 'TEMPORAL_PREDICTED',
      ageMs,
      renderable: confidence >= cfg.renderConfidenceThreshold,
      analyzable: false,
    }
  }

  /**
   * Asymmetric 2D bone validation using scale-invariant ratio (boneLen / torsoLen):
   * - Allows valid 2D foreshortening when a limb points toward the camera.
   * - Rejects implausible stretching beyond `maxBoneStretchRatio`.
   */
  function violatesBoneStretch(
    idx: number,
    x: number,
    y: number,
    aspect: number,
    torsoLen: number | null,
    currentPoints: (Point | undefined)[],
  ): boolean {
    if (!torsoLen || torsoLen < 0.05) return false
    const maxStretch = cfg.kinematic.maxBoneStretchRatio
    for (const [a, b] of BONE_PAIRS) {
      if (a !== idx && b !== idx) continue
      const refRatio = boneRatios.get(boneKey(a, b))
      if (!refRatio || refRatio < 0.05) continue
      const otherIdx = a === idx ? b : a
      const other = currentPoints[otherIdx] ?? history[otherIdx]
      if (!other || !Number.isFinite(other.x + other.y)) continue
      const candidateLen = dist2D(x, y, other.x, other.y, aspect)
      const expectedLen = refRatio * torsoLen
      if (candidateLen > expectedLen * (1 + maxStretch)) {
        return true
      }
    }
    return false
  }

  /**
   * Motion-aware jump validation: scales allowed displacement with torso size,
   * estimated velocity, and actual frame delta (frame-rate independent).
   */
  function violatesMotionJump(
    ptX: number,
    ptY: number,
    h: LandmarkHistory | undefined,
    aspect: number,
    dtSec: number,
    torsoLen: number | null,
  ): boolean {
    if (!h || dtSec <= 0.001) return false
    const displacement = dist2D(ptX, ptY, h.ax, h.ay, aspect)
    const speed = Math.hypot(h.vx * aspect, h.vy)
    const baseBudget = torsoLen
      ? torsoLen * cfg.kinematic.baseJumpTorsoPerSec
      : cfg.kinematic.maxJumpPerSec
    const allowedSpeed = Math.max(baseBudget, speed * cfg.kinematic.velocityJumpMargin)
    return displacement > Math.max(allowedSpeed * dtSec, 0.025)
  }

  function calibrateBoneRatios(landmarks: RefinedLandmark[], aspect: number) {
    const minConf = cfg.kinematic.boneCalibrationMinConfidence
    const torsoLen = computeTorsoLength(landmarks, aspect, minConf)
    if (!torsoLen) return
    lastTorsoLen = lastTorsoLen === null ? torsoLen : lastTorsoLen * 0.7 + torsoLen * 0.3
    const alpha = cfg.kinematic.boneCalibrationAlpha
    const rejectRatio = cfg.kinematic.boneOutlierRejectRatio
    for (const [a, b] of BONE_PAIRS) {
      const la = landmarks[a]
      const lb = landmarks[b]
      if (
        la?.source === 'OBSERVED' &&
        lb?.source === 'OBSERVED' &&
        la.confidence >= minConf &&
        lb.confidence >= minConf
      ) {
        const len = dist2D(la.x, la.y, lb.x, lb.y, aspect)
        const ratio = len / torsoLen
        if (ratio >= 0.05 && ratio <= 3.0 && Number.isFinite(ratio)) {
          const key = boneKey(a, b)
          const prev = boneRatios.get(key)
          if (prev === undefined) {
            boneRatios.set(key, ratio)
          } else if (Math.abs(ratio - prev) / prev <= rejectRatio) {
            // Update slightly faster when limb elongates (less foreshortened), slower when shortened
            const effectiveAlpha = ratio > prev ? Math.min(0.25, alpha * 1.5) : alpha * 0.5
            boneRatios.set(key, prev + (ratio - prev) * effectiveAlpha)
          }
        }
      }
    }
  }

  function refine(frame: Frame): RefinedPose {
    const startMs = performance.now()
    const t = frame.t
    if (!Number.isFinite(t)) {
      return makeUnavailablePose(frame, startMs)
    }

    // Reset on non-monotonic timestamp or long gap
    if (lastFrameAt !== undefined && (t < lastFrameAt || t - lastFrameAt > cfg.personLostTimeoutMs * 2)) {
      reset()
    }

    const dtMs = lastFrameAt !== undefined ? Math.max(0, t - lastFrameAt) : 33.33
    const dtSec = dtMs / 1000
    lastFrameAt = t
    lastAspect = frame.aspect || lastAspect

    const raw = frame.people[0]

    // Handle empty frame (no person detected by MediaPipe)
    if (!raw || raw.length === 0) {
      if (lastPersonAt === undefined || t - lastPersonAt > cfg.personLostTimeoutMs) {
        reset()
        return makeUnavailablePose(frame, startMs)
      }
      const landmarks: RefinedLandmark[] = new Array(NUM_LANDMARKS)
      const analysisLandmarks: RefinedLandmark[] = new Array(NUM_LANDMARKS)
      let predictedCount = 0
      let confSum = 0
      for (let i = 0; i < NUM_LANDMARKS; i++) {
        const h = history[i]
        const pred = h ? predictFromHistory(h, t, dtSec) : null
        if (pred) {
          landmarks[i] = pred
          predictedCount++
          confSum += pred.confidence
        } else {
          landmarks[i] = unavailableLandmark(h?.rawVisibility ?? 0, h?.rawPresence ?? 0)
        }
        // TEMPORAL_PREDICTED is never placed into analysisLandmarks
        analysisLandmarks[i] = unavailableLandmark(h?.rawVisibility ?? 0, h?.rawPresence ?? 0, h ? t - h.lastObservedAt : Infinity)
      }
      if (predictedCount === 0) {
        reset()
        return makeUnavailablePose(frame, startMs)
      }
      return {
        t,
        aspect: lastAspect,
        landmarks,
        analysisLandmarks,
        raw: [],
        world: undefined,
        trackingState: 'RECOVERING',
        overallConfidence: confSum / predictedCount,
        observedCount: 0,
        estimatedCount: 0,
        predictedCount,
        latencyMs: performance.now() - startMs,
      }
    }

    // Detect sudden person swap via torso centroid jump
    const nextCentroid = torsoCentroid(raw)
    if (lastCentroid && nextCentroid && dtMs < cfg.personLostTimeoutMs) {
      const jump = dist2D(nextCentroid.x, nextCentroid.y, lastCentroid.x, lastCentroid.y, lastAspect)
      if (jump > cfg.personSwapJumpThreshold) {
        reset()
        lastFrameAt = t
        lastAspect = frame.aspect || lastAspect
      }
    }
    if (nextCentroid) {
      lastCentroid = nextCentroid
    }
    lastPersonAt = t

    const frameTorsoLen = computeTorsoLength(raw, lastAspect) ?? lastTorsoLen
    const count = Math.max(NUM_LANDMARKS, raw.length)
    const landmarks: RefinedLandmark[] = new Array(count)
    const analysisLandmarks: RefinedLandmark[] = new Array(count)
    let observedCount = 0
    let estimatedCount = 0
    let predictedCount = 0
    let confSum = 0
    let activeCount = 0

    for (let i = 0; i < count; i++) {
      const pt = raw[i]
      let h = history[i]
      const rawVisibility = pt?.visibility ?? (pt ? 1 : 0)
      const rawPresence = pt?.presence ?? (pt ? 1 : 0)
      const finite = isFinitePoint(pt)
      const zVal = finite ? (pt.z ?? 0) : 0

      // 1. Classify raw landmark into OBSERVED, MODEL_ESTIMATED, or candidate for prediction
      let candidateSource: LandmarkSource = 'UNAVAILABLE'
      if (finite) {
        const isObserved =
          inBounds(pt, OBSERVED_BOUNDS) &&
          rawVisibility >= cfg.observedVisibilityThreshold &&
          rawPresence >= cfg.observedPresenceThreshold
        if (isObserved) {
          candidateSource = 'OBSERVED'
        } else if (inBounds(pt, ESTIMATED_BOUNDS) && rawPresence >= cfg.estimatedMinPresence) {
          const jumpInvalid = violatesMotionJump(pt.x, pt.y, h, lastAspect, dtSec, frameTorsoLen)
          const stretchInvalid = violatesBoneStretch(i, pt.x, pt.y, lastAspect, frameTorsoLen, raw)
          if (!jumpInvalid && !stretchInvalid) {
            candidateSource = 'MODEL_ESTIMATED'
          }
        }
      }

      if (candidateSource === 'OBSERVED' || candidateSource === 'MODEL_ESTIMATED') {
        const ptX = pt!.x
        const ptY = pt!.y
        const rawConf =
          candidateSource === 'OBSERVED'
            ? Math.min(rawVisibility, rawPresence)
            : Math.min(
                0.65,
                Math.max(rawPresence * 0.75, Math.min(rawVisibility, rawPresence) * 0.9 + 0.15),
              )

        if (!h) {
          const renderFilter = createOneEuroFilter3D(cfg.oneEuro)
          const analysisFilter = createOneEuroFilter3D(cfg.analysisOneEuro)
          const rf = renderFilter.filter(ptX, ptY, zVal, dtMs)
          const af = analysisFilter.filter(ptX, ptY, zVal, dtMs)
          h = {
            x: rf.x,
            y: rf.y,
            z: rf.z,
            ax: af.x,
            ay: af.y,
            az: af.z,
            vx: 0,
            vy: 0,
            vz: 0,
            lastObservedAt: candidateSource === 'OBSERVED' ? t : t - dtMs,
            lastUpdatedAt: t,
            lastSource: candidateSource,
            lastConfidence: rawConf,
            rawVisibility,
            rawPresence,
            renderFilter,
            analysisFilter,
          }
          history[i] = h
        } else {
          // Adaptive recovery blend: snap quickly for brief gaps, high confidence, or fast motion.
          const gapMs = Math.max(0, t - h.lastObservedAt)
          const currentSpeed = Math.hypot(h.vx * lastAspect, h.vy)
          const needsBlend =
            candidateSource === 'OBSERVED' &&
            (h.lastSource === 'TEMPORAL_PREDICTED' || h.lastSource === 'UNAVAILABLE')

          if (needsBlend) {
            const snapImmediately =
              gapMs <= cfg.recovery.briefGapNoClipMs ||
              rawConf >= cfg.recovery.fastSnapConfidence ||
              currentSpeed >= cfg.recovery.fastSnapSpeed
            if (snapImmediately) {
              h.recoveryStartAt = undefined
              h.recoveryBlendDurationMs = 0
            } else {
              h.recoveryStartAt = t
              h.recoveryBlendDurationMs = cfg.recovery.recoveryBlendMs
            }
          }

          let renderTargetX = ptX
          let renderTargetY = ptY
          let renderTargetZ = zVal
          if (h.recoveryStartAt !== undefined && (h.recoveryBlendDurationMs ?? 0) > 0) {
            const blendDuration = h.recoveryBlendDurationMs!
            const elapsedBlend = t - h.recoveryStartAt
            if (elapsedBlend < blendDuration) {
              const alpha = Math.max(0.25, Math.min(1, elapsedBlend / blendDuration))
              renderTargetX = h.x + (ptX - h.x) * alpha
              renderTargetY = h.y + (ptY - h.y) * alpha
              renderTargetZ = h.z + (zVal - h.z) * alpha
            } else {
              h.recoveryStartAt = undefined
            }
          }

          // Dual independent filters from raw (no double smoothing)
          const rf = h.renderFilter.filter(renderTargetX, renderTargetY, renderTargetZ, dtMs)
          const af = h.analysisFilter.filter(ptX, ptY, zVal, dtMs)

          if (dtSec > 0.001) {
            const nvx = clampVelocity((af.x - h.ax) / dtSec, cfg.maxPredictedVelocity)
            const nvy = clampVelocity((af.y - h.ay) / dtSec, cfg.maxPredictedVelocity)
            const nvz = clampVelocity((af.z - h.az) / dtSec, cfg.maxPredictedVelocity)
            h.vx = h.vx * 0.35 + nvx * 0.65
            h.vy = h.vy * 0.35 + nvy * 0.65
            h.vz = h.vz * 0.35 + nvz * 0.65
          }
          h.x = rf.x
          h.y = rf.y
          h.z = rf.z
          h.ax = af.x
          h.ay = af.y
          h.az = af.z
          if (candidateSource === 'OBSERVED') {
            h.lastObservedAt = t
          }
          h.lastUpdatedAt = t
          h.lastSource = candidateSource
          h.lastConfidence = rawConf
          h.rawVisibility = rawVisibility
          h.rawPresence = rawPresence
        }

        const ageMs = candidateSource === 'OBSERVED' ? 0 : Math.max(0, t - h.lastObservedAt)
        const confidence = Math.max(0, Math.min(1, rawConf))
        const analyzable =
          candidateSource === 'OBSERVED' && confidence >= cfg.analysisConfidenceThreshold
        const renderable = confidence >= cfg.renderConfidenceThreshold

        landmarks[i] = {
          x: h.x,
          y: h.y,
          z: h.z,
          rawVisibility,
          rawPresence,
          confidence,
          source: candidateSource,
          ageMs,
          renderable,
          analyzable,
        }
        analysisLandmarks[i] = {
          x: h.ax,
          y: h.ay,
          z: h.az,
          rawVisibility,
          rawPresence,
          confidence,
          source: candidateSource,
          ageMs,
          renderable,
          analyzable,
        }
        if (candidateSource === 'OBSERVED') observedCount++
        else estimatedCount++
        confSum += confidence
        activeCount++
      } else {
        const pred = h ? predictFromHistory(h, t, dtSec) : null
        const age = h ? t - h.lastObservedAt : Infinity
        if (pred) {
          if (violatesBoneStretch(i, pred.x, pred.y, lastAspect, frameTorsoLen, raw)) {
            landmarks[i] = unavailableLandmark(rawVisibility, rawPresence, age)
          } else {
            landmarks[i] = pred
            predictedCount++
            confSum += pred.confidence
            activeCount++
          }
        } else {
          landmarks[i] = unavailableLandmark(rawVisibility, rawPresence, age)
        }
        // TEMPORAL_PREDICTED is never exposed in analysisLandmarks
        analysisLandmarks[i] = unavailableLandmark(rawVisibility, rawPresence, age)
      }
    }

    calibrateBoneRatios(analysisLandmarks, lastAspect)

    const trackingState: TrackingState =
      observedCount >= 2 ? 'TRACKING' : estimatedCount + predictedCount > 0 ? 'RECOVERING' : 'LOST'

    return {
      t,
      aspect: lastAspect,
      landmarks,
      analysisLandmarks,
      raw,
      world: frame.world?.[0],
      trackingState,
      overallConfidence: activeCount > 0 ? confSum / activeCount : 0,
      observedCount,
      estimatedCount,
      predictedCount,
      latencyMs: performance.now() - startMs,
    }
  }

  function evaluateAnalysis(pose: RefinedPose, policy: AnalysisPolicy): AnalysisEligibility {
    const required = policy.requiredLandmarks
    const sourceSet =
      pose.analysisLandmarks.length > 0 && !policy.allowTemporalPredicted
        ? pose.analysisLandmarks
        : pose.landmarks
    if (pose.trackingState === 'LOST' || sourceSet.length === 0) {
      return {
        eligible: false,
        confidence: 0,
        missingLandmarks: [...required],
        unreliableLandmarks: [],
        reason: 'LOST',
      }
    }

    const allowEstimated = policy.allowModelEstimated ?? false
    const allowPredicted = policy.allowTemporalPredicted ?? false
    const maxAgeMs = policy.maxAgeMs ?? (allowPredicted ? cfg.predictionMaxMs : 0)

    const missingLandmarks: number[] = []
    const unreliableLandmarks: number[] = []
    let minConf = 1

    for (const idx of required) {
      const lm = sourceSet[idx]
      if (!lm || lm.source === 'UNAVAILABLE' || !Number.isFinite(lm.x + lm.y)) {
        missingLandmarks.push(idx)
        minConf = 0
        continue
      }
      minConf = Math.min(minConf, lm.confidence)
      const sourceAllowed =
        lm.source === 'OBSERVED' ||
        (lm.source === 'MODEL_ESTIMATED' && allowEstimated) ||
        (lm.source === 'TEMPORAL_PREDICTED' && allowPredicted)

      if (
        !sourceAllowed ||
        lm.confidence < policy.minConfidence ||
        (maxAgeMs >= 0 && lm.ageMs > maxAgeMs)
      ) {
        unreliableLandmarks.push(idx)
      }
    }

    if (missingLandmarks.length > 0) {
      return {
        eligible: false,
        confidence: minConf,
        missingLandmarks,
        unreliableLandmarks,
        reason: 'MISSING_LANDMARKS',
      }
    }

    if (unreliableLandmarks.length > 0) {
      return {
        eligible: false,
        confidence: minConf,
        missingLandmarks,
        unreliableLandmarks,
        reason: 'LOW_CONFIDENCE',
      }
    }

    return {
      eligible: true,
      confidence: minConf,
      missingLandmarks: [],
      unreliableLandmarks: [],
      reason: 'OK',
    }
  }

  return {
    config: cfg,
    refine,
    evaluateAnalysis,
    reset,
  }
}
