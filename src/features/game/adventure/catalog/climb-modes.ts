/**
 * Data-driven definitions for the two tower-climb modes.
 * World space: Y+ points down, ground floor is y = 0, higher ground is negative.
 */

export type ClimbMode = 'ASCENSION' | 'RUSH';

export interface SpeedCurvePoint {
  /** Climbed height in px (best height reached). */
  heightPx: number;
  /** Multiplier applied to `timeRisePxPerSec`. */
  mult: number;
}

export interface ClimbModeSpec {
  id: ClimbMode;
  name: string;
  tagline: string;
  description: string;
  /** Difficulty ratings (1..10) shown in the lobby. */
  ratings: { pressure: number; reflex: number; planning: number };
  /** World Y of the spike surface when the run starts (below the floor). */
  startSpikeY: number;
  /**
   * Progress rule: the spike surface is never lower than
   * `-bestHeightPx + progressGapPx`. `null` disables the rule.
   */
  progressGapPx: number | null;
  /** Time rule: base rise speed. 0 disables the rule. */
  timeRisePxPerSec: number;
  /** Piecewise-linear multiplier over best height (rest sections dip below 1). */
  speedCurve: readonly SpeedCurvePoint[];
  /** Distance below the spike surface at which the warning chip appears. */
  warnGapPx: number;
}

export const CLIMB_MODES: Record<ClimbMode, ClimbModeSpec> = {
  ASCENSION: {
    id: 'ASCENSION',
    name: 'Chinh phục',
    tagline: 'Chính xác · tính toán',
    description: 'Thanh gai chỉ dâng theo độ cao bạn đạt được. Đứng nghỉ thoải mái, nhưng rơi quá xa là chạm gai.',
    ratings: { pressure: 6, reflex: 7, planning: 10 },
    startSpikeY: 64,
    progressGapPx: null,
    timeRisePxPerSec: 0,
    speedCurve: [{ heightPx: 0, mult: 1 }],
    warnGapPx: 150,
  },
  RUSH: {
    id: 'RUSH',
    name: 'Truy đuổi',
    tagline: 'Nhanh · căng thẳng',
    description: 'Thanh gai liên tục dâng lên, không cho phép đứng chờ. Leo nhanh để không bị bắt kịp.',
    ratings: { pressure: 9, reflex: 10, planning: 7 },
    startSpikeY: 168,
    progressGapPx: null,
    timeRisePxPerSec: 38,
    speedCurve: [
      { heightPx: 0, mult: 0.75 },
      { heightPx: 300, mult: 1.05 },
      { heightPx: 600, mult: 1.4 },
      { heightPx: 1000, mult: 1.9 },
      { heightPx: 1400, mult: 2.35 },
      { heightPx: 1800, mult: 2.8 },
    ],
    warnGapPx: 160,
  },
};

export const CLIMB_MODE_LIST: readonly ClimbModeSpec[] = [CLIMB_MODES.ASCENSION, CLIMB_MODES.RUSH];

export function getClimbModeSpec(mode: ClimbMode): ClimbModeSpec {
  return CLIMB_MODES[mode];
}

export function isClimbMode(value: unknown): value is ClimbMode {
  return value === 'ASCENSION' || value === 'RUSH';
}

export function sampleSpeedMult(curve: readonly SpeedCurvePoint[], heightPx: number): number {
  if (curve.length === 0) return 1;
  if (heightPx <= curve[0].heightPx) return curve[0].mult;
  for (let i = 1; i < curve.length; i += 1) {
    const a = curve[i - 1];
    const b = curve[i];
    if (heightPx <= b.heightPx) {
      const t = (heightPx - a.heightPx) / Math.max(1, b.heightPx - a.heightPx);
      return a.mult + (b.mult - a.mult) * t;
    }
  }
  return curve[curve.length - 1].mult;
}

/** Height shown in metres (10 world px = 1 m). */
export function pxToMeters(px: number): number {
  return Math.round(px / 10);
}
