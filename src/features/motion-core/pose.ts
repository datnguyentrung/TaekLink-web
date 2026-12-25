import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import type { PoseWorkerRequest, PoseWorkerResponse } from './pose.worker'
import type { DelegateMode, Frame, MediaPipePoseOptions, PoseDetector, PoseSource } from './types'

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
    numPoses: options.numPoses ?? 1,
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
      const completedAtMs = performance.now()
      return {
        t: tMs,
        sourceTimeMs: start,
        completedAtMs,
        aspect: sourceAspect(source),
        people: result.landmarks,
        world: result.worldLandmarks,
        latency: completedAtMs - start,
      }
    },
    close: () => graph.close(),
  }
}

export interface DetectAsyncOptions {
  /** Transfer an ImageBitmap directly to the worker without cloning via createImageBitmap(). */
  transferSource?: boolean
}

export interface AsyncPoseDetector {
  detectAsync(
    source: PoseSource,
    tMs: number,
    sourceTimeMs?: number,
    opts?: DetectAsyncOptions,
  ): Promise<Frame>
  close(): void
  readonly delegate: DelegateMode
  /** Why GPU was requested but CPU is in use. */
  readonly gpuError?: string
  readonly workerMode: 'worker'
}

/**
 * Offloads MediaPipe Pose Landmarker inference into a dedicated Web Worker
 * using transferable ImageBitmap frames. Falls back cleanly to CPU inside the Worker
 * if GPU delegate is unavailable. Caller should fall back to main-thread adapter if
 * Worker or createImageBitmap is unsupported or crashes.
 */
export async function createWorkerPoseAdapter(
  options: MediaPipePoseOptions & { onCrash?: (error: Error) => void },
): Promise<AsyncPoseDetector> {
  if (typeof Worker === 'undefined' || typeof createImageBitmap !== 'function') {
    throw new Error('Worker or createImageBitmap is not supported in this environment.')
  }
  const worker = new Worker(new URL('./pose.worker.ts', import.meta.url), { type: 'module' })
  let nextId = 1
  let closed = false
  let gpuError: string | undefined
  let resolvedDelegate: DelegateMode = options.delegate ?? 'CPU'

  const pending = new Map<
    number,
    { resolve: (f: Frame) => void; reject: (e: Error) => void }
  >()

  const rejectAll = (err: Error) => {
    for (const p of pending.values()) p.reject(err)
    pending.clear()
  }

  let initResolve!: (delegate: DelegateMode) => void
  let initReject!: (err: Error) => void
  const ready = new Promise<DelegateMode>((resolve, reject) => {
    initResolve = resolve
    initReject = reject
  })

  worker.onmessage = (ev: MessageEvent<PoseWorkerResponse>) => {
    const msg = ev.data
    if (msg.type === 'ready') {
      resolvedDelegate = msg.delegate
      gpuError = msg.gpuError
      initResolve(msg.delegate)
      return
    }
    if (msg.type === 'result') {
      const entry = pending.get(msg.id)
      if (!entry) return
      pending.delete(msg.id)
      entry.resolve({
        t: msg.tMs,
        sourceTimeMs: msg.sourceTimeMs,
        completedAtMs: msg.completedAtMs,
        aspect: msg.aspect,
        people: msg.people,
        world: msg.world,
        latency: msg.latency,
        transferLatencyMs: Math.max(0, msg.completedAtMs - msg.sourceTimeMs - msg.latency),
      })
      return
    }
    if (msg.type === 'error') {
      if (msg.id === 0) {
        initReject(new Error(msg.message))
        return
      }
      const entry = pending.get(msg.id)
      if (entry) {
        pending.delete(msg.id)
        entry.reject(new Error(msg.message))
      }
      if (msg.contextLost) {
        options.onCrash?.(new Error(msg.message))
      }
    }
  }

  worker.onerror = (ev) => {
    const err = new Error(ev.message || 'Pose worker crashed')
    initReject(err)
    rejectAll(err)
    options.onCrash?.(err)
  }

  const initMsg: PoseWorkerRequest = {
    type: 'init',
    id: 0,
    modelAssetPath: options.modelAssetPath,
    wasmRoot: options.wasmRoot,
    useModuleLoader: options.useModuleLoader,
    numPoses: options.numPoses ?? 1,
    delegate: options.delegate ?? 'CPU',
  }
  worker.postMessage(initMsg)

  try {
    resolvedDelegate = await ready
  } catch (err) {
    worker.terminate()
    throw err
  }

  return {
    get delegate() {
      return resolvedDelegate
    },
    get gpuError() {
      return gpuError
    },
    workerMode: 'worker' as const,
    async detectAsync(
      source: PoseSource,
      tMs: number,
      sourceTimeMs = performance.now(),
      opts?: DetectAsyncOptions,
    ): Promise<Frame> {
      if (closed) throw new Error('Worker pose detector is closed.')
      const id = nextId++
      const aspect = sourceAspect(source)
      const transferDirect =
        opts?.transferSource === true &&
        typeof ImageBitmap !== 'undefined' &&
        source instanceof ImageBitmap
      const bitmap = transferDirect
        ? source
        : await createImageBitmap(source as ImageBitmapSource)
      if (closed) {
        if (!transferDirect) bitmap.close()
        throw new Error('Worker pose detector is closed.')
      }
      return new Promise<Frame>((resolve, reject) => {
        pending.set(id, { resolve, reject })
        const req: PoseWorkerRequest = {
          type: 'detect',
          id,
          bitmap,
          tMs,
          sourceTimeMs,
          aspect,
        }
        worker.postMessage(req, [bitmap])
      })
    },
    close() {
      if (closed) return
      closed = true
      try {
        worker.postMessage({ type: 'close', id: nextId++ } satisfies PoseWorkerRequest)
      } catch {
        // Ignore postMessage failure during teardown.
      }
      rejectAll(new Error('Worker pose detector closed.'))
      worker.terminate()
    },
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
