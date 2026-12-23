/**
 * Reusable Pose Replay Test Harness (`src/features/motion-core/pose-replay-harness.ts`)
 *
 * Benchmarks a PoseRefinementEngine configuration across recorded or synthetic
 * Frame[] sequences, measuring:
 * - staticJitterRms (filter noise suppression at rest)
 * - accelerationLagMs (phase lag during fast upward acceleration)
 * - reversalLagMs (lag when reversing direction at peak)
 * - peakPreservationRatio (filtered peak / raw peak amplitude)
 * - processingLatencyP50Ms / processingLatencyP95Ms (JS refine() CPU time)
 */

import {
  createPoseRefinementEngine,
  type DeepPartial,
  type PoseRefinementConfig,
  type RefinedPose,
} from './pose-refinement'
import type { Frame, Point } from './types'

export interface ReplayBenchmarkMetrics {
  frameCount: number
  staticJitterRms: number
  peakPreservationRatio: number
  accelerationLagMs: number
  reversalLagMs: number
  processingLatencyP50Ms: number
  processingLatencyP95Ms: number
  poses: RefinedPose[]
}

function percentile(values: number[], p: number): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)))
  return sorted[idx]
}

export function replayPoseSequence(
  frames: Frame[],
  options?: {
    joint?: number
    refinementConfig?: DeepPartial<PoseRefinementConfig>
    useAnalysisOutput?: boolean
  },
): ReplayBenchmarkMetrics {
  const joint = options?.joint ?? 25
  const useAnalysis = options?.useAnalysisOutput ?? false
  const engine = createPoseRefinementEngine(options?.refinementConfig)

  const poses: RefinedPose[] = []
  const latencies: number[] = []
  const rawY: number[] = []
  const outY: number[] = []
  const times: number[] = []

  for (const frame of frames) {
    const pose = engine.refine(frame)
    poses.push(pose)
    latencies.push(pose.latencyMs)
    const rawPt = frame.people[0]?.[joint]
    const outSet = useAnalysis ? pose.analysisLandmarks : pose.landmarks
    const outPt = outSet[joint]
    if (rawPt && outPt && outPt.source !== 'UNAVAILABLE') {
      rawY.push(rawPt.y)
      outY.push(outPt.y)
      times.push(frame.t)
    }
  }

  // Static jitter RMS measured as frame-to-frame difference on the output trajectory
  let diffSqSum = 0
  let diffCount = 0
  for (let i = 1; i < outY.length; i++) {
    const d = outY[i] - outY[i - 1]
    diffSqSum += d * d
    diffCount++
  }
  const staticJitterRms = diffCount > 0 ? Math.sqrt(diffSqSum / diffCount) : 0

  // Peak (minimum y in normalized screen coords, assuming upward lift moves y smaller)
  const baseline = rawY.length ? rawY[0] : 0
  let rawMinIdx = 0
  let outMinIdx = 0
  for (let i = 1; i < rawY.length; i++) {
    if (rawY[i] < rawY[rawMinIdx]) rawMinIdx = i
    if (outY[i] < outY[outMinIdx]) outMinIdx = i
  }
  const rawAmp = baseline - (rawY[rawMinIdx] ?? baseline)
  const outAmp = baseline - (outY[outMinIdx] ?? baseline)
  const peakPreservationRatio = rawAmp > 0.01 ? outAmp / rawAmp : 1

  const reversalLagMs = times.length ? Math.max(0, times[outMinIdx] - times[rawMinIdx]) : 0

  // Acceleration lag: time difference to cross 50% of peak amplitude on the rising edge
  let rawHalfIdx = -1
  let outHalfIdx = -1
  if (rawAmp > 0.01) {
    const halfY = baseline - rawAmp * 0.5
    rawHalfIdx = rawY.findIndex((y) => y <= halfY)
    outHalfIdx = outY.findIndex((y) => y <= halfY)
  }
  const accelerationLagMs =
    rawHalfIdx >= 0 && outHalfIdx >= 0 ? Math.max(0, times[outHalfIdx] - times[rawHalfIdx]) : 0

  return {
    frameCount: frames.length,
    staticJitterRms,
    peakPreservationRatio,
    accelerationLagMs,
    reversalLagMs,
    processingLatencyP50Ms: percentile(latencies, 0.5),
    processingLatencyP95Ms: percentile(latencies, 0.95),
    poses,
  }
}

export function buildBasePose(visibility = 0.95, presence = 0.95): Point[] {
  const p: Point[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.15,
    z: 0,
    visibility,
    presence,
  }))
  p[11] = { x: 0.42, y: 0.28, z: 0, visibility, presence }
  p[12] = { x: 0.58, y: 0.28, z: 0, visibility, presence }
  p[13] = { x: 0.36, y: 0.42, z: 0, visibility, presence }
  p[14] = { x: 0.64, y: 0.42, z: 0, visibility, presence }
  p[15] = { x: 0.35, y: 0.54, z: 0, visibility, presence }
  p[16] = { x: 0.65, y: 0.54, z: 0, visibility, presence }
  p[23] = { x: 0.44, y: 0.54, z: 0, visibility, presence }
  p[24] = { x: 0.56, y: 0.54, z: 0, visibility, presence }
  p[25] = { x: 0.44, y: 0.72, z: 0, visibility, presence }
  p[26] = { x: 0.56, y: 0.72, z: 0, visibility, presence }
  p[27] = { x: 0.44, y: 0.9, z: 0, visibility, presence }
  p[28] = { x: 0.56, y: 0.9, z: 0, visibility, presence }
  return p
}

export function generateKneeRaiseFrames(options: {
  fps: number
  durationMs: number
  peakStartMs: number
  peakDurationMs: number
  liftAmplitude?: number
  aspect?: number
  dropEveryNFrames?: number
}): Frame[] {
  const {
    fps,
    durationMs,
    peakStartMs,
    peakDurationMs,
    liftAmplitude = 0.24,
    aspect = 9 / 16,
    dropEveryNFrames = 0,
  } = options
  const stepMs = 1000 / fps
  const frames: Frame[] = []
  let idx = 0
  for (let t = 0; t <= durationMs; t += stepMs) {
    idx++
    if (dropEveryNFrames > 0 && idx % dropEveryNFrames === 0) continue
    const p = buildBasePose()
    const phase = (t - peakStartMs) / peakDurationMs
    if (phase > 0 && phase < 1) {
      const lift = Math.sin(Math.PI * phase) * liftAmplitude
      p[25] = { ...p[25], y: p[25].y - lift }
      p[27] = { ...p[27], y: p[27].y - lift }
    }
    frames.push({ t, aspect, people: [p], latency: 4 })
  }
  return frames
}
