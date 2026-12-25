import type { PoseSample } from '../core/scoring';
import { NUM_LANDMARKS, STRIDE } from '../core/types';
import {
  FRAME_STATUSES,
  type ConfidenceTier,
  type FrameBreakdown,
  type FrameStatus,
  type GapCause,
  type GapDetail,
  type GapImpact,
} from './integrity';

export const DEFAULT_GAP_THRESHOLD_SEC = 0.25;
export const MIN_WARMUP_FRAMES = 25;
export const DEFAULT_MIN_VISIBILITY = 0.5;

const RECOVERABLE_STATUSES: readonly FrameStatus[] = [
  'persisted_unverified',
  'decoded_pending',
  'inference_failed',
];

const SOURCE_ABSENT_STATUSES: ReadonlySet<FrameStatus> = new Set<FrameStatus>([
  'camera_undelivered',
  'capture_dropped',
  'encode_dropped',
  'persist_failed',
]);

export interface FrameManifestEntry {
  /** Monotonic frame sequence number. */
  seq: number;
  /** Presentation timestamp in microseconds. */
  ptsUs: number;
  /** Current 10-state lifecycle status. */
  status: FrameStatus;
  /** True when this frame is an IDR / sync keyframe in the recorded bitstream. */
  keyFrame?: boolean;
  /** Optional byte offset inside the persisted media file. */
  offset?: number;
  /** Optional encoded byte length. */
  byteLength?: number;
  /** Optional diagnostic error message (e.g. for inference_failed / persist_failed). */
  error?: string;
  /** Number of retry attempts performed on this frame. */
  retries?: number;
}

export interface FrameManifestJSON {
  version: 1;
  duplicateOrOoo: number;
  entries: FrameManifestEntry[];
}

export type ReconcilePoseSample = PoseSample & {
  /**
   * Synthetic/interpolated samples MUST be flagged and are never counted as real camera frames
   * when auditing gaps or computing official coverage.
   */
  interpolated?: boolean;
};

export type ReprocessFromKeyframeFn = (
  startSeq: number,
  warmupFrames: number,
) => Promise<readonly ReconcilePoseSample[]>;

export interface ReconcileFramesOptions {
  manifest: FrameManifest;
  samples: readonly ReconcilePoseSample[];
  reprocessFromKeyframe?: ReprocessFromKeyframeFn;
  gapThresholdSec?: number;
  totalDurationSec?: number;
  warmupFrames?: number;
  minVisibility?: number;
}

export interface ReconcileResult {
  /** Merged, strictly monotonic samples (real frames ordered by seq & timestamp). */
  samples: ReconcilePoseSample[];
  /** 10-state breakdown after reconciliation. */
  frameBreakdown: FrameBreakdown;
  /** All temporal gaps exceeding `gapThresholdSec`, classified into 5 root causes. */
  gaps: GapDetail[];
  /** Overall impact of gaps on scoring validity. */
  gapImpact: GapImpact;
  /** Score confidence tier (`high`, `medium`, or `low`). */
  confidenceTier: ConfidenceTier;
  /** False when unrecoverable structural loss or unresolved pending frames block official scoring. */
  officialScoreEligible: boolean;
  /** Gap threshold used during audit (seconds). */
  gapThresholdSec: number;
  /** Number of frames recovered via `reprocessFromKeyframe`. */
  recoveredCount: number;
  /** Number of reprocess invocations executed. */
  reprocessAttempts: number;
  /** Warnings emitted during reconciliation (e.g. reprocess errors or non-monotonic samples). */
  warnings: string[];
}

/**
 * Tracks every frame across the 10-state PA1 + PA7 lifecycle from capture/persistence
 * through decode and stateful pose inference.
 */
export class FrameManifest {
  private readonly bySeq = new Map<number, FrameManifestEntry>();
  private lastRecordedPtsUs = -Infinity;
  private duplicateOrOooCount = 0;

  get size(): number {
    return this.bySeq.size;
  }

  get duplicateOrOoo(): number {
    return this.duplicateOrOooCount;
  }

