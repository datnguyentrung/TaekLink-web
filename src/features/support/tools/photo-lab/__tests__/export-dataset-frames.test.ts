import { unzipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { DATASET_FRAMES_HEADER, POSE_LANDMARKS_HEADER } from '../core/csv-builder';
import { buildInferenceDatasetZip } from '../inference/export-dataset-frames';
import {
  createDefaultSmoothingConfig,
  LOW_CONFIDENCE_LABEL,
  type ModelRunState,
  type PredictionResultPayload,
  type StreamLandmarkFrame,
} from '../inference/types';

function makeFrame(i: number, poseDetected = true): StreamLandmarkFrame {
  const img = poseDetected ? new Float32Array(33 * 4) : null;
  if (img) {
    img[0] = 0.5;
    img[1] = 0.25;
    img[2] = -0.1;
    img[3] = 0.95;
  }
  return {
    frameIndex: i,
    sourceFrameIndex: i,
    timestampMs: Math.round(i * (1000 / 30) * 1000) / 1000,
    poseDetected,
    imageLandmarks: img,
    worldLandmarks: poseDetected
      ? Array.from({ length: 33 }, () => [0.1, -0.2, 0.05, 0.95] as [number, number, number, number])
      : null,
  };
}

function makePred(
  frameIndex: number,
  armLabel: string,
  armLowConf = false,
): PredictionResultPayload {
  return {
    status: 'ok',
    window_index: frameIndex,
    frame_index: frameIndex,
    window_start_frame: Math.max(0, frameIndex - 63),
    window_end_frame: frameIndex,
    covered_frame_range: [Math.max(0, frameIndex - 3), frameIndex],
    timestamp_ms: frameIndex * (1000 / 30),
    window_start_ms: Math.max(0, frameIndex - 63) * (1000 / 30),
    window_end_ms: frameIndex * (1000 / 30),
    warmup_progress: 1,
    missing_ratio: 0,
    latency: {
      preprocess_ms: 0.5,
      inference_ms: 1,
      smoothing_ms: 0.05,
      server_total_ms: 1.55,
      client_sent_at_ms: null,
    },
    heads: {
      stance: {
        raw: { class_id: 2, label: 'AP_KUBI', confidence: 0.9 },
        smoothed: {
          class_id: 2,
          label: 'AP_KUBI',
          confidence: 0.9,
          is_low_confidence: false,
          is_stale: false,
        },
      },
      arm: {
        raw: { class_id: 0, label: armLabel, confidence: 0.8 },
        smoothed: {
          class_id: armLowConf ? null : 0,
          label: armLowConf ? LOW_CONFIDENCE_LABEL : armLabel,
          confidence: armLowConf ? 0.3 : 0.8,
          is_low_confidence: armLowConf,
          is_stale: false,
        },
      },
      kick: {
        raw: { class_id: 0, label: 'NONE', confidence: 0.95 },
        smoothed: {
          class_id: 0,
          label: 'NONE',
          confidence: 0.95,
          is_low_confidence: false,
          is_stale: false,
        },
      },
    },
  };
}

describe('export-dataset-frames (ZIP bundle)', () => {
  it('bundles 19-col dataset_frames.csv, 9-col pose_landmarks.csv, and inference_metadata.json', async () => {
    const frames = Array.from({ length: 80 }, (_, i) => makeFrame(i, i !== 70));
    const model: ModelRunState = {
      modelId: 'E01_LSTM',
      enabled: true,
      metadata: {
        model_id: 'E01_LSTM',
        display_name: 'E01_LSTM (LSTM)',
        arch: 'lstm',
        version: 'v4.1',
        runtime_backend: 'onnx_cpu',
        ready: true,
        error: null,
        input_shape: [1, 10, 64, 33],
        window_size: 64,
        num_landmarks: 33,
        channels: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
        feature_names: [],
        outputs: [],
        coord_mode: 'world',
        default_stride: 4,
        low_conf_threshold: 0.45,
        max_in_flight_batches: 4,
        recommended_batch_size: 8,
        heads: {},
      },
      wsStatus: 'completed',
      backpressure: 'ok',
      queuedBatches: 0,
      inFlightBatches: 0,
      progress: null,
      summary: null,
      error: null,
      predictions: [
        makePred(63, 'ARAE_MAKKI', false),
        makePred(67, 'NONE', true),
        makePred(71, 'NONE', false),
      ],
      avgE2eMs: 10,
      latestLatencyMs: 1,
    };

    const bundle = buildInferenceDatasetZip({
      model,
      frames,
      videoFileName: 'bai_quyen_1.mp4',
      viewMode: 'smoothed',
      compensateDelay: false,
      stride: 4,
      smoothingConfig: createDefaultSmoothingConfig(),
    });

    expect(bundle.frameRows).toHaveLength(80);
    expect(bundle.landmarkRows).toHaveLength(80 * 33);
    // Warm-up frames are filled with the earliest valid prediction
    expect(bundle.frameRows[0].stance_label).toBe('AP_KUBI');
    expect(bundle.frameRows[0].arm_label).toBe('ARAE_MAKKI');
    expect(bundle.frameRows[0].kick_label).toBe('NONE');
    expect(bundle.frameRows[63].stance_label).toBe('AP_KUBI');
    expect(bundle.frameRows[63].arm_label).toBe('ARAE_MAKKI');
    // LOW_CONFIDENCE in smoothed falls back to model's raw argmax label (no null gaps)
    expect(bundle.frameRows[67].arm_label).toBe('NONE');
    expect(bundle.frameRows[67].arm_phase).toBe('NONE');
    // True NONE preserved as 'NONE'
    expect(bundle.frameRows[71].arm_label).toBe('NONE');
    expect(bundle.frameRows[71].kick_label).toBe('NONE');
    // Undetected pose frame stays null
    expect(bundle.frameRows[70].pose_detected).toBe(false);
    expect(bundle.frameRows[70].stance_label).toBeNull();

    const buf = new Uint8Array(await bundle.blob.arrayBuffer());
    const entries = unzipSync(buf);
    expect(Object.keys(entries).sort()).toEqual([
      'dataset_frames.csv',
      'inference_metadata.json',
      'pose_landmarks.csv',
    ]);

    const framesCsvLines = strFromU8(entries['dataset_frames.csv']).split('\n');
    expect(framesCsvLines[0]).toBe(DATASET_FRAMES_HEADER);
    expect(framesCsvLines).toHaveLength(81);

    const lmCsvLines = strFromU8(entries['pose_landmarks.csv']).split('\n');
    expect(lmCsvLines[0]).toBe(POSE_LANDMARKS_HEADER);
    expect(lmCsvLines).toHaveLength(80 * 33 + 1);
    expect(lmCsvLines[1].split(',')).toHaveLength(9);
  });
});
