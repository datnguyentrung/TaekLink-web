import type { Point } from '@/features/motion-core';
import type { CaptureTarget, TargetConfig } from '../../types';
import { estimateTorsoLengthNorm, measureAngle2D, pointConfidence } from '../analysis/measurement-engine';
import { segmentIntersectsCircle } from './swept-collision';

export interface TriggerEvent {
  kind: 'kick' | 'hand-strike' | 'pose-hold';
  side: 'left' | 'right' | 'both';
  targetId?: 'left' | 'right';
  speedNorm: number;
  tMs: number;
  reason: string;
}

const FOOT_INDICES = {
  left: [27, 29, 31] as const, // ankle, heel, foot_index
  right: [28, 30, 32] as const,
};

const WRIST_INDICES = {
  left: 15,
  right: 16,
};

const SENSITIVITY_SPEED = {
  low: { kick: 1.9, hand: 2.2 },
  medium: { kick: 1.25, hand: 1.5 },
  high: { kick: 0.75, hand: 0.95 },
} as const;

/**
 * Multi-condition 2D Kick Detector combining:
 * - Swept segment-circle collision (catches fast kicks skipping over the circle)
 * - Torso-normalized foot velocity
 * - Direction toward target (dot product > 0)
 * - Minimum foot elevation relative to hip
 * - Minimum knee/hip kinematic sanity check
 * - Confidence & cooldown gating
 */
export class KickDetector {
  private prevFoot: Record<'left' | 'right', { x: number; y: number } | null> = {
    left: null,
    right: null,
  };
  private prevTimeMs = -Infinity;
  private lastTriggerMs = -Infinity;
  private cooldownMs = 850;

  reset(): void {
    this.prevFoot = { left: null, right: null };
    this.prevTimeMs = -Infinity;
    this.lastTriggerMs = -Infinity;
  }

  evaluate(
    landmarks: readonly Point[] | null,
    targets: readonly CaptureTarget[],
    config: TargetConfig,
    tMs: number,
    aspect = 1,
  ): TriggerEvent | null {
    if (!landmarks || landmarks.length < 33 || targets.length === 0) {
      this.prevTimeMs = tMs;
      return null;
    }

    const dtSec = this.prevTimeMs > 0 && tMs > this.prevTimeMs ? (tMs - this.prevTimeMs) / 1000 : 0;
    const torso = estimateTorsoLengthNorm(landmarks, aspect) ?? 0.25;
    const hipY = ((landmarks[23]?.y ?? 0.55) + (landmarks[24]?.y ?? 0.55)) / 2;
    const minSpeed = SENSITIVITY_SPEED[config.sensitivity].kick;
    const minConf = config.sensitivity === 'high' ? 0.35 : config.sensitivity === 'low' ? 0.58 : 0.45;

    let hit: TriggerEvent | null = null;

    for (const side of ['left', 'right'] as const) {
      const [ankleIdx, heelIdx, toeIdx] = FOOT_INDICES[side];
      // Pick the highest-confidence distal foot point.
      const candidates = [landmarks[toeIdx], landmarks[heelIdx], landmarks[ankleIdx]].filter(
        (p): p is Point => !!p,
      );
      if (candidates.length === 0) continue;
      const foot = candidates.reduce((best, cur) =>
        pointConfidence(cur) > pointConfidence(best) ? cur : best,
      );
      const conf = pointConfidence(foot);
      const prev = this.prevFoot[side];
      this.prevFoot[side] = { x: foot.x, y: foot.y };

      if (!prev || dtSec <= 0 || dtSec > 0.25 || conf < minConf) continue;
      if (tMs - this.lastTriggerMs < this.cooldownMs) continue;

      const vx = ((foot.x - prev.x) * aspect) / dtSec;
      const vy = (foot.y - prev.y) / dtSec;
      const speedNorm = Math.hypot(vx, vy) / torso;

      // Require clear elevation above hip margin (prevents walking across low targets).
      const lifted = foot.y < hipY + 0.14;
      if (!lifted || speedNorm < minSpeed) continue;

      // Basic knee extension sanity check (skip deeply collapsed standing jitter).
      const kneeAngle =
        side === 'left'
          ? measureAngle2D(landmarks, 23, 25, 27, aspect)?.deg ?? 120
          : measureAngle2D(landmarks, 24, 26, 28, aspect)?.deg ?? 120;
      if (kneeAngle < 55) continue;

      for (const target of targets) {
        const crossed = segmentIntersectsCircle(prev, foot, target, target.radius, aspect);
        if (!crossed) continue;

        const toTx = (target.x - prev.x) * aspect;
        const toTy = target.y - prev.y;
        const movingToward = vx * toTx + vy * toTy > 0;
        if (!movingToward) continue;

        this.lastTriggerMs = tMs;
        hit = {
          kind: 'kick',
          side,
          targetId: target.id,
          speedNorm,
          tMs,
          reason: `Đòn chân ${side === 'left' ? 'trái' : 'phải'} cắt vùng mục tiêu ${target.label} (${speedNorm.toFixed(1)} thân/giây)`,
        };
        break;
      }
      if (hit) break;
    }

    this.prevTimeMs = tMs;
    return hit;
  }
}

