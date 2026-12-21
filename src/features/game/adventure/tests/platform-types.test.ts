import { describe, expect, it } from 'vitest';
import {
  PLATFORM_CONFIG,
  createInitialClimbState,
  stepFixedTick,
  type ClimbInputState,
  type ClimbLevelDef,
  type ClimbPlatform,
} from '../climbing/physics';

const NO_INPUT: ClimbInputState = { left: false, right: false, jumpHeld: false };

function levelWith(plat: ClimbPlatform): ClimbLevelDef {
  return {
    id: 'plat_test',
    floorY: 0,
    spawnX: plat.x + plat.width / 2,
    spawnY: plat.y,
    platforms: [plat],
    gate: { x: 0, y: -5000, width: 50, height: 60 },
  };
}

function run(world: ReturnType<typeof createInitialClimbState>, level: ClimbLevelDef, ms: number) {
  for (let i = 0; i < (ms / 1000) * 120; i++) stepFixedTick(world, level, NO_INPUT);
}

describe('platform types', () => {
  it('moving platform carries the rider horizontally', () => {
    const level = levelWith({
      id: 'm', x: 100, y: -100, width: 120, type: 'moving', motion: { amp: 30, periodMs: 2000 },
    });
    const world = createInitialClimbState(level);
    const x0 = world.player.x;
    run(world, level, 500); // quarter period -> offset ~ +amp
    expect(world.player.grounded).toBe(true);
    expect(world.player.x - x0).toBeGreaterThan(25);
    expect(world.live[0].x).toBeGreaterThan(125);
  });

  it('crumble platform breaks after standing, dropping the player, then respawns', () => {
    const level = levelWith({ id: 'c', x: 100, y: -100, width: 120, type: 'crumble' });
    const world = createInitialClimbState(level);
    run(world, level, PLATFORM_CONFIG.crumbleStandMs - 100);
    expect(world.player.grounded).toBe(true);
    run(world, level, 300);
    expect(world.live).toHaveLength(0);
    expect(world.player.grounded).toBe(false);
    run(world, level, PLATFORM_CONFIG.crumbleRespawnMs + 100);
    expect(world.live).toHaveLength(1);
  });

  it('bounce pad launches the player back up instead of grounding', () => {
    const level = levelWith({ id: 'b', x: 100, y: -100, width: 120, type: 'bounce' });
    const world = createInitialClimbState(level, { restorePos: { x: 160, y: -260 } });
    world.player.grounded = false;
    world.player.groundedPlatformId = null;
    let bounced = false;
    for (let i = 0; i < 600 && !bounced; i++) {
      const ev = stepFixedTick(world, level, NO_INPUT);
      if (ev.landed) bounced = world.player.vy < 0 && !world.player.grounded;
    }
    expect(bounced).toBe(true);
    let minY = world.player.y;
    for (let i = 0; i < 600; i++) {
      stepFixedTick(world, level, NO_INPUT);
      minY = Math.min(minY, world.player.y);
    }
    expect(-100 - minY).toBeGreaterThan(PLATFORM_CONFIG.bounceHeight * 0.9);
  });
});
