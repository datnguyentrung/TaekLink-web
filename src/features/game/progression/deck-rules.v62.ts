import { CARDS_BY_ID } from '../catalog';

/**
 * GDD V6.1/V6.2 — Appendix H02-A & H02-B:
 * Progressive Deck Bounds, Quotas, Suggested Presets, and First-Clear Grants.
 */

export interface DeckRule {
  minCards: number;
  maxCards: number;
  minAttack: number;
  minDefenseOrHeal: number;
  suggestedIds: readonly string[];
  label: string;
}

export function getDeckRule(highestStageCleared: number, isLegacyV60 = false): DeckRule {
  let base: DeckRule;
  if (highestStageCleared <= 0) {
    base = {
      minCards: 3,
      maxCards: 3,
      minAttack: 1,
      minDefenseOrHeal: 1,
      suggestedIds: ['C01', 'C04', 'C05'],
      label: '3 thẻ (Tân thủ)',
    };
  } else if (highestStageCleared === 1) {
    base = {
      minCards: 4,
      maxCards: 4,
      minAttack: 2,
      minDefenseOrHeal: 1,
      suggestedIds: ['C01', 'C02', 'C04', 'C05'],
      label: '4 thẻ (Sau ải 1)',
    };
  } else if (highestStageCleared === 2) {
    base = {
      minCards: 5,
      maxCards: 6,
      minAttack: 2,
      minDefenseOrHeal: 2,
      suggestedIds: ['C01', 'C02', 'C04', 'C05', 'C09'],
      label: '5–6 thẻ (Sau ải 2)',
    };
  } else if (highestStageCleared <= 4) {
    base = {
      minCards: 6,
      maxCards: 8,
      minAttack: 2,
      minDefenseOrHeal: 2,
      suggestedIds: ['C01', 'C02', 'C04', 'C05', 'C09', 'C10'],
      label: '6–8 thẻ (Sau ải 3–4)',
    };
  } else if (highestStageCleared <= 8) {
    base = {
      minCards: 8,
      maxCards: 10,
      minAttack: 3,
      minDefenseOrHeal: 2,
      suggestedIds: ['C01', 'C02', 'C07', 'C04', 'C05', 'C09', 'C10', 'C11'],
      label: '8–10 thẻ (Sau ải 5–8)',
    };
  } else {
    base = {
      minCards: 10,
      maxCards: 12,
      minAttack: 3,
      minDefenseOrHeal: 2,
      suggestedIds: ['C01', 'C02', 'C03', 'C07', 'C04', 'C05', 'C09', 'C10', 'C11', 'C12'],
      label: '10–12 thẻ (Trưởng thành)',
    };
  }

  if (isLegacyV60 && base.maxCards < 12) {
    return { ...base, maxCards: 12 };
  }
  return base;
}

export interface DeckValidationResult {
  valid: boolean;
  error: string | null;
  tCount: number;
  phCount: number;
  uniqueCount: number;
  rule: DeckRule;
}

export function validateDeckV62(
  cardIds: readonly string[],
  ownedCardIds: ReadonlySet<string> | Record<string, unknown>,
  highestStageCleared: number,
  isLegacyV60 = false,
): DeckValidationResult {
  const rule = getDeckRule(highestStageCleared, isLegacyV60);
  const ownedSet = ownedCardIds instanceof Set ? ownedCardIds : new Set(Object.keys(ownedCardIds));
  const unique = new Set(cardIds);

  if (unique.size !== cardIds.length) {
    return { valid: false, error: 'Không thể thêm cùng một thẻ hai lần.', tCount: 0, phCount: 0, uniqueCount: unique.size, rule };
  }

  for (const id of unique) {
    if (!ownedSet.has(id)) {
      return { valid: false, error: `Thẻ ${id} chưa sở hữu.`, tCount: 0, phCount: 0, uniqueCount: unique.size, rule };
    }
  }

  let tCount = 0;
  let phCount = 0;
  for (const id of unique) {
    const c = CARDS_BY_ID.get(id);
    if (c?.category === 'T') tCount += 1;
    if (c?.category === 'P' || c?.category === 'H') phCount += 1;
  }

  if (unique.size < rule.minCards) {
    return {
      valid: false,
      error: `Cần ít nhất ${rule.minCards} thẻ (hiện có ${unique.size}/${rule.maxCards}).`,
      tCount,
      phCount,
      uniqueCount: unique.size,
      rule,
    };
  }
  if (unique.size > rule.maxCards) {
    return {
      valid: false,
      error: `Tối đa ${rule.maxCards} thẻ ở mốc hiện tại.`,
      tCount,
      phCount,
      uniqueCount: unique.size,
      rule,
    };
  }
  if (tCount < rule.minAttack) {
    return {
      valid: false,
      error: `Cần thêm ${rule.minAttack - tCount} thẻ Tấn công (T).`,
      tCount,
      phCount,
      uniqueCount: unique.size,
      rule,
    };
  }
  if (phCount < rule.minDefenseOrHeal) {
    return {
      valid: false,
      error: `Cần thêm ${rule.minDefenseOrHeal - phCount} thẻ Phòng thủ/Hồi phục (P/H).`,
      tCount,
      phCount,
      uniqueCount: unique.size,
      rule,
    };
  }

  return { valid: true, error: null, tCount, phCount, uniqueCount: unique.size, rule };
}

/** Build a valid suggested deck strictly from owned cards (never auto-buys). */
export function buildSuggestedDeck(
  ownedCardIds: ReadonlySet<string> | Record<string, unknown>,
  highestStageCleared: number,
): string[] {
  const ownedSet = ownedCardIds instanceof Set ? ownedCardIds : new Set(Object.keys(ownedCardIds));
  const rule = getDeckRule(highestStageCleared, false);
  const picked: string[] = [];

  for (const id of rule.suggestedIds) {
    if (ownedSet.has(id) && !picked.includes(id) && picked.length < rule.maxCards) {
      picked.push(id);
    }
  }

  if (picked.length < rule.minCards) {
    for (const id of ownedSet) {
      if (!picked.includes(id) && picked.length < rule.minCards) {
        picked.push(id);
      }
    }
  }

  return picked;
}

export interface StageFirstClearGrant {
  heroes?: readonly string[];
  cards?: readonly string[];
  conditionalCardsIfUnowned?: readonly string[];
}

export const FIRST_CLEAR_GRANTS_V62: Record<number, StageFirstClearGrant> = {
  1: { heroes: ['H03'], cards: ['C02'] },
  2: { cards: ['C09'] },
  3: { cards: ['C10', 'C11'] },
  4: { cards: ['C07'] },
  5: { cards: ['C06', 'C08'], conditionalCardsIfUnowned: ['C03'] },
  9: { cards: ['C12'] },
  10: { cards: ['C13'] },
  20: { cards: ['C19'] },
  30: { cards: ['C25'] },
};
