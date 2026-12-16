import { useCallback, useEffect, useReducer, type RefObject } from 'react';
import { gameAudio } from '../../audio/GameAudioDirector';
import type { TechniqueId } from '../contracts/adventure.types';
import type { BossEngine } from './BossEngine';
import {
  bossPauseReducer,
  DEFAULT_COUNTDOWN_STEP_MS,
  DEFAULT_COUNTDOWN_STEPS,
  INITIAL_BOSS_PAUSE_PHASE,
  isBossSimulationPaused,
  type BossPausePhase,
} from './boss-pause-state';

export interface UseBossPauseControllerOptions {
  engineRef: RefObject<BossEngine | null>;
  hasPendingOffer: boolean;
  hasActiveCast: boolean;
  hasOutcome: boolean;
  countdownStepMs?: number;
}

export interface BossPauseController {
  phase: BossPausePhase;
  isPaused: boolean;
  openPauseMenu: () => void;
  resumeFromPauseMenu: () => void;
  inspectSkill: (skillId: TechniqueId) => void;
  closeSkillInfo: () => void;
  handleAutoPause: () => void;
  reset: () => void;
}

/**
 * Coordinates Boss Arena pause states, skill inspection modal, and the 3-2-1
 * resume countdown behind a single interface so screen components never manage
 * raw pause flags or countdown timers directly.
 */
export function useBossPauseController({
  engineRef,
  hasPendingOffer,
  hasActiveCast,
  hasOutcome,
  countdownStepMs = DEFAULT_COUNTDOWN_STEP_MS,
}: UseBossPauseControllerOptions): BossPauseController {
  const [phase, dispatch] = useReducer(bossPauseReducer, INITIAL_BOSS_PAUSE_PHASE);

  const blocked = hasPendingOffer || hasActiveCast || hasOutcome;
  const isPaused = isBossSimulationPaused(phase, {
    hasPendingOffer,
    hasActiveCast,
    hasOutcome,
  });

  // Keep BossEngine synchronized with overlay/blocker state
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (isPaused) {
      engine.pause();
    } else {
      engine.resume();
    }
  }, [engineRef, isPaused]);

  // Clear modal/countdown overlays whenever a higher-priority blocker takes over
  useEffect(() => {
    if (blocked && phase.kind !== 'running') {
      dispatch({ type: 'RESET' });
    }
  }, [blocked, phase.kind]);

  // Drive 3 - 2 - 1 countdown steps while simulation remains paused
  useEffect(() => {
    if (phase.kind !== 'countdown' || blocked) return;

    const timer = window.setTimeout(() => {
      gameAudio.playCue('UI_TAP');
      dispatch({ type: 'TICK_COUNTDOWN' });
    }, countdownStepMs);

    return () => window.clearTimeout(timer);
  }, [phase, blocked, countdownStepMs]);

  // If the tab goes hidden mid-countdown, switch to pause menu so combat never resumes unseen
  useEffect(() => {
    if (phase.kind !== 'countdown') return;
    const onVisibility = () => {
      if (document.hidden) {
        dispatch({ type: 'AUTO_PAUSE' });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [phase.kind]);

  // Allow Escape to close skill modal (with countdown) or resume pause menu
  useEffect(() => {
    if (blocked || (phase.kind !== 'skill_info' && phase.kind !== 'pause_menu')) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (phase.kind === 'skill_info') {
        gameAudio.playCue('UI_TAP');
        dispatch({
          type: 'CLOSE_SKILL_INFO',
          countdownSteps: DEFAULT_COUNTDOWN_STEPS,
        });
      } else if (phase.kind === 'pause_menu') {
        dispatch({ type: 'RESUME_PAUSE' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [blocked, phase.kind]);

  const openPauseMenu = useCallback(() => {
    if (blocked) return;
    engineRef.current?.pause();
    dispatch({ type: 'OPEN_PAUSE' });
  }, [blocked, engineRef]);

  const resumeFromPauseMenu = useCallback(() => {
    dispatch({ type: 'RESUME_PAUSE' });
  }, []);

  const inspectSkill = useCallback(
    (skillId: TechniqueId) => {
      if (blocked) return;
      engineRef.current?.pause();
      gameAudio.playCue('UI_TAP');
      dispatch({ type: 'OPEN_SKILL_INFO', skillId });
    },
    [blocked, engineRef]
  );

  const closeSkillInfo = useCallback(() => {
    gameAudio.playCue('UI_TAP');
    dispatch({
      type: 'CLOSE_SKILL_INFO',
      countdownSteps: DEFAULT_COUNTDOWN_STEPS,
    });
  }, []);

  const handleAutoPause = useCallback(() => {
    dispatch({ type: 'AUTO_PAUSE' });
  }, []);

  const reset = useCallback(() => {
    dispatch({ type: 'RESET' });
  }, []);

  return {
    phase,
    isPaused,
    openPauseMenu,
    resumeFromPauseMenu,
    inspectSkill,
    closeSkillInfo,
    handleAutoPause,
    reset,
  };
}
