import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import type { Frame, MediaPipePoseOptions, PoseDetector, PoseSource } from './types'

function sourceAspect(source: PoseSource): number {
  if ('videoWidth' in source && source.videoHeight > 0) {
    return source.videoWidth / source.videoHeight
  }
  if ('width' in source && 'height' in source && source.height > 0) {
    return source.width / source.height
  }
  return 1
}

/** One MediaPipe tracking graph per uninterrupted source timeline. */
export async function createMediaPipePoseAdapter(
  options: MediaPipePoseOptions,
): Promise<PoseDetector> {
  if (!options.modelAssetPath) {
    throw new Error('modelAssetPath is required for MediaPipePoseAdapter')
  }
  if (!options.wasmRoot) {
    throw new Error('wasmRoot is required for MediaPipePoseAdapter')
  }
  const files = await FilesetResolver.forVisionTasks(options.wasmRoot)
  const graph = await PoseLandmarker.createFromOptions(files, {
    baseOptions: {
      modelAssetPath: options.modelAssetPath,
      delegate: options.delegate ?? 'CPU',
    },
    runningMode: 'VIDEO',
    numPoses: options.numPoses ?? 2,
    outputSegmentationMasks: false,
    ...(options.minPoseDetectionConfidence !== undefined
      ? { minPoseDetectionConfidence: options.minPoseDetectionConfidence }
      : {}),
    ...(options.minPosePresenceConfidence !== undefined
      ? { minPosePresenceConfidence: options.minPosePresenceConfidence }
      : {}),
    ...(options.minTrackingConfidence !== undefined
      ? { minTrackingConfidence: options.minTrackingConfidence }
      : {}),
  })
  let previous = -Infinity
  return {
    detect(source: PoseSource, tMs: number): Frame {
      if (!Number.isFinite(tMs) || tMs <= previous) {
        throw new Error('Thời gian khung hình phải tăng.')
      }
      previous = tMs
      const start = performance.now()
      const result = graph.detectForVideo(source, tMs)
      result.close() // Releases segmentation masks only.
      return {
        t: tMs,
        aspect: sourceAspect(source),
        people: result.landmarks,
        world: result.worldLandmarks,
        latency: performance.now() - start,
      }
    },
    close: () => graph.close(),
  }
}

/** Deterministic offline/replay PoseDetector backed by pre-scanned or synthetic Frame[]. */
export function createOfflineScanAdapter(frames: Frame[]): PoseDetector {
  let previous = -Infinity
  let cursor = 0
  return {
    detect(_source: PoseSource, tMs: number): Frame {
      if (!Number.isFinite(tMs) || tMs <= previous) {
        throw new Error('Thời gian khung hình phải tăng.')
      }
      previous = tMs
      while (cursor < frames.length && frames[cursor].t < tMs) {
        cursor++
      }
      const frame = frames[cursor]
      if (!frame) {
        throw new Error('Không còn khung hình ngoại tuyến.')
      }
      cursor++
      return {
        ...frame,
        t: tMs,
      }
    },
    close: () => {
      cursor = 0
      previous = -Infinity
    },
  }
}
