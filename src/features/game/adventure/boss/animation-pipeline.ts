import type { TechniqueId } from '../contracts/adventure.types.ts';
import type { BossArenaMode, BossFsmState } from './BossSimulation.ts';

export type CombatAnimationState =
  | 'IDLE'
  | 'WALK'
  | 'DODGE'
  | 'ATTACK_TOLO'
  | 'ATTACK_COMBO'
  | 'ATTACK_SPIN'
  | 'ATTACK_SIDE'
  | 'ATTACK_SLIDE'
  | 'ATTACK_SHOT'
  | 'HIT'
  | 'ULTIMATE'
  | 'VICTORY'
  | 'DEFEAT';

export interface AnimationProfile {
  state: CombatAnimationState;
  atlasPath: string | null;
  frameSequence: readonly number[];
  frameDurationMs: number;
  frameCount: number;
  anchor: { x: number; y: number };
  windUpMs: number;
  impactTimeMs: number;
  followThroughMs: number;
  recoveryMs: number;
  vfxEvent: string | null;
  sfxEvent: string | null;
}

const DEFAULT_ANCHOR = { x: 0.5, y: 0.92 } as const;
export const PLAYER_CLIMB_SHEET_PATH = '/game/adventure/tbot-climb-sheet.png';
export const PLAYER_ATTACK_SHEET_PATH = '/game/adventure/tbot-dollyo-chagi-2x1.png';
const PLAYER_SHEET_PATH = PLAYER_CLIMB_SHEET_PATH;

export const COMBAT_ANIMATION_PROFILES: Record<
  CombatAnimationState,
  AnimationProfile
