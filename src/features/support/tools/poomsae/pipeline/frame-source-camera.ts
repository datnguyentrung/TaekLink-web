import type { FrameQueue } from './frame-queue';

const MAX_GAP_SEC = 2;

export type CameraCaptureKind = 'track-processor' | 'video-callback';

export interface CameraHandle {
  stream: MediaStream;
  width: number;
  height: number;
  frameRate: number;
  /** Stops tracks. Always call, even after an error. */
  stop(): void;
}

export interface CameraRequest {
  deviceId?: string;
  width: number;
  height: number;
  frameRate: number;
  facingMode?: 'user' | 'environment';
}

export function cameraErrorMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Trình duyệt chưa được cấp quyền dùng camera. Hãy cho phép camera cho trang này rồi thử lại.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Không tìm thấy camera phù hợp trên thiết bị này.';
    case 'NotReadableError':
    case 'AbortError':
      return 'Camera đang được ứng dụng khác sử dụng hoặc không khởi động được.';
    default:
      return error instanceof Error ? error.message : 'Không mở được camera.';
  }
}

/**
 * The size of the frames the stream really delivers. A phone held upright keeps reporting the sensor's landscape
 * size in `getSettings()`, and trusting that squashes both the preview and the analysed frames.
 */
async function deliveredSize(stream: MediaStream): Promise<{ width: number; height: number } | null> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 2000);
      video.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      // Some browsers only read the metadata once playback is requested.
      video.play()?.catch(() => undefined);
    });
    return video.videoWidth && video.videoHeight ? { width: video.videoWidth, height: video.videoHeight } : null;
  } finally {
    video.onloadedmetadata = null;
    video.srcObject = null;
  }
}

export async function openCamera(req: CameraRequest): Promise<CameraHandle> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Trình duyệt không hỗ trợ camera hoặc trang chưa chạy trên HTTPS.');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      deviceId: req.deviceId ? { exact: req.deviceId } : undefined,
      facingMode: req.deviceId ? undefined : req.facingMode,
      width: { ideal: req.width },
      height: { ideal: req.height },
      frameRate: { ideal: req.frameRate },
    },
  });
  const track = stream.getVideoTracks()[0];
  const s = track?.getSettings() ?? {};
  const size = await deliveredSize(stream);
  return {
    stream,
    width: size?.width ?? s.width ?? req.width,
    height: size?.height ?? s.height ?? req.height,
    frameRate: s.frameRate ?? req.frameRate,
    stop: () => stream.getTracks().forEach((t) => t.stop()),
  };
}

interface TrackProcessorCtor {
  new (init: { track: MediaStreamTrack; maxBufferSize?: number }): { readable: ReadableStream<VideoFrame> };
}
const getTrackProcessor = (): TrackProcessorCtor | null =>
  (globalThis as unknown as { MediaStreamTrackProcessor?: TrackProcessorCtor }).MediaStreamTrackProcessor ?? null;

export const supportsTrackProcessor = (): boolean => getTrackProcessor() !== null;

export interface CameraCapture {
  kind: CameraCaptureKind;
  /** True when the browser reports lost frames exactly (video-callback); false when they are inferred from timestamp gaps. */
  exactDropCount: boolean;
  /** Stops reading and resolves once the last read has been handed to the queue. */
  stop(): Promise<void>;
}

export interface StartCaptureOptions {
  handle: CameraHandle;
  queue: FrameQueue<ImageBitmap>;
  kick: () => void;
  maxEdge: number;
  onError: (error: unknown) => void;
}

function resizeFor(width: number, height: number, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { w: Math.max(1, Math.round(width * scale)), h: Math.max(1, Math.round(height * scale)) };
}

/**
 * Reads every frame the camera delivers and puts it in the lossless queue immediately (cheap bitmap copy), so
 * slow inference shows up as backlog/latency, never as frames overwritten here. Prefers MediaStreamTrackProcessor
 * (every VideoFrame, with its capture timestamp); falls back to requestVideoFrameCallback where it is missing.
 */
export function startCameraCapture(o: StartCaptureOptions): CameraCapture {
  const Processor = getTrackProcessor();
  const track = o.handle.stream.getVideoTracks()[0];
  if (!track) throw new Error('Luồng camera không có track video.');
  return Processor ? startWithTrackProcessor(Processor, track, o) : startWithVideoCallback(o);
}

