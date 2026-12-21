import { createEngine, startMotionSession } from '../motion-core'
import { openPoseWithInfo, type scan } from './pose'
import type { Clip, Config, Frame, Rep, Result, Sample } from './types'

export type Recording = Awaited<ReturnType<typeof scan>>

export function replay(clip: Clip, config: Config, recording: Recording) {
  const { frames, loadMs, elapsedMs } = recording
  const engine = createEngine(config)
  const samples = frames.map((f) => engine.push(f))
  const reps = [...samples.flatMap((s) => s.events), ...engine.finish()]
  const result: Result = {
    clip,
    config,
    model: 'Pose Landmarker Lite float16 v1 · Tasks 1.4.0 CPU',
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
  cameraFps?: number
  delegate?: 'GPU' | 'CPU'
}

export type CameraOptions = {
  singlePerson?: boolean
  fastShutter?: boolean
}

export async function camera(
  video: HTMLVideoElement,
  config: Config,
  front: boolean,
  signal: AbortSignal,
  update: (live: Live) => void,
  getRotation: () => number,
  options: CameraOptions = {},
) {
  const { detector: pose, delegate } = await openPoseWithInfo({
    numPoses: options.singlePerson ? 1 : 2,
    delegate: 'GPU',
  })
  try {
    const handle = startMotionSession({
      video,
      config,
      pose,
      facingMode: front ? 'user' : 'environment',
      calibrationMs: 3000,
      signal,
      getRotation,
      preferFastCapture: true,
      fastExposure: options.fastShutter ?? true,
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
          cameraFps: live.cameraFps,
          delegate,
        })
      },
    })
    await handle.finished
  } finally {
    pose.close()
  }
}
