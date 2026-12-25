import { createMediaPipePoseAdapter, createWorkerPoseAdapter } from '@/features/motion-core/pose';
import type { AsyncPoseDetector } from '@/features/motion-core/pose';
import type { DelegateMode, Frame, Point, PoseDetector } from '@/features/motion-core/types';
import { resolveProductionPoseAssets } from '@/features/game/adventure/motion/production-pose-assets';
import { NUM_LANDMARKS, STRIDE } from '../core/types';
import { GpuUnavailableError, probeGpu } from './gpu';
import type { CameraShift } from './camera-motion';

export type ModelVariant = 'lite' | 'full';

/** What one processed frame yields. `world === null` means the model saw no person (frame still counted as processed). */
export interface PoseObservation {
  /** 2D normalised landmarks (x,y in 0..1) for drawing, or null. */
  image: Point[] | null;
  /** Flat [x,y,z,vis]*33 world landmarks (metres) for scoring, or null. */
  world: number[] | null;
  aspect: number;
  inferenceMs: number;
  /** How far the camera has moved, when that is being measured. */
  camera?: CameraShift;
}

export interface PoseEngineInfo {
  variant: ModelVariant;
  delegate: DelegateMode;
  mode: 'worker' | 'main-thread';
}

export interface PoseDetectOptions {
  /** Transfer the source ImageBitmap directly to the pose worker without cloning it a second time. */
  transferSource?: boolean;
}

export interface PoseEngine {
  readonly info: PoseEngineInfo;
  /** Must be called with strictly increasing tMs. Safe to call sequentially only (one in flight). */
  detect(source: ImageBitmap, tMs: number, opts?: PoseDetectOptions): Promise<PoseObservation>;
  /** Rebuild the current model on another processor, between frames. */
  switchDelegate(delegate: DelegateMode): Promise<void>;
  /** Replace the underlying model between frames (e.g. full -> lite under sustained load). Resets the tracking graph. */
  switchVariant(variant: ModelVariant): Promise<void>;
  close(): void;
}

function modelPath(variant: ModelVariant): { modelAssetPath: string; wasmRoot: string } {
  const lite = resolveProductionPoseAssets();
  if (variant === 'lite') return { modelAssetPath: lite.modelAssetPath, wasmRoot: lite.wasmRoot };
  const base = lite.modelAssetPath.replace(/pose\.task$/, '');
  return { modelAssetPath: `${base}pose_full.task`, wasmRoot: lite.wasmRoot };
}

export function flattenWorld(world: Point[] | undefined): number[] | null {
  if (!world || world.length < NUM_LANDMARKS) return null;
  const out = new Array<number>(NUM_LANDMARKS * STRIDE);
  for (let i = 0; i < NUM_LANDMARKS; i++) {
    const p = world[i];
    out[i * STRIDE] = p.x;
    out[i * STRIDE + 1] = p.y;
    out[i * STRIDE + 2] = p.z ?? 0;
    out[i * STRIDE + 3] = p.visibility ?? 1;
  }
  return out;
}

type Backend =
  | { kind: 'worker'; det: AsyncPoseDetector }
  | { kind: 'main'; det: PoseDetector; delegate: DelegateMode };

async function openBackend(variant: ModelVariant, delegate: DelegateMode): Promise<Backend> {
  const assets = modelPath(variant);
  const options = { ...assets, numPoses: 1, delegate, modelVariant: variant } as const;
  // Vite's dev server refuses import() of files under /public from inside a worker (red error overlay), so dev runs
  // the model on the main thread. Production builds use the worker.
  if (import.meta.env.DEV) {
    const det = await createMediaPipePoseAdapter(options);
    return { kind: 'main', det, delegate };
  }
  try {
    // Module Web Workers have no importScripts, so the worker must load the ES-module build of the WASM loader.
    const det = await createWorkerPoseAdapter({ ...options, useModuleLoader: true });
    if (delegate === 'GPU' && det.delegate !== 'GPU') {
      det.close();
      throw new GpuUnavailableError('Mô hình nhận diện không khởi tạo được trên GPU.', det.gpuError);
    }
    return { kind: 'worker', det };
  } catch (error) {
    if (error instanceof GpuUnavailableError) throw error;
    const det = await createMediaPipePoseAdapter(options);
    return { kind: 'main', det, delegate };
  }
}

function toObservation(frame: Frame): PoseObservation {
  const image = frame.people[0] ?? null;
  const world = flattenWorld(frame.world?.[0]);
  return { image: image && image.length ? image : null, world: image && image.length ? world : null, aspect: frame.aspect, inferenceMs: frame.latency };
}

/**
 * Opens the MediaPipe pose model (worker if possible). The returned engine is single-consumer: the ordered
 * processor guarantees one detect() at a time, and the model switch happens between two detect() calls.
 */
async function openChecked(variant: ModelVariant, delegate: DelegateMode): Promise<Backend> {
  if (delegate !== 'GPU') return openBackend(variant, delegate);
  const gpu = probeGpu();
  if (!gpu.ok) throw new GpuUnavailableError(gpu.reason, gpu.detail);
  return openBackend(variant, delegate).catch((error: unknown) => {
    if (error instanceof GpuUnavailableError) throw error;
    throw new GpuUnavailableError('Mô hình nhận diện không khởi tạo được trên GPU.', error instanceof Error ? error.message : String(error));
  });
}

/** Throws GpuUnavailableError when GPU is asked for and cannot be used: the caller decides about the CPU. */
export async function createPoseEngine(variant: ModelVariant, delegate: DelegateMode = 'GPU'): Promise<PoseEngine> {
  let current: ModelVariant = variant;
  let backend = await openChecked(current, delegate);
  let closed = false;

  const infoOf = (): PoseEngineInfo => ({
    variant: current,
    delegate: backend.kind === 'worker' ? backend.det.delegate : backend.delegate,
    mode: backend.kind === 'worker' ? 'worker' : 'main-thread',
  });

  const closeBackend = (b: Backend) => b.det.close();

  return {
    get info() {
      return infoOf();
    },
    async detect(source, tMs, opts) {
      if (closed) throw new Error('Pose engine closed.');
      const frame =
        backend.kind === 'worker'
          ? await backend.det.detectAsync(source, tMs, undefined, opts)
          : backend.det.detect(source, tMs);
      return toObservation(frame);
    },
    async switchDelegate(next) {
      if (closed || next === infoOf().delegate) return;
      const fresh = await openChecked(current, next);
      const old = backend;
      backend = fresh;
      closeBackend(old);
    },
    async switchVariant(next) {
      if (closed || next === current) return;
      const fresh = await openBackend(next, infoOf().delegate);
      const old = backend;
      backend = fresh;
      current = next;
      closeBackend(old);
    },
    close() {
      if (closed) return;
      closed = true;
      closeBackend(backend);
    },
  };
}
