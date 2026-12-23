import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openPose, scan } from './pose'
import type { Clip } from './types'

const graph = vi.hoisted(() => ({
  detectForVideo: vi.fn(() => ({ landmarks: [], worldLandmarks: [], close: vi.fn() })),
  close: vi.fn(),
}))
vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: vi.fn() },
  PoseLandmarker: { createFromOptions: vi.fn(() => graph) },
}))

const clip: Clip = {
  name: 'VFR',
  url: '/pilot.mp4',
  exercise: 'run',
  view: 'side',
  rough: '',
  fps: 30,
  ptsMs: [0, 33, 100, 133],
}
class Decoder extends EventTarget {
  duration = 0.166
  seeks: number[] = []
  videoWidth = 720
  videoHeight = 1280
  removeAttribute = vi.fn()
  load() {
    this.dispatchEvent(new Event('loadedmetadata'))
  }
  set currentTime(t: number) {
    this.seeks.push(t)
    this.dispatchEvent(new Event('seeked'))
  }
}

let decoder: Decoder
beforeEach(() => {
  decoder = new Decoder()
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', { createElement: () => decoder })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('uses actual PTS once per sample and skips absent frames', async () => {
  const progress = vi.fn()
  const { frames } = await scan(clip, new AbortController().signal, progress)
  expect(decoder.seeks).toEqual([0.0165, 0.0665, 0.1165, 0.1495])
  expect(frames.map((frame) => frame.t)).toEqual(clip.ptsMs)
  expect(frames[0].aspect).toBe(9 / 16)
  expect(progress).toHaveBeenLastCalledWith(
    1,
    expect.objectContaining({ count: 4, total: 4 }),
  )
  expect(graph.close).toHaveBeenCalledOnce()
})

it('releases graph and decoder even on cancellation between frames', async () => {
  const controller = new AbortController()
  await expect(scan(clip, controller.signal, () => controller.abort())).rejects.toMatchObject({
    name: 'AbortError',
  })
  expect(graph.detectForVideo).toHaveBeenCalledOnce()
  expect(graph.close).toHaveBeenCalledOnce()
  expect(decoder.removeAttribute).toHaveBeenCalledWith('src')
})

it('refuses stale timestamps before they can corrupt tracker state', async () => {
  const pose = await openPose()
  const video = decoder as unknown as HTMLVideoElement
  pose.detect(video, 100)
  for (const t of [100, 99, NaN]) expect(() => pose.detect(video, t)).toThrow()
  expect(graph.detectForVideo).toHaveBeenCalledOnce()
  pose.close()
})
