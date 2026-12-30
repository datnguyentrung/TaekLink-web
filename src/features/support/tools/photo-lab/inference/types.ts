export type InferenceHeadName = 'arm' | 'stance' | 'kick' | (string & {});

export type PredictionViewMode = 'raw' | 'smoothed' | 'compare';

export type WsConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'ready'
  | 'streaming'
  | 'completed'
  | 'cancelled'
  | 'error';

export const LOW_CONFIDENCE_LABEL = 'LOW_CONFIDENCE';

export interface HeadSmoothingConfig {
  emaEnabled: boolean;
  emaAlpha: number;
  thresholdEnabled: boolean;
  lowConfThreshold: number;
  debounceEnabled: boolean;
  debounceSteps: number;
  hysteresisEnabled: boolean;
  hysteresisMargin: number;
  maxLowConfHold: number;
}

export interface SmoothingConfig {
  default: HeadSmoothingConfig;
  heads: Partial<Record<string, HeadSmoothingConfig>>;
}

export const DEFAULT_HEAD_SMOOTHING_CONFIG: HeadSmoothingConfig = {
  emaEnabled: true,
  emaAlpha: 0.6,
  thresholdEnabled: true,
  lowConfThreshold: 0.45,
  debounceEnabled: true,
  debounceSteps: 2,
  hysteresisEnabled: true,
  hysteresisMargin: 0.1,
  maxLowConfHold: 3,
};

export function createDefaultSmoothingConfig(): SmoothingConfig {
  return {
    default: { ...DEFAULT_HEAD_SMOOTHING_CONFIG },
    heads: {
      arm: { ...DEFAULT_HEAD_SMOOTHING_CONFIG },
      stance: { ...DEFAULT_HEAD_SMOOTHING_CONFIG },
      kick: { ...DEFAULT_HEAD_SMOOTHING_CONFIG },
    },
  };
}

export interface ModelHeadMetadata {
  name: string;
  output_name: string;
  num_classes: number;
  classes: string[];
  none_id: number;
}

export interface ModelMetadata {
  model_id: string;
  display_name: string;
  arch: string;
  version: string;
  runtime_backend: string;
  ready: boolean;
  error: string | null;
  input_shape: [number, number, number, number];
  window_size: number;
  num_landmarks: number;
  channels: number[];
  feature_names: string[];
  outputs: string[];
  coord_mode: string;
  default_stride: number;
  low_conf_threshold: number;
  max_in_flight_batches: number;
  recommended_batch_size: number;
  stride?: 4 | 8;
  heads: Record<string, ModelHeadMetadata>;
  benchmark?: {
    params?: number | null;
    model_size_mb?: number | null;
    flops_m?: number | null;
    onnx_cpu_p50_ms?: number | null;
    onnx_cpu_p95_ms?: number | null;
    onnx_cpu_throughput_seq_s?: number | null;
  };
}

export interface ModelsListResponse {
  runtime_backend: string;
  models: ModelMetadata[];
}

export interface RawHeadPrediction {
  class_id: number;
  label: string;
  confidence: number;
  probs?: number[];
}

export interface SmoothedHeadPrediction {
  class_id: number | null;
  label: string;
  confidence: number;
  is_low_confidence: boolean;
  is_stale: boolean;
}

export interface HeadPredictionPair {
  raw: RawHeadPrediction;
  smoothed: SmoothedHeadPrediction;
}

export interface PredictionLatency {
  preprocess_ms: number;
  inference_ms: number;
  smoothing_ms: number;
  server_total_ms: number;
  client_sent_at_ms: number | null;
  e2e_ms?: number;
}

export interface PredictionResultPayload {
  status: 'warmup' | 'ok';
  window_index: number | null;
  frame_index: number;
  window_start_frame: number | null;
  window_end_frame: number;
  covered_frame_range: [number, number];
  timestamp_ms: number;
  window_start_ms: number | null;
  window_end_ms: number;
  warmup_progress: number;
  missing_ratio: number;
  latency: PredictionLatency;
  heads: Record<string, HeadPredictionPair> | null;
}

export interface ProcessingProgressPayload {
  received_frames: number;
  processed_frames: number;
  windows_emitted: number;
  avg_infer_ms: number;
  p95_infer_ms: number;
  throughput_fps: number;
  percent: number;
}

export interface BatchAckPayload {
  batch_id: number;
  accepted_frames: number;
  buffered_frames: number;
  queue_depth: number;
  credits_remaining: number;
  backpressure: 'ok' | 'slow' | 'pause';
}

export interface StreamCompletedPayload {
  received_frames: number;
  processed_frames: number;
  total_windows: number;
  avg_infer_ms: number;
  p50_infer_ms: number;
  p95_infer_ms: number;
  p99_infer_ms: number;
  avg_server_total_ms: number;
  avg_throughput_fps: number;
}

export interface ErrorPayload {
  code: string;
  message: string;
  recoverable: boolean;
  frame_index?: number;
}

export interface WsEnvelope<TPayload = Record<string, unknown>> {
  type: string;
  session_id: string;
  model_id?: string | null;
  seq: number;
  sent_at_ms?: number;
  payload: TPayload;
}

/** Compact pose landmark frame extracted once by MediaPipe PoseLandmarker. */
export interface StreamLandmarkFrame {
  frameIndex: number;
  sourceFrameIndex: number;
  timestampMs: number;
  poseDetected: boolean;
  /** Compact 33x4 [x, y, z, vis] Float32Array for local skeleton overlay replay & CSV export. */
  imageLandmarks: Float32Array | null;
  /** 33x4 [world_x, world_y, world_z, visibility] sent to backend WebSockets. */
  worldLandmarks: ([number, number, number, number] | [null, null, null, null])[] | null;
}

export interface WireLandmarkFrame {
  frame_index: number;
  source_frame_index: number;
  timestamp_ms: number;
  pose_detected: boolean;
  world_landmarks: ([number, number, number, number] | [null, null, null, null])[] | null;
}

export interface ModelRunState {
  modelId: string;
  enabled: boolean;
  metadata: ModelMetadata;
  wsStatus: WsConnectionStatus;
  backpressure: 'ok' | 'slow' | 'pause';
  queuedBatches: number;
  inFlightBatches: number;
  progress: ProcessingProgressPayload | null;
  summary: StreamCompletedPayload | null;
  error: string | null;
  predictions: PredictionResultPayload[];
  avgE2eMs: number;
  latestLatencyMs: number;
}

export function toBackendSmoothingConfig(cfg: SmoothingConfig) {
  const serializeHead = (h: HeadSmoothingConfig) => ({
    ema_enabled: h.emaEnabled,
    ema_alpha: h.emaAlpha,
    threshold_enabled: h.thresholdEnabled,
    low_conf_threshold: h.lowConfThreshold,
    debounce_enabled: h.debounceEnabled,
    debounce_steps: h.debounceSteps,
    hysteresis_enabled: h.hysteresisEnabled,
    hysteresis_margin: h.hysteresisMargin,
    max_low_conf_hold: h.maxLowConfHold,
  });

  const heads: Record<string, ReturnType<typeof serializeHead>> = {};
  for (const [k, v] of Object.entries(cfg.heads)) {
    if (v) heads[k] = serializeHead(v);
  }
  return {
    default: serializeHead(cfg.default),
    heads,
  };
}
