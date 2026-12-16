import * as TWEEN from '@tweenjs/tween.js';

/**
 * Single presentation clock (deltaMS clamped <= 50ms).
 * Supports 1x / 2x playback rate, hit-stop freeze (cap 100ms), and hidden-tab pause.
 */
export class PresentationClock {
  public nowMs = 0;
  public playbackRate = 1;
  private paused = false;
  private hitStopRemainingMs = 0;
  public readonly tweenGroup = new TWEEN.Group();

  setPaused(p: boolean): void {
    this.paused = p;
  }

  isPaused(): boolean {
    return this.paused;
  }

  setPlaybackRate(rate: 1 | 2): void {
    this.playbackRate = rate;
  }

  triggerHitStop(ms: number): void {
    const capped = Math.min(100, Math.max(0, ms));
    this.hitStopRemainingMs = Math.max(this.hitStopRemainingMs, capped);
  }

  advance(realDtMs: number): number {
    if (this.paused) return 0;
    const clamped = Math.min(Math.max(0, realDtMs), 50);
    if (this.hitStopRemainingMs > 0) {
      this.hitStopRemainingMs = Math.max(0, this.hitStopRemainingMs - clamped * this.playbackRate);
      return 0;
    }
    const dt = clamped * this.playbackRate;
    this.nowMs += dt;
    this.tweenGroup.update(this.nowMs);
    return dt;
  }

  reset(): void {
    this.nowMs = 0;
    this.hitStopRemainingMs = 0;
    this.tweenGroup.removeAll();
  }
}
