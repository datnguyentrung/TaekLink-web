import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMediaPipePoseAdapter, createOfflineScanAdapter } from './pose'
import type { Frame } from './types'

const graph = vi.hoisted(() => ({
  detectForVideo: vi.fn(() => ({ landmarks: [], worldLandmarks: [], close: vi.fn() })),
  close: vi.fn(),
}))

const createFromOptions = vi.hoisted(() => vi.fn(() => graph))
const forVisionTasks = vi.hoisted(() => vi.fn(async (wasmRoot: string) => ({ wasmRoot })))

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks },
  PoseLandmarker: { createFromOptions },
}))

describe('motion-core pose adapters', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('parameterizes modelAssetPath and wasmRoot without hardcoding dev paths', async () => {
    const pose = await createMediaPipePoseAdapter({
      modelAssetPath: '/assets/models/pose_landmarker_lite.task',
      wasmRoot: '/assets/mediapipe/wasm',
      delegate: 'GPU',
      numPoses: 1,
    })

    expect(forVisionTasks).toHaveBeenCalledWith('/assets/mediapipe/wasm')
    expect(createFromOptions).toHaveBeenCalledWith(
      { wasmRoot: '/assets/mediapipe/wasm' },
      expect.objectContaining({
        baseOptions: {
          modelAssetPath: '/assets/models/pose_landmarker_lite.task',
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numPoses: 1,
      }),
    )

    const video = { videoWidth: 720, videoHeight: 1280 } as HTMLVideoElement
    const f = pose.detect(video, 100)
    expect(f.t).toBe(100)
    expect(f.aspect).toBeCloseTo(9 / 16)
    expect(() => pose.detect(video, 100)).toThrow()
    expect(() => pose.detect(video, 99)).toThrow()

    pose.close()
    expect(graph.close).toHaveBeenCalledOnce()
  })

  it('replays offline Frame[] deterministically via OfflineScanAdapter', () => {
    const frames: Frame[] = [
      { t: 0, aspect: 1, people: [], latency: 2 },
      { t: 50, aspect: 1, people: [], latency: 3 },
      { t: 100, aspect: 1, people: [], latency: 4 },
    ]
    const adapter = createOfflineScanAdapter(frames)
    const canvas = { width: 100, height: 100 } as HTMLCanvasElement

    expect(adapter.detect(canvas, 0).latency).toBe(2)
    expect(adapter.detect(canvas, 50).latency).toBe(3)
    expect(() => adapter.detect(canvas, 50)).toThrow()
    expect(adapter.detect(canvas, 100).latency).toBe(4)
    expect(() => adapter.detect(canvas, 150)).toThrow()

    adapter.close()
    expect(adapter.detect(canvas, 0).latency).toBe(2)
  })
})
