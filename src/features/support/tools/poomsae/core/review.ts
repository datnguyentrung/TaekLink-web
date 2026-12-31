// A person's decisions on the faults of a report: charge a suggested one, or set aside a charged one.
import { totalPoints } from './deductions';
import type { Deduction } from './deductions';
import { accuracyScore } from './presentation';
import { summariseFaults } from './scoring';
import type { ScoreReport } from './scoring';

export type Decision = 'charge' | 'skip';
export type Decisions = Readonly<Record<string, Decision>>;

export const reviewId = (d: Deduction): string => d.id ?? `${d.issues[0]?.key}@${d.t.toFixed(2)}`;

/** Faults a person can rule on: every suggestion, and every charged 0.3 fault. */
export const reviewable = (report: ScoreReport): Deduction[] =>
  [...(report.detail?.pending ?? []), ...(report.detail?.deductions ?? []).filter((d) => d.points > 0.2)].sort((a, b) => a.t - b.t);

export const isCharged = (d: Deduction, decisions: Decisions): boolean =>
  decisions[reviewId(d)] ? decisions[reviewId(d)] === 'charge' : d.status !== 'pending';

/** The report as it reads after the decisions. `report` itself is left as scored, so a decision can be undone. */
export function applyReview(report: ScoreReport, decisions: Decisions): ScoreReport {
  const detail = report.detail;
  if (!detail || !Object.keys(decisions).length) return report;
  const deductions = [...detail.deductions, ...(detail.pending ?? [])].filter((d) => isCharged(d, decisions)).sort((a, b) => a.t - b.t);
  const accuracy = accuracyScore(totalPoints(deductions));
  return {
    ...report,
    accuracy,
    total: Math.round((accuracy + report.presentation.total) * 10 + 1e-9) / 10,
    topFaults: summariseFaults(deductions),
    detail: { ...detail, accuracy, deductions, ...(detail.pending ? { pending: detail.pending.filter((d) => !decisions[reviewId(d)]) } : {}) },
  };
}
