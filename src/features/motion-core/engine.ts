import {
  createPoseRefinementEngine,
  type MotionProfileName,
  type RefinedLandmark,
} from './pose-refinement'
import type {
  Config,
  Exercise,
  Frame,
  MotionEngineConfig,
  MotionEngineHandle,
  MotionEngineSample,
  MotionEvent,
  MotionEventsSummary,
  MotionId,
  MotionOutcome,
  MotionPhase,
  Point,
  Rep,
  Sample,
  Side,
  Status,
  View,
} from './types'

export const ranges: Record<
  Exclude<keyof Config, 'exercise' | 'view' | 'version'>,
  [number, number, number]
> = {
  confidence: [0.1, 0.95, 0.01],
  smoothing: [0, 0.9, 0.01],
  start: [-1.6, 0.3, 0.01],
  target: [-0.5, 1.6, 0.01],
  reset: [-2, 0, 0.01],
  minMs: [50, 800, 10],
  maxMs: [400, 10000, 50],
  amplitude: [0.1, 2, 0.01],
}

export function defaults(exercise: Exercise, view: View): Config {
  const common = {
    exercise,
    view,
    version: exercise === 'swing' ? '5.0.2' : '5.0.1',
    confidence: view === 'front' ? 0.5 : 0.35,
  }
  switch (exercise) {
    case 'raise':
      return {
        ...common,
        smoothing: 0.38,
        start: -0.45,
        target: 0,
        reset: -0.63,
        minMs: 200,
        maxMs: 5000,
        amplitude: 0.36,
      }
    case 'run':
      return {
        ...common,
        smoothing: 0.14,
        start: -0.48,
        target: -0.08,
        reset: -0.6,
        minMs: 90,
        maxMs: 950,
        amplitude: 0.28,
      }
    case 'flick':
      return {
        ...common,
        smoothing: 0.17,
        start: -0.48,
        target: 0,
        reset: -0.63,
        minMs: 100,
        maxMs: 1500,
        amplitude: 0.33,
      }
    case 'swing':
      return {
        ...common,
        smoothing: 0.23,
        start: -0.87,
        target: 1,
        reset: -1.22,
        minMs: 170,
        maxMs: 3000,
        amplitude: 0.85,
      }
  }
}

const distance = (a: Point, b: Point, r: number) => Math.hypot((a.x - b.x) * r, a.y - b.y)

export function angle(a: Point, b: Point, c: Point, r: number) {
  const dot = (a.x - b.x) * (c.x - b.x) * r * r + (a.y - b.y) * (c.y - b.y)
  const norm = distance(a, b, r) * distance(b, c, r)
  return norm ? (Math.acos(Math.max(-1, Math.min(1, dot / norm))) * 180) / Math.PI : 0
}

const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const sides: Side[] = ['left', 'right']
const required = [11, 12, 23, 24, 25, 26, 27, 28]

function inspect(frame: Frame, cfg: Config) {
  const { people, aspect } = frame
  const p = people[0]
  if (people.length !== 1)
    return people.length ? 'Chỉ một người trong khung hình' : 'Hãy đứng vào khung hình'
  if (required.some((i) => !p[i] || !Number.isFinite(p[i].x + p[i].y))) return 'Không thấy đủ khớp'
  if (required.some((i) => p[i].x < 0 || p[i].x > 1 || p[i].y < 0 || p[i].y > 1))
    return 'Lùi lại để thấy toàn thân'
  const torso = distance(midpoint(p[11], p[12]), midpoint(p[23], p[24]), aspect)
  if (torso < 0.105) return 'Đến gần camera hơn'
  if (torso > 0.41 || p[0]?.y < 0) return 'Lùi lại để thấy toàn thân'
  const width = (Math.abs(p[11].x - p[12].x) * aspect) / torso
  if (cfg.view === 'front' && width < 0.3) return 'Hãy quay chính diện'
  if (cfg.view === 'side' && width > 0.63) return 'Hãy quay ngang'
  return ''
}

function selectMotionProfile(exercise: Exercise): MotionProfileName {
  return exercise === 'run' || exercise === 'flick' ? 'RESPONSIVE' : 'BALANCED'
}

