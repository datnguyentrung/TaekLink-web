import type {
  LandmarkProvenance,
  Point,
  PoseRefinementOptions,
  ProvenanceCounts,
} from './types'

const TWO_PI = Math.PI * 2

function smoothingFactor(dtSec: number, cutoffHz: number): number {
  const r = TWO_PI * cutoffHz * Math.max(dtSec, 1e-4)
  return r / (r + 1)
}

/**
 * Velocity-adaptive One Euro Filter (Casiez et al., CHI 2012).
 * Low cutoff when stationary (strong jitter suppression); high cutoff when moving fast (low lag).
 */
export class OneEuroFilter {
  private prevValue: number | undefined
  private prevDeriv = 0
  private prevTimeMs: number | undefined
  private readonly minCutoff: number
  private readonly beta: number
  private readonly dCutoff: number

  constructor(minCutoff: number, beta: number, dCutoff = 1.0) {
    this.minCutoff = minCutoff
    this.beta = beta
    this.dCutoff = dCutoff
  }

  filter(value: number, tMs: number, minCutoffOverride?: number, betaOverride?: number): number {
    if (!Number.isFinite(value)) return this.prevValue ?? 0
    if (this.prevValue === undefined || this.prevTimeMs === undefined) {
      this.prevValue = value
      this.prevTimeMs = tMs
      this.prevDeriv = 0
      return value
    }
    const dtSec = Math.max(1e-3, Math.min(0.5, (tMs - this.prevTimeMs) / 1000))
    const rawDeriv = (value - this.prevValue) / dtSec
    const aD = smoothingFactor(dtSec, this.dCutoff)
    const deriv = aD * rawDeriv + (1 - aD) * this.prevDeriv

    const minCutoff = minCutoffOverride ?? this.minCutoff
    const beta = betaOverride ?? this.beta
    const cutoff = minCutoff + beta * Math.abs(deriv)
    const a = smoothingFactor(dtSec, cutoff)
    const filtered = a * value + (1 - a) * this.prevValue

    this.prevValue = filtered
    this.prevDeriv = deriv
    this.prevTimeMs = tMs
    return filtered
  }

  get velocity(): number {
    return this.prevDeriv
  }

  reset(): void {
    this.prevValue = undefined
    this.prevDeriv = 0
    this.prevTimeMs = undefined
  }
}

interface LandmarkState {
  fx: OneEuroFilter
  fy: OneEuroFilter
  fz: OneEuroFilter
  lastGood?: Point
  lastGoodTimeMs: number
  vx: number
  vy: number
  vz: number
  lastConf: number
  consecutiveMissing: number
}

const BONE_PAIRS: ReadonlyArray<[number, number]> = [
  [11, 12],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
]

/** Faster-moving distal joints get slightly higher responsiveness than torso anchors. */
function jointResponsiveness(index: number): number {
  if (index >= 25 && index <= 32) return 1.35 // knees, ankles, feet
  if (index >= 13 && index <= 22) return 1.2 // elbows, wrists, hands
  return 1.0 // torso / head
}

function pointConfidence(p?: Point): number {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return 0
  return Math.min(p.visibility ?? 1, p.presence ?? 1)
}

function emptyCounts(): ProvenanceCounts {
  return {
    OBSERVED: 0,
    FILTERED: 0,
    MODEL_ESTIMATED: 0,
    PREDICTED: 0,
    MISSING: 0,
  }
}

export interface RefinedPoseResult {
  points: Point[]
  provenance: LandmarkProvenance[]
  counts: ProvenanceCounts
  rejectedJumps: number
  rejectedBoneStretches: number
}

/**
 * Fast-motion PoseRefinementEngine:
 * - Adaptive One Euro Filter per landmark (velocity, confidence, joint group aware)
 * - Motion-jump & bone-stretch outlier guards that distinguish fast athletic motion from glitches
 * - Bounded occlusion recovery with confidence decay and explicit LandmarkProvenance
 */
export class PoseRefinementEngine {
  private readonly minCutoff: number
  private readonly beta: number
  private readonly dCutoff: number
  private readonly minConfidence: number
  private readonly maxOcclusionMs: number
  private readonly enableOutlierGuards: boolean
  private readonly states: LandmarkState[] = []
  private baselineBoneLengths = new Map<string, number>()

