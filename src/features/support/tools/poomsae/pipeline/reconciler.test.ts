import { describe, expect, it, vi } from 'vitest';
import { NUM_LANDMARKS, STRIDE } from '../core/types';
import type { PoseSample } from '../core/scoring';
import { FrameQueue } from './frame-queue';
import {
  FRAME_STATUSES,
  checkIntegrity,
  type FrameStatus,
  type IntegrityReport,
} from './integrity';
import {
  FrameManifest,
  MIN_WARMUP_FRAMES,
  reconcileFrames,
  type ReconcilePoseSample,
} from './reconciler';
import {
  CheckpointManager,
  DEFAULT_CHECKPOINT_THROTTLE_MS,
  type CheckpointState,
} from '../storage/checkpoint';
import {
  THERMAL_DRIFT_WARN_THRESHOLD,
  computeIndependentPoolConfig,
  detectThermalDrift,
} from './resource-manager';

function makeWorld(visibility = 0.9): number[] {
  const out = new Array<number>(NUM_LANDMARKS * STRIDE).fill(0);
  for (let i = 0; i < NUM_LANDMARKS; i++) {
    out[i * STRIDE] = 0.1 * (i % 5);
    out[i * STRIDE + 1] = 0.2 * (i % 4);
    out[i * STRIDE + 2] = 0.05;
    out[i * STRIDE + 3] = visibility;
  }
  return out;
}

function makeSample(seq: number, fps = 30, visibility = 0.9, extra?: Partial<ReconcilePoseSample>): ReconcilePoseSample {
  return {
    seq,
    t: seq / fps,
    world: makeWorld(visibility),
    ...extra,
  };
}

function buildManifestAndSamples(
  count: number,
  opts: {
    fps?: number;
    keyframeInterval?: number;
    statusOverrides?: Record<number, FrameStatus>;
    omitFromSamples?: Set<number>;
    visibilityOverrides?: Record<number, number>;
  } = {},
) {
  const fps = opts.fps ?? 30;
  const keyframeInterval = opts.keyframeInterval ?? 30;
  const manifest = new FrameManifest();
  const samples: ReconcilePoseSample[] = [];

  for (let seq = 0; seq < count; seq++) {
    const ptsUs = Math.round((seq / fps) * 1_000_000);
    const status: FrameStatus = opts.statusOverrides?.[seq] ?? 'valid_pose';
    manifest.record({
      seq,
      ptsUs,
      status,
      keyFrame: seq % keyframeInterval === 0,
    });
    if (!opts.omitFromSamples?.has(seq) && status === 'valid_pose') {
      samples.push(makeSample(seq, fps, opts.visibilityOverrides?.[seq] ?? 0.9));
    }
  }
  return { manifest, samples, totalDurationSec: (count - 1) / fps };
}

