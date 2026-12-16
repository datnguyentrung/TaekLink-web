import type { MotionId, SidePolicy } from '../contracts/v7-mission.contracts';

/**
 * Priority order for V7 Phase 5 leg motions:
 * HIGH_KNEE_RUN > HIGH_KNEE_RAISE > HIGH_LEG_SWING > LEG_FLICK
 */
export const PRIORITY_MOTION_IDS = [
  'HIGH_KNEE_RUN',
  'HIGH_KNEE_RAISE',
  'HIGH_LEG_SWING',
  'LEG_FLICK',
] as const;

export type PriorityMotionId = (typeof PRIORITY_MOTION_IDS)[number];
export type SupportedV7MotionId = PriorityMotionId | 'PUNCH_TARGET';

export interface MotionPreset {
  motionId: SupportedV7MotionId;
  /** 1 = highest priority (HIGH_KNEE_RUN), 4 = LEG_FLICK, 5 = R&D PUNCH_TARGET. */
  priorityRank: number;
  /** Maps to the underlying motion-core / motion-assessment exercise key. */
  engineExercise: 'run' | 'raise' | 'swing' | 'flick' | 'punch';
  /** Version string matching MotionEngineConfig.algorithmVersion. */
  algorithmVersion: string;
  /** True for R&D / feature-flagged motions (e.g. PUNCH_TARGET). */
  featureFlagged: boolean;
  displayName: string;
  shortInstruction: string;
  defaultSidePolicy: SidePolicy;
  supportsLeftRightCue: boolean;
  supportsTargetZone: boolean;
  supportsCadence: boolean;
}

export const MOTION_PRESETS: Record<SupportedV7MotionId, MotionPreset> = {
  HIGH_KNEE_RUN: {
    motionId: 'HIGH_KNEE_RUN',
    priorityRank: 1,
    engineExercise: 'run',
    algorithmVersion: '5.0.1',
    featureFlagged: false,
    displayName: 'Chạy nâng cao đùi',
    shortInstruction: 'Đứng thẳng trước camera và chạy nâng cao đùi luân phiên hai chân.',
    defaultSidePolicy: 'ALTERNATING',
    supportsLeftRightCue: true,
    supportsTargetZone: true,
    supportsCadence: true,
  },
  HIGH_KNEE_RAISE: {
    motionId: 'HIGH_KNEE_RAISE',
    priorityRank: 2,
    engineExercise: 'raise',
    algorithmVersion: '5.0.1',
    featureFlagged: false,
    displayName: 'Nâng cao đùi',
    shortInstruction: 'Đứng chính diện, nâng đầu gối lên ngang hông theo từng nhịp hoặc tín hiệu.',
    defaultSidePolicy: 'ANY',
    supportsLeftRightCue: true,
    supportsTargetZone: true,
    supportsCadence: true,
  },
  HIGH_LEG_SWING: {
    motionId: 'HIGH_LEG_SWING',
    priorityRank: 3,
    engineExercise: 'swing',
    algorithmVersion: '5.0.2',
    featureFlagged: false,
    displayName: 'Đá lăng cao',
    shortInstruction: 'Giữ thân người thẳng, đá lăng thẳng chân lên cao qua mức hông.',
    defaultSidePolicy: 'ANY',
    supportsLeftRightCue: true,
    supportsTargetZone: true,
    supportsCadence: false,
  },
  LEG_FLICK: {
    motionId: 'LEG_FLICK',
    priorityRank: 4,
    engineExercise: 'flick',
    algorithmVersion: '5.0.1',
    featureFlagged: false,
    displayName: 'Đá hất cẳng chân',
    shortInstruction: 'Nâng gối và bật nhanh cẳng chân về phía trước theo tín hiệu.',
    defaultSidePolicy: 'ANY',
    supportsLeftRightCue: true,
    supportsTargetZone: true,
    supportsCadence: true,
  },
  PUNCH_TARGET: {
    motionId: 'PUNCH_TARGET',
    priorityRank: 5,
    engineExercise: 'punch',
    algorithmVersion: '0.1.0-rd',
    featureFlagged: true,
    displayName: 'Đấm mục tiêu (R&D)',
    shortInstruction: 'Đấm thẳng tay đúng bên vào vòng mục tiêu ảo trước camera.',
    defaultSidePolicy: 'RANDOM_CUE',
    supportsLeftRightCue: true,
    supportsTargetZone: true,
    supportsCadence: true,
  },
};

export function isPriorityMotionId(motionId: MotionId): motionId is PriorityMotionId {
  return (PRIORITY_MOTION_IDS as readonly string[]).includes(motionId);
}

export function isSupportedV7MotionId(motionId: MotionId): motionId is SupportedV7MotionId {
  return motionId in MOTION_PRESETS;
}

export function getMotionPreset(motionId: MotionId): MotionPreset | null {
  if (!isSupportedV7MotionId(motionId)) {
    return null;
  }
  return MOTION_PRESETS[motionId];
}

export function getOrderedPriorityPresets(): MotionPreset[] {
  return PRIORITY_MOTION_IDS.map((id) => MOTION_PRESETS[id]);
}