/**
 * Multi-condition 2D Hand Strike Detector using wrists + elbow extension + swept collision.
 */
export class HandStrikeDetector {
  private prevWrist: Record<'left' | 'right', { x: number; y: number } | null> = {
    left: null,
    right: null,
  };
  private prevTimeMs = -Infinity;
  private lastTriggerMs = -Infinity;
  private cooldownMs = 700;

  reset(): void {
    this.prevWrist = { left: null, right: null };
    this.prevTimeMs = -Infinity;
    this.lastTriggerMs = -Infinity;
  }

  evaluate(
    landmarks: readonly Point[] | null,
    targets: readonly CaptureTarget[],
    config: TargetConfig,
    tMs: number,
    aspect = 1,
  ): TriggerEvent | null {
    if (!landmarks || landmarks.length < 25 || targets.length === 0) {
      this.prevTimeMs = tMs;
      return null;
    }

    const dtSec = this.prevTimeMs > 0 && tMs > this.prevTimeMs ? (tMs - this.prevTimeMs) / 1000 : 0;
    const torso = estimateTorsoLengthNorm(landmarks, aspect) ?? 0.25;
    const minSpeed = SENSITIVITY_SPEED[config.sensitivity].hand;
    const minConf = config.sensitivity === 'high' ? 0.35 : 0.45;
    let hit: TriggerEvent | null = null;

    for (const side of ['left', 'right'] as const) {
      const wrist = landmarks[WRIST_INDICES[side]];
      if (!wrist) continue;
      const prev = this.prevWrist[side];
      this.prevWrist[side] = { x: wrist.x, y: wrist.y };
      if (!prev || dtSec <= 0 || dtSec > 0.25 || pointConfidence(wrist) < minConf) continue;
      if (tMs - this.lastTriggerMs < this.cooldownMs) continue;

      const vx = ((wrist.x - prev.x) * aspect) / dtSec;
      const vy = (wrist.y - prev.y) / dtSec;
      const speedNorm = Math.hypot(vx, vy) / torso;
      if (speedNorm < minSpeed) continue;

      for (const target of targets) {
        if (!segmentIntersectsCircle(prev, wrist, target, target.radius, aspect)) continue;
        const toTx = (target.x - prev.x) * aspect;
        const toTy = target.y - prev.y;
        if (vx * toTx + vy * toTy <= 0) continue;

        this.lastTriggerMs = tMs;
        hit = {
          kind: 'hand-strike',
          side,
          targetId: target.id,
          speedNorm,
          tMs,
          reason: `Đòn tay ${side === 'left' ? 'trái' : 'phải'} chạm mục tiêu ${target.label}`,
        };
        break;
      }
      if (hit) break;
    }

    this.prevTimeMs = tMs;
    return hit;
  }
}

const STABILITY_INDICES = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

/**
 * Pose Stability Detector for auto-capturing stances, guards, and Poomsae holds.
 */
export class PoseHoldDetector {
  private prevPose: Point[] | null = null;
  private stableSinceMs: number | null = null;
  private cooldownUntilMs = -Infinity;

  reset(): void {
    this.prevPose = null;
    this.stableSinceMs = null;
    this.cooldownUntilMs = -Infinity;
  }

  evaluate(
    landmarks: readonly Point[] | null,
    holdSeconds: number,
    tMs: number,
    aspect = 1,
  ): { progress: number; triggered: boolean } {
    if (!landmarks || landmarks.length < 29 || tMs < this.cooldownUntilMs) {
      this.prevPose = landmarks ? landmarks.map((p) => ({ ...p })) : null;
      this.stableSinceMs = null;
      return { progress: 0, triggered: false };
    }

    if (!this.prevPose) {
      this.prevPose = landmarks.map((p) => ({ ...p }));
      this.stableSinceMs = tMs;
      return { progress: 0, triggered: false };
    }

    const torso = estimateTorsoLengthNorm(landmarks, aspect) ?? 0.25;
    let sumSq = 0;
    let count = 0;
    for (const idx of STABILITY_INDICES) {
      const cur = landmarks[idx];
      const prv = this.prevPose[idx];
      if (!cur || !prv || pointConfidence(cur) < 0.45) continue;
      const d = Math.hypot((cur.x - prv.x) * aspect, cur.y - prv.y) / torso;
      sumSq += d * d;
      count++;
    }
    this.prevPose = landmarks.map((p) => ({ ...p }));

    const rmsMove = count > 0 ? Math.sqrt(sumSq / count) : 1;
    if (rmsMove > 0.045 || count < 6) {
      this.stableSinceMs = tMs;
      return { progress: 0, triggered: false };
    }

    if (this.stableSinceMs === null) {
      this.stableSinceMs = tMs;
    }
    const elapsedMs = tMs - this.stableSinceMs;
    const holdMs = Math.max(1000, holdSeconds * 1000);
    const progress = Math.min(1, elapsedMs / holdMs);
    if (progress >= 1) {
      this.stableSinceMs = null;
      this.cooldownUntilMs = tMs + 2000;
      return { progress: 1, triggered: true };
    }
    return { progress, triggered: false };
  }
}
