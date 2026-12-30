import { describe, expect, it } from 'vitest';
import {
  buildTimelineChips,
  findPredictionAtTime,
  findWarmupRange,
} from '../inference/timeline-reconciler';
import { LOW_CONFIDENCE_LABEL, type PredictionResultPayload } from '../inference/types';

function makePred(
  frameIndex: number,
  status: 'warmup' | 'ok',
  armRaw = 'MOMTONG_MAKKI',
  armSmoothed = 'MOMTONG_MAKKI',
  isLowConf = false,
): PredictionResultPayload {
  return {
    status,
    window_index: status === 'ok' ? frameIndex : null,
    frame_index: frameIndex,
    window_start_frame: status === 'ok' ? Math.max(0, frameIndex - 63) : null,
    window_end_frame: frameIndex,
    covered_frame_range: [status === 'ok' ? Math.max(0, frameIndex - 3) : frameIndex, frameIndex],
    timestamp_ms: frameIndex * 33.333,
    window_start_ms: status === 'ok' ? Math.max(0, frameIndex - 63) * 33.333 : null,
    window_end_ms: frameIndex * 33.333,
    warmup_progress: status === 'ok' ? 1 : frameIndex / 64,
    missing_ratio: 0,
    latency: {
      preprocess_ms: 0.5,
      inference_ms: 1.0,
      smoothing_ms: 0.05,
      server_total_ms: 1.55,
      client_sent_at_ms: null,
    },
    heads:
      status === 'ok'
        ? {
            arm: {
              raw: { class_id: 8, label: armRaw, confidence: 0.9 },
              smoothed: {
                class_id: isLowConf ? null : 8,
                label: armSmoothed,
                confidence: isLowConf ? 0.3 : 0.88,
                is_low_confidence: isLowConf,
                is_stale: false,
              },
            },
          }
        : null,
  };
}

describe('timeline-reconciler', () => {
  it('identifies warmup range and builds distinct chips for raw vs smoothed', () => {
    const preds = [
      makePred(0, 'warmup'),
      makePred(62, 'warmup'),
      makePred(63, 'ok', 'ARAE_MAKKI', 'ARAE_MAKKI'),
      makePred(67, 'ok', 'NONE', LOW_CONFIDENCE_LABEL, true),
      makePred(71, 'ok', 'MOMTONG_MAKKI', 'MOMTONG_MAKKI'),
      makePred(75, 'ok', 'MOMTONG_MAKKI', 'MOMTONG_MAKKI'),
    ];

    const warmup = findWarmupRange(preds);
    expect(warmup).toEqual({
      startFrame: 0,
      endFrame: 62,
      startMs: 0,
      endMs: 62 * 33.333,
    });

    const smoothedChips = buildTimelineChips(preds, 'arm', 'smoothed');
    expect(smoothedChips.map((c) => c.label)).toEqual([
      'ARAE_MAKKI',
      LOW_CONFIDENCE_LABEL,
      'MOMTONG_MAKKI',
    ]);
    expect(smoothedChips[1].isLowConfidence).toBe(true);
    expect(smoothedChips[1].isNone).toBe(false);

    const rawChips = buildTimelineChips(preds, 'arm', 'raw');
    expect(rawChips.map((c) => c.label)).toEqual(['ARAE_MAKKI', 'NONE', 'MOMTONG_MAKKI']);
    expect(rawChips[1].isNone).toBe(true);

    const at70 = findPredictionAtTime(preds, 70 * 33.333);
    expect(at70?.frame_index).toBe(67);
  });

  it('compensates sliding-window & smoothing delay and ensures non-overlapping chips', () => {
    const preds = [
      makePred(63, 'ok', 'NARANHI_SEOGI', 'NARANHI_SEOGI'),
      makePred(67, 'ok', 'NONE', LOW_CONFIDENCE_LABEL, true),
      makePred(71, 'ok', 'YOP_SEOGI', 'YOP_SEOGI'),
      makePred(75, 'ok', 'YOP_SEOGI', 'YOP_SEOGI'),
    ];

    const alignedChips = buildTimelineChips(preds, 'arm', 'smoothed', {
      compensateDelay: true,
      smoothingExtraDelayFrames: 4,
    });
    expect(alignedChips.map((c) => c.label)).toEqual([
      'NARANHI_SEOGI',
      LOW_CONFIDENCE_LABEL,
      'YOP_SEOGI',
    ]);
    // Window [0..63] shifted by halfWindow(31) + extra(4) = 35 -> starts around frame 28 (not 63)
    expect(alignedChips[0].startFrame).toBeLessThan(35);
    // Adjacent chips strictly non-overlapping
    for (let i = 1; i < alignedChips.length; i++) {
      expect(alignedChips[i].startFrame).toBeGreaterThan(alignedChips[i - 1].endFrame);
    }

    // Playhead at frame 28 (~933ms) already sees NARANHI_SEOGI when delay compensation is on
    const at28 = findPredictionAtTime(preds, 28 * 33.333, {
      compensateDelay: true,
      smoothingExtraDelayFrames: 4,
    });
    expect(at28?.heads?.arm.smoothed.label).toBe('NARANHI_SEOGI');
  });
});
