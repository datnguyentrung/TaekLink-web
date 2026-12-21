import { describe, expect, it } from 'vitest';
import { CLIMB_MODES, sampleSpeedMult } from '../catalog/climb-modes';
import {
  PLAYER_FLOOR_BOTTOM_OFFSET,
  SPIKE_BOTTOM_OFFSET,
  VIEWPORT_TOP_MARGIN,
  worldToScreenY,
} from '../climbing/camera-strategy';
import { createRiseState, spikeGapPx, stepRise } from '../climbing/hazard-rise';
import {
  PLAYER_HITBOX,
  advanceClimbSimulation,
  createInitialClimbState,
  resizeClimbViewport,
  stepFixedTick,
  type ClimbInputState,
  type ClimbLevelDef,
} from '../climbing/physics';

const NO_INPUT: ClimbInputState = { left: false, right: false, jumpHeld: false };

function simpleLevel(): ClimbLevelDef {
  return {
    id: 'rise_test',
    floorY: 0,
    spawnX: 180,
    spawnY: 0,
    platforms: [
      { id: 'p1', x: 60, y: -120, width: 240, coins: 5 },
      { id: 'p2', x: 60, y: -260, width: 240, coins: 5 },
      { id: 'p3', x: 60, y: -420, width: 240, coins: 5 },
      { id: 'p4', x: 60, y: -580, width: 240, coins: 5 },
    ],
    gate: { x: 185, y: -1200, width: 50, height: 60 },
  };
}

describe('hazard-rise · unit', () => {
  it('RUSH rises continuously by deltaTime (slow at start, faster later) regardless of player state', () => {
    const state = createRiseState('RUSH', 64);
    const start = state.spikeY;
    for (let i = 0; i < 120 * 5; i++) stepRise(state, 1 / 120, -9999);
    const riseFirst5s = start - state.spikeY;
    expect(riseFirst5s).toBeGreaterThan(80);
    expect(state.dead).toBe(false);

    const mid = state.spikeY;
    for (let i = 0; i < 120 * 25; i++) stepRise(state, 1 / 120, -9999);
    const avgRateFirst5s = riseFirst5s / 5;
    const avgRateLater = (mid - state.spikeY) / 25;
    expect(avgRateLater).toBeGreaterThan(avgRateFirst5s);
  });

  it('ASCENSION does not rise by time alone', () => {
    const state = createRiseState('ASCENSION', 64);
    const start = state.spikeY;
    for (let i = 0; i < 600; i++) stepRise(state, 1 / 120, 0);
    expect(state.spikeY).toBe(start);
    expect(state.dead).toBe(false);
  });

  it('kills on spike contact or crossing deathLineY and freezes after death', () => {
    const state = createRiseState('ASCENSION', 64);
    expect(spikeGapPx(state, 0)).toBe(64);
    stepRise(state, 1 / 120, 64);
    expect(state.dead).toBe(true);

    const frozenY = state.spikeY;
    stepRise(state, 1, -900);
    expect(state.spikeY).toBe(frozenY);
  });

  it('keeps speedCurve sampling monotonic/piecewise-linear', () => {
    const curve = CLIMB_MODES.RUSH.speedCurve;
    expect(sampleSpeedMult(curve, 0)).toBeCloseTo(0.75);
    expect(sampleSpeedMult(curve, 1800)).toBeCloseTo(2.8);
    expect(sampleSpeedMult(curve, 1000)).toBeGreaterThan(sampleSpeedMult(curve, 300));
    expect(sampleSpeedMult(curve, 5000)).toBeCloseTo(2.8);
  });
});

