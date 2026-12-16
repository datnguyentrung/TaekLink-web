import type { CardCatalogEntry } from './index';
import { cardLevelFactorV62 } from '../progression/curve.v62';

/** GDD V6.2, Ch.08–09 / I14-A. Presentation only; never mutates combat programs. */
interface EffectOperation {
  op: string;
  mult?: number;
  ratio?: number;
  magnitude?: number;
  duration?: number;
  pen?: number;
  penIfShield?: number;
  count?: number;
  onHit?: { key: string; magnitude: number; duration: number };
}

export interface CardEffectLine {
  key: string;
  label: string;
  value: string;
  description: string;
  scalesWithLevel: boolean;
}

const formatNumber = (value: number) =>
  new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 }).format(value);
const percent = (ratio: number) => `${formatNumber(ratio * 100)}%`;
const points = (ratio: number) => `${formatNumber(ratio * 100)} điểm %`;

export function cardLevelFactor(level: number): number {
  return cardLevelFactorV62(level);
}

export function cardTargetLabel(card: CardCatalogEntry): string {
  switch (card.targetType) {
    case 'SELF': return 'Bản thân võ sĩ sử dụng';
    case 'ALLY': return 'Chọn 1 đồng minh còn sống';
    case 'TEAM': return 'Tất cả đồng minh còn sống (gồm người dùng)';
    case 'ENEMY': return '1 kẻ địch';
    default: return 'Mục tiêu chưa được mô tả';
  }
}

export function cardActionDescription(card: CardCatalogEntry): string {
  return card.actionType === 'TACTICAL'
    ? 'Áp dụng chiến thuật trước lượt hành động. Võ sĩ dùng thẻ vẫn đánh thường ở lượt của mình.'
    : 'Dùng kỹ năng này thay cho đòn đánh thường của võ sĩ trong vòng.';
}

export function cardCooldownDescription(cooldown: number): string {
  return cooldown === 0
    ? 'Không có vòng chờ; có thể được rút lại từ vòng kế tiếp.'
    : `Sau khi dùng, chờ ${cooldown} vòng tiếp theo rồi mới có thể rút lại thẻ.`;
}

