import { FilesetResolver, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import { resolveProductionPoseAssets } from '@/features/game/adventure/motion/production-pose-assets';
import type {
  AnalysisConfig,
  AnalysisProgress,
  AnalysisResult,
  CutSegment,
  DatasetFrameRow,
  PoseDelegate,
  PoseLandmarkRow,
  PoseModelVariant,
} from '../types';
import { buildDatasetZip } from './csv-builder';
import { probeBrowserGpu } from './gpu-probe';
import { formatFrameId } from './id-generator';
import { estimateFrameCount } from './segments';

const NUM_POSE_LANDMARKS = 33;
const SEEK_TIMEOUT_MS = 10_000;

function resolveModelAssetPath(variant: PoseModelVariant): { modelAssetPath: string; wasmRoot: string } {
  const assets = resolveProductionPoseAssets();
  if (variant === 'lite') {
    return { modelAssetPath: assets.modelAssetPath, wasmRoot: assets.wasmRoot };
  }
  return {
    modelAssetPath: assets.modelAssetPath.replace(/pose\.task$/, 'pose_full.task'),
    wasmRoot: assets.wasmRoot,
  };
}

function toFiniteOrNull(value: number | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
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

async function createSegmentLandmarker(
  visionFiles: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
  modelAssetPath: string,
  preferredDelegate: PoseDelegate,
): Promise<{ detector: PoseLandmarker; activeDelegate: PoseDelegate; fallbackReason?: string }> {
  if (preferredDelegate === 'GPU') {
    try {
      const detector = await PoseLandmarker.createFromOptions(visionFiles, {
        baseOptions: { modelAssetPath, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numPoses: 1,
        outputSegmentationMasks: false,
      });
      return { detector, activeDelegate: 'GPU' };
    } catch (err) {
      const fallbackReason =
        err instanceof Error ? err.message : 'Không khởi tạo được GPU delegate, chuyển sang CPU.';
      const detector = await PoseLandmarker.createFromOptions(visionFiles, {
        baseOptions: { modelAssetPath, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numPoses: 1,
        outputSegmentationMasks: false,
      });
      return { detector, activeDelegate: 'CPU', fallbackReason };
    }
  }

  const detector = await PoseLandmarker.createFromOptions(visionFiles, {
    baseOptions: { modelAssetPath, delegate: 'CPU' },
    runningMode: 'VIDEO',
    numPoses: 1,
    outputSegmentationMasks: false,
  });
  return { detector, activeDelegate: 'CPU' };
}

function appendFrameLandmarks(
  target: PoseLandmarkRow[],
  frameId: string,
  imageLandmarks: readonly NormalizedLandmark[] | undefined,
  worldLandmarks: readonly NormalizedLandmark[] | undefined,
): boolean {
  const hasPose = Boolean(imageLandmarks && imageLandmarks.length >= NUM_POSE_LANDMARKS);

  for (let idx = 0; idx < NUM_POSE_LANDMARKS; idx++) {
    if (!hasPose || !imageLandmarks) {
      target.push({
        frame_id: frameId,
        landmark_index: idx,
        x: null,
        y: null,
        z: null,
        world_x: null,
        world_y: null,
        world_z: null,
        visibility: null,
      });
      continue;
    }

    const pt = imageLandmarks[idx];
    const worldPt = worldLandmarks?.[idx];
    target.push({
      frame_id: frameId,
      landmark_index: idx,
      x: toFiniteOrNull(pt?.x),
      y: toFiniteOrNull(pt?.y),
      z: toFiniteOrNull(pt?.z),
      world_x: toFiniteOrNull(worldPt?.x),
      world_y: toFiniteOrNull(worldPt?.y),
      world_z: toFiniteOrNull(worldPt?.z),
      visibility: toFiniteOrNull(pt?.visibility),
    });
  }

  return hasPose;
}

export async function analyzeVideoSegmentsToZip(params: {
  videoUrl: string;
  videoFile?: File;
  segments: readonly CutSegment[];
  config: AnalysisConfig;
  signal?: AbortSignal;
  onProgress?: (progress: AnalysisProgress) => void;
}): Promise<AnalysisResult> {
  const { videoUrl, videoFile, segments, config, signal, onProgress } = params;
  const enabledSegments = segments.filter((s) => s.enabled);

  if (enabledSegments.length === 0) {
    throw new Error('Cần chọn ít nhất một đoạn video để phân tích.');
  }

  const estimatedTotalFrames = enabledSegments.reduce(
    (sum, seg) => sum + estimateFrameCount(seg.endSec - seg.startSec, config.fps),
    0,
  );

  const gpuInfo = config.delegate === 'GPU' ? probeBrowserGpu() : null;
  const preferredDelegate: PoseDelegate = config.delegate === 'GPU' && gpuInfo?.available ? 'GPU' : 'CPU';
  let activeDelegate: PoseDelegate = preferredDelegate;
  let fallbackReason: string | undefined =
    config.delegate === 'GPU' && gpuInfo && !gpuInfo.available ? gpuInfo.reason : undefined;
  const resolvedGpuRenderer = gpuInfo?.available ? gpuInfo.renderer : null;

  onProgress?.({
    phase: 'loading-model',
    segmentIndex: 0,
    totalSegments: enabledSegments.length,
    frameIndex: 0,
    totalFrames: estimatedTotalFrames,
    detectedFrames: 0,
    percent: 2,
    message: 'Đang nạp mô hình Pose Landmarker...',
    activeDelegate,
    gpuRenderer: activeDelegate === 'GPU' ? resolvedGpuRenderer : null,
    fallbackReason,
  });

  const { modelAssetPath, wasmRoot } = resolveModelAssetPath(config.modelVariant);
  const visionFiles = await FilesetResolver.forVisionTasks(wasmRoot);

  if (signal?.aborted) {
    throw new DOMException('Đã hủy phân tích.', 'AbortError');
  }

  const video = await loadHiddenVideo(videoUrl, signal);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, video.videoWidth || 640);
  canvas.height = Math.max(1, video.videoHeight || 360);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ Canvas 2D để trích xuất khung hình.');
  }

  const frameRows: DatasetFrameRow[] = [];
  const landmarkRows: PoseLandmarkRow[] = [];
  let processedFrames = 0;
  let detectedFrameCount = 0;

  try {
    for (let segIdx = 0; segIdx < enabledSegments.length; segIdx++) {
      if (signal?.aborted) {
        throw new DOMException('Đã hủy phân tích.', 'AbortError');
      }

      const segment = enabledSegments[segIdx];
      const landmarkerInit = await createSegmentLandmarker(visionFiles, modelAssetPath, preferredDelegate);
      const detector = landmarkerInit.detector;
      activeDelegate = landmarkerInit.activeDelegate;
      if (landmarkerInit.fallbackReason) {
        fallbackReason = landmarkerInit.fallbackReason;
      }

      try {
        let localFrameIndex = 0;
        let lastDetectMs = 0;

        while (true) {
          if (signal?.aborted) {
            throw new DOMException('Đã hủy phân tích.', 'AbortError');
          }

          const tSec = segment.startSec + localFrameIndex / config.fps;
          if (localFrameIndex > 0 && tSec >= segment.endSec - 1e-4) {
            break;
          }

          await seekVideoTo(video, tSec, signal);
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

          const rawMs = Math.round((localFrameIndex * 1000) / config.fps) + 1;
          const detectTimestampMs = rawMs > lastDetectMs ? rawMs : lastDetectMs + 1;
          lastDetectMs = detectTimestampMs;

          const result = detector.detectForVideo(canvas, detectTimestampMs);
          let poseDetected = false;
          const frameId = formatFrameId(segment.videoId, localFrameIndex);

          try {
            poseDetected = appendFrameLandmarks(
              landmarkRows,
              frameId,
              result.landmarks[0],
              result.worldLandmarks[0],
            );
          } finally {
            result.close();
          }

          if (poseDetected) {
            detectedFrameCount++;
          }

          frameRows.push({
            frame_id: frameId,
            video_id: segment.videoId,
            sequence_id: segment.sequenceId,
            subject_id: config.subjectId,
            frame_index: localFrameIndex,
            timestamp_ms: Math.round((tSec - segment.startSec) * 1000 * 1000) / 1000,
            pose_detected: poseDetected,
          });

          localFrameIndex++;
          processedFrames++;

          if (processedFrames % 2 === 0 || processedFrames === estimatedTotalFrames) {
            const pct = Math.min(94, Math.max(5, Math.round((processedFrames / Math.max(1, estimatedTotalFrames)) * 90) + 4));
            onProgress?.({
              phase: 'extracting',
              segmentIndex: segIdx + 1,
              totalSegments: enabledSegments.length,
              frameIndex: processedFrames,
              totalFrames: Math.max(estimatedTotalFrames, processedFrames),
              detectedFrames: detectedFrameCount,
              percent: pct,
              message: `Đang phân tích đoạn ${segIdx + 1}/${enabledSegments.length} · Khung hình ${processedFrames}`,
              activeDelegate,
              gpuRenderer: activeDelegate === 'GPU' ? resolvedGpuRenderer : null,
              fallbackReason,
            });
            await yieldToMain();
          }
        }
      } finally {
        detector.close();
      }
    }
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }

  onProgress?.({
    phase: 'packaging',
    segmentIndex: enabledSegments.length,
    totalSegments: enabledSegments.length,
    frameIndex: processedFrames,
    totalFrames: processedFrames,
    detectedFrames: detectedFrameCount,
    percent: 97,
    message: videoFile
      ? 'Đang đóng gói CSV và video gốc vào ZIP...'
      : 'Đang nén dataset_frames.csv và pose_landmarks.csv...',
    activeDelegate,
    gpuRenderer: activeDelegate === 'GPU' ? resolvedGpuRenderer : null,
    fallbackReason,
  });

  await yieldToMain();

  const sourceVideo = videoFile
    ? {
        filename: videoFile.name,
        data: new Uint8Array(await videoFile.arrayBuffer()),
      }
    : undefined;

  const { blob, filename, byteLength } = buildDatasetZip(frameRows, landmarkRows, sourceVideo);

  return {
    zipBlob: blob,
    zipFilename: filename,
    byteLength,
    segmentCount: enabledSegments.length,
    frameCount: frameRows.length,
    detectedFrameCount,
    landmarkRowCount: landmarkRows.length,
    sampleFrames: frameRows.slice(0, 5),
    activeDelegate,
    gpuRenderer: activeDelegate === 'GPU' ? resolvedGpuRenderer : null,
    fallbackReason,
  };
}
