import { unzipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { DATASET_FRAMES_HEADER, POSE_LANDMARKS_HEADER } from '../core/csv-builder';
import { buildInferenceDatasetRows, buildInferenceDatasetZip } from '../inference/export-dataset-frames';
import type { ModelRunState, StreamLandmarkFrame } from '../inference/types';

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

describe('export-dataset-frames (ZIP bundle)', () => {
  it('bundles 19-col dataset_frames.csv, 9-col pose_landmarks.csv, and inference_metadata.json', async () => {
    const frames = Array.from({ length: 80 }, (_, i) => makeFrame(i, i !== 70));
    const model: ModelRunState = {
      modelId: 'poomsae_tcn',
      enabled: true,
      metadata: {
        model_id: 'poomsae_tcn',
        display_name: 'poomsae_tcn (TCN)',
        arch: 'tcn',
        runtime_backend: 'onnx_cpu',
        ready: true,
        error: null,
        fps: 30,
        delay_frames: 8,
        window_size: 256,
        feature_dim: 313,
        classes: {},
        sides: ['NONE', 'LEFT', 'RIGHT'],
        max_in_flight_batches: 4,
        recommended_batch_size: 8,
      },
      wsStatus: 'completed',
      backpressure: 'ok',
      queuedBatches: 0,
      inFlightBatches: 0,
      progress: null,
      summary: null,
      error: null,
      predictions: [],
      events: [
        {
          group: 'stance',
          label: 'AP_KUBI',
          side: 'LEFT',
          start_frame: 10,
          end_frame: 20,
          confidence: 0.9,
        },
      ],
      avgE2eMs: 10,
      latestLatencyMs: 1,
    };

    const bundle = buildInferenceDatasetZip({
      model,
      frames,
      videoFileName: 'bai_quyen_1.mp4',
    });

    expect(bundle.frameRows).toHaveLength(80);
    expect(bundle.landmarkRows).toHaveLength(80 * 33);
    // Frames inside the action carry its label, side, phase and event id
    expect(bundle.frameRows[10]).toMatchObject({
      stance_label: 'AP_KUBI',
      stance_side: 'LEFT',
      stance_phase: 'START',
      stance_event_id: 'ST_0001',
    });
    expect(bundle.frameRows[15].stance_phase).toBe('EXECUTING');
    expect(bundle.frameRows[20].stance_phase).toBe('END');
    // Everything outside an action is 'NONE', never a gap
    expect(bundle.frameRows[9].stance_label).toBe('NONE');
    expect(bundle.frameRows[21].stance_label).toBe('NONE');
    expect(bundle.frameRows[15].arm_label).toBe('NONE');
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

  it('uses the phase reported by the model instead of guessing from the action edges', () => {
    const phases = ['PREP', 'PREP', 'EXECUTING', 'END', 'NONE'];
    const head = { class_id: 1, label: 'DAM', side: 'LEFT', confidence: 0.9 };
    const model = {
      modelId: 'poomsae_tcn',
      events: [
        { group: 'arm', label: 'DAM', side: 'LEFT', start_frame: 0, end_frame: 5, confidence: 0.9 },
        { group: 'stance', label: 'AP_KUBI', side: 'LEFT', start_frame: 0, end_frame: 1, confidence: 0.9 },
      ],
      predictions: phases.map((phase, i) => ({
        frame_index: i,
        timestamp_ms: i,
        heads: { arm: { ...head, phase }, stance: { ...head, phase: i ? 'HOLD' : 'MOVING' } },
      })),
    } as unknown as ModelRunState;

    const { frameRows } = buildInferenceDatasetRows({
      model,
      frames: Array.from({ length: 6 }, (_, i) => makeFrame(i)),
    });

    expect(frameRows.map((r) => r.arm_phase)).toEqual([
      'PREPARING', 'PREPARING', 'EXECUTING', 'END', 'IDK', 'IDK',
    ]);
    expect(frameRows.slice(0, 3).map((r) => r.stance_phase)).toEqual(['EXECUTING', 'END', 'NONE']);
  });
});