function startWithTrackProcessor(Processor: TrackProcessorCtor, track: MediaStreamTrack, o: StartCaptureOptions): CameraCapture {
  const reader = new Processor({ track, maxBufferSize: 8 }).readable.getReader();
  let stopped = false;
  let firstTs: number | null = null;
  let lastTs: number | null = null;
  const recentDt: number[] = [];

  const loop = (async () => {
    try {
      while (!stopped) {
        const { value: frame, done } = await reader.read();
        if (done || !frame) break;
        try {
          const ts = frame.timestamp; // microseconds
          if (firstTs === null) firstTs = ts;
          if (lastTs !== null && ts > lastTs) {
            const dt = ts - lastTs;
            if (recentDt.length >= 8) {
              const sorted = [...recentDt].sort((a, b) => a - b);
              // Expected spacing: the observed median, bounded by the nominal rate so bursts/duplicates cannot fake a tiny interval.
              const nominal = 1_000_000 / Math.max(1, o.handle.frameRate);
              const expected = Math.min(nominal * 4, Math.max(nominal * 0.5, sorted[sorted.length >> 1]));
              if (dt > expected * 1.9) {
                // A discontinuity longer than MAX_GAP_SEC is one interruption, not thousands of lost frames.
                const gapUs = Math.min(dt, MAX_GAP_SEC * 1_000_000);
                o.queue.noteSourceDropped(Math.max(1, Math.round(gapUs / expected) - 1));
              }
            }
            recentDt.push(dt);
            if (recentDt.length > 15) recentDt.shift();
          }
          lastTs = ts;
          const { w, h } = resizeFor(frame.displayWidth, frame.displayHeight, o.maxEdge);
          const bitmap = await createImageBitmap(frame, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' });
          o.queue.enqueue((ts - firstTs) / 1000, bitmap);
          o.kick();
        } finally {
          frame.close();
        }
      }
    } catch (error) {
      if (!stopped) o.onError(error);
    }
  })();

  return {
    kind: 'track-processor',
    exactDropCount: false,
    async stop() {
      stopped = true;
      try {
        await reader.cancel();
      } catch {
        /* already closed */
      }
      await loop;
    },
  };
}

function startWithVideoCallback(o: StartCaptureOptions): CameraCapture {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = o.handle.stream;
  let stopped = false;
  let handle = 0;
  let lastPresented: number | null = null;
  let firstMediaMs: number | null = null;
  let pending: Promise<void> = Promise.resolve();

  const onFrame = (_now: number, meta: VideoFrameCallbackMetadata) => {
    if (stopped) return;
    if (lastPresented !== null && meta.presentedFrames > lastPresented + 1) {
      o.queue.noteSourceDropped(meta.presentedFrames - lastPresented - 1);
    }
    lastPresented = meta.presentedFrames;
    const mediaMs = (meta.captureTime ?? meta.expectedDisplayTime) as number;
    if (firstMediaMs === null) firstMediaMs = mediaMs;
    const tMs = mediaMs - firstMediaMs;
    // Read per frame: turning the phone swaps the picture's sides mid-recording.
    const { w, h } = resizeFor(video.videoWidth || o.handle.width, video.videoHeight || o.handle.height, o.maxEdge);
    // Capture immediately inside onFrame so pixels match `tMs` before <video> advances.
    const bitmapPromise = createImageBitmap(video, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' });
    bitmapPromise.catch(() => undefined);
    pending = pending.then(async () => {
      try {
        const bitmap = await bitmapPromise;
        if (stopped) {
          bitmap.close();
          return;
        }
        o.queue.enqueue(tMs, bitmap);
        o.kick();
      } catch (error) {
        if (!stopped) o.onError(error);
      }
    });
    handle = video.requestVideoFrameCallback(onFrame);
  };

  void video
    .play()
    .then(() => {
      if (!stopped) handle = video.requestVideoFrameCallback(onFrame);
    })
    .catch(o.onError);

  return {
    kind: 'video-callback',
    exactDropCount: true,
    async stop() {
      stopped = true;
      if (handle) video.cancelVideoFrameCallback(handle);
      await pending;
      video.pause();
      video.srcObject = null;
    },
  };
}