function features(p: Point[], aspect: number, cfg: Config, side: Side) {
  const i = side === 'left' ? 0 : 1
  const foot = cfg.exercise === 'swing' || cfg.exercise === 'flick'
  const joint = (foot ? 27 : 25) + i
  const shoulder = midpoint(p[11], p[12])
  const hips = midpoint(p[23], p[24])
  const torso = distance(shoulder, hips, aspect)
  const ref = cfg.exercise === 'flick' ? p[26 - i].y : hips.y
  const height = (ref - p[joint].y) / torso
  const knee = angle(p[23 + i], p[25 + i], p[27 + i], aspect)
  const hip = angle(p[11 + i], p[23 + i], p[25 + i], aspect)
  const lean = (Math.atan2(Math.abs(shoulder.x - hips.x) * aspect, hips.y - shoulder.y) * 180) / Math.PI
  const support = (p[28 - i].y - hips.y) / torso
  const lift = (p[28 - i].y - p[27 + i].y) / torso
  return { joint, targetY: ref - cfg.target * torso, height, angle: knee, hip, lean, support, lift }
}

type Feature = ReturnType<typeof features> & { confidence: number }
type Attempt = {
  start: number
  peak: number
  best: Feature
  recovering?: number
  occluded?: boolean
  peakObserved?: boolean
  observedFrames?: number
  peakPredictedOnly?: boolean
  lost: string
  amplitude: number
  speed: number
  frames: number
}
type Leg = {
  base?: number
  attempt?: Attempt
  prev?: number
  returning?: number
  lastCompletedAt?: number
}

export const DURATION_EPSILON_MS = 1e-3

export function isDurationBelow(durationMs: number, limitMs: number): boolean {
  return durationMs < limitMs - DURATION_EPSILON_MS
}

export function isDurationAbove(durationMs: number, limitMs: number): boolean {
  return durationMs > limitMs + DURATION_EPSILON_MS
}

export function safeDurationMs(startMs: number, endMs: number): number {
  const raw = endMs - startMs
  return raw < 0 && raw > -DURATION_EPSILON_MS ? 0 : raw
}

function complete(cfg: Config, side: Side, a: Attempt, end: number, interrupted = ''): Rep | undefined {
  const { start, peak, best, amplitude, speed } = a
  const duration = safeDurationMs(start, end)
  if (amplitude < cfg.amplitude) return
  if (a.frames < 2 && (amplitude < cfg.amplitude * 1.5 || best.lift < 0.25 || isDurationBelow(duration, 65)))
    return
  const metrics = { ...best, amplitude, speed, target: cfg.target, duration }
  const event = { start, peak, end, side, metrics }
  const issue = interrupted || a.lost || (a.frames < 2 ? 'Thiếu mẫu quanh đỉnh' : '')
  if (issue) return { ...event, status: 'unscorable', reason: issue }
  if (isDurationBelow(duration, cfg.minMs) || isDurationAbove(duration, cfg.maxMs))
    return { ...event, status: 'unscorable', reason: 'Thời lượng ngoài khoảng đo' }
  if (a.peakPredictedOnly)
    return { ...event, status: 'unscorable', reason: 'Đỉnh chỉ có dữ liệu dự đoán' }
  if (best.support < 0.7)
    return { ...event, status: 'unscorable', reason: 'Chưa xác định được chân trụ' }
  // Never infer a missed peak or penalize a student based on an obscured joint.
  if (
    a.occluded &&
    (best.height < cfg.target || best.lean > 50 || (cfg.view === 'side' && best.angle < 130))
  )
    return { ...event, status: 'unscorable', reason: 'Chân bị che, chưa xác nhận được đỉnh' }
  if (a.peakObserved === false)
    return { ...event, status: 'unscorable', reason: 'Chân bị che, chưa xác nhận được đỉnh' }
  if (best.height < cfg.target)
    return {
      ...event,
      status: 'invalid',
      reason:
        cfg.exercise === 'raise' || cfg.exercise === 'run' ? 'Gối chưa tới mốc' : 'Cổ chân chưa tới mốc',
    }
  if (cfg.exercise === 'flick' || cfg.exercise === 'swing') {
    if (cfg.view === 'side' && best.angle < (cfg.exercise === 'flick' ? 110 : 130))
      return { ...event, status: 'invalid', reason: 'Gối còn gập tại đỉnh' }
    if (best.lean > 50) return { ...event, status: 'invalid', reason: 'Thân nghiêng quá mốc thử nghiệm' }
  } else if (best.lift < 0.25) return { ...event, status: 'invalid', reason: 'Bàn chân chưa nâng rõ' }
  return { ...event, status: 'valid', reason: 'Đạt mốc và trở về' }
}

