import { describe, expect, it } from 'vitest';
import { BossSimulation } from '../boss/BossSimulation';
import { CHAPTER_CATALOG } from '../catalog/chapters';
import { createInitialRunBuild, TECHNIQUE_CATALOG } from '../catalog/skills';

const STILL = { moveX: 0, moveY: 0 };
const MOVING = { moveX: 1, moveY: 0 };

function createSim() {
  const build = createInitialRunBuild(100);
  build.techniques = ['tolo', 'side', 'shot'];
  const sim = new BossSimulation({
    boss: { ...CHAPTER_CATALOG.ch1_dojo.boss, rocks: [], moveSpeed: 0 }, build, seed: 42,
  });
  sim.player.x = sim.boss.x;
  sim.player.y = sim.boss.y + sim.player.r + sim.boss.r + 110;
  sim.nextShot = 0;
  sim.nextBasicShot = 0;
  return sim;
}

describe('Boss basic ranged attack', () => {
  it('fires during melee recovery and cooldown, then prioritizes a ready technique', () => {
    const sim = createSim();
    sim.step(0.01, STILL);
    expect(sim.action?.id).toBe('side');
    sim.step(0.17, STILL);
    expect(sim.action).toBeNull();
    expect(sim.nextShot).toBeGreaterThan(0);
    expect(sim.player.cooldowns.side).toBeGreaterThan(0);
    expect(sim.shots).toHaveLength(1);
    expect(sim.shots[0].damage).toBe(TECHNIQUE_CATALOG.shot.damage);
    expect(sim.nextBasicShot).toBe(TECHNIQUE_CATALOG.shot.rate);
    sim.player.cooldowns.side = 0;
    sim.nextShot = 0;
    sim.nextBasicShot = 0;
    sim.step(0.01, STILL);
    expect(sim.action?.id).toBe('side');
    expect(sim.shots).toHaveLength(1);
  });

  it('moves and repeatedly fires at the normal cadence, damaging Boss and gaining KI', () => {
    const sim = createSim();
    const startX = sim.player.x;
    sim.step(0.01, MOVING);
    expect(sim.player.x).toBeGreaterThan(startX);
    expect(sim.action).toBeNull();
    expect(sim.shots).toHaveLength(1);
    const shotTimer = sim.nextBasicShot;
    sim.step(0.1, MOVING);
    expect(sim.nextBasicShot).toBeCloseTo(shotTimer - 0.1);
    expect(sim.shots).toHaveLength(1);
    for (let i = 0; i < 45; i++) sim.step(0.02, { moveX: i % 2 ? 1 : -1, moveY: 0 });
    expect(sim.boss.hp).toBeLessThan(sim.boss.maxHp);
    expect(sim.player.ki).toBeGreaterThan(0);
    expect(sim.nextBasicShot).toBeGreaterThan(0.4); // a second shot fired while moving
    expect(sim.player.cooldowns.side).toBeUndefined();
  });

  it.each([87, 231])('does not fire outside the shot band (gap %s)', (gap) => {
    const sim = createSim();
    sim.player.y = sim.boss.y + sim.player.r + sim.boss.r + gap;
    sim.step(0.001, MOVING);
    expect(sim.shots).toHaveLength(0);
  });

  it('keeps rock blocking and allows pierce while moving', () => {
    const sim = createSim();
    (sim.rocks as Array<{ x: number; y: number; r: number }>).push({ x: sim.boss.x, y: sim.boss.y + 65, r: 10 });
    sim.step(0.01, MOVING);
    expect(sim.shots).toHaveLength(0);
    sim.player.pierce = true;
    sim.step(0.01, MOVING);
    expect(sim.shots).toHaveLength(1);
    expect(sim.shots[0].pierce).toBe(true);
  });

  it('does not replace melee practice with shots', () => {
    const sim = createSim();
    sim.startPractice('side');
    sim.nextBasicShot = 0;
    sim.step(0.01, MOVING);
    expect(sim.shots).toHaveLength(0);
  });

  it.each(['paused', 'cinematic', 'victory', 'defeat'] as const)('does not fire in %s mode', (mode) => {
    const sim = createSim();
    sim.mode = mode;
    sim.step(0.1, MOVING);
    expect(sim.shots).toHaveLength(0);
  });

  it('resets the ranged cadence on retry', () => {
    const sim = createSim();
    sim.step(0.01, MOVING);
    sim.resetForRetry(createInitialRunBuild(100));
    expect(sim.nextBasicShot).toBe(0.35);
    expect(sim.shots).toHaveLength(0);
  });
});
