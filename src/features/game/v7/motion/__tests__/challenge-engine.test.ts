import { describe, expect, it } from 'vitest';
import type { ChallengeConfig, MotionEvent } from '../../contracts/v7-mission.contracts';
import { createChallengeEngine } from '../challenge-engine';
import {
  assertCompatibleChallengeConfig,
  COMPATIBILITY_MATRIX,
  getCompatibleModes,
  isModeCompatibleWithMotion,
} from '../compatibility-matrix';
import {
  getOrderedPriorityPresets,
  MOTION_PRESETS,
  PRIORITY_MOTION_IDS,
} from '../motion-presets';

function makeHit(
  eventIndex: number,
  timestampMs: number,
  side: 'LEFT' | 'RIGHT' | 'BOTH' = 'LEFT',
  qualityScore = 0.9,
  reason?: string
): MotionEvent {
  return {
    eventIndex,
    timestampMs,
    side,
    outcome: 'HIT',
    qualityScore,
    reason,
  };
}

function makeConfig(overrides: Partial<ChallengeConfig> = {}): ChallengeConfig {
  return {
    mode: 'REP',
    motionId: 'HIGH_KNEE_RAISE',
    targetCount: 5,
    maxDurationSec: 30,
    sidePolicy: 'ANY',
    algorithmVersion: '5.0.1',
    ...overrides,
  };
}

describe('motion-presets & compatibility-matrix', () => {
  it('orders the 4 priority motions as HIGH_KNEE_RUN > HIGH_KNEE_RAISE > HIGH_LEG_SWING > LEG_FLICK', () => {
    expect(PRIORITY_MOTION_IDS).toEqual([
      'HIGH_KNEE_RUN',
      'HIGH_KNEE_RAISE',
      'HIGH_LEG_SWING',
      'LEG_FLICK',
    ]);
    const ordered = getOrderedPriorityPresets();
    expect(ordered.map((p) => p.motionId)).toEqual([...PRIORITY_MOTION_IDS]);
    expect(ordered.map((p) => p.priorityRank)).toEqual([1, 2, 3, 4]);
    expect(MOTION_PRESETS.PUNCH_TARGET.featureFlagged).toBe(true);
  });

  it('enforces COMPATIBILITY_MATRIX and feature-flags PUNCH_TARGET', () => {
    expect(COMPATIBILITY_MATRIX.HIGH_KNEE_RUN).not.toContain('RANDOM_REFLEX');
    expect(isModeCompatibleWithMotion('HIGH_KNEE_RAISE', 'RANDOM_REFLEX')).toBe(true);
    expect(isModeCompatibleWithMotion('HIGH_LEG_SWING', 'SPEED_UP')).toBe(false);
    expect(isModeCompatibleWithMotion('LEG_FLICK', 'PRECISION')).toBe(true);

    // PUNCH_TARGET is disabled unless punchTargetEnabled is true
    expect(getCompatibleModes('PUNCH_TARGET')).toEqual([]);
    expect(isModeCompatibleWithMotion('PUNCH_TARGET', 'RANDOM_REFLEX')).toBe(false);
    expect(
      isModeCompatibleWithMotion('PUNCH_TARGET', 'RANDOM_REFLEX', { punchTargetEnabled: true })
    ).toBe(true);

    expect(() =>
      assertCompatibleChallengeConfig(
        makeConfig({ motionId: 'HIGH_LEG_SWING', mode: 'RHYTHM' })
      )
    ).toThrow();
  });
});