> = {
  IDLE: {
    state: 'IDLE',
    atlasPath: PLAYER_SHEET_PATH,
    frameSequence: [0],
    frameDurationMs: 220,
    frameCount: 1,
    anchor: DEFAULT_ANCHOR,
    windUpMs: 0,
    impactTimeMs: 0,
    followThroughMs: 0,
    recoveryMs: 0,
    vfxEvent: null,
    sfxEvent: null,
  },
  WALK: {
    state: 'WALK',
    atlasPath: PLAYER_SHEET_PATH,
    frameSequence: [1, 2, 1, 3],
    frameDurationMs: 95,
    frameCount: 4,
    anchor: DEFAULT_ANCHOR,
    windUpMs: 0,
    impactTimeMs: 0,
    followThroughMs: 0,
    recoveryMs: 0,
    vfxEvent: null,
    sfxEvent: null,
  },
  DODGE: {
    state: 'DODGE',
    atlasPath: PLAYER_SHEET_PATH,
    frameSequence: [5, 4, 2, 3],
    frameDurationMs: 75,
    frameCount: 4,
    anchor: DEFAULT_ANCHOR,
    windUpMs: 0,
    impactTimeMs: 0,
    followThroughMs: 45,
    recoveryMs: 65,
    vfxEvent: 'dodge_dash',
    sfxEvent: 'DASH',
  },
  ATTACK_TOLO: {
    state: 'ATTACK_TOLO',
    atlasPath: PLAYER_ATTACK_SHEET_PATH,
    frameSequence: [0, 1, 0],
    frameDurationMs: 65,
    frameCount: 3,
    anchor: DEFAULT_ANCHOR,
    windUpMs: 55,
    impactTimeMs: 110,
    followThroughMs: 50,
    recoveryMs: 80,
    vfxEvent: 'impact_tolo',
    sfxEvent: 'HIT',
  },
  ATTACK_COMBO: {
    state: 'ATTACK_COMBO',
    atlasPath: PLAYER_ATTACK_SHEET_PATH,
    frameSequence: [0, 1, 0],
    frameDurationMs: 55,
    frameCount: 3,
    anchor: DEFAULT_ANCHOR,
    windUpMs: 50,
    impactTimeMs: 140,
    followThroughMs: 60,
    recoveryMs: 90,
    vfxEvent: 'impact_combo',
    sfxEvent: 'CRITICAL',
  },
  ATTACK_SPIN: {
    state: 'ATTACK_SPIN',
    atlasPath: PLAYER_ATTACK_SHEET_PATH,
    frameSequence: [0, 1, 0],
    frameDurationMs: 65,
    frameCount: 3,
    anchor: DEFAULT_ANCHOR,
    windUpMs: 75,
    impactTimeMs: 160,
    followThroughMs: 70,
    recoveryMs: 110,
    vfxEvent: 'impact_spin',
    sfxEvent: 'CRITICAL',
  },
  ATTACK_SIDE: {
    state: 'ATTACK_SIDE',
    atlasPath: PLAYER_ATTACK_SHEET_PATH,
    frameSequence: [0, 1, 0],
    frameDurationMs: 55,
    frameCount: 3,
    anchor: DEFAULT_ANCHOR,
    windUpMs: 60,
    impactTimeMs: 130,
    followThroughMs: 60,
    recoveryMs: 90,
    vfxEvent: 'impact_side',
    sfxEvent: 'CRITICAL',
  },
  ATTACK_SLIDE: {
    state: 'ATTACK_SLIDE',
    atlasPath: PLAYER_ATTACK_SHEET_PATH,
    frameSequence: [0, 1, 0],
    frameDurationMs: 65,
    frameCount: 3,
    anchor: DEFAULT_ANCHOR,
    windUpMs: 45,
    impactTimeMs: 185,
    followThroughMs: 55,
    recoveryMs: 95,
    vfxEvent: 'afterimage_slide',
    sfxEvent: 'CRITICAL',
  },
  ATTACK_SHOT: {
    state: 'ATTACK_SHOT',
    atlasPath: PLAYER_ATTACK_SHEET_PATH,
    frameSequence: [0, 1, 0],
    frameDurationMs: 70,
    frameCount: 3,
    anchor: DEFAULT_ANCHOR,
    windUpMs: 45,
    impactTimeMs: 90,
    followThroughMs: 50,
    recoveryMs: 70,
    vfxEvent: 'cast_ki_orb',
    sfxEvent: 'HIT',
  },
  HIT: {
    state: 'HIT',
    atlasPath: PLAYER_SHEET_PATH,
    frameSequence: [7, 8, 9, 8],
    frameDurationMs: 75,
    frameCount: 4,
    anchor: DEFAULT_ANCHOR,
    windUpMs: 0,
    impactTimeMs: 0,
    followThroughMs: 90,
    recoveryMs: 120,
    vfxEvent: 'player_hurt',
    sfxEvent: 'HIT',
  },
  ULTIMATE: {
    state: 'ULTIMATE',
    atlasPath: PLAYER_SHEET_PATH,
    frameSequence: [5, 4, 4, 6, 4],
    frameDurationMs: 80,
    frameCount: 5,
    anchor: DEFAULT_ANCHOR,
    windUpMs: 120,
    impactTimeMs: 320,
    followThroughMs: 140,
    recoveryMs: 160,
    vfxEvent: 'ultimate_vortex',
    sfxEvent: 'CRITICAL',
  },
  VICTORY: {
    state: 'VICTORY',
    atlasPath: PLAYER_SHEET_PATH,
    frameSequence: [4, 0, 4],
    frameDurationMs: 180,
    frameCount: 3,
    anchor: DEFAULT_ANCHOR,
    windUpMs: 0,
    impactTimeMs: 0,
    followThroughMs: 0,
    recoveryMs: 0,
    vfxEvent: 'victory_aura',
    sfxEvent: 'WIN',
  },
  DEFEAT: {
    state: 'DEFEAT',
    atlasPath: PLAYER_SHEET_PATH,
    frameSequence: [10],
    frameDurationMs: 250,
    frameCount: 1,
    anchor: DEFAULT_ANCHOR,
    windUpMs: 0,
    impactTimeMs: 0,
    followThroughMs: 0,
    recoveryMs: 0,
    vfxEvent: null,
    sfxEvent: 'DEFEAT',
  },
};

type AnimatedTechniqueId = TechniqueId | 'shot';

