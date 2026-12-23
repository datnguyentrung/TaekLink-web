import type { ScoreReport } from '../core/scoring';

export interface ScorePart {
  label: string;
  value: number;
  max: number;
}

/** The four judged components, in the order of the 10-point bar (accuracy 4 + presentation 3 × 2). */
export function scoreParts(report: ScoreReport): ScorePart[] {
  return [
    { label: 'Kỹ thuật', value: report.accuracy, max: 4 },
    { label: 'Tốc độ & lực', value: report.presentation.speedPower, max: 2 },
    { label: 'Nhịp điệu', value: report.presentation.rhythmTempo, max: 2 },
    { label: 'Thần thái', value: report.presentation.energy, max: 2 },
  ];
}
