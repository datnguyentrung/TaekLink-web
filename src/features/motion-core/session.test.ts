import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaults } from './engine'
import { startMotionSession } from './session'
import type { Frame, LiveMotionUpdate, PoseDetector } from './types'

function readyFrame(t: number, left = -0.8, right = -0.8): Frame {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.1, visibility: 1 }))
  for (const [i, h] of [left, right].entries()) {
    const x = 0.44 + 0.12 * i
    p[11 + i] = { x, y: 0.3, visibility: 1 }
    p[23 + i] = { x, y: 0.5, visibility: 1 }
    p[25 + i] = { x, y: 0.5 - h * 0.2, visibility: 1 }
    p[27 + i] = { x, y: 0.68 - h * 0.2, visibility: 1 }
  }
  return { t, people: [p], aspect: 1, latency: 1 }
}

describe('motion-core startMotionSession', () => {
  let trackStop: ReturnType<typeof vi.fn>
  let frameQueue: Frame[]
  let callbacks: Array<(_: number, meta?: VideoFrameCallbackMetadata) => void>

  beforeEach(() => {
    trackStop = vi.fn()
    frameQueue = []
    callbacks = []

    vi.stubGlobal('isSecureContext', true)
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn(async () => ({
          getTracks: () => [{ stop: trackStop }],
          getVideoTracks: () => [{ getSettings: () => ({ frameRate: 30 }), onended: null }],
        })),
      },
    })
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({ setTransform: vi.fn(), rotate: vi.fn(), drawImage: vi.fn() }),
      }),
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  it.each([
    { appleMobile: true, frozenMediaClock: true },
    { appleMobile: true, frozenMediaClock: false },
    { appleMobile: false, frozenMediaClock: false },
  ])('recovers preview frames with Apple mobile $appleMobile and frozen media clock $frozenMediaClock', async ({ appleMobile, frozenMediaClock }) => {
    vi.useFakeTimers()
    let wallNow = 0
    vi.spyOn(performance, 'now').mockImplementation(() => wallNow)
    Object.defineProperty(navigator, 'userAgent', { value: appleMobile ? 'iPhone' : 'Desktop' })
    const animationFrames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      animationFrames.push(callback)
      return animationFrames.length
    }))
    const cancelAnimation = vi.fn()
    vi.stubGlobal('cancelAnimationFrame', cancelAnimation)

    let presentedFrames = 0
    const video = {
      srcObject: null,
      readyState: 2,
      videoWidth: 720,
      videoHeight: 1280,
      currentTime: 0,
      play: vi.fn(async () => {}),
      requestVideoFrameCallback: vi.fn(() => 1), // The browser never calls back.
      cancelVideoFrameCallback: vi.fn(),
      getVideoPlaybackQuality: () => ({ totalVideoFrames: presentedFrames, droppedVideoFrames: 0 }),
    }
    const detect = vi.fn((_source, t: number) => readyFrame(t))
    const updates: LiveMotionUpdate[] = []
    const handle = startMotionSession({
      video: video as unknown as HTMLVideoElement,
      config: defaults('raise', 'front'),
      pose: { detect, close: vi.fn() },
      onUpdate: (update) => updates.push(update),
    })
    await vi.advanceTimersByTimeAsync(350)
    expect(video.requestVideoFrameCallback).toHaveBeenCalledTimes(appleMobile ? 0 : 1)
    expect(video.cancelVideoFrameCallback).toHaveBeenCalledTimes(appleMobile ? 0 : 1)

    for (const t of [0.1, 0.1, 1 / 5, 0.3]) {
      presentedFrames = Math.round(t * 10)
      wallNow = t * 1000
      video.currentTime = frozenMediaClock ? 0.1 : t
      animationFrames.shift()!(t * 1000)
    }
    expect(updates.map((update) => update.frame.t)).toEqual([100, 200, 300])
    expect(detect).toHaveBeenLastCalledWith(expect.objectContaining({ width: 360, height: 640 }), 300)
    handle.stop()
    await handle.finished
    expect(cancelAnimation).toHaveBeenCalledOnce()
    expect(trackStop).toHaveBeenCalledOnce()
  })

  it.each([
    { spacingMs: 250, standingKneeHeight: -0.8 },
    { spacingMs: 400, standingKneeHeight: -0.5 },
  ])('calibrates a standing pose with frames every $spacingMs ms', async ({ spacingMs, standingKneeHeight }) => {
    const calibrationSteps = Math.ceil(3000 / spacingMs)
    const startedAt = 100 + calibrationSteps * spacingMs
    const calibrationFrames = Array.from({ length: calibrationSteps + 1 }, (_, i) =>
      readyFrame(100 + i * spacingMs, standingKneeHeight, standingKneeHeight)
    )
    frameQueue = [
      ...calibrationFrames,
      { t: startedAt + 100, aspect: 1, people: [], latency: 1 },
      readyFrame(startedAt + 200, -0.8),
      readyFrame(startedAt + 300, -0.3),
      readyFrame(startedAt + 400, 0.1),
      readyFrame(startedAt + 500, -0.4),
      readyFrame(startedAt + 600, -0.8),
    ]

    const pose: PoseDetector = {
      detect: (_src, tMs) => {
        const next = frameQueue.shift()
        if (!next) throw new Error('No more frames')
        return { ...next, t: tMs }
      },
      close: vi.fn(),
    }

    const video = {
      srcObject: null as unknown,
      readyState: 2,
      videoWidth: 480,
      videoHeight: 640,
      currentTime: 0,
      play: vi.fn(async () => {}),
      requestVideoFrameCallback: vi.fn((cb) => {
        callbacks.push(cb)
        return callbacks.length
      }),
      cancelVideoFrameCallback: vi.fn(),
    } as unknown as HTMLVideoElement

    const updates: LiveMotionUpdate[] = []
    const handle = startMotionSession({
      video,
      config: { ...defaults('raise', 'front'), smoothing: 0 },
      pose,
      facingMode: 'user',
      calibrationMs: 3000,
      onUpdate: (u) => updates.push(u),
    })

    // Wait for getUserMedia + video.play + first schedule
    await new Promise((r) => setTimeout(r, 10))

    for (const f of [...frameQueue]) {
      const cb = callbacks.shift()
      if (!cb) break
      cb(f.t, { mediaTime: f.t / 1000, presentedFrames: updates.length + 1 } as VideoFrameCallbackMetadata)
    }

    handle.stop()
    await handle.finished

    expect(updates[0].status).toBe('calibrating')
    expect([...new Set(updates.flatMap((update) => update.countdown ?? []))]).toEqual([3, 2, 1])
    expect(updates[calibrationSteps]).toMatchObject({ status: 'active', startedAt, prompt: 'Bắt đầu!' })
    expect(updates[calibrationSteps + 1].status).toBe('tracking_lost')
    expect(updates[calibrationSteps + 2].status).toBe('active')

    const lastUpdate = updates.at(-1)!
    expect(lastUpdate.reps).toHaveLength(1)
    expect(lastUpdate.events).toHaveLength(1)
    expect(lastUpdate.events[0]).toMatchObject({
      eventIndex: 0,
      side: 'LEFT',
      outcome: 'HIT',
      timestampMs: 600,
    })

    expect(trackStop).toHaveBeenCalledOnce()
    expect(video.srcObject).toBeNull()
  })

  it('counts dropped frames accurately on 30 FPS rVFC and rejects duplicate presentedFrames', async () => {
    const pose: PoseDetector = {
      detect: (_src, tMs) => readyFrame(tMs),
      close: vi.fn(),
    }
    const video = {
      srcObject: null as unknown,
      readyState: 2,
      videoWidth: 480,
      videoHeight: 640,
      currentTime: 0,
      play: vi.fn(async () => {}),
      requestVideoFrameCallback: vi.fn((cb) => {
        callbacks.push(cb)
        return callbacks.length
      }),
      cancelVideoFrameCallback: vi.fn(),
    } as unknown as HTMLVideoElement

    const updates: LiveMotionUpdate[] = []
    const handle = startMotionSession({
      video,
      config: { ...defaults('run', 'front'), smoothing: 0 },
      pose,
      onUpdate: (u) => updates.push(u),
    })

    await new Promise((r) => setTimeout(r, 10))

    // Consecutive 30fps frames, then duplicate presentedFrames, then 1 skipped frame.
    const sequence = [
      { mediaTime: 1 / 30, presentedFrames: 1 },
      { mediaTime: 2 / 30, presentedFrames: 2 },
      { mediaTime: 2 / 30, presentedFrames: 2 }, // duplicate -> must be ignored
      { mediaTime: 3 / 30, presentedFrames: 2 }, // same presentedFrames -> must be ignored
      { mediaTime: 4 / 30, presentedFrames: 4 }, // skipped frame #3 -> dropped += 1
      { mediaTime: 5 / 30, presentedFrames: 5 },
    ]
    for (const meta of sequence) {
      const cb = callbacks.shift()
      if (!cb) break
      cb(meta.mediaTime * 1000, meta as VideoFrameCallbackMetadata)
    }

    handle.stop()
    await handle.finished

    expect(updates.map((u) => u.processed)).toEqual([1, 2, 3, 4])
    expect(updates.at(-1)?.dropped).toBe(1)
  })
})
