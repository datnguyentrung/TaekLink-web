import { FilesetResolver, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import { resolveProductionPoseAssets } from '@/features/game/adventure/motion/production-pose-assets';
import { probeBrowserGpu } from './gpu-probe';
import type { PoseDelegate, PoseModelVariant } from '../types';
import type { StreamLandmarkFrame } from '../inference/types';

const NUM_POSE_LANDMARKS = 33;
const SEEK_TIMEOUT_MS = 10_000;

function resolveModelAssetPath(variant: PoseModelVariant): {
  modelAssetPath: string;
  wasmRoot: string;
} {
  const assets = resolveProductionPoseAssets();
  if (variant === 'lite') {
    return { modelAssetPath: assets.modelAssetPath, wasmRoot: assets.wasmRoot };
  }
  return {
    modelAssetPath: assets.modelAssetPath.replace(/pose\.task$/, 'pose_full.task'),
    wasmRoot: assets.wasmRoot,
  };
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function toFinite(v: number | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function seekVideoTo(
  video: HTMLVideoElement,
  targetSec: number,
  signal?: AbortSignal,
): Promise<void> {
  const clamped = Math.max(0, Math.min(video.duration || targetSec, targetSec));
  if (Math.abs(video.currentTime - clamped) < 0.0005 && video.readyState >= 2) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Đã hủy phân tích.', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, SEEK_TIMEOUT_MS);

    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Không thể tua tới khung hình trong video.'));
    };
    const onAbort = () => {
      cleanup();
      reject(new DOMException('Đã hủy phân tích.', 'AbortError'));
    };
    const cleanup = () => {
      clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
    };

    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
    video.currentTime = clamped;
  });
}

async function loadHiddenVideo(
  sourceUrl: string,
  signal?: AbortSignal,
): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = sourceUrl;

  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Đã hủy phân tích.', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Hết thời gian tải video để phân tích.'));
    }, 20_000);
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Không thể đọc dữ liệu video để phân tích.'));
    };
    const onAbort = () => {
      cleanup();
      reject(new DOMException('Đã hủy phân tích.', 'AbortError'));
    };
    const cleanup = () => {
      clearTimeout(timer);
      video.removeEventListener('loadeddata', onLoaded);
      video.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
    };
    video.addEventListener('loadeddata', onLoaded, { once: true });
    video.addEventListener('error', onError, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
  });

  return video;
}

function packFrameLandmarks(
  imageLm: readonly NormalizedLandmark[] | undefined,
  worldLm: readonly NormalizedLandmark[] | undefined,
): {
  poseDetected: boolean;
  imageLandmarks: Float32Array | null;
  worldLandmarks: ([number, number, number, number] | [null, null, null, null])[] | null;
} {
  const hasPose = Boolean(imageLm && imageLm.length >= NUM_POSE_LANDMARKS);
  if (!hasPose || !imageLm) {
    return { poseDetected: false, imageLandmarks: null, worldLandmarks: null };
  }

  // Compact Float32Array [x, y, z, visibility] per landmark for low-RAM replay overlay & CSV export
  const compactImage = new Float32Array(NUM_POSE_LANDMARKS * 4);
  const wireWorld: ([number, number, number, number] | [null, null, null, null])[] = new Array(
    NUM_POSE_LANDMARKS,
  );

  for (let i = 0; i < NUM_POSE_LANDMARKS; i++) {
    const pt = imageLm[i];
    const w = worldLm?.[i];
    const vis = toFinite(pt?.visibility);
    compactImage[i * 4] = toFinite(pt?.x) ?? NaN;
    compactImage[i * 4 + 1] = toFinite(pt?.y) ?? NaN;
    compactImage[i * 4 + 2] = toFinite(pt?.z) ?? NaN;
    compactImage[i * 4 + 3] = vis ?? 1;

    const wx = toFinite(w?.x);
    const wy = toFinite(w?.y);
    const wz = toFinite(w?.z);
    if (wx === null || wy === null || wz === null) {
      wireWorld[i] = [null, null, null, null];
    } else {
      wireWorld[i] = [
        Math.round(wx * 100_000) / 100_000,
        Math.round(wy * 100_000) / 100_000,
        Math.round(wz * 100_000) / 100_000,
        Math.round((vis ?? 1) * 100_000) / 100_000,
      ];
    }
  }

  return { poseDetected: true, imageLandmarks: compactImage, worldLandmarks: wireWorld };
}