export function createEngine(config: Config) {
  const cfg = { ...config }
  const profile = selectMotionProfile(cfg.exercise)
  const allowEstimatedRecovery = cfg.exercise !== 'raise'
  const refiner = createPoseRefinementEngine({
    profile,
    observedVisibilityThreshold: Math.min(0.5, cfg.confidence),
    observedPresenceThreshold: Math.min(0.5, cfg.confidence),
    analysisConfidenceThreshold: cfg.confidence,
    trackingGap: { allowEstimatedForDetection: allowEstimatedRecovery },
  })
  const gapPolicy = refiner.config.trackingGap
  const legs: Record<Side, Leg> = { left: {}, right: {} }
  let previous: Point[] = []
  let last: Sample | undefined
  let lastClear = -Infinity
  let previousRun: Rep | undefined
  const gap = gapPolicy.maxBriefGapMs

  function interrupt(t: number, reason: string) {
    const events: Rep[] = []
    for (const side of sides) {
      const a = legs[side].attempt
      const rep = a && complete(cfg, side, a, t, reason)
      if (rep) events.push(rep)
      legs[side] = {}
    }
    previous = []
    previousRun = undefined
    refiner.reset()
    return events
  }

  function push(frame: Frame): Sample {
    const { t, aspect } = frame
    if (!Number.isFinite(t)) throw new RangeError('Invalid timestamp')
    if (last && t <= last.t) return { ...last, events: [] }
    const dt = last ? t - last.t : 33
    // Keep the last resting reference across a brief occlusion, never score through it.
    const elapsed = safeDurationMs(lastClear, t)
    const events = isDurationAbove(elapsed, gapPolicy.maxInterruptMs)
      ? interrupt(last?.t ?? t, 'Gián đoạn theo dõi')
      : []
    if (isDurationAbove(elapsed, gap)) {
      previous = []
      for (const l of Object.values(legs)) if (l.attempt) l.attempt.lost = 'Gián đoạn theo dõi'
    }
    const raw = frame.people[0] ?? []
    const refinedPose = refiner.refine(frame)
    let issue = inspect(frame, cfg)
    const strictEligibility = refiner.evaluateAnalysis(refinedPose, {
      region: 'full',
      requiredLandmarks: required,
      minConfidence: cfg.confidence,
    })
    const _detectionEligibility = gapPolicy.allowEstimatedForDetection
      ? refiner.evaluateAnalysis(refinedPose, {
          region: 'full',
          requiredLandmarks: required,
          minConfidence: Math.min(cfg.confidence, gapPolicy.minEstimatedPresence * 0.7),
          allowModelEstimated: true,
          maxAgeMs: gapPolicy.maxBriefGapMs,
        })
      : strictEligibility
    void _detectionEligibility
    const analysisSet: RefinedLandmark[] = refinedPose.analysisLandmarks
    const points: Point[] = analysisSet.map((lm) => ({
      x: lm.x,
      y: lm.y,
      z: lm.z,
      visibility: lm.rawVisibility,
      presence: lm.rawPresence,
    }))
    const confidence =
      raw.length > 0
        ? Math.min(
            ...required.map((i) => Math.min(raw[i]?.visibility ?? (raw[i] ? 1 : 0), raw[i]?.presence ?? 1)),
          )
        : strictEligibility.confidence
    const lowConfidence = !issue && (!strictEligibility.eligible || !(confidence >= cfg.confidence))
    if (lowConfidence) issue = 'Cần thấy rõ cả hai chân'
    if (!issue && previous.length && dt < 90) {
      const travel = (j: number, k: number) => distance(raw[j], previous[k], aspect)
      if (travel(27, 27) + travel(28, 28) > 0.25 + travel(27, 28) + travel(28, 27))
        issue = 'Chưa rõ bên chân'
    }
    const hasActiveAttempt = !!(legs.left.attempt || legs.right.attempt)
    const canRecoverAttempt =
      lowConfidence &&
      hasActiveAttempt &&
      elapsed <= gap &&
      gapPolicy.allowEstimatedForDetection &&
      refinedPose.trackingState !== 'LOST' &&
      required.every((i) => {
        const rawPt = raw[i]
        return (
          rawPt !== undefined &&
          (rawPt.presence ?? 1) >= gapPolicy.minEstimatedPresence
        )
      })
    if (issue) {
      let recoveredAny = false
      for (const leg of Object.values(legs)) {
        if (!leg.attempt) continue
        if (
          canRecoverAttempt &&
          (leg.attempt.recovering ?? 0) < gapPolicy.maxConsecutiveGapFrames
        ) {
          leg.attempt.recovering = (leg.attempt.recovering ?? 0) + 1
          leg.attempt.occluded = true
          recoveredAny = true
          continue
        }
        leg.attempt.lost ||= issue
      }
      if (!recoveredAny) {
        previous = []
      }
      return (last = {
        t,
        points: [],
        confidence,
        issue,
        feedback: issue,
        phase: 'lost',
        side: 'left',
        joint: 25,
        targetY: 0,
        height: 0,
        angle: 0,
        reached: false,
        events,
        refinedPose,
      })
    }
    previous = points
    lastClear = t
    const readings = sides.map((side) => {
      const f = { ...features(points, aspect, cfg, side), confidence }
      const leg = legs[side]
      if (leg.attempt?.recovering) {
        leg.attempt.recovering = 0
        if (f.support < 0.7) leg.attempt.lost ||= 'Chưa xác định được chân trụ'
      }
      const h = f.height
      const speed = ((h - (leg.prev ?? h)) * 1000) / dt
      leg.prev = h
      const jointObserved = analysisSet[f.joint]?.source === 'OBSERVED'
      if (h <= cfg.reset) {
        if (leg.attempt) {
          // A high swing can hide the ankle for one frame behind the torso.
          // Wait for an additional low observation before rearming.
          if (cfg.exercise === 'swing' && leg.returning === undefined) {
            leg.returning = t
            return { side, ...f, phase: 'lowering' }
          }
          const rep = complete(cfg, side, leg.attempt, t)
          if (rep) {
            // Same-side peaks may indicate a missed step. Don't infer an unseen leg.
            if (cfg.exercise === 'run') {
              const delta = previousRun && rep.peak - previousRun.peak
              if (delta && delta > 0 && delta <= cfg.maxMs) {
                rep.metrics.cadence = 60000 / delta
                rep.metrics.alternating = Number(previousRun?.side !== side)
              }
              previousRun = rep
            }
            events.push(rep)
            leg.lastCompletedAt = t
          }
          leg.attempt = undefined
          leg.returning = undefined
        }
        leg.base = h
      } else if (
        !leg.attempt &&
        leg.base !== undefined &&
        h >= cfg.start &&
        speed > 0 &&
        (leg.lastCompletedAt === undefined || t - leg.lastCompletedAt >= gapPolicy.minRearmMs) &&
        !(cfg.exercise === 'swing' && (legs.left.attempt || legs.right.attempt))
      ) {
        leg.attempt = {
          start: t,
          peak: t,
          best: f,
          amplitude: h - leg.base,
          speed,
          frames: 0,
          observedFrames: 0,
          peakObserved: !gapPolicy.requireObservedForValidScore || jointObserved,
          lost: elapsed > gap ? 'Gián đoạn theo dõi' : '',
        }
      }
      const a = leg.attempt
      if (a) {
        leg.returning = undefined
        a.frames++
        if (jointObserved) a.observedFrames = (a.observedFrames ?? 0) + 1
        if (h > a.best.height) {
          a.peak = t
          a.best = f
          a.amplitude = h - leg.base!
          a.peakObserved = !gapPolicy.requireObservedForValidScore || jointObserved
          const jointProv = frame.provenance?.[f.joint] ?? raw[f.joint]?.provenance
          a.peakPredictedOnly = jointProv === 'PREDICTED'
        }
        a.speed = Math.max(a.speed, speed)
        if (isDurationAbove(safeDurationMs(a.start, t), cfg.maxMs)) {
          const rep = complete(cfg, side, a, t, 'Quá thời gian trở về')
          if (rep) events.push(rep)
          legs[side] = {}
        }
      }
      return {
        side,
        ...f,
        phase: !a
          ? h <= cfg.reset
            ? 'ready'
            : 'prepare'
          : h < a.best.height - 0.08
            ? 'lowering'
            : h >= cfg.target
              ? 'peak'
              : 'raising',
      }
    })
    const active = readings[0].height >= readings[1].height ? readings[0] : readings[1]
    const reached = active.height >= cfg.target && !!legs[active.side].attempt
    const feedback =
      events.at(-1)?.reason ??
      (active.phase === 'lowering'
        ? 'Hạ chân về'
        : reached
          ? 'Đã tới mốc, hạ chân về'
          : active.phase === 'raising'
            ? 'Hướng tới mốc trong tầm thoải mái'
            : active.phase === 'ready'
              ? 'Sẵn sàng'
              : 'Về tư thế chuẩn bị')
    return (last = { t, points, issue, feedback, ...active, reached, events, refinedPose })
  }

  return { push, finish: () => interrupt(last?.t ?? 0, 'Chưa trở về tư thế ban đầu') }
}