  /**
   * Record a frame entry into the manifest.
   * Rejects duplicate `seq` or non-monotonic `ptsUs` when appending new sequential frames,
   * counting them in `duplicateOrOoo` without corrupting existing records.
   */
  record(entry: FrameManifestEntry): boolean {
    if (this.bySeq.has(entry.seq)) {
      this.duplicateOrOooCount += 1;
      return false;
    }
    if (!Number.isFinite(entry.ptsUs) || entry.ptsUs <= this.lastRecordedPtsUs) {
      // Check whether this is an out-of-order/duplicate timestamp relative to recorded sequence
      const existing = this.entries();
      const prev = existing.filter((e) => e.seq < entry.seq).pop();
      const next = existing.find((e) => e.seq > entry.seq);
      const invalidOrder =
        !Number.isFinite(entry.ptsUs) ||
        (prev !== undefined && entry.ptsUs <= prev.ptsUs) ||
        (next !== undefined && entry.ptsUs >= next.ptsUs);
      if (invalidOrder) {
        this.duplicateOrOooCount += 1;
        return false;
      }
    }
    if (entry.ptsUs > this.lastRecordedPtsUs) {
      this.lastRecordedPtsUs = entry.ptsUs;
    }
    this.bySeq.set(entry.seq, { ...entry });
    return true;
  }

  /** Update the lifecycle status of an existing frame by `seq`. */
  markStatus(
    seq: number,
    status: FrameStatus,
    detail?: { error?: string; incrementRetry?: boolean },
  ): boolean {
    const existing = this.bySeq.get(seq);
    if (!existing) return false;
    existing.status = status;
    if (detail?.error !== undefined) {
      existing.error = detail.error;
    } else if (status === 'valid_pose') {
      delete existing.error;
    }
    if (detail?.incrementRetry) {
      existing.retries = (existing.retries ?? 0) + 1;
    }
    return true;
  }

  /** Return all manifest entries matching one or more statuses, sorted by `seq` ascending. */
  findByStatus(statuses: FrameStatus | readonly FrameStatus[]): FrameManifestEntry[] {
    const wanted = new Set<FrameStatus>(Array.isArray(statuses) ? statuses : [statuses]);
    return this.entries().filter((e) => wanted.has(e.status));
  }

  /**
   * Find the nearest preceding keyframe `seq` that provides at least `warmupFrames` frames
   * of stateful warm-up before `targetSeq`. Falls back to the earliest frame when no
   * keyframe sits far enough ahead of `targetSeq`.
   */
  findPrecedingKeyframe(targetSeq: number, warmupFrames = MIN_WARMUP_FRAMES): number {
    const sorted = this.entries();
    if (sorted.length === 0) return 0;

    const effectiveWarmup = Math.max(0, Math.floor(warmupFrames));
    let targetIdx = sorted.findIndex((e) => e.seq >= targetSeq);
    if (targetIdx === -1) targetIdx = sorted.length - 1;

    const desiredIdx = Math.max(0, targetIdx - effectiveWarmup);
    for (let i = desiredIdx; i >= 0; i--) {
      if (sorted[i].keyFrame) {
        return sorted[i].seq;
      }
    }
    // No keyframe at or before desiredIdx: restart from the beginning of the recording
    // so the stateful MediaPipe VIDEO graph gets maximum available warm-up.
    return sorted[0].seq;
  }

  /** Count frames across all 10 lifecycle states. */
  countByStatus(): FrameBreakdown {
    const counts = {} as FrameBreakdown;
    for (const status of FRAME_STATUSES) {
      counts[status] = 0;
    }
    for (const entry of this.bySeq.values()) {
      counts[entry.status] += 1;
    }
    return counts;
  }

  /** Return a shallow-copied array of all entries sorted by `seq` ascending. */
  entries(): FrameManifestEntry[] {
    return Array.from(this.bySeq.values())
      .sort((a, b) => a.seq - b.seq)
      .map((e) => ({ ...e }));
  }

  toJSON(): FrameManifestJSON {
    return {
      version: 1,
      duplicateOrOoo: this.duplicateOrOooCount,
      entries: this.entries(),
    };
  }

  static fromJSON(data: FrameManifestJSON | string): FrameManifest {
    const parsed: FrameManifestJSON = typeof data === 'string' ? JSON.parse(data) : data;
    const manifest = new FrameManifest();
    if (parsed && Array.isArray(parsed.entries)) {
      const sorted = [...parsed.entries].sort((a, b) => a.seq - b.seq);
      for (const entry of sorted) {
        manifest.bySeq.set(entry.seq, { ...entry });
        if (Number.isFinite(entry.ptsUs) && entry.ptsUs > manifest.lastRecordedPtsUs) {
          manifest.lastRecordedPtsUs = entry.ptsUs;
        }
      }
    }
    if (parsed && typeof parsed.duplicateOrOoo === 'number' && parsed.duplicateOrOoo >= 0) {
      manifest.duplicateOrOooCount = parsed.duplicateOrOoo;
    }
    return manifest;
  }
}

