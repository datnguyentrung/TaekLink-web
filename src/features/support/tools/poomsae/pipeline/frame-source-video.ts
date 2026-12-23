import type { FrameQueue } from './frame-queue';
import { readMp4VideoInfo } from './mp4-info';

const SEEK_TIMEOUT_MS = 15000;
const COMMON_RATES = [15, 24, 25, 30, 48, 50, 60, 90, 100, 120, 240];

export interface PreparedVideo {
  video: HTMLVideoElement;
  url: string;
  durationSec: number;
  fps: number;
  width: number;
  height: number;
  /** Exactly how many frames feedVideo() will offer: one per 1/fps step, centred in each frame interval. */
  expectedFrames: number;
  /** 'container': frame count/rate read from the file (exact). 'estimated': measured during playback (cannot be verified). */
  fpsSource: 'container' | 'estimated';
  dispose(): void;
}

function waitForEvent(el: HTMLElement, event: string, ms: number, signal?: AbortSignal): Promise<'event' | 'timeout'> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done('timeout'), ms);
    const onAbort = () => {
      cleanup();
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    const cleanup = () => {
      clearTimeout(timer);
      el.removeEventListener(event, onEvent);
      signal?.removeEventListener('abort', onAbort);
    };
    const done = (r: 'event' | 'timeout') => {
      cleanup();
      resolve(r);
    };
    const onEvent = () => done('event');
    el.addEventListener(event, onEvent, { once: true });
    if (signal) {
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

/** Median frame interval via requestVideoFrameCallback, snapped to a common rate. */
export async function detectFps(video: HTMLVideoElement, signal?: AbortSignal): Promise<number> {
  if (!('requestVideoFrameCallback' in video)) return 30;
  const times: number[] = [];
  await new Promise<void>((resolve) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      resolve();
    };
    const cb = (_now: number, meta: VideoFrameCallbackMetadata) => {
      times.push(meta.mediaTime);
      if (times.length < 24 && video.currentTime < 3 && !signal?.aborted) video.requestVideoFrameCallback(cb);
      else finish();
    };
    video.playbackRate = 0.5;
    video.requestVideoFrameCallback(cb);
    video.play().catch(finish);
    setTimeout(finish, 3000);
  });
  video.pause();
  const diffs = times
    .slice(1)
    .map((t, i) => t - times[i])
    .filter((d) => d > 0)
    .sort((a, b) => a - b);
  if (!diffs.length) return 30;
  // A lagging decoder skips frames, so the median step can be a multiple of the true one; the smallest steps are not.
  const f = 1 / diffs[Math.floor(diffs.length * 0.1)];
  return COMMON_RATES.reduce((a, b) => (Math.abs(b - f) < Math.abs(a - f) ? b : a));
}

export function expectedFrameCount(durationSec: number, fps: number): number {
  const step = 1 / fps;
  let n = 0;
  for (let t = step / 2; t < durationSec; t += step) n += 1;
  return n;
}

export async function prepareVideo(file: File, signal?: AbortSignal): Promise<PreparedVideo> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;
  const dispose = () => {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  };
  try {
    const outcome = await Promise.race([
      waitForEvent(video, 'loadeddata', 20000, signal),
      waitForEvent(video, 'error', 20000, signal).then((r) => (r === 'event' ? ('error' as const) : ('timeout' as const))),
    ]);
    if (outcome === 'error' || video.error) throw new Error('Không đọc được video. Định dạng có thể không được trình duyệt hỗ trợ.');
    if (outcome === 'timeout' && video.readyState < 2) throw new Error('Hết thời gian chờ đọc video.');
    const durationSec = video.duration;
    if (!(durationSec > 0) || !Number.isFinite(durationSec)) throw new Error('Không xác định được độ dài video.');
    const info = await readMp4VideoInfo(file);
    const fps = info ? info.fps : await detectFps(video, signal);
    video.playbackRate = 1;
    return {
      video,
      url,
      durationSec,
      fps,
      width: video.videoWidth,
      height: video.videoHeight,
      expectedFrames: info ? info.frameCount : expectedFrameCount(durationSec, fps),
      fpsSource: info ? 'container' : 'estimated',
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function seekTo(video: HTMLVideoElement, tSec: number, signal: AbortSignal): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const pending = waitForEvent(video, 'seeked', SEEK_TIMEOUT_MS, signal);
    video.currentTime = tSec;
    if ((await pending) === 'event') return true;
  }
  return false;
}

export interface FeedVideoOptions {
  queue: FrameQueue<ImageBitmap>;
  kick: () => void;
  signal: AbortSignal;
  /** Longest bitmap edge handed to the model (preserves aspect). */
  maxEdge: number;
  /** Producer waits while the queue holds this many frames (the file can be re-read, so it simply waits: no loss, no overflow). */
  window: number;
  onProgress?: (fraction: number, offered: number) => void;
}

/**
 * Seek-based, one frame per 1/fps step: every step is offered exactly once, in order. Backpressure instead of dropping.
 * A step whose seek keeps failing is reported to the queue as a source drop (visible in the metrics), never skipped silently.
 */
export async function feedVideo(p: PreparedVideo, o: FeedVideoOptions): Promise<{ offered: number; seekFailures: number }> {
  const { video } = p;
  const step = 1 / p.fps;
  const scale = Math.min(1, o.maxEdge / Math.max(p.width, p.height));
  const rw = Math.max(1, Math.round(p.width * scale));
  const rh = Math.max(1, Math.round(p.height * scale));
  let offered = 0;
  let seekFailures = 0;
  for (let i = 0; i < p.expectedFrames; i++) {
    const t = (i + 0.5) * step;
    if (o.signal.aborted) throw o.signal.reason ?? new DOMException('Aborted', 'AbortError');
    while (o.queue.size >= o.window) {
      await sleep(4);
      if (o.signal.aborted) throw o.signal.reason ?? new DOMException('Aborted', 'AbortError');
    }
    if (!(await seekTo(video, t, o.signal))) {
      seekFailures += 1;
      o.queue.noteSourceDropped(1);
      continue;
    }
    const bitmap = await createImageBitmap(video, { resizeWidth: rw, resizeHeight: rh, resizeQuality: 'medium' });
    o.queue.enqueue(t * 1000, bitmap);
    offered += 1;
    o.kick();
    o.onProgress?.(Math.min(1, t / p.durationSec), offered);
  }
  return { offered, seekFailures };
}