/** Coefficients are read from the catalog; only HIT/HEAL/SHIELD scale with card level. */
export function describeCardEffects(card: CardCatalogEntry, level = 1): CardEffectLine[] {
  const program: readonly EffectOperation[] = card.program;
  const factor = cardLevelFactor(level);
  const lines: CardEffectLine[] = [];
  const targets = card.targetType === 'TEAM' ? 'mỗi đồng minh còn sống' : card.targetType === 'ALLY' ? 'đồng minh được chọn' : 'bản thân';
  const hitOps = program.filter((op) => op.op === 'HIT');
  let hitIndex = 0;

  for (const [index, op] of program.entries()) {
    const key = `${index}-${op.op}`;
    const line = (label: string, value: string, description: string, scalesWithLevel = false) =>
      lines.push({ key, label, value, description, scalesWithLevel });
    switch (op.op) {
      case 'HIT': {
        hitIndex++;
        line(
          hitOps.length > 1 ? `Đòn ${hitIndex}/${hitOps.length}` : 'Sát thương',
          `${percent((op.mult ?? 1) * factor)} ATK`,
          hitIndex === 1
            ? 'Gây sát thương lên 1 kẻ địch trong lần đánh này, dựa trên ATK của võ sĩ dùng thẻ; không tăng vĩnh viễn chỉ số ATK. Sát thương thực tế còn phụ thuộc phòng thủ, né, chí mạng và hiệu ứng chiến đấu.'
            : 'Đánh tiếp cùng mục tiêu trong hành động này. Chuỗi đòn dừng nếu võ sĩ sử dụng hoặc mục tiêu bị hạ.',
          true,
        );
        if (op.pen) lines.push({ key: `${key}-pen`, label: 'Xuyên giáp', value: `Bỏ qua ${percent(op.pen)} DEF`, description: 'Chỉ áp dụng khi tính sát thương đòn này; không giảm vĩnh viễn phòng thủ địch.', scalesWithLevel: false });
        if (op.penIfShield) lines.push({ key: `${key}-pen-shield`, label: 'Xuyên giáp có điều kiện', value: `Bỏ qua ${percent(op.penIfShield)} DEF`, description: 'Chỉ áp dụng cho đòn này nếu địch có khiên lúc bắt đầu hành động; không tự phá khiên.', scalesWithLevel: false });
        if (op.onHit) lines.push({ key: `${key}-on-hit`, label: 'Sau khi đánh trúng', value: `Giảm ${percent(op.onHit.magnitude)} ${op.onHit.key === 'DEF_DOWN' ? 'DEF (phòng thủ)' : 'ATK (tấn công)'} địch`, description: 'Chỉ kích hoạt nếu đòn không bị né và mục tiêu còn sống. Hiệu lực từ sau đòn trúng đến hết vòng hiện tại.', scalesWithLevel: false });
        break;
      }
      case 'SHIELD':
        line('Tạo khiên', `${percent((op.ratio ?? 0) * factor)} HP tối đa`, `Tạo khiên cho ${targets}, tính theo HP tối đa của người nhận. Hấp thụ sát thương đến khi bị phá hoặc hết vòng hiện tại. Tổng khiên không vượt 50% HP tối đa.`, true);
        break;
      case 'HEAL':
        line('Hồi máu', `${percent((op.ratio ?? 0) * factor)} HP tối đa`, `Hồi ngay cho ${targets}, tính theo HP tối đa của người nhận và hệ số hồi của người dùng. Không vượt HP tối đa, không chí mạng và không hồi sinh.`, true);
        break;
      case 'EVADE':
        line('Tỷ lệ né', `+${points(op.magnitude ?? 0)}`, `Tăng tỷ lệ né của ${targets} từ lúc áp dụng đến hết vòng hiện tại. Ví dụ +5 điểm % biến 10% thành 15%. Tỷ lệ né sau mọi hiệu ứng tối đa 30%.`);
        break;
      case 'CRIT_UP':
        line('Tỷ lệ chí mạng', `+${points(op.magnitude ?? 0)}`, `Tăng tỷ lệ chí mạng của ${targets} cho các hành động còn lại đến hết vòng hiện tại. Tỷ lệ sau mọi hiệu ứng tối đa 50%.`);
        break;
      case 'SPD_UP':
        line('Tốc độ', `+${percent(op.magnitude ?? 0)} SPD`, 'Có hiệu lực đến hết lúc khóa lượt vòng kế tiếp, giúp xếp thứ tự ở lần khóa đó. Không đổi thứ tự hành động đã khóa trong vòng hiện tại.');
        break;
      case 'ATK_UP':
        line('Tấn công', `+${percent(op.magnitude ?? 0)} ATK`, `Tăng ATK của ${targets} cho các hành động còn lại đến hết vòng hiện tại. Đây là buff tạm thời, không cộng chỉ số vĩnh viễn.`);
        break;
      case 'ATK_DOWN':
        line('Làm yếu địch', `−${percent(op.magnitude ?? 0)} ATK`, 'Giảm ATK của 1 kẻ địch từ lúc áp dụng đến hết vòng hiện tại. Không cần đánh trúng để kích hoạt.');
        break;
      case 'DR':
        line('Giảm sát thương nhận', percent(op.magnitude ?? 0), `Áp dụng cho ${targets} từ lúc dùng đến hết vòng hiện tại. Tổng giảm sát thương từ mọi nguồn tối đa 60%.`);
        break;
      case 'TAUNT':
        line('Khiêu khích', 'Đổi mục tiêu đòn đánh đơn', 'Chỉ kích hoạt nếu người dùng đứng hàng trước. Sau hành động, kéo đòn đơn có thể chuyển hướng về mình đến hết vòng; không đổi mục tiêu đòn đánh toàn đội.');
        break;
      case 'COUNTER':
        line('Phản đòn', `${percent(op.mult ?? 0)} ATK`, 'Một lần trong vòng, khi nhận đòn không bị né (kể cả khiên hấp thụ hết), phản công nếu cả người dùng và kẻ đánh còn sống. Hết hiệu lực cuối vòng; không kích hoạt chuỗi phản đòn.');
        break;
      case 'CLEANSE':
        line('Giải hiệu ứng', `Xóa ${op.count ?? 1} hiệu ứng bất lợi`, `Xóa ngay cho ${targets}; ưu tiên choáng → giảm ATK → giảm DEF → giảm tốc độ → cháy. Không xóa cơ chế giai đoạn hoặc miễn nhiễm của Boss.`);
        break;
      case 'STUN':
        line('Choáng', 'Bỏ qua 1 hành động kế tiếp', 'Áp dụng lên địch trong vòng hiện tại nếu không miễn choáng; không cần đánh trúng. Hết cuối vòng. Boss miễn choáng trong 2 vòng sau lần choáng có hiệu lực.');
        break;
      case 'BREAK':
        line('Phá khiên', 'Xóa toàn bộ khiên địch', 'Thực hiện ngay trước khi tính đòn đánh của thẻ. Khiên vẫn bị phá nếu đòn đánh sau đó bị né; nếu người dùng bị choáng trước khi hành động thì không phá.');
        break;
      default:
        line('Hiệu ứng', 'Chưa có mô tả', 'Hiệu ứng này cần được bổ sung trước khi phát hành.');
    }
  }
  return lines;
}

