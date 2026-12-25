/**
 * Pure benchmark metric calculators and fault-injection helpers for Poomsae Phase 0+.
 * Shared between Vitest unit/regression suites and Playwright E2E benchmarks.
 */

import { jointAngle, trunkLean } from '../core/geometry';
import type { PoseSample, ScoreReport } from '../core/scoring';
import { LM, NUM_LANDMARKS, STRIDE } from '../core/types';
import type { Vec3 } from '../core/types';
import { computePercentile } from './telemetry';
import type { TelemetrySnapshot } from './telemetry';

export interface FrameMatchOptions {
  /** Minimum landmark visibility required on both reference and candidate (default: 0.5). */
  minVisibility?: number;
  /** Maximum timestamp delta (seconds) when matching by nearest time (default: 0.02s). */
  maxTimeDeltaSec?: number;
}

export interface PoseLandmarkErrorResult {
  /** Mean Per-Joint Position Error in centimeters (world landmarks are in meters). */
  mpjpeCm: number;
  maxErrorCm: number;
  p95ErrorCm: number;
  matchedFrames: number;
  evaluatedJoints: number;
}

export interface JointAngleMaeResult {
  overallMaeDeg: number;
  perJointMaeDeg: {
    elbowL: number;
    elbowR: number;
    kneeL: number;
    kneeR: number;
    trunkLean: number;
  };
  matchedFrames: number;
}

export type ScoreReportComparable = Pick<
  ScoreReport,
  'total' | 'accuracy' | 'presentation' | 'techniqueCount'
>;

export interface ScoringDeviationResult {
  deltaTotal: number;
  signedDeltaTotal: number;
  deltaAccuracy: number;
  deltaPresentation: number;
  deltaSpeedPower: number;
  deltaRhythmTempo: number;
  deltaEnergy: number;
  deltaTechniqueCount: number;
  /** Target threshold per research plan: |ΔTotal| <= 0.1. */
  withinThreshold: boolean;
}

export interface ArtificialGapOptions {
  /** Start timestamp of the injected gap in seconds. */
  startSec: number;
  /** Duration of the injected gap in seconds (e.g. 0.15, 0.25, 0.35, 0.50). */
  durationSec: number;
  /**
   * 'drop' removes frames inside [startSec, startSec + durationSec).
   * 'zero-visibility' keeps frames but zeroes landmark visibility in `world` (occlusion simulation).
   */
  mode?: 'drop' | 'zero-visibility';
}

export interface ArtificialGapResult<T extends { t: number }> {
  samples: T[];
  affectedCount: number;
  windowStartSec: number;
  windowEndSec: number;
  /** Observed gap between the last kept sample before and first kept sample after the window (drop mode). */
  actualGapSec: number;
}

export interface BenchmarkReportEntry {
  label: string;
  telemetry: TelemetrySnapshot;
  poseError?: PoseLandmarkErrorResult;
  jointAngleMae?: JointAngleMaeResult;
  scoringDeviation?: ScoringDeviationResult;
}

function matchSamplePairs(
  reference: readonly PoseSample[],
  candidate: readonly PoseSample[],
  maxTimeDeltaSec: number,
): Array<[PoseSample, PoseSample]> {
  if (reference.length === 0 || candidate.length === 0) return [];

  const candBySeq = new Map<number, PoseSample>();
  for (const c of candidate) {
    candBySeq.set(c.seq, c);
  }

  const pairs: Array<[PoseSample, PoseSample]> = [];
  for (const ref of reference) {
    const exact = candBySeq.get(ref.seq);
    if (exact && Math.abs(exact.t - ref.t) <= maxTimeDeltaSec) {
      pairs.push([ref, exact]);
      continue;
    }

    let best: PoseSample | null = null;
    let bestDt = maxTimeDeltaSec;
    for (const c of candidate) {
      const dt = Math.abs(c.t - ref.t);
      if (dt <= bestDt) {
        bestDt = dt;
        best = c;
      }
    }
    if (best) {
      pairs.push([ref, best]);
    }
  }
  return pairs;
}

function readWorldPoint(world: readonly number[], index: number): { pt: Vec3; vis: number } {
  const base = index * STRIDE;
  return {
    pt: {
      x: world[base] ?? 0,
      y: -(world[base + 1] ?? 0), // y-up to match core/skeleton.ts and core/geometry.ts trunkLean
      z: -(world[base + 2] ?? 0),
    },
    vis: world[base + 3] ?? 1,
  };
}