const SKILL_TO_ANIM_STATE: Record<AnimatedTechniqueId, CombatAnimationState> = {
  tolo: 'ATTACK_TOLO',
  bande: 'ATTACK_SIDE',
  combo: 'ATTACK_COMBO',
  spin: 'ATTACK_SPIN',
  side: 'ATTACK_SIDE',
  slide: 'ATTACK_SLIDE',
  glide_axe: 'ATTACK_SLIDE',
  heel_hook: 'ATTACK_SPIN',
  axe_kick: 'ATTACK_SIDE',
  shot: 'ATTACK_SHOT',
};

const HIT_REACTION_END_INVULN = 0.35;

export interface ResolveAnimationParams {
  mode: BossArenaMode;
  activeSkill: AnimatedTechniqueId | null;
  isMoving: boolean;
  playerInvuln: number;
  finishing: boolean;
  isDodging?: boolean;
  playerAnim?: number;
  playerHp?: number;
}

export function resolveCombatAnimationState(
  params: ResolveAnimationParams
): CombatAnimationState {
  if (params.mode === 'cinematic') {
    return 'ULTIMATE';
  }
  if (
    params.mode === 'defeat' ||
    (params.playerHp !== undefined && params.playerHp <= 0)
  ) {
    return 'DEFEAT';
  }
  if (params.mode === 'victory' || params.finishing) {
    return 'VICTORY';
  }
  if (params.playerInvuln > HIT_REACTION_END_INVULN) {
    return 'HIT';
  }
  if (
    params.activeSkill &&
    !(
      params.playerAnim !== undefined &&
      params.activeSkill === 'shot' &&
      params.playerAnim <= 0
    )
  ) {
    return SKILL_TO_ANIM_STATE[params.activeSkill] ?? 'ATTACK_TOLO';
  }
  if (params.isMoving && params.isDodging) {
    return 'DODGE';
  }
  if (params.isMoving) {
    return 'WALK';
  }
  return 'IDLE';
}

export function getAnimationProfile(
  state: CombatAnimationState
): AnimationProfile {
  return COMBAT_ANIMATION_PROFILES[state];
}

export type BossActionName =
  | 'idle'
  | 'attack'
  | 'special'
  | 'hit_light'
  | 'hit_heavy'
  | 'knockout';

export type BossAnimationState =
  | 'IDLE'
  | 'WALK'
  | 'TELEGRAPH'
  | 'ATTACK_RECOVERY'
  | 'VULNERABLE'
  | 'HIT_LIGHT'
  | 'HIT_HEAVY'
  | 'KNOCKOUT';

export interface BossAnimationProfile {
  state: BossAnimationState;
  action: BossActionName;
  frameSequence: readonly (1 | 2 | 3 | 4)[];
  frameDurationMs: number;
}

export const BOSS_ANIMATION_PROFILES: Record<
  BossAnimationState,
  BossAnimationProfile
> = {
  IDLE: {
    state: 'IDLE',
    action: 'idle',
    frameSequence: [1, 2, 3, 4, 3, 2],
    frameDurationMs: 160,
  },
  WALK: {
    state: 'WALK',
    action: 'idle',
    frameSequence: [1, 2, 3, 4],
    frameDurationMs: 115,
  },
  TELEGRAPH: {
    state: 'TELEGRAPH',
    action: 'attack',
    frameSequence: [1, 2],
    frameDurationMs: 120,
  },
  ATTACK_RECOVERY: {
    state: 'ATTACK_RECOVERY',
    action: 'attack',
    frameSequence: [3, 3, 4, 1],
    frameDurationMs: 110,
  },
  VULNERABLE: {
    state: 'VULNERABLE',
    action: 'idle',
    frameSequence: [1, 2, 3, 4, 3, 2],
    frameDurationMs: 210,
  },
  HIT_LIGHT: {
    state: 'HIT_LIGHT',
    action: 'hit_light',
    frameSequence: [1, 2, 3, 4],
    frameDurationMs: 40,
  },
  HIT_HEAVY: {
    state: 'HIT_HEAVY',
    action: 'hit_heavy',
    frameSequence: [1, 2, 3, 4],
    frameDurationMs: 40,
  },
  KNOCKOUT: {
    state: 'KNOCKOUT',
    action: 'knockout',
    frameSequence: [1, 2, 3, 4],
    frameDurationMs: 180,
  },
};