export interface PoseStreamExtractOptions {
  videoUrl: string;
  samplingFps: number;
  modelVariant: PoseModelVariant;
  delegate: PoseDelegate;
  signal?: AbortSignal;
  /** Optional backpressure hook invoked before extracting the next frame. */
  waitForBackpressure?: () => Promise<void>;
  onMetadata?: (info: {
    durationSec: number;
    estimatedFrames: number;
    activeDelegate: PoseDelegate;
    width: number;
    height: number;
  }) => void;
  onFrame: (frame: StreamLandmarkFrame, totalFrames: number) => Promise<void> | void;
}

/**
 * Single-pass MediaPipe Pose Landmarker extractor for Multi-model Inference Lab.
 * Runs Pose Landmarker ONCE per sampled frame and streams both compact image landmarks
 * (for local skeleton overlay) and world landmarks (for backend models).
 */
export async function extractPoseStream(
  options: PoseStreamExtractOptions,
): Promise<{ totalFrames: number; detectedFrames: number; durationSec: number }> {
  const {
    videoUrl,
    samplingFps,
    modelVariant,
    delegate,
    signal,
    waitForBackpressure,
    onMetadata,
    onFrame,
  } = options;

  const gpuInfo = delegate === 'GPU' ? probeBrowserGpu() : null;
  const preferredDelegate: PoseDelegate =
    delegate === 'GPU' && gpuInfo?.available ? 'GPU' : 'CPU';
  const { modelAssetPath, wasmRoot } = resolveModelAssetPath(modelVariant);
  const visionFiles = await FilesetResolver.forVisionTasks(wasmRoot);

  let detector: PoseLandmarker;
  let activeDelegate: PoseDelegate = preferredDelegate;
  try {
    detector = await PoseLandmarker.createFromOptions(visionFiles, {
      baseOptions: { modelAssetPath, delegate: preferredDelegate },
      runningMode: 'VIDEO',
      numPoses: 1,
      outputSegmentationMasks: false,
    });
  } catch {
    activeDelegate = 'CPU';
    detector = await PoseLandmarker.createFromOptions(visionFiles, {
      baseOptions: { modelAssetPath, delegate: 'CPU' },
      runningMode: 'VIDEO',
      numPoses: 1,
      outputSegmentationMasks: false,
    });
  }

  const video = await loadHiddenVideo(videoUrl, signal);
  const durationSec = Number.isFinite(video.duration) ? video.duration : 0;
  const stepSec = 1 / Math.max(1, samplingFps);
  const estimatedFrames = Math.max(1, Math.floor(durationSec * samplingFps) + 1);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, video.videoWidth || 640);
  canvas.height = Math.max(1, video.videoHeight || 360);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    detector.close();
    video.removeAttribute('src');
    video.load();
    throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');
  }

  onMetadata?.({
    durationSec,
    estimatedFrames,
    activeDelegate,
    width: canvas.width,
    height: canvas.height,
  });

  let frameIndex = 0;
  let detectedFrames = 0;
  let lastDetectorTsMs = -1;

  try {
    for (let tSec = 0; tSec <= durationSec + 1e-4; tSec += stepSec) {
      if (signal?.aborted) {
        throw new DOMException('Đã hủy phân tích.', 'AbortError');
      }
      if (waitForBackpressure) {
        await waitForBackpressure();
        if (signal?.aborted) {
          throw new DOMException('Đã hủy phân tích.', 'AbortError');
        }
      }

      const clampedSec = Math.min(durationSec, tSec);
      await seekVideoTo(video, clampedSec, signal);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const rawTsMs = Math.round(clampedSec * 1000 * 1000) / 1000;
      const detectorTsMs = rawTsMs > lastDetectorTsMs ? rawTsMs : lastDetectorTsMs + 1;
      lastDetectorTsMs = detectorTsMs;

      const result = detector.detectForVideo(canvas, detectorTsMs);
      const packed = packFrameLandmarks(result.landmarks[0], result.worldLandmarks[0]);
      if (packed.poseDetected) detectedFrames += 1;

      await onFrame(
        {
          frameIndex,
          sourceFrameIndex: frameIndex,
          timestampMs: rawTsMs,
          poseDetected: packed.poseDetected,
          imageLandmarks: packed.imageLandmarks,
          worldLandmarks: packed.worldLandmarks,
        },
        estimatedFrames,
      );

      frameIndex += 1;
      // Yield to main thread so tab switching, clicks, and video controls stay responsive
      await yieldToMain();
    }
  } finally {
    detector.close();
    video.pause();
    video.removeAttribute('src');
    video.load();
  }

  return { totalFrames: frameIndex, detectedFrames, durationSec };
}