describe('FrameManifest (10-state lifecycle)', () => {
  it('records, tracks, and counts all 10 frame states and round-trips via JSON', () => {
    const manifest = new FrameManifest();
    expect(FRAME_STATUSES).toHaveLength(10);

    FRAME_STATUSES.forEach((status, idx) => {
      expect(
        manifest.record({
          seq: idx,
          ptsUs: idx * 33_333,
          status,
          keyFrame: idx % 5 === 0,
        }),
      ).toBe(true);
    });

    const counts = manifest.countByStatus();
    for (const status of FRAME_STATUSES) {
      expect(counts[status]).toBe(1);
    }
    expect(manifest.entries()).toHaveLength(10);

    // Reject duplicate seq and out-of-order ptsUs
    expect(manifest.record({ seq: 0, ptsUs: 500_000, status: 'valid_pose' })).toBe(false);
    expect(manifest.record({ seq: 10, ptsUs: 100, status: 'valid_pose' })).toBe(false);
    expect(manifest.duplicateOrOoo).toBe(2);

    // markStatus updates existing entry and returns false for unknown seq
    expect(manifest.markStatus(4, 'valid_pose', { incrementRetry: true })).toBe(true);
    expect(manifest.markStatus(999, 'valid_pose')).toBe(false);
    expect(manifest.findByStatus('valid_pose').map((e) => e.seq)).toEqual([4, 9]);

    // JSON round-trip preserves entries and duplicateOrOoo
    const serialized = manifest.toJSON();
    const restored = FrameManifest.fromJSON(JSON.stringify(serialized));
    expect(restored.entries()).toEqual(manifest.entries());
    expect(restored.duplicateOrOoo).toBe(2);
    expect(restored.countByStatus()).toEqual(manifest.countByStatus());
  });

  it('findPrecedingKeyframe guarantees >= 25 frames of warm-up before targetSeq', () => {
    const { manifest } = buildManifestAndSamples(150, { keyframeInterval: 30 });
    // Keyframes at 0, 30, 60, 90, 120.
    // Target 95 -> desiredIdx = 70 -> preceding keyframe <= 70 is 60 (35 frames warm-up >= 25)
    expect(manifest.findPrecedingKeyframe(95, 25)).toBe(60);
    // Target 85 -> desiredIdx = 60 -> preceding keyframe <= 60 is 60 (25 frames warm-up >= 25)
    expect(manifest.findPrecedingKeyframe(85, 25)).toBe(60);
    // Target 84 -> desiredIdx = 59 -> preceding keyframe <= 59 is 30 (54 frames warm-up >= 25)
    expect(manifest.findPrecedingKeyframe(84, 25)).toBe(30);
    // Target 20 -> desiredIdx = 0 -> falls back to 0
    expect(manifest.findPrecedingKeyframe(20, 25)).toBe(0);
  });
});

