import { describe, expect, it } from 'vitest';
import { CHAPTER_CATALOG } from '../catalog/chapters.ts';
import {
  createInitialRunBuild,
  TECHNIQUE_CATALOG,
} from '../catalog/skills.ts';
import type { TechniqueId } from '../contracts/adventure.types.ts';
import {
  BOSS_ANIMATION_PROFILES,
  COMBAT_ANIMATION_PROFILES,
  CombatAnimationController,
  PLAYER_ATTACK_SHEET_PATH,
  PLAYER_CLIMB_SHEET_PATH,
  getAnimationProfile,
  resolveBossAnimationState,
  resolveCombatAnimationState,
  type BossAnimInput,
  type CombatAnimationState,
  type PlayerAnimInput,
} from '../boss/animation-pipeline.ts';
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
  it('reports a lethal circle attack once so the arena can show defeat', () => {
    const sim = createSim();
    sim.mode = 'combat';
    sim.player.hp = 1;
    sim.player.invuln = 0;
    sim.boss.fsm = 'TELEGRAPH';
    sim.telegraph = { type: 'circle', x: sim.player.x, y: sim.player.y,
      angle: 0, remaining: 0, duration: 1, phase: 1 };
    expect(sim.step(1 / 60, NO_INPUT).outcome).toBe('defeat');
    expect(sim.step(1 / 60, NO_INPUT).outcome).toBeNull();
  });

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

  it('executes all 6 catalog techniques with exact damage/KI, safe slide gap, and lower ranged DPS', () => {
    const allIds: TechniqueId[] = ['tolo', 'combo', 'spin', 'side', 'slide', 'shot'];

    for (const id of allIds) {
      const spec = TECHNIQUE_CATALOG[id];
      const sim = createSim('ch1_dojo', id === 'tolo' || id === 'shot' ? ['tolo', 'shot'] : ['tolo', id, 'shot']);
      // Place player right in the middle of the technique's activation band
      const midGap = Math.round((spec.activationMin + spec.activationMax) / 2);
      setGap(sim, midGap);
      sim.nextShot = 0;

      // Step enough frames for melee windup or projectile travel
      for (let i = 0; i < 45; i += 1) {
        sim.step(0.02, NO_INPUT);
        if (sim.boss.hp < sim.boss.maxHp) break;
      }

      expect(sim.boss.hp).toBe(sim.boss.maxHp - spec.damage);
      expect(sim.player.ki).toBe(spec.kiGain);

      if (id === 'slide') {
        expect(sim.gap()).toBeGreaterThanOrEqual(37.9);
      }
    }

    // Verify ranged 'shot' has strictly lower DPS and KI gain than 'tolo' and all specials
    const shotSpec = TECHNIQUE_CATALOG.shot;
    const shotDps = shotSpec.damage / shotSpec.rate;
    for (const meleeId of ['tolo', 'combo', 'spin', 'side', 'slide'] as const) {
      const m = TECHNIQUE_CATALOG[meleeId];
      expect(shotDps).toBeLessThan(m.damage / m.rate);
      expect(shotSpec.kiGain).toBeLessThan(m.kiGain);
    }
  });

  it('exposes skillStates, ultimateStatus, and Stage 1 Boss Finisher before victory', () => {
    const build = createInitialRunBuild(100);
    build.techniques = ['tolo', 'slide', 'shot'];
    const sim = new BossSimulation({
      boss: CHAPTER_CATALOG.ch1_dojo.boss,
      build,
      seed: 7,
      finisherDurationSec: 0.85,
    });

    // At gap 50: tolo=READY, slide=TOO_CLOSE (min 92), shot=TOO_CLOSE (min 88), ultimate=CHARGING
    setGap(sim, 50);
    let snap = sim.getHudSnapshot();
    expect(snap.ultimateStatus).toBe('CHARGING');
    expect(snap.finishing).toBe(false);
    expect(snap.skillStates.find((s) => s.id === 'tolo')?.status).toBe('READY');
    expect(snap.skillStates.find((s) => s.id === 'slide')?.status).toBe('TOO_CLOSE');
    expect(snap.skillStates.find((s) => s.id === 'shot')?.status).toBe('TOO_CLOSE');

    // KI = 100 at gap 150 -> OUT_OF_RANGE; at gap 50 -> READY
    sim.player.ki = 100;
    setGap(sim, 150);
    expect(sim.getHudSnapshot().ultimateStatus).toBe('OUT_OF_RANGE');
    setGap(sim, 50);
    expect(sim.getHudSnapshot().ultimateStatus).toBe('READY');

    // Finish boss -> enters Stage 1 Boss Finisher (~0.85s), clears enemy shots/telegraph, then emits victory
    sim.boss.hp = 100;
    sim.enemyShots.push({ x: 180, y: 300, vx: 0, vy: 100, t: 2, damage: 10 });
    const cast = sim.castUltimate();
    expect(cast).not.toBeNull();
    sim.resolveUltimate(cast!.castId);

    snap = sim.getHudSnapshot();
    expect(snap.bossHp).toBe(0);
    expect(snap.finishing).toBe(true);
    expect(snap.mode).toBe('combat');
    expect(sim.enemyShots.length).toBe(0);

    let outcome: string | null = null;
    for (let i = 0; i < 20; i += 1) {
      const ev = sim.step(0.05, NO_INPUT);
      if (ev.outcome) {
        outcome = ev.outcome;
        break;
      }
    }
    expect(outcome).toBe('victory');
    expect(sim.mode).toBe('victory');
    expect(sim.getHudSnapshot().finishing).toBe(false);
  });

  it('resolves CombatAnimationState and exposes complete AnimationProfiles for Phase 3.3B', () => {
    const expectedStates: CombatAnimationState[] = [
      'IDLE',
      'WALK',
      'ATTACK_TOLO',
      'ATTACK_COMBO',
      'ATTACK_SPIN',
      'ATTACK_SIDE',
      'ATTACK_SLIDE',
      'ATTACK_SHOT',
      'HIT',
      'ULTIMATE',
      'VICTORY',
    ];

    for (const s of expectedStates) {
      const profile = getAnimationProfile(s);
      expect(profile).toBe(COMBAT_ANIMATION_PROFILES[s]);
      expect(profile.frameCount).toBeGreaterThanOrEqual(1);
      expect(profile.frameSequence.length).toBeGreaterThanOrEqual(1);
      expect(profile.frameDurationMs).toBeGreaterThan(0);
    }

    expect(
      resolveCombatAnimationState({
        mode: 'cinematic',
        activeSkill: 'tolo',
        isMoving: true,
        playerInvuln: 0.8,
        finishing: true,
      })
    ).toBe('ULTIMATE');

    expect(
      resolveCombatAnimationState({
        mode: 'combat',
        activeSkill: 'tolo',
        isMoving: true,
        playerInvuln: 0.8,
        finishing: true,
      })
    ).toBe('VICTORY');

    expect(
      resolveCombatAnimationState({
        mode: 'combat',
        activeSkill: 'slide',
        isMoving: false,
        playerInvuln: 0,
        finishing: false,
      })
    ).toBe('ATTACK_SLIDE');

    expect(
      resolveCombatAnimationState({
        mode: 'combat',
        activeSkill: null,
        isMoving: true,
        playerInvuln: 0,
        finishing: false,
      })
    ).toBe('WALK');

    expect(
      resolveCombatAnimationState({
        mode: 'combat',
        activeSkill: null,
        isMoving: false,
        playerInvuln: 0,
        finishing: false,
      })
    ).toBe('IDLE');

    expect(
      resolveCombatAnimationState({
        mode: 'combat',
        activeSkill: null,
        isMoving: true,
        playerInvuln: 0,
        finishing: false,
        isDodging: true,
      })
    ).toBe('DODGE');

    expect(
      resolveCombatAnimationState({
        mode: 'defeat',
        activeSkill: null,
        isMoving: false,
        playerInvuln: 0,
        finishing: false,
      })
    ).toBe('DEFEAT');

    expect(
      resolveCombatAnimationState({
        mode: 'combat',
        activeSkill: 'shot',
        playerAnim: 0,
        isMoving: false,
        playerInvuln: 0,
        finishing: false,
      })
    ).toBe('IDLE');
  });

  it('drives smooth sprite-sheet frame sequences and transitions for player and boss actors', () => {
    const animator = new CombatAnimationController();

    const makePlayerInput = (
      overrides: Partial<PlayerAnimInput> = {}
    ): PlayerAnimInput => ({
      mode: 'combat',
      playerX: 180,
      playerY: 452,
      bossX: 180,
      playerHp: 100,
      playerInvuln: 0,
      playerAnim: 0,
      activeTech: null,
      action: null,
      telegraphActive: false,
      finishing: false,
      isMoving: false,
      ...overrides,
    });

    const makeBossInput = (
      overrides: Partial<BossAnimInput> = {}
    ): BossAnimInput => ({
      mode: 'combat',
      bossX: 180,
      bossY: 157,
      playerX: 180,
      bossHp: 540,
      bossFsm: 'IDLE',
      bossPhase: 1,
      bossHitFlash: 0,
      lastHit: null,
      telegraph: null,
      bossStateTimer: 0,
      recoverySec: 0.65,
      finishing: false,
      finisherTimer: 0,
      finisherDurationSec: 0.85,
      ...overrides,
    });

    // 0. Initial IDLE pose establishes position
    const initPose = animator.samplePlayer(makePlayerInput(), 0.016, false);
    expect(initPose.state).toBe('IDLE');
    expect(initPose.frameIndex).toBe(0);

    // 1. Player WALK cycles through 4x3 stride frames [1, 2, 1, 3] and flips facing
    const walkFrames = new Set<number>();
    let x = 180;
    for (let i = 0; i < 12; i += 1) {
      x -= 4;
      const pose = animator.samplePlayer(
        makePlayerInput({ playerX: x, isMoving: true }),
        0.05,
        false
      );
      expect(pose.state).toBe('WALK');
      expect(pose.facing).toBe(-1);
      walkFrames.add(pose.frameIndex);
    }
    expect(walkFrames.has(1)).toBe(true);
    expect(walkFrames.has(2)).toBe(true);
    expect(walkFrames.has(3)).toBe(true);

    // 2. Player technique attacks use 2x1 Dollyo Chagi sheet ([0, 1, 0]) and return cleanly to IDLE (4x3)
    for (const atkState of [
      'ATTACK_TOLO',
      'ATTACK_COMBO',
      'ATTACK_SPIN',
      'ATTACK_SIDE',
      'ATTACK_SLIDE',
      'ATTACK_SHOT',
    ] as const) {
      expect(COMBAT_ANIMATION_PROFILES[atkState].atlasPath).toBe(PLAYER_ATTACK_SHEET_PATH);
      expect(COMBAT_ANIMATION_PROFILES[atkState].frameSequence).toEqual([0, 1, 0]);
    }

    const slideStart = animator.samplePlayer(
      makePlayerInput({
        activeTech: 'slide',
        action: { id: 'slide', elapsed: 0.01, duration: 0.23 },
      }),
      0.016,
      false
    );
    expect(slideStart.state).toBe('ATTACK_SLIDE');
    expect(slideStart.atlasPath).toBe(PLAYER_ATTACK_SHEET_PATH);
    expect(slideStart.frameIndex).toBe(0);
    expect(slideStart.showAfterimage).toBe(true);

    const slidePeak = animator.samplePlayer(
      makePlayerInput({
        activeTech: 'slide',
        action: { id: 'slide', elapsed: 0.12, duration: 0.23 },
      }),
      0.016,
      false
    );
    expect(slidePeak.atlasPath).toBe(PLAYER_ATTACK_SHEET_PATH);
    expect(slidePeak.frameIndex).toBe(1);

    const slideRecover = animator.samplePlayer(
      makePlayerInput({
        activeTech: 'slide',
        action: { id: 'slide', elapsed: 0.21, duration: 0.23 },
      }),
      0.016,
      false
    );
    expect(slideRecover.atlasPath).toBe(PLAYER_ATTACK_SHEET_PATH);
    expect(slideRecover.frameIndex).toBe(0);

    const postAttackIdle = animator.samplePlayer(
      makePlayerInput({ activeTech: null, action: null }),
      0.016,
      false
    );
    expect(postAttackIdle.state).toBe('IDLE');
    expect(postAttackIdle.atlasPath).toBe(PLAYER_CLIMB_SHEET_PATH);
    expect(postAttackIdle.frameIndex).toBe(0);

    // 3. Dodge/jump transition triggers when moving to cancel a skill or evade a telegraph
    const dodgeStart = animator.samplePlayer(
      makePlayerInput({
        playerX: 184,
        isMoving: true,
        action: null,
        telegraphActive: true,
      }),
      0.02,
      false
    );
    expect(dodgeStart.state).toBe('DODGE');
    expect(dodgeStart.frameIndex).toBe(5);

    const dodgeLeap = animator.samplePlayer(
      makePlayerInput({
        playerX: 192,
        isMoving: true,
        telegraphActive: true,
      }),
      0.1,
      false
    );
    expect(dodgeLeap.state).toBe('DODGE');
    expect(dodgeLeap.frameIndex).toBe(4);
    expect(dodgeLeap.transform.offsetY).toBeLessThan(0);

    // 4. Transition from DODGE -> IDLE briefly settles through crouch frame 5 then frame 0
    const idleSettle = animator.samplePlayer(makePlayerInput(), 0.016, false);
    expect(idleSettle.state).toBe('IDLE');
    expect(idleSettle.frameIndex).toBe(5);
    const idleCalm = animator.samplePlayer(makePlayerInput(), 0.12, false);
    expect(idleCalm.frameIndex).toBe(0);

    // 5. Player HIT uses hit shock frames [7, 8, 9] and visible alpha during remaining invuln
    const hitPose = animator.samplePlayer(
      makePlayerInput({ playerInvuln: 0.8 }),
      0.016,
      false
    );
    expect(hitPose.state).toBe('HIT');
    expect([7, 8, 9]).toContain(hitPose.frameIndex);

    // 6. Boss facing & action pipeline: natural artwork faces left (facingScale 1 when player < boss)
    const bossWalkLeft = animator.sampleBoss(
      makeBossInput({ bossX: 200, playerX: 120 }),
      0.05,
      false
    );
    expect(bossWalkLeft.facingScale).toBe(1);
    const bossWalkStep = animator.sampleBoss(
      makeBossInput({ bossX: 196, playerX: 260 }),
      0.05,
      false
    );
    expect(bossWalkStep.state).toBe('WALK');
    expect(bossWalkStep.facingScale).toBe(-1);

    // 7. Boss TELEGRAPH -> RECOVERY -> HIT_HEAVY -> KNOCKOUT progression
    const telePose = animator.sampleBoss(
      makeBossInput({
        bossFsm: 'TELEGRAPH',
        bossPhase: 2,
        telegraph: { remaining: 0.2, duration: 0.9 },
      }),
      0.016,
      false
    );
    expect(telePose.state).toBe('TELEGRAPH');
    expect(telePose.action).toBe('special');
    expect(telePose.frameNumber).toBe(2);

    const recPose = animator.sampleBoss(
      makeBossInput({
        bossFsm: 'RECOVERY',
        bossPhase: 1,
        bossStateTimer: 0.6,
        recoverySec: 0.65,
      }),
      0.016,
      false
    );
    expect(recPose.state).toBe('ATTACK_RECOVERY');
    expect(recPose.action).toBe('attack');
    expect(recPose.frameNumber).toBe(3);

    expect(
      resolveBossAnimationState({
        bossHp: 300,
        finishing: false,
        bossHitFlash: 0.1,
        lastHit: 'spin',
        fsm: 'IDLE',
        isMoving: false,
      })
    ).toBe('HIT_HEAVY');

    const koPose = animator.sampleBoss(
      makeBossInput({
        bossHp: 0,
        finishing: true,
        finisherTimer: 0.05,
        finisherDurationSec: 0.85,
      }),
      0.016,
      false
    );
    expect(koPose.state).toBe('KNOCKOUT');
    expect(koPose.action).toBe('knockout');
    expect(koPose.frameNumber).toBe(4);
    expect(Object.keys(BOSS_ANIMATION_PROFILES)).toHaveLength(8);

    // 8. Pause freezes state progression & reducedMotion suppresses squash/stretch
    const prePause = animator.samplePlayer(
      makePlayerInput({ isMoving: true, playerX: 200 }),
      0.016,
      true
    );
    expect(prePause.transform.scaleX).toBe(1);
    expect(prePause.transform.scaleY).toBe(1);
    expect(prePause.transform.offsetY).toBe(0);

    const paused = animator.samplePlayer(
      makePlayerInput({ mode: 'paused', isMoving: true, playerX: 200 }),
      0.5,
      true
    );
    expect(paused.frameIndex).toBe(prePause.frameIndex);
  });
});