describe('Rush Mode (Truy đuổi) integration', () => {
  it('shows spikes at bottom of viewport on frame 1 and kills when standing still for 10s', () => {
    const level = simpleLevel();
    const world = createInitialClimbState(level, { mode: 'RUSH', viewportHeight: 570 });

    // Frame 1: spike bar is flush at bottom of viewport
    expect(worldToScreenY(world.rise.spikeY, world.cameraY)).toBeCloseTo(
      570 - SPIKE_BOTTOM_OFFSET,
      5,
    );
    expect(worldToScreenY(world.player.y, world.cameraY)).toBeCloseTo(
      570 - PLAYER_FLOOR_BOTTOM_OFFSET,
      5,
    );

    const startCamY = world.cameraY;
    const startSpikeY = world.rise.spikeY;

    // Stand still for 10 seconds
    let died = false;
    for (let i = 0; i < 120 * 10; i++) {
      const ev = stepFixedTick(world, level, NO_INPUT);
      if (ev.diedOnSpikes) {
        died = true;
        break;
      }
    }

    expect(died).toBe(true);
    expect(world.rise.dead).toBe(true);
    expect(world.cameraY).toBeLessThan(startCamY);
    expect(world.rise.spikeY).toBeLessThan(startSpikeY);
    // Camera followed spikes 1:1
    expect(worldToScreenY(world.rise.spikeY, world.cameraY)).toBeCloseTo(
      570 - SPIKE_BOTTOM_OFFSET,
      5,
    );
  });

  it('does NOT follow fast-climbing player and clamps player inside top of viewport', () => {
    const level = simpleLevel();
    const world = createInitialClimbState(level, { mode: 'RUSH', viewportHeight: 570 });
    const startCamY = world.cameraY;

    // Simulate max-speed upward launch from floor
    world.player.charging = true;
    world.player.chargeMs = 950;
    stepFixedTick(world, level, NO_INPUT);

    // Run 1.5s while jumping repeatedly at max charge
    for (let i = 0; i < 180; i++) {
      if (world.player.grounded) {
        world.player.charging = true;
        world.player.chargeMs = 950;
      }
      stepFixedTick(world, level, NO_INPUT);

      // Player feet never exit top of viewport
      const screenFeetY = worldToScreenY(world.player.y, world.cameraY);
      expect(screenFeetY).toBeGreaterThanOrEqual(
        PLAYER_HITBOX.height + VIEWPORT_TOP_MARGIN - 1e-4,
      );
    }

    // Camera moved ONLY by spike rise (~1.5s * 38px/s * ~0.77 mult = ~44px), NOT pulled up to player's height!
    const camRise = startCamY - world.cameraY;
    expect(camRise).toBeGreaterThan(35);
    expect(camRise).toBeLessThan(55);
  });

  it('keeps spikes flush at bottom on viewport resize', () => {
    const level = simpleLevel();
    const world = createInitialClimbState(level, { mode: 'RUSH', viewportHeight: 570 });
    resizeClimbViewport(world, 720);
    expect(worldToScreenY(world.rise.spikeY, world.cameraY)).toBeCloseTo(
      720 - SPIKE_BOTTOM_OFFSET,
      5,
    );
    resizeClimbViewport(world, 450);
    expect(worldToScreenY(world.rise.spikeY, world.cameraY)).toBeCloseTo(
      450 - SPIKE_BOTTOM_OFFSET,
      5,
    );
  });
});

describe('Ascension Mode (Chinh phục) integration', () => {
  it('shows spikes at bottom on frame 1 and stays completely still when standing for 10s', () => {
    const level = simpleLevel();
    const world = createInitialClimbState(level, { mode: 'ASCENSION', viewportHeight: 570 });

    const startCamY = world.cameraY;
    const startSpikeY = world.rise.spikeY;
    expect(worldToScreenY(startSpikeY, startCamY)).toBeCloseTo(570 - SPIKE_BOTTOM_OFFSET, 5);

    for (let i = 0; i < 120 * 10; i++) {
      const ev = stepFixedTick(world, level, NO_INPUT);
      expect(ev.diedOnSpikes).toBe(false);
    }

    expect(world.cameraY).toBe(startCamY);
    expect(world.rise.spikeY).toBe(startSpikeY);
    expect(world.rise.dead).toBe(false);
  });

  it('advances camera and spikes when climbing above threshold, and never lowers on fall', () => {
    const level = simpleLevel();
    const fallLevel: ClimbLevelDef = { ...level, platforms: [] };
    const world = createInitialClimbState(fallLevel, { mode: 'ASCENSION', viewportHeight: 570 });

    // Launch player high above follow threshold
    world.player.grounded = false;
    world.player.groundedPlatformId = null;
    world.player.y = -400;
    world.player.vy = -500;

    let minCam = world.cameraY;
    let minSpike = world.rise.spikeY;
    for (let i = 0; i < 60; i++) {
      stepFixedTick(world, fallLevel, NO_INPUT);
      expect(world.cameraY).toBeLessThanOrEqual(minCam + 1e-6);
      expect(world.rise.spikeY).toBeLessThanOrEqual(minSpike + 1e-6);
      minCam = Math.min(minCam, world.cameraY);
      minSpike = Math.min(minSpike, world.rise.spikeY);
    }

    expect(minCam).toBeLessThan(-500);
    expect(minSpike).toBeLessThan(168);

    // Now let player fall from high altitude (vy = 0) — camera & spikes must NOT move down, and deep fall kills
    world.player.vy = 0;
    const frozenCam = world.cameraY;
    const frozenSpike = world.rise.spikeY;
    let died = false;
    for (let i = 0; i < 300; i++) {
      const ev = advanceClimbSimulation(world, fallLevel, NO_INPUT, 1 / 60);
      expect(world.cameraY).toBeLessThanOrEqual(frozenCam + 1e-6);
      expect(world.rise.spikeY).toBeLessThanOrEqual(frozenSpike + 1e-6);
      if (ev.diedOnSpikes) {
        died = true;
        break;
      }
    }
    expect(died).toBe(true);
  });
});
