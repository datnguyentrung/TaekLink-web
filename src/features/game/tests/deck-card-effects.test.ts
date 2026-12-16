import { describe, expect, it } from 'vitest';
import { CARDS_BY_ID, GAME_CATALOG } from '../catalog';
import { deckCardEffectLines } from '../catalog/card-effects';

describe('Compact deck selection descriptions', () => {
  it('covers all 36 cards at every level with at most two nonempty lines', () => {
    for (const card of GAME_CATALOG.cards.cards) {
      for (let level = 1; level <= 5; level++) {
        const lines = deckCardEffectLines(card, level);
        expect(lines.length).toBeGreaterThan(0);
        expect(lines.length).toBeLessThanOrEqual(2);
        expect(lines.every((line) => line.trim().length > 0)).toBe(true);
      }
    }
  });
  it('retains multi-hit damage, enemy targets and conditional penetration', () => {
    expect(deckCardEffectLines(CARDS_BY_ID.get('C25')!, 2)).toEqual(['3×97,2% ATK · 1 địch']);
    expect(deckCardEffectLines(CARDS_BY_ID.get('C33')!)).toEqual(['300% ATK · 1 địch', 'Xuyên 15% nếu có khiên']);
  });
  it('keeps healing targets, cleanse and non-scaling counter damage', () => {
    expect(deckCardEffectLines(CARDS_BY_ID.get('C32')!)).toEqual(['Hồi 15% HPmax', 'Toàn đội · Xóa 1 bất lợi']);
    expect(deckCardEffectLines(CARDS_BY_ID.get('C08')!, 5)).toEqual(['Tự khiên 12% HPmax', 'Phản 50% ATK']);
    expect(deckCardEffectLines(CARDS_BY_ID.get('C10')!)).toEqual(['Hồi 10% HPmax', '1 đồng minh']);
  });
});
