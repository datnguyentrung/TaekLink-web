import { playMotionSuccessTone } from '../../../motion-core/motion-feedback-audio';
import { gameAudio } from '../../audio/GameAudioDirector';
import { prefersReducedMotion } from '../runtime/lifecycle';

export type MotionSfxCue =
  | 'READY'
  | 'COUNTDOWN_TICK'
  | 'COUNTDOWN_GO'
  | 'HIT'
  | 'PERFECT'
  | 'COMBO'
  | 'MISS'
  | 'VICTORY'
  | 'FAILURE';

export type TargetVisualState = 'IDLE' | 'READY_GLOW' | 'HIT_BURST' | 'MISS_FLASH';

export type MotionPopupKind = 'PLUS_ONE' | 'PERFECT' | 'COMBO' | 'MISS';

export interface MotionFeedbackPopup {
  id: number;
  kind: MotionPopupKind;
  label: string;
  subLabel?: string;
  createdAtMs: number;
}

const _CUE_MAP: Record<MotionSfxCue, string> = {
  READY: 'UI_CONFIRM',
  COUNTDOWN_TICK: 'CARD_ASSIGN',
  COUNTDOWN_GO: 'ROUND_START',
  HIT: 'HIT_LIGHT',
  PERFECT: 'CRITICAL',
  COMBO: 'BUFF',
  MISS: 'MISS',
  VICTORY: 'WIN',
  FAILURE: 'LOSS',
};

const SYNTH_FREQ_MAP: Record<MotionSfxCue, { freq: number; durationSec: number; type: OscillatorType }> = {
  READY: { freq: 523.25, durationSec: 0.1, type: 'triangle' },
  COUNTDOWN_TICK: { freq: 440, durationSec: 0.07, type: 'sine' },
  COUNTDOWN_GO: { freq: 659.25, durationSec: 0.16, type: 'triangle' },
  HIT: { freq: 587.33, durationSec: 0.08, type: 'triangle' },
  PERFECT: { freq: 880, durationSec: 0.14, type: 'sine' },
  COMBO: { freq: 783.99, durationSec: 0.12, type: 'triangle' },
  MISS: { freq: 196, durationSec: 0.14, type: 'sawtooth' },
  VICTORY: { freq: 784, durationSec: 0.25, type: 'triangle' },
  FAILURE: { freq: 164.81, durationSec: 0.24, type: 'sawtooth' },
};

/**
 * Lightweight audio controller for  Motion Missions.
 * Reuses `gameAudio` (Howler + Kenney CC0 cues) with a WebAudio tone fallback,
 * and strictly honors local mute state.
 */
export class MotionSfxController {
  private muted: boolean;
  private audioCtx: AudioContext | null = null;

  constructor(initialMuted = false) {
    this.muted = initialMuted || gameAudio.getSettings().muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  dispose(): void {
    const ctx = this.audioCtx;
    this.audioCtx = null;
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {});
  }

  unlock(): void {
    gameAudio.unlockOnGesture();
    if (typeof window !== 'undefined' && window.AudioContext && !this.audioCtx) {
      try {
        this.audioCtx = new window.AudioContext();
      } catch {
        this.audioCtx = null;
      }
    }
    if (this.audioCtx?.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
  }

  play(cue: MotionSfxCue): void {
    if (this.muted) return;

    const adventureCue = _CUE_MAP[cue];
    try {
      gameAudio.playCue(adventureCue);
    } catch {
      this.playSynthFallback(cue);
    }
  }

  playRepSuccess(): void {
    const { muted, masterVolume, sfxVolume } = gameAudio.getSettings();
    if (this.muted || muted) return;
    if (this.audioCtx) playMotionSuccessTone(this.audioCtx, masterVolume * sfxVolume);
  }

  private playSynthFallback(cue: MotionSfxCue): void {
    if (this.muted || !this.audioCtx) return;
    const spec = SYNTH_FREQ_MAP[cue];
    try {
      const now = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = spec.type;
      osc.frequency.setValueAtTime(spec.freq, now);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + spec.durationSec);
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start(now);
      osc.stop(now + spec.durationSec);
    } catch {
      // Ignore WebAudio errors on restricted devices
    }
  }
}

export function getDefaultReducedMotion(): boolean {
  return prefersReducedMotion();
}

export function computeProgressRatio(validCount: number, targetCount: number): number {
  if (targetCount <= 0) return 0;
  return Math.max(0, Math.min(1, validCount / targetCount));
}

export function getMotionProgressBarColor(ratio: number): string {
  if (ratio >= 1) return 'from-emerald-400 via-teal-300 to-amber-300';
  if (ratio >= 0.6) return 'from-amber-400 via-orange-400 to-yellow-300';
  return 'from-cyan-400 via-sky-400 to-emerald-400';
}

export function getTargetVisualClasses(
  state: TargetVisualState,
  reducedMotion: boolean
): string {
  const anim = reducedMotion ? '' : 'transition-all duration-150';
  switch (state) {
    case 'HIT_BURST':
      return `${anim} border-emerald-300 bg-emerald-400/25 shadow-[0_0_24px_rgba(52,211,153,0.65)] ${
        reducedMotion ? '' : 'scale-105'
      }`;
    case 'READY_GLOW':
      return `${anim} border-amber-300 bg-amber-400/15 shadow-[0_0_18px_rgba(251,191,36,0.45)]`;
    case 'MISS_FLASH':
      return `${anim} border-rose-400 bg-rose-500/25 shadow-[0_0_18px_rgba(244,63,94,0.5)]`;
    case 'IDLE':
    default:
      return `${anim} border-slate-600/80 bg-slate-900/70`;
  }
}

let popupCounter = 0;

export function createMotionPopup(
  kind: MotionPopupKind,
  combo = 0,
  nowMs = Date.now()
): MotionFeedbackPopup {
  popupCounter += 1;
  switch (kind) {
    case 'PERFECT':
      return {
        id: popupCounter,
        kind,
        label: 'CHUẨN ĐẸP!',
        subLabel: combo >= 2 ? `x${combo} COMBO` : '+1',
        createdAtMs: nowMs,
      };
    case 'COMBO':
      return {
        id: popupCounter,
        kind,
        label: `COMBO x${combo}!`,
        subLabel: '+1',
        createdAtMs: nowMs,
      };
    case 'MISS':
      return {
        id: popupCounter,
        kind,
        label: 'HỤT!',
        createdAtMs: nowMs,
      };
    case 'PLUS_ONE':
    default:
      return {
        id: popupCounter,
        kind: 'PLUS_ONE',
        label: '+1',
        createdAtMs: nowMs,
      };
  }
}

export function pruneMotionPopups(
  popups: MotionFeedbackPopup[],
  nowMs = Date.now(),
  ttlMs = 850
): MotionFeedbackPopup[] {
  return popups.filter((p) => nowMs - p.createdAtMs < ttlMs);
}