export interface ResolveBossAnimationParams {
  bossHp: number;
  finishing: boolean;
  bossHitFlash: number;
  lastHit: AnimatedTechniqueId | null;
  fsm: BossFsmState;
  isMoving: boolean;
}

export function resolveBossAnimationState(
  params: ResolveBossAnimationParams
): BossAnimationState {
  if (params.finishing || params.bossHp <= 0) {
    return 'KNOCKOUT';
  }
  if (params.bossHitFlash > 0) {
    const isHeavy = params.lastHit !== null && params.lastHit !== 'tolo' && params.lastHit !== 'shot';
    return isHeavy ? 'HIT_HEAVY' : 'HIT_LIGHT';
  }
  if (params.fsm === 'TELEGRAPH') {
    return 'TELEGRAPH';
  }
  if (params.fsm === 'ATTACK' || params.fsm === 'RECOVERY') {
    return 'ATTACK_RECOVERY';
  }
  if (params.fsm === 'VULNERABLE') {
    return 'VULNERABLE';
  }
  if (params.isMoving) {
    return 'WALK';
  }
  return 'IDLE';
}

export interface ActorTransform {
  scaleX: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
  alpha: number;
}

export interface PlayerPoseSample {
  state: CombatAnimationState;
  atlasPath: string;
  frameIndex: number;
  /** 1 = facing right (natural sprite-sheet orientation), -1 = flipped left. */
  facing: -1 | 1;
  transform: ActorTransform;
  showAfterimage: boolean;
}

export interface BossPoseSample {
  state: BossAnimationState;
  action: BossActionName;
  frameNumber: 1 | 2 | 3 | 4;
  /** 1 = natural artwork facing left, -1 = flipped facing right. */
  facingScale: -1 | 1;
  transform: ActorTransform;
  hitFlashAlpha: number;
}

export interface PlayerAnimInput {
  mode: BossArenaMode;
  playerX: number;
  playerY: number;
  bossX: number;
  playerHp: number;
  playerInvuln: number;
  playerAnim: number;
  activeTech: TechniqueId | null;
  action: { id: TechniqueId; elapsed: number; duration: number } | null;
  telegraphActive: boolean;
  finishing: boolean;
  isMoving: boolean;
  joystickDx?: number;
}

export interface BossAnimInput {
  mode: BossArenaMode;
  bossX: number;
  bossY: number;
  playerX: number;
  bossHp: number;
  bossFsm: BossFsmState;
  bossPhase: 1 | 2;
  bossHitFlash: number;
  lastHit: TechniqueId | null;
  telegraph: { remaining: number; duration: number } | null;
  bossStateTimer: number;
  recoverySec: number;
  finishing: boolean;
  finisherTimer: number;
  finisherDurationSec: number;
}

const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v));

function damp(
  current: number,
  target: number,
  lambda: number,
  dtSec: number
): number {
  if (dtSec <= 0) return current;
  return current + (target - current) * (1 - Math.exp(-lambda * dtSec));
}

function sampleLoopedFrame<T>(
  seq: readonly T[],
  elapsedSec: number,
  frameDurationMs: number
): T {
  const stepSec = Math.max(0.016, frameDurationMs / 1000);
  const idx = Math.floor(Math.max(0, elapsedSec) / stepSec) % seq.length;
  return seq[idx];
}

function sampleProgressFrame<T>(seq: readonly T[], progress01: number): T {
  const q = clamp(progress01, 0, 0.9999);
  const idx = Math.floor(q * seq.length);
  return seq[idx];
}

interface SmoothPoseState {
  initialized: boolean;
  scaleX: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
}

function createSmoothPoseState(): SmoothPoseState {
  return {
    initialized: false,
    scaleX: 1,
    scaleY: 1,
    offsetX: 0,
    offsetY: 0,
    rotation: 0,
  };
}