describe('reconcileFrames (5 gap causes, stateful recovery, quality gating)', () => {
  it('returns high confidence and eligible official score for a clean 100% valid run', async () => {
    const { manifest, samples, totalDurationSec } = buildManifestAndSamples(300); // 10s @ 30fps
    const result = await reconcileFrames({ manifest, samples, totalDurationSec });

    expect(result.gaps).toHaveLength(0);
    expect(result.gapImpact).toBe('none');
    expect(result.confidenceTier).toBe('high');
    expect(result.officialScoreEligible).toBe(true);
    expect(result.samples).toHaveLength(300);
    expect(result.frameBreakdown.valid_pose).toBe(300);
  });

  it('classifies all 5 GapCause categories accurately', async () => {
    const fps = 30;
    const statusOverrides: Record<number, FrameStatus> = {};
    const omit = new Set<number>();

    // Gap 1 (seq 30..44, ~0.5s): recorded_not_analyzed (persisted_unverified / decoded_pending)
    for (let s = 30; s <= 44; s++) {
      statusOverrides[s] = s % 2 === 0 ? 'persisted_unverified' : 'decoded_pending';
      omit.add(s);
    }
    // Gap 2 (seq 90..104, ~0.5s): inference_failed
    for (let s = 90; s <= 104; s++) {
      statusOverrides[s] = 'inference_failed';
      omit.add(s);
    }
    // Gap 3 (seq 150..164, ~0.5s): invalid_landmarks (low_visibility_invalid)
    for (let s = 150; s <= 164; s++) {
      statusOverrides[s] = 'low_visibility_invalid';
      omit.add(s);
    }
    // Gap 4 (seq 210..224, ~0.5s): occlusion_or_person_lost (inferred_no_pose)
    for (let s = 210; s <= 224; s++) {
      statusOverrides[s] = 'inferred_no_pose';
      omit.add(s);
    }
    // Gap 5 (seq 270..284, ~0.5s): absent_in_source (camera_undelivered / capture_dropped / encode_dropped / persist_failed)
    const absentStates: FrameStatus[] = [
      'camera_undelivered',
      'capture_dropped',
      'encode_dropped',
      'persist_failed',
    ];
    for (let s = 270; s <= 284; s++) {
      statusOverrides[s] = absentStates[(s - 270) % absentStates.length];
      omit.add(s);
    }

    const { manifest, samples, totalDurationSec } = buildManifestAndSamples(360, {
      fps,
      statusOverrides,
      omitFromSamples: omit,
    });

    const result = await reconcileFrames({ manifest, samples, totalDurationSec });
    expect(result.gaps.map((g) => g.cause)).toEqual([
      'recorded_not_analyzed',
      'inference_failed',
      'invalid_landmarks',
      'occlusion_or_person_lost',
      'absent_in_source',
    ]);
    expect(result.gaps[0].recoverable).toBe(true);
    expect(result.gaps[1].recoverable).toBe(true);
    expect(result.gaps[2].recoverable).toBe(false);
    expect(result.gaps[3].recoverable).toBe(false);
    expect(result.gaps[4].recoverable).toBe(false);
    // Unresolved recoverable frames must block official score eligibility
    expect(result.officialScoreEligible).toBe(false);
  });

  it('recovers pending & inference_failed frames via reprocessFromKeyframe with warmup >= 25 and monotonic timestamps', async () => {
    const fps = 30;
    const statusOverrides: Record<number, FrameStatus> = {};
    const omit = new Set<number>();
    for (let s = 90; s <= 104; s++) {
      statusOverrides[s] = s < 95 ? 'persisted_unverified' : s < 100 ? 'decoded_pending' : 'inference_failed';
      omit.add(s);
    }

    const { manifest, samples, totalDurationSec } = buildManifestAndSamples(180, {
      fps,
      keyframeInterval: 30,
      statusOverrides,
      omitFromSamples: omit,
    });

    const reprocessSpy = vi.fn(async (startSeq: number, warmupFrames: number) => {
      expect(warmupFrames).toBeGreaterThanOrEqual(MIN_WARMUP_FRAMES);
      // Keyframe <= 90 - 25 (=65) is 60
      expect(startSeq).toBe(60);
      const out: PoseSample[] = [];
      for (let seq = startSeq; seq <= 104; seq++) {
        out.push(makeSample(seq, fps, 0.92));
      }
      return out;
    });

    const result = await reconcileFrames({
      manifest,
      samples,
      totalDurationSec,
      reprocessFromKeyframe: reprocessSpy,
      warmupFrames: 10, // should be clamped up to >= 25
    });

    expect(reprocessSpy).toHaveBeenCalledTimes(1);
    expect(result.recoveredCount).toBe(15);
    expect(result.gaps).toHaveLength(0);
    expect(result.gapImpact).toBe('none');
    expect(result.confidenceTier).toBe('high');
    expect(result.officialScoreEligible).toBe(true);
    expect(result.samples).toHaveLength(180);

    // Verify strictly monotonic seq and timestamps
    for (let i = 1; i < result.samples.length; i++) {
      expect(result.samples[i].seq).toBeGreaterThan(result.samples[i - 1].seq);
      expect(result.samples[i].t).toBeGreaterThan(result.samples[i - 1].t);
    }
  });

  it('handles reprocessFromKeyframe crash gracefully without hiding gaps', async () => {
    const statusOverrides: Record<number, FrameStatus> = {};
    const omit = new Set<number>();
    for (let s = 60; s <= 75; s++) {
      statusOverrides[s] = 'inference_failed';
      omit.add(s);
    }
    const { manifest, samples, totalDurationSec } = buildManifestAndSamples(180, {
      statusOverrides,
      omitFromSamples: omit,
    });

    const result = await reconcileFrames({
      manifest,
      samples,
      totalDurationSec,
      reprocessFromKeyframe: async () => {
        throw new Error('WebGL context lost during reprocess');
      },
    });

    expect(result.reprocessAttempts).toBe(1);
    expect(result.recoveredCount).toBe(0);
    expect(result.warnings.join(' ')).toContain('WebGL context lost');
    expect(result.gaps).toHaveLength(1);
    expect(result.gaps[0].cause).toBe('inference_failed');
    expect(result.officialScoreEligible).toBe(false);
  });

  it('never treats interpolated frames as real camera frames to hide gaps', async () => {
    const fps = 30;
    const statusOverrides: Record<number, FrameStatus> = {};
    const omit = new Set<number>();
    for (let s = 60; s <= 74; s++) {
      statusOverrides[s] = 'inferred_no_pose';
      omit.add(s);
    }
    const { manifest, samples, totalDurationSec } = buildManifestAndSamples(300, {
      fps,
      statusOverrides,
      omitFromSamples: omit,
    });

    // Inject synthetic interpolated frames into the gap
    const withInterpolated: ReconcilePoseSample[] = [...samples];
    for (let s = 60; s <= 74; s++) {
      withInterpolated.push(makeSample(s, fps, 0.95, { interpolated: true }));
    }

    const result = await reconcileFrames({
      manifest,
      samples: withInterpolated,
      totalDurationSec,
    });

    // The 0.53s occlusion gap MUST still be detected
    expect(result.gaps).toHaveLength(1);
    expect(result.gaps[0].cause).toBe('occlusion_or_person_lost');
    expect(result.gaps[0].durationSec).toBeCloseTo(16 / fps, 2);
  });

  it('enforces GapImpact, ConfidenceTier, and officialScoreEligible gates across severity tiers', async () => {
    const fps = 30;

    // 1. minor_localized: 1 short 0.4s gap in a 30s run (~1.3% < 3%)
    const minorOverrides: Record<number, FrameStatus> = {};
    const minorOmit = new Set<number>();
    for (let s = 300; s <= 311; s++) {
      minorOverrides[s] = 'inferred_no_pose';
      minorOmit.add(s);
    }
    const minorSetup = buildManifestAndSamples(900, {
      fps,
      statusOverrides: minorOverrides,
      omitFromSamples: minorOmit,
    });
    const minorRes = await reconcileFrames(minorSetup);
    expect(minorRes.gapImpact).toBe('minor_localized');
    expect(minorRes.confidenceTier).toBe('medium');
    expect(minorRes.officialScoreEligible).toBe(true);

    // 2. degraded: ~6% lost (two 0.9s gaps in a 30s run, each <= 1.5s)
    const degradedOverrides: Record<number, FrameStatus> = {};
    const degradedOmit = new Set<number>();
    for (let s = 150; s <= 176; s++) {
      degradedOverrides[s] = 'inferred_no_pose';
      degradedOmit.add(s);
    }
    for (let s = 450; s <= 476; s++) {
      degradedOverrides[s] = 'low_visibility_invalid';
      degradedOmit.add(s);
    }
    const degradedSetup = buildManifestAndSamples(900, {
      fps,
      statusOverrides: degradedOverrides,
      omitFromSamples: degradedOmit,
    });
    const degradedRes = await reconcileFrames(degradedSetup);
    expect(degradedRes.gapImpact).toBe('degraded');
    expect(degradedRes.confidenceTier).toBe('low');
    expect(degradedRes.officialScoreEligible).toBe(true);

    // 3. invalid_run: single gap > 1.5s (e.g. 2.0s occlusion in a 30s run)
    const invalidOverrides: Record<number, FrameStatus> = {};
    const invalidOmit = new Set<number>();
    for (let s = 200; s <= 260; s++) {
      invalidOverrides[s] = 'inferred_no_pose';
      invalidOmit.add(s);
    }
    const invalidSetup = buildManifestAndSamples(900, {
      fps,
      statusOverrides: invalidOverrides,
      omitFromSamples: invalidOmit,
    });
    const invalidRes = await reconcileFrames(invalidSetup);
    expect(invalidRes.gapImpact).toBe('invalid_run');
    expect(invalidRes.confidenceTier).toBe('low');
    expect(invalidRes.officialScoreEligible).toBe(false);
  });
});

