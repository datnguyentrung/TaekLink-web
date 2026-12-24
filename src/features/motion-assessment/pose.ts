import { createMediaPipePoseAdapter } from '../motion-core/pose'
import type { DelegateMode, ModelVariant } from '../motion-core/types'
import { resolveProductionPoseAssets } from '../game/adventure/motion/production-pose-assets'
import type { Clip, Frame } from './types'

export type OpenPoseOptions = {
  numPoses?: number
  delegate?: DelegateMode
  modelVariant?: ModelVariant
}

/** Motion Lab uses the same bundled pose assets as the game. */
export async function openPose(delegate: DelegateMode = 'CPU', numPoses: 1 | 2 = 2) {
  return createMediaPipePoseAdapter({
    ...resolveProductionPoseAssets(),
    numPoses,
    delegate,
  })
}

export async function openPoseWithDelegate(
  preferred: DelegateMode = 'CPU',
  numPoses: 1 | 2 = 2,
) {
  if (preferred === 'GPU') {
    try {
      const detector = await openPose('GPU', numPoses)
      return { detector, delegate: 'GPU' as const, fallback: false }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(`Không thể khởi tạo GPU (${message}).`, { cause: error })
    }
  }
  const detector = await openPose('CPU', numPoses)
  return { detector, delegate: 'CPU' as const, fallback: false }
}

