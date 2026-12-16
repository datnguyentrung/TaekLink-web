import { describe, expect, it } from 'vitest';
import {
  bossPauseReducer,
  INITIAL_BOSS_PAUSE_PHASE,
  isBossSimulationPaused,
} from '../boss/boss-pause-state.ts';
import { getBossSkillInfo } from '../catalog/skill-info.ts';
import { createInitialRunBuild } from '../catalog/skills.ts';

const NO_BLOCKERS = {
  hasPendingOffer: false,
  hasActiveCast: false,
  hasOutcome: false,
};

describe('bossPauseReducer & isBossSimulationPaused', () => {
  it('pauses immediately on OPEN_SKILL_INFO and runs 3-2-1 countdown on close before resuming', () => {
    let phase = INITIAL_BOSS_PAUSE_PHASE;
    expect(isBossSimulationPaused(phase, NO_BLOCKERS)).toBe(false);

    phase = bossPauseReducer(phase, { type: 'OPEN_SKILL_INFO', skillId: 'spin' });
    expect(phase).toEqual({ kind: 'skill_info', skillId: 'spin' });
    expect(isBossSimulationPaused(phase, NO_BLOCKERS)).toBe(true);

    phase = bossPauseReducer(phase, { type: 'CLOSE_SKILL_INFO' });
    expect(phase).toEqual({ kind: 'countdown', step: 3 });
    expect(isBossSimulationPaused(phase, NO_BLOCKERS)).toBe(true);

    phase = bossPauseReducer(phase, { type: 'TICK_COUNTDOWN' });
    expect(phase).toEqual({ kind: 'countdown', step: 2 });
    expect(isBossSimulationPaused(phase, NO_BLOCKERS)).toBe(true);

    phase = bossPauseReducer(phase, { type: 'TICK_COUNTDOWN' });
    expect(phase).toEqual({ kind: 'countdown', step: 1 });
    expect(isBossSimulationPaused(phase, NO_BLOCKERS)).toBe(true);

    phase = bossPauseReducer(phase, { type: 'TICK_COUNTDOWN' });
    expect(phase).toEqual({ kind: 'running' });
    expect(isBossSimulationPaused(phase, NO_BLOCKERS)).toBe(false);
  });

  it('guards pause_menu, countdown auto-pause, and reset invariants', () => {
    let phase = bossPauseReducer(INITIAL_BOSS_PAUSE_PHASE, { type: 'OPEN_PAUSE' });
    expect(phase).toEqual({ kind: 'pause_menu' });

    // Cannot open skill info behind an open pause menu
    phase = bossPauseReducer(phase, { type: 'OPEN_SKILL_INFO', skillId: 'tolo' });
    expect(phase).toEqual({ kind: 'pause_menu' });

    // Resume directly from pause menu
    phase = bossPauseReducer(phase, { type: 'RESUME_PAUSE' });
    expect(phase).toEqual({ kind: 'running' });

    // Auto-pause while counting down escalates to pause_menu
    phase = bossPauseReducer(phase, { type: 'OPEN_SKILL_INFO', skillId: 'slide' });
    phase = bossPauseReducer(phase, { type: 'CLOSE_SKILL_INFO' });
    expect(phase).toEqual({ kind: 'countdown', step: 3 });
    phase = bossPauseReducer(phase, { type: 'AUTO_PAUSE' });
    expect(phase).toEqual({ kind: 'pause_menu' });

    // Auto-pause while inspecting a skill keeps skill_info open
    phase = bossPauseReducer(INITIAL_BOSS_PAUSE_PHASE, {
      type: 'OPEN_SKILL_INFO',
      skillId: 'combo',
    });
    phase = bossPauseReducer(phase, { type: 'AUTO_PAUSE' });
    expect(phase).toEqual({ kind: 'skill_info', skillId: 'combo' });

    // Reset returns to running
    phase = bossPauseReducer(phase, { type: 'RESET' });
    expect(phase).toEqual({ kind: 'running' });
  });

  it('keeps simulation paused whenever external blockers are active', () => {
    expect(
      isBossSimulationPaused(INITIAL_BOSS_PAUSE_PHASE, {
        hasPendingOffer: true,
        hasActiveCast: false,
        hasOutcome: false,
      })
    ).toBe(true);
    expect(
      isBossSimulationPaused(INITIAL_BOSS_PAUSE_PHASE, {
        hasPendingOffer: false,
        hasActiveCast: true,
        hasOutcome: false,
      })
    ).toBe(true);
    expect(
      isBossSimulationPaused(INITIAL_BOSS_PAUSE_PHASE, {
        hasPendingOffer: false,
        hasActiveCast: false,
        hasOutcome: true,
      })
    ).toBe(true);
  });
});

describe('getBossSkillInfo', () => {
  it('computes accurate tier, level, stats, and modifiers for melee and ranged skills', () => {
    const build = createInitialRunBuild(100);
    build.techniques = ['tolo', 'spin', 'shot'];
    build.enhancements = { power: 2, speed: 1, range: 1, homing: 1 };
    build.powerMult = 1.44;
    build.rateMult = 0.83;
    build.shotRange = 276;
    build.homing = true;

    const spinInfo = getBossSkillInfo('spin', {
      build,
      stats: {
        damageMult: 1.1,
        maxHp: 100,
        speedMult: 1,
        cadenceMult: 1,
        climbRecoverMult: 1,
        sourceVersion: 1,
      },
      hudEntry: {
        id: 'spin',
        status: 'COOLDOWN',
        cooldownRemaining: 1.4,
        cooldownTotal: 3.1,
        active: false,
      },
    });

    expect(spinInfo.name).toBe('Đá xoay hậu');
    expect(spinInfo.tierLabel).toBe('Đặc biệt · Bậc II');
    expect(spinInfo.level).toBe(4); // 1 base + 2 power + 1 speed
    expect(spinInfo.effectiveDamage).toBe(Math.round(48 * 1.44 * 1.1));
    expect(spinInfo.cooldownSec).toBe(3.1);
    expect(spinInfo.cooldownRemainingSec).toBe(1.4);
    expect(spinInfo.statusTone).toBe('cooldown');
    expect(spinInfo.modifiers.map((m) => m.id)).toEqual(['power', 'speed']);

    const shotInfo = getBossSkillInfo('shot', { build });
    expect(shotInfo.tierLabel).toBe('Cơ bản · Bậc I');
    expect(shotInfo.level).toBe(6); // 1 base + 2 power + 1 speed + 1 range + 1 homing
    expect(shotInfo.effectiveDamage).toBe(Math.round(8 * 1.44 * 0.85));
    expect(shotInfo.activationMax).toBe(276);
    expect(shotInfo.modifiers.map((m) => m.id)).toEqual([
      'power',
      'speed',
      'range',
      'homing',
    ]);
  });
});
