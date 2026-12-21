import { angle, createEngine, mapRepToMotionEvent } from './engine'
import type {
  LiveMotionStatus,
  LiveMotionUpdate,
  MotionEvent,
  MotionSessionHandle,
  MotionSessionOptions,
  Rep,
  Sample,
} from './types'

const FRAME_CALLBACK_TIMEOUT_MS = 300
const FRAME_STALL_TIMEOUT_MS = 3000
const MAX_CANVAS_FRAME_EDGE = 640
const FAST_EXPOSURE_TARGET_100US = 83 // ~1/120s in W3C ImageCapture 100µs units

async function applyFastExposure(track: MediaStreamTrack | undefined): Promise<void> {
  if (!track || typeof track.getCapabilities !== 'function' || typeof track.applyConstraints !== 'function') {
    return
  }
  try {
    const caps = track.getCapabilities() as MediaTrackCapabilities & {
      exposureMode?: string[]
      exposureTime?: { min?: number; max?: number }
    }
    const advanced: Record<string, unknown> = {}
    if (
      caps.exposureMode?.includes('manual') &&
      caps.exposureTime?.min !== undefined &&
      caps.exposureTime?.max !== undefined
    ) {
      advanced.exposureMode = 'manual'
      advanced.exposureTime = Math.min(
        caps.exposureTime.max,
        Math.max(caps.exposureTime.min, FAST_EXPOSURE_TARGET_100US),
      )
    }
    if (Object.keys(advanced).length > 0) {
      await track.applyConstraints({ advanced: [advanced as MediaTrackConstraintSet] })
    }
  } catch {
    // Best-effort: unsupported cameras fall back to auto exposure.
  }
}

// A standing pose can have a different knee-to-torso ratio from the scoring reset threshold.
function isStandingForCalibration(sample: Sample, aspect: number): boolean {
  if (sample.issue) return false
  if (sample.phase === 'ready') return true
  if (sample.phase !== 'prepare') return false

  const p = sample.points
  const torsoHeight = (p[23].y + p[24].y - p[11].y - p[12].y) / 2
  return torsoHeight > 0 &&
    Math.abs(p[27].y - p[28].y) <= torsoHeight * 0.25 &&
    [0, 1].every((i) => p[23 + i].y < p[25 + i].y &&
      p[25 + i].y < p[27 + i].y &&
      angle(p[23 + i], p[25 + i], p[27 + i], aspect) >= 150)
}

