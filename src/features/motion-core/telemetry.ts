import type {
  DropReason,
  ProfileSwitchEvent,
  ProvenanceCounts,
  Rep,
  TelemetrySnapshot,
} from './types'

const MAX_SAMPLES = 300

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)))
  return sorted[idx]
}

function avg(arr: number[]): number {
  if (!arr.length) return 0
  return arr.reduce((s, n) => s + n, 0) / arr.length
}

function pushBounded(arr: number[], value: number, limit = MAX_SAMPLES): void {
  if (!Number.isFinite(value) || value < 0) return
  arr.push(value)
  if (arr.length > limit) arr.shift()
}

export class MotionTelemetryCollector {
  public enabled: boolean
  private startTimeMs: number | undefined
  private lastSourceTimeMs: number | undefined
  private lastRenderTimeMs: number | undefined
  private capturedFrames = 0
  private processedFrames = 0
  private renderedFrames = 0
  private renderElapsedMs = 0
  private maxGapMs = 0
  private lastPoseAgeMs = 0
  private trackingInsufficient = false

  private readonly droppedByReason: Record<DropReason, number> = {
    scheduler_replaced: 0,
    camera_dropped: 0,
    duplicate_ts: 0,
    inference_error: 0,
    invalid_source: 0,
  }

  private readonly captureLatencies: number[] = []
  private readonly preprocessLatencies: number[] = []
  private readonly transferLatencies: number[] = []
  private readonly inferenceLatencies: number[] = []
  private readonly refinementLatencies: number[] = []
  private readonly assessmentLatencies: number[] = []
  private readonly renderLatencies: number[] = []
  private readonly endToEndLatencies: number[] = []
  private readonly sampleIntervals: number[] = []
  private readonly confidences: number[] = []

  private readonly provenance: ProvenanceCounts = {
    OBSERVED: 0,
    FILTERED: 0,
    MODEL_ESTIMATED: 0,
    PREDICTED: 0,
    MISSING: 0,
  }

  private runtime: TelemetrySnapshot['runtime'] = {
    model: 'lite',
    delegate: 'CPU',
    workerMode: 'main-thread',
    profile: 'balanced',
    inferenceWidth: 640,
    inferenceHeight: 480,
  }

  private profileSwitches: ProfileSwitchEvent[] = []
  private reps: Rep[] = []

  constructor(enabled = true, runtime?: Partial<TelemetrySnapshot['runtime']>) {
    this.enabled = enabled
    if (runtime) this.runtime = { ...this.runtime, ...runtime }
  }

  setRuntime(runtime: Partial<TelemetrySnapshot['runtime']>): void {
    this.runtime = { ...this.runtime, ...runtime }
  }

  setTrackingInsufficient(value: boolean): void {
    this.trackingInsufficient = value
  }

  recordCapture(): void {
    if (!this.enabled) return
    this.capturedFrames++
  }

  recordDrop(reason: DropReason, count = 1): void {
    if (!this.enabled || count <= 0) return
    this.droppedByReason[reason] += count
  }

  recordFrame(params: {
    sourceTimeMs: number
    inferenceLatencyMs: number
    captureLatencyMs?: number
    preprocessLatencyMs?: number
    transferLatencyMs?: number
    refinementLatencyMs?: number
    assessmentLatencyMs?: number
    endToEndLatencyMs?: number
    poseAgeMs?: number
    confidence?: number
    provenanceCounts?: ProvenanceCounts
  }): void {
    if (!this.enabled) return
    if (this.startTimeMs === undefined) this.startTimeMs = params.sourceTimeMs
    if (this.lastSourceTimeMs !== undefined && params.sourceTimeMs > this.lastSourceTimeMs) {
      const gap = params.sourceTimeMs - this.lastSourceTimeMs
      pushBounded(this.sampleIntervals, gap)
      if (gap > this.maxGapMs) this.maxGapMs = gap
    }
    this.lastSourceTimeMs = params.sourceTimeMs
    this.processedFrames++

    pushBounded(this.inferenceLatencies, params.inferenceLatencyMs)
    if (params.captureLatencyMs !== undefined) pushBounded(this.captureLatencies, params.captureLatencyMs)
    if (params.preprocessLatencyMs !== undefined)
      pushBounded(this.preprocessLatencies, params.preprocessLatencyMs)
    if (params.transferLatencyMs !== undefined) pushBounded(this.transferLatencies, params.transferLatencyMs)
    if (params.refinementLatencyMs !== undefined)
      pushBounded(this.refinementLatencies, params.refinementLatencyMs)
    if (params.assessmentLatencyMs !== undefined)
      pushBounded(this.assessmentLatencies, params.assessmentLatencyMs)
    if (params.endToEndLatencyMs !== undefined)
      pushBounded(this.endToEndLatencies, params.endToEndLatencyMs)
    if (params.poseAgeMs !== undefined && Number.isFinite(params.poseAgeMs)) {
      this.lastPoseAgeMs = params.poseAgeMs
    }
    if (params.confidence !== undefined && Number.isFinite(params.confidence)) {
      pushBounded(this.confidences, params.confidence)
    }
    if (params.provenanceCounts) {
      this.provenance.OBSERVED += params.provenanceCounts.OBSERVED
      this.provenance.FILTERED += params.provenanceCounts.FILTERED
      this.provenance.MODEL_ESTIMATED += params.provenanceCounts.MODEL_ESTIMATED
      this.provenance.PREDICTED += params.provenanceCounts.PREDICTED
      this.provenance.MISSING += params.provenanceCounts.MISSING
    }
  }

