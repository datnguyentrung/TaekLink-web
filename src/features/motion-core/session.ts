import { DualPosePipeline } from './dual-pipeline'
import { angle, createEngine, mapRepToMotionEvent } from './engine'
import { AdaptiveProfileController } from './profiles'
import { computeInferenceDimensions } from './runtime'
import { MotionTelemetryCollector } from './telemetry'
import type {
  DropReason,
  Frame,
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
    sourceVideoUrl,
    calibrationMs = 3000,
    onUpdate,
    signal: externalSignal,
    getRotation = () => 0,
    preferFastCapture = false,
    fastExposure = false,
    maxInferenceEdge = MAX_CANVAS_FRAME_EDGE,
    enableDualPipeline = false,
    enableTelemetry = true,
    runtimeMeta,
    onVisualUpdate,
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
    let stream: MediaStream | undefined
    let streamStopped = false
    const stopStream = () => {
      if (streamStopped) return
      streamStopped = true
      stream?.getTracks().forEach((t) => t.stop())
    }
    if (!sourceVideoUrl) {
      if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera cần HTTPS hoặc localhost.')
      }
      stream = await navigator.mediaDevices.getUserMedia({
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
      if (signal.aborted) {
        stopStream()
        return
      }
      signal.addEventListener('abort', stopStream, { once: true })
    }

    let engine = createEngine(config)
    const dualPipeline = enableDualPipeline ? new DualPosePipeline() : null
    const profileController = new AdaptiveProfileController({
      initialProfile: runtimeMeta?.profile ?? 'balanced',
    })
    const telemetry = new MotionTelemetryCollector(enableTelemetry, runtimeMeta)
    let rotation = getRotation()
    let startedAt: number | undefined
    let readySince: number | undefined
    let active = false
    let previous = -1
    let processed = 0
    let dropped = 0
    const droppedByReason: Record<DropReason, number> = {
      scheduler_replaced: 0,
      camera_dropped: 0,
      duplicate_ts: 0,
      inference_error: 0,
      invalid_source: 0,
    }
    let first = 0
    let shown = 0
    let reps: Rep[] = []
    let events: MotionEvent[] = []
    let latest: LiveMotionUpdate | undefined
    let lastUiUpdateAt = 0
    const UI_UPDATE_INTERVAL_MS = 100
    const canvas = document.createElement('canvas')
    const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent ?? '') ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

    try {
      if (sourceVideoUrl) {
        video.srcObject = null
        video.src = sourceVideoUrl
        video.loop = false
        video.muted = true
        video.playsInline = true
        video.currentTime = 0
      } else if (stream) {
        video.srcObject = stream
      }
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
          if (sourceVideoUrl) video.removeEventListener('ended', onEnded)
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
        const videoTrack = stream?.getVideoTracks()[0]
        if (videoTrack) {
          videoTrack.onended = () => fail(new Error('Camera đã ngắt kết nối.'))
          if (fastExposure) {
            void applyFastExposure(videoTrack)
          }
        }
        const onEnded = () => {
          cancelScheduledFrame()
          resolve()
        }
        if (sourceVideoUrl) {
          video.addEventListener('ended', onEnded, { once: true })
        }

        function tick(_: number, meta?: VideoFrameCallbackMetadata) {
          if (signal.aborted) return
          clearTimeout(watchdog)
          try {
            const mediaTime = (meta?.mediaTime ?? video.currentTime) * 1000
            const now = performance.now()
            const quality = useVideo ? undefined : video.getVideoPlaybackQuality?.()
            const presentedFrames = quality ? quality.totalVideoFrames - quality.droppedVideoFrames : 0
            const hasNewFrame = meta
              ? mediaTime > lastMediaTime && meta.presentedFrames > shown
              : mediaTime > lastMediaTime || presentedFrames > lastPresentedFrames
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
                dualPipeline?.reset()
                profileController.reset()
                readySince = startedAt = undefined
                active = false
                reps = []
                events = []
              }
              const edgeCap = runtimeMeta?.profile
                ? Math.min(maxInferenceEdge, profileController.spec.maxInferenceEdge || maxInferenceEdge)
                : maxInferenceEdge
              const preprocessStart = performance.now()
              if (rotation || copyFrames) {
                const dims = copyFrames
                  ? computeInferenceDimensions(video.videoWidth, video.videoHeight, edgeCap)
                  : { width: video.videoWidth, height: video.videoHeight }
                const sourceWidth = dims.width
                const sourceHeight = dims.height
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
                telemetry.setRuntime({ inferenceWidth: w, inferenceHeight: h })
              }
              const preprocessLatencyMs = performance.now() - preprocessStart

              telemetry.recordCapture()
              const rawFrame = pose.detect(rotation || copyFrames ? canvas : video, t)
              rawFrame.preprocessLatencyMs = preprocessLatencyMs
              rawFrame.sourceTimeMs ??= preprocessStart
              rawFrame.completedAtMs ??= performance.now()

              let frame: Frame = rawFrame
              let visualFrame: Frame | undefined
              let refinementLatencyMs = 0
              let poseAgeMs = rawFrame.latency
              let provenanceCounts
              if (dualPipeline) {
                const dual = dualPipeline.process(rawFrame, rawFrame.completedAtMs)
                frame = dual.assessment
                visualFrame = dual.visual
                refinementLatencyMs = dual.refinementLatencyMs
                poseAgeMs = dual.poseAgeMs
                provenanceCounts = dual.provenanceCounts
              }

              let frameDropped = 0
              if (!processed) {
                first = t
                if (meta) shown = meta.presentedFrames
              } else {
                if (meta) {
                  frameDropped = Math.max(0, meta.presentedFrames - shown - 1)
                  shown = meta.presentedFrames
                } else {
                  frameDropped = Math.max(
                    0,
                    Math.round(
                      ((t - previous) * (videoTrack?.getSettings().frameRate || 30)) / 1000,
                    ) - 1,
                  )
                }
                if (frameDropped > 0) {
                  dropped += frameDropped
                  droppedByReason.camera_dropped += frameDropped
                  telemetry.recordDrop('camera_dropped', frameDropped)
                }
              }
              const frameGap = t - previous
              previous = t
              processed++

              const assessStart = performance.now()
              const sample = engine.push(frame)
              const assessmentLatencyMs = performance.now() - assessStart
              const inRep = sample.phase === 'raising' || sample.phase === 'peak' || sample.phase === 'lowering'
              const profileSwitch = profileController.record(rawFrame.latency, frameDropped > 0, t, inRep)
              if (profileSwitch) {
                telemetry.recordProfileSwitch(profileSwitch)
              }
              telemetry.setTrackingInsufficient(profileController.trackingInsufficient)
              telemetry.recordFrame({
                sourceTimeMs: t,
                inferenceLatencyMs: rawFrame.latency,
                preprocessLatencyMs,
                transferLatencyMs: rawFrame.transferLatencyMs,
                refinementLatencyMs,
                assessmentLatencyMs,
                endToEndLatencyMs: rawFrame.completedAtMs - preprocessStart,
                poseAgeMs,
                confidence: sample.confidence,
                provenanceCounts,
              })
              let countdown: number | undefined
              let prompt = ''
              let status: LiveMotionStatus

              if (!active) {
                // Skip standing calibration when disabled by caller (manual/punch modes use their own trigger).
                if (calibrationMs <= 0) {
                  active = true
                  startedAt = t
                  engine = createEngine(config)
                  engine.push(frame)
                  prompt = 'Bắt đầu!'
                  status = 'active'
                } else {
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

              telemetry.setReps(reps)
              const update: LiveMotionUpdate = {
                status,
                frame,
                ...(visualFrame ? { visualFrame } : {}),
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
                delegate: runtimeMeta?.delegate,
                workerMode: runtimeMeta?.workerMode,
                modelVariant: runtimeMeta?.model,
                profile: profileController.profile,
                droppedByReason: { ...droppedByReason },
                ...(enableTelemetry ? { telemetry: telemetry.snapshot() } : {}),
              }
              latest = update
              if (onVisualUpdate) {
                onVisualUpdate(update)
                const shouldSyncUi =
                  sample.events.length > 0 ||
                  countdown !== undefined ||
                  now - lastUiUpdateAt >= UI_UPDATE_INTERVAL_MS ||
                  processed === 1
                if (shouldSyncUi) {
                  lastUiUpdateAt = now
                  onUpdate(update)
                }
              } else {
                onUpdate(update)
              }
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
      if (sourceVideoUrl) {
        video.pause()
        video.removeAttribute('src')
        video.load()
      } else if (stream && video.srcObject === stream) {
        video.srcObject = null
      }
    }
  }
}
