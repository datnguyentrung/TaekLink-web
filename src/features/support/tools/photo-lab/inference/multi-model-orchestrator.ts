import { extractPoseStream } from '../core/pose-stream-extractor';
import type { PoseDelegate, PoseModelVariant } from '../types';
import { ModelWsClient } from './model-ws-client';
import type {
  ModelMetadata,
  PredictionResultPayload,
  ProcessingProgressPayload,
  SmoothingConfig,
  StreamCompletedPayload,
  StreamLandmarkFrame,
  WireLandmarkFrame,
  WsConnectionStatus,
} from './types';

export interface OrchestratorModelCallbacks {
  onStatusChange: (modelId: string, status: WsConnectionStatus) => void;
  onMetadata: (modelId: string, meta: ModelMetadata) => void;
  onPrediction: (modelId: string, pred: PredictionResultPayload) => void;
  onProgress: (modelId: string, progress: ProcessingProgressPayload) => void;
  onBackpressure: (
    modelId: string,
    info: { backpressure: 'ok' | 'slow' | 'pause'; queuedBatches: number; inFlightBatches: number },
  ) => void;
  onCompleted: (modelId: string, summary: StreamCompletedPayload) => void;
  onError: (modelId: string, message: string, recoverable: boolean) => void;
}

export interface RunMultiModelOptions {
  sessionId: string;
  videoUrl: string;
  videoId: string;
  samplingFps: number;
  totalEstimatedFrames?: number;
  stride: 4 | 8;
  modelVariant: PoseModelVariant;
  delegate: PoseDelegate;
  enabledModelIds: readonly string[];
  smoothingConfig: SmoothingConfig;
  signal?: AbortSignal;
  /** Optional DI for unit tests. */
  extractFn?: typeof extractPoseStream;
  createClientFn?: (modelId: string, sessionId: string, callbacks: OrchestratorModelCallbacks) => ModelWsClient;
  onFrameExtracted?: (frame: StreamLandmarkFrame, totalEstimatedFrames: number) => void;
  onExtractorMeta?: (info: { durationSec: number; estimatedFrames: number; activeDelegate: PoseDelegate }) => void;
  modelCallbacks: OrchestratorModelCallbacks;
}

/**
 * Fans out a single MediaPipe Pose Landmarker extraction stream to up to 3 independent ModelWsClients.
 * If one model fails to connect or errors out, the remaining models continue unaffected.
 * Never drops frames under backpressure — pauses extraction only while an active client is saturated.
 */
export class MultiModelOrchestrator {
  private clients = new Map<string, ModelWsClient>();

  async run(options: RunMultiModelOptions): Promise<{
    totalFrames: number;
    detectedFrames: number;
    durationSec: number;
  }> {
    this.closeAll();

    const {
      sessionId,
      videoUrl,
      videoId,
      samplingFps,
      totalEstimatedFrames = 0,
      stride,
      modelVariant,
      delegate,
      enabledModelIds,
      smoothingConfig,
      signal,
      extractFn = extractPoseStream,
      onFrameExtracted,
      onExtractorMeta,
      modelCallbacks,
    } = options;

    if (enabledModelIds.length === 0) {
      throw new Error('Vui lòng bật ít nhất một model trước khi phân tích.');
    }

    // 1. Connect and initialize all enabled model WebSockets independently
    const initResults = await Promise.allSettled(
      enabledModelIds.map(async (modelId) => {
        const client = options.createClientFn
          ? options.createClientFn(modelId, sessionId, modelCallbacks)
          : new ModelWsClient({
              modelId,
              sessionId,
              batchSize: 8,
              callbacks: {
                onStatusChange: (s) => modelCallbacks.onStatusChange(modelId, s),
                onMetadata: (m) => modelCallbacks.onMetadata(modelId, m),
                onPrediction: (p) => modelCallbacks.onPrediction(modelId, p),
                onProgress: (p) => modelCallbacks.onProgress(modelId, p),
                onBackpressure: (b) => modelCallbacks.onBackpressure(modelId, b),
                onCompleted: (c) => modelCallbacks.onCompleted(modelId, c),
                onError: (msg, rec) => modelCallbacks.onError(modelId, msg, rec),
              },
            });
        this.clients.set(modelId, client);
        await client.connectAndInit({
          videoId,
          videoFps: samplingFps,
          samplingFps,
          totalEstimatedFrames,
          stride,
          smoothingConfig,
        });
        return modelId;
      }),
    );

    const activeClients = initResults
      .filter((r): r is PromiseFulfilledResult<string> => r.status === 'fulfilled')
      .map((r) => this.clients.get(r.value)!)
      .filter(Boolean);

    if (activeClients.length === 0) {
      throw new Error('Không thể kết nối tới bất kỳ model WebSocket nào. Hãy kiểm tra Backend Python.');
    }

    const waitForBackpressure = async () => {
      const saturated = activeClients.filter(
        (c) =>
          c.currentStatus !== 'error' &&
          c.currentStatus !== 'cancelled' &&
          c.isBackpressured,
      );
      if (saturated.length === 0) return;
      await Promise.all(saturated.map((c) => c.waitUntilReadyForMore()));
    };

    try {
      const result = await extractFn({
        videoUrl,
        samplingFps,
        modelVariant,
        delegate,
        signal,
        waitForBackpressure,
        onMetadata: (info) => onExtractorMeta?.(info),
        onFrame: (frame, totalFrames) => {
          onFrameExtracted?.(frame, totalFrames);

          const wireFrame: WireLandmarkFrame = {
            frame_index: frame.frameIndex,
            source_frame_index: frame.sourceFrameIndex,
            timestamp_ms: frame.timestampMs,
            pose_detected: frame.poseDetected,
            world_landmarks: frame.worldLandmarks,
          };

          // Fan-out identically to every healthy independent client
          for (const client of activeClients) {
            if (
              client.currentStatus !== 'error' &&
              client.currentStatus !== 'cancelled' &&
              client.currentStatus !== 'completed'
            ) {
              client.enqueueFrame(wireFrame);
            }
          }
        },
      });

      for (const client of activeClients) {
        client.finishStream();
      }

      return result;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        this.cancelAll();
      }
      throw err;
    }
  }

  cancelAll() {
    for (const client of this.clients.values()) {
      client.cancel();
    }
  }

  closeAll() {
    for (const client of this.clients.values()) {
      client.close();
    }
    this.clients.clear();
  }
}
