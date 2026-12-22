import { PoseRefinementEngine } from './refinement'
import type {
  DualPoseOutput,
  Frame,
  LandmarkProvenance,
  Point,
  PoseRefinementOptions,
  PredictionOptions,
} from './types'

const REQUIRED_INDICES = [11, 12, 23, 24, 25, 26, 27, 28]

interface AlphaBetaState {
  x: number
  y: number
  vx: number
  vy: number
  lastT: number
  initialized: boolean
}

/**
 * Lightweight Alpha-Beta motion predictor for visual skeleton alignment.
 * Bounded to 20-40ms horizon by default; stops or shrinks prediction on direction reversal,
 * low confidence, tracking loss, or stale pose age.
 */
export class MotionPredictor {
  private readonly minHorizonMs: number
  private readonly maxHorizonMs: number
  private readonly alpha: number
  private readonly beta: number
  private readonly maxPoseAgeMs: number
  private readonly minConfidence: number
  private readonly states: AlphaBetaState[] = []

  constructor(options: PredictionOptions = {}) {
    this.minHorizonMs = options.minHorizonMs ?? 0
    this.maxHorizonMs = options.maxHorizonMs ?? 36
    this.alpha = options.alpha ?? 0.65
    this.beta = options.beta ?? 0.25
    this.maxPoseAgeMs = options.maxPoseAgeMs ?? 80
    this.minConfidence = options.minConfidence ?? 0.4
  }

  predict(
    points: Point[],
    provenance: LandmarkProvenance[],
    tMs: number,
    poseAgeMs: number,
  ): { points: Point[]; provenance: LandmarkProvenance[] } {
    if (poseAgeMs > this.maxPoseAgeMs || !points.length) {
      return { points, provenance }
    }

    const horizonMs = Math.max(
      this.minHorizonMs,
      Math.min(this.maxHorizonMs, poseAgeMs),
    )
    const horizonSec = horizonMs / 1000
    const out: Point[] = new Array(points.length)
    const outProv: LandmarkProvenance[] = [...provenance]

    for (let i = 0; i < points.length; i++) {
      const p = points[i]
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
        out[i] = p
        continue
      }
      const conf = Math.min(p.visibility ?? 1, p.presence ?? 1)
      let st = this.states[i]
      if (!st) {
        st = { x: p.x, y: p.y, vx: 0, vy: 0, lastT: tMs, initialized: false }
        this.states[i] = st
      }

      if (!st.initialized || tMs <= st.lastT || tMs - st.lastT > 200) {
        st.x = p.x
        st.y = p.y
        st.vx = 0
        st.vy = 0
        st.lastT = tMs
        st.initialized = true
        out[i] = p
        continue
      }

      const dtSec = Math.max(1e-3, (tMs - st.lastT) / 1000)
      const predX = st.x + st.vx * dtSec
      const predY = st.y + st.vy * dtSec
      const rx = p.x - predX
      const ry = p.y - predY

      // Detect sudden direction reversal -> damp velocity strongly to prevent overshoot.
      const reversing = rx * st.vx + ry * st.vy < -0.0005
      const prevVx = st.vx
      const prevVy = st.vy

      st.x = predX + this.alpha * rx
      st.y = predY + this.alpha * ry
      if (reversing) {
        st.vx = (rx / dtSec) * 0.25
        st.vy = (ry / dtSec) * 0.25
      } else {
        st.vx = prevVx + (this.beta * rx) / dtSec
        st.vy = prevVy + (this.beta * ry) / dtSec
      }
      st.lastT = tMs

      if (horizonMs > 2 && conf >= this.minConfidence && !reversing && provenance[i] !== 'MISSING') {
        // Clamp per-frame extrapolation offset to avoid wild overshoot.
        const dx = Math.max(-0.045, Math.min(0.045, st.vx * horizonSec))
        const dy = Math.max(-0.045, Math.min(0.045, st.vy * horizonSec))
        out[i] = {
          ...p,
          x: Math.max(-0.05, Math.min(1.05, p.x + dx)),
          y: Math.max(-0.05, Math.min(1.05, p.y + dy)),
          provenance: 'PREDICTED',
        }
        outProv[i] = 'PREDICTED'
      } else {
        out[i] = p
      }
    }

