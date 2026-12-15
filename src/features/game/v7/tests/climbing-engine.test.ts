import { describe, expect, it } from 'vitest';
import {
  FALL_THRESHOLDS,
  JUMP_CONFIG,
  advanceClimbSimulation,
  cancelCharge,
  createInitialClimbState,
  getChargeBandColor,
  jumpPower,
  launch,
  stepFixedTick,
  type ClimbInputState,
  type ClimbLevelDef,
} from '../climbing/physics';
import { validateAllChapters, validateClimbLevel } from '../climbing/map-validator';

const NO_INPUT: ClimbInputState = { left: false, right: false, jumpHeld: false };

function makeTestLevel(overrides?: Partial<ClimbLevelDef>): ClimbLevelDef {
  return {
    id: 'test_chapter',
    floorY: 0,
    spawnX: 180,
    spawnY: 0,
    platforms: [
      { id: 'p1', x: 100, y: -120, width: 160, coins: 5 },
      { id: 'p2', x: 60, y: -260, width: 140, coins: 10 },
      { id: 'p3', x: 140, y: -420, width: 140, coins: 15, isGatePlatform: true },
    ],
    seals: [{ id: 'seal_1', x: 180, y: -155 }],
    gate: { x: 185, y: -480, width: 50, height: 60 },
    ...overrides,
  };
}

