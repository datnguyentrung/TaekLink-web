/**
 * Sequential MediaDecoder implementations:
 * 1. `WebCodecsMediaDecoder`: decodes raw WebCodecs `EncodedVideoChunk` streams stored in
 *    `PersistentMediaStore` via hardware-preferred `VideoDecoder` with bounded-window backpressure.
 * 2. `EnhancedVideoDecoder`: VFR-aware fallback using `mp4-info.ts` `ptsSec[]` (or uniform
 *    FPS stepping for containers without MP4 timing tables like WebM).
 */
import type { DecodedFrame, DecodeFramesOptions, MediaDecoder, MediaDecoderSource } from './decoder';
import { readMp4VideoInfo } from './mp4-info';
import { detectFps, expectedFrameCount } from './frame-source-video';

const DEFAULT_WINDOW_SIZE = 6;
const SEEK_TIMEOUT_MS = 15000;

export function isWebCodecsDecoderSupported(): boolean {
  return (
    typeof VideoDecoder !== 'undefined' &&
    typeof EncodedVideoChunk !== 'undefined' &&
    typeof createImageBitmap === 'function'
  );
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function computeResizeDims(width: number, height: number, maxEdge?: number): { rw: number; rh: number } | null {
  if (!maxEdge || maxEdge <= 0 || width <= 0 || height <= 0) return null;
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return null;
  const scale = maxEdge / longest;
  return {
    rw: Math.max(1, Math.round(width * scale)),
    rh: Math.max(1, Math.round(height * scale)),
  };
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

async function seekTo(video: HTMLVideoElement, tSec: number, signal?: AbortSignal): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const pending = waitForEvent(video, 'seeked', SEEK_TIMEOUT_MS, signal);
    video.currentTime = tSec;
    if ((await pending) === 'event') return true;
  }
  return false;
}

/**
 * VFR-aware `<video>` decoder.
 * Uses exact `mp4-info.ts` `ptsSec[]` timestamps when available, falling back to uniform
 * `(i + 0.5) / fps` stepping for containers without MP4 timing tables (e.g. WebM).
 */
export class EnhancedVideoDecoder implements MediaDecoder {
  readonly backend = 'video-element' as const;

  async *decodeFrames(
    source: MediaDecoderSource,
    opts: DecodeFramesOptions = {},
  ): AsyncGenerator<DecodedFrame, void, void> {
    let blob: Blob;
    const mp4Info = source.kind === 'blob' ? source.mp4Info : undefined;

    if (source.kind === 'blob') {
      blob = source.blob;
    } else {
      const manifest = source.manifest ?? (await source.store.readManifest());
      if (manifest && manifest.format === 'webcodecs-chunks') {
        throw new Error('EnhancedVideoDecoder cannot decode raw webcodecs-chunks; use WebCodecsMediaDecoder.');
      }
      blob = await source.store.readAsBlob(manifest?.mimeType || 'video/mp4');
    }

    const url = URL.createObjectURL(blob);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = url;

    const cleanup = () => {
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    };

    try {
      const outcome = await Promise.race([
        waitForEvent(video, 'loadeddata', 20000, opts.signal),
        waitForEvent(video, 'error', 20000, opts.signal).then((r) => (r === 'event' ? ('error' as const) : ('timeout' as const))),
      ]);
      if (outcome === 'error' || video.error) {
        throw new Error('Failed to load video in EnhancedVideoDecoder.');
      }
      if (outcome === 'timeout' && video.readyState < 2) {
        throw new Error('Timed out loading video in EnhancedVideoDecoder.');
      }

      const durationSec = video.duration;
      if (!(durationSec > 0) || !Number.isFinite(durationSec)) {
        throw new Error('Unable to determine video duration.');
      }

      const info = mp4Info !== undefined ? mp4Info : await readMp4VideoInfo(blob);
      const fps = info ? info.fps : await detectFps(video, opts.signal);
      video.playbackRate = 1;

      const ptsList = info && info.ptsSec.length === info.frameCount ? info.ptsSec : null;
      const totalFrames = ptsList ? ptsList.length : expectedFrameCount(durationSec, fps);
      const step = 1 / fps;
      const resize = computeResizeDims(video.videoWidth, video.videoHeight, opts.maxEdge);

      let seq = 0;
      let lastTMs = -Infinity;

      for (let i = 0; i < totalFrames; i++) {
        if (opts.signal?.aborted) {
          throw opts.signal.reason ?? new DOMException('Aborted', 'AbortError');
        }

        let reportSec: number;
        let seekSec: number;
        if (ptsList) {
          reportSec = ptsList[i];
          const nextPts = i + 1 < ptsList.length ? ptsList[i + 1] : Math.min(durationSec, reportSec + step);
          const delta = nextPts > reportSec ? nextPts - reportSec : step;
          seekSec = Math.min(durationSec, reportSec + Math.min(delta * 0.5, 0.015));
        } else {
          reportSec = (i + 0.5) * step;
          seekSec = reportSec;
        }

        const ok = await seekTo(video, seekSec, opts.signal);
        if (!ok) {
          opts.onFrameDropped?.(1, 'seek_timeout');
          continue;
        }

        const bitmap = resize
          ? await createImageBitmap(video, {
              resizeWidth: resize.rw,
              resizeHeight: resize.rh,
              resizeQuality: 'medium',
            })
          : await createImageBitmap(video);

        let tMs = reportSec * 1000;
        if (tMs <= lastTMs) tMs = lastTMs + 0.001;
        lastTMs = tMs;

        const ptsUs = Math.round(tMs * 1000);
        const frameSeq = seq++;
        opts.onProgress?.(Math.min(1, (i + 1) / Math.max(1, totalFrames)), frameSeq + 1, totalFrames);
        yield { bitmap, tMs, seq: frameSeq, ptsUs };
      }
    } finally {
      cleanup();
    }
  }
}

