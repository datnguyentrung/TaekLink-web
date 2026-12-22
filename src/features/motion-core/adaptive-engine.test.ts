import { describe, expect, it } from 'vitest'
import {
  AdaptiveProfileController,
  computeInferenceDimensions,
  createEngine,
  defaults,
  DualPosePipeline,
  isDurationAbove,
  isDurationBelow,
  LatestFrameScheduler,
  MotionPredictor,
  MotionTelemetryCollector,
  OneEuroFilter,
  FastPoseRefinementEngine,
  safeDurationMs,
  selectDefaultRuntimeConfig,
  type DropReason,
  type Frame,
  type Point,
} from './index'

function makePose(leftH = -0.8, rightH = -0.8, vis = 1): Point[] {
  const p: Point[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.1, visibility: vis, presence: vis }))
  for (const [i, h] of [leftH, rightH].entries()) {
    const x = 0.44 + 0.12 * i
    p[11 + i] = { x, y: 0.3, visibility: vis, presence: vis }
    p[23 + i] = { x, y: 0.5, visibility: vis, presence: vis }
    p[25 + i] = { x, y: 0.5 - h * 0.2, visibility: vis, presence: vis }
    p[27 + i] = { x, y: 0.68 - h * 0.2, visibility: vis, presence: vis }
  }
  return p
}

function makeFrame(t: number, leftH = -0.8, rightH = -0.8, vis = 1): Frame {
  return { t, people: [makePose(leftH, rightH, vis)], aspect: 1, latency: 15 }
}

describe('P0: floating-point duration boundaries', () => {
  it('treats 199.99999999999818ms as meeting minMs=200ms', () => {
    expect(isDurationBelow(199.99999999999818, 200)).toBe(false)
    expect(isDurationBelow(199.9, 200)).toBe(true)
    expect(isDurationAbove(5000.000000000001, 5000)).toBe(false)
    expect(isDurationAbove(5000.1, 5000)).toBe(true)
    expect(safeDurationMs(100, 99.9999999999)).toBe(0)
  })

  it('scores a raise rep valid when mediaTime floating-point duration is 199.99999999999818ms', () => {
    const engine = createEngine({ ...defaults('raise', 'front'), smoothing: 0 })
    const start = 1000.1234567890018
    const end = start + 199.99999999999818
    const events = [
      engine.push(makeFrame(950, -0.8)),
      engine.push(makeFrame(start, -0.4)),
      engine.push(makeFrame(start + 60, 0.12)),
      engine.push(makeFrame(start + 130, 0.08)),
      engine.push(makeFrame(end, -0.8)),
    ].flatMap((s) => s.events)

    expect(events).toHaveLength(1)
    expect(events[0].status).toBe('valid')
    expect(events[0].reason).toBe('Đạt mốc và trở về')
  })

  it('never confirms a rep as valid when peak relies solely on PREDICTED landmarks', () => {
    const engine = createEngine({ ...defaults('raise', 'front'), smoothing: 0 })
    const peakFrame = makeFrame(1100, 0.2)
    peakFrame.provenance = Array.from({ length: 33 }, () => 'PREDICTED')
    const events = [
      engine.push(makeFrame(950, -0.8)),
      engine.push(makeFrame(1000, -0.4)),
      engine.push(peakFrame),
      engine.push(makeFrame(1180, -0.2)),
      engine.push(makeFrame(1260, -0.8)),
    ].flatMap((s) => s.events)

    expect(events).toHaveLength(1)
    expect(events[0].status).toBe('unscorable')
    expect(events[0].reason).toBe('Đỉnh chỉ có dữ liệu dự đoán')
  })
})