function computeMeanVisibility(world: readonly number[]): number {
  if (world.length < NUM_LANDMARKS * STRIDE) return 0;
  let sum = 0;
  for (let i = 0; i < NUM_LANDMARKS; i++) {
    sum += world[i * STRIDE + 3];
  }
  return sum / NUM_LANDMARKS;
}

function isRealValidSample(sample: ReconcilePoseSample, minVisibility: number): boolean {
  if (sample.interpolated) return false;
  if (!Array.isArray(sample.world) || sample.world.length < NUM_LANDMARKS * STRIDE) return false;
  return computeMeanVisibility(sample.world) >= minVisibility;
}

/**
 * Merge existing and recovered samples by `seq` while enforcing strictly increasing timestamps.
 * Never promotes interpolated samples over real camera frames.
 */
function mergeSamplesMonotonic(
  existing: readonly ReconcilePoseSample[],
  recovered: readonly ReconcilePoseSample[],
  warnings: string[],
): ReconcilePoseSample[] {
  const bySeq = new Map<number, ReconcilePoseSample>();
  for (const s of existing) {
    bySeq.set(s.seq, s);
  }
  for (const s of recovered) {
    const prev = bySeq.get(s.seq);
    // Do not let an interpolated sample overwrite a real sample
    if (prev && !prev.interpolated && s.interpolated) continue;
    bySeq.set(s.seq, s);
  }

  const sorted = Array.from(bySeq.values()).sort((a, b) => a.seq - b.seq);
  const monotonic: ReconcilePoseSample[] = [];
  let lastT = -Infinity;
  for (const s of sorted) {
    if (!Number.isFinite(s.t) || s.t <= lastT) {
      warnings.push(`Dropped non-monotonic sample seq=${s.seq} (t=${s.t} <= ${lastT})`);
      continue;
    }
    lastT = s.t;
    monotonic.push(s);
  }
  return monotonic;
}

function classifyGapCause(
  entriesInGap: readonly FrameManifestEntry[],
  hasLowVisSampleInGap: boolean,
): { cause: GapCause; recoverable: boolean; reason: string } {
  if (entriesInGap.length === 0) {
    if (hasLowVisSampleInGap) {
      return {
        cause: 'invalid_landmarks',
        recoverable: false,
        reason: 'Landmarks below minimum visibility threshold during gap window',
      };
    }
    return {
      cause: 'absent_in_source',
      recoverable: false,
      reason: 'No frames recorded or delivered by source during gap window',
    };
  }

  // Priority 1: Pipeline-recoverable causes (must never be silently ignored)
  if (entriesInGap.some((e) => e.status === 'persisted_unverified' || e.status === 'decoded_pending')) {
    return {
      cause: 'recorded_not_analyzed',
      recoverable: true,
      reason: 'Persisted frames were not decoded or analyzed yet',
    };
  }
  if (entriesInGap.some((e) => e.status === 'inference_failed')) {
    return {
      cause: 'inference_failed',
      recoverable: true,
      reason: 'Pose inference failed for frames in this window',
    };
  }

  // Priority 2: Unrecoverable causes — pick dominant cause across the gap
  let absentCount = 0;
  let occlusionCount = 0;
  let lowVisCount = 0;

  for (const e of entriesInGap) {
    if (SOURCE_ABSENT_STATUSES.has(e.status)) absentCount += 1;
    else if (e.status === 'inferred_no_pose') occlusionCount += 1;
    else if (e.status === 'low_visibility_invalid') lowVisCount += 1;
  }

  if (absentCount >= occlusionCount && absentCount >= lowVisCount && absentCount > 0) {
    return {
      cause: 'absent_in_source',
      recoverable: false,
      reason: 'Frames were dropped before persistence (camera/capture/encode/storage)',
    };
  }
  if (occlusionCount >= lowVisCount && occlusionCount > 0) {
    return {
      cause: 'occlusion_or_person_lost',
      recoverable: false,
      reason: 'Person occluded or out of frame during inference',
    };
  }
  if (lowVisCount > 0 || hasLowVisSampleInGap) {
    return {
      cause: 'invalid_landmarks',
      recoverable: false,
      reason: 'Detected pose landmarks had low visibility or invalid geometry',
    };
  }

  return {
    cause: 'absent_in_source',
    recoverable: false,
    reason: 'Temporal discontinuity with no valid pose observations',
  };
}

