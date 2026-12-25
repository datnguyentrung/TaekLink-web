import type { QueueMetrics } from './frame-queue';

/**
 * 10-state frame lifecycle for PA1 + PA7 Frame Reconciliation.
 * Every frame observed or persisted must resolve to one of these states.
 */
export const FRAME_STATUSES = [
  'camera_undelivered',
  'capture_dropped',
  'encode_dropped',
  'persist_failed',
  'persisted_unverified',
  'decoded_pending',
  'inference_failed',
  'inferred_no_pose',
  'low_visibility_invalid',
  'valid_pose',
] as const;

export type FrameStatus = (typeof FRAME_STATUSES)[number];

/** 5-way root cause classification for temporal gaps exceeding `gapThresholdSec`. */
export type GapCause =
  | 'recorded_not_analyzed'
  | 'inference_failed'
  | 'invalid_landmarks'
  | 'occlusion_or_person_lost'
  | 'absent_in_source';

export type GapImpact = 'none' | 'minor_localized' | 'degraded' | 'invalid_run';

export type ConfidenceTier = 'high' | 'medium' | 'low';

export type FrameBreakdown = Record<FrameStatus, number>;

export interface GapDetail {
  /** Gap start timestamp in seconds. */
  startSec: number;
  /** Gap end timestamp in seconds. */
  endSec: number;
  /** Duration of the gap in seconds (`endSec - startSec`). */
  durationSec: number;
  /** Sequence number immediately before the gap (`-1` if leading gap). */
  fromSeq: number;
  /** Sequence number immediately after the gap (`-1` if trailing gap). */
  toSeq: number;
  /** 5-way root cause classification. */
  cause: GapCause;
  /** True if the gap can be recovered by decoding/inferring persisted frames. */
  recoverable: boolean;
  /** Manifest sequence numbers falling inside the gap window, if known. */
  affectedSeqs: number[];
  /** Optional diagnostic description. */
  reason?: string;
}

export interface IntegrityReport {
  /** True only when no frame was lost, refused or duplicated into processing, and all accepted frames were processed. */
  intact: boolean;
  /** Frames lost to overflow, failure or source drops. */
  lost: number;
  problems: string[];
  metrics: QueueMetrics;
  /** Phase 3: 10-state frame lifecycle counts from FrameManifest. */
  frameBreakdown?: FrameBreakdown;
  /** Phase 3: Detected temporal gaps exceeding `gapThresholdSec`. */
  gaps?: GapDetail[];
  /** Phase 3: Overall impact classification of detected gaps. */
  gapImpact?: GapImpact;
  /** Phase 3: Confidence tier derived from reconciliation & gap audit. */
  confidenceTier?: ConfidenceTier;
  /** Phase 3: Whether the run passes the quality gate for an official score. */
  officialScoreEligible?: boolean;
  /** Phase 3: Threshold in seconds used when auditing temporal gaps. */
  gapThresholdSec?: number;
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