describe('P1: runtime config & adaptive resolution', () => {
  it('preserves aspect ratio when capping inference edge', () => {
    expect(computeInferenceDimensions(1280, 720, 480)).toEqual({ width: 480, height: 270 })
    expect(computeInferenceDimensions(720, 1280, 480)).toEqual({ width: 270, height: 480 })
    expect(computeInferenceDimensions(320, 240, 480)).toEqual({ width: 320, height: 240 })
  })

  it('selects Lite on mobile and avoids GPU-in-Worker on iOS Safari', () => {
    const cfg = selectDefaultRuntimeConfig(
      {
        hasWorker: true,
        hasOffscreenCanvas: true,
        hasImageBitmap: true,
        hasVideoFrame: false,
        hasWebGL: true,
        hasWebGL2: true,
        hasRVFC: true,
        isMobile: true,
        isAppleMobile: true,
        hardwareConcurrency: 6,
        deviceMemoryGb: 4,
      },
      {
        liteModelAssetPath: '/lite.task',
        fullModelAssetPath: '/full.task',
        wasmRoot: '/wasm',
      },
    )
    expect(cfg.modelVariant).toBe('lite')
    expect(cfg.workerMode).toBe('main-thread')
    expect(cfg.profile).toBe('balanced')
  })
})

describe('P2: LatestFrameScheduler backpressure', () => {
  it('keeps at most 1 in-flight + 1 pending latest frame and releases replaced frames', async () => {
    const released: number[] = []
    const processed: number[] = []
    const drops: DropReason[] = []
    let resolveFirst!: () => void

    const scheduler = new LatestFrameScheduler<number, number>({
      process: async (item) => {
        processed.push(item.payload)
        if (item.payload === 1) {
          await new Promise<void>((r) => (resolveFirst = r))
        }
        return item.payload
      },
      onResult: () => {},
      onDrop: (reason) => drops.push(reason),
    })

    scheduler.submit({ payload: 1, tMs: 10, sourceTimeMs: 10, release: () => released.push(1) })
    scheduler.submit({ payload: 2, tMs: 20, sourceTimeMs: 20, release: () => released.push(2) })
    scheduler.submit({ payload: 3, tMs: 30, sourceTimeMs: 30, release: () => released.push(3) })
    // Duplicate timestamp should be rejected immediately.
    scheduler.submit({ payload: 4, tMs: 30, sourceTimeMs: 30, release: () => released.push(4) })

    expect(drops).toEqual(['scheduler_replaced', 'duplicate_ts'])
    expect(released).toEqual([2, 4])

    resolveFirst()
    await new Promise((r) => setTimeout(r, 10))
    expect(processed).toEqual([1, 3])
    expect(released).toContain(1)
    expect(released).toContain(3)
  })
})

describe('P3: Adaptive One Euro Filter & PoseRefinementEngine', () => {
  it('suppresses stationary jitter while tracking fast movement with low lag', () => {
    const f = new OneEuroFilter(1.0, 0.5, 1.0)
    // Stationary noisy samples around 0.5.
    const noisy = [0.5, 0.51, 0.49, 0.515, 0.485, 0.505, 0.495]
    const filtered = noisy.map((v, i) => f.filter(v, i * 33))
    const rawRange = Math.max(...noisy) - Math.min(...noisy)
    const filtRange = Math.max(...filtered) - Math.min(...filtered)
    expect(filtRange).toBeLessThan(rawRange * 0.55)

    // Fast jump should catch up quickly within 1-2 frames with high responsiveness.
    const fFast = new OneEuroFilter(1.0, 2.0, 1.0)
    for (let i = 0; i < noisy.length; i++) fFast.filter(noisy[i], i * 33)
    const fast1 = fFast.filter(0.85, 7 * 33)
    const fast2 = fFast.filter(0.85, 8 * 33)
    expect(fast1).toBeGreaterThan(0.65)
    expect(fast2).toBeGreaterThan(fast1)
    expect(fast2).toBeGreaterThan(0.75)
  })

  it('recovers brief occlusion with confidence decay and PREDICTED provenance', () => {
    const refiner = new FastPoseRefinementEngine({ maxOcclusionMs: 120, minConfidence: 0.35 })
    const p1 = makePose(-0.8)
    const r1 = refiner.refine(p1, 0)
    expect(r1.provenance[25]).toBe('FILTERED')

    const occluded = makePose(-0.5, -0.8, 0.05)
    const r2 = refiner.refine(occluded, 40)
    expect(r2.provenance[25]).toBe('PREDICTED')
    expect((r2.points[25].visibility ?? 1)).toBeLessThan(1)
    expect((r2.points[25].visibility ?? 0)).toBeGreaterThan(0)
  })
})

