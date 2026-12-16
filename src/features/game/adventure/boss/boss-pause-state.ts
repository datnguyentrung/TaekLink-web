import type { TechniqueId } from '../contracts/adventure.types.ts';

export const DEFAULT_COUNTDOWN_STEPS = 3;
export const DEFAULT_COUNTDOWN_STEP_MS = 500;

export type BossPausePhase =
  | { kind: 'running' }
  | { kind: 'pause_menu' }
  | { kind: 'skill_info'; skillId: TechniqueId }
  | { kind: 'countdown'; step: number };

export type BossPauseEvent =
  | { type: 'OPEN_PAUSE' }
  | { type: 'RESUME_PAUSE' }
  | { type: 'OPEN_SKILL_INFO'; skillId: TechniqueId }
  | { type: 'CLOSE_SKILL_INFO'; countdownSteps?: number }
  | { type: 'TICK_COUNTDOWN' }
  | { type: 'AUTO_PAUSE' }
  | { type: 'RESET' };

export interface BossPauseBlockers {
  hasPendingOffer: boolean;
  hasActiveCast: boolean;
  hasOutcome: boolean;
}

export const INITIAL_BOSS_PAUSE_PHASE: BossPausePhase = { kind: 'running' };

/**
 * Pure state machine governing Boss Arena pause overlays:
 * manual pause menu, skill info modal, and post-modal 3-2-1 resume countdown.
 * Impossible overlay combinations (e.g. countdown while pause menu is open)
 * are unrepresentable by construction.
 */
export function bossPauseReducer(
  phase: BossPausePhase,
  event: BossPauseEvent
): BossPausePhase {
  switch (event.type) {
    case 'OPEN_PAUSE':
      return { kind: 'pause_menu' };

    case 'RESUME_PAUSE':
      return phase.kind === 'pause_menu' ? { kind: 'running' } : phase;

    case 'OPEN_SKILL_INFO':
      if (phase.kind === 'pause_menu') {
        return phase;
      }
      return { kind: 'skill_info', skillId: event.skillId };

    case 'CLOSE_SKILL_INFO': {
      if (phase.kind !== 'skill_info') {
        return phase;
      }
      const steps = Math.max(1, Math.floor(event.countdownSteps ?? DEFAULT_COUNTDOWN_STEPS));
      return { kind: 'countdown', step: steps };
    }

    case 'TICK_COUNTDOWN': {
      if (phase.kind !== 'countdown') {
        return phase;
      }
      if (phase.step > 1) {
        return { kind: 'countdown', step: phase.step - 1 };
      }
      return { kind: 'running' };
    }

    case 'AUTO_PAUSE':
      if (phase.kind === 'running' || phase.kind === 'countdown') {
        return { kind: 'pause_menu' };
      }
      return phase;

    case 'RESET':
      return { kind: 'running' };
  }
}

/**
 * Single source of truth determining whether BossSimulation must be paused.
 */
export function isBossSimulationPaused(
  phase: BossPausePhase,
  blockers: BossPauseBlockers
): boolean {
  return (
    phase.kind !== 'running' ||
    blockers.hasPendingOffer ||
    blockers.hasActiveCast ||
    blockers.hasOutcome
  );
}
