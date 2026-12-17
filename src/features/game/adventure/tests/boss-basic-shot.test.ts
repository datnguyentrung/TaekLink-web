import { describe, expect, it } from 'vitest';
import { BossSimulation } from '../boss/BossSimulation';
import { CHAPTER_CATALOG } from '../catalog/chapters';
import { createInitialRunBuild } from '../catalog/skills';

const STILL = { moveX: 0, moveY: 0 };
const MOVING = { moveX: 1, moveY: 0 };

function createSim(autoBasicEnabled = false) {
  const build = createInitialRunBuild(100);
  build.techniques = ['tolo', 'side'];
  const sim = new BossSimulation({
    boss: { ...CHAPTER_CATALOG.ch1_dojo.boss, rocks: [], moveSpeed: 0 },
    build,
    loadout: ['tolo', 'side'],
    autoBasicEnabled,
    seed: 42,
  });
  sim.player.x = sim.boss.x;
  sim.player.y = sim.boss.y + sim.player.r + sim.boss.r + 110;
  sim.nextBasicShot = 0;
  return sim;
}

describe('Boss optional autoBasicEnabled in Hybrid Combat V2', () => {
  it('is disabled by default and does not fire automatically when moving or idle', () => {
    const sim = createSim(false);
    sim.step(0.1, MOVING);
    sim.step(0.1, STILL);
    expect(sim.shots).toHaveLength(0);
    expect(sim.boss.hp).toBe(sim.boss.maxHp);
  });

  it('fires basic shots when autoBasicEnabled is true and player moves within range', () => {
    const sim = createSim(true);
    const startX = sim.player.x;
    sim.step(0.01, MOVING);
    expect(sim.player.x).toBeGreaterThan(startX);
    expect(sim.shots).toHaveLength(1);
    const shotTimer = sim.nextBasicShot;
    sim.step(0.05, MOVING);
    expect(sim.nextBasicShot).toBeCloseTo(shotTimer - 0.05);
    for (let i = 0; i < 45; i++) sim.step(0.02, { moveX: i % 2 ? 1 : -1, moveY: 0 });
    expect(sim.boss.hp).toBeLessThan(sim.boss.maxHp);
    expect(sim.player.ki).toBeGreaterThan(0);
  });

  it('does not fire outside basic shot range even when autoBasicEnabled is true', () => {
    const sim = createSim(true);
    sim.boss.x = 650;
    sim.boss.y = 200;
    sim.player.x = 50;
    sim.player.y = 200; // dist = 600 > 400
    sim.step(0.01, MOVING);
    expect(sim.shots).toHaveLength(0);
  });

  it('does not replace melee practice with shots', () => {
    const sim = createSim(true);
    sim.startPractice('side');
    sim.nextBasicShot = 0;
    sim.step(0.01, MOVING);
    expect(sim.shots).toHaveLength(0);
  });

  it.each(['paused', 'cinematic', 'victory', 'defeat'] as const)('does not fire in %s mode', (mode) => {
    const sim = createSim(true);
    sim.mode = mode;
    sim.step(0.1, MOVING);
    expect(sim.shots).toHaveLength(0);
  });

  it('resets the ranged cadence on retry', () => {
    const sim = createSim(true);
    sim.step(0.01, MOVING);
    sim.resetForRetry(createInitialRunBuild(100));
    expect(sim.nextBasicShot).toBe(0.85);
    expect(sim.shots).toHaveLength(0);
  });
});