/** Prefers requested delegate (default GPU) and falls back cleanly to CPU when unavailable. */
export async function openPoseWithInfo(options: OpenPoseOptions = {}) {
  const assets = resolveProductionPoseAssets()
  const numPoses = options.numPoses ?? 1
  const requested = options.delegate ?? 'GPU'
  const modelVariant: ModelVariant = options.modelVariant ?? 'lite'
  if (requested === 'GPU') {
    try {
      const detector = await createMediaPipePoseAdapter({
        ...assets,
        numPoses,
        delegate: 'GPU',
        modelVariant,
      })
      return {
        detector,
        delegate: 'GPU' as const,
        fallback: false,
        modelVariant,
        workerMode: 'main-thread' as const,
      }
    } catch {
      // Fallback cleanly on devices/browsers without WebGL/GPU delegate support.
    }
  }
  const detector = await createMediaPipePoseAdapter({
    ...assets,
    numPoses,
    delegate: 'CPU',
    modelVariant,
  })
  return {
    detector,
    delegate: 'CPU' as const,
    fallback: requested === 'GPU',
    modelVariant,
    workerMode: 'main-thread' as const,
  }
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

export type ScanMode = 'seek' | 'sequential'

export type ScanOptions = {
  /** Max longest edge (px) drawn to an offscreen canvas before inference. 0 = original resolution. */
  maxEdge?: number
  numPoses?: 1 | 2
  mode?: ScanMode
}

/** Offline decoder for Motion Lab.
 * - `seek`: exact per-PTS seeking (default for backward compatibility / tests).
 * - `sequential`: plays muted video with `requestVideoFrameCallback` to eliminate H.264 I-frame seek stalls.
 */
export async function scan(
  clip: Clip,
  signal: AbortSignal,
  onProgress: (
    ratio: number,
    stats?: { decodeMs: number; inferMs: number; count: number; total: number },
  ) => void,
  preferredDelegate: 'CPU' | 'GPU' = 'CPU',
  options?: ScanOptions,
) {
  signal.throwIfAborted()
  const maxEdge = options?.maxEdge ?? 0
  const numPoses = options?.numPoses ?? 2
  const requestedMode: ScanMode = options?.mode ?? 'seek'
  const start = performance.now()
  const { detector: pose, delegate, fallback } = await openPoseWithDelegate(preferredDelegate, numPoses)
  const loaded = performance.now()
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = clip.url
  const canvas = maxEdge > 0 ? document.createElement('canvas') : null
  const ctx = canvas?.getContext('2d') ?? null

  const toPoseSource = (v: HTMLVideoElement) => {
    if (!canvas || !ctx || maxEdge <= 0 || !v.videoWidth || !v.videoHeight) return v
    const longest = Math.max(v.videoWidth, v.videoHeight)
    if (longest <= maxEdge) return v
    const scale = maxEdge / longest
    const w = Math.max(1, Math.round(v.videoWidth * scale))
    const h = Math.max(1, Math.round(v.videoHeight * scale))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    ctx.drawImage(v, 0, 0, w, h)
    return canvas
  }

  try {
    await decode(video, signal)
    const pts =
      clip.ptsMs ??
      Array.from({ length: Math.round(video.duration * clip.fps) }, (_, i) => (i * 1000) / clip.fps)
    if (!pts.length) throw new Error('Video không có khung hình.')

    const frames: Frame[] = []
    let decodeMs = 0
    let inferMs = 0
    const useSequential =
      requestedMode === 'sequential' &&
      typeof video.requestVideoFrameCallback === 'function' &&
      typeof video.play === 'function'

    if (useSequential) {
      const durationMs = Math.max(1, video.duration * 1000)
      let prevT = -Infinity
      let lastCallbackAt = performance.now()
      await new Promise<void>((resolve, reject) => {
        let cbId = 0
        let finished = false
        const cleanup = () => {
          finished = true
          if (cbId) video.cancelVideoFrameCallback(cbId)
          video.removeEventListener('ended', onEnded)
          video.removeEventListener('error', onError)
          signal.removeEventListener('abort', onAbort)
        }
        const done = () => {
          if (finished) return
          cleanup()
          resolve()
        }
        const fail = (err: unknown) => {
          if (finished) return
          cleanup()
          reject(err)
        }
        const onEnded = () => done()
        const onError = () => fail(new Error(video.error?.message || 'Không đọc được video.'))
        const onAbort = () => fail(signal.reason)
        const onFrame = (_now: number, meta: VideoFrameCallbackMetadata) => {
          if (finished) return
          try {
            const now = performance.now()
            const t = meta.mediaTime * 1000
            if (t > prevT) {
              decodeMs += Math.max(0, now - lastCallbackAt)
              prevT = t
              const frame = pose.detect(toPoseSource(video), t)
              inferMs += frame.latency
              frames.push(frame)
              lastCallbackAt = performance.now()
              onProgress(Math.min(1, t / durationMs), {
                decodeMs,
                inferMs,
                count: frames.length,
                total: pts.length,
              })
            }
            if (!video.ended) {
              cbId = video.requestVideoFrameCallback(onFrame)
            } else {
              done()
            }
          } catch (err) {
            fail(err)
          }
        }
        video.addEventListener('ended', onEnded, { once: true })
        video.addEventListener('error', onError, { once: true })
        signal.addEventListener('abort', onAbort, { once: true })
        video.playbackRate = 1
        lastCallbackAt = performance.now()
        cbId = video.requestVideoFrameCallback(onFrame)
        void video.play().catch(fail)
      })
    } else {
      for (const [index, t] of pts.entries()) {
        const next = pts[index + 1] ?? video.duration * 1000
        const decodeStart = performance.now()
        await decode(video, signal, (t + next) / 2000)
        decodeMs += performance.now() - decodeStart
        signal.throwIfAborted()
        const frame = pose.detect(toPoseSource(video), t)
        inferMs += frame.latency
        frames.push(frame)
        onProgress(frames.length / pts.length, {
          decodeMs,
          inferMs,
          count: frames.length,
          total: pts.length,
        })
      }
    }
    return {
      frames,
      loadMs: loaded - start,
      elapsedMs: performance.now() - loaded,
      decodeMs,
      inferMs,
      delegate,
      fallback,
      maxEdge,
      numPoses,
      mode: useSequential ? 'sequential' : 'seek',
    }
  } finally {
    video.pause?.()
    video.removeAttribute('src')
    video.load()
    pose.close()
  }
}
