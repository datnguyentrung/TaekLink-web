// Sends one analysed video to the action model and returns its per-frame labels. Only skeleton coordinates leave the
// machine, never the picture.
import { ModelWsClient } from '../../photo-lab/inference/model-ws-client';
import type { ModelWsClientOptions } from '../../photo-lab/inference/model-ws-client';
import { INFERENCE_SAMPLING_FPS } from '../../photo-lab/inference/types';
import type { FramePrediction, WireLandmarkFrame } from '../../photo-lab/inference/types';
import type { PoseSample } from '../core/scoring';
import { NUM_LANDMARKS, STRIDE } from '../core/types';

export const ACTION_MODEL_ID = 'poomsae_tcn';
/** Longest gap between two skeletons that is filled in rather than sent as "nobody there". */
const MAX_FILL_S = 0.15;
/** Silence from the server for this long is a failure. */
const IDLE_TIMEOUT_MS = 20_000;

/** The samples on the even 30 fps grid the model was trained on. */
export function toModelFrames(samples: readonly PoseSample[], fps: number = INFERENCE_SAMPLING_FPS): WireLandmarkFrame[] {
  const seen = samples.filter((s) => s.world.length === NUM_LANDMARKS * STRIDE);
  if (!seen.length) return [];
  const out: WireLandmarkFrame[] = [];
  const t0 = seen[0].t, count = Math.floor((seen[seen.length - 1].t - t0) * fps + 1e-6) + 1;
  let k = 0;
  for (let i = 0; i < count; i++) {
    const t = t0 + i / fps;
    while (k + 1 < seen.length && seen[k + 1].t <= t + 1e-6) k++;
    const a = seen[k], b = seen[k + 1];
    let world: number[] | null = null;
    if (Math.abs(a.t - t) <= 0.5 / fps) world = a.world;
    else if (b && b.t - a.t <= MAX_FILL_S) {
      const w = (t - a.t) / (b.t - a.t);
      world = a.world.map((v, n) => v + (b.world[n] - v) * w);
    }
    out.push({
      frame_index: i, source_frame_index: a.seq, timestamp_ms: Math.round(t * 1000 * 1000) / 1000, pose_detected: world !== null,
      world_landmarks: world && Array.from({ length: NUM_LANDMARKS }, (_, n) => [world![n * 4], world![n * 4 + 1], world![n * 4 + 2], world![n * 4 + 3]] as [number, number, number, number]),
    });
  }
  return out;
}

export interface RecognizeOptions {
  signal?: AbortSignal;
  /** 0..1 of the frames answered. */
  onProgress?: (share: number) => void;
  /** For tests. */
  wsUrl?: string;
  createWebSocket?: ModelWsClientOptions['createWebSocket'];
  idleTimeoutMs?: number;
}

export function recognizeActions(samples: readonly PoseSample[], options: RecognizeOptions = {}): Promise<FramePrediction[]> {
  const frames = toModelFrames(samples);
  if (!frames.length) return Promise.resolve([]);
  return new Promise((resolve, reject) => {
    const predictions: FramePrediction[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;
    const finish = (error: Error | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
      if (error) client.cancel();
      client.close();
      if (error) reject(error);
      else resolve(predictions.sort((a, b) => a.frame_index - b.frame_index));
    };
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => finish(new Error('Máy chủ nhận diện không phản hồi.')), options.idleTimeoutMs ?? IDLE_TIMEOUT_MS);
    };
    const abort = () => finish(new DOMException('Đã hủy nhận diện.', 'AbortError'));
    const client = new ModelWsClient({
      modelId: ACTION_MODEL_ID,
      sessionId: `poomsae-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      wsUrl: options.wsUrl,
      createWebSocket: options.createWebSocket,
      callbacks: {
        onStatusChange: () => {},
        onMetadata: () => alive(),
        onPrediction: (p) => {
          alive();
          predictions.push(...p.frames);
          options.onProgress?.(predictions.length / frames.length);
        },
        onEvent: () => {},
        onProgress: () => alive(),
        onBackpressure: () => alive(),
        onCompleted: () => finish(predictions.length === frames.length ? null : new Error('Máy chủ nhận diện trả về thiếu khung hình.')),
        onError: (message) => finish(new Error(message)),
      },
    });
    options.signal?.addEventListener('abort', abort);
    if (options.signal?.aborted) return abort();
    alive();
    void (async () => {
      await client.connectAndInit({ videoId: 'poomsae', videoFps: INFERENCE_SAMPLING_FPS, samplingFps: INFERENCE_SAMPLING_FPS, totalEstimatedFrames: frames.length });
      for (const frame of frames) {
        if (client.isBackpressured) await client.waitUntilReadyForMore();
        if (settled) return;
        client.enqueueFrame(frame);
      }
      client.finishStream();
    })().catch((e) => finish(e instanceof Error ? e : new Error(String(e))));
  });
}