/** Player-facing essentials: target, amount and expiry; no combat implementation details. */
export function summarizeCardEffects(card: CardCatalogEntry, level = 1): string[] {
  const program: readonly EffectOperation[] = card.program;
  const factor = cardLevelFactor(level);
  const target = card.targetType === 'TEAM' ? 'toàn đội' : card.targetType === 'ALLY' ? '1 đồng minh' : 'bản thân';
  const subject = card.targetType === 'TEAM' ? 'Toàn đội' : card.targetType === 'ALLY' ? '1 đồng minh' : 'Bản thân';
  const hits = program.filter((op) => op.op === 'HIT');
  let hitsShown = false;
  const result: string[] = [];
  for (const op of program) {
    switch (op.op) {
      case 'HIT':
        if (!hitsShown) {
          const damage = hits.map((hit) => `${percent((hit.mult ?? 1) * factor)} ATK`);
          result.push(hits.length === 1 ? `Gây ${damage[0]} lên 1 kẻ địch.` : damage.every((value) => value === damage[0]) ? `${hits.length} đòn × ${damage[0]} lên 1 kẻ địch.` : `${hits.length} đòn (${damage.join(' + ')}) lên 1 kẻ địch.`);
          hitsShown = true;
        }
        if (op.pen) result.push(`Bỏ qua ${percent(op.pen)} phòng thủ của địch trong đòn này.`);
        if (op.penIfShield) result.push(`Bỏ qua ${percent(op.penIfShield)} phòng thủ nếu địch có khiên lúc bắt đầu.`);
        if (op.onHit) result.push(`Đánh trúng và địch còn sống: giảm ${percent(op.onHit.magnitude)} ${op.onHit.key === 'DEF_DOWN' ? 'phòng thủ' : 'ATK'} địch đến hết vòng.`);
        break;
      case 'SHIELD': result.push(`Tạo khiên ${percent((op.ratio ?? 0) * factor)} HP tối đa cho ${target}, đến hết vòng.`); break;
      case 'HEAL': result.push(`Hồi ngay ${percent((op.ratio ?? 0) * factor)} HP tối đa cho ${target}.`); break;
      case 'EVADE': result.push(`${subject} +${points(op.magnitude ?? 0)} né trong vòng này.`); break;
      case 'CRIT_UP': result.push(`${subject} +${points(op.magnitude ?? 0)} chí mạng trong vòng này.`); break;
      case 'SPD_UP': result.push(`+${percent(op.magnitude ?? 0)} tốc độ cho lần khóa lượt vòng sau.`); break;
      case 'ATK_UP': result.push(`Tăng ${percent(op.magnitude ?? 0)} ATK cho ${target} đến hết vòng.`); break;
      case 'ATK_DOWN': result.push(`Giảm ${percent(op.magnitude ?? 0)} ATK địch đến hết vòng; không cần đánh trúng.`); break;
      case 'DR': result.push(`${subject} nhận ít hơn ${percent(op.magnitude ?? 0)} sát thương trong vòng này.`); break;
      case 'TAUNT': result.push('Ở hàng trước: kéo đòn đánh đơn về mình đến hết vòng.'); break;
      case 'COUNTER': result.push(`Phản ${percent(op.mult ?? 0)} ATK khi nhận đòn trúng, 1 lần/vòng nếu còn sống.`); break;
      case 'CLEANSE': result.push(`Xóa ngay ${op.count ?? 1} hiệu ứng bất lợi cho ${target === 'toàn đội' ? 'mỗi đồng minh' : target}.`); break;
      case 'STUN': result.push('Địch bỏ qua 1 hành động trong vòng này nếu không miễn choáng.'); break;
      case 'BREAK': result.push('Phá hết khiên địch trước đòn đánh, kể cả khi đòn đánh bị né.'); break;
      default: result.push('Hiệu ứng đang được cập nhật.');
    }
  }
  return result;
}

