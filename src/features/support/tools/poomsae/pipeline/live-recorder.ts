/** Records the camera stream to a single file so a live performance can be replayed with its skeleton after scoring. */
import type { ChunkManifestEntry, PersistentMediaStore } from '../storage/media-store';

export interface LiveRecorder {
  readonly mimeType: string;
  /** Stops recording and resolves with the whole file (null if nothing was captured). */
  stop(): Promise<Blob | null>;
  /** Stops and throws the data away. */
  discard(): void;
}

export interface StartLiveRecorderOptions {
  bitsPerSecond?: number;
  timesliceMs?: number;
  /**
   * Optional persistent media store (OPFS / IndexedDB). When provided, 1s MediaRecorder
   * chunks are streamed directly to disk instead of accumulating Blob[] in RAM.
   */
  store?: PersistentMediaStore;
  onChunkPersisted?: (info: { seq: number; bytes: number; totalBytes: number }) => void;
  onError?: (error: Error) => void;
}

/** Hardware-friendly codec order (avoids CPU-heavy software VP9 first). */
export const RECORDER_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4',
  'video/webm;codecs=h264',
  'video/webm;codecs=vp8',
  'video/webm;codecs=vp9',
  'video/webm',
] as const;

export function pickRecorderMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  return RECORDER_MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? null;
}

export function startLiveRecorder(
  stream: MediaStream,
  optsOrBps: number | StartLiveRecorderOptions = 3_000_000,
): LiveRecorder | null {
  const opts: StartLiveRecorderOptions =
    typeof optsOrBps === 'number' ? { bitsPerSecond: optsOrBps } : optsOrBps;
  const bitsPerSecond = opts.bitsPerSecond ?? 3_000_000;
  const timesliceMs = opts.timesliceMs ?? 1000;
  const store = opts.store;

  const mimeType = pickRecorderMime();
  if (!mimeType) return null;
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitsPerSecond });
  } catch {
    return null;
  }

  const ramChunks: Blob[] = [];
  const entries: ChunkManifestEntry[] = [];
  const createdAt = Date.now();
  let kept = true;
  let seq = 0;
  let totalBytes = 0;
  let writeChain: Promise<void> = Promise.resolve();
  let stopped: Promise<Blob | null> | null = null;

  recorder.ondataavailable = (e) => {
    if (!kept || e.data.size <= 0) return;
    if (store) {
      const chunkBlob = e.data;
      const chunkSeq = seq++;
      const ptsUs = Math.round((Date.now() - createdAt) * 1000);
      writeChain = writeChain
        .then(async () => {
          if (!kept) return;
          const res = await store.appendChunk(chunkBlob, {
            seq: chunkSeq,
            ptsUs,
            keyFrame: chunkSeq === 0,
          });
          totalBytes += res.length;
          entries.push({
            seq: chunkSeq,
            ptsUs,
            keyFrame: chunkSeq === 0,
            offset: res.offset,
            length: res.length,
          });
          opts.onChunkPersisted?.({ seq: chunkSeq, bytes: res.length, totalBytes });
        })
        .catch((err) => {
          opts.onError?.(err instanceof Error ? err : new Error(String(err)));
        });
    } else {
      ramChunks.push(e.data);
    }
  };

  recorder.start(timesliceMs);

  const finalizeResult = async (): Promise<Blob | null> => {
    if (store) {
      await writeChain;
      if (!kept) {
        try {
          await store.deleteSession();
        } catch {
          // Ignore cleanup error on discard
        }
        return null;
      }
      if (totalBytes <= 0) return null;
      await store.flush();
      await store.writeManifest({
        sessionId: store.sessionId,
        createdAt,
        updatedAt: Date.now(),
        mimeType,
        format: 'container-chunks',
        totalBytes,
        chunkCount: entries.length,
        entries,
      });
      return store.readAsBlob(mimeType);
    }
    return kept && ramChunks.length ? new Blob(ramChunks, { type: mimeType }) : null;
  };

  const stop = (): Promise<Blob | null> => {
    if (stopped) return stopped;
    stopped = new Promise<Blob | null>((resolve) => {
      if (recorder.state === 'inactive') {
        void finalizeResult().then(resolve, () => resolve(null));
        return;
      }
      recorder.onstop = () => {
        void finalizeResult().then(resolve, () => resolve(null));
      };
      recorder.onerror = () => resolve(null);
      try {
        recorder.stop();
      } catch {
        resolve(null);
      }
    });
    return stopped;
  };

  return {
    mimeType,
    stop,
    discard() {
      kept = false;
      ramChunks.length = 0;
      void stop();
    },
  };
}