/**
 * WebCodecs sequential decoder for `EncodedVideoChunk` streams persisted in `PersistentMediaStore`.
 * Uses bounded-window backpressure so decoder queue + buffered ImageBitmaps never exceed `windowSize`.
 * Falls back transparently to `EnhancedVideoDecoder` for `blob` or `container-chunks` sources.
 */
export class WebCodecsMediaDecoder implements MediaDecoder {
  readonly backend = 'webcodecs' as const;
  private readonly fallback = new EnhancedVideoDecoder();

  async *decodeFrames(
    source: MediaDecoderSource,
    opts: DecodeFramesOptions = {},
  ): AsyncGenerator<DecodedFrame, void, void> {
    if (source.kind === 'blob' || !isWebCodecsDecoderSupported()) {
      yield* this.fallback.decodeFrames(source, opts);
      return;
    }

    const manifest = source.manifest ?? (await source.store.readManifest());
    if (!manifest) {
      throw new Error(`No manifest found for session ${source.store.sessionId}`);
    }
    if (manifest.format !== 'webcodecs-chunks') {
      yield* this.fallback.decodeFrames(source, opts);
      return;
    }

    const windowSize = Math.max(2, opts.windowSize ?? DEFAULT_WINDOW_SIZE);
    const totalFrames = manifest.entries.length;
    if (totalFrames === 0) return;

    const description = manifest.decoderDescriptionBase64
      ? base64ToUint8Array(manifest.decoderDescriptionBase64)
      : undefined;

    const codec = manifest.codec || 'avc1.4d001f';
    let decoderConfig: VideoDecoderConfig = {
      codec,
      codedWidth: manifest.width,
      codedHeight: manifest.height,
      description,
      hardwareAcceleration: 'prefer-hardware',
    };

    try {
      const support = await VideoDecoder.isConfigSupported(decoderConfig);
      if (!support.supported) {
        decoderConfig = { ...decoderConfig, hardwareAcceleration: 'no-preference' };
      }
    } catch {
      decoderConfig = { ...decoderConfig, hardwareAcceleration: 'no-preference' };
    }

    const readyQueue: DecodedFrame[] = [];
    let notifyConsumer: (() => void) | null = null;
    let notifyProducer: (() => void) | null = null;
    let decodeError: Error | null = null;
    let producerDone = false;
    let nextSeq = 0;
    let lastTMs = -Infinity;
    let pendingConversions = 0;
    let conversionChain: Promise<void> = Promise.resolve();

    const wakeConsumer = () => {
      if (notifyConsumer) {
        const fn = notifyConsumer;
        notifyConsumer = null;
        fn();
      }
    };

    const wakeProducer = () => {
      if (notifyProducer) {
        const fn = notifyProducer;
        notifyProducer = null;
        fn();
      }
    };

    const decoder = new VideoDecoder({
      output: (frame: VideoFrame) => {
        pendingConversions += 1;
        // Serialize frame -> ImageBitmap conversion to preserve strict decode output order
        conversionChain = conversionChain.then(async () => {
          try {
            if (opts.signal?.aborted || decodeError) return;
            const resize = computeResizeDims(frame.displayWidth, frame.displayHeight, opts.maxEdge);
            const bitmap = resize
              ? await createImageBitmap(frame, {
                  resizeWidth: resize.rw,
                  resizeHeight: resize.rh,
                  resizeQuality: 'medium',
                })
              : await createImageBitmap(frame);

            const ptsUs = frame.timestamp;
            let tMs = ptsUs / 1000;
            if (tMs <= lastTMs) tMs = lastTMs + 0.001;
            lastTMs = tMs;

            readyQueue.push({ bitmap, tMs, seq: nextSeq++, ptsUs });
            wakeConsumer();
          } catch (err) {
            decodeError = err instanceof Error ? err : new Error(String(err));
            wakeConsumer();
          } finally {
            frame.close();
            pendingConversions -= 1;
            wakeProducer();
          }
        });
      },
      error: (err) => {
        decodeError = err instanceof Error ? err : new Error(String(err));
        wakeConsumer();
        wakeProducer();
      },
    });

    decoder.configure(decoderConfig);

    const feedAll = (async () => {
      try {
        for (const entry of manifest.entries) {
          if (opts.signal?.aborted || decodeError) break;

          // Backpressure: pause feeding while in-flight frames reach bounded window
          while (
            !opts.signal?.aborted &&
            !decodeError &&
            readyQueue.length + pendingConversions + decoder.decodeQueueSize >= windowSize
          ) {
            await new Promise<void>((resolve) => {
              notifyProducer = resolve;
            });
          }

          if (opts.signal?.aborted || decodeError) break;
          const bytes = await source.store.readRange(entry.offset, entry.length);
          const chunk = new EncodedVideoChunk({
            type: entry.keyFrame ? 'key' : 'delta',
            timestamp: entry.ptsUs,
            duration: entry.durationUs,
            data: bytes,
          });
          decoder.decode(chunk);
        }

        if (!opts.signal?.aborted && !decodeError && decoder.state === 'configured') {
          await decoder.flush();
          await conversionChain;
        }
      } catch (err) {
        decodeError = err instanceof Error ? err : new Error(String(err));
      } finally {
        producerDone = true;
        wakeConsumer();
      }
    })();

    try {
      while (true) {
        if (opts.signal?.aborted) {
          throw opts.signal.reason ?? new DOMException('Aborted', 'AbortError');
        }
        if (readyQueue.length > 0) {
          const item = readyQueue.shift()!;
          wakeProducer();
          opts.onProgress?.(Math.min(1, (item.seq + 1) / Math.max(1, totalFrames)), item.seq + 1, totalFrames);
          yield item;
          continue;
        }
        if (decodeError) throw decodeError;
        if (producerDone && pendingConversions === 0) break;

        await new Promise<void>((resolve) => {
          notifyConsumer = resolve;
        });
      }
      await feedAll;
      if (decodeError) throw decodeError;
    } finally {
      wakeProducer();
      try {
        if (decoder.state !== 'closed') decoder.close();
      } catch {
        // Ignore close errors
      }
      // Close any unyielded bitmaps to prevent GPU memory leaks
      while (readyQueue.length > 0) {
        const leftover = readyQueue.shift()!;
        try {
          leftover.bitmap.close();
        } catch {
          // Ignore close errors
        }
      }
    }
  }
}

/** Factory selecting the appropriate MediaDecoder for the requested backend and source. */
export function createMediaDecoder(
  pref: 'auto' | 'webcodecs' | 'video-element' = 'auto',
  source?: MediaDecoderSource,
): MediaDecoder {
  if (
    pref !== 'video-element' &&
    isWebCodecsDecoderSupported() &&
    (!source || source.kind === 'webcodecs-store')
  ) {
    return new WebCodecsMediaDecoder();
  }
  return new EnhancedVideoDecoder();
}
