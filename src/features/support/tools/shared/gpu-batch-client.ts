export interface GpuProbeStatus {
  available: boolean;
  pythonPath: string | null;
  ffmpegAvailable: boolean;
  cudaAvailable: boolean;
  gpuName: string | null;
  vramTotalMb: number;
  vramUsedMb: number;
  gpuUtilPercent: number;
  driverVersion: string | null;
  torchVersion: string | null;
  cudaVersion: string | null;
  engine: string;
  reason?: string | null;
}

export interface CompletedZip {
  fileName: string;
  zipName: string;
  zipSizeBytes: number;
  frameCount: number;
  detectedFrameCount: number;
  elapsedSec: number;
  avgFps: number;
  decoderMode: string;
  personLabel?: string;
}

export interface GpuBatchJobState {
  jobId: string;
  state: 'uploading' | 'running' | 'done' | 'error' | 'cancelled';
  message: string;
  gpuName: string | null;
  gpuUtilPercent: number;
  vramUsedMb: number;
  vramTotalMb: number;
  decoderMode: string | null;
  currentVideoIndex: number;
  totalVideos: number;
  completedVideosCount: number;
  currentFileName: string | null;
  currentPercent: number;
  currentProcessedFrames: number;
  currentEstimatedFrames: number;
  currentDetectedFrames: number;
  fpsThroughput: number;
  completedZips: CompletedZip[];
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface GpuBatchSegmentSpec {
  startSec: number;
  endSec: number;
  label?: string;
}

export interface GpuBatchStartOptions {
  jobId: string;
  files: string[];
  subjectId: string;
  fps: number;
  batchSize?: number;
  model: string;
  roiModel: string;
  maxPeople: number;
  minPresence?: number;
  cropPersonVideo?: boolean;
  enableSmoothing: boolean;
  includeVideo: boolean;
  segments?: GpuBatchSegmentSpec[];
}

export const GPU_FPS_PRESETS = [
  { value: 0, label: 'Giữ nguyên FPS gốc' },
  { value: 60, label: '60 fps' },
  { value: 30, label: '30 fps' },
  { value: 24, label: '24 fps' },
  { value: 15, label: '15 fps' },
] as const;

export const GPU_MODEL_OPTIONS = [
  { value: 'blazepose-full-cuda', label: 'BlazePose Full 33 điểm 3D (Chính xác cao · FP16 CUDA)' },
  { value: 'blazepose-lite-cuda', label: 'BlazePose Lite 33 điểm 3D (Nhanh hơn · FP16 CUDA)' },
] as const;

export const GPU_ROI_MODEL_OPTIONS = [
  { value: 'yolo11l-pose.pt', label: 'YOLO11-L (Chính xác nhất khi che khuất)' },
  { value: 'yolo11m-pose.pt', label: 'YOLO11-M (Cân bằng · Nhanh hơn ~1.6×)' },
  { value: 'yolo11s-pose.pt', label: 'YOLO11-S (Siêu nhanh · Nhanh hơn ~2.5×)' },
] as const;

export const GPU_MAX_PEOPLE_OPTIONS = [
  { value: 1, label: '1 người (Mặc định · Nhanh nhất)' },
  { value: 2, label: 'Tối đa 2 người (Xuất 2 ZIP / đoạn)' },
  { value: 3, label: 'Tối đa 3 người (Xuất 3 ZIP / đoạn)' },
  { value: 4, label: 'Tối đa 4 người (Xuất 4 ZIP / đoạn)' },
] as const;

/** Hardware-friendly codec order (avoids CPU-heavy software VP9 first). */
export const RECORDER_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4',
  'video/webm;codecs=h264',
  'video/webm;codecs=vp8',
  'video/webm;codecs=vp9',
  'video/webm',
] as const;

export function pickVideoRecorderMime(): string | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }
  return RECORDER_MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? null;
}

export function getExtensionForMime(mimeType: string | null | undefined): string {
  if (!mimeType) return 'webm';
  const lower = mimeType.toLowerCase();
  if (lower.includes('mp4')) return 'mp4';
  if (lower.includes('webm')) return 'webm';
  if (lower.includes('quicktime') || lower.includes('mov')) return 'mov';
  return 'webm';
}

export function getGpuBatchDownloadUrl(jobId: string, zipName: string): string {
  return `/__gpu-pose-batch/jobs/${encodeURIComponent(jobId)}/download/${encodeURIComponent(zipName)}`;
}

export async function fetchGpuBatchStatus(force = false): Promise<GpuProbeStatus> {
  const res = await fetch(`/__gpu-pose-batch/status${force ? '?force=1' : ''}`);
  if (!res.ok) {
    throw new Error(
      `Endpoint local GPU Batch chưa khả dụng (HTTP ${res.status}). Hãy chạy dev server local (npm run dev).`,
    );
  }
  return (await res.json()) as GpuProbeStatus;
}

export async function uploadGpuBatchVideo(
  jobId: string,
  file: File | Blob,
  filename: string,
): Promise<{ savedName: string; sizeBytes: number }> {
  const res = await fetch(
    `/__gpu-pose-batch/upload?jobId=${encodeURIComponent(jobId)}&filename=${encodeURIComponent(filename)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file,
    },
  );
  const payload = (await res.json()) as { savedName?: string; sizeBytes?: number; error?: string };
  if (!res.ok || !payload.savedName) {
    throw new Error(payload.error || `Không thể tải lên video ${filename}.`);
  }
  return { savedName: payload.savedName, sizeBytes: payload.sizeBytes ?? file.size };
}

export async function startGpuBatchJob(options: GpuBatchStartOptions): Promise<GpuBatchJobState> {
  const res = await fetch('/__gpu-pose-batch/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jobId: options.jobId,
      files: options.files,
      subjectId: options.subjectId,
      fps: options.fps,
      batchSize: options.batchSize ?? 32,
      model: options.model,
      roiModel: options.roiModel,
      maxPeople: options.maxPeople,
      minPresence: options.minPresence ?? 0.15,
      cropPersonVideo: options.cropPersonVideo ?? true,
      enableSmoothing: options.enableSmoothing,
      includeVideo: options.includeVideo,
      ...(options.segments && options.segments.length > 0 ? { segments: options.segments } : {}),
    }),
  });
  const payload = (await res.json()) as GpuBatchJobState & { error?: string };
  if (!res.ok) {
    throw new Error(payload.error || 'Không thể khởi chạy GPU Batch worker.');
  }
  return payload;
}

export async function fetchGpuBatchJob(jobId: string): Promise<GpuBatchJobState> {
  const res = await fetch(`/__gpu-pose-batch/jobs/${encodeURIComponent(jobId)}`);
  if (!res.ok) {
    throw new Error(`Không thể đọc trạng thái job ${jobId} (HTTP ${res.status}).`);
  }
  return (await res.json()) as GpuBatchJobState;
}

export async function cancelGpuBatchJob(jobId: string): Promise<GpuBatchJobState> {
  const res = await fetch(`/__gpu-pose-batch/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: 'POST',
  });
  if (!res.ok) {
    throw new Error(`Không thể hủy job ${jobId} (HTTP ${res.status}).`);
  }
  return (await res.json()) as GpuBatchJobState;
}

export async function downloadGpuBatchZipAsFile(jobId: string, zipName: string): Promise<File> {
  const url = getGpuBatchDownloadUrl(jobId, zipName);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Không thể tải file kết quả ${zipName} (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  return new File([blob], zipName, { type: 'application/zip' });
}
