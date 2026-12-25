import {
  createEngine,
  startMotionSession,
  type DelegateMode,
  type DropReason,
  type ModelVariant,
  type PerformanceProfileName,
  type TelemetrySnapshot,
  type WorkerMode,
} from '../motion-core'
import { openPoseWithInfo, type scan } from './pose'
import type { Clip, Config, Frame, Rep, Result, Sample } from './types'

export type Recording = Awaited<ReturnType<typeof scan>> & {
  delegate?: DelegateMode
  modelVariant?: ModelVariant
}

export function replay(clip: Clip, config: Config, recording: Recording) {
  const { frames, loadMs, elapsedMs } = recording
  const engine = createEngine(config)
  const samples = frames.map((f) => engine.push(f))
  const reps = [...samples.flatMap((s) => s.events), ...engine.finish()]
  const variantLabel = recording.modelVariant === 'full' ? 'Full' : 'Lite'
  const delegateLabel = recording.delegate ?? 'CPU'
  const result: Result = {
    clip,
    config,
    model: `Pose Landmarker ${variantLabel} float16 v1 · Tasks 1.4.0 ${delegateLabel}${recording.fallback ? ' (fallback)' : ''}`,
    reps,
    processed: frames.length,
    lost: samples.filter((s) => s.issue).length,
    loadMs,
    elapsedMs,
    latency: frames.length ? frames.reduce((n, f) => n + f.latency, 0) / frames.length : 0,
  }
  return { samples, result }
}

export type Live = {
  frame: Frame
  visualFrame?: Frame
  sample: Sample
  reps: Rep[]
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

export type CameraOptions = {
  singlePerson?: boolean
  fastShutter?: boolean
  enableDualPipeline?: boolean
  enableTelemetry?: boolean
  calibrationMs?: number
  onVisualUpdate?: (live: Live) => void
}

export async function camera(
  video: HTMLVideoElement,
  config: Config,
  front: boolean,
  signal: AbortSignal,
  update: (live: Live) => void,
  getRotation: () => number,
  sourceVideoUrl?: string,
  preferredDelegate: DelegateMode = 'CPU',
  onDelegate?: (actual: DelegateMode, fallback: boolean) => void,
  options: CameraOptions = {},
) {
  const { detector: pose, delegate, fallback, modelVariant, workerMode } = await openPoseWithInfo({
    numPoses: options.singlePerson ? 1 : 2,
    delegate: preferredDelegate,
  })
  onDelegate?.(delegate, fallback)
  const mapLive = (live: {
    frame: Frame
    visualFrame?: Frame
    sample: Sample
    reps: Rep[]
    prompt: string
    countdown?: number
    startedAt?: number
    processed: number
    dropped: number
    fps: number
    cameraFps?: number
    profile?: PerformanceProfileName
    droppedByReason?: Record<DropReason, number>
    telemetry?: TelemetrySnapshot
  }): Live => ({
    frame: live.frame,
    visualFrame: live.visualFrame,
    sample: live.sample,
    reps: live.reps,
    prompt: live.prompt,
    countdown: live.countdown,
    startedAt: live.startedAt,
    processed: live.processed,
    dropped: live.dropped,
    fps: live.fps,
    cameraFps: live.cameraFps,
    delegate,
    workerMode,
    modelVariant,
    profile: live.profile,
    droppedByReason: live.droppedByReason,
    telemetry: live.telemetry,
  })
  try {
    const handle = startMotionSession({
      video,
      config,
      pose,
      facingMode: front ? 'user' : 'environment',
      sourceVideoUrl,
      calibrationMs: sourceVideoUrl ? 0 : (options.calibrationMs ?? 3000),
      signal,
      getRotation,
      preferFastCapture: true,
      fastExposure: options.fastShutter ?? true,
      enableDualPipeline: options.enableDualPipeline ?? true,
      enableTelemetry: options.enableTelemetry ?? true,
      runtimeMeta: {
        delegate,
        workerMode,
        model: modelVariant,
      },
      onVisualUpdate: options.onVisualUpdate
        ? (live) => options.onVisualUpdate!(mapLive(live))
        : undefined,
      onUpdate: (live) => update(mapLive(live)),
    })
    await handle.finished
  } finally {
    pose.close()
  }
}