function classifyImpact(
  gaps: readonly GapDetail[],
  totalDurationSec: number,
  validSampleCount: number,
  unresolvedRecoverableCount: number,
): { gapImpact: GapImpact; confidenceTier: ConfidenceTier; officialScoreEligible: boolean } {
  if (gaps.length === 0 && unresolvedRecoverableCount === 0 && validSampleCount > 0) {
    return { gapImpact: 'none', confidenceTier: 'high', officialScoreEligible: true };
  }

  const totalGapSec = gaps.reduce((sum, g) => sum + g.durationSec, 0);
  const maxGapSec = gaps.reduce((max, g) => Math.max(max, g.durationSec), 0);
  const lostFraction = totalDurationSec > 0 ? totalGapSec / totalDurationSec : gaps.length > 0 ? 1 : 0;
  const validCoverage = Math.max(0, 1 - lostFraction);

  if (validSampleCount === 0 || maxGapSec > 1.5 || lostFraction > 0.1 || validCoverage < 0.85) {
    return {
      gapImpact: 'invalid_run',
      confidenceTier: 'low',
      officialScoreEligible: false,
    };
  }

  if (gaps.length <= 2 && lostFraction < 0.03 && unresolvedRecoverableCount === 0) {
    return {
      gapImpact: 'minor_localized',
      confidenceTier: 'medium',
      officialScoreEligible: true,
    };
  }

  return {
    gapImpact: 'degraded',
    confidenceTier: 'low',
    officialScoreEligible: unresolvedRecoverableCount === 0,
  };
}

/**
 * Reconcile persisted/decoded/inferred frames against `FrameManifest`:
 * 1. Detect recoverable frames (`persisted_unverified`, `decoded_pending`, `inference_failed`) and
 *    invoke `reprocessFromKeyframe(startSeq, warmupFrames >= 25)` when supplied.
 * 2. Merge recovered samples by `seq` without violating strictly monotonic timestamps.
 * 3. Audit all temporal gaps > `gapThresholdSec` (never hiding gaps or treating interpolated frames
 *    as real camera frames), classify each into the 5 `GapCause` categories, and compute
 *    `GapImpact`, `ConfidenceTier`, and `officialScoreEligible`.
 */