describe('ChallengeEngine', () => {
  it('handles Left/Right cues in RANDOM_REFLEX: wrong side = 0 pts (no miss), right side = HIT with latencyMs', () => {
    // rng returns 0.1 -> LEFT, then 0.8 -> RIGHT
    const seq = [0.1, 0.8];
    let idx = 0;
    const engine = createChallengeEngine(
      makeConfig({
        mode: 'RANDOM_REFLEX',
        motionId: 'HIGH_KNEE_RAISE',
        targetCount: 2,
        maxDurationSec: 20,
        cueWindowMs: 1500,
        interCueDelayMs: 500,
        sidePolicy: 'RANDOM_CUE',
      }),
      { rng: () => seq[idx++ % seq.length], initialTimestampMs: 0 }
    );

    // Cue 1 opens at 500ms with LEFT
    let snap = engine.tick(500);
    expect(snap.cueState).toBe('CUE_OPEN');
    expect(snap.currentCue?.side).toBe('LEFT');

    // Wrong side (RIGHT) at 700ms -> 0 points, NOT a miss while cue window is still open
    const wrongStep = engine.pushEvent(makeHit(1, 700, 'RIGHT'));
    expect(wrongStep.accepted).toBe(false);
    expect(wrongStep.feedback).toBe('WRONG_SIDE');
    expect(wrongStep.snapshot.validCount).toBe(0);
    expect(wrongStep.snapshot.missCount).toBe(0);
    expect(wrongStep.snapshot.cueState).toBe('CUE_OPEN');

    // Correct side (LEFT) at 920ms -> HIT with latencyMs = 920 - 500 = 420ms
    const rightStep = engine.pushEvent(makeHit(2, 920, 'LEFT'));
    expect(rightStep.accepted).toBe(true);
    expect(rightStep.feedback).toBe('HIT');
    expect(rightStep.snapshot.validCount).toBe(1);
    expect(rightStep.snapshot.avgLatencyMs).toBe(420);
    expect(rightStep.snapshot.cueState).toBe('WAITING_INTER_CUE');

    // Cue 2 opens at 920 + 500 = 1420ms with RIGHT
    snap = engine.tick(1420);
    expect(snap.cueState).toBe('CUE_OPEN');
    expect(snap.currentCue?.side).toBe('RIGHT');

    const hit2 = engine.pushEvent(makeHit(3, 1720, 'RIGHT'));
    expect(hit2.accepted).toBe(true);
    expect(hit2.snapshot.status).toBe('PASSED');
    expect(hit2.snapshot.passed).toBe(true);
    expect(hit2.snapshot.validCount).toBe(2);
    expect(hit2.snapshot.avgLatencyMs).toBe(360); // (420 + 300) / 2
  });

  it('treats acting before cue opens as FALSE_START (MISS)', () => {
    const engine = createChallengeEngine(
      makeConfig({
        mode: 'RANDOM_REFLEX',
        targetCount: 3,
        maxDurationSec: 20,
        cueWindowMs: 1200,
        interCueDelayMs: 600,
        sidePolicy: 'RANDOM_CUE',
      }),
      { rng: () => 0.2, initialTimestampMs: 0 }
    );

    // At t=300ms we are in WAITING_INTER_CUE (cue opens at 600ms)
    const early = engine.pushEvent(makeHit(1, 300, 'LEFT'));
    expect(early.accepted).toBe(false);
    expect(early.feedback).toBe('FALSE_START');
    expect(early.snapshot.missCount).toBe(1);
    expect(early.snapshot.combo).toBe(0);
    expect(early.snapshot.validCount).toBe(0);
  });

  it('ends SURVIVAL at missLimit (default 3 misses)', () => {
    const engine = createChallengeEngine(
      makeConfig({
        mode: 'SURVIVAL',
        targetCount: 10,
        maxDurationSec: 30,
        cueWindowMs: 1000,
        interCueDelayMs: 200,
        sidePolicy: 'ANY',
      }),
      { initialTimestampMs: 0 }
    );

    // Cue 1: 200..1200 -> timeout at 1201
    let snap = engine.tick(1201);
    expect(snap.missCount).toBe(1);
    expect(snap.status).toBe('ACTIVE');

    // Cue 2: 1400..2400 -> timeout at 2401
    snap = engine.tick(2401);
    expect(snap.missCount).toBe(2);
    expect(snap.status).toBe('ACTIVE');

    // Cue 3: 2600..3600 -> timeout at 3601 -> missLimit 3 reached!
    snap = engine.tick(3601);
    expect(snap.missCount).toBe(3);
    expect(snap.status).toBe('FAILED');
    expect(snap.passed).toBe(false);
    expect(snap.finishReason).toBe('MISS_LIMIT_REACHED');
  });

  it('handles COMBO mode: resets combo on MISS and passes at comboTarget', () => {
    const engine = createChallengeEngine(
      makeConfig({
        mode: 'COMBO',
        targetCount: 3,
        comboTarget: 3,
        maxDurationSec: 30,
        sidePolicy: 'ANY',
      }),
      { initialTimestampMs: 0 }
    );

    engine.pushEvent(makeHit(1, 400, 'LEFT'));
    engine.pushEvent(makeHit(2, 800, 'RIGHT'));
    expect(engine.getSnapshot().combo).toBe(2);

    // Explicit MISS resets combo to 0, maxCombo stays 2
    engine.pushEvent({
      eventIndex: 3,
      timestampMs: 1200,
      side: 'LEFT',
      outcome: 'MISS',
      qualityScore: 0,
    });
    expect(engine.getSnapshot().combo).toBe(0);
    expect(engine.getSnapshot().maxCombo).toBe(2);
    expect(engine.getSnapshot().status).toBe('ACTIVE');

    // 3 consecutive hits reach comboTarget = 3
    engine.pushEvent(makeHit(4, 1600, 'LEFT'));
    engine.pushEvent(makeHit(5, 2000, 'RIGHT'));
    const final = engine.pushEvent(makeHit(6, 2400, 'LEFT'));
    expect(final.snapshot.combo).toBe(3);
    expect(final.snapshot.maxCombo).toBe(3);
    expect(final.snapshot.status).toBe('PASSED');
    expect(final.snapshot.finishReason).toBe('COMBO_TARGET_MET');
  });

  it('tightens cueWindowMs progressively in SPEED_UP mode', () => {
    const engine = createChallengeEngine(
      makeConfig({
        mode: 'SPEED_UP',
        targetCount: 4,
        maxDurationSec: 30,
        cueWindowMs: 2000,
        interCueDelayMs: 200,
        sidePolicy: 'ANY',
      }),
      { initialTimestampMs: 0 }
    );

    const initialWindow = engine.getSnapshot().currentCueWindowMs;
    expect(initialWindow).toBe(2000);

    engine.tick(200);
    engine.pushEvent(makeHit(1, 500, 'LEFT'));
    const afterFirst = engine.getSnapshot().currentCueWindowMs;
    expect(afterFirst).toBeLessThan(initialWindow);

    engine.tick(700);
    engine.pushEvent(makeHit(2, 900, 'RIGHT'));
    const afterSecond = engine.getSnapshot().currentCueWindowMs;
    expect(afterSecond).toBeLessThan(afterFirst);

    engine.tick(1100);
    engine.pushEvent(makeHit(3, 1300, 'LEFT'));
    engine.tick(1500);
    const done = engine.pushEvent(makeHit(4, 1700, 'RIGHT'));
    expect(done.snapshot.status).toBe('PASSED');
    expect(done.snapshot.validCount).toBe(4);
  });

  it('never counts UNSCORABLE (tracking loss) as MISS or breaks combo', () => {
    const engine = createChallengeEngine(
      makeConfig({
        mode: 'COMBO',
        targetCount: 3,
        comboTarget: 3,
        maxDurationSec: 30,
      }),
      { initialTimestampMs: 0 }
    );

    engine.pushEvent(makeHit(1, 300, 'LEFT'));
    engine.pushEvent(makeHit(2, 600, 'RIGHT'));

    const trackingLoss = engine.pushEvent({
      eventIndex: 3,
      timestampMs: 900,
      side: 'BOTH',
      outcome: 'UNSCORABLE',
      reason: 'OCCLUDED',
      qualityScore: 0,
    });

    expect(trackingLoss.accepted).toBe(false);
    expect(trackingLoss.feedback).toBe('UNSCORABLE');
    expect(trackingLoss.snapshot.missCount).toBe(0);
    expect(trackingLoss.snapshot.unscorableCount).toBe(1);
    expect(trackingLoss.snapshot.combo).toBe(2);

    const thirdHit = engine.pushEvent(makeHit(4, 1200, 'LEFT'));
    expect(thirdHit.snapshot.combo).toBe(3);
    expect(thirdHit.snapshot.status).toBe('PASSED');
  });

  it('prevents double-counting duplicate eventIndex, same-timestamp hits, and HELD_PEAK', () => {
    const engine = createChallengeEngine(
      makeConfig({
        mode: 'REP',
        targetCount: 3,
        maxDurationSec: 30,
      }),
      { initialTimestampMs: 0 }
    );

    // First valid hit
    const hit1 = engine.pushEvent(makeHit(1, 500, 'LEFT'));
    expect(hit1.accepted).toBe(true);
    expect(hit1.snapshot.validCount).toBe(1);

    // Duplicate eventIndex -> ignored
    const dupIdx = engine.pushEvent(makeHit(1, 600, 'LEFT'));
    expect(dupIdx.accepted).toBe(false);
    expect(dupIdx.feedback).toBe('DUPLICATE_IGNORED');
    expect(dupIdx.snapshot.validCount).toBe(1);

    // Same timestamp as last hit -> ignored
    const sameTs = engine.pushEvent(makeHit(2, 500, 'LEFT'));
    expect(sameTs.accepted).toBe(false);
    expect(sameTs.feedback).toBe('DUPLICATE_IGNORED');
    expect(sameTs.snapshot.validCount).toBe(1);

    // Held peak -> never counts multiple times
    const heldPeak = engine.pushEvent(makeHit(3, 800, 'LEFT', 0.9, 'HELD_PEAK'));
    expect(heldPeak.accepted).toBe(false);
    expect(heldPeak.feedback).toBe('DUPLICATE_IGNORED');
    expect(heldPeak.snapshot.validCount).toBe(1);
  });

  it('enforces PRECISION targetZone without immediate MISS for out-of-zone', () => {
    const engine = createChallengeEngine(
      makeConfig({
        mode: 'PRECISION',
        targetCount: 2,
        maxDurationSec: 20,
        targetZone: 0.75,
      }),
      { initialTimestampMs: 0 }
    );

    const outOfZone = engine.pushEvent(makeHit(1, 400, 'LEFT', 0.55));
    expect(outOfZone.accepted).toBe(false);
    expect(outOfZone.feedback).toBe('OUT_OF_ZONE');
    expect(outOfZone.snapshot.validCount).toBe(0);
    expect(outOfZone.snapshot.missCount).toBe(0);

    engine.pushEvent(makeHit(2, 800, 'LEFT', 0.85));
    const hit2 = engine.pushEvent(makeHit(3, 1200, 'RIGHT', 0.95));
    expect(hit2.snapshot.status).toBe('PASSED');
    expect(hit2.snapshot.qualityFactor).toBeCloseTo(0.9, 5);
  });

  it('handles RHYTHM cadenceBpm beat windows and TIME mode duration', () => {
    // 60 BPM = 1000ms per beat, cueWindowMs = 400ms -> beat 0: 0..400, beat 1: 1000..1400
    const rhythm = createChallengeEngine(
      makeConfig({
        mode: 'RHYTHM',
        motionId: 'HIGH_KNEE_RUN',
        targetCount: 2,
        maxDurationSec: 10,
        cadenceBpm: 60,
        cueWindowMs: 400,
      }),
      { initialTimestampMs: 0 }
    );

    // Beat 0 hit at 200ms
    const b0 = rhythm.pushEvent(makeHit(1, 200, 'LEFT'));
    expect(b0.accepted).toBe(true);
    expect(b0.snapshot.validCount).toBe(1);

    // Acting between beats at 700ms -> FALSE_START
    const early = rhythm.pushEvent(makeHit(2, 700, 'RIGHT'));
    expect(early.accepted).toBe(false);
    expect(early.feedback).toBe('FALSE_START');
    expect(early.snapshot.missCount).toBe(1);

    // Beat 1 opens at 1000ms -> hit at 1150ms
    rhythm.tick(1000);
    const b1 = rhythm.pushEvent(makeHit(3, 1150, 'RIGHT'));
    expect(b1.accepted).toBe(true);
    expect(b1.snapshot.status).toBe('PASSED');

    // TIME mode evaluates at maxDurationSec
    const timeEngine = createChallengeEngine(
      makeConfig({
        mode: 'TIME',
        targetCount: 2,
        maxDurationSec: 5,
      }),
      { initialTimestampMs: 0 }
    );
    timeEngine.pushEvent(makeHit(1, 1000, 'LEFT'));
    timeEngine.pushEvent(makeHit(2, 2000, 'RIGHT'));
    expect(timeEngine.getSnapshot().status).toBe('ACTIVE');
    const timeDone = timeEngine.tick(5000);
    expect(timeDone.status).toBe('PASSED');
    expect(timeDone.finishReason).toBe('TARGET_MET');
  });
});