  constructor(options: PoseRefinementOptions = {}) {
    this.minCutoff = options.minCutoff ?? 1.2
    this.beta = options.beta ?? 0.35
    this.dCutoff = options.dCutoff ?? 1.0
    this.minConfidence = options.minConfidence ?? 0.35
    this.maxOcclusionMs = options.maxOcclusionMs ?? 120
    this.enableOutlierGuards = options.enableOutlierGuards ?? true
  }

  private getState(index: number): LandmarkState {
    let st = this.states[index]
    if (!st) {
      const mult = jointResponsiveness(index)
      st = {
        fx: new OneEuroFilter(this.minCutoff * mult, this.beta * mult, this.dCutoff),
        fy: new OneEuroFilter(this.minCutoff * mult, this.beta * mult, this.dCutoff),
        fz: new OneEuroFilter(this.minCutoff * mult, this.beta * mult, this.dCutoff),
        lastGoodTimeMs: -Infinity,
        vx: 0,
        vy: 0,
        vz: 0,
        lastConf: 0,
        consecutiveMissing: 0,
      }
      this.states[index] = st
    }
    return st
  }

  /**
   * Velocity-scaled motion jump guard.
   * Never rejects a point solely because velocity is high during a fast kick or knee drive.
   */
  violatesMotionJump(index: number, candidate: Point, tMs: number): boolean {
    const st = this.states[index]
    if (!st?.lastGood || !Number.isFinite(st.lastGoodTimeMs)) return false
    const dtSec = (tMs - st.lastGoodTimeMs) / 1000
    if (dtSec <= 0 || dtSec > 0.25) return false

    const dist = Math.hypot(candidate.x - st.lastGood.x, candidate.y - st.lastGood.y)
    const speed = Math.hypot(st.vx, st.vy)
    // Allow generous baseline + speed-scaled travel + acceleration headroom.
    const maxAllowed = 0.14 + (Math.max(speed, 1.5) * dtSec * 2.2)
    return dist > maxAllowed
  }

  /** Checks if a pair of landmarks stretches implausibly relative to learned baseline length. */
  violatesBoneStretch(a: number, b: number, pa: Point, pb: Point): boolean {
    const key = `${a}-${b}`
    const base = this.baselineBoneLengths.get(key)
    const len = Math.hypot(pa.x - pb.x, pa.y - pb.y)
    if (!Number.isFinite(len) || len <= 0) return false
    if (base === undefined) return false
    // Generous tolerance to account for 2D foreshortening during kicks/swings.
    return len > base * 2.1 || len < base * 0.25
  }

  private updateBoneBaselines(points: Point[], provenance: LandmarkProvenance[]): void {
    for (const [a, b] of BONE_PAIRS) {
      if (
        (provenance[a] !== 'OBSERVED' && provenance[a] !== 'FILTERED') ||
        (provenance[b] !== 'OBSERVED' && provenance[b] !== 'FILTERED')
      ) {
        continue
      }
      const pa = points[a]
      const pb = points[b]
      if (!pa || !pb) continue
      const len = Math.hypot(pa.x - pb.x, pa.y - pb.y)
      if (!Number.isFinite(len) || len < 0.02) continue
      const key = `${a}-${b}`
      const prev = this.baselineBoneLengths.get(key)
      this.baselineBoneLengths.set(key, prev === undefined ? len : prev * 0.92 + len * 0.08)
    }
  }