describe('V7 Climbing Physics', () => {
  it('computes exact JUMP_CONFIG constants and smoothstep jumpPower', () => {
    expect(JUMP_CONFIG.worldWidth).toBe(360);
    expect(JUMP_CONFIG.fixedDt).toBeCloseTo(1 / 120, 10);
    expect(JUMP_CONFIG.tapMs).toBe(100);
    expect(JUMP_CONFIG.maxHoldMs).toBe(950);
    expect(JUMP_CONFIG.minHeight).toBe(70);
    expect(JUMP_CONFIG.maxHeight).toBe(300);

    expect(jumpPower(0)).toBe(0);
    expect(jumpPower(100)).toBe(0);
    expect(jumpPower(525)).toBeCloseTo(0.5, 5); // midpoint of smoothstep(0.5) = 0.5
    expect(jumpPower(950)).toBe(1);
    expect(jumpPower(2000)).toBe(1);

    const tapLaunch = launch(50, 1);
    expect(tapLaunch.height).toBe(70);
    expect(tapLaunch.vx).toBe(100);
    expect(tapLaunch.vy).toBeCloseTo(-Math.sqrt(2 * 1200 * 70), 5);

    const maxLaunch = launch(950, -1);
    expect(maxLaunch.height).toBe(300);
    expect(maxLaunch.vx).toBe(-200);
    expect(maxLaunch.vy).toBeCloseTo(-Math.sqrt(2 * 1200 * 300), 5);

    expect(getChargeBandColor(0.1).band).toBe('green');
    expect(getChargeBandColor(0.3).band).toBe('yellow');
    expect(getChargeBandColor(0.6).band).toBe('orange');
    expect(getChargeBandColor(0.8).band).toBe('red');
    expect(getChargeBandColor(1).band).toBe('max');
  });

  it('maintains <= 3px apex parity across 30Hz, 60Hz, and 120Hz frame rates', () => {
    const level = makeTestLevel({ platforms: [], seals: [] });

    const measureApex = (frameDt: number) => {
      const world = createInitialClimbState(level);
      // Charge for 600ms then release straight up
      world.player.charging = true;
      world.player.chargeMs = 600;
      let minY = world.player.y;
      const totalSeconds = 1.6;
      const frames = Math.ceil(totalSeconds / frameDt);
      for (let i = 0; i < frames; i++) {
        advanceClimbSimulation(world, level, NO_INPUT, frameDt);
        if (world.player.y < minY) minY = world.player.y;
      }
      return -minY; // height above floorY=0
    };

    const apex120 = measureApex(1 / 120);
    const apex60 = measureApex(1 / 60);
    const apex30 = measureApex(1 / 30);

    const expectedHeight = launch(600, 0).height;
    expect(Math.abs(apex120 - expectedHeight)).toBeLessThanOrEqual(1);
    expect(Math.abs(apex60 - apex120)).toBeLessThanOrEqual(3);
    expect(Math.abs(apex30 - apex120)).toBeLessThanOrEqual(3);
  });

  it('never tunnels through thin one-way platforms at terminal velocity (1350 px/s)', () => {
    const level = makeTestLevel({
      platforms: [{ id: 'thin', x: 100, y: 0, width: 160, height: 4 }],
      floorY: 500,
      spawnY: -800,
    });
    const world = createInitialClimbState(level, { restorePos: { x: 180, y: -800 } });
    world.player.grounded = false;
    world.player.groundedPlatformId = null;
    world.player.vy = JUMP_CONFIG.terminalVy;
    world.player.fallStartY = -800;

    let landedOnThin = false;
    for (let i = 0; i < 120; i++) {
      const ev = stepFixedTick(world, level, NO_INPUT);
      if (ev.landed && world.player.groundedPlatformId === 'thin') {
        landedOnThin = true;
        break;
      }
    }

    expect(landedOnThin).toBe(true);
    expect(world.player.y).toBe(0);
    expect(world.player.vy).toBe(0);
  });

  it('passes through one-way platforms from below and resolves solid walls/ceilings', () => {
    const level = makeTestLevel({
      platforms: [
        { id: 'oneway', x: 100, y: -60, width: 160, solid: false },
        { id: 'ceiling', x: 100, y: -220, width: 160, height: 20, solid: true },
      ],
      floorY: 0,
      spawnX: 180,
      spawnY: 0,
    });
    const world = createInitialClimbState(level);
    world.player.charging = true;
    world.player.chargeMs = 950; // 300px jump height

    let passedOneWay = false;
    let hitCeiling = false;
    for (let i = 0; i < 120; i++) {
      stepFixedTick(world, level, NO_INPUT);
      if (world.player.y < -60) passedOneWay = true;
      // Ceiling bottom is -200, player height is 52 -> feet at -148
      if (world.player.y >= -148.5 && world.player.y <= -147.5 && world.player.vy >= 0) {
        hitCeiling = true;
      }
    }

    expect(passedOneWay).toBe(true);
    expect(hitCeiling).toBe(true);
  });

  it('triggers FALL_PANIC >= 340px, HARD_LAND >= 420px, and recovers <= 720ms', () => {
    const level = makeTestLevel({
      platforms: [],
      floorY: 0,
      spawnX: 180,
      spawnY: -500,
    });
    const world = createInitialClimbState(level, { restorePos: { x: 180, y: -500 } });
    world.player.grounded = false;
    world.player.groundedPlatformId = null;
    world.player.vy = 0;
    world.player.fallStartY = -500;

    let sawPanic = false;
    let sawHardLand = false;
    let hardLandDurationTicks = 0;

    for (let i = 0; i < 300; i++) {
      stepFixedTick(world, level, NO_INPUT);
      if (world.player.animState === 'FALL_PANIC') {
        expect(world.player.fallDistance).toBeGreaterThanOrEqual(FALL_THRESHOLDS.panicDistance);
        sawPanic = true;
      }
      if (world.player.animState === 'HARD_LAND' || world.player.animState === 'RECOVER') {
        sawHardLand = true;
        hardLandDurationTicks++;
      } else if (sawHardLand && world.player.animState === 'IDLE') {
        break;
      }
    }

    expect(sawPanic).toBe(true);
    expect(sawHardLand).toBe(true);
    const totalRecoverMs = (hardLandDurationTicks / 120) * 1000;
    expect(totalRecoverMs).toBeLessThanOrEqual(720);
  });

  it('cancels charge without jumping on cancelCharge and neutralizes opposing directions', () => {
    const level = makeTestLevel();
    const world = createInitialClimbState(level);

    // Hold jump + both directions
    stepFixedTick(world, level, { left: true, right: true, jumpHeld: true });
    expect(world.player.charging).toBe(true);

    // Cancel charge
    cancelCharge(world);
    expect(world.player.charging).toBe(false);
    expect(world.player.chargeMs).toBe(0);
    stepFixedTick(world, level, NO_INPUT);
    expect(world.player.grounded).toBe(true);
    expect(world.player.vy).toBe(0);
  });

  it('awards first-time platform coins only once and defers seal collection until safe landing', () => {
    const level = makeTestLevel({
      platforms: [{ id: 'p1', x: 120, y: -100, width: 120, coins: 12 }],
      seals: [{ id: 'seal_air', x: 180, y: -140 }],
    });
    const world = createInitialClimbState(level);

    // Launch straight up to touch seal in midair and land on p1
    world.player.charging = true;
    world.player.chargeMs = 450;

    let totalCoins = 0;
    let sealTriggerCount = 0;
    let sealTriggeredWhileGrounded = false;

    for (let i = 0; i < 200; i++) {
      const ev = stepFixedTick(world, level, NO_INPUT);
      totalCoins += ev.coinsEarned;
      if (ev.triggeredSealId) {
        sealTriggerCount++;
        sealTriggeredWhileGrounded = world.player.grounded;
      }
    }

    expect(totalCoins).toBe(12);
    expect(sealTriggerCount).toBe(1);
    expect(sealTriggeredWhileGrounded).toBe(true);

    // Jump again on p1 -> should not award coins or seal a second time
    world.player.charging = true;
    world.player.chargeMs = 150;
    for (let i = 0; i < 120; i++) {
      const ev = stepFixedTick(world, level, NO_INPUT);
      totalCoins += ev.coinsEarned;
      if (ev.triggeredSealId) sealTriggerCount++;
    }
    expect(totalCoins).toBe(12);
    expect(sealTriggerCount).toBe(1);
  });

  it('validates reachable vs unreachable platforms with map-validator', () => {
    const reachableLevel = makeTestLevel();
    const okRes = validateClimbLevel(reachableLevel);
    expect(okRes.valid).toBe(true);
    expect(okRes.unreachablePlatformIds).toEqual([]);
    expect(okRes.gateReachable).toBe(true);

    const unreachableLevel = makeTestLevel({
      platforms: [
        { id: 'p1', x: 100, y: -120, width: 160 },
        { id: 'too_high', x: 100, y: -500, width: 160 },
      ],
    });
    const badRes = validateClimbLevel(unreachableLevel);
    expect(badRes.valid).toBe(false);
    expect(badRes.unreachablePlatformIds).toContain('too_high');
  });

  it('uses 0-based 4x3 spritesheet frame indices across animation FSM states', () => {
    const level = makeTestLevel({ platforms: [], floorY: 0, spawnX: 180, spawnY: 0 });
    const world = createInitialClimbState(level);
    expect(world.player.animFrame).toBe(0); // IDLE

    // WALK: 1 -> 2 -> 1 -> 3
    const walkFrames = new Set<number>();
    for (let i = 0; i < 60; i++) {
      stepFixedTick(world, level, { left: false, right: true, jumpHeld: false });
      walkFrames.add(world.player.animFrame);
    }
    expect(walkFrames.has(1)).toBe(true);
    expect(walkFrames.has(2)).toBe(true);
    expect(walkFrames.has(3)).toBe(true);

    // CHARGE: 5 -> 6
    stepFixedTick(world, level, { left: false, right: false, jumpHeld: true });
    expect(world.player.animFrame).toBe(5);
    for (let i = 0; i < 20; i++) {
      stepFixedTick(world, level, { left: false, right: false, jumpHeld: true });
    }
    expect(world.player.animFrame).toBe(6);

    // ASCEND: 4
    stepFixedTick(world, level, NO_INPUT);
    expect(world.player.animState).toBe('ASCEND');
    expect(world.player.animFrame).toBe(4);

    // HARD_LAND: 10
    const highFall = createInitialClimbState(level, { restorePos: { x: 180, y: -500 } });
    highFall.player.grounded = false;
    highFall.player.groundedPlatformId = null;
    highFall.player.fallStartY = -500;
    let sawHardLandFrame10 = false;
    for (let i = 0; i < 200; i++) {
      stepFixedTick(highFall, level, NO_INPUT);
      if (highFall.player.animState === 'HARD_LAND') {
        expect(highFall.player.animFrame).toBe(10);
        sawHardLandFrame10 = true;
        break;
      }
    }
    expect(sawHardLandFrame10).toBe(true);
  });

  it('steers and flips facing in mid-air via directional or tiltDir input', () => {
    const level = makeTestLevel({ platforms: [], floorY: 0, spawnX: 180, spawnY: 0 });
    const world = createInitialClimbState(level);

    // Straight-up jump (dir = 0, vx = 0)
    world.player.charging = true;
    world.player.chargeMs = 600;
    stepFixedTick(world, level, NO_INPUT);
    expect(world.player.grounded).toBe(false);
    expect(world.player.vx).toBe(0);

    // Steer left via tiltDir in mid-air
    for (let i = 0; i < 24; i++) {
      stepFixedTick(world, level, { left: false, right: false, jumpHeld: false, tiltDir: -1 });
    }
    expect(world.player.vx).toBeLessThan(-50);
    expect(world.player.vx).toBeGreaterThanOrEqual(-JUMP_CONFIG.walkSpeed * 1.4);
    expect(world.player.facing).toBe(-1);

    // Steer right via button input in mid-air
    for (let i = 0; i < 60; i++) {
      stepFixedTick(world, level, { left: false, right: true, jumpHeld: false });
    }
    expect(world.player.vx).toBeGreaterThan(50);
    expect(world.player.vx).toBeLessThanOrEqual(JUMP_CONFIG.walkSpeed * 1.4);
    expect(world.player.facing).toBe(1);
  });

  it('keeps atBossGate true even on 0-tick frames (high-refresh-rate monitors)', () => {
    const level = makeTestLevel();
    const world = createInitialClimbState(level, { restorePos: { x: 210, y: -420 } });
    // First call with small dt (< 1/120s) runs 0 fixed ticks
    const ev = advanceClimbSimulation(world, level, NO_INPUT, 0.002);
    expect(ev.atBossGate).toBe(true);
  });

  it('verifies all 3 chapters in catalog/chapters.ts are 100% reachable with physics solver', () => {
    const results = validateAllChapters();
    expect(results).toHaveLength(3);
    for (const res of results) {
      expect(res.issues, `Chapter ${res.chapterId} issues: ${res.issues.join('; ')}`).toEqual([]);
      expect(res.valid).toBe(true);
      expect(res.unreachablePlatformIds).toEqual([]);
      expect(res.gateReachable).toBe(true);
    }
  });
});
