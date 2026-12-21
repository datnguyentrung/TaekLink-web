import { describe, expect, it } from 'vitest';
import { CHAPTER_CATALOG } from '../catalog/chapters';
import { HAZARD_CONFIG, rockStateAt, stepHazards } from '../climbing/hazards';
import {
  chapterToClimbLevel,
  createInitialClimbState,
  stepFixedTick,
  type ClimbInputState,
  type ClimbLevelDef,
} from '../climbing/physics';
import type { HazardDef } from '../contracts/adventure.types';

const NO_INPUT: ClimbInputState = { left: false, right: false, jumpHeld: false };

function levelWith(hazards: HazardDef[]): ClimbLevelDef {
  return {
    id: 'hz',
    floorY: 0,
    spawnX: 180,
    spawnY: -100,
    platforms: [{ id: 'p', x: 100, y: -100, width: 160 }],
    hazards,
    gate: { x: 0, y: -5000, width: 50, height: 60 },
  };
}

describe('hazards', () => {
  it('falling rock is a pure function of time: warn, fall, then gone', () => {
    const rock = { id: 'r', type: 'falling_rock', x: 180, topY: -400, groundY: -100, size: 24, periodMs: 3000 } as const;
    expect(rockStateAt(rock, 100).phase).toBe('warn');
    const falling = rockStateAt(rock, HAZARD_CONFIG.defaultRockTelegraphMs + 200);
    expect(falling.phase).toBe('fall');
    expect(falling.rect!.y).toBeGreaterThan(-400);
    expect(rockStateAt(rock, 2900).phase).toBe('idle');
  });

  it('wall spike knocks the player back, cancels grounding and grants brief immunity', () => {
    const level = levelWith([{ id: 's', type: 'wall_spike', x: 170, y: -140, width: 20, height: 60 }]);
    const world = createInitialClimbState(level);
    const ev = stepFixedTick(world, level, NO_INPUT);
    expect(ev.hazardHit).toBe(true);
    expect(world.player.grounded).toBe(false);
    expect(world.hazardImmuneMs).toBeGreaterThan(0);
    // immune: no second hit on the very next tick
    expect(stepFixedTick(world, level, NO_INPUT).hazardHit).toBe(false);
  });

  it('a falling rock only hurts while it overlaps the player', () => {
    const rock: HazardDef = { id: 'r', type: 'falling_rock', x: 180, topY: -400, groundY: -50, size: 30, periodMs: 3000 };
    const level = levelWith([rock]);
    const world = createInitialClimbState(level);
    let hit = false;
    for (let i = 0; i < 3 * 120 && !hit; i++) hit = stepFixedTick(world, level, NO_INPUT).hazardHit;
    expect(hit).toBe(true);
  });

  it('wind pushes airborne players only, and respects its band', () => {
    const wind: HazardDef = { id: 'w', type: 'wind', y: -200, height: 200, force: 100 };
    const level = levelWith([wind]);
    const world = createInitialClimbState(level);
    stepHazards([wind], world.player, 0, 100, 0);
    expect(world.player.vx).toBe(0); // grounded
    world.player.grounded = false;
    stepHazards([wind], world.player, 0, 1000, 0);
    expect(world.player.vx).toBeCloseTo(100);
    world.player.y = -500; // outside band
    world.player.vx = 0;
    stepHazards([wind], world.player, 0, 1000, 0);
    expect(world.player.vx).toBe(0);
  });

  it('shipped chapters keep hazards off platform landing zones', () => {
    for (const ch of Object.values(CHAPTER_CATALOG)) {
      const level = chapterToClimbLevel(ch);
      for (const hz of level.hazards ?? []) {
        if (hz.type !== 'wall_spike') continue;
        for (const pl of level.platforms) {
          const onSameBand = pl.y - 44 < hz.y + hz.height && pl.y > hz.y;
          if (!onSameBand) continue;
          // body span while standing anywhere on the platform (center may overhang by 0 px)
          const left = Math.max(0, pl.x - 13);
          const right = Math.min(360, pl.x + pl.width + 13);
          const intersects = left < hz.x + hz.width && right > hz.x;
          expect(intersects, `${hz.id} vs ${pl.id}`).toBe(false);
        }
      }
    }
  });
});