function midPoint(a: Vec3, b: Vec3): Vec3 {
  return { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5, z: (a.z + b.z) * 0.5 };
}

/**
 * Metric #5: Pose Landmark Error (MPJPE) in centimeters compared against an uncompressed reference run.
 */
export function computePoseLandmarkErrorCm(
  reference: readonly PoseSample[],
  candidate: readonly PoseSample[],
  opts: FrameMatchOptions = {},
): PoseLandmarkErrorResult {
  const minVisibility = opts.minVisibility ?? 0.5;
  const maxTimeDeltaSec = opts.maxTimeDeltaSec ?? 0.02;
  const pairs = matchSamplePairs(reference, candidate, maxTimeDeltaSec);

  const errorsCm: number[] = [];
  let sumCm = 0;
  let maxErrorCm = 0;

  for (const [ref, cand] of pairs) {
    if (ref.world.length < NUM_LANDMARKS * STRIDE || cand.world.length < NUM_LANDMARKS * STRIDE) {
      continue;
    }
    for (let j = 0; j < NUM_LANDMARKS; j++) {
      const base = j * STRIDE;
      const refVis = ref.world[base + 3] ?? 1;
      const candVis = cand.world[base + 3] ?? 1;
      if (refVis < minVisibility || candVis < minVisibility) continue;

      const dx = cand.world[base] - ref.world[base];
      const dy = cand.world[base + 1] - ref.world[base + 1];
      const dz = cand.world[base + 2] - ref.world[base + 2];
      const distCm = Math.hypot(dx, dy, dz) * 100;
      errorsCm.push(distCm);
      sumCm += distCm;
      if (distCm > maxErrorCm) maxErrorCm = distCm;
    }
  }

  return {
    mpjpeCm: errorsCm.length > 0 ? sumCm / errorsCm.length : 0,
    maxErrorCm,
    p95ErrorCm: computePercentile(errorsCm, 95),
    matchedFrames: pairs.length,
    evaluatedJoints: errorsCm.length,
  };
}

/**
 * Metric #6: Joint Angle Error (MAE in degrees) across elbowL, elbowR, kneeL, kneeR, and trunkLean.
 */