    return { points: out, provenance: outProv }
  }

  reset(): void {
    this.states.length = 0
  }
}

/**
 * Dual Pipeline splitting a single Raw Pose Stream into:
 * 1. Visual Pipeline: adaptive smoothing + occlusion recovery + bounded motion prediction
 * 2. Assessment Pipeline: observed / lightly filtered reliable landmarks only (no predicted-only peaks)
 */
export class DualPosePipeline {
  private readonly visualRefiner: PoseRefinementEngine
  private readonly assessmentRefiner: PoseRefinementEngine
  private readonly predictor: MotionPredictor

  constructor(
    refinementOptions: PoseRefinementOptions = {},
    predictionOptions: PredictionOptions = {},
  ) {
    this.visualRefiner = new PoseRefinementEngine(refinementOptions)
    this.assessmentRefiner = new PoseRefinementEngine({
      ...refinementOptions,
      maxOcclusionMs: 0, // Never extrapolate missing landmarks for scoring evidence.
      minConfidence: refinementOptions.minConfidence ?? 0.35,
    })
    this.predictor = new MotionPredictor(predictionOptions)
  }

  process(rawFrame: Frame, nowMs = performance.now()): DualPoseOutput {
    const start = performance.now()
    const rawPrimary = rawFrame.people[0] ?? []
    const poseAgeMs = Math.max(
      0,
      rawFrame.completedAtMs !== undefined
        ? nowMs - (rawFrame.sourceTimeMs ?? rawFrame.completedAtMs - rawFrame.latency)
        : rawFrame.latency,
    )

    if (!rawPrimary.length) {
      this.predictor.reset()
      return {
        raw: rawFrame,
        visual: rawFrame,
        assessment: rawFrame,
        visualProvenance: [],
        assessmentProvenance: [],
        provenanceCounts: {
          OBSERVED: 0,
          FILTERED: 0,
          MODEL_ESTIMATED: 0,
          PREDICTED: 0,
          MISSING: 0,
        },
        refinementLatencyMs: performance.now() - start,
        hasReliableRequiredLandmarks: false,
        poseAgeMs,
      }
    }

    const visualRefined = this.visualRefiner.refine(rawPrimary, rawFrame.t, { light: false })
    const assessmentRefined = this.assessmentRefiner.refine(rawPrimary, rawFrame.t, { light: true })
    const predicted = this.predictor.predict(
      visualRefined.points,
      visualRefined.provenance,
      rawFrame.t,
      poseAgeMs,
    )

    const hasReliableRequiredLandmarks = REQUIRED_INDICES.every((idx) => {
      const prov = assessmentRefined.provenance[idx]
      return prov === 'OBSERVED' || prov === 'FILTERED'
    })

    const visualFrame: Frame = {
      ...rawFrame,
      people: [predicted.points, ...rawFrame.people.slice(1)],
      provenance: predicted.provenance,
    }

    const assessmentFrame: Frame = {
      ...rawFrame,
      people: [assessmentRefined.points, ...rawFrame.people.slice(1)],
      provenance: assessmentRefined.provenance,
    }

    return {
      raw: rawFrame,
      visual: visualFrame,
      assessment: assessmentFrame,
      visualProvenance: predicted.provenance,
      assessmentProvenance: assessmentRefined.provenance,
      provenanceCounts: visualRefined.counts,
      refinementLatencyMs: performance.now() - start,
      hasReliableRequiredLandmarks,
      poseAgeMs,
    }
  }

  reset(): void {
    this.visualRefiner.reset()
    this.assessmentRefiner.reset()
    this.predictor.reset()
  }
}