describe('CheckpointManager (5s throttling, crash & resume)', () => {
  it('throttles saves to 5s intervals, supports force save, and lists pending checkpoints', async () => {
    let clock = 10_000;
    const sharedStore = new Map<string, CheckpointState>();
    const manager = new CheckpointManager({
      throttleMs: DEFAULT_CHECKPOINT_THROTTLE_MS,
      now: () => clock,
      memoryStore: sharedStore,
    });

    const { manifest, samples } = buildManifestAndSamples(10);

    // First save succeeds immediately
    expect(
      await manager.save({
        sessionId: 'sess-1',
        lastProcessedSeq: 3,
        partialSamples: samples.slice(0, 4),
        manifestJson: manifest.toJSON(),
      }),
    ).toBe(true);

    // Within 5s -> throttled (returns false)
    clock += 2_500;
    expect(
      await manager.save({
        sessionId: 'sess-1',
        lastProcessedSeq: 6,
        partialSamples: samples.slice(0, 7),
        manifestJson: manifest.toJSON(),
      }),
    ).toBe(false);
    expect((await manager.load('sess-1'))?.lastProcessedSeq).toBe(3);

    // After 5s -> persists
    clock += 2_500;
    expect(
      await manager.save({
        sessionId: 'sess-1',
        lastProcessedSeq: 8,
        partialSamples: samples.slice(0, 9),
        manifestJson: manifest.toJSON(),
      }),
    ).toBe(true);
    expect((await manager.load('sess-1'))?.lastProcessedSeq).toBe(8);

    // Force save bypasses throttle
    clock += 100;
    expect(
      await manager.save(
        {
          sessionId: 'sess-1',
          lastProcessedSeq: 9,
          partialSamples: samples,
          manifestJson: manifest.toJSON(),
        },
        { force: true },
      ),
    ).toBe(true);
    expect((await manager.load('sess-1'))?.lastProcessedSeq).toBe(9);

    const pending = await manager.listPending();
    expect(pending).toHaveLength(1);
    expect(pending[0].sessionId).toBe('sess-1');
  });

  it('resumes cleanly after a simulated Worker/tab crash and reconciles to 100%', async () => {
    const sharedStore = new Map<string, CheckpointState>();
    const clock = 50_000;
    const preCrashManager = new CheckpointManager({ now: () => clock, memoryStore: sharedStore });

    const totalFrames = 90;
    const fps = 30;
    const manifest = new FrameManifest();
    for (let seq = 0; seq < totalFrames; seq++) {
      manifest.record({
        seq,
        ptsUs: Math.round((seq / fps) * 1_000_000),
        status: seq < 45 ? 'valid_pose' : 'persisted_unverified',
        keyFrame: seq % 30 === 0,
      });
    }
    const partialSamples = Array.from({ length: 45 }, (_, seq) => makeSample(seq, fps));

    await preCrashManager.save(
      {
        sessionId: 'crash-session',
        lastProcessedSeq: 44,
        partialSamples,
        manifestJson: manifest.toJSON(),
      },
      { force: true },
    );

    // --- Simulated crash: discard preCrashManager & in-memory state, boot fresh manager ---
    const postCrashManager = new CheckpointManager({ now: () => clock + 10_000, memoryStore: sharedStore });
    const recoveredCheckpoint = await postCrashManager.load('crash-session');
    expect(recoveredCheckpoint).not.toBeNull();
    expect(recoveredCheckpoint!.lastProcessedSeq).toBe(44);

    const restoredManifest = FrameManifest.fromJSON(recoveredCheckpoint!.manifestJson);
    const reconciled = await reconcileFrames({
      manifest: restoredManifest,
      samples: recoveredCheckpoint!.partialSamples,
      totalDurationSec: (totalFrames - 1) / fps,
      reprocessFromKeyframe: async (startSeq, warmupFrames) => {
        expect(warmupFrames).toBeGreaterThanOrEqual(25);
        expect(startSeq).toBe(0); // seq 45 - 25 = 20 -> preceding keyframe is 0
        return Array.from({ length: totalFrames - startSeq }, (_, idx) => makeSample(startSeq + idx, fps));
      },
    });

    expect(reconciled.gaps).toHaveLength(0);
    expect(reconciled.gapImpact).toBe('none');
    expect(reconciled.confidenceTier).toBe('high');
    expect(reconciled.officialScoreEligible).toBe(true);
    expect(reconciled.samples).toHaveLength(totalFrames);

    await postCrashManager.clear('crash-session');
    expect(await postCrashManager.load('crash-session')).toBeNull();
    expect(await postCrashManager.listPending()).toHaveLength(0);
  });
});

