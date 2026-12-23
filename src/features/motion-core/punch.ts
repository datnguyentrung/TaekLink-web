/**
 * PUNCH_TARGET — Feature-Flagged R&D Motion Engine (`src/features/motion-core/punch.ts`)
 *
 * Status: EXPERIMENTAL_R_AND_D (front-view target zone calibration & velocity gates
 * pending Motion Lab benchmark validation).
 *
 * Enforces:
 * - Punch trajectory (wrist extension displacement from shoulder + positive extension velocity)
 * - Correct designated side (LEFT_HAND vs RIGHT_HAND)
 * - Target zone reach (body-normalized via VirtualTargetEngine)
 * - Mandatory re-arm (wrist must retract toward guard before next hit)
 * - Rejects holding wrist stationary inside target
 * - Never claims force / impact measurement (kinematic trajectory & latency only)
 */

import type {
  MotionEngineConfig,
  MotionEngineHandle,
  MotionEngineSample,
  MotionEvent,
  MotionPhase,
} from '../game/adventure/contracts/mission.contracts';
import { createPoseRefinementEngine } from './pose-refinement';
import {
  aspectDistance,
  computeTorsoBox,
  createVirtualTargetEngine,
  type ActiveVirtualTarget,
  type DesignatedLimb,
  type NormalizedPoint2D,
  type TorsoBox,
  type VirtualTargetEngineConfig,
  type VirtualTargetState,
} from '../game/adventure/motion/virtual-target';

export const PUNCH_TARGET_RD_STATUS = 'EXPERIMENTAL_R_AND_D' as const;
export const PUNCH_TARGET_ALGORITHM_VERSION = '0.1.0-rd' as const;

export interface PunchLandmark extends NormalizedPoint2D {
  z?: number;
  visibility?: number;
  presence?: number;
}

export interface PunchFrame {
  t: number;
  aspect: number;
  people: PunchLandmark[][];
  latency?: number;
}

export interface PunchEngineConfig extends Partial<MotionEngineConfig> {
  /** Feature flag gate: if false, engine stays disabled and never scores hits. */
  enabled?: boolean;
  confidence?: number;
  /** Maximum wrist-to-shoulder extension (in torso units) considered armed/retracted. */
  rearmExtension?: number;
  /** Minimum wrist-to-shoulder extension (in torso units) to start punch trajectory. */
  startExtension?: number;
  /** Minimum wrist-to-shoulder extension (in torso units) required at target reach. */
  minReachExtension?: number;
  /** Minimum wrist extension velocity (torso units / sec) required for a valid punch. */
  minPunchVelocity?: number;
  /** Optional VirtualTargetEngine configuration override. */
  targetConfig?: Partial<VirtualTargetEngineConfig>;
}

type ArmState = 'rearming' | 'armed' | 'extending' | 'struck';

interface ArmTracker {
  state: ArmState;
  prevExtension?: number;
  startMs: number;
  peakVelocity: number;
  peakExtension: number;
}

const REQUIRED_LANDMARKS = [11, 12, 13, 14, 15, 16, 23, 24] as const;

function computeAngle(
  a: NormalizedPoint2D,
  b: NormalizedPoint2D,
  c: NormalizedPoint2D,
  aspect: number,
): number {
  const dot = (a.x - b.x) * (c.x - b.x) * aspect * aspect + (a.y - b.y) * (c.y - b.y);
  const norm = aspectDistance(a, b, aspect) * aspectDistance(b, c, aspect);
  return norm > 0 ? (Math.acos(Math.max(-1, Math.min(1, dot / norm))) * 180) / Math.PI : 0;
}

function inspectPunchFrame(
  frame: PunchFrame,
  confidenceThreshold: number,
): { issue: string | null; torso: TorsoBox | null; confidence: number } {
  if (frame.people.length !== 1) {
    return {
      issue: frame.people.length > 1 ? 'Chỉ một người trong khung hình' : 'Hãy đứng vào khung hình',
      torso: null,
      confidence: 0,
    };
  }
  const p = frame.people[0];
  if (
    REQUIRED_LANDMARKS.some(
      (idx) =>
        !p[idx] ||
        !Number.isFinite(p[idx].x + p[idx].y) ||
        p[idx].x < 0 ||
        p[idx].x > 1 ||
        p[idx].y < 0 ||
        p[idx].y > 1,
    )
  ) {
    return { issue: 'Không thấy đủ khớp tay và thân', torso: null, confidence: 0 };
  }

  const confidence = Math.min(
    ...REQUIRED_LANDMARKS.map((idx) =>
      Math.min(p[idx].visibility ?? 1, p[idx].presence ?? 1),
    ),
  );
  if (confidence < confidenceThreshold) {
    return { issue: 'Cần thấy rõ hai tay và vai', torso: null, confidence };
  }

  const torso = computeTorsoBox(p, frame.aspect);
  if (!torso) {
    return { issue: 'Không tính được khung thân', torso: null, confidence };
  }
  if (torso.torsoLength < 0.105) {
    return { issue: 'Đến gần camera hơn', torso: null, confidence };
  }
  if (torso.torsoLength > 0.41) {
    return { issue: 'Lùi lại để thấy toàn thân', torso: null, confidence };
  }
  if (torso.shoulderWidth / torso.torsoLength < 0.3) {
    return { issue: 'Hãy quay chính diện', torso: null, confidence };
  }

  return { issue: null, torso, confidence };
}

