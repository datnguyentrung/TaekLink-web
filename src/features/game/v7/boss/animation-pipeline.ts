import type { TechniqueId } from '../contracts/v7.types.ts';
import type { BossArenaMode } from './BossSimulation.ts';

export type CombatAnimationState =
  | 'IDLE'
  | 'WALK'
  | 'ATTACK_TOLO'
  | 'ATTACK_COMBO'
  | 'ATTACK_SPIN'
  | 'ATTACK_SIDE'
  | 'ATTACK_SLIDE'
  | 'ATTACK_SHOT'
  | 'HIT'
  | 'ULTIMATE'
  | 'VICTORY';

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

export const COMBAT_ANIMATION_PROFILES: Record<
  CombatAnimationState,
  AnimationProfile
> = {
  IDLE: {
    state: 'IDLE',
    atlasPath: '/game/v7/tbot.webp',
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
    atlasPath: '/game/v7/tbot.webp',
    frameSequence: [0, 1, 0, 2],
    frameDurationMs: 110,
    frameCount: 4,
    anchor: DEFAULT_ANCHOR,
    windUpMs: 0,
    impactTimeMs: 0,
    followThroughMs: 0,
    recoveryMs: 0,
    vfxEvent: null,
    sfxEvent: null,
  },
  ATTACK_TOLO: {
    state: 'ATTACK_TOLO',
    atlasPath: null,
    frameSequence: [0, 1, 2],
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
    atlasPath: null,
    frameSequence: [0, 1, 2, 3, 4],
    frameDurationMs: 50,
    frameCount: 5,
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
    atlasPath: null,
    frameSequence: [0, 1, 2, 3],
    frameDurationMs: 65,
    frameCount: 4,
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
    atlasPath: null,
    frameSequence: [0, 1, 2, 3],
    frameDurationMs: 55,
    frameCount: 4,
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
    atlasPath: null,
    frameSequence: [0, 1, 2, 3],
    frameDurationMs: 58,
    frameCount: 4,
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
    atlasPath: null,
    frameSequence: [0, 1, 2],
    frameDurationMs: 60,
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
    atlasPath: '/game/v7/tbot.webp',
    frameSequence: [0, 1],
    frameDurationMs: 90,
    frameCount: 2,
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
    atlasPath: null,
    frameSequence: [0, 1, 2, 3, 4],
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
    atlasPath: '/game/v7/tbot.webp',
    frameSequence: [0, 1, 0],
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
};

const SKILL_TO_ANIM_STATE: Record<TechniqueId, CombatAnimationState> = {
  tolo: 'ATTACK_TOLO',
  combo: 'ATTACK_COMBO',
  spin: 'ATTACK_SPIN',
  side: 'ATTACK_SIDE',
  slide: 'ATTACK_SLIDE',
  shot: 'ATTACK_SHOT',
};

export interface ResolveAnimationParams {
  mode: BossArenaMode;
  activeSkill: TechniqueId | null;
  isMoving: boolean;
  playerInvuln: number;
  finishing: boolean;
}

export function resolveCombatAnimationState(
  params: ResolveAnimationParams
): CombatAnimationState {
  if (params.mode === 'cinematic') {
    return 'ULTIMATE';
  }
  if (params.mode === 'victory' || params.finishing) {
    return 'VICTORY';
  }
  if (params.playerInvuln > 0.6) {
    return 'HIT';
  }
  if (params.activeSkill) {
    return SKILL_TO_ANIM_STATE[params.activeSkill];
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