/** Two short lines for deck selection; detailed conditions remain in the inspector. */
export function deckCardEffectLines(card: CardCatalogEntry, level = 1): string[] {
  const program: readonly EffectOperation[] = card.program;
  const factor = cardLevelFactor(level);
  const self = card.targetType === 'SELF';
  const target = card.targetType === 'TEAM' ? 'Toàn đội' : card.targetType === 'ALLY' ? '1 đồng minh' : self ? 'Bản thân' : '1 địch';
  const lines: string[] = [];
  const hits = program.filter((op) => op.op === 'HIT');
  if (hits.length) {
    lines.push(`${hits.length > 1 ? `${hits.length}×` : ''}${percent((hits[0].mult ?? 1) * factor)} ATK · 1 địch`);
  }
  for (const op of program) {
    switch (op.op) {
      case 'HIT':
        if (op.pen) lines.push(`Xuyên ${percent(op.pen)} giáp`);
        if (op.penIfShield) lines.push(`Xuyên ${percent(op.penIfShield)} nếu có khiên`);
        if (op.onHit) lines.push(`Trúng: −${percent(op.onHit.magnitude)} ${op.onHit.key === 'DEF_DOWN' ? 'DEF' : 'ATK'}`);
        break;
      case 'SHIELD':
      case 'HEAL':
        lines.push(`${self ? 'Tự ' : ''}${op.op === 'SHIELD' ? (self ? 'khiên' : 'Khiên') : (self ? 'hồi' : 'Hồi')} ${percent((op.ratio ?? 0) * factor)} HPmax`);
        if (!self) lines.push(target);
        break;
      case 'EVADE': lines.push(`+${points(op.magnitude ?? 0)} né${self ? ' · Tự' : ''}`); break;
      case 'CRIT_UP': lines.push(`+${points(op.magnitude ?? 0)} chí mạng`); if (!self) lines.push(target); break;
      case 'SPD_UP': lines.push(`+${percent(op.magnitude ?? 0)} SPD vòng sau`); break;
      case 'ATK_UP': lines.push(`+${percent(op.magnitude ?? 0)} ATK`, target); break;
      case 'ATK_DOWN': lines.push(`−${percent(op.magnitude ?? 0)} ATK địch`); break;
      case 'DR': lines.push(`${self ? 'Tự giảm' : 'Giảm'} ${percent(op.magnitude ?? 0)} sát thương`); if (!self) lines.push(target); break;
      case 'TAUNT': lines.push('Hút đòn đơn · Hàng trước'); break;
      case 'COUNTER': lines.push(`Phản ${percent(op.mult ?? 0)} ATK`); break;
      case 'CLEANSE': {
        const text = `Xóa ${op.count ?? 1} bất lợi`;
        const index = lines.indexOf(target);
        if (index >= 0) lines[index] = `${target} · ${text}`;
        else lines.push(text);
        break;
      }
      case 'STUN': lines.push('Choáng 1 lượt · 1 địch'); break;
      case 'BREAK': lines.push('Phá hết khiên'); break;
    }
  }
  return Array.from(new Set(lines));
}

export function cardUpgradeSummary(card: CardCatalogEntry, level: number): string | null {
  if (level >= 5) return null;
  const effects = describeCardEffects(card, level + 1).filter((effect) => effect.scalesWithLevel);
  if (!effects.length) return 'Hiệu ứng giữ nguyên khi nâng cấp.';
  const hits = effects.filter((effect) => effect.label.startsWith('Đòn '));
  const values = hits.length > 1
    ? [`${hits.length} đòn × ${hits[0].value}`, ...effects.filter((effect) => !effect.label.startsWith('Đòn ')).map((effect) => `${effect.label}: ${effect.value}`)]
    : effects.map((effect) => `${effect.label}: ${effect.value}`);
  return `Cấp ${level + 1}: ${values.join(' · ')}`;
}