describe('P4: DualPosePipeline & MotionPredictor', () => {
  it('separates visual prediction from assessment reliable landmarks', () => {
    const pipeline = new DualPosePipeline()
    const f1 = makeFrame(0, -0.8)
    f1.completedAtMs = 20
    const f2 = makeFrame(33, -0.4)
    f2.completedAtMs = 53
    pipeline.process(f1, 20)
    const out = pipeline.process(f2, 53)

    expect(out.hasReliableRequiredLandmarks).toBe(true)
    expect(out.assessment.provenance?.[25]).toBe('OBSERVED')
    // Visual pipeline should predict ahead or stay filtered without mutating assessment.
    expect(out.visual.people[0][25].y).not.toBeNaN()
    expect(out.assessment.people[0][25].provenance).toBe('OBSERVED')
  })

  it('stops predicting when pose age exceeds maxPoseAgeMs', () => {
    const predictor = new MotionPredictor({ maxPoseAgeMs: 80, maxHorizonMs: 36 })
    const p1 = makePose(-0.8)
    const prov = Array.from({ length: 33 }, () => 'OBSERVED' as const)
    predictor.predict(p1, prov, 0, 15)
    const p2 = makePose(-0.4)
    const stale = predictor.predict(p2, prov, 33, 150)
    expect(stale.points[25].y).toBe(p2[25].y)
  })
})

describe('P6 & P7: AdaptiveProfileController & MotionTelemetryCollector', () => {
  it('defers profile downgrade while inside an active rep and applies after rep completes', () => {
    const ctrl = new AdaptiveProfileController({
      initialProfile: 'performance',
      windowSize: 10,
      sustainSamples: 5,
      cooldownMs: 1000,
    })
    // Feed high latency while inRep=true.
    for (let i = 0; i < 16; i++) {
      expect(ctrl.record(60, true, i * 100, true)).toBeNull()
    }
    expect(ctrl.profile).toBe('performance')
    // Once rep ends, deferred downgrade triggers.
    const sw = ctrl.record(60, true, 2000, false)
    expect(sw).toMatchObject({ from: 'performance', to: 'balanced' })
    expect(ctrl.profile).toBe('balanced')
  })

  it('collects P50/P95/max latencies, drop causes, and exports backward-compatible JSON', () => {
    const tel = new MotionTelemetryCollector(true, {
      model: 'lite',
      delegate: 'GPU',
      workerMode: 'worker',
      profile: 'balanced',
    })
    tel.recordCapture()
    tel.recordDrop('scheduler_replaced', 2)
    tel.recordDrop('camera_dropped', 1)
    for (let i = 0; i < 10; i++) {
      tel.recordFrame({
        sourceTimeMs: i * 33,
        inferenceLatencyMs: 20 + i * 2,
        confidence: 0.9,
      })
    }
    const json = tel.exportJson({ sessionId: 'test' })
    expect(json.processed).toBe(10)
    expect(json.dropped).toBe(3)
    const snap = tel.snapshot()
    expect(snap.droppedByReason.scheduler_replaced).toBe(2)
    expect(snap.droppedByReason.camera_dropped).toBe(1)
    expect(snap.latencyMs.p50).toBeGreaterThanOrEqual(20)
    expect(snap.latencyMs.p95).toBeGreaterThanOrEqual(snap.latencyMs.p50)
    expect(snap.latencyMs.max).toBe(38)
  })
})
