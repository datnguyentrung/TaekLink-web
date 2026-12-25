import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PoseSample } from '../core/scoring';
import { LM, NUM_LANDMARKS, STRIDE } from '../core/types';
import {
  DEFAULT_PIPELINE_FLAGS,
  PIPELINE_FLAGS_STORAGE_KEY,
  parsePipelineFlagsFromSearch,
  readPipelineFlags,
  resetPipelineFlags,
  writePipelineFlags,
} from './flags';
import { PipelineTelemetry, computePercentile } from './telemetry';
import {
  computeJointAngleMaeDeg,
  computePoseLandmarkErrorCm,
  computeScoringDeviation,
  formatBenchmarkMarkdown,
  injectArtificialGap,
} from './benchmark-harness';

function makeWorld(overrides: Partial<Record<number, [number, number, number, number?]>> = {}): number[] {
  const world = new Array<number>(NUM_LANDMARKS * STRIDE).fill(0);
  for (let i = 0; i < NUM_LANDMARKS; i++) {
    world[i * STRIDE + 3] = 0.95;
  }
  // Default neutral upright skeleton (MediaPipe world: y-down, meters)
  const defaults: Record<number, [number, number, number, number?]> = {
    [LM.shoulderL]: [-0.2, -0.5, 0, 0.95],
    [LM.shoulderR]: [0.2, -0.5, 0, 0.95],
    [LM.elbowL]: [-0.4, -0.5, 0, 0.95],
    [LM.wristL]: [-0.4, -0.2, 0, 0.95], // 90 deg elbowL
    [LM.elbowR]: [0.4, -0.5, 0, 0.95],
    [LM.wristR]: [0.4, -0.2, 0, 0.95], // 90 deg elbowR
    [LM.hipL]: [-0.1, 0, 0, 0.95],
    [LM.hipR]: [0.1, 0, 0, 0.95],
    [LM.kneeL]: [-0.1, 0.45, 0, 0.95],
    [LM.ankleL]: [-0.1, 0.9, 0, 0.95], // 180 deg straight leg
    [LM.kneeR]: [0.1, 0.45, 0, 0.95],
    [LM.ankleR]: [0.1, 0.9, 0, 0.95],
  };

  for (const [idxStr, coords] of Object.entries({ ...defaults, ...overrides })) {
    const idx = Number(idxStr);
    if (!coords) continue;
    world[idx * STRIDE] = coords[0];
    world[idx * STRIDE + 1] = coords[1];
    world[idx * STRIDE + 2] = coords[2];
    world[idx * STRIDE + 3] = coords[3] ?? 0.95;
  }
  return world;
}

function makeSample(seq: number, t: number, world = makeWorld()): PoseSample {
  return { seq, t, world };
}

