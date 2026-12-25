import type { Point } from '@/features/motion-core';
import { segmentIntersectsCircle } from './swept-collision';

export const SHUTTER_TARGET = { x: 0.5, y: 0.22, radius: 0.08 } as const;
const HOLD_MS = 3000;
const MAX_GAP_MS = 250;
const MIN_TAP_SPEED = 0.38;

export class PunchShutter {
  private previous: { at: number; hands: (Point | null)[] } | null = null;
  private contact: { side: number; since: number; fastEntry: boolean; outsideSince: number | null } | null = null;
  private cooldownUntil = 0;

  reset() {
    this.previous = null;
    this.contact = null;
    this.cooldownUntil = 0;
  }

  step(pose: readonly Point[], now: number, aspect: number): { progress: number; action: 'photo' | 'kick' | null } {
    const hands = [15, 16].map((index) => {
      const wrist = pose[index];
      if (!wrist || Math.min(wrist.visibility ?? 1, wrist.presence ?? 1) < 0.55 ||
          !Number.isFinite(wrist.x + wrist.y) || wrist.x < 0 || wrist.x > 1 || wrist.y < 0 || wrist.y > 1) return null;
      return wrist;
    });
    const radius = SHUTTER_TARGET.radius * Math.min(aspect, 1);
    const distance = (p: Point) => Math.hypot((p.x - SHUTTER_TARGET.x) * aspect, p.y - SHUTTER_TARGET.y);
    const neutral = { progress: 0, action: null } as const;
    const previous = this.previous;
    this.previous = { at: now, hands };
    if (!previous || now - previous.at > MAX_GAP_MS) {
      this.contact = null;
      return neutral;
    }

    if (this.contact) {
      const contact = this.contact;
      const hand = hands[contact.side];
      if (!hand) {
        this.contact = null;
        return neutral;
      }
      if (distance(hand) > radius * 1.13) {
        contact.outsideSince ??= now;
        if (now - contact.outsideSince < 90) return neutral;
        this.contact = null;
        this.cooldownUntil = now + 750;
        return contact.fastEntry ? { progress: 0, action: 'photo' } : neutral;
      }
      if (contact.outsideSince !== null) {
        contact.since = now;
        contact.outsideSince = null;
      }
      const progress = Math.min(1, (now - contact.since) / HOLD_MS);
      if (progress === 1) {
        this.contact = null;
        this.cooldownUntil = now + 750;
        return { progress, action: 'kick' };
      }
      return { progress, action: null };
    }

    if (now < this.cooldownUntil) return neutral;
    const side = hands.findIndex((hand, index) => {
      const prior = previous.hands[index];
      return hand && prior && distance(hand) <= radius && distance(prior) > radius;
    });
    if (side !== -1) {
      const prior = previous.hands[side]!;
      const hand = hands[side]!;
      const speed = (distance(prior) - distance(hand)) / Math.max(0.001, (now - previous.at) / 1000);
      this.contact = { side, since: now, fastEntry: speed >= MIN_TAP_SPEED, outsideSince: null };
    } else if (hands.some((hand, index) => {
      const prior = previous.hands[index];
      if (!hand || !prior || distance(hand) <= radius || distance(prior) <= radius) return false;
      const traveled = Math.hypot((hand.x - prior.x) * aspect, hand.y - prior.y);
      return traveled / Math.max(0.001, (now - previous.at) / 1000) >= MIN_TAP_SPEED &&
        segmentIntersectsCircle(prior, hand, SHUTTER_TARGET, radius * 0.75, aspect);
    })) {
      this.cooldownUntil = now + 750;
      return { progress: 0, action: 'photo' };
    }
    return neutral;
  }
}
