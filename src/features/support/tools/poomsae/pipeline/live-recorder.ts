/** Records the camera stream to a single file so a live performance can be replayed with its skeleton after scoring. */
export interface LiveRecorder {
  readonly mimeType: string;
  /** Stops recording and resolves with the whole file (null if nothing was captured). */
  stop(): Promise<Blob | null>;
  /** Stops and throws the data away. */
  discard(): void;
}

const CANDIDATES = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];

export function pickRecorderMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  return CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? null;
}

export function startLiveRecorder(stream: MediaStream, bitsPerSecond = 3_000_000): LiveRecorder | null {
  const mimeType = pickRecorderMime();
  if (!mimeType) return null;
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitsPerSecond });
  } catch {
    return null;
  }
  const chunks: Blob[] = [];
  let kept = true;
  let stopped: Promise<Blob | null> | null = null;
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  recorder.start(1000);

  const stop = (): Promise<Blob | null> => {
    if (stopped) return stopped;
    stopped = new Promise<Blob | null>((resolve) => {
      if (recorder.state === 'inactive') return resolve(kept && chunks.length ? new Blob(chunks, { type: mimeType }) : null);
      recorder.onstop = () => resolve(kept && chunks.length ? new Blob(chunks, { type: mimeType }) : null);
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
      chunks.length = 0;
      void stop();
    },
  };
}