export function computeJointAngleMaeDeg(
  reference: readonly PoseSample[],
  candidate: readonly PoseSample[],
  opts: FrameMatchOptions = {},
): JointAngleMaeResult {
  const minVisibility = opts.minVisibility ?? 0.5;
  const maxTimeDeltaSec = opts.maxTimeDeltaSec ?? 0.02;
  const pairs = matchSamplePairs(reference, candidate, maxTimeDeltaSec);

  const sums = { elbowL: 0, elbowR: 0, kneeL: 0, kneeR: 0, trunkLean: 0 };
  const counts = { elbowL: 0, elbowR: 0, kneeL: 0, kneeR: 0, trunkLean: 0 };

  const evalTriplet = (
    key: 'elbowL' | 'elbowR' | 'kneeL' | 'kneeR',
    refW: readonly number[],
    candW: readonly number[],
    aIdx: number,
    bIdx: number,
    cIdx: number,
  ) => {
    const ra = readWorldPoint(refW, aIdx);
    const rb = readWorldPoint(refW, bIdx);
    const rc = readWorldPoint(refW, cIdx);
    const ca = readWorldPoint(candW, aIdx);
    const cb = readWorldPoint(candW, bIdx);
    const cc = readWorldPoint(candW, cIdx);
    if (
      Math.min(ra.vis, rb.vis, rc.vis, ca.vis, cb.vis, cc.vis) < minVisibility
    ) {
      return;
    }
    const refDeg = jointAngle(ra.pt, rb.pt, rc.pt);
    const candDeg = jointAngle(ca.pt, cb.pt, cc.pt);
    sums[key] += Math.abs(candDeg - refDeg);
    counts[key] += 1;
  };

  for (const [ref, cand] of pairs) {
    if (ref.world.length < NUM_LANDMARKS * STRIDE || cand.world.length < NUM_LANDMARKS * STRIDE) {
      continue;
    }

    evalTriplet('elbowL', ref.world, cand.world, LM.shoulderL, LM.elbowL, LM.wristL);
    evalTriplet('elbowR', ref.world, cand.world, LM.shoulderR, LM.elbowR, LM.wristR);
    evalTriplet('kneeL', ref.world, cand.world, LM.hipL, LM.kneeL, LM.ankleL);
    evalTriplet('kneeR', ref.world, cand.world, LM.hipR, LM.kneeR, LM.ankleR);

    const rShL = readWorldPoint(ref.world, LM.shoulderL);
    const rShR = readWorldPoint(ref.world, LM.shoulderR);
    const rHpL = readWorldPoint(ref.world, LM.hipL);
    const rHpR = readWorldPoint(ref.world, LM.hipR);
    const cShL = readWorldPoint(cand.world, LM.shoulderL);
    const cShR = readWorldPoint(cand.world, LM.shoulderR);
    const cHpL = readWorldPoint(cand.world, LM.hipL);
    const cHpR = readWorldPoint(cand.world, LM.hipR);

    if (
      Math.min(rShL.vis, rShR.vis, rHpL.vis, rHpR.vis, cShL.vis, cShR.vis, cHpL.vis, cHpR.vis) >=
      minVisibility
    ) {
      const refLean = trunkLean(midPoint(rShL.pt, rShR.pt), midPoint(rHpL.pt, rHpR.pt));
      const candLean = trunkLean(midPoint(cShL.pt, cShR.pt), midPoint(cHpL.pt, cHpR.pt));
      sums.trunkLean += Math.abs(candLean - refLean);
      counts.trunkLean += 1;
    }
  }

  const perJointMaeDeg = {
    elbowL: counts.elbowL > 0 ? sums.elbowL / counts.elbowL : 0,
    elbowR: counts.elbowR > 0 ? sums.elbowR / counts.elbowR : 0,
    kneeL: counts.kneeL > 0 ? sums.kneeL / counts.kneeL : 0,
    kneeR: counts.kneeR > 0 ? sums.kneeR / counts.kneeR : 0,
    trunkLean: counts.trunkLean > 0 ? sums.trunkLean / counts.trunkLean : 0,
  };

  const totalSum = sums.elbowL + sums.elbowR + sums.kneeL + sums.kneeR + sums.trunkLean;
  const totalCount = counts.elbowL + counts.elbowR + counts.kneeL + counts.kneeR + counts.trunkLean;

  return {
    overallMaeDeg: totalCount > 0 ? totalSum / totalCount : 0,
    perJointMaeDeg,
    matchedFrames: pairs.length,
  };
}

/**
 * Metric #8: Poomsae Scoring Deviation against baseline.
 */
export function computeScoringDeviation(
  baseline: ScoreReportComparable,
  candidate: ScoreReportComparable,
): ScoringDeviationResult {
  const signedDeltaTotal = Number((candidate.total - baseline.total).toFixed(4));
  const deltaTotal = Math.abs(signedDeltaTotal);
  const deltaAccuracy = Math.abs(Number((candidate.accuracy - baseline.accuracy).toFixed(4)));
  const deltaPresentation = Math.abs(
    Number((candidate.presentation.total - baseline.presentation.total).toFixed(4)),
  );
  const deltaSpeedPower = Math.abs(
    Number((candidate.presentation.speedPower - baseline.presentation.speedPower).toFixed(4)),
  );
  const deltaRhythmTempo = Math.abs(
    Number((candidate.presentation.rhythmTempo - baseline.presentation.rhythmTempo).toFixed(4)),
  );
  const deltaEnergy = Math.abs(
    Number((candidate.presentation.energy - baseline.presentation.energy).toFixed(4)),
  );
  const deltaTechniqueCount = candidate.techniqueCount - baseline.techniqueCount;

  return {
    deltaTotal,
    signedDeltaTotal,
    deltaAccuracy,
    deltaPresentation,
    deltaSpeedPower,
    deltaRhythmTempo,
    deltaEnergy,
    deltaTechniqueCount,
    withinThreshold: deltaTotal <= 0.1 + 1e-9,
  };
}

/**
 * Fault-injection helper for Artificial Gap experiments (0.15s / 0.25s / 0.35s / 0.50s).
 */
