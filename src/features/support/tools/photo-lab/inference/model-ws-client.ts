import { envConfig } from '@/config/env.config';
import {
  type ActionEvent,
  type BatchAckPayload,
  type ErrorPayload,
  type ModelMetadata,
  type PredictionResultPayload,
  type ProcessingProgressPayload,
  type StreamCompletedPayload,
  type WireLandmarkFrame,
  type WsConnectionStatus,
  type WsEnvelope,
} from './types';

export function buildInferenceApiBaseUrl(): string {
  return envConfig.agentApiUrl.replace(/\/+$/, '');
}

export function buildInferenceWsUrl(modelId: string): string {
  const httpBase = buildInferenceApiBaseUrl();
  const wsBase = httpBase.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
  return `${wsBase}/api/v1/inference/ws/${encodeURIComponent(modelId)}`;
}

export async function fetchInferenceModels(): Promise<ModelMetadata[]> {
  const res = await fetch(`${buildInferenceApiBaseUrl()}/api/v1/inference/models`);
  if (!res.ok) {
    throw new Error(`Không tải được danh sách model (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as { models?: ModelMetadata[] };
  return data.models ?? [];
}

export interface ModelWsClientCallbacks {
  onStatusChange: (status: WsConnectionStatus) => void;
  onMetadata: (meta: ModelMetadata) => void;
  onPrediction: (pred: PredictionResultPayload) => void;
  /** `event.start` rồi `event.end` cho cùng một động tác. */
  onEvent: (event: ActionEvent) => void;
  onProgress: (progress: ProcessingProgressPayload) => void;
  onBackpressure: (info: {
    backpressure: 'ok' | 'slow' | 'pause';
    queuedBatches: number;
    inFlightBatches: number;
  }) => void;
  onCompleted: (summary: StreamCompletedPayload) => void;
  onError: (message: string, recoverable: boolean) => void;
}

export interface ModelWsClientOptions {
  modelId: string;
  sessionId: string;
  wsUrl?: string;
  batchSize?: number;
  maxQueuedBatches?: number;
  /** Dependency injection for unit tests. */
  createWebSocket?: (url: string) => WebSocket;
  callbacks: ModelWsClientCallbacks;
}

interface PendingBatch {
  batchId: number;
  frames: WireLandmarkFrame[];
}

/**
 * Independent WebSocket client for a single model.
 * Maintains its own outbox queue, credit-based backpressure, and error isolation.
 * Never drops frames under backpressure — signals `isBackpressured()` so the orchestrator pauses extraction.
 */
export class ModelWsClient {
  private readonly modelId: string;
  private readonly sessionId: string;
  private readonly wsUrl: string;
  private readonly batchSize: number;
  private readonly maxQueuedBatches: number;
  private readonly createWebSocket: (url: string) => WebSocket;
  private readonly callbacks: ModelWsClientCallbacks;

  private ws: WebSocket | null = null;
  private status: WsConnectionStatus = 'idle';
  private seq = 0;
  private nextBatchId = 0;
  private maxInFlight = 4;
  private inFlight = 0;
  private frameAccumulator: WireLandmarkFrame[] = [];
  private outbox: PendingBatch[] = [];
  private eosPending = false;
  private totalFramesSent = 0;
  private backpressureState: 'ok' | 'slow' | 'pause' = 'ok';
  private backpressureWaiters: (() => void)[] = [];
  private readyResolve: (() => void) | null = null;
  private readyReject: ((err: Error) => void) | null = null;
  private closedManually = false;

  constructor(options: ModelWsClientOptions) {
    this.modelId = options.modelId;
    this.sessionId = options.sessionId;
    this.wsUrl = options.wsUrl ?? buildInferenceWsUrl(options.modelId);
    this.batchSize = Math.max(1, options.batchSize ?? 8);
    this.maxQueuedBatches = Math.max(4, options.maxQueuedBatches ?? 24);
    this.createWebSocket = options.createWebSocket ?? ((url) => new WebSocket(url));
    this.callbacks = options.callbacks;
  }

  get currentStatus(): WsConnectionStatus {
    return this.status;
  }

  get isBackpressured(): boolean {
    return (
      this.status === 'streaming' &&
      (this.outbox.length >= this.maxQueuedBatches || this.backpressureState === 'pause')
    );
  }

  get queuedBatchCount(): number {
    return this.outbox.length;
  }

  get inFlightBatchCount(): number {
    return this.inFlight;
  }

  private setStatus(next: WsConnectionStatus) {
    this.status = next;
    this.callbacks.onStatusChange(next);
  }

  private emitBackpressure() {
    this.callbacks.onBackpressure({
      backpressure: this.backpressureState,
      queuedBatches: this.outbox.length,
      inFlightBatches: this.inFlight,
    });
    if (!this.isBackpressured && this.backpressureWaiters.length > 0) {
      const waiters = this.backpressureWaiters.splice(0);
      for (const resolve of waiters) resolve();
    }
  }

  waitUntilReadyForMore(): Promise<void> {
    if (!this.isBackpressured) return Promise.resolve();
    return new Promise<void>((resolve) => {
      this.backpressureWaiters.push(resolve);
    });
  }

  connectAndInit(init: {
    videoId: string;
    videoFps: number;
    samplingFps: number;
    totalEstimatedFrames: number;
  }): Promise<void> {
    this.closedManually = false;
    this.setStatus('connecting');

    return new Promise<void>((resolve, reject) => {
      this.readyResolve = resolve;
      this.readyReject = reject;

      let ws: WebSocket;
      try {
        ws = this.createWebSocket(this.wsUrl);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Không thể mở WebSocket.';
        this.setStatus('error');
        this.callbacks.onError(message, false);
        reject(new Error(message));
        return;
      }

      this.ws = ws;

      ws.onopen = () => {
        this.sendEnvelope('session.init', {
          video_id: init.videoId,
          video_fps: init.videoFps,
          sampling_fps: init.samplingFps,
          total_estimated_frames: init.totalEstimatedFrames,
        });
      };

      ws.onmessage = (event) => {
        this.handleMessage(String(event.data));
      };

      ws.onerror = () => {
        const msg = `Lỗi kết nối WebSocket tới ${this.modelId}.`;
        if (this.status !== 'completed' && this.status !== 'cancelled') {
          this.setStatus('error');
          this.callbacks.onError(msg, false);
        }
        this.readyReject?.(new Error(msg));
        this.readyResolve = null;
        this.readyReject = null;
        this.releaseWaiters();
      };

      ws.onclose = () => {
        if (
          !this.closedManually &&
          this.status !== 'completed' &&
          this.status !== 'cancelled' &&
          this.status !== 'error'
        ) {
          this.setStatus('error');
          this.callbacks.onError(`Kết nối WebSocket ${this.modelId} đã đóng bất ngờ.`, false);
        }
        this.releaseWaiters();
      };
    });
  }

  private releaseWaiters() {
    if (this.backpressureWaiters.length > 0) {
      const waiters = this.backpressureWaiters.splice(0);
      for (const resolve of waiters) resolve();
    }
  }

  private sendEnvelope(type: string, payload: Record<string, unknown>) {
    if (!this.ws || this.ws.readyState !== 1) return;
    this.seq += 1;
    const msg: WsEnvelope = {
      type,
      session_id: this.sessionId,
      model_id: this.modelId,
      seq: this.seq,
      sent_at_ms: Date.now(),
      payload,
    };
    this.ws.send(JSON.stringify(msg));
  }

  private handleMessage(raw: string) {
    let envelope: WsEnvelope;
    try {
      envelope = JSON.parse(raw) as WsEnvelope;
    } catch {
      this.callbacks.onError('Phản hồi WebSocket không hợp lệ (JSON lỗi).', true);
      return;
    }

    switch (envelope.type) {
      case 'model.metadata': {
        const meta = envelope.payload as unknown as ModelMetadata;
        this.maxInFlight = Math.max(1, meta.max_in_flight_batches ?? 4);
        this.setStatus('ready');
        this.callbacks.onMetadata(meta);
        this.readyResolve?.();
        this.readyResolve = null;
        this.readyReject = null;
        break;
      }
      case 'batch.ack': {
        const ack = envelope.payload as unknown as BatchAckPayload;
        this.inFlight = Math.max(0, this.inFlight - 1);
        this.backpressureState = ack.backpressure;
        this.emitBackpressure();
        this.flushOutbox();
        break;
      }
      case 'prediction.result': {
        const pred = envelope.payload as unknown as PredictionResultPayload;
        if (pred.latency?.client_sent_at_ms) {
          pred.latency.e2e_ms = Math.max(0, Date.now() - pred.latency.client_sent_at_ms);
        }
        this.callbacks.onPrediction(pred);
        break;
      }
      case 'event.start':
      case 'event.end': {
        this.callbacks.onEvent(envelope.payload as unknown as ActionEvent);
        break;
      }
      case 'processing.progress': {
        this.callbacks.onProgress(envelope.payload as unknown as ProcessingProgressPayload);
        break;
      }
      case 'stream.completed': {
        this.setStatus('completed');
        this.callbacks.onCompleted(envelope.payload as unknown as StreamCompletedPayload);
        this.releaseWaiters();
        break;
      }
      case 'error': {
        const err = envelope.payload as unknown as ErrorPayload;
        this.callbacks.onError(`[${err.code}] ${err.message}`, err.recoverable);
        if (!err.recoverable) {
          this.setStatus('error');
          this.readyReject?.(new Error(err.message));
          this.readyResolve = null;
          this.readyReject = null;
          this.releaseWaiters();
        }
        break;
      }
      case 'session.acked':
        break;
      default:
        break;
    }
  }

  enqueueFrame(frame: WireLandmarkFrame) {
    if (this.status === 'error' || this.status === 'cancelled' || this.status === 'completed') {
      return;
    }
    if (this.status === 'ready') {
      this.setStatus('streaming');
    }
    this.frameAccumulator.push(frame);
    this.totalFramesSent += 1;
    if (this.frameAccumulator.length >= this.batchSize) {
      this.pushAccumulatorBatch();
    }
  }

  private pushAccumulatorBatch() {
    if (this.frameAccumulator.length === 0) return;
    const frames = this.frameAccumulator;
    this.frameAccumulator = [];
    this.outbox.push({ batchId: this.nextBatchId++, frames });
    this.emitBackpressure();
    this.flushOutbox();
  }

  private flushOutbox() {
    if (!this.ws || this.ws.readyState !== 1) return;
    if (this.status === 'error' || this.status === 'cancelled') return;

    while (this.outbox.length > 0 && this.inFlight < this.maxInFlight) {
      const batch = this.outbox.shift()!;
      this.inFlight += 1;
      this.sendEnvelope('landmark.batch', {
        batch_id: batch.batchId,
        frames: batch.frames,
      });
    }
    this.emitBackpressure();

    if (this.eosPending && this.outbox.length === 0 && this.frameAccumulator.length === 0) {
      this.eosPending = false;
      this.sendEnvelope('stream.eos', {
        total_frames_sent: this.totalFramesSent,
      });
    }
  }

  finishStream() {
    if (this.status === 'error' || this.status === 'cancelled' || this.status === 'completed') {
      return;
    }
    this.pushAccumulatorBatch();
    this.eosPending = true;
    this.flushOutbox();
  }

  cancel() {
    this.closedManually = true;
    this.outbox = [];
    this.frameAccumulator = [];
    this.eosPending = false;
    this.inFlight = 0;
    if (this.ws && this.ws.readyState === 1) {
      this.sendEnvelope('session.cancel', {});
    }
    this.setStatus('cancelled');
    this.releaseWaiters();
  }

  close() {
    this.closedManually = true;
    this.releaseWaiters();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
  }
}
