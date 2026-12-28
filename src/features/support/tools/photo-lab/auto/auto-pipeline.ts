import { FilesetResolver, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import { resolveProductionPoseAssets } from '@/features/game/adventure/motion/production-pose-assets';
import { probeBrowserGpu } from '../core/gpu-probe';
import { generateVideoId } from '../core/id-generator';
import type { PoseDelegate, PoseModelVariant } from '../types';
import { computeAdaptiveSegments } from './adaptive-cutter';
import { autoLabelVideo } from './alignment-labeler';
import { segmentMotionFrames } from './motion-segmentation';
import type {
  AdaptiveCutConfig,
  AutoVideoSession,
  ExtractedPoseFrame,
  PosePoint3D,
  TemplateStep,
} from './types';

const NUM_POSE_LANDMARKS = 33;
const SEEK_TIMEOUT_MS = 10_000;

export interface AutoPipelineProgress {
  phase: 'loading-model' | 'extracting' | 'segmenting' | 'labeling' | 'done';
  percent: number;
  message: string;
  frameIndex: number;
  totalFrames: number;
}

function toFiniteOrNull(v: number | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function resolveModelPath(variant: PoseModelVariant) {
  const assets = resolveProductionPoseAssets();
  return variant === 'lite'
    ? { modelAssetPath: assets.modelAssetPath, wasmRoot: assets.wasmRoot }
    : { modelAssetPath: assets.modelAssetPath.replace(/pose\.task$/, 'pose_full.task'), wasmRoot: assets.wasmRoot };
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function seekVideoTo(video: HTMLVideoElement, targetSec: number, signal?: AbortSignal): Promise<void> {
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

async function loadHiddenVideo(sourceUrl: string, signal?: AbortSignal): Promise<HTMLVideoElement> {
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

function buildPosePoints(
  imageLandmarks: readonly NormalizedLandmark[] | undefined,
  worldLandmarks: readonly NormalizedLandmark[] | undefined,
): { poseDetected: boolean; landmarks: PosePoint3D[] } {
  const hasPose = Boolean(imageLandmarks && imageLandmarks.length >= NUM_POSE_LANDMARKS);
  const landmarks: PosePoint3D[] = new Array(NUM_POSE_LANDMARKS);
  for (let idx = 0; idx < NUM_POSE_LANDMARKS; idx++) {
    if (!hasPose || !imageLandmarks) {
      landmarks[idx] = {
        x: null,
        y: null,
        z: null,
        worldX: null,
        worldY: null,
        worldZ: null,
        visibility: null,
      };
      continue;
    }
    const pt = imageLandmarks[idx];
    const w = worldLandmarks?.[idx];
    landmarks[idx] = {
      x: toFiniteOrNull(pt?.x),
      y: toFiniteOrNull(pt?.y),
      z: toFiniteOrNull(pt?.z),
      worldX: toFiniteOrNull(w?.x),
      worldY: toFiniteOrNull(w?.y),
      worldZ: toFiniteOrNull(w?.z),
      visibility: toFiniteOrNull(pt?.visibility),
    };
  }
  return { poseDetected: hasPose, landmarks };
}

export async function runAutoAnalysisForVideo(params: {
  id: string;
  fileName: string;
  videoUrl: string;
  subjectId: string;
  poomsaeId: string;
  templateSteps: readonly TemplateStep[];
  fps: number;
  modelVariant: PoseModelVariant;
  delegate: PoseDelegate;
  cutConfig: AdaptiveCutConfig;
  /** Optional enabled time ranges selected by user pre-trim (cut/discard before Auto). */
  includedRanges?: readonly { startSec: number; endSec: number }[];
  signal?: AbortSignal;
  onProgress?: (progress: AutoPipelineProgress) => void;
}): Promise<AutoVideoSession> {
  const {
    id,
    fileName,
    videoUrl,
    subjectId,
    poomsaeId,
    templateSteps,
    fps,
    modelVariant,
    delegate,
    cutConfig,
    includedRanges,
    signal,
    onProgress,
  } = params;

  onProgress?.({
    phase: 'loading-model',
    percent: 4,
    message: `Đang nạp mô hình Pose Landmarker cho ${fileName}...`,
    frameIndex: 0,
    totalFrames: 0,
  });

  const gpuInfo = delegate === 'GPU' ? probeBrowserGpu() : null;
  const preferredDelegate: PoseDelegate = delegate === 'GPU' && gpuInfo?.available ? 'GPU' : 'CPU';
  const { modelAssetPath, wasmRoot } = resolveModelPath(modelVariant);
  const visionFiles = await FilesetResolver.forVisionTasks(wasmRoot);

  let detector: PoseLandmarker;
  try {
    detector = await PoseLandmarker.createFromOptions(visionFiles, {
      baseOptions: { modelAssetPath, delegate: preferredDelegate },
      runningMode: 'VIDEO',
      numPoses: 1,
      outputSegmentationMasks: false,
    });
  } catch {
    detector = await PoseLandmarker.createFromOptions(visionFiles, {
      baseOptions: { modelAssetPath, delegate: 'CPU' },
      runningMode: 'VIDEO',
      numPoses: 1,
      outputSegmentationMasks: false,
    });
  }

  const video = await loadHiddenVideo(videoUrl, signal);
  const durationSec = Number.isFinite(video.duration) ? video.duration : 0;
  const activeRanges =
    includedRanges !== undefined
      ? includedRanges
          .filter((r) => Number.isFinite(r.startSec) && Number.isFinite(r.endSec) && r.endSec > r.startSec)
          .map((r) => ({
            startSec: Math.max(0, Math.min(durationSec, r.startSec)),
            endSec: Math.max(0, Math.min(durationSec, r.endSec)),
          }))
          .sort((a, b) => a.startSec - b.startSec)
      : [{ startSec: 0, endSec: durationSec }];

  if (activeRanges.length === 0) {
    detector.close();
    video.pause();
    video.removeAttribute('src');
    video.load();
    throw new Error(`Video "${fileName}" chưa có đoạn nào được giữ lại để phân tích Auto.`);
  }

  const totalSelectedSec = activeRanges.reduce((sum, r) => sum + Math.max(0, r.endSec - r.startSec), 0);
  const estimatedTotalFrames = Math.max(1, Math.ceil(totalSelectedSec * fps));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, video.videoWidth || 640);
  canvas.height = Math.max(1, video.videoHeight || 360);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    detector.close();
    throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');
  }

  const frames: ExtractedPoseFrame[] = [];
  const videoId = generateVideoId();

  try {
    let frameIndex = 0;
    let lastDetectMs = 0;
    for (const range of activeRanges) {
      let localIdx = 0;
      while (true) {
        if (signal?.aborted) {
          throw new DOMException('Đã hủy phân tích.', 'AbortError');
        }
        const tSec = range.startSec + localIdx / fps;
        if (localIdx > 0 && tSec >= range.endSec - 1e-4) break;

        await seekVideoTo(video, tSec, signal);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        const rawMs = Math.round(tSec * 1000) + 1;
        const detectMs = rawMs > lastDetectMs ? rawMs : lastDetectMs + 1;
        lastDetectMs = detectMs;

        const result = detector.detectForVideo(canvas, detectMs);
        try {
          const { poseDetected, landmarks } = buildPosePoints(result.landmarks[0], result.worldLandmarks[0]);
          frames.push({
            frameIndex,
            timestampMs: Math.round(tSec * 1000 * 1000) / 1000,
            poseDetected,
            landmarks,
          });
        } finally {
          result.close();
        }

        localIdx++;
        frameIndex++;
        if (frameIndex % 3 === 0 || frameIndex === estimatedTotalFrames) {
          const pct = Math.min(82, Math.max(8, Math.round((frameIndex / estimatedTotalFrames) * 74) + 8));
          onProgress?.({
            phase: 'extracting',
            percent: pct,
            message: `Đang trích xuất Pose (${fileName}) · Khung ${frameIndex}/${estimatedTotalFrames}`,
            frameIndex,
            totalFrames: estimatedTotalFrames,
          });
          await yieldToMain();
        }
      }
    }
  } finally {
    detector.close();
    video.pause();
    video.removeAttribute('src');
    video.load();
  }

  onProgress?.({
    phase: 'segmenting',
    percent: 86,
    message: 'Đang phân tích Motion Energy & ranh giới động tác (Upper/Lower/Root)...',
    frameIndex: frames.length,
    totalFrames: frames.length,
  });
  await yieldToMain();

  const segmentation = segmentMotionFrames(frames);

  onProgress?.({
    phase: 'labeling',
    percent: 93,
    message: `Đang đối chiếu ${poomsaeId} & đề xuất nhãn kỹ thuật...`,
    frameIndex: frames.length,
    totalFrames: frames.length,
  });
  await yieldToMain();

  const events = autoLabelVideo({
    frames,
    segmentation,
    templateSteps,
  });

  const { combinations, segments } = computeAdaptiveSegments({
    videoId,
    frames,
    events,
    config: cutConfig,
  });

  onProgress?.({
    phase: 'done',
    percent: 100,
    message: `Hoàn tất: ${events.length} event, ${segments.length} mẫu adaptive.`,
    frameIndex: frames.length,
    totalFrames: frames.length,
  });

  return {
    id,
    fileName,
    videoUrl,
    videoId,
    subjectId,
    poomsaeId,
    durationSec,
    fps,
    frames,
    segmentation,
    events,
    combinations,
    segments,
    cutConfig,
    templateSteps: [...templateSteps],
    status: 'ready',
  };
}
