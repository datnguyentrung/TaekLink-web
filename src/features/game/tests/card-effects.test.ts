import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CARDS_BY_ID, GAME_CATALOG } from '../catalog';
import { cardActionDescription, cardCooldownDescription, cardLevelFactor, cardTargetLabel, describeCardEffects, summarizeCardEffects, cardUpgradeSummary } from '../catalog/card-effects';
import { CardEffectDetails } from '../components/CardEffectDetails';

const card = (id: string) => CARDS_BY_ID.get(id)!;
const values = (id: string, level = 1) => describeCardEffects(card(id), level).map((effect) => effect.value);

// Independent golden values transcribed from GDD V6 Ch.08 / C07, not generated from the formatter.
const GDD_LEVEL_ONE: Record<string, string[]> = {
  C01: ['120% ATK'], C02: ['130% ATK'], C03: ['115% ATK', 'Bỏ qua 10% DEF'],
  C04: ['15% HP tối đa'], C05: ['20% HP tối đa'], C06: ['+5 điểm %', '+10% SPD'],
  C07: ['180% ATK'], C08: ['10% HP tối đa', '50% ATK'], C09: ['+20% ATK'],
  C10: ['10% HP tối đa'], C11: ['25%', 'Đổi mục tiêu đòn đánh đơn'], C12: ['+10% ATK'],
  C13: ['100% ATK', '100% ATK'], C14: ['170% ATK', 'Bỏ qua 40% DEF'],
  C15: ['30% HP tối đa'], C16: ['8% HP tối đa', 'Xóa 1 hiệu ứng bất lợi'], C17: ['−15% ATK'],
  C18: ['+15 điểm %'], C19: ['210% ATK', 'Giảm 15% DEF (phòng thủ) địch'],
  C20: ['12% HP tối đa'], C21: ['12% HP tối đa'], C22: ['+15 điểm %'],
  C23: ['Bỏ qua 1 hành động kế tiếp'], C24: ['Xóa toàn bộ khiên địch', '140% ATK'],
  C25: ['90% ATK', '90% ATK', '90% ATK'], C26: ['20% HP tối đa'], C27: ['20% HP tối đa'],
  C28: ['150% ATK', 'Giảm 25% ATK (tấn công) địch'], C29: ['+20 điểm %', '+10 điểm %'],
  C30: ['35%'], C31: ['270% ATK', 'Bỏ qua 25% DEF'],
  C32: ['15% HP tối đa', 'Xóa 1 hiệu ứng bất lợi'], C33: ['300% ATK', 'Bỏ qua 15% DEF'],
  C34: ['25% HP tối đa'], C35: ['+25% ATK'], C36: ['25% HP tối đa'],
};