export async function reconcileFrames(options: ReconcileFramesOptions): Promise<ReconcileResult> {
  const {
    manifest,
    reprocessFromKeyframe,
    gapThresholdSec = DEFAULT_GAP_THRESHOLD_SEC,
    minVisibility = DEFAULT_MIN_VISIBILITY,
  } = options;
  const warmupFrames = Math.max(MIN_WARMUP_FRAMES, Math.floor(options.warmupFrames ?? MIN_WARMUP_FRAMES));
  const warnings: string[] = [];

  let mergedSamples = mergeSamplesMonotonic(options.samples, [], warnings);
  let recoveredCount = 0;
  let reprocessAttempts = 0;

  // Step 1 & 2: Recover pending or failed frames via stateful reprocess from preceding keyframe
  if (reprocessFromKeyframe) {
    const recoverable = manifest.findByStatus(RECOVERABLE_STATUSES);
    if (recoverable.length > 0) {
      const recoverableSeqSet = new Set(recoverable.map((e) => e.seq));
      const startSeq = manifest.findPrecedingKeyframe(recoverable[0].seq, warmupFrames);
      reprocessAttempts += 1;
      try {
        const reprocessed = await reprocessFromKeyframe(startSeq, warmupFrames);
        const realReprocessed = reprocessed.filter((s) => !s.interpolated);

        for (const sample of realReprocessed) {
          const wasRecoverable = recoverableSeqSet.has(sample.seq);
          if (!Array.isArray(sample.world) || sample.world.length === 0) {
            manifest.markStatus(sample.seq, 'inferred_no_pose', { incrementRetry: wasRecoverable });
          } else if (computeMeanVisibility(sample.world) < minVisibility) {
            manifest.markStatus(sample.seq, 'low_visibility_invalid', { incrementRetry: wasRecoverable });
          } else {
            manifest.markStatus(sample.seq, 'valid_pose', { incrementRetry: wasRecoverable });
            if (wasRecoverable) recoveredCount += 1;
          }
        }

        mergedSamples = mergeSamplesMonotonic(mergedSamples, realReprocessed, warnings);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        warnings.push(`reprocessFromKeyframe(${startSeq}, ${warmupFrames}) failed: ${msg}`);
      }
    }
  }

  // Step 3: Gap Audit over real, valid pose samples only (interpolated frames never bridge gaps)
  const manifestEntries = manifest.entries();
  const realValidSamples = mergedSamples.filter((s) => isRealValidSample(s, minVisibility));
  const lowVisSamples = mergedSamples.filter(
    (s) => !s.interpolated && Array.isArray(s.world) && s.world.length >= NUM_LANDMARKS * STRIDE && computeMeanVisibility(s.world) < minVisibility,
  );

  // Determine effective duration
  let effectiveDurationSec = options.totalDurationSec ?? 0;
  if (effectiveDurationSec <= 0) {
    const firstPtsSec = manifestEntries.length > 0 ? manifestEntries[0].ptsUs / 1e6 : (mergedSamples[0]?.t ?? 0);
    const lastManifestSec = manifestEntries.length > 0 ? manifestEntries[manifestEntries.length - 1].ptsUs / 1e6 : 0;
    const lastSampleSec = mergedSamples.length > 0 ? mergedSamples[mergedSamples.length - 1].t : 0;
    effectiveDurationSec = Math.max(0, Math.max(lastManifestSec, lastSampleSec) - firstPtsSec);
  }

  const gaps: GapDetail[] = [];

  const pushGap = (startSec: number, endSec: number, fromSeq: number, toSeq: number) => {
    const durationSec = endSec - startSec;
    if (durationSec <= gapThresholdSec) return;

    const entriesInGap = manifestEntries.filter((e) => {
      const tSec = e.ptsUs / 1e6;
      const inTime = tSec > startSec && tSec < endSec;
      const atBoundary =
        (fromSeq === -1 && tSec <= startSec + 1e-6 && tSec >= startSec - 1e-6 && e.status !== 'valid_pose') ||
        (toSeq === -1 && tSec >= endSec - 1e-6 && tSec <= endSec + 1e-6 && e.status !== 'valid_pose');
      return (inTime || atBoundary) && e.status !== 'valid_pose';
    });

    const hasLowVis = lowVisSamples.some((s) => s.t > startSec && s.t < endSec);
    const { cause, recoverable, reason } = classifyGapCause(entriesInGap, hasLowVis);

    gaps.push({
      startSec,
      endSec,
      durationSec,
      fromSeq,
      toSeq,
      cause,
      recoverable,
      affectedSeqs: entriesInGap.map((e) => e.seq),
      reason,
    });
  };

  if (realValidSamples.length === 0) {
    if (effectiveDurationSec > gapThresholdSec) {
      const startSec = manifestEntries.length > 0 ? manifestEntries[0].ptsUs / 1e6 : 0;
      pushGap(startSec, startSec + effectiveDurationSec, -1, -1);
    }
  } else {
    const firstStartSec = manifestEntries.length > 0 ? manifestEntries[0].ptsUs / 1e6 : 0;
    if (realValidSamples[0].t - firstStartSec > gapThresholdSec) {
      pushGap(firstStartSec, realValidSamples[0].t, -1, realValidSamples[0].seq);
    }

    for (let i = 1; i < realValidSamples.length; i++) {
      const prev = realValidSamples[i - 1];
      const curr = realValidSamples[i];
      if (curr.t - prev.t > gapThresholdSec) {
        pushGap(prev.t, curr.t, prev.seq, curr.seq);
      }
    }

    const lastValid = realValidSamples[realValidSamples.length - 1];
    const manifestEndSec = manifestEntries.length > 0 ? manifestEntries[manifestEntries.length - 1].ptsUs / 1e6 : 0;
    const expectedEndSec = Math.max(manifestEndSec, firstStartSec + effectiveDurationSec);
    if (expectedEndSec - lastValid.t > gapThresholdSec) {
      pushGap(lastValid.t, expectedEndSec, lastValid.seq, -1);
    }
  }

  const frameBreakdown = manifest.countByStatus();
  const unresolvedRecoverableCount =
    frameBreakdown.persisted_unverified +
    frameBreakdown.decoded_pending +
    frameBreakdown.inference_failed;

  const { gapImpact, confidenceTier, officialScoreEligible } = classifyImpact(
    gaps,
    effectiveDurationSec,
    realValidSamples.length,
    unresolvedRecoverableCount,
  );

  return {
    samples: mergedSamples,
    frameBreakdown,
    gaps,
    gapImpact,
    confidenceTier,
    officialScoreEligible,
    gapThresholdSec,
    recoveredCount,
    reprocessAttempts,
    warnings,
  };
}
