import { describe, expect, it } from 'vitest';
import {
  createPunchTargetEngine,
  PUNCH_TARGET_RD_STATUS,
  type PunchFrame,
} from '../../../../motion-core/punch';
import { computeTorsoBox, torsoRelativeToFrame, type NormalizedPoint2D } from '../virtual-target';

function createBaseLandmarks(): NormalizedPoint2D[] {
  const pts: NormalizedPoint2D[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
  // Front-facing torso box: aspect = 9/16 (0.5625)
  // shoulderMid = (0.5, 0.34), hipMid = (0.5, 0.58), torsoLength = 0.24
  pts[11] = { x: 0.6, y: 0.34 }; // left shoulder
  pts[12] = { x: 0.4, y: 0.34 }; // right shoulder
  pts[23] = { x: 0.58, y: 0.58 }; // left hip
  pts[24] = { x: 0.42, y: 0.58 }; // right hip

  // Guard (retracted/armed) arm positions: wrist close to shoulder (< 0.58 torso)
  pts[13] = { x: 0.64, y: 0.42 }; // left elbow
  pts[15] = { x: 0.62, y: 0.38 }; // left wrist
  pts[14] = { x: 0.36, y: 0.42 }; // right elbow
  pts[16] = { x: 0.38, y: 0.38 }; // right wrist
  return pts;
}

function makeFrame(t: number, pts: NormalizedPoint2D[]): PunchFrame {
  return {
    t,
    aspect: 9 / 16,
    people: [pts.map((p) => ({ ...p, visibility: 0.95, presence: 0.95 }))],
  };
}

describe('PUNCH_TARGET R&D engine', () => {
  it('exposes EXPERIMENTAL_R_AND_D status and respects feature flag disabled state', () => {
    expect(PUNCH_TARGET_RD_STATUS).toBe('EXPERIMENTAL_R_AND_D');
    const engine = createPunchTargetEngine({ enabled: false });
    const sample = engine.push(makeFrame(100, createBaseLandmarks()));
    expect(sample.phase).toBe('lost');
    expect(sample.issue).toContain('PUNCH_TARGET');
    expect(sample.events).toHaveLength(0);
  });

  it('scores a valid punch trajectory on the designated side and records kinematic latency without force claims', () => {
    const engine = createPunchTargetEngine({
      enabled: true,
      targetConfig: {
        baseTtlMs: 3000,
        interCueDelayMs: 100,
        selectionMode: 'SEQUENTIAL',
        zones: [
          { id: 'left-zone', position: { dx: 1.05, dy: -0.25 }, radius: 0.35, limb: 'LEFT_HAND' },
          { id: 'right-zone', position: { dx: -1.05, dy: -0.25 }, radius: 0.35, limb: 'RIGHT_HAND' },
        ],
      },
    });

    const base = createBaseLandmarks();
    const torso = computeTorsoBox(base, 9 / 16)!;
    const targetCenter = torsoRelativeToFrame({ dx: 1.05, dy: -0.25 }, torso);

    // Frame 1: arm at guard -> armed
    const s1 = engine.push(makeFrame(0, base));
    expect(s1.phase).toBe('ready');
    expect(engine.getActiveTarget()?.id).toBe('left-zone');

    // Frame 2: fast left wrist extension toward target
    const mid = createBaseLandmarks();
    mid[13] = { x: 0.68, y: 0.36 };
    mid[15] = {
      x: (base[15].x + targetCenter.x) / 2,
      y: (base[15].y + targetCenter.y) / 2,
    };
    engine.push(makeFrame(60, mid));

    // Frame 3: left wrist reaches target center with high extension velocity
    const hit = createBaseLandmarks();
    hit[13] = { x: 0.7, y: 0.35 };
    hit[15] = { ...targetCenter };
    const s3 = engine.push(makeFrame(120, hit));

    expect(s3.events).toHaveLength(1);
    const ev = s3.events[0];
    expect(ev.outcome).toBe('HIT');
    expect(ev.side).toBe('LEFT');
    expect(ev.latencyMs).toBe(120);
    expect(ev.qualityScore).toBeGreaterThan(0);
    expect('force' in ev).toBe(false);
    expect('impact' in ev).toBe(false);
  });

  it('rejects wrong side punch without consuming the active target', () => {
    const engine = createPunchTargetEngine({
      enabled: true,
      targetConfig: {
        baseTtlMs: 3000,
        selectionMode: 'SEQUENTIAL',
        zones: [
          { id: 'left-only', position: { dx: 1.05, dy: -0.25 }, radius: 0.35, limb: 'LEFT_HAND' },
        ],
      },
    });

    const base = createBaseLandmarks();
    const torso = computeTorsoBox(base, 9 / 16)!;
    const leftTargetCenter = torsoRelativeToFrame({ dx: 1.05, dy: -0.25 }, torso);

    // Arm both hands
    engine.push(makeFrame(0, base));

    // Punch with RIGHT hand into left target zone
    const rightPunch = createBaseLandmarks();
    rightPunch[14] = { x: 0.55, y: 0.35 };
    rightPunch[16] = { ...leftTargetCenter };
    const s = engine.push(makeFrame(80, rightPunch));

    expect(s.events).toHaveLength(0);
    expect(engine.getActiveTarget()?.id).toBe('left-only');
    expect(engine.getTargetState().hits).toBe(0);
  });

  it('rejects holding wrist stationary inside the target zone', () => {
    const engine = createPunchTargetEngine({
      enabled: true,
      targetConfig: {
        baseTtlMs: 3000,
        selectionMode: 'SEQUENTIAL',
        zones: [
          { id: 'left-zone', position: { dx: 1.05, dy: -0.25 }, radius: 0.35, limb: 'LEFT_HAND' },
        ],
      },
    });

    const held = createBaseLandmarks();
    const torso = computeTorsoBox(held, 9 / 16)!;
    const targetCenter = torsoRelativeToFrame({ dx: 1.05, dy: -0.25 }, torso);
    // Start with wrist already extended inside the target
    held[13] = { x: 0.7, y: 0.35 };
    held[15] = { ...targetCenter };

    for (let t = 0; t <= 400; t += 50) {
      const sample = engine.push(makeFrame(t, held));
      expect(sample.events).toHaveLength(0);
    }
    expect(engine.getTargetState().hits).toBe(0);
  });

  it('requires mandatory re-arm (retracting to guard) before scoring the next hit', () => {
    const engine = createPunchTargetEngine({
      enabled: true,
      targetConfig: {
        baseTtlMs: 3000,
        interCueDelayMs: 50,
        selectionMode: 'SEQUENTIAL',
        zones: [
          { id: 'left-1', position: { dx: 1.05, dy: -0.25 }, radius: 0.35, limb: 'LEFT_HAND' },
          { id: 'left-2', position: { dx: 1.05, dy: -0.05 }, radius: 0.35, limb: 'LEFT_HAND' },
        ],
      },
    });

    const base = createBaseLandmarks();
    const torso = computeTorsoBox(base, 9 / 16)!;
    const target1 = torsoRelativeToFrame({ dx: 1.05, dy: -0.25 }, torso);
    const target2 = torsoRelativeToFrame({ dx: 1.05, dy: -0.05 }, torso);

    // 1. Arm and score first punch
    engine.push(makeFrame(0, base));
    const p1 = createBaseLandmarks();
    p1[13] = { x: 0.7, y: 0.35 };
    p1[15] = { ...target1 };
    const s1 = engine.push(makeFrame(80, p1));
    expect(s1.events.map((e) => e.outcome)).toEqual(['HIT']);

    // 2. Advance past inter-cue delay so left-2 spawns, WITHOUT retracting left wrist
    const noRearm = createBaseLandmarks();
    noRearm[13] = { x: 0.7, y: 0.38 };
    noRearm[15] = { ...target2 };
    const s2 = engine.push(makeFrame(160, noRearm));
    expect(engine.getActiveTarget()?.id).toBe('left-2');
    expect(s2.events).toHaveLength(0);
    expect(engine.getTargetState().hits).toBe(1);

    // 3. Retract left wrist to guard (re-arm), then punch left-2
    engine.push(makeFrame(220, base));
    const p2 = createBaseLandmarks();
    p2[13] = { x: 0.7, y: 0.38 };
    p2[15] = { ...target2 };
    const s3 = engine.push(makeFrame(290, p2));
    expect(s3.events.map((e) => e.outcome)).toEqual(['HIT']);
    expect(engine.getTargetState().hits).toBe(2);
  });
});