function applyDampedTransform(
  smooth: SmoothPoseState,
  target: Omit<ActorTransform, 'alpha'>,
  alpha: number,
  dtSec: number,
  reducedMotion: boolean
): ActorTransform {
  if (reducedMotion) {
    smooth.initialized = true;
    smooth.scaleX = 1;
    smooth.scaleY = 1;
    smooth.offsetX = 0;
    smooth.offsetY = 0;
    smooth.rotation = 0;
    return { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0, rotation: 0, alpha };
  }

  if (!smooth.initialized) {
    smooth.initialized = true;
    smooth.scaleX = target.scaleX;
    smooth.scaleY = target.scaleY;
    smooth.offsetX = target.offsetX;
    smooth.offsetY = target.offsetY;
    smooth.rotation = target.rotation;
  } else {
    const lambda = 18;
    smooth.scaleX = damp(smooth.scaleX, target.scaleX, lambda, dtSec);
    smooth.scaleY = damp(smooth.scaleY, target.scaleY, lambda, dtSec);
    smooth.offsetX = damp(smooth.offsetX, target.offsetX, lambda, dtSec);
    smooth.offsetY = damp(smooth.offsetY, target.offsetY, lambda, dtSec);
    smooth.rotation = damp(smooth.rotation, target.rotation, lambda, dtSec);
  }

  return {
    scaleX: smooth.scaleX,
    scaleY: smooth.scaleY,
    offsetX: smooth.offsetX,
    offsetY: smooth.offsetY,
    rotation: smooth.rotation,
    alpha,
  };
}

/**
 * Stateful, DOM-free animation controller for Player & Boss actors in Boss Arena.
 * Handles state transition timing, progress-synced attack/hit/KO sequences,
 * dodge/jump transitions, facing hysteresis, and damped squash/stretch motion.
 */
export class CombatAnimationController {
  private animTimeSec = 0;

  private prevPlayerState: CombatAnimationState = 'IDLE';
  private playerStateElapsedSec = 0;
  private playerSettleSec = 0;
  private playerFacing: -1 | 1 = 1;
  private prevPlayerX: number | null = null;
  private prevPlayerActionActive = false;
  private prevIsMoving = false;
  private dodgeTimerSec = 0;
  private readonly playerSmooth = createSmoothPoseState();

  private prevBossState: BossAnimationState = 'IDLE';
  private bossStateElapsedSec = 0;
  private bossFacingScale: -1 | 1 = 1;
  private prevBossX: number | null = null;
  private prevBossY: number | null = null;
  private readonly bossSmooth = createSmoothPoseState();

  public reset(): void {
    this.animTimeSec = 0;
    this.prevPlayerState = 'IDLE';
    this.playerStateElapsedSec = 0;
    this.playerSettleSec = 0;
    this.playerFacing = 1;
    this.prevPlayerX = null;
    this.prevPlayerActionActive = false;
    this.prevIsMoving = false;
    this.dodgeTimerSec = 0;
    this.playerSmooth.initialized = false;

    this.prevBossState = 'IDLE';
    this.bossStateElapsedSec = 0;
    this.bossFacingScale = 1;
    this.prevBossX = null;
    this.prevBossY = null;
    this.bossSmooth.initialized = false;
  }

