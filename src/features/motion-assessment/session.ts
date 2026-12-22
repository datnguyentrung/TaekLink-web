import { createEngine, startMotionSession } from '../motion-core'
import { openPoseWithDelegate, type scan } from './pose'
import type { Clip, Config, Frame, Rep, Result, Sample } from './types'

export type Recording = Awaited<ReturnType<typeof scan>>

export function replay(clip: Clip, config: Config, recording: Recording) {
  const { frames, loadMs, elapsedMs } = recording
  const engine = createEngine(config)
  const samples = frames.map((f) => engine.push(f))
  const reps = [...samples.flatMap((s) => s.events), ...engine.finish()]
  const delegateLabel = recording.delegate ?? 'CPU'
  const result: Result = {
    clip,
    config,
    model: `Pose Landmarker Lite float16 v1 · Tasks 1.4.0 ${delegateLabel}${recording.fallback ? ' (fallback)' : ''}`,
    reps,
    processed: frames.length,
    lost: samples.filter((s) => s.issue).length,
    loadMs,
    elapsedMs,
    latency: frames.reduce((n, f) => n + f.latency, 0) / frames.length,
  }
  return { samples, result }
}

export type Live = {
  frame: Frame
  sample: Sample
  reps: Rep[]
  prompt: string
  countdown?: number
  startedAt?: number
  processed: number
  dropped: number
  fps: number
}

export async function camera(
  video: HTMLVideoElement,
  config: Config,
  front: boolean,
  signal: AbortSignal,
  update: (live: Live) => void,
  getRotation: () => number,
  sourceVideoUrl?: string,
  preferredDelegate: 'CPU' | 'GPU' = 'CPU',
  onDelegate?: (actual: 'CPU' | 'GPU', fallback: boolean) => void,
) {
  const { detector: pose, delegate, fallback } = await openPoseWithDelegate(preferredDelegate)
  onDelegate?.(delegate, fallback)
  try {
    const handle = startMotionSession({
      video,
      config,
      pose,
      facingMode: front ? 'user' : 'environment',
      sourceVideoUrl,
      calibrationMs: sourceVideoUrl ? 0 : 3000,
      signal,
      getRotation,
      onUpdate: (live) => {
        update({
          frame: live.frame,
          sample: live.sample,
          reps: live.reps,
          prompt: live.prompt,
          countdown: live.countdown,
          startedAt: live.startedAt,
          processed: live.processed,
          dropped: live.dropped,
          fps: live.fps,
        })
      },
    })
    await handle.finished
  } finally {
    pose.close()
  }
}