// ============================================================================
//  Contract Adapters (Rep -> MotionEvent, MotionEngineConfig -> Config)
// ============================================================================

export const EXERCISE_TO_MOTION_ID: Record<Exercise, MotionId> = {
  raise: 'HIGH_KNEE_RAISE',
  run: 'HIGH_KNEE_RUN',
  flick: 'LEG_FLICK',
  swing: 'HIGH_LEG_SWING',
}

export const MOTION_ID_TO_EXERCISE: Partial<Record<MotionId, Exercise>> = {
  HIGH_KNEE_RAISE: 'raise',
  HIGH_KNEE_RUN: 'run',
  LEG_FLICK: 'flick',
  HIGH_LEG_SWING: 'swing',
}

export function mapExerciseToMotionId(exercise: Exercise): MotionId {
  return EXERCISE_TO_MOTION_ID[exercise]
}

export function mapMotionIdToExercise(motionId: MotionId): Exercise {
  const exercise = MOTION_ID_TO_EXERCISE[motionId]
  if (!exercise) {
    throw new Error(`Unsupported MotionId in motion-core: ${motionId}`)
  }
  return exercise
}

const REASON_TO_CODE: Record<string, string> = {
  'Gối chưa tới mốc': 'LOW_LIFT',
  'Cổ chân chưa tới mốc': 'LOW_LIFT',
  'Thân nghiêng quá mốc thử nghiệm': 'TORSO_LEAN',
  'Gối còn gập tại đỉnh': 'KNEE_BENT',
  'Bàn chân chưa nâng rõ': 'LOW_FOOT_LIFT',
  'Chân bị che, chưa xác nhận được đỉnh': 'OCCLUDED',
  'Gián đoạn theo dõi': 'TRACKING_LOST',
  'Thời lượng ngoài khoảng đo': 'OUT_OF_DURATION',
  'Chưa xác định được chân trụ': 'NO_SUPPORT_LEG',
  'Quá thời gian trở về': 'TIMEOUT',
  'Chưa trở về tư thế ban đầu': 'INCOMPLETE_RETURN',
  'Thiếu mẫu quanh đỉnh': 'INSUFFICIENT_PEAK_SAMPLES',
  'Đỉnh chỉ có dữ liệu dự đoán': 'PREDICTED_ONLY_PEAK',
}

