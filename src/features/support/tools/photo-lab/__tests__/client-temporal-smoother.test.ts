import { describe, expect, it } from 'vitest';
import { recomputeSingleHeadSequence } from '../inference/client-temporal-smoother';
import { DEFAULT_HEAD_SMOOTHING_CONFIG, LOW_CONFIDENCE_LABEL } from '../inference/types';

const KICK_CLASSES = ['NONE', 'AP_CHAGI', 'DOLLYO_CHAGI', 'YOP_CHAGI'] as const;

// Exact golden sequence exported by Backend Python `TemporalPredictionSmoother`
const SEQ_PROBS: number[][] = [
  [0.05, 0.85, 0.05, 0.05],
  [0.1, 0.7, 0.15, 0.05],
  [0.25, 0.3, 0.25, 0.2],
  [0.28, 0.24, 0.26, 0.22],
  [0.3, 0.2, 0.28, 0.22],
  [0.3, 0.2, 0.28, 0.22],
  [0.05, 0.1, 0.8, 0.05],
  [0.05, 0.1, 0.8, 0.05],
  [0.85, 0.05, 0.05, 0.05],
  [0.85, 0.05, 0.05, 0.05],
];

const EXPECTED_PYTHON_SMOOTHED = [
  { class_id: 1, label: 'AP_CHAGI', confidence: 0.85, is_low_confidence: false, is_stale: false },
  { class_id: 1, label: 'AP_CHAGI', confidence: 0.76, is_low_confidence: false, is_stale: false },
  { class_id: 1, label: 'AP_CHAGI', confidence: 0.484, is_low_confidence: false, is_stale: false },
  { class_id: 1, label: 'AP_CHAGI', confidence: 0.3376, is_low_confidence: false, is_stale: true },
  { class_id: 1, label: 'AP_CHAGI', confidence: 0.25504, is_low_confidence: false, is_stale: true },
  { class_id: null, label: LOW_CONFIDENCE_LABEL, confidence: 0.290528, is_low_confidence: true, is_stale: false },
  { class_id: 2, label: 'DOLLYO_CHAGI', confidence: 0.58903, is_low_confidence: false, is_stale: false },
  { class_id: 2, label: 'DOLLYO_CHAGI', confidence: 0.715612, is_low_confidence: false, is_stale: false },
  { class_id: 2, label: 'DOLLYO_CHAGI', confidence: 0.316245, is_low_confidence: false, is_stale: false },
  { class_id: 0, label: 'NONE', confidence: 0.728158, is_low_confidence: false, is_stale: false },
];

describe('client-temporal-smoother BE↔FE parity', () => {
  it('matches Python TemporalPredictionSmoother output on golden sequence within 1e-5', () => {
    const actual = recomputeSingleHeadSequence(
      KICK_CLASSES,
      SEQ_PROBS,
      DEFAULT_HEAD_SMOOTHING_CONFIG,
    );

    expect(actual).toHaveLength(EXPECTED_PYTHON_SMOOTHED.length);
    for (let i = 0; i < actual.length; i++) {
      expect(actual[i].class_id).toBe(EXPECTED_PYTHON_SMOOTHED[i].class_id);
      expect(actual[i].label).toBe(EXPECTED_PYTHON_SMOOTHED[i].label);
      expect(actual[i].is_low_confidence).toBe(EXPECTED_PYTHON_SMOOTHED[i].is_low_confidence);
      expect(actual[i].is_stale).toBe(EXPECTED_PYTHON_SMOOTHED[i].is_stale);
      expect(Math.abs(actual[i].confidence - EXPECTED_PYTHON_SMOOTHED[i].confidence)).toBeLessThan(1e-5);
    }
  });
});