export interface PunchTargetEngineHandle extends MotionEngineHandle {
  push(frame: PunchFrame): MotionEngineSample;
  finish(): MotionEvent[];
  getTargetState(): VirtualTargetState;
  getActiveTarget(): ActiveVirtualTarget | null;
}

export function createPunchTargetEngine(config: PunchEngineConfig = {}): PunchTargetEngineHandle {
  const enabled = config.enabled ?? true;
  const confidenceThreshold = config.confidence ?? 0.5;
  const rearmExtension = config.rearmExtension ?? 0.58;
  const startExtension = config.startExtension ?? 0.62;
  const minReachExtension = config.minReachExtension ?? 0.72;
  const minPunchVelocity = config.minPunchVelocity ?? 1.25;

  const targetEngine = createVirtualTargetEngine({
    baseTtlMs: config.targetConfig?.baseTtlMs ?? 2400,
    minTtlMs: config.targetConfig?.minTtlMs ?? 800,
    interCueDelayMs: config.targetConfig?.interCueDelayMs ?? 300,
    speedUpFactor: config.targetConfig?.speedUpFactor ?? 0.95,
    missLimit: config.targetConfig?.missLimit ?? 3,
    selectionMode: config.targetConfig?.selectionMode ?? 'ALTERNATING',
    zones: config.targetConfig?.zones,
    seed: config.targetConfig?.seed ?? 42,
  });

  const refiner = createPoseRefinementEngine({
    profile: 'RESPONSIVE',
    observedVisibilityThreshold: Math.min(0.5, confidenceThreshold),
    observedPresenceThreshold: Math.min(0.5, confidenceThreshold),
    analysisConfidenceThreshold: confidenceThreshold,
  });

  const arms: Record<'left' | 'right', ArmTracker> = {
    left: { state: 'rearming', startMs: 0, peakVelocity: 0, peakExtension: 0 },
    right: { state: 'rearming', startMs: 0, peakVelocity: 0, peakExtension: 0 },
  };

  let lastTimestampMs: number | null = null;
  let eventIndex = 0;
  const allEvents: MotionEvent[] = [];

  function emitEvent(
    timestampMs: number,
    side: 'LEFT' | 'RIGHT',
    outcome: MotionEvent['outcome'],
    qualityScore: number,
    reason?: string,
    latencyMs?: number,
  ): MotionEvent {
    const ev: MotionEvent = {
      eventIndex: eventIndex++,
      timestampMs,
      side,
      outcome,
      qualityScore: Math.max(0, Math.min(1, qualityScore)),
      ...(reason ? { reason } : {}),
      ...(latencyMs !== undefined ? { latencyMs: Math.max(0, latencyMs) } : {}),
    };
    allEvents.push(ev);
    return ev;
  }

  function push(frame: PunchFrame): MotionEngineSample {
    const t = frame.t;
    if (!Number.isFinite(t)) {
      throw new RangeError('Invalid timestamp');
    }

    if (!enabled) {
      return {
        phase: 'lost',
        side: null,
        height: 0,
        angle: null,
        reached: false,
        issue: 'PUNCH_TARGET chưa được bật (feature-flagged R&D)',
        feedback: 'Chế độ đấm mục tiêu đang tắt',
        events: [],
      };
    }

    if (lastTimestampMs !== null && t <= lastTimestampMs) {
      return {
        phase: 'ready',
        side: null,
        height: 0,
        angle: null,
        reached: false,
        issue: null,
        feedback: null,
        events: [],
      };
    }

    const dt = lastTimestampMs !== null ? t - lastTimestampMs : 33;
    lastTimestampMs = t;

    const refinedPose = refiner.refine({
      t,
      aspect: frame.aspect,
      people: frame.people,
      latency: frame.latency ?? 0,
    });
    const upperBodyEligibility = refiner.evaluateAnalysis(refinedPose, {
      region: 'upper',
      requiredLandmarks: REQUIRED_LANDMARKS,
      minConfidence: confidenceThreshold,
    });

    const { issue, torso } = inspectPunchFrame(frame, confidenceThreshold);
    if (issue || !torso || !upperBodyEligibility.eligible) {
      // Tracking loss never counts as MISS; require re-arm on recovery.
      arms.left.state = 'rearming';
      arms.right.state = 'rearming';
      arms.left.prevExtension = undefined;
      arms.right.prevExtension = undefined;
      return {
        phase: 'lost',
        side: null,
        height: 0,
        angle: null,
        reached: false,
        issue: issue ?? 'Cần thấy rõ hai tay và vai',
        feedback: issue ?? 'Đứng vào khung hình',
        events: [],
      };
    }

    const p = refinedPose.analysisLandmarks.map((lm) => ({
      x: lm.x,
      y: lm.y,
      z: lm.z,
      visibility: lm.rawVisibility,
      presence: lm.rawPresence,
    }));
    const prevMisses = targetEngine.getState().misses;
    const prevTarget = targetEngine.getState().activeTarget;
    const targetState = targetEngine.tick({
      timestampMs: t,
      landmarks: p,
      aspect: torso.aspect,
    });

    const stepEvents: MotionEvent[] = [];
    if (targetState.misses > prevMisses && prevTarget) {
      stepEvents.push(
        emitEvent(
          t,
          prevTarget.limb === 'LEFT_HAND' ? 'LEFT' : 'RIGHT',
          'MISS',
          0,
          'TIMEOUT',
        ),
      );
    }

    let activeSide: 'left' | 'right' = 'left';
    let bestExtension = 0;
    let bestAngle = 0;
    let reachedThisFrame = false;
    let feedback: string | null = null;

    for (const side of ['left', 'right'] as const) {
      const shoulderIdx = side === 'left' ? 11 : 12;
      const elbowIdx = side === 'left' ? 13 : 14;
      const wristIdx = side === 'left' ? 15 : 16;
      const limb: DesignatedLimb = side === 'left' ? 'LEFT_HAND' : 'RIGHT_HAND';

      const shoulder = p[shoulderIdx];
      const elbow = p[elbowIdx];
      const wrist = p[wristIdx];

      const extension = aspectDistance(wrist, shoulder, torso.aspect) / torso.torsoLength;
      const elbowAngle = computeAngle(shoulder, elbow, wrist, torso.aspect);
      const tracker = arms[side];
      const velocity =
        tracker.prevExtension !== undefined ? ((extension - tracker.prevExtension) * 1000) / dt : 0;
      tracker.prevExtension = extension;

      if (extension > bestExtension) {
        bestExtension = extension;
        bestAngle = elbowAngle;
        activeSide = side;
      }

      // Mandatory re-arm: wrist must retract near guard before arming for next punch.
      if (extension <= rearmExtension) {
        tracker.state = 'armed';
        tracker.peakVelocity = 0;
        tracker.peakExtension = extension;
        continue;
      }

      if (tracker.state === 'rearming' || tracker.state === 'struck') {
        // Holding wrist extended or inside target without retracting is rejected.
        continue;
      }

      if (tracker.state === 'armed') {
        if (extension >= startExtension && velocity >= minPunchVelocity) {
          tracker.state = 'extending';
          tracker.startMs = t;
          tracker.peakVelocity = velocity;
          tracker.peakExtension = extension;
        }
      }

      if (tracker.state === 'extending') {
        tracker.peakVelocity = Math.max(tracker.peakVelocity, velocity);
        tracker.peakExtension = Math.max(tracker.peakExtension, extension);

        const activeTarget = targetEngine.getState().activeTarget;
        if (
          activeTarget &&
          extension >= minReachExtension &&
          tracker.peakVelocity >= minPunchVelocity
        ) {
          const strike = targetEngine.registerStrike({
            timestampMs: t,
            limb,
            point: wrist,
            torso,
            isValidStrike: true,
          });

          if (strike.outcome === 'HIT') {
            tracker.state = 'struck';
            reachedThisFrame = true;
            const velocityQuality = Math.min(1, tracker.peakVelocity / (minPunchVelocity * 2.2));
            const angleQuality = Math.min(1, elbowAngle / 165);
            const quality = 0.5 * velocityQuality + 0.5 * angleQuality;
            stepEvents.push(
              emitEvent(
                t,
                side === 'left' ? 'LEFT' : 'RIGHT',
                'HIT',
                quality,
                undefined,
                t - activeTarget.spawnedAtMs,
              ),
            );
            feedback = 'Trúng mục tiêu! Thu tay về';
          } else if (strike.outcome === 'WRONG_LIMB') {
            tracker.state = 'struck';
            feedback = 'Sai bên tay — thu tay và đấm đúng bên';
          } else if (strike.outcome === 'OUT_OF_ZONE') {
            tracker.state = 'struck';
            feedback = 'Đấm vào giữa vòng mục tiêu';
          }
        }
      }
    }

    const activeTracker = arms[activeSide];
    const phase: MotionPhase =
      activeTracker.state === 'armed'
        ? 'ready'
        : activeTracker.state === 'extending'
          ? 'raising'
          : activeTracker.state === 'struck'
            ? 'peak'
            : 'lowering';

    return {
      phase,
      side: activeSide,
      height: bestExtension,
      angle: bestAngle,
      reached: reachedThisFrame || activeTracker.state === 'struck',
      issue: null,
      feedback:
        feedback ??
        (activeTracker.state === 'rearming' || activeTracker.state === 'struck'
          ? 'Thu tay về tư thế thủ để đấm tiếp'
          : 'Đấm thẳng vào mục tiêu'),
      events: stepEvents,
    };
  }

  function finish(): MotionEvent[] {
    return [...allEvents];
  }

  return {
    push,
    finish,
    getTargetState: () => targetEngine.getState(),
    getActiveTarget: () => targetEngine.getState().activeTarget,
  };
}