export function mapStatusToOutcome(status: Status): MotionOutcome {
  switch (status) {
    case 'valid':
      return 'HIT'
    case 'invalid':
      return 'INVALID'
    case 'unscorable':
      return 'UNSCORABLE'
  }
}

export function computeQualityScore(rep: Rep, config?: Config): number {
  if (rep.status !== 'valid') return 0
  const target = config?.target ?? rep.metrics.target ?? 0
  const amplitude = config?.amplitude ?? rep.metrics.amplitude ?? 0.3
  const height = rep.metrics.height ?? target
  const margin = Math.max(0, height - target)
  const scale = Math.max(0.1, amplitude)
  const raw = 0.7 + 0.3 * Math.min(1, margin / scale)
  return Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0))
}

export function mapRepToMotionEvent(
  rep: Rep,
  eventIndex: number,
  sessionStartMs = 0,
  config?: Config,
): MotionEvent {
  const outcome = mapStatusToOutcome(rep.status)
  const event: MotionEvent = {
    eventIndex,
    timestampMs: Math.max(0, rep.end - sessionStartMs),
    side: rep.side === 'left' ? 'LEFT' : 'RIGHT',
    outcome,
    qualityScore: computeQualityScore(rep, config),
  }
  if (outcome !== 'HIT' && rep.reason) {
    event.reason = REASON_TO_CODE[rep.reason] ?? rep.reason
  }
  if (Number.isFinite(rep.metrics.cadence)) {
    event.cadence = rep.metrics.cadence
  }
  if (rep.metrics.alternating !== undefined) {
    event.alternating = rep.metrics.alternating === 1
  }
  return event
}

