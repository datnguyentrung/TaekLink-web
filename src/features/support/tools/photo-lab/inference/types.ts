export type InferenceHeadName = 'arm' | 'stance' | 'kick' | (string & {});

export type WsConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'ready'
  | 'streaming'
  | 'completed'
  | 'cancelled'
  | 'error';

/** Model được train trên video 30 FPS; backend từ chối tần suất lấy mẫu khác. */
export const INFERENCE_SAMPLING_FPS = 30;

export interface ModelMetadata {
  model_id: string;
  display_name: string;
  arch: string;
  runtime_backend: string;
  ready: boolean;
  error: string | null;
  fps: number;
  delay_frames: number;
  window_size: number;
  feature_dim: number;
  classes: Record<string, string[]>;
  sides: string[];
  max_in_flight_batches: number;
  recommended_batch_size: number;
}

export interface ModelsListResponse {
  runtime_backend: string;
  models: ModelMetadata[];
}

export interface HeadPrediction {
  class_id: number;
  label: string;
  side: string;
  confidence: number;
  /** Ba nhãn xác suất cao nhất, nhãn đầu trùng với `label`. Backend cũ không gửi. */
  top_k?: { label: string; confidence: number }[];
  /** Tay/đá: NONE, PREP, EXECUTING, END. Tấn: NONE, MOVING, HOLD. Model cũ không có. */
  phase?: string;
  phase_confidence?: number;
}

export interface FramePrediction {
  frame_index: number;
  timestamp_ms: number;
  heads: Record<string, HeadPrediction>;
}

export interface PredictionLatency {
  preprocess_ms: number;
  inference_ms: number;
  server_total_ms: number;
  client_sent_at_ms: number | null;
  e2e_ms?: number;
}

/** `prediction.result`: nhãn của các frame mới, chậm `delay_frames` so với frame đã gửi. */
export interface PredictionResultPayload {
  frames: FramePrediction[];
  latency: PredictionLatency;
}

/** `event.start` / `event.end`: một động tác; `end_frame` tính cả frame cuối. */
export interface ActionEvent {
  group: InferenceHeadName;
  label: string;
  side: string;
  start_frame: number;
  end_frame: number;
  confidence: number;
}

export interface ProcessingProgressPayload {
  received_frames: number;
  processed_frames: number;
  batches_inferred: number;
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
  batches_inferred: number;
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
  predictions: FramePrediction[];
  events: ActionEvent[];
  avgE2eMs: number;
  latestLatencyMs: number;
}
