import type { GestureAction, GestureConfig, GestureId, GestureState } from '../../types';
import type { GestureReading } from './body-gesture';

export const DEFAULT_GESTURE_CONFIG: GestureConfig = {
  bindings: {
    'single-fist': { action: 'photo', holdMs: 2000 },
    'double-fist': { action: 'kick', holdMs: 2000 },
    'open-palms': { action: 'burst', holdMs: 2000 },
    'cross-arms': { action: 'cancel', holdMs: 1000 },
  },
  debug: false,
};

export interface GestureSnapshot {
  state: GestureState;
  gesture: GestureId | null;
  holdProgress: number;
  heldMs: number;
  countdownRemainingSec: number;
  countdownTick: boolean;
  action: GestureAction | null;
  reason: string;
}

const GRACE_MS = 180;
const MAX_SAMPLE_GAP_MS = 450;
const MAX_POSTURE_DRIFT = 0.27;

export class GestureStateMachine {
  private hold: { gesture: GestureId; started: number; last: number; posture: number[] } | null = null;
  private pending: { gesture: GestureId; action: GestureAction; ends: number; remaining: number } | null = null;
  private releaseSince: number | null = null;
  private cooldownUntil = 0;
  private cancelledWith: GestureId | null = null;

  reset(): void {
    this.hold = null;
    this.pending = null;
    this.releaseSince = null;
    this.cooldownUntil = 0;
    this.cancelledWith = null;
  }

  isCountingDown(): boolean {
    return this.pending !== null;
  }

  activeGesture(): GestureId | null {
    return this.hold?.gesture ?? null;
  }

  step(reading: GestureReading, now: number, config: GestureConfig, canStart: boolean): GestureSnapshot {
    const snapshot: GestureSnapshot = {
      state: 'IDLE', gesture: null, holdProgress: 0, heldMs: 0, countdownRemainingSec: 0,
      countdownTick: false, action: null, reason: reading.reason,
    };
    const gesture = reading.gesture;
    const binding = gesture ? config.bindings[gesture] : null;
    const isCancel = binding?.action === 'cancel';
    if (this.releaseSince === null && !gesture) this.releaseSince = now;
    if (gesture && this.releaseSince !== null && now - this.releaseSince < GRACE_MS) this.releaseSince = null;

    if (this.releaseSince !== null && now - this.releaseSince >= GRACE_MS) this.cancelledWith = null;
    const cooling = now < this.cooldownUntil || (this.cooldownUntil > 0 && this.releaseSince === null);
    if (gesture && binding && binding.action !== 'off' && ((isCancel && gesture !== this.cancelledWith) || (!isCancel && canStart && !cooling && !this.pending))) {
      if (this.hold?.gesture !== gesture || now - this.hold.last > MAX_SAMPLE_GAP_MS) {
        this.hold = { gesture, started: now, last: now, posture: reading.posture };
      } else {
        const unstable = reading.posture.some((value, i) => Math.abs(value - this.hold!.posture[i]) > MAX_POSTURE_DRIFT);
        if (unstable) {
          this.hold = { gesture, started: now, last: now, posture: reading.posture };
          snapshot.reason = 'Cánh tay đang di chuyển; giữ yên để bắt đầu lại';
        }
      }
      this.hold.last = now;
      snapshot.heldMs = now - this.hold.started;
      snapshot.holdProgress = Math.min(1, snapshot.heldMs / binding.holdMs);
      if (snapshot.holdProgress >= 1) {
        this.hold = null;
        if (isCancel) {
          this.pending = null;
          this.cooldownUntil = now + 1200;
          this.releaseSince = null;
          this.cancelledWith = gesture;
          return { ...snapshot, state: 'COOLDOWN', gesture, action: 'cancel', reason: '' };
        }
        this.pending = { gesture, action: binding.action, ends: now + 3000, remaining: 0 };
      }
    } else if (this.hold && (gesture !== null || now - this.hold.last > GRACE_MS || !canStart && config.bindings[this.hold.gesture].action !== 'cancel')) {
      this.hold = null;
    }
    if (this.pending && !(gesture && this.hold && config.bindings[this.hold.gesture].action === 'cancel')) {
      const pending = this.pending;
      const remaining = Math.max(0, Math.ceil((pending.ends - now) / 1000));
      if (remaining === 0) {
        this.pending = null;
        this.cooldownUntil = now + 1500;
        this.releaseSince = gesture ? null : now - GRACE_MS;
        return { ...snapshot, state: 'COOLDOWN', gesture: pending.gesture, action: pending.action, reason: '' };
      }
      const countdownTick = remaining !== pending.remaining;
      pending.remaining = remaining;
      return { ...snapshot, state: 'COUNTDOWN', gesture: pending.gesture, countdownRemainingSec: remaining, countdownTick, reason: '' };
    }
    if (this.hold) return {
      ...snapshot, state: 'HOLDING', gesture: this.hold.gesture,
      heldMs: this.hold.last - this.hold.started,
      holdProgress: Math.min(1, (this.hold.last - this.hold.started) / config.bindings[this.hold.gesture].holdMs),
    };
    if (gesture && binding?.action === 'off') snapshot.reason = 'Cử chỉ đã tắt trong cài đặt';
    else if (gesture && !canStart) snapshot.reason = 'Chế độ hiện tại chỉ nhận cử chỉ hủy';
    else if (cooling) snapshot.reason = 'Hạ tay để bắt đầu lượt mới';
    return { ...snapshot, state: cooling ? 'COOLDOWN' : 'IDLE' };
  }
}