describe('resource-manager (independent pool sizing & poseWorkers === 1 invariant)', () => {
  it('strictly enforces poseWorkers === 1 and decoderWindowSize in 4..8 across all device profiles', () => {
    const profiles = [
      { hwConcurrency: 2, deviceMemoryGb: 2, thermalDrift: 1.0 },
      { hwConcurrency: 4, deviceMemoryGb: 4, thermalDrift: 1.0 },
      { hwConcurrency: 8, deviceMemoryGb: 8, thermalDrift: 1.0 },
      { hwConcurrency: 16, deviceMemoryGb: 32, thermalDrift: 1.0 },
      { hwConcurrency: 16, deviceMemoryGb: 32, thermalDrift: 1.8 }, // thermal throttling
      { hwConcurrency: 0, deviceMemoryGb: -1, thermalDrift: Number.NaN }, // malformed inputs
    ];

    for (const profile of profiles) {
      const cfg = computeIndependentPoolConfig(profile);
      expect(cfg.poseWorkers).toBe(1);
      expect(cfg.decoderWindowSize).toBeGreaterThanOrEqual(4);
      expect(cfg.decoderWindowSize).toBeLessThanOrEqual(8);
      expect(cfg.preprocessWorkers).toBeGreaterThanOrEqual(1);
      expect(cfg.scoringWorkers).toBeGreaterThanOrEqual(1);
    }

    const highEnd = computeIndependentPoolConfig({ hwConcurrency: 12, deviceMemoryGb: 16, thermalDrift: 1.0 });
    expect(highEnd.decoderWindowSize).toBe(8);
    expect(highEnd.preprocessWorkers).toBe(2);
    expect(highEnd.thermalThrottled).toBe(false);

    const throttled = computeIndependentPoolConfig({ hwConcurrency: 12, deviceMemoryGb: 16, thermalDrift: 1.75 });
    expect(throttled.decoderWindowSize).toBe(4);
    expect(throttled.preprocessWorkers).toBe(1);
    expect(throttled.thermalThrottled).toBe(true);
  });

  it('detectThermalDrift computes sliding P95 ratio accurately', () => {
    expect(detectThermalDrift([])).toBe(1);
    expect(detectThermalDrift([20])).toBe(1);

    const steady = Array.from({ length: 40 }, () => 25);
    expect(detectThermalDrift(steady)).toBeCloseTo(1.0, 4);

    // Latency doubles from 20ms to 40ms -> drift ~2.0 > 1.5
    const heating = [
      ...Array.from({ length: 20 }, () => 20),
      ...Array.from({ length: 20 }, () => 40),
    ];
    const drift = detectThermalDrift(heating);
    expect(drift).toBeCloseTo(2.0, 2);
    expect(drift).toBeGreaterThan(THERMAL_DRIFT_WARN_THRESHOLD);
  });
});

describe('integrity.ts backwards compatibility', () => {
  it('keeps checkIntegrity 100% backwards-compatible while supporting Phase 3 optional fields', () => {
    const queue = new FrameQueue<number>({ maxBacklog: 10 });
    queue.enqueue(0, 0);
    queue.enqueue(33, 1);
    const a = queue.dequeue()!;
    const b = queue.dequeue()!;
    queue.complete(a);
    queue.complete(b);

    const report: IntegrityReport = checkIntegrity(queue.metrics(), [0, 1], { expectedFrames: 2 });
    expect(report.intact).toBe(true);
    expect(report.lost).toBe(0);
    expect(report.problems).toEqual([]);
    expect(report.frameBreakdown).toBeUndefined();
    expect(report.gaps).toBeUndefined();
  });
});
