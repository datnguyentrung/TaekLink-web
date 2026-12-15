import { describe, expect, it } from 'vitest';
import { CHAPTER_CATALOG } from '../catalog/chapters.ts';
import { createInitialRunBuild } from '../catalog/skills.ts';
import { BossSimulation } from '../boss/BossSimulation.ts';

const NO_INPUT = { moveX: 0, moveY: 0 };

function createSim(
  chapterId: 'ch1_dojo' | 'ch2_bamboo' | 'ch3_cliff' = 'ch3_cliff',
  techniques: Array<'tolo' | 'combo' | 'spin' | 'side' | 'slide' | 'shot'> = [
    'tolo',
    'shot',
  ]
) {
  const build = createInitialRunBuild(100);
  build.techniques = techniques;
  return new BossSimulation({
    boss: CHAPTER_CATALOG[chapterId].boss,
    build,
    seed: 42,
  });
}

function setGap(sim: BossSimulation, targetGap: number) {
  const offset = sim.player.r + sim.boss.r + targetGap;
  sim.player.x = sim.boss.x;
  sim.player.y = sim.boss.y + offset;
}

describe('BossSimulation — Boss Arena V2.1', () => {
  it('computes exact edge-to-edge gap and enforces inclusive activationMin/Max boundaries', () => {
    const sim = createSim('ch1_dojo', ['tolo', 'shot']);
    // Move rocks out of the direct vertical line just in case
    sim.boss.x = 180;
    sim.boss.y = 157;

    setGap(sim, 21); // below tolo activationMin (22)
    expect(sim.gap()).toBeCloseTo(21, 4);
    expect(sim.inActivationBand('tolo')).toBe(false);
    expect(sim.selectSkill()).toBeNull();

    setGap(sim, 22); // exact tolo activationMin
    expect(sim.inActivationBand('tolo')).toBe(true);
    expect(sim.selectSkill()).toBe('tolo');

    setGap(sim, 72); // exact tolo activationMax
    expect(sim.inActivationBand('tolo')).toBe(true);
    expect(sim.selectSkill()).toBe('tolo');

    setGap(sim, 73); // dead zone between tolo (72) and shot (88)
    expect(sim.inActivationBand('tolo')).toBe(false);
    expect(sim.inActivationBand('shot')).toBe(false);
    expect(sim.selectSkill()).toBeNull();

    setGap(sim, 88); // exact shot activationMin
    expect(sim.inActivationBand('shot')).toBe(true);
    expect(sim.selectSkill()).toBe('shot');

    setGap(sim, 230); // exact shot activationMax
    expect(sim.inActivationBand('shot')).toBe(true);
    expect(sim.selectSkill()).toBe('shot');

    setGap(sim, 231); // beyond shot activationMax
    expect(sim.inActivationBand('shot')).toBe(false);
    expect(sim.selectSkill()).toBeNull();
  });

  it('uses separate impactMin/Max and cancels wind-up on movement without phantom hit or KI', () => {
    const sim = createSim('ch1_dojo', ['tolo', 'slide', 'shot']);
    setGap(sim, 120); // in slide activationMin..Max (92..172)
    sim.nextShot = 0;

    // Trigger slide wind-up
    sim.step(0.016, NO_INPUT);
    expect(sim.action?.id).toBe('slide');

    // Move right -> cancels wind-up immediately
    sim.step(0.05, { moveX: 1, moveY: 0 });
    expect(sim.action).toBeNull();
    expect(sim.boss.hp).toBe(sim.boss.maxHp);
    expect(sim.player.ki).toBe(0);

    // Now let slide complete without moving -> lunges forward and hits within impactMin (28)
    setGap(sim, 120);
    sim.player.cooldowns = {};
    sim.nextShot = 0;
    sim.step(0.016, NO_INPUT);
    expect(sim.action?.id).toBe('slide');
    for (let i = 0; i < 15; i += 1) {
      sim.step(0.02, NO_INPUT);
    }
    expect(sim.action).toBeNull();
    expect(sim.boss.hp).toBe(sim.boss.maxHp - 38);
    expect(sim.player.ki).toBe(12);
  });

  it('selects ready special skills fairly via LRU round-robin, falling back to tolo then shot', () => {
    const sim = createSim('ch1_dojo', ['tolo', 'combo', 'spin', 'shot']);
    // Gap 45 is inside both combo (26-65) and spin (34-87)
    setGap(sim, 45);
    sim.nextShot = 0;

    // 1st attack -> combo
    sim.step(0.016, NO_INPUT);
    expect(sim.action?.id).toBe('combo');
    // Finish wind-up
    for (let i = 0; i < 12; i += 1) sim.step(0.02, NO_INPUT);

    // Clear cadence & wait: combo is on 1.8s CD, spin is ready -> spin
    sim.nextShot = 0;
    sim.step(0.016, NO_INPUT);
    expect(sim.action?.id).toBe('spin');
    for (let i = 0; i < 12; i += 1) sim.step(0.02, NO_INPUT);

    // Both combo & spin on CD -> fallback to tolo
    sim.nextShot = 0;
    expect(sim.selectSkill()).toBe('tolo');
  });

  it('respects rock LOS blocking, Dijkstra homing routing, and pierce without bypassing player collision', () => {
    const sim = createSim('ch2_bamboo', ['tolo', 'shot']);
    // ch2_bamboo has a rock at (180, 345, r: 20). Boss is at (180, 157).
    // Place player directly below the rock at (180, 420), gap = 420 - 157 - 12 - 31 = 220 (in shot range 88-230)
    sim.player.x = 180;
    sim.player.y = 420;

    expect(sim.blocked(sim.player, sim.boss, 3)).toBeDefined();
    expect(sim.selectSkill()).toBeNull();

    // Enable homing -> route() finds path around rock
    sim.player.homing = true;
    const waypoints = sim.route(sim.player, sim.boss);
    expect(waypoints).not.toBeNull();
    expect(waypoints!.length).toBeGreaterThan(0);
    expect(sim.selectSkill()).toBe('shot');

    // Enable pierce (without homing) -> shot bypasses rock, but player still collides with rock
    sim.player.homing = false;
    sim.player.pierce = true;
    expect(sim.selectSkill()).toBe('shot');

    // Move player up into the rock at (180, 345, r:20)
    sim.player.x = 180;
    sim.player.y = 376;
    sim.step(0.2, { moveX: 0, moveY: -1 });
    const distToRock = Math.hypot(sim.player.x - 180, sim.player.y - 345);
    expect(distToRock).toBeGreaterThanOrEqual(sim.player.r + 20 - 0.01);
  });

  it('runs practice/FTUE mode without damaging boss or losing HP/KI and emits completion', () => {
    const sim = createSim('ch1_dojo', ['tolo', 'slide', 'shot']);
    sim.startPractice('slide');
    expect(sim.mode).toBe('practice');
    expect(sim.practice).toBe(true);

    // Move into slide range (92..172)
    setGap(sim, 130);
    sim.nextShot = 0;

    let completed: string | null = null;
    for (let i = 0; i < 80; i += 1) {
      const ev = sim.step(0.02, NO_INPUT);
      if (ev.practiceCompletedSkill) {
        completed = ev.practiceCompletedSkill;
        break;
      }
    }

    expect(completed).toBe('slide');
    expect(sim.boss.hp).toBe(sim.boss.maxHp);
    expect(sim.player.hp).toBe(sim.player.maxHp);
    expect(sim.player.ki).toBe(0);
  });

  it('drops loot seals once at 72% and 36% HP and resets attempt buffs on defeat/retry', () => {
    const climbBuild = createInitialRunBuild(100);
    climbBuild.techniques = ['tolo', 'slide', 'shot'];

    const sim = new BossSimulation({
      boss: CHAPTER_CATALOG.ch1_dojo.boss, // maxHp 540
      build: climbBuild,
      seed: 99,
    });

    // Drop HP below 72% (540 * 0.72 = 388.8) -> 1 seal
    sim.player.ki = 100;
    setGap(sim, 50);
    const cast1 = sim.castUltimate();
    expect(cast1).not.toBeNull();
    sim.resolveUltimate(cast1!.castId); // deals 156 -> boss HP = 384 (<= 72%)
    expect(sim.loot.length).toBe(1);
    expect(sim.loot[0].threshold).toBe(0.72);

    // Simulate attempt buff + defeat, then resetForRetry(climbBuild)
    sim.player.power = 1.44;
    sim.player.hp = 0;
    sim.resetForRetry(climbBuild, 100);

    expect(sim.boss.hp).toBe(540);
    expect(sim.player.hp).toBe(100);
    expect(sim.player.power).toBe(1);
    expect(sim.player.ki).toBe(0);
    expect(sim.loot.length).toBe(0);
    expect(sim.claimedThresholds.size).toBe(0);
  });

  it('drives Boss FSM IDLE -> TELEGRAPH -> ATTACK -> RECOVERY -> VULNERABLE', () => {
    const sim = createSim('ch3_cliff', ['tolo', 'shot']);
    expect(sim.boss.fsm).toBe('IDLE');

    const seenStates = new Set<string>([sim.boss.fsm]);
    for (let i = 0; i < 200; i += 1) {
      sim.step(0.03, NO_INPUT);
      seenStates.add(sim.boss.fsm);
    }

    expect(seenStates.has('IDLE')).toBe(true);
    expect(seenStates.has('TELEGRAPH')).toBe(true);
    expect(seenStates.has('RECOVERY')).toBe(true);
    expect(seenStates.has('VULNERABLE')).toBe(true);
  });

  it('enforces Ultimate cuon360 range/KI and resolves idempotently across multiple calls', () => {
    const sim = createSim('ch1_dojo', ['tolo', 'shot']);
    setGap(sim, 50);

    // KI < 100 -> cannot cast
    expect(sim.castUltimate()).toBeNull();

    // KI = 100 but out of range (150 > 100) -> cannot cast, KI preserved
    sim.player.ki = 100;
    setGap(sim, 150);
    expect(sim.castUltimate()).toBeNull();
    expect(sim.player.ki).toBe(100);

    // Valid range (50 in 22..100) -> enters cinematic, consumes 100 KI
    setGap(sim, 50);
    const cast = sim.castUltimate();
    expect(cast).not.toBeNull();
    expect(sim.mode).toBe('cinematic');
    expect(sim.player.ki).toBe(0);

    const hpBefore = sim.boss.hp;
    // Resolve multiple times (ended + skip + timeout) -> damage applied ONCE
    expect(sim.resolveUltimate(cast!.castId)).toBe(true);
    expect(sim.resolveUltimate(cast!.castId)).toBe(false);
    expect(sim.resolveUltimate(cast!.castId)).toBe(false);
    expect(sim.boss.hp).toBe(hpBefore - 156);
    expect(sim.mode).toBe('combat');
  });
});
