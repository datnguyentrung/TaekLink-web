/**
 * Dedicated Worker for hardware-preferred WebCodecs VideoEncoder capture (PA7).
 *
 * Consumes VideoFrames (either pushed individually via `encode` or streamed via
 * `startStream` from a transferred MediaStreamTrackProcessor.readable), encodes
 * H.264 (avc1.4d001f -> avc1.42001f, prefer-hardware, 4.5 Mbps, keyFrame every 60 frames),
 * and emits encoded chunks + exact ptsUs/keyFrame metadata back to the caller.
 *
 * Always calls `frame.close()` in `finally` to prevent GPU/VRAM exhaustion.
 */

export type CaptureWorkerRequest =
  | {
      id: number;
      type: 'configure';
      width: number;
      height: number;
      bitrate?: number;
      framerate?: number;
      keyFrameInterval?: number;
      codecs?: string[];
    }
  | {
      id: number;
      type: 'encode';
      frame: VideoFrame;
      forceKeyFrame?: boolean;
    }
  | {
      id: number;
      type: 'startStream';
      readable: ReadableStream<VideoFrame>;
    }
  | { id: number; type: 'stopStream' }
  | { id: number; type: 'flush' }
  | { id: number; type: 'close' };

export type CaptureWorkerEvent =
  | {
      id: number;
      ok: true;
      type: 'configured';
      codec: string;
      hardwareAcceleration: HardwareAcceleration;
      bitrate: number;
      keyFrameInterval: number;
    }
  | {
      type: 'chunk';
      seq: number;
      ptsUs: number;
      durationUs?: number;
      keyFrame: boolean;
      data: ArrayBuffer;
      decoderDescriptionBase64?: string;
    }
  | { id: number; ok: true; type: 'streamDone'; encodedFrames: number }
  | { id: number; ok: true; type: 'flushed'; encodedFrames: number; emittedChunks: number }
  | { id: number; ok: true; type: 'closed' }
  | { id?: number; ok: false; type: 'error'; message: string };

const DEFAULT_CODECS = ['avc1.4d001f', 'avc1.42001f'];
const DEFAULT_BITRATE = 4_500_000;
const DEFAULT_FRAMERATE = 30;
const DEFAULT_KEYFRAME_INTERVAL = 60;

const workerCtx = self as unknown as {
  onmessage: ((ev: MessageEvent<CaptureWorkerRequest>) => void) | null;
  postMessage: (message: CaptureWorkerEvent, transfer?: Transferable[]) => void;
};

let encoder: VideoEncoder | null = null;
let keyFrameInterval = DEFAULT_KEYFRAME_INTERVAL;
let submittedFrames = 0;
let emittedChunks = 0;
let streamReader: ReadableStreamDefaultReader<VideoFrame> | null = null;
let streamStopped = false;
let lastDescriptionBase64: string | undefined;

function bufferSourceToBase64(src: AllowSharedBufferSource): string {
  const bytes = ArrayBuffer.isView(src)
    ? new Uint8Array(src.buffer, src.byteOffset, src.byteLength)
    : new Uint8Array(src);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function selectEncoderConfig(
  width: number,
  height: number,
  bitrate: number,
  framerate: number,
  codecs: string[],
): Promise<VideoEncoderConfig> {
  if (typeof VideoEncoder === 'undefined') {
    throw new Error('WebCodecs VideoEncoder is not supported in this worker');
  }

  const accelerations: HardwareAcceleration[] = ['prefer-hardware', 'no-preference'];
  for (const hardwareAcceleration of accelerations) {
    for (const codec of codecs) {
      const candidate: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate,
        framerate,
        hardwareAcceleration,
        latencyMode: 'realtime',
      };
      try {
        const support = await VideoEncoder.isConfigSupported(candidate);
        if (support.supported && support.config) {
          return support.config;
        }
      } catch {
        // Try next candidate
      }
    }
  }
  throw new Error(`No supported WebCodecs H.264 encoder config for ${width}x${height}`);
}

