/**
 * GDD V6.2 — Appendix I14-A: Early-Game Growth Curves (Companion g(L) & Card Level Factor).
 * All companion stats use exact rational g(L) before flooring.
 */

export const PROGRESSION_CURVE_VERSION = 62;

/** Card level factor in basis points (Lv1..Lv5: 1.00, 1.08, 1.12, 1.16, 1.20). */
export const CARD_LEVEL_FACTOR_BP: readonly number[] = [10000, 10800, 11200, 11600, 12000];

export function cardLevelFactorBpV62(level: number): number {
  const clamped = Math.max(1, Math.min(5, Math.trunc(level)));
  return CARD_LEVEL_FACTOR_BP[clamped - 1];
}

export function cardLevelFactorV62(level: number): number {
  return cardLevelFactorBpV62(level) / 10000;
}

/**
 * Exact rational representation of g(L):
 * - L = 1: 0 / 1
 * - L = 2: 2 / 1
 * - 3 <= L <= 6: 2 + 1.25 * (L - 2) = (8 + 5 * (L - 2)) / 4
 * - 7 <= L <= 20: 7 + 12 * (L - 6) / 14 = (98 + 12 * (L - 6)) / 14
 */
export function companionProgressRational(level: number): { num: number; den: number } {
  const lv = Math.max(1, Math.min(20, Math.trunc(level)));
  if (lv === 1) return { num: 0, den: 1 };
  if (lv === 2) return { num: 2, den: 1 };
  if (lv <= 6) return { num: 8 + 5 * (lv - 2), den: 4 };
  return { num: 98 + 12 * (lv - 6), den: 14 };
}

export function companionProgressG(level: number): number {
  const { num, den } = companionProgressRational(level);
  return num / den;
}

export interface CompanionBaseStats {
  baseHp: number;
  atkWeight: number;
  baseDef: number;
  baseSpd: number;
}

export interface ComputedCompanionStats {
  level: number;
  hp: number;
  def: number;
  spd: number;
  atkBp: number;
  atkCenti: number;
}

export function computeCompanionStatsV62(
  base: CompanionBaseStats,
  level: number,
  cmdBaseAtkCenti: number,
): ComputedCompanionStats {
  const { num, den } = companionProgressRational(level);
  const hp = base.baseHp + Math.floor((18 * num) / den);
  const def = base.baseDef + Math.floor(num / den);
  const spd = base.baseSpd + Math.floor(num / den);
  // ATK% = 14.00% + 0.08% * (atkWeight - 55) + 0.20% * g(L)
  // In basis points: 1400 + 8 * (atkWeight - 55) + (20 * num) / den
  const atkBp = Math.round(1400 + 8 * (base.atkWeight - 55) + (20 * num) / den);
  const atkCenti = Math.floor((cmdBaseAtkCenti * atkBp) / 10000);
  return {
    level: Math.max(1, Math.min(20, Math.trunc(level))),
    hp,
    def,
    spd,
    atkBp,
    atkCenti,
  };
}
