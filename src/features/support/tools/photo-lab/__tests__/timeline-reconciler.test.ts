import { describe, expect, it } from 'vitest';
import {
  findPredictionAtFrame,
  formatTechnique,
  upsertEvent,
} from '../inference/timeline-reconciler';
import type { ActionEvent, FramePrediction } from '../inference/types';

const event = (group: string, start: number, end: number): ActionEvent => ({
  group,
  label: 'AP_KUBI',
  side: 'LEFT',
  start_frame: start,
  end_frame: end,
  confidence: 0.9,
});

describe('timeline-reconciler', () => {
  it('replaces event.start with its event.end and keeps groups apart', () => {
    let events = upsertEvent([], event('stance', 10, 15));
    events = upsertEvent(events, event('arm', 10, 15));
    events = upsertEvent(events, event('stance', 2, 7));
    events = upsertEvent(events, event('stance', 10, 40));

    expect(events.map((e) => [e.group, e.start_frame, e.end_frame])).toEqual([
      ['stance', 2, 7],
      ['arm', 10, 15],
      ['stance', 10, 40],
    ]);
  });

  it('returns only the prediction of the requested frame', () => {
    const predictions: FramePrediction[] = [0, 1, 2, 3].map((i) => ({
      frame_index: i,
      timestamp_ms: i * 33.333,
      heads: {},
    }));

    expect(findPredictionAtFrame(predictions, 2)?.frame_index).toBe(2);
    // Các frame cuối chưa có kết quả vì model trả trễ.
    expect(findPredictionAtFrame(predictions, 4)).toBeNull();
  });

  it('shows the side only when there is one', () => {
    expect(formatTechnique('AP_KUBI', 'LEFT')).toBe('AP_KUBI · Trái');
    expect(formatTechnique('MOA_SEOGI', 'NONE')).toBe('MOA_SEOGI');
  });
});
