import { describe, expect, it } from 'vitest';
import type { Deduction } from './deductions';
import { applyReview, reviewable, reviewId } from './review';
import type { ScoreReport } from './scoring';

const fault = (id: string, t: number, status: 'deducted' | 'pending'): Deduction =>
  ({ id, t, t1: t, kind: 'wrongMove', points: 0.3, status, issues: [{ key: 'd03_05', value: 1, ideal: [0, 0], unit: '' }] });
const report = {
  total: 7.7, accuracy: 3.7, presentation: { speedPower: 1.5, rhythmTempo: 1.5, energy: 1, total: 4 }, topFaults: [],
  detail: { deductions: [fault('a', 1, 'deducted')], pending: [fault('b', 2, 'pending')] },
} as unknown as ScoreReport;

describe('review', () => {
  it('lists suggestions and charged major faults', () => {
    expect(reviewable(report).map(reviewId)).toEqual(['a', 'b']);
  });
  it('changes the score with a decision and leaves the report as scored', () => {
    expect(applyReview(report, {})).toBe(report);
    expect(applyReview(report, { b: 'charge' })).toMatchObject({ accuracy: 3.4, total: 7.4, detail: { pending: [] } });
    expect(applyReview(report, { a: 'skip' })).toMatchObject({ accuracy: 4, total: 8 });
    expect(report.detail!.deductions).toHaveLength(1);
  });
});
