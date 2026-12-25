import type { StanceName } from './stance';

export type ScoringViewMode = 'front' | 'left' | 'right';
export type HeelRequirement = 'flat' | 'raised' | 'lifted';
export type KneeRequirement = 'straight' | 'bent';

/**
 * Nominal textbook specification for each of the 8 stances from `public/poomsae/tan.xlsx`.
 * All length/width values are in units of `L` (estimated foot length).
 */
export interface StanceSpec {
  /** ST01: front/left toe yaw relative to body heading (deg). */
  frontToeDeg: number;
  /** ST02: back/right toe yaw relative to body heading (deg). */
  backToeDeg: number;
  /** ST03: longitudinal ankle-to-ankle distance in L (`null` = N/A / KAD). */
  lengthL: readonly [number, number] | null;
  /** ST04: lateral ankle-to-ankle distance in L (`null` = N/A / KAD). */
  widthL: readonly [number, number] | null;
  /** ST05: nominal front/left weight percentage (0..100). ST06 = 100 - weightFrontPct. */
  weightFrontPct: number;
  /** ST07: front/left heel requirement. */
  frontHeel: HeelRequirement;
  /** ST08: back/right heel requirement. */
  backHeel: HeelRequirement;
  /** ST09: front/left knee requirement (`180°` vs `Gập`). */
  frontKnee: KneeRequirement;
  /** ST10: back/right knee requirement (`180°` vs `Gập`). */
  backKnee: KneeRequirement;
  /** ST11: nominal trunk lean (deg). */
  leanDeg: number;
}

export const STANCE_SPECS: Record<StanceName, StanceSpec> = {
  moa: {
    frontToeDeg: 0,
    backToeDeg: 0,
    lengthL: [0, 0],
    widthL: [0.4, 0.4],
    weightFrontPct: 50,
    frontHeel: 'flat',
    backHeel: 'flat',
    frontKnee: 'straight',
    backKnee: 'straight',
    leanDeg: 0,
  },
  naranhi: {
    frontToeDeg: 0,
    backToeDeg: 0,
    lengthL: [0, 0],
    widthL: [1.4, 1.4],
    weightFrontPct: 50,
    frontHeel: 'flat',
    backHeel: 'flat',
    frontKnee: 'straight',
    backKnee: 'straight',
    leanDeg: 0,
  },
  apSeogi: {
    frontToeDeg: 0,
    backToeDeg: 30,
    lengthL: [2, 2],
    widthL: [0.4, 0.4],
    weightFrontPct: 50,
    frontHeel: 'flat',
    backHeel: 'flat',
    frontKnee: 'straight',
    backKnee: 'straight',
    leanDeg: 0,
  },
  apKubi: {
    frontToeDeg: 0,
    backToeDeg: 30,
    lengthL: [3, 3.5],
    widthL: [0.9, 1.4],
    weightFrontPct: 70,
    frontHeel: 'flat',
    backHeel: 'flat',
    frontKnee: 'bent',
    backKnee: 'straight',
    leanDeg: 0,
  },
  dwitKubi: {
    frontToeDeg: 0,
    backToeDeg: 90,
    lengthL: [2.25, 2.25],
    widthL: [0, 0.5],
    weightFrontPct: 30,
    frontHeel: 'flat',
    backHeel: 'flat',
    frontKnee: 'bent',
    backKnee: 'bent',
    leanDeg: 0,
  },
  juchum: {
    frontToeDeg: 0,
    backToeDeg: 0,
    lengthL: [0, 0],
    widthL: [2.4, 2.4],
    weightFrontPct: 50,
    frontHeel: 'flat',
    backHeel: 'flat',
    frontKnee: 'bent',
    backKnee: 'bent',
    leanDeg: 0,
  },
  beom: {
    frontToeDeg: 0,
    backToeDeg: 30,
    lengthL: [0.9, 0.9],
    widthL: [0, 0.5],
    weightFrontPct: 10,
    frontHeel: 'raised',
    backHeel: 'flat',
    frontKnee: 'bent',
    backKnee: 'bent',
    leanDeg: 0,
  },
  hakdari: {
    frontToeDeg: 0,
    backToeDeg: 0,
    lengthL: null,
    widthL: null,
    weightFrontPct: 0,
    frontHeel: 'lifted',
    backHeel: 'flat',
    frontKnee: 'bent',
    backKnee: 'bent',
    leanDeg: 0,
  },
};

export interface StanceTolerance {
  /** Compute allowed margin in L around a nominal target value. */
  marginL: (refMaxL: number) => number;
  /** Allowed angle margin in degrees (ST01, ST02, ST09, ST10, ST11). */
  marginDeg: number;
  /** Allowed weight margin in percentage points (ST05/ST06). */
  marginPct: number;
  /** Max allowed heel lift in L when heel must stay flat (ST07, ST08). */
  heelFlatL: number;
}

/**
 * Derive per-criterion tolerances from the single user-configurable `stanceTolerancePct` (%).
 * - At `0%`: exact base spec tolerances (`±0.05L`, `±5°`, `±5%`, `0.03L` heel flat).
 * - At `15%` (default): practical MediaPipe single-camera margins (`>=0.15L`, `±11°`, `±12.5%`, `0.105L`).
 */
export function computeStanceTolerance(tolPct: number): StanceTolerance {
  const clamped = Math.max(0, Math.min(50, Number.isFinite(tolPct) ? tolPct : 15));
  const k = clamped / 100;
  return {
    marginL: (refMaxL: number) => Math.max(0.05, k, refMaxL * k),
    marginDeg: 5 + clamped * 0.4,
    marginPct: 5 + clamped * 0.5,
    heelFlatL: 0.03 + k * 0.5,
  };
}