function handleEncodedChunk(chunk: EncodedVideoChunk, metadata?: EncodedVideoChunkMetadata): void {
  const buf = new Uint8Array(chunk.byteLength);
  chunk.copyTo(buf);

  let decoderDescriptionBase64: string | undefined;
  const desc = metadata?.decoderConfig?.description;
  if (desc) {
    const encoded = bufferSourceToBase64(desc);
    if (encoded !== lastDescriptionBase64) {
      lastDescriptionBase64 = encoded;
      decoderDescriptionBase64 = encoded;
    }
  }

  const seq = emittedChunks++;
  workerCtx.postMessage(
    {
      type: 'chunk',
      seq,
      ptsUs: chunk.timestamp,
      durationUs: chunk.duration ?? undefined,
      keyFrame: chunk.type === 'key',
      data: buf.buffer,
      decoderDescriptionBase64,
    },
    [buf.buffer],
  );
}

function closeEncoder(): void {
  if (!encoder) return;
  try {
    if (encoder.state !== 'closed') encoder.close();
  } catch {
    // Ignore close errors
  }
  encoder = null;
}

function encodeVideoFrame(frame: VideoFrame, forceKeyFrame = false): void {
  try {
    if (!encoder || encoder.state !== 'configured') {
      throw new Error('VideoEncoder is not configured');
    }
    const isKey = forceKeyFrame || submittedFrames % keyFrameInterval === 0;
    encoder.encode(frame, { keyFrame: isKey });
    submittedFrames += 1;
  } finally {
    frame.close();
  }
}

async function consumeStream(readable: ReadableStream<VideoFrame>): Promise<number> {
  streamStopped = false;
  const reader = readable.getReader();
  streamReader = reader;
  try {
    while (!streamStopped) {
      const { value: frame, done } = await reader.read();
      if (done || !frame) break;
      encodeVideoFrame(frame);
    }
  } finally {
    streamReader = null;
    try {
      reader.releaseLock();
    } catch {
      // Ignore lock release errors
    }
  }
  return submittedFrames;
}

workerCtx.onmessage = async (ev: MessageEvent<CaptureWorkerRequest>) => {
  const msg = ev.data;
  try {
    switch (msg.type) {
      case 'configure': {
        closeEncoder();
        submittedFrames = 0;
        emittedChunks = 0;
        lastDescriptionBase64 = undefined;
        keyFrameInterval = Math.max(1, Math.round(msg.keyFrameInterval ?? DEFAULT_KEYFRAME_INTERVAL));
        const bitrate = msg.bitrate ?? DEFAULT_BITRATE;
        const framerate = msg.framerate ?? DEFAULT_FRAMERATE;
        const codecs = msg.codecs && msg.codecs.length > 0 ? msg.codecs : DEFAULT_CODECS;

        const config = await selectEncoderConfig(msg.width, msg.height, bitrate, framerate, codecs);
        encoder = new VideoEncoder({
          output: handleEncodedChunk,
          error: (err) => {
            workerCtx.postMessage({
              ok: false,
              type: 'error',
              message: err instanceof Error ? err.message : String(err),
            });
          },
        });
        encoder.configure(config);
        workerCtx.postMessage({
          id: msg.id,
          ok: true,
          type: 'configured',
          codec: config.codec,
          hardwareAcceleration: config.hardwareAcceleration ?? 'no-preference',
          bitrate: config.bitrate ?? bitrate,
          keyFrameInterval,
        });
        return;
      }

      case 'encode': {
        encodeVideoFrame(msg.frame, Boolean(msg.forceKeyFrame));
        return;
      }

      case 'startStream': {
        const count = await consumeStream(msg.readable);
        workerCtx.postMessage({ id: msg.id, ok: true, type: 'streamDone', encodedFrames: count });
        return;
      }

      case 'stopStream': {
        streamStopped = true;
        if (streamReader) {
          try {
            await streamReader.cancel();
          } catch {
            // Ignore cancel errors
          }
        }
        return;
      }

      case 'flush': {
        if (encoder && encoder.state === 'configured') {
          await encoder.flush();
        }
        workerCtx.postMessage({
          id: msg.id,
          ok: true,
          type: 'flushed',
          encodedFrames: submittedFrames,
          emittedChunks,
        });
        return;
      }

      case 'close': {
        streamStopped = true;
        if (streamReader) {
          try {
            await streamReader.cancel();
          } catch {
            // Ignore cancel errors
          }
          streamReader = null;
        }
        closeEncoder();
        workerCtx.postMessage({ id: msg.id, ok: true, type: 'closed' });
        return;
      }
    }
  } catch (err) {
    if (msg.type === 'encode') {
      try {
        msg.frame.close();
      } catch {
        // Already closed
      }
    }
    workerCtx.postMessage({
      id: msg.id,
      ok: false,
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
