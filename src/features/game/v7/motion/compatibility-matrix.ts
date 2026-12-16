import type {
  ChallengeConfig,
  ChallengeModeId,
  MotionId,
} from '../contracts/v7-mission.contracts';
import { isSupportedV7MotionId, type SupportedV7MotionId } from './motion-presets';

export interface CompatibilityOptions {
  /** Enables feature-flagged R&D motions such as PUNCH_TARGET. */
  punchTargetEnabled?: boolean;
}

/**
 * Whitelist mapping each supported V7 motion to its validated ChallengeModeIds
 * aligned with TaekLink V7 Phase 5 Mission Master Catalog (FIT-01..14, TEC-01..15).
 * - HIGH_KNEE_RUN (FIT-01..07): REP, TIME, RHYTHM, SURVIVAL, SPEED_UP, PRECISION, COMBO.
 * - HIGH_KNEE_RAISE (FIT-08..14): REP, TIME, RANDOM_REFLEX, COMBO, SPEED_UP, SURVIVAL, PRECISION.
 * - HIGH_LEG_SWING (TEC-01..04): REP, PRECISION, RANDOM_REFLEX, COMBO.
 * - LEG_FLICK (TEC-05..08): REP, PRECISION, RANDOM_REFLEX, COMBO.
 * - PUNCH_TARGET (TEC-09..15, feature-flagged R&D): REP, TIME, SURVIVAL, SPEED_UP, COMBO, RHYTHM, RANDOM_REFLEX, PRECISION.
 */
export const COMPATIBILITY_MATRIX: Record<SupportedV7MotionId, readonly ChallengeModeId[]> = {
  HIGH_KNEE_RUN: ['REP', 'TIME', 'SURVIVAL', 'SPEED_UP', 'COMBO', 'RHYTHM', 'PRECISION'],
  HIGH_KNEE_RAISE: [
    'REP',
    'TIME',
    'SURVIVAL',
    'SPEED_UP',
    'COMBO',
    'RANDOM_REFLEX',
    'PRECISION',
  ],
  HIGH_LEG_SWING: ['REP', 'PRECISION', 'RANDOM_REFLEX', 'COMBO'],
  LEG_FLICK: ['REP', 'PRECISION', 'RANDOM_REFLEX', 'COMBO'],
  PUNCH_TARGET: [
    'REP',
    'TIME',
    'SURVIVAL',
    'SPEED_UP',
    'COMBO',
    'RHYTHM',
    'RANDOM_REFLEX',
    'PRECISION',
  ],
};

export function getCompatibleModes(
  motionId: MotionId,
  options: CompatibilityOptions = {}
): readonly ChallengeModeId[] {
  if (!isSupportedV7MotionId(motionId)) {
    return [];
  }
  if (motionId === 'PUNCH_TARGET' && !options.punchTargetEnabled) {
    return [];
  }
  return COMPATIBILITY_MATRIX[motionId];
}

export function isModeCompatibleWithMotion(
  motionId: MotionId,
  mode: ChallengeModeId,
  options: CompatibilityOptions = {}
): boolean {
  const allowed = getCompatibleModes(motionId, options);
  return allowed.includes(mode);
}

export function assertCompatibleChallengeConfig(
  config: ChallengeConfig,
  options: CompatibilityOptions = {}
): void {
  if (!isModeCompatibleWithMotion(config.motionId, config.mode, options)) {
    throw new Error(
      `Incompatible challenge configuration: mode "${config.mode}" is not allowed for motion "${config.motionId}".`
    );
  }
}