export function summarizeMotionEvents(events: MotionEvent[]): MotionEventsSummary {
  let hitCount = 0
  let missCount = 0
  let invalidCount = 0
  let unscorableCount = 0
  let qualitySum = 0
  let latencySum = 0
  let latencyCount = 0

  for (const ev of events) {
    if (ev.outcome === 'HIT') {
      hitCount++
      qualitySum += Math.max(0, Math.min(1, ev.qualityScore))
    } else if (ev.outcome === 'MISS') {
      missCount++
    } else if (ev.outcome === 'INVALID') {
      invalidCount++
    } else {
      unscorableCount++
    }
    if (ev.latencyMs !== undefined && Number.isFinite(ev.latencyMs)) {
      latencySum += ev.latencyMs
      latencyCount++
    }
  }

  return {
    totalEvents: events.length,
    hitCount,
    missCount,
    invalidCount,
    unscorableCount,
    avgQualityScore: hitCount > 0 ? qualitySum / hitCount : 0,
    ...(latencyCount > 0 ? { avgLatencyMs: latencySum / latencyCount } : {}),
  }
}

const VALID_PHASES = new Set<MotionPhase>(['lost', 'ready', 'prepare', 'raising', 'peak', 'lowering'])

function toMotionPhase(phase: string): MotionPhase {
  return VALID_PHASES.has(phase as MotionPhase) ? (phase as MotionPhase) : 'lost'
}

export function createMotionEngine(config: MotionEngineConfig): MotionEngineHandle {
  const exercise = mapMotionIdToExercise(config.exercise)
  const base = defaults(exercise, config.view)
  const cfg: Config = {
    ...base,
    version: config.algorithmVersion || base.version,
    confidence: config.confidence,
  }
  const engine = createEngine(cfg)
  let sessionStartMs: number | undefined
  let nextEventIndex = 0

  return {
    push(rawFrame: unknown): MotionEngineSample {
      const frame = rawFrame as Frame
      if (sessionStartMs === undefined && Number.isFinite(frame?.t)) {
        sessionStartMs = frame.t
      }
      const sample = engine.push(frame)
      const baseMs = sessionStartMs ?? 0
      const events = sample.events.map((rep) => mapRepToMotionEvent(rep, nextEventIndex++, baseMs, cfg))
      return {
        phase: toMotionPhase(sample.phase),
        side: sample.issue ? null : sample.side,
        height: sample.height,
        angle: sample.issue ? null : sample.angle,
        reached: sample.reached,
        issue: sample.issue || null,
        feedback: sample.feedback || null,
        events,
      }
    },
    finish(): MotionEvent[] {
      const baseMs = sessionStartMs ?? 0
      return engine.finish().map((rep) => mapRepToMotionEvent(rep, nextEventIndex++, baseMs, cfg))
    },
  }
}
