export type CompositeInputs = {
  video: HTMLVideoElement | null
  overlayCanvas: HTMLCanvasElement | null
  mirror: boolean
  angle: number
  aspect: number
  displayRatio: number
}

const MAX_EDGE = 720
const TARGET_FRAME_MS = 1000 / 30

function evenSize(value: number): number {
  const n = Math.max(2, Math.round(value))
  return n % 2 === 0 ? n : n - 1
}

function computeCanvasSize(ratio: number): { width: number; height: number } {
  const safeRatio = Number.isFinite(ratio) && ratio > 0 ? ratio : 9 / 16
  if (safeRatio >= 1) {
    return {
      width: evenSize(MAX_EDGE),
      height: evenSize(MAX_EDGE / safeRatio),
    }
  }
  return {
    width: evenSize(MAX_EDGE * safeRatio),
    height: evenSize(MAX_EDGE),
  }
}

/**
 * Composites the host's <video> (with exact mirror/rotation/crop transforms) and <CanvasOverlay>
 * onto an offscreen canvas and exposes it as a WebRTC-ready MediaStream.
 * Zero work runs until start() is called (when at least one viewer is connected and media is active).
 */
export function createCompositeBroadcaster(getInputs: () => CompositeInputs) {
  let canvas: HTMLCanvasElement | null = null
  let stream: MediaStream | null = null
  let rafId = 0
  let running = false
  let lastDraw = 0

  function drawFrame(now: number) {
    if (!running || !canvas) return
    rafId = requestAnimationFrame(drawFrame)
    if (now - lastDraw < TARGET_FRAME_MS - 2) return
    lastDraw = now

    const { video, overlayCanvas, mirror, angle, aspect, displayRatio } = getInputs()
    const { width, height } = computeCanvasSize(displayRatio)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.fillStyle = '#080a0f'
    ctx.fillRect(0, 0, width, height)

    if (!video || video.readyState < 2 || !video.videoHeight) return

    const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : video.videoWidth / video.videoHeight
    const safeDisplay = Number.isFinite(displayRatio) && displayRatio > 0 ? displayRatio : safeAspect
    const sideways = angle % 180 !== 0

    // Match Stage.tsx .crop sizing so the viewer sees the exact same framed crop.
    const cropW = width * Math.max(1, safeAspect / safeDisplay)
    const cropH = height * Math.max(1, safeDisplay / safeAspect)

    ctx.save()
    ctx.translate(width / 2, height / 2)
    ctx.save()
    ctx.scale(mirror ? -1 : 1, 1)
    ctx.rotate((angle * Math.PI) / 180)
    const drawW = sideways ? cropH : cropW
    const drawH = sideways ? cropW : cropH
    ctx.drawImage(video, -drawW / 2, -drawH / 2, drawW, drawH)
    ctx.restore()

    if (overlayCanvas && overlayCanvas.width > 0 && overlayCanvas.height > 0) {
      ctx.drawImage(overlayCanvas, -cropW / 2, -cropH / 2, cropW, cropH)
    }
    ctx.restore()
  }

  function start(): MediaStream {
    if (running && stream) return stream
    if (!canvas) canvas = document.createElement('canvas')
    const { width, height } = computeCanvasSize(getInputs().displayRatio)
    canvas.width = width
    canvas.height = height
    stream = canvas.captureStream(30)
    running = true
    lastDraw = 0
    rafId = requestAnimationFrame(drawFrame)
    return stream
  }

  function stop(): void {
    running = false
    if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop())
      stream = null
    }
  }

  function isRunning(): boolean {
    return running
  }

  return { start, stop, isRunning }
}