  public samplePlayer(
    input: PlayerAnimInput,
    dtSec: number,
    reducedMotion = false
  ): PlayerPoseSample {
    const activeDt = input.mode === 'paused' ? 0 : Math.max(0, dtSec);
    this.animTimeSec += activeDt;

    if (activeDt > 0) {
      if (!input.isMoving) {
        this.dodgeTimerSec = 0;
      } else {
        const canceledSkillByMove = this.prevPlayerActionActive && !input.action;
        const initiatedTelegraphEvade = !this.prevIsMoving && input.telegraphActive;
        if (canceledSkillByMove || initiatedTelegraphEvade) {
          this.dodgeTimerSec = 0.24;
        } else {
          this.dodgeTimerSec = Math.max(0, this.dodgeTimerSec - activeDt);
        }
      }
    }

    const isDodging = input.isMoving && this.dodgeTimerSec > 0;

    const effectiveActiveSkill = input.action
      ? input.action.id
      : input.playerAnim > 0
        ? input.activeTech
        : null;

    const state = resolveCombatAnimationState({
      mode: input.mode,
      activeSkill: effectiveActiveSkill,
      isMoving: input.isMoving,
      playerInvuln: input.playerInvuln,
      finishing: input.finishing,
      isDodging,
      playerAnim: input.playerAnim,
      playerHp: input.playerHp,
    });

    if (state !== this.prevPlayerState) {
      const cameFromDynamic =
        this.prevPlayerState === 'DODGE' || this.prevPlayerState === 'HIT';
      this.playerSettleSec = state === 'IDLE' && cameFromDynamic ? 0.085 : 0;
      this.prevPlayerState = state;
      this.playerStateElapsedSec = 0;
    } else {
      this.playerStateElapsedSec += activeDt;
      this.playerSettleSec = Math.max(0, this.playerSettleSec - activeDt);
    }

    // Update facing direction with deadzone hysteresis
    const moveDx =
      this.prevPlayerX !== null ? input.playerX - this.prevPlayerX : 0;
    const intentDx = Math.abs(moveDx) > 0.15 ? moveDx : input.joystickDx ?? 0;

    if (state.startsWith('ATTACK_') || state === 'ULTIMATE') {
      if (input.bossX < input.playerX - 4) this.playerFacing = -1;
      else if (input.bossX > input.playerX + 4) this.playerFacing = 1;
    } else if (input.isMoving && Math.abs(intentDx) > 0.12) {
      this.playerFacing = intentDx < 0 ? -1 : 1;
    } else if (Math.abs(input.bossX - input.playerX) > 6) {
      this.playerFacing = input.bossX < input.playerX ? -1 : 1;
    }

    this.prevPlayerX = input.playerX;
    this.prevPlayerActionActive = Boolean(input.action);
    this.prevIsMoving = input.isMoving;

    const profile = COMBAT_ANIMATION_PROFILES[state];
    let frameIndex = profile.frameSequence[0];
    let targetScaleX = 1;
    let targetScaleY = 1;
    let targetOffsetX = 0;
    let targetOffsetY = 0;
    let targetRotation = 0;

    if (state === 'IDLE') {
      frameIndex =
        this.playerSettleSec > 0 && !reducedMotion
          ? 5
          : sampleLoopedFrame(
              profile.frameSequence,
              this.playerStateElapsedSec,
              profile.frameDurationMs
            );
      const breath = Math.sin(this.animTimeSec * 2.8);
      targetScaleX = 1 + breath * 0.015;
      targetScaleY = 1 - breath * 0.015;
    } else if (state === 'WALK') {
      frameIndex = sampleLoopedFrame(
        profile.frameSequence,
        this.playerStateElapsedSec,
        profile.frameDurationMs
      );
      const strideCycle =
        (this.playerStateElapsedSec * Math.PI) /
        (profile.frameDurationMs / 1000);
      targetOffsetY = -Math.abs(Math.sin(strideCycle)) * 2.5;
      targetScaleX = 1.02;
      targetScaleY = 0.98;
      targetRotation = 0.045 * this.playerFacing;
    } else if (state === 'DODGE') {
      if (this.playerStateElapsedSec < 0.24) {
        const q = clamp(this.playerStateElapsedSec / 0.24, 0, 1);
        frameIndex = q < 0.28 ? 5 : q < 0.72 ? 4 : 2;
        const hop = Math.sin(q * Math.PI);
        targetOffsetY = -hop * 7.5;
        targetScaleX = 0.93;
        targetScaleY = 1.07;
        targetRotation = 0.09 * this.playerFacing;
      } else {
        frameIndex = sampleLoopedFrame([1, 2, 1, 3], this.playerStateElapsedSec, 80);
        targetOffsetY = -Math.abs(Math.sin(this.playerStateElapsedSec * 38)) * 2.5;
        targetScaleX = 1.03;
        targetScaleY = 0.97;
        targetRotation = 0.06 * this.playerFacing;
      }
    } else if (state.startsWith('ATTACK_')) {
      const progress =
        input.action && input.action.duration > 0
          ? clamp(input.action.elapsed / input.action.duration, 0, 1)
          : state === 'ATTACK_SHOT'
            ? clamp(1 - input.playerAnim / 0.23, 0, 1)
            : clamp(
                (this.playerStateElapsedSec * 1000) /
                  Math.max(1, profile.frameDurationMs * profile.frameSequence.length),
                0,
                1
              );
      frameIndex = sampleProgressFrame(profile.frameSequence, progress);

      if (progress < 0.32) {
        targetScaleX = 1.07;
        targetScaleY = 0.93;
        targetOffsetX = -this.playerFacing * 1.5;
      } else if (progress <= 0.74) {
        targetScaleX = 1.11;
        targetScaleY = 0.9;
        targetOffsetX = this.playerFacing * 3;
      } else {
        targetScaleX = 1.02;
        targetScaleY = 0.98;
        targetOffsetX = this.playerFacing * 1;
      }

      if (state === 'ATTACK_SPIN' || state === 'ATTACK_SLIDE') {
        targetOffsetY = -Math.sin(progress * Math.PI) * 6;
      }
    } else if (state === 'HIT') {
      const progress = this.playerStateElapsedSec / 0.3;
      frameIndex = sampleProgressFrame(profile.frameSequence, progress);
      targetScaleX = 1.08;
      targetScaleY = 0.92;
      targetOffsetX = Math.sin(this.playerStateElapsedSec * 52) * 3.5;
      targetRotation = -0.07 * this.playerFacing;
    } else if (state === 'ULTIMATE') {
      frameIndex = sampleLoopedFrame(
        profile.frameSequence,
        this.playerStateElapsedSec,
        profile.frameDurationMs
      );
      targetScaleX = 0.94;
      targetScaleY = 1.08;
      targetOffsetY = -3;
    } else if (state === 'VICTORY') {
      frameIndex = sampleLoopedFrame(
        profile.frameSequence,
        this.playerStateElapsedSec,
        profile.frameDurationMs
      );
      targetOffsetY = -Math.abs(Math.sin(this.playerStateElapsedSec * 5.2)) * 4;
    } else if (state === 'DEFEAT') {
      frameIndex = !reducedMotion && this.playerStateElapsedSec < 0.16 ? 8 : 10;
      targetScaleX = 1.04;
      targetScaleY = 0.96;
      targetOffsetY = 2;
    }

    return {
      state,
      atlasPath: profile.atlasPath ?? PLAYER_CLIMB_SHEET_PATH,
      frameIndex,
      facing: this.playerFacing,
      transform: applyDampedTransform(
        this.playerSmooth,
        {
          scaleX: targetScaleX,
          scaleY: targetScaleY,
          offsetX: targetOffsetX,
          offsetY: targetOffsetY,
          rotation: targetRotation,
        },
        1,
        activeDt,
        reducedMotion
      ),
      showAfterimage:
        !reducedMotion && state === 'ATTACK_SLIDE' && Boolean(input.action),
    };
  }