export function injectArtificialGap<T extends { t: number; world?: number[] }>(
  samples: readonly T[],
  opts: ArtificialGapOptions,
): ArtificialGapResult<T> {
  const windowStartSec = opts.startSec;
  const windowEndSec = opts.startSec + Math.max(0, opts.durationSec);
  const mode = opts.mode ?? 'drop';

  if (mode === 'zero-visibility') {
    let affectedCount = 0;
    const out = samples.map((sample) => {
      if (sample.t >= windowStartSec && sample.t < windowEndSec) {
        affectedCount += 1;
        if (Array.isArray(sample.world)) {
          const nextWorld = [...sample.world];
          for (let i = STRIDE - 1; i < nextWorld.length; i += STRIDE) {
            nextWorld[i] = 0;
          }
          return { ...sample, world: nextWorld };
        }
      }
      return sample;
    });
    return {
      samples: out,
      affectedCount,
      windowStartSec,
      windowEndSec,
      actualGapSec: affectedCount > 0 ? windowEndSec - windowStartSec : 0,
    };
  }

  const out: T[] = [];
  let affectedCount = 0;
  let lastBefore: number | null = null;
  let firstAfter: number | null = null;

  for (const sample of samples) {
    if (sample.t >= windowStartSec && sample.t < windowEndSec) {
      affectedCount += 1;
      continue;
    }
    if (sample.t < windowStartSec) {
      lastBefore = sample.t;
    } else if (firstAfter === null && sample.t >= windowEndSec) {
      firstAfter = sample.t;
    }
    out.push(sample);
  }

  const actualGapSec =
    affectedCount > 0 && lastBefore !== null && firstAfter !== null
      ? Math.max(0, firstAfter - lastBefore)
      : 0;

  return {
    samples: out,
    affectedCount,
    windowStartSec,
    windowEndSec,
    actualGapSec,
  };
}

function fmtPct(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

function fmtNum(value: number | null | undefined, digits = 1, suffix = ''): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'n/a';
  return `${value.toFixed(digits)}${suffix}`;
}

/**
 * Format benchmark entries into a GitHub-Flavored Markdown report table.
 */
export function formatBenchmarkMarkdown(
  entries: readonly BenchmarkReportEntry[],
  opts: { title?: string } = {},
): string {
  const lines: string[] = [];
  if (opts.title) {
    lines.push(`## ${opts.title}`, '');
  }

  lines.push(
    '| Run | Coverage | Recon | Ovf / Drop | Latency P50/P95/P99 (ms) | Thermal Drift | Long Tasks | Post-Rec (s) | MPJPE (cm) | Angle MAE (deg) | ΔTotal |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  );

  for (const entry of entries) {
    const t = entry.telemetry;
    const lat = `${t.inferenceLatency.p50Ms.toFixed(1)} / ${t.inferenceLatency.p95Ms.toFixed(1)} / ${t.inferenceLatency.p99Ms.toFixed(1)}`;
    const drift =
      t.thermalDriftRatio !== null
        ? `${t.thermalDriftRatio.toFixed(2)}x${t.thermalDriftWarning ? ' (!)' : ''}`
        : 'n/a';
    const longTasks = `${t.longTasks.count} (${t.longTasks.totalMs.toFixed(0)}ms)`;
    const postRecSec =
      t.processingTimeAfterRecordingMs !== null ? t.processingTimeAfterRecordingMs / 1000 : null;
    const mpjpe = entry.poseError ? fmtNum(entry.poseError.mpjpeCm, 2) : 'n/a';
    const angleMae = entry.jointAngleMae ? fmtNum(entry.jointAngleMae.overallMaeDeg, 2) : 'n/a';
    const deltaTotal = entry.scoringDeviation ? fmtNum(entry.scoringDeviation.deltaTotal, 2) : 'n/a';

    lines.push(
      `| ${entry.label} | ${fmtPct(t.frameCoverageRate)} | ${fmtPct(t.reconciliationMatchRate)} | ${t.overflowRejectedFrames} / ${t.sourceDroppedFrames} | ${lat} | ${drift} | ${longTasks} | ${fmtNum(postRecSec, 2)} | ${mpjpe} | ${angleMae} | ${deltaTotal} |`,
    );
  }

  return lines.join('\n');
}