describe('GDD V6 card descriptions', () => {
  it.each(Object.entries(GDD_LEVEL_ONE))('%s matches its GDD level-1 effects', (id, expected) => {
    expect(values(id)).toEqual(expected);
  });

  it('covers every published card, every operation and all five preview levels', () => {
    expect(Object.keys(GDD_LEVEL_ONE).sort()).toEqual(GAME_CATALOG.cards.cards.map((entry) => entry.id).sort());
    for (const entry of GAME_CATALOG.cards.cards) {
      for (const level of [1, 2, 3, 4, 5]) {
        const effects = describeCardEffects(entry, level);
        expect(effects.length).toBeGreaterThanOrEqual(entry.program.length);
        expect(effects.every((effect) => effect.value && effect.description && !effect.value.includes('Chưa'))).toBe(true);
        expect(cardTargetLabel(entry)).not.toContain('chưa');
      }
    }
  });

  it('scales damage, healing and shields by the base value, not compounded per level', () => {
    expect(values('C01', 2)).toEqual(['129,6% ATK']);
    expect(values('C01', 5)).toEqual(['144% ATK']);
    expect(values('C04', 5)).toEqual(['18% HP tối đa']);
    expect(values('C05', 5)).toEqual(['24% HP tối đa']);
    expect(values('C20', 5)).toEqual(['14,4% HP tối đa']);
    expect(values('C25', 2)).toEqual(['97,2% ATK', '97,2% ATK', '97,2% ATK']);
    expect(cardLevelFactor(0)).toBe(1);
    expect(cardLevelFactor(6)).toBe(1.2);
  });

  it('keeps buffs, counter, penetration, cleanse and on-hit debuffs unchanged after upgrading', () => {
    expect(values('C08', 5)).toEqual(['12% HP tối đa', '50% ATK']);
    expect(values('C14', 5)).toEqual(['204% ATK', 'Bỏ qua 40% DEF']);
    expect(values('C16', 5)).toEqual(['9,6% HP tối đa', 'Xóa 1 hiệu ứng bất lợi']);
    expect(values('C19', 5)).toEqual(['252% ATK', 'Giảm 15% DEF (phòng thủ) địch']);
    for (const id of ['C06', 'C09', 'C11', 'C12', 'C17', 'C18', 'C22', 'C23', 'C29', 'C30', 'C35']) {
      expect(values(id, 5)).toEqual(values(id, 1));
    }
  });

  it('explains conditional targeting, expiry and reactions rather than only listing magnitudes', () => {
    expect(describeCardEffects(card('C06'))[1].description).toContain('khóa lượt vòng kế tiếp');
    expect(describeCardEffects(card('C11'))[1].description).toContain('hàng trước');
    expect(describeCardEffects(card('C11'))[1].description).toContain('không đổi mục tiêu đòn đánh toàn đội');
    expect(describeCardEffects(card('C08'))[1].description).toContain('Một lần trong vòng');
    expect(describeCardEffects(card('C19'))[1].description).toContain('mục tiêu còn sống');
    expect(describeCardEffects(card('C23'))[0].description).toContain('miễn choáng trong 2 vòng');
    expect(describeCardEffects(card('C24'))[0].description).toContain('đòn đánh sau đó bị né');
    expect(describeCardEffects(card('C33'))[1].description).toContain('có khiên lúc bắt đầu hành động');
    expect(cardTargetLabel(card('C05'))).toContain('Bản thân');
    expect(cardTargetLabel(card('C10'))).toContain('Chọn 1 đồng minh');
    expect(cardTargetLabel(card('C36'))).toContain('Tất cả đồng minh');
    expect(cardActionDescription(card('C09'))).toContain('vẫn đánh thường');
    expect(cardActionDescription(card('C05'))).toContain('thay cho đòn đánh thường');
    expect(cardCooldownDescription(0)).toContain('vòng kế tiếp');
    expect(cardCooldownDescription(3)).toContain('chờ 3 vòng');
  });

  it('keeps compact descriptions for all 36 cards with essential targets and conditions', () => {
    for (const entry of GAME_CATALOG.cards.cards) {
      const summary = summarizeCardEffects(entry);
      expect(summary.length).toBeGreaterThan(0);
      expect(summary.length).toBeLessThanOrEqual(3);
      expect(summary.join(' ').length).toBeLessThan(240);
      expect(summary.join(' ')).not.toContain('đang được cập nhật');
    }
    expect(summarizeCardEffects(card('C25'))).toEqual(['3 đòn × 90% ATK lên 1 kẻ địch.']);
    expect(summarizeCardEffects(card('C06'))[1]).toContain('khóa lượt vòng sau');
    expect(summarizeCardEffects(card('C11'))[1]).toContain('hàng trước');
    expect(summarizeCardEffects(card('C33'))[1]).toContain('có khiên lúc bắt đầu');
    expect(cardUpgradeSummary(card('C08'), 1)).toBe('Cấp 2: Tạo khiên: 10,8% HP tối đa');
    expect(cardUpgradeSummary(card('C25'), 1)).toBe('Cấp 2: 3 đòn × 97,2% ATK');
  });

  it('renders only the current effect and next upgrade without a selector or five-level table', () => {
    const owned = renderToStaticMarkup(createElement(CardEffectDetails, { card: card('C01'), ownedLevel: 1 }));
    expect(owned).toContain('129,6% ATK');
    expect(owned).toContain('120% ATK');
    expect(owned).toContain('Cấp 2:');
    expect(owned).not.toContain('<select');
    expect(owned).not.toContain('<table');
    expect(owned).not.toContain('Xem hiệu ứng theo cấp thẻ');
    const locked = renderToStaticMarkup(createElement(CardEffectDetails, { card: card('C33') }));
    expect(locked).toContain('300% ATK');
    expect(locked).not.toContain('card-upgrade-effects');
    const max = renderToStaticMarkup(createElement(CardEffectDetails, { card: card('C09'), ownedLevel: 5 }));
    expect(max).toContain('20% ATK');
    expect(max).not.toContain('card-upgrade-effects');
    expect(cardUpgradeSummary(card('C09'), 1)).toBe('Hiệu ứng giữ nguyên khi nâng cấp.');
  });
});