  public sampleBoss(
    input: BossAnimInput,
    dtSec: number,
    reducedMotion = false
  ): BossPoseSample {
    const activeDt = input.mode === 'paused' ? 0 : Math.max(0, dtSec);

    const movedDist =
      this.prevBossX !== null && this.prevBossY !== null
        ? Math.hypot(input.bossX - this.prevBossX, input.bossY - this.prevBossY)
        : 0;
    const isMoving = activeDt > 0 ? movedDist > 0.15 : false;
    this.prevBossX = input.bossX;
    this.prevBossY = input.bossY;

    const state = resolveBossAnimationState({
      bossHp: input.bossHp,
      finishing: input.finishing,
      bossHitFlash: input.bossHitFlash,
      lastHit: input.lastHit,
      fsm: input.bossFsm,
      isMoving,
    });

    if (state !== this.prevBossState) {
      this.prevBossState = state;
      this.bossStateElapsedSec = 0;
    } else {
      this.bossStateElapsedSec += activeDt;
    }

    // Boss source PNGs naturally face LEFT: scale 1 = facing left, -1 = facing right.
    if (input.playerX < input.bossX - 6) {
      this.bossFacingScale = 1;
    } else if (input.playerX > input.bossX + 6) {
      this.bossFacingScale = -1;
    }

    const profile = BOSS_ANIMATION_PROFILES[state];
    const action: BossActionName =
      (state === 'TELEGRAPH' || state === 'ATTACK_RECOVERY') &&
      input.bossPhase === 2
        ? 'special'
        : profile.action;

    let frameNumber: 1 | 2 | 3 | 4;
    let targetScaleX: number;
    let targetScaleY: number;
    let targetOffsetX = 0;
    let targetOffsetY = 0;
    let targetRotation = 0;

    if (state === 'KNOCKOUT') {
      const denom = Math.max(0.01, input.finisherDurationSec);
      const progress = input.finishing
        ? 1 - clamp(input.finisherTimer / denom, 0, 1)
        : 1;
      frameNumber = sampleProgressFrame(profile.frameSequence, progress);
      targetScaleX = 1.06;
      targetScaleY = 0.94;
    } else if (state === 'HIT_HEAVY' || state === 'HIT_LIGHT') {
      const progress = 1 - clamp(input.bossHitFlash / 0.14, 0, 1);
      frameNumber = sampleProgressFrame(profile.frameSequence, progress);
      const knockDir = input.bossX >= input.playerX ? 1 : -1;
      targetOffsetX = knockDir * (1 - progress) * 4;
      targetScaleX = 1.09;
      targetScaleY = 0.91;
    } else if (state === 'TELEGRAPH') {
      const progress = input.telegraph
        ? 1 -
          clamp(
            input.telegraph.remaining / Math.max(0.01, input.telegraph.duration),
            0,
            1
          )
        : 0;
      frameNumber = sampleProgressFrame(profile.frameSequence, progress);
      targetScaleX = 1 + 0.07 * progress;
      targetScaleY = 1 - 0.07 * progress;
    } else if (state === 'ATTACK_RECOVERY') {
      const progress =
        1 -
        clamp(
          input.bossStateTimer / Math.max(0.01, input.recoverySec),
          0,
          1
        );
      frameNumber = sampleProgressFrame(profile.frameSequence, progress);
      if (progress < 0.4) {
        targetScaleX = 0.94;
        targetScaleY = 1.07;
      } else {
        targetScaleX = 1.01;
        targetScaleY = 0.99;
      }
    } else if (state === 'WALK') {
      frameNumber = sampleLoopedFrame(
        profile.frameSequence,
        this.bossStateElapsedSec,
        profile.frameDurationMs
      );
      const stepCycle =
        (this.bossStateElapsedSec * Math.PI) /
        (profile.frameDurationMs / 1000);
      targetOffsetY = -Math.abs(Math.sin(stepCycle)) * 2.5;
      targetScaleX = 1.02;
      targetScaleY = 0.98;
      targetRotation = -0.025 * this.bossFacingScale;
    } else if (state === 'VULNERABLE') {
      frameNumber = sampleLoopedFrame(
        profile.frameSequence,
        this.bossStateElapsedSec,
        profile.frameDurationMs
      );
      const pant = Math.sin(this.bossStateElapsedSec * 5.5);
      targetScaleX = 1 + pant * 0.038;
      targetScaleY = 1 - pant * 0.038;
    } else {
      frameNumber = sampleLoopedFrame(
        profile.frameSequence,
        this.bossStateElapsedSec,
        profile.frameDurationMs
      );
      const breath = Math.sin(this.bossStateElapsedSec * 3.5);
      targetScaleX = 1 + breath * 0.025;
      targetScaleY = 1 - breath * 0.025;
    }

    const alpha = input.finishing
      ? clamp(input.finisherTimer / Math.max(0.01, input.finisherDurationSec), 0, 1)
      : input.bossHp <= 0
        ? 0.25
        : 1;

    return {
      state,
      action,
      frameNumber,
      facingScale: this.bossFacingScale,
      transform: applyDampedTransform(
        this.bossSmooth,
        {
          scaleX: targetScaleX,
          scaleY: targetScaleY,
          offsetX: targetOffsetX,
          offsetY: targetOffsetY,
          rotation: targetRotation,
        },
        alpha,
        activeDt,
        reducedMotion
      ),
      hitFlashAlpha:
        input.bossHitFlash > 0 ? clamp(input.bossHitFlash / 0.14, 0, 1) : 0,
    };
  }
}