describe('pipeline/flags', () => {
  const storageMap = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return storageMap.size;
    },
    clear() {
      storageMap.clear();
    },
    getItem(key: string) {
      return storageMap.has(key) ? storageMap.get(key)! : null;
    },
    key(index: number) {
      return Array.from(storageMap.keys())[index] ?? null;
    },
    removeItem(key: string) {
      storageMap.delete(key);
    },
    setItem(key: string, value: string) {
      storageMap.set(key, value);
    },
  };

  beforeEach(() => {
    storageMap.clear();
    vi.stubGlobal('localStorage', mockStorage);
    vi.stubGlobal('location', { search: '' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('exposes PA1+PA7 target defaults', () => {
    expect(DEFAULT_PIPELINE_FLAGS).toEqual({
      liveStrategy: 'record-first-offline',
      captureBackend: 'auto',
      storageBackend: 'auto',
      decoderBackend: 'auto',
      inferenceStrategy: 'sequential-stateful',
      scoringInWorker: true,
      zeroCopyTransfer: true,
      forbidMidRunDowngrade: true,
      enableCheckpoints: true,
      experimentalTemporalRecovery: false,
    });
    expect(readPipelineFlags()).toEqual(DEFAULT_PIPELINE_FLAGS);
  });

  it('persists partial flags to localStorage and merges with defaults', () => {
    const written = writePipelineFlags({
      liveStrategy: 'legacy-ram',
      scoringInWorker: false,
      captureBackend: 'mediarecorder',
    });
    expect(written.liveStrategy).toBe('legacy-ram');
    expect(written.scoringInWorker).toBe(false);
    expect(written.captureBackend).toBe('mediarecorder');
    expect(written.zeroCopyTransfer).toBe(true);
    expect(storageMap.has(PIPELINE_FLAGS_STORAGE_KEY)).toBe(true);

    const readBack = readPipelineFlags();
    expect(readBack).toEqual(written);

    const reset = resetPipelineFlags();
    expect(reset).toEqual(DEFAULT_PIPELINE_FLAGS);
    expect(readPipelineFlags()).toEqual(DEFAULT_PIPELINE_FLAGS);
  });

  it('parses URL query params (direct and poomsae_ prefixed) and enforces precedence', () => {
    writePipelineFlags({ liveStrategy: 'legacy-ram', scoringInWorker: false, storageBackend: 'indexeddb' });
    vi.stubGlobal('location', {
      search:
        '?liveStrategy=record-first-offline&poomsae_scoringInWorker=1&decoderBackend=webcodecs&zeroCopyTransfer=0&captureBackend=invalid',
    });

    const resolved = readPipelineFlags({ decoderBackend: 'video-element' });
    expect(resolved.liveStrategy).toBe('record-first-offline'); // URL beats localStorage
    expect(resolved.scoringInWorker).toBe(true); // poomsae_ prefixed URL param
    expect(resolved.storageBackend).toBe('indexeddb'); // retained from localStorage
    expect(resolved.decoderBackend).toBe('video-element'); // explicit override beats URL
    expect(resolved.zeroCopyTransfer).toBe(false); // '0' parsed as false
    expect(resolved.captureBackend).toBe('auto'); // invalid enum ignored

    expect(parsePipelineFlagsFromSearch('?poomsae_enableCheckpoints=no&experimentalTemporalRecovery=yes')).toEqual({
      enableCheckpoints: false,
      experimentalTemporalRecovery: true,
    });
  });
});

describe('pipeline/telemetry', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('computes interpolated percentiles accurately', () => {
    expect(computePercentile([], 95)).toBe(0);
    expect(computePercentile([42], 95)).toBe(42);
    const values = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    expect(computePercentile(values, 50)).toBe(55);
    expect(computePercentile(values, 95)).toBeCloseTo(95.5, 5);
    expect(computePercentile(values, 99)).toBeCloseTo(99.1, 5);
  });

  it('tracks all 13 priority metrics, diagnostic counters, and thermal drift', () => {
    let clockMs = 1_000;
    const telemetry = new PipelineTelemetry({ now: () => clockMs, thermalWindowMs: 10_000 });

    telemetry.markRecordingStart(1_000);
    // Simulate 30s recording with 900 observed, 898 captured (2 source drops), 898 encoded/persisted
    telemetry.recordObserved(900);
    telemetry.recordSourceDropped(2, true);
    telemetry.recordCaptured(898);
    telemetry.recordEncoded(898);
    telemetry.recordPersisted(898);
    telemetry.recordStorageWrite(15 * 1024 * 1024, 500); // 15 MiB in 0.5s = 30 MB/s
    telemetry.recordMemorySample(64 * 1024 * 1024);
    telemetry.recordMemorySample(96 * 1024 * 1024);
    telemetry.recordBacklog(4);
    telemetry.recordBacklog(8);
    telemetry.recordBacklog(2);
    telemetry.recordDuplicate(1);
    telemetry.recordOutOfOrder(1);
    telemetry.recordRecovered(3);
    telemetry.markRecordingStop(31_000);

    // Offline analysis over 25s (31_000 -> 56_000) with thermal drift:
    // First 10s latency ~20ms, middle ~30ms, last 10s ~36ms => drift ratio ~ 36 / 20 = 1.8 (> 1.5 warning)
    telemetry.markAnalysisStart(31_000);
    telemetry.recordDecoded(898);
    for (let i = 0; i < 25; i++) {
      const tMs = 31_000 + i * 1_000;
      const latencyMs = i < 10 ? 20 : i < 15 ? 30 : 36;
      telemetry.recordInferenceResult({
        latencyMs,
        status: i === 24 ? 'inferred_no_pose' : 'valid_pose',
        timestampMs: tMs,
      });
    }
    telemetry.recordFailed(0);
    telemetry.recordEtaSample(11, 10); // 10% error
    telemetry.recordEtaSample(18, 20); // 10% error
    telemetry.recordReplaySyncError(8.5);
    telemetry.recordReplaySyncError(12.2);
    telemetry.recordLongTask(65);
    telemetry.recordLongTask(120);
    clockMs = 56_000;
    telemetry.markAnalysisEnd(56_000);

    const snap = telemetry.snapshot();
    expect(snap.observedFrames).toBe(900);
    expect(snap.capturedFrames).toBe(898);
    expect(snap.encodedFrames).toBe(898);
    expect(snap.persistedFrames).toBe(898);
    expect(snap.decodedFrames).toBe(898);
    expect(snap.inferenceCompletedFrames).toBe(25);
    expect(snap.validPoseFrames).toBe(24);
    expect(snap.noPoseFrames).toBe(1);
    expect(snap.failedFrames).toBe(0);
    expect(snap.sourceDroppedFrames).toBe(2);
    expect(snap.exactDropCount).toBe(true);
    expect(snap.overflowRejectedFrames).toBe(0);
    expect(snap.duplicateFrames).toBe(1);
    expect(snap.outOfOrderFrames).toBe(1);
    expect(snap.recoveredFrames).toBe(3);

    expect(snap.frameCoverageRate).toBeCloseTo(25 / 898, 5);
    expect(snap.endToEndCoverageRate).toBeCloseTo(25 / 900, 5);
    expect(snap.reconciliationMatchRate).toBeCloseTo(25 / 898, 5);
    expect(snap.effectiveCaptureFps).toBeCloseTo(898 / 30, 3);
    expect(snap.inferenceFps).toBeCloseTo(25 / 25, 3);
    expect(snap.peakBacklog).toBe(8);
    expect(snap.currentBacklog).toBe(2);

    expect(snap.inferenceLatency.p50Ms).toBe(30);
    expect(snap.inferenceLatency.p95Ms).toBe(36);
    expect(snap.first10sLatencyP95Ms).toBe(20);
    expect(snap.last10sLatencyP95Ms).toBe(36);
    expect(snap.thermalDriftRatio).toBeCloseTo(1.8, 5);
    expect(snap.thermalDriftWarning).toBe(true);

    expect(snap.longTasks).toEqual({
      supported: false,
      count: 2,
      totalMs: 185,
      maxMs: 120,
    });
    expect(snap.peakMemoryBytes).toBe(96 * 1024 * 1024);
    expect(snap.storageThroughputMBps).toBeCloseTo(30, 4);
    expect(snap.processingTimeAfterRecordingMs).toBe(25_000);
    expect(snap.etaMeanAbsErrorRatio).toBeCloseTo(0.1, 5);
    expect(snap.replaySyncMaxErrorMs).toBe(12.2);
  });

  it('returns null thermalDriftRatio when run duration is shorter than thermal window', () => {
    const telemetry = new PipelineTelemetry({ thermalWindowMs: 10_000 });
    telemetry.recordInferenceResult({ latencyMs: 25, status: 'valid_pose', timestampMs: 1_000 });
    telemetry.recordInferenceResult({ latencyMs: 30, status: 'valid_pose', timestampMs: 5_000 });
    const snap = telemetry.snapshot();
    expect(snap.thermalDriftRatio).toBeNull();
    expect(snap.thermalDriftWarning).toBe(false);
  });

  it('attaches PerformanceObserver for longtask when supported and degrades safely when absent', () => {
    const captured: { cb: ((list: { getEntries: () => Array<{ duration: number }> }) => void) | null } = { cb: null };
    const disconnect = vi.fn();
    const observe = vi.fn();

    class MockPerformanceObserver {
      static supportedEntryTypes = ['longtask', 'measure'];
      constructor(cb: (list: { getEntries: () => Array<{ duration: number }> }) => void) {
        captured.cb = cb;
      }
      observe = observe;
      disconnect = disconnect;
    }

    vi.stubGlobal('PerformanceObserver', MockPerformanceObserver);
    const telemetry = new PipelineTelemetry();
    expect(telemetry.startLongTaskObserver()).toBe(true);
    expect(observe).toHaveBeenCalledWith({ type: 'longtask', buffered: true });

    captured.cb?.({ getEntries: () => [{ duration: 55 }, { duration: 110 }] });
    const snap = telemetry.snapshot();
    expect(snap.longTasks).toEqual({
      supported: true,
      count: 2,
      totalMs: 165,
      maxMs: 110,
    });

    telemetry.stopLongTaskObserver();
    expect(disconnect).toHaveBeenCalledTimes(1);

    // Unsupported environment
    vi.stubGlobal('PerformanceObserver', undefined);
    const fallbackTelemetry = new PipelineTelemetry();
    expect(fallbackTelemetry.startLongTaskObserver()).toBe(false);
    expect(fallbackTelemetry.snapshot().longTasks.supported).toBe(false);
  });
});

describe('pipeline/benchmark-harness', () => {
  it('computes MPJPE in cm and filters low-visibility landmarks', () => {
    const ref = [makeSample(0, 0.0), makeSample(1, 0.033)];
    const candWorld0 = makeWorld();
    // Shift every landmark by +0.01m (1.0 cm) on x-axis
    for (let i = 0; i < NUM_LANDMARKS; i++) {
      candWorld0[i * STRIDE] += 0.01;
    }
    // Set nose visibility to 0.1 with huge error; should be excluded by minVisibility=0.5
    candWorld0[LM.nose * STRIDE] += 5.0;
    candWorld0[LM.nose * STRIDE + 3] = 0.1;

    const cand = [makeSample(0, 0.0, candWorld0), makeSample(1, 0.033)];
    const res = computePoseLandmarkErrorCm(ref, cand, { minVisibility: 0.5 });

    expect(res.matchedFrames).toBe(2);
    expect(res.evaluatedJoints).toBe(NUM_LANDMARKS * 2 - 1);
    // Frame 0 has 32 joints at 1.0cm, frame 1 has 33 joints at 0.0cm
    expect(res.mpjpeCm).toBeCloseTo(32 / 65, 4);
    expect(res.maxErrorCm).toBeCloseTo(1.0, 4);
  });

  it('computes joint angle MAE in degrees across elbowL/R, kneeL/R, and trunkLean', () => {
    const ref = [makeSample(0, 0.0, makeWorld())];
    // Move wristL so elbowL changes from 90 deg to 180 deg (straight arm along -x) -> 90 deg delta
    const candWorld = makeWorld({
      [LM.wristL]: [-0.7, -0.5, 0, 0.95],
    });
    const cand = [makeSample(0, 0.0, candWorld)];

    const res = computeJointAngleMaeDeg(ref, cand);
    expect(res.matchedFrames).toBe(1);
    expect(res.perJointMaeDeg.elbowL).toBeCloseTo(90, 4);
    expect(res.perJointMaeDeg.elbowR).toBeCloseTo(0, 4);
    expect(res.perJointMaeDeg.kneeL).toBeCloseTo(0, 4);
    expect(res.perJointMaeDeg.kneeR).toBeCloseTo(0, 4);
    expect(res.perJointMaeDeg.trunkLean).toBeCloseTo(0, 4);
    expect(res.overallMaeDeg).toBeCloseTo(90 / 5, 4);
  });

  it('computes scoring deviation and checks the <= 0.1 threshold', () => {
    const base = {
      total: 8.4,
      accuracy: 3.4,
      presentation: { speedPower: 1.7, rhythmTempo: 1.6, energy: 1.7, total: 5.0 },
      techniqueCount: 18,
    };
    const within = computeScoringDeviation(base, {
      ...base,
      total: 8.3,
      accuracy: 3.3,
    });
    expect(within.deltaTotal).toBeCloseTo(0.1, 5);
    expect(within.signedDeltaTotal).toBeCloseTo(-0.1, 5);
    expect(within.deltaAccuracy).toBeCloseTo(0.1, 5);
    expect(within.withinThreshold).toBe(true);

    const outside = computeScoringDeviation(base, {
      ...base,
      total: 8.1,
      presentation: { speedPower: 1.5, rhythmTempo: 1.5, energy: 1.7, total: 4.7 },
      techniqueCount: 17,
    });
    expect(outside.deltaTotal).toBeCloseTo(0.3, 5);
    expect(outside.deltaPresentation).toBeCloseTo(0.3, 5);
    expect(outside.deltaTechniqueCount).toBe(-1);
    expect(outside.withinThreshold).toBe(false);
  });

  it('injects artificial gaps in drop and zero-visibility modes', () => {
    const samples = Array.from({ length: 30 }, (_, i) => makeSample(i, Number((i / 30).toFixed(4))));

    const dropped = injectArtificialGap(samples, { startSec: 0.25, durationSec: 0.25, mode: 'drop' });
    expect(dropped.affectedCount).toBeGreaterThanOrEqual(7);
    expect(dropped.samples.length).toBe(30 - dropped.affectedCount);
    expect(dropped.actualGapSec).toBeGreaterThanOrEqual(0.25);

    const occluded = injectArtificialGap(samples, {
      startSec: 0.25,
      durationSec: 0.25,
      mode: 'zero-visibility',
    });
    expect(occluded.samples.length).toBe(30);
    expect(occluded.affectedCount).toBe(dropped.affectedCount);
    const affectedSample = occluded.samples.find((s) => s.t >= 0.25 && s.t < 0.5)!;
    expect(affectedSample.world[LM.nose * STRIDE + 3]).toBe(0);
    // Original input array must not be mutated
    const origSample = samples.find((s) => s.seq === affectedSample.seq)!;
    expect(origSample.world[LM.nose * STRIDE + 3]).toBe(0.95);
  });

  it('formats benchmark entries as a markdown table', () => {
    const telemetry = new PipelineTelemetry();
    telemetry.recordObserved(100);
    telemetry.recordCaptured(100);
    telemetry.recordPersisted(100);
    telemetry.recordInferenceResult({ latencyMs: 18, status: 'valid_pose', timestampMs: 0 });
    telemetry.markRecordingStop(1000);
    telemetry.markAnalysisEnd(3500);

    const md = formatBenchmarkMarkdown(
      [
        {
          label: 'quyen_1(1).mp4 (PA7)',
          telemetry: telemetry.snapshot(),
          poseError: { mpjpeCm: 0.42, maxErrorCm: 1.1, p95ErrorCm: 0.85, matchedFrames: 100, evaluatedJoints: 3300 },
          jointAngleMae: {
            overallMaeDeg: 0.65,
            perJointMaeDeg: { elbowL: 0.6, elbowR: 0.7, kneeL: 0.6, kneeR: 0.7, trunkLean: 0.65 },
            matchedFrames: 100,
          },
          scoringDeviation: {
            deltaTotal: 0.0,
            signedDeltaTotal: 0.0,
            deltaAccuracy: 0.0,
            deltaPresentation: 0.0,
            deltaSpeedPower: 0.0,
            deltaRhythmTempo: 0.0,
            deltaEnergy: 0.0,
            deltaTechniqueCount: 0,
            withinThreshold: true,
          },
        },
      ],
      { title: 'Phase 0 Baseline' },
    );

    expect(md).toContain('## Phase 0 Baseline');
    expect(md).toContain('| quyen_1(1).mp4 (PA7) |');
    expect(md).toContain('2.50');
    expect(md).toContain('0.42');
    expect(md).toContain('0.65');
    expect(md).toContain('0.00');
  });
});