  refine(rawPoints: Point[], tMs: number, options?: { light?: boolean }): RefinedPoseResult {
    const light = options?.light ?? false
    const count = rawPoints.length
    const out: Point[] = new Array(count)
    const provenance: LandmarkProvenance[] = new Array(count)
    const counts = emptyCounts()
    let rejectedJumps = 0
    let rejectedBoneStretches = 0

    for (let i = 0; i < count; i++) {
      const raw = rawPoints[i]
      const st = this.getState(i)
      const conf = pointConfidence(raw)
      const isJump =
        this.enableOutlierGuards && conf >= this.minConfidence && this.violatesMotionJump(i, raw, tMs)

      if (conf >= this.minConfidence && !isJump) {
        const dtSec =
          Number.isFinite(st.lastGoodTimeMs) && tMs > st.lastGoodTimeMs
            ? Math.max(1e-3, (tMs - st.lastGoodTimeMs) / 1000)
            : 1 / 30

        const prevX = st.lastGood?.x ?? raw.x
        const prevY = st.lastGood?.y ?? raw.y
        const prevZ = st.lastGood?.z ?? (raw.z ?? 0)

        // Assessment light mode preserves peaks with minimal smoothing.
        const minCutoff = light ? this.minCutoff * 2.5 : this.minCutoff * (0.65 + 0.7 * conf)
        const beta = light ? this.beta * 1.8 : this.beta * (0.7 + 0.6 * conf)

        const x = st.fx.filter(raw.x, tMs, minCutoff, beta)
        const y = st.fy.filter(raw.y, tMs, minCutoff, beta)
        const z = raw.z !== undefined ? st.fz.filter(raw.z, tMs, minCutoff, beta) : undefined

        st.vx = (x - prevX) / dtSec
        st.vy = (y - prevY) / dtSec
        st.vz = z !== undefined ? (z - prevZ) / dtSec : 0
        st.lastGood = { x, y, ...(z !== undefined ? { z } : {}), visibility: raw.visibility, presence: raw.presence }
        st.lastGoodTimeMs = tMs
        st.lastConf = conf
        st.consecutiveMissing = 0

        const prov: LandmarkProvenance = light ? 'OBSERVED' : 'FILTERED'
        provenance[i] = prov
        counts[prov]++
        out[i] = {
          x,
          y,
          ...(z !== undefined ? { z } : {}),
          visibility: raw.visibility,
          presence: raw.presence,
          provenance: prov,
        }
      } else {
        if (isJump) rejectedJumps++
        st.consecutiveMissing++
        const gapMs = tMs - st.lastGoodTimeMs
        if (st.lastGood && gapMs > 0 && gapMs <= this.maxOcclusionMs && st.consecutiveMissing <= 4) {
          // Bounded occlusion recovery with confidence decay.
          const decay = Math.max(0.15, 1 - gapMs / (this.maxOcclusionMs * 1.15))
          const dtSec = gapMs / 1000
          const damping = Math.max(0.2, 1 - gapMs / 180)
          const rx = st.lastGood.x + st.vx * dtSec * damping
          const ry = st.lastGood.y + st.vy * dtSec * damping
          const rz =
            st.lastGood.z !== undefined ? st.lastGood.z + st.vz * dtSec * damping : undefined
          const recoveredConf = st.lastConf * decay
          const prov: LandmarkProvenance = 'PREDICTED'
          provenance[i] = prov
          counts[prov]++
          out[i] = {
            x: Math.max(-0.1, Math.min(1.1, rx)),
            y: Math.max(-0.1, Math.min(1.1, ry)),
            ...(rz !== undefined ? { z: rz } : {}),
            visibility: Math.min(raw?.visibility ?? recoveredConf, recoveredConf),
            presence: Math.min(raw?.presence ?? recoveredConf, recoveredConf),
            provenance: prov,
          }
        } else {
          const prov: LandmarkProvenance = raw && Number.isFinite(raw.x) ? 'MODEL_ESTIMATED' : 'MISSING'
          provenance[i] = prov
          counts[prov]++
          out[i] = {
            x: raw?.x ?? NaN,
            y: raw?.y ?? NaN,
            ...(raw?.z !== undefined ? { z: raw.z } : {}),
            visibility: raw?.visibility ?? 0,
            presence: raw?.presence ?? 0,
            provenance: prov,
          }
        }
      }
    }

    if (this.enableOutlierGuards) {
      for (const [a, b] of BONE_PAIRS) {
        if (out[a] && out[b] && this.violatesBoneStretch(a, b, out[a], out[b])) {
          rejectedBoneStretches++
        }
      }
    }

    this.updateBoneBaselines(out, provenance)

    return {
      points: out,
      provenance,
      counts,
      rejectedJumps,
      rejectedBoneStretches,
    }
  }

  reset(): void {
    for (const st of this.states) {
      st.fx.reset()
      st.fy.reset()
      st.fz.reset()
      st.lastGood = undefined
      st.lastGoodTimeMs = -Infinity
      st.vx = 0
      st.vy = 0
      st.vz = 0
      st.lastConf = 0
      st.consecutiveMissing = 0
    }
    this.baselineBoneLengths.clear()
  }
}