  recordRender(renderLatencyMs: number, nowMs = performance.now()): void {
    if (!this.enabled) return
    if (this.lastRenderTimeMs !== undefined && nowMs > this.lastRenderTimeMs) {
      this.renderElapsedMs += nowMs - this.lastRenderTimeMs
    }
    this.lastRenderTimeMs = nowMs
    this.renderedFrames++
    pushBounded(this.renderLatencies, renderLatencyMs)
  }

  recordProfileSwitch(ev: ProfileSwitchEvent): void {
    if (!this.enabled) return
    this.profileSwitches.push(ev)
    if (this.profileSwitches.length > 50) this.profileSwitches.shift()
    this.runtime = { ...this.runtime, profile: ev.to }
  }

  setReps(reps: Rep[]): void {
    this.reps = reps
  }

  snapshot(): TelemetrySnapshot {
    const elapsedMs =
      this.startTimeMs !== undefined && this.lastSourceTimeMs !== undefined
        ? Math.max(0, this.lastSourceTimeMs - this.startTimeMs)
        : 0
    const droppedFrames = Object.values(this.droppedByReason).reduce((s, n) => s + n, 0)
    const sortedInf = [...this.inferenceLatencies].sort((a, b) => a - b)
    const totalFramesForSource = this.processedFrames + droppedFrames
    const inferenceFps = elapsedMs > 0 ? (1000 * Math.max(0, this.processedFrames - 1)) / elapsedMs : 0
    const sourceFps = elapsedMs > 0 ? (1000 * Math.max(0, totalFramesForSource - 1)) / elapsedMs : 0
    const renderFps =
      this.renderElapsedMs > 0 ? (1000 * Math.max(0, this.renderedFrames - 1)) / this.renderElapsedMs : 0

    let valid = 0
    let invalid = 0
    let unscorable = 0
    const rejectionReasons: Record<string, number> = {}
    for (const r of this.reps) {
      if (r.status === 'valid') valid++
      else if (r.status === 'invalid') invalid++
      else unscorable++
      if (r.status !== 'valid' && r.reason) {
        rejectionReasons[r.reason] = (rejectionReasons[r.reason] ?? 0) + 1
      }
    }

    return {
      enabled: this.enabled,
      elapsedMs,
      sourceFps,
      capturedFrames: Math.max(this.capturedFrames, totalFramesForSource),
      processedFrames: this.processedFrames,
      droppedFrames,
      droppedByReason: { ...this.droppedByReason },
      inferenceFps,
      renderFps,
      latencyMs: {
        capture: avg(this.captureLatencies),
        preprocess: avg(this.preprocessLatencies),
        transfer: avg(this.transferLatencies),
        inference: avg(this.inferenceLatencies),
        refinement: avg(this.refinementLatencies),
        assessment: avg(this.assessmentLatencies),
        render: avg(this.renderLatencies),
        endToEnd: avg(this.endToEndLatencies),
        p50: percentile(sortedInf, 0.5),
        p95: percentile(sortedInf, 0.95),
        p99: percentile(sortedInf, 0.99),
        max: sortedInf.at(-1) ?? 0,
      },
      poseAgeMs: this.lastPoseAgeMs,
      sampleIntervalMs: {
        avg: avg(this.sampleIntervals),
        maxGap: this.maxGapMs,
      },
      runtime: { ...this.runtime },
      profileSwitches: [...this.profileSwitches],
      landmarkConfidenceAvg: avg(this.confidences),
      provenance: { ...this.provenance },
      reps: {
        total: this.reps.length,
        valid,
        invalid,
        unscorable,
        rejectionReasons,
      },
      trackingInsufficient: this.trackingInsufficient,
    }
  }

  /** Exports telemetry JSON while keeping top-level legacy fields for backward compatibility. */
  exportJson(extra?: Record<string, unknown>): Record<string, unknown> {
    const snap = this.snapshot()
    return {
      version: 'motion-telemetry.v2',
      processed: snap.processedFrames,
      dropped: snap.droppedFrames,
      fps: snap.inferenceFps,
      latency: snap.latencyMs.inference,
      reps: snap.reps,
      ...extra,
      telemetry: snap,
    }
  }

  reset(): void {
    this.startTimeMs = undefined
    this.lastSourceTimeMs = undefined
    this.lastRenderTimeMs = undefined
    this.capturedFrames = 0
    this.processedFrames = 0
    this.renderedFrames = 0
    this.renderElapsedMs = 0
    this.maxGapMs = 0
    this.lastPoseAgeMs = 0
    this.trackingInsufficient = false
    for (const k of Object.keys(this.droppedByReason) as DropReason[]) {
      this.droppedByReason[k] = 0
    }
    this.captureLatencies.length = 0
    this.preprocessLatencies.length = 0
    this.transferLatencies.length = 0
    this.inferenceLatencies.length = 0
    this.refinementLatencies.length = 0
    this.assessmentLatencies.length = 0
    this.renderLatencies.length = 0
    this.endToEndLatencies.length = 0
    this.sampleIntervals.length = 0
    this.confidences.length = 0
    this.provenance.OBSERVED = 0
    this.provenance.FILTERED = 0
    this.provenance.MODEL_ESTIMATED = 0
    this.provenance.PREDICTED = 0
    this.provenance.MISSING = 0
    this.profileSwitches = []
    this.reps = []
  }
}
