import { describe, expect, it } from 'vitest';
import { modifierEffects, sanitizeModifiers } from '../catalog/climb-modifiers';
import { createRiseState, stepRise } from '../climbing/hazard-rise';
import { applyLevelModifiers } from '../climbing/modifiers';
import { createInitialClimbState, stepFixedTick, type ClimbLevelDef } from '../climbing/physics';

const level: ClimbLevelDef = {
  id: 'm',
  floorY: 0,
  spawnX: 180,
  spawnY: -100,
  platforms: [
    { id: 'floor', x: 0, y: 0, width: 360 },
    { id: 'a', x: 100, y: -100, width: 160, coins: 10 },
    { id: 'mv', x: 100, y: -200, width: 80, type: 'moving', motion: { amp: 10, periodMs: 2000 } },
    { id: 'gate', x: 100, y: -300, width: 100, isGatePlatform: true },
  ],
  gate: { x: 120, y: -364, width: 56, height: 64 },
};

describe('challenge modifiers', () => {
  it('sanitizes stale / duplicate ids and computes effects', () => {
    expect(sanitizeModifiers(['SLIPPERY', 'SLIPPERY', 'NOPE', 3])).toEqual(['SLIPPERY']);
    expect(sanitizeModifiers('x')).toEqual([]);
    expect(modifierEffects([])).toEqual({ riseSpeedMult: 1, coinMult: 1 });
    const e = modifierEffects(['FAST_SPIKES', 'FRAGILE']);
    expect(e.riseSpeedMult).toBe(1.4);
    expect(e.coinMult).toBeCloseTo(1.65);
  });

  it('SLIPPERY makes plain platforms ice but leaves floor, gate and moving alone', () => {
    const out = applyLevelModifiers(level, ['SLIPPERY']);
    const t = Object.fromEntries(out.platforms.map((p) => [p.id, p.type]));
    expect(t).toEqual({ floor: undefined, a: 'ice', mv: 'moving', gate: undefined });
  });

  it('FRAGILE wins over SLIPPERY and no modifiers returns the same level', () => {
    const both = applyLevelModifiers(level, ['SLIPPERY', 'FRAGILE']);
    expect(both.platforms.find((p) => p.id === 'a')?.type).toBe('crumble');
    expect(applyLevelModifiers(level, [])).toBe(level);
  });

  it('FAST_SPIKES makes the spike bar rise faster in Rush mode', () => {
    const slow = createRiseState('RUSH', 64, 1);
    const fast = createRiseState('RUSH', 64, 1.4);
    for (let i = 0; i < 240; i++) {
      stepRise(slow, 1 / 120, -9999);
      stepRise(fast, 1 / 120, -9999);
    }
    expect(fast.spikeY).toBeLessThan(slow.spikeY);
  });

  it('coin multiplier scales first-visit rewards', () => {
    const lv: ClimbLevelDef = { ...level, spawnX: 180, spawnY: 0 };
    const w = createInitialClimbState(lv, { coinMult: 1.5, restorePos: { x: 180, y: -180 } });
    w.player.grounded = false;
    w.player.groundedPlatformId = null;
    let coins = 0;
    for (let i = 0; i < 300 && coins === 0; i++) coins = stepFixedTick(w, lv, { left: false, right: false, jumpHeld: false }).coinsEarned;
    expect(coins).toBe(15);
  });
});
