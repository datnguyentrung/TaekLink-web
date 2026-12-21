import { createMediaPipePoseAdapter } from '../motion-core/pose'
import { resolveProductionPoseAssets } from '../game/adventure/motion/production-pose-assets'
import type { Clip, Frame } from './types'

export type OpenPoseOptions = {
  numPoses?: number
  delegate?: 'GPU' | 'CPU'
}

/** Motion Lab uses the same bundled pose assets as the game.
 * Prefers GPU delegate for lower frame latency and falls back to CPU when unavailable.
 */
export async function openPoseWithInfo(options: OpenPoseOptions = {}) {
  const assets = resolveProductionPoseAssets()
  const numPoses = options.numPoses ?? 2
  const requested = options.delegate ?? 'GPU'
  if (requested === 'GPU') {
    try {
      const detector = await createMediaPipePoseAdapter({
        ...assets,
        numPoses,
        delegate: 'GPU',
      })
      return { detector, delegate: 'GPU' as const }
    } catch {
      // Fallback cleanly on devices/browsers without WebGL/GPU delegate support.
    }
  }
  const detector = await createMediaPipePoseAdapter({
    ...assets,
    numPoses,
    delegate: 'CPU',
  })
  return { detector, delegate: 'CPU' as const }
}

export async function openPose(options: OpenPoseOptions = {}) {
  const { detector } = await openPoseWithInfo(options)
  return detector
}

async function decode(video: HTMLVideoElement, signal: AbortSignal, time?: number) {
  signal.throwIfAborted()
  const listeners = new AbortController()
  const options = { signal: listeners.signal }
  const timeout = window.setTimeout(() => video.dispatchEvent(new Event('error')), 30000)
  try {
    await new Promise<void>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), options)
      video.addEventListener(
        'error',
        () => reject(new Error(video.error?.message || 'Không đọc được video.')),
        options,
      )
      if (time === undefined) {
        video.addEventListener('loadedmetadata', () => resolve(), options)
        video.load()
      } else {
        video.addEventListener('seeked', () => resolve(), options)
        video.currentTime = time
      }
    })
  } finally {
    window.clearTimeout(timeout)
    listeners.abort()
  }
}

/** Paused decoder, independent of rendered FPS and playback speed.
 * Seek inside each presentation interval, use its original PTS for inference.
 */
export async function scan(clip: Clip, signal: AbortSignal, onProgress: (ratio: number) => void) {
  signal.throwIfAborted()
  const start = performance.now()
  const pose = await openPose()
  const loaded = performance.now()
  const video = document.createElement('video')
  try {
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.src = clip.url
    await decode(video, signal)
    const pts =
      clip.ptsMs ??
      Array.from({ length: Math.round(video.duration * clip.fps) }, (_, i) => (i * 1000) / clip.fps)
    if (!pts.length) throw new Error('Video không có khung hình.')
    const frames: Frame[] = []
    for (const [index, t] of pts.entries()) {
      const next = pts[index + 1] ?? video.duration * 1000
      await decode(video, signal, (t + next) / 2000)
      signal.throwIfAborted()
      frames.push(pose.detect(video, t))
      onProgress(frames.length / pts.length)
    }
    return { frames, loadMs: loaded - start, elapsedMs: performance.now() - loaded }
  } finally {
    video.removeAttribute('src')
    video.load()
    pose.close()
  }
}
