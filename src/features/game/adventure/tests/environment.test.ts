import { describe, expect, it } from 'vitest';
import { ENV_CONFIG, environmentAt, zoneStrength } from '../climbing/environment';
import {
  createInitialClimbState,
  stepFixedTick,
  type ClimbInputState,
  type ClimbLevelDef,
  type ClimbPlatform,
} from '../climbing/physics';
import { CHAPTER_CATALOG } from '../catalog/chapters';

const NO_INPUT: ClimbInputState = { left: false, right: false, jumpHeld: false };

function level(plat: ClimbPlatform): ClimbLevelDef {
  return {
    id: 'env',
    floorY: 0,
    spawnX: 180,
    spawnY: plat.y,
    platforms: [plat],
    gate: { x: 0, y: -5000, width: 50, height: 60 },
  };
}

function slideDistance(type?: 'ice'): number {
  const lv = level({ id: 'p', x: 0, y: -100, width: 360, type });
  const w = createInitialClimbState(lv);
  for (let i = 0; i < 60; i++) stepFixedTick(w, lv, { left: false, right: true, jumpHeld: false });
  const x0 = w.player.x;
  for (let i = 0; i < 120; i++) stepFixedTick(w, lv, NO_INPUT);
  return w.player.x - x0;
}

describe('environment', () => {
  it('ice keeps momentum far longer than normal ground after releasing input', () => {
    const normal = slideDistance();
    const ice = slideDistance('ice');
    expect(ice).toBeGreaterThan(normal * 3);
  });

  it('landing on ice preserves part of the horizontal speed, normal ground resets it', () => {
    for (const type of ['ice', undefined] as const) {
      const lv = level({ id: 'p', x: 0, y: -100, width: 360, type });
      const w = createInitialClimbState(lv, { restorePos: { x: 100, y: -180 } });
      w.player.grounded = false;
      w.player.groundedPlatformId = null;
      w.player.vx = 100;
      let landed = false;
      for (let i = 0; i < 300 && !landed; i++) landed = stepFixedTick(w, lv, NO_INPUT).landed;
      expect(landed).toBe(true);
      if (type) expect(w.player.vx).toBeCloseTo(100 * ENV_CONFIG.iceLandingKeep, 0);
      else expect(w.player.vx).toBe(0);
    }
  });

  it('zones are full strength inside, feather out, and zero beyond', () => {
    const z = { id: 'z', type: 'fog', y: -500, height: 200 } as const;
    expect(zoneStrength(z, -400)).toBe(1);
    expect(zoneStrength(z, -500 - ENV_CONFIG.featherPx / 2)).toBeCloseTo(0.5);
    expect(zoneStrength(z, -500 - ENV_CONFIG.featherPx * 2)).toBe(0);
    expect(environmentAt(undefined, 0)).toEqual({ fog: 0, dark: 0 });
    expect(environmentAt([{ id: 'd', type: 'dark', y: 0, height: 10 }], 5).dark).toBe(1);
  });

  it('shipped chapters: ice only on mid-chapter platforms, never the gate platform', () => {
    for (const ch of Object.values(CHAPTER_CATALOG)) {
      const last = ch.platforms[ch.platforms.length - 1];
      expect(last.kind).toBe('checkpoint');
      expect(ch.platforms.filter((p) => p.kind === 'ice').every((p) => p.id !== last.id)).toBe(true);
    }
  });
});
