import { describe, expect, it } from 'vitest';
import { DEFAULT_GESTURE_CONFIG, GestureStateMachine } from '../core/gesture/gesture-state-machine';
import type { GestureReading } from '../core/gesture/body-gesture';

const reading = (gesture: GestureReading['gesture'], posture = [0, 0]): GestureReading =>
  ({ gesture, posture, confidence: gesture ? 0.9 : 0, reason: '', left: null, right: null });

function harness() {
  const machine = new GestureStateMachine();
  const step = (gesture: GestureReading['gesture'], t: number, posture?: number[]) =>
    machine.step(reading(gesture, posture), t, DEFAULT_GESTURE_CONFIG, true);
  const hold = (gesture: GestureReading['gesture'], start: number, end: number) => {
    for (let t = start; t < end; t += 100) step(gesture, t);
    return step(gesture, end);
  };
  return { step, hold };
}

describe('gesture capture timing', () => {
  it.each([
    ['single-fist', 'photo'], ['double-fist', 'kick'], ['open-palms', 'burst'],
  ] as const)('holds %s for 2 seconds, then counts down before emitting %s once', (gesture, action) => {
    const { step, hold } = harness();
    expect(hold(gesture, 0, 1900)).toMatchObject({ state: 'HOLDING', action: null });
    expect(step(gesture, 2000)).toMatchObject({ state: 'COUNTDOWN', countdownRemainingSec: 3 });
    expect(step(null, 3000).countdownRemainingSec).toBe(2);
    expect(step(null, 4000).countdownRemainingSec).toBe(1);
    expect(step(null, 5000).action).toBe(action);
    expect(step(null, 5100).action).toBeNull();
  });

  it('restarts for a second fist and rejects motion or missing samples', () => {
    const { step, hold } = harness();
    hold('single-fist', 0, 1700);
    expect(step('double-fist', 1800).heldMs).toBe(0);
    expect(step('double-fist', 1900, [0, 0.5]).heldMs).toBe(0);
    expect(step(null, 2200).state).toBe('IDLE');
    expect(step('double-fist', 4000).heldMs).toBe(0);
  });

  it('cancels an active countdown, even when the cancel hold crosses shutter time', () => {
    const { step, hold } = harness();
    hold('single-fist', 0, 2000);
    expect(hold('cross-arms', 4600, 5500).action).toBeNull();
    expect(step('cross-arms', 5600).action).toBe('cancel');
    expect(hold('cross-arms', 5700, 8000).action).toBeNull();
    expect(step(null, 8100).countdownRemainingSec).toBe(0);
  });
});
