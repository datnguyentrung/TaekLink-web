import type { QueueMetrics } from './frame-queue';

export interface IntegrityReport {
  /** True only when no frame was lost, refused or duplicated into processing, and all accepted frames were processed. */
  intact: boolean;
  /** Frames lost to overflow, failure or source drops. */
  lost: number;
  problems: string[];
  metrics: QueueMetrics;
}

/**
 * Reconcile queue counters after a session has been drained. Pure and independent of the UI so tests and the
 * browser harness can both assert on it.
 *   captured = accepted + duplicates + outOfOrder + overflowRejected
 *   accepted = processed + failed            (after drain)
 */
export function checkIntegrity(m: QueueMetrics, resultSeqs: readonly number[], opts: { expectedFrames?: number } = {}): IntegrityReport {
  const problems: string[] = [];
  const offered = m.accepted + m.duplicates + m.outOfOrder + m.overflowRejected;
  if (offered !== m.captured) problems.push(`captured(${m.captured}) != accepted+rejected(${offered})`);
  if (m.backlog !== 0) problems.push(`backlog not drained: ${m.backlog}`);
  if (m.accepted !== m.processed + m.failed) {
    problems.push(`accepted(${m.accepted}) != processed(${m.processed}) + failed(${m.failed})`);
  }
  for (let i = 1; i < resultSeqs.length; i++) {
    if (resultSeqs[i] !== resultSeqs[i - 1] + 1) {
      problems.push(`seq gap or reorder at index ${i}: ${resultSeqs[i - 1]} -> ${resultSeqs[i]}`);
      break;
    }
  }
  if (new Set(resultSeqs).size !== resultSeqs.length) problems.push('duplicate seq in results');
  if (opts.expectedFrames !== undefined && m.processed !== opts.expectedFrames) {
    problems.push(`processed(${m.processed}) != expected(${opts.expectedFrames})`);
  }
  const lost = m.overflowRejected + m.failed + m.sourceDropped;
  if (m.overflowRejected) problems.push(`${m.overflowRejected} frame(s) refused: backlog cap reached`);
  if (m.failed) problems.push(`${m.failed} frame(s) failed in processing`);
  if (m.sourceDropped) problems.push(`${m.sourceDropped} frame(s) never delivered by the source`);
  return { intact: problems.length === 0 && m.duplicates === 0 && m.outOfOrder === 0, lost, problems, metrics: m };
}
