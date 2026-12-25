import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { Point } from '@/features/motion-core';

export const DEFAULT_HAND_MODEL_PATH = '/game/adventure/motion/v1/hand_landmarker.task';
export const DEFAULT_VISION_WASM_ROOT = '/game/adventure/motion/v1/wasm';

export interface HandTrackerHandle {
  detect(source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap, tMs: number): Point[][];
  close(): void;
}

export type HandTrackerLoadResult =
  | { ok: true; tracker: HandTrackerHandle }
  | { ok: false; reason: string };

/**
 * Lazy-loaded MediaPipe HandLandmarker adapter.
 * Reuses the local WASM runtime in `/game/adventure/motion/v1/wasm`.
 * Fails gracefully with a clear Vietnamese message when `hand_landmarker.task` is not hosted yet.
 */
export async function createHandTracker(options: {
  modelAssetPath?: string;
  wasmRoot?: string;
  delegate?: 'GPU' | 'CPU';
  numHands?: number;
} = {}): Promise<HandTrackerLoadResult> {
  const modelAssetPath = options.modelAssetPath ?? DEFAULT_HAND_MODEL_PATH;
  const wasmRoot = options.wasmRoot ?? DEFAULT_VISION_WASM_ROOT;

  // Quick HEAD check so we report a clear message instead of a noisy WASM crash if model is absent.
  try {
    const res = await fetch(modelAssetPath, { method: 'HEAD' });
    if (!res.ok) {
      return {
        ok: false,
        reason: `Chưa có tệp model nhận diện bàn tay tại ${modelAssetPath}. Hãy bổ sung hand_landmarker.task vào public/game/adventure/motion/v1/.`,
      };
    }
  } catch {
    // Proceed and let MediaPipe report if HEAD is blocked.
  }

  try {
    const files = await FilesetResolver.forVisionTasks(wasmRoot);
    let landmarker: HandLandmarker;
    try {
      landmarker = await HandLandmarker.createFromOptions(files, {
        baseOptions: {
          modelAssetPath,
          delegate: options.delegate ?? 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: options.numHands ?? 2,
      });
    } catch {
      landmarker = await HandLandmarker.createFromOptions(files, {
        baseOptions: {
          modelAssetPath,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: options.numHands ?? 2,
      });
    }

    let prevT = -Infinity;
    return {
      ok: true,
      tracker: {
        detect(source, tMs) {
          if (tMs <= prevT) return [];
          prevT = tMs;
          const out = landmarker.detectForVideo(source, tMs);
          return (out.landmarks ?? []) as Point[][];
        },
        close: () => landmarker.close(),
      },
    };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'Không khởi tạo được HandLandmarker.',
    };
  }
}
