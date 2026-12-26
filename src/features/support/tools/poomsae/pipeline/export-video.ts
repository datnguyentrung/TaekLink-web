import type { OverlayData, Mode, OverlayOffsets } from '../ui/overlay-renderer';
import { createRenderer } from '../ui/overlay-renderer';
import { pickRecorderMime } from './live-recorder';

const MODE_FILE_SUFFIX: Record<Mode, string> = {
  off: 'goc',
  subtle: 'tinh-gon',
  detailed: 'chi-tiet',
};

function extForMime(mime: string): string {
  return mime.includes('mp4') ? 'mp4' : 'webm';
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Keep URL alive briefly so Safari/Firefox can start the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildExportFilename(mode: Mode, mime: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `poomsae-${MODE_FILE_SUFFIX[mode]}-${stamp}.${extForMime(mime)}`;
}

export interface ExportOptions {
  url: string;
  mode: Mode;
  data: OverlayData | null;
  flowOn: boolean;
  durationSec: number;
  offsets?: OverlayOffsets;
  onProgress?: (ratio: number) => void;
  signal?: AbortSignal;
}

/**
 * Exports the video with the chosen overlay mode burned in.
 * - `off`: downloads the original video file immediately without re-encoding.
 * - `subtle` / `detailed`: plays the source video into an offscreen canvas, draws the overlay for each frame,
 *   and captures it with MediaRecorder into a downloadable video file.
 */
export async function exportVideoWithMode(options: ExportOptions): Promise<void> {
  const { url, mode, data, flowOn, durationSec, offsets, onProgress, signal } = options;

  if (mode === 'off' || !data) {
    onProgress?.(0.2);
    const res = await fetch(url, { signal });
    const blob = await res.blob();
    const mime = blob.type || 'video/webm';
    onProgress?.(1);
    triggerDownload(blob, buildExportFilename('off', mime));
    return;
  }

  const mimeType = pickRecorderMime();
  if (!mimeType) {
    throw new Error('Trình duyệt không hỗ trợ xuất video có lớp phủ.');
  }

  const video = document.createElement('video');
  video.src = url;
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.preload = 'auto';

  await new Promise<void>((resolve, reject) => {
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Không đọc được video để xuất.'));
    };
    const cleanup = () => {
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('error', onError);
    };
    video.addEventListener('loadedmetadata', onLoaded);
    video.addEventListener('error', onError);
    if (video.readyState >= 1) onLoaded();
  });

  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const width = video.videoWidth || 1280;
  const height = video.videoHeight || 720;
  const totalSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Math.max(0.1, durationSec);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Không khởi tạo được canvas để xuất video.');
  }

  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const renderOverlay = createRenderer(data);
  const place = { w: width, h: height, ox: 0, oy: 0 };

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = () => reject(new Error('Lỗi khi ghi video xuất.'));
  });

  let raf = 0;
  let cancelled = false;
  const onAbort = () => {
    cancelled = true;
    cancelAnimationFrame(raf);
    video.pause();
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  const paintFrame = () => {
    ctx.drawImage(video, 0, 0, width, height);
    renderOverlay(ctx, width, height, place, video.currentTime, performance.now() / 1000, mode, flowOn, undefined, offsets);
    onProgress?.(Math.min(0.99, video.currentTime / totalSec));
  };

  try {
    video.currentTime = 0;
    paintFrame();
    recorder.start(250);
    await video.play();

    await new Promise<void>((resolve) => {
      const tick = () => {
        if (cancelled) {
          resolve();
          return;
        }
        paintFrame();
        if (video.ended || video.paused) {
          resolve();
          return;
        }
        raf = requestAnimationFrame(tick);
      };
      video.addEventListener('ended', () => {
        paintFrame();
        resolve();
      }, { once: true });
      raf = requestAnimationFrame(tick);
    });

    if (cancelled) throw new DOMException('Aborted', 'AbortError');
    if (recorder.state !== 'inactive') recorder.stop();
    const blob = await stopped;
    onProgress?.(1);
    triggerDownload(blob, buildExportFilename(mode, mimeType));
  } finally {
    signal?.removeEventListener('abort', onAbort);
    cancelAnimationFrame(raf);
    video.pause();
    video.removeAttribute('src');
    video.load();
    stream.getTracks().forEach((t) => t.stop());
  }
}