export function startMotionSession(options: MotionSessionOptions): MotionSessionHandle {
  const {
    video,
    config,
    pose,
    facingMode = 'user',
    calibrationMs = 3000,
    onUpdate,
    signal: externalSignal,
    getRotation = () => 0,
    preferFastCapture = false,
    fastExposure = false,
  } = options

  const controller = new AbortController()
  const onExternalAbort = () => controller.abort(externalSignal?.reason)
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason)
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true })
    }
  }

  const finished = runSession(controller.signal).finally(() => {
    externalSignal?.removeEventListener('abort', onExternalAbort)
  })

  return {
    stop: () => controller.abort(),
    finished,
  }

  async function runSession(signal: AbortSignal): Promise<void> {
    if (signal.aborted) return
    if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera cần HTTPS hoặc localhost.')
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode,
        ...(preferFastCapture
          ? {
              width: { ideal: 640 },
              height: { ideal: 480 },
              frameRate: { ideal: 60 },
            }
          : {}),
      },
      audio: false,
    })
    let streamStopped = false
    const stopStream = () => {
      if (streamStopped) return
      streamStopped = true
      stream.getTracks().forEach((t) => t.stop())
    }
    if (signal.aborted) {
      stopStream()
      return
    }
    signal.addEventListener('abort', stopStream, { once: true })

    let engine = createEngine(config)
    let rotation = getRotation()
    let startedAt: number | undefined
    let readySince: number | undefined
    let active = false
    let previous = -1
    let processed = 0
    let dropped = 0
    let first = 0
    let shown = 0
    let reps: Rep[] = []
    let events: MotionEvent[] = []
    let latest: LiveMotionUpdate | undefined
    const canvas = document.createElement('canvas')
    const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent ?? '') ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

    try {
      video.srcObject = stream
      await video.play()
      signal.throwIfAborted()

      await new Promise<void>((resolve, reject) => {
        let id = 0
        let watchdog: ReturnType<typeof setTimeout> | undefined
        let useVideo = !appleMobile && !!video.requestVideoFrameCallback
        let copyFrames = appleMobile
        let lastFreshAt = performance.now()
        let lastMediaTime = -1
        let lastPresentedFrames = 0
        const cancelScheduledFrame = () => {
          clearTimeout(watchdog)
          if (useVideo) video.cancelVideoFrameCallback(id)
          else cancelAnimationFrame(id)
        }
        const fail = (error: unknown) => {
          cancelScheduledFrame()
          reject(error)
        }
        const schedule = () => {
          if (signal.aborted) return
          if (!useVideo) {
            id = requestAnimationFrame(tick)
            return
          }
          id = video.requestVideoFrameCallback(tick)
          watchdog = setTimeout(switchToPreviewFrames, FRAME_CALLBACK_TIMEOUT_MS)
        }
        function switchToPreviewFrames() {
          if (signal.aborted || !useVideo) return
          cancelScheduledFrame()
          useVideo = false
          copyFrames = true
          schedule()
        }
        signal.addEventListener(
          'abort',
          () => {
            cancelScheduledFrame()
            resolve()
          },
          { once: true },
        )
        const videoTrack = stream.getVideoTracks()[0]
        if (videoTrack) {
          videoTrack.onended = () => fail(new Error('Camera đã ngắt kết nối.'))
          if (fastExposure) {
            void applyFastExposure(videoTrack)
          }
        }

        function tick(_: number, meta?: VideoFrameCallbackMetadata) {
          if (signal.aborted) return
          clearTimeout(watchdog)
          try {
            const mediaTime = (meta?.mediaTime ?? video.currentTime) * 1000
            const now = performance.now()
            const quality = useVideo ? undefined : video.getVideoPlaybackQuality?.()
            const presentedFrames = quality ? quality.totalVideoFrames - quality.droppedVideoFrames : 0
            const hasNewFrame = mediaTime > lastMediaTime || presentedFrames > lastPresentedFrames
            if (hasNewFrame && video.readyState >= 2 && video.videoWidth && video.videoHeight) {
              // The preview may keep presenting frames even when its media clock stalls.
              const t = mediaTime > previous ? mediaTime : previous + Math.max(1, now - lastFreshAt)
              if (mediaTime > lastMediaTime) lastMediaTime = mediaTime
              lastPresentedFrames = presentedFrames
              lastFreshAt = now
              const nextRotation = getRotation()
              if (rotation !== nextRotation) {
                rotation = nextRotation
                engine = createEngine(config)
                readySince = startedAt = undefined
                active = false
                reps = []
                events = []
              }
              if (rotation || copyFrames) {
                const scale = copyFrames
                  ? Math.min(1, MAX_CANVAS_FRAME_EDGE / Math.max(video.videoWidth, video.videoHeight))
                  : 1
                const sourceWidth = Math.max(1, Math.round(video.videoWidth * scale))
                const sourceHeight = Math.max(1, Math.round(video.videoHeight * scale))
                const sideways = rotation % 180 !== 0
                const w = sideways ? sourceHeight : sourceWidth
                const h = sideways ? sourceWidth : sourceHeight
                if (canvas.width !== w || canvas.height !== h) {
                  canvas.width = w
                  canvas.height = h
                }
                const ctx = canvas.getContext('2d')!
                ctx.setTransform(1, 0, 0, 1, w / 2, h / 2)
                ctx.rotate((rotation * Math.PI) / 180)
                ctx.drawImage(video, -sourceWidth / 2, -sourceHeight / 2, sourceWidth, sourceHeight)
              }

              const frame = pose.detect(rotation || copyFrames ? canvas : video, t)
              if (!processed) {
                first = t
              } else {
                dropped += Math.max(
                  0,
                  meta
                    ? meta.presentedFrames - shown - 1
                    : Math.round(
                        ((t - previous) * (videoTrack?.getSettings().frameRate || 30)) / 1000,
                      ) - 1,
                )
              }
              shown = meta?.presentedFrames ?? 0
              const frameGap = t - previous
              previous = t
              processed++

              const sample = engine.push(frame)
              let countdown: number | undefined
              let prompt = ''
              let status: LiveMotionStatus

              if (!active) {
                // Allow slower inference during setup while still dropping the hold on tracking gaps.
                if (!isStandingForCalibration(sample, frame.aspect) || frameGap > 500) {
                  readySince = undefined
                } else {
                  readySince ??= t
                }
                const left =
                  readySince === undefined
                    ? Infinity
                    : Math.ceil((calibrationMs - (t - readySince)) / 1000)
                if (left <= 0) {
                  active = true
                  startedAt = t
                  engine = createEngine(config)
                  engine.push(frame)
                  prompt = 'Bắt đầu!'
                  status = 'active'
                } else {
                  status = sample.issue ? 'tracking_lost' : 'calibrating'
                  prompt =
                    sample.issue ||
                    (Number.isFinite(left) ? 'Giữ yên · ' + left : 'Đứng thẳng, hai chân chạm đất')
                  if (Number.isFinite(left)) countdown = left
                }
              } else {
                status = sample.issue ? 'tracking_lost' : 'active'
                if (sample.events.length) {
                  reps = reps.concat(sample.events)
                  const baseMs = startedAt ?? t
                  const mapped = sample.events.map((rep, idx) =>
                    mapRepToMotionEvent(rep, events.length + idx, baseMs, config),
                  )
                  events = events.concat(mapped)
                }
              }

              onUpdate(
                (latest = {
                  status,
                  frame,
                  sample,
                  reps,
                  events,
                  prompt,
                  countdown,
                  startedAt,
                  processed,
                  dropped,
                  fps: (1000 * (processed - 1)) / Math.max(1, t - first),
                  cameraFps: videoTrack?.getSettings().frameRate,
                }),
              )
            } else if (useVideo && now - lastFreshAt >= FRAME_CALLBACK_TIMEOUT_MS) {
              switchToPreviewFrames()
              return
            } else if (!useVideo && now - lastFreshAt >= FRAME_STALL_TIMEOUT_MS) {
              fail(new Error('Camera đang mở nhưng nhận diện không nhận được khung hình mới. Hãy thử mở lại camera.'))
              return
            }
            schedule()
          } catch (error) {
            fail(error)
          }
        }

        schedule()
      })

      if (active) {
        const end = engine.finish()
        if (end.length && latest) {
          const baseMs = startedAt ?? latest.frame.t
          const mapped = end.map((rep, idx) =>
            mapRepToMotionEvent(rep, events.length + idx, baseMs, config),
          )
          onUpdate({
            ...latest,
            reps: reps.concat(end),
            events: events.concat(mapped),
          })
        }
      }
    } finally {
      stopStream()
      if (video.srcObject === stream) video.srcObject = null
    }
  }
}
