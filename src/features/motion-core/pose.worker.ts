import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import type { DelegateMode, Point } from './types'

export type PoseWorkerRequest =
  | {
      type: 'init'
      id: number
      modelAssetPath: string
      wasmRoot: string
      useModuleLoader?: boolean
      numPoses: number
      delegate: DelegateMode
    }
  | {
      type: 'detect'
      id: number
      bitmap: ImageBitmap
      tMs: number
      sourceTimeMs: number
      aspect: number
    }
  | {
      type: 'close'
      id: number
    }

export type PoseWorkerResponse =
  | { type: 'ready'; id: number; delegate: DelegateMode; gpuError?: string }
  | {
      type: 'result'
      id: number
      tMs: number
      sourceTimeMs: number
      completedAtMs: number
      aspect: number
      people: Point[][]
      world?: Point[][]
      latency: number
    }
  | { type: 'error'; id: number; message: string; contextLost?: boolean }

let landmarker: PoseLandmarker | null = null
let activeDelegate: DelegateMode = 'CPU'
let lastTimestamp = -Infinity

const workerCtx = self as unknown as {
  onmessage: ((ev: MessageEvent<PoseWorkerRequest>) => void) | null
  postMessage: (message: PoseWorkerResponse) => void
}

async function initLandmarker(req: Extract<PoseWorkerRequest, { type: 'init' }>) {
  if (landmarker) {
    landmarker.close()
    landmarker = null
  }
  lastTimestamp = -Infinity
  const files = await FilesetResolver.forVisionTasks(req.wasmRoot, req.useModuleLoader)
  try {
    landmarker = await PoseLandmarker.createFromOptions(files, {
      baseOptions: {
        modelAssetPath: req.modelAssetPath,
        delegate: req.delegate,
      },
      runningMode: 'VIDEO',
      numPoses: req.numPoses,
      outputSegmentationMasks: false,
    })
    activeDelegate = req.delegate
    workerCtx.postMessage({ type: 'ready', id: req.id, delegate: activeDelegate })
  } catch (err) {
    if (req.delegate === 'GPU') {
      // Automatic CPU fallback inside Worker if GPU delegate is unavailable.
      landmarker = await PoseLandmarker.createFromOptions(files, {
        baseOptions: {
          modelAssetPath: req.modelAssetPath,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numPoses: req.numPoses,
        outputSegmentationMasks: false,
      })
      activeDelegate = 'CPU'
      workerCtx.postMessage({ type: 'ready', id: req.id, delegate: activeDelegate, gpuError: err instanceof Error ? err.message : String(err) })
      return
    }
    throw err
  }
}

workerCtx.onmessage = async (ev: MessageEvent<PoseWorkerRequest>) => {
  const msg = ev.data
  if (msg.type === 'init') {
    try {
      await initLandmarker(msg)
    } catch (err) {
      workerCtx.postMessage({
        type: 'error',
        id: msg.id,
        message: err instanceof Error ? err.message : String(err),
      })
    }
    return
  }

  if (msg.type === 'close') {
    try {
      landmarker?.close()
    } finally {
      landmarker = null
      lastTimestamp = -Infinity
    }
    return
  }

  if (msg.type === 'detect') {
    const { bitmap, tMs, sourceTimeMs, aspect, id } = msg
    if (!landmarker) {
      bitmap.close()
      workerCtx.postMessage({ type: 'error', id, message: 'PoseLandmarker chưa sẵn sàng.' })
      return
    }
    if (!Number.isFinite(tMs) || tMs <= lastTimestamp) {
      bitmap.close()
      workerCtx.postMessage({ type: 'error', id, message: 'Thời gian khung hình phải tăng.' })
      return
    }
    lastTimestamp = tMs
    const start = performance.now()
    try {
      const result = landmarker.detectForVideo(bitmap, tMs)
      const people = result.landmarks as Point[][]
      const world = result.worldLandmarks as Point[][] | undefined
      result.close()
      const completedAtMs = performance.now()
      workerCtx.postMessage({
        type: 'result',
        id,
        tMs,
        sourceTimeMs,
        completedAtMs,
        aspect,
        people,
        world,
        latency: completedAtMs - start,
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      const contextLost = /context.?lost|webgl/i.test(message)
      workerCtx.postMessage({ type: 'error', id, message, contextLost })
    } finally {
      bitmap.close()
    }
  }
}
