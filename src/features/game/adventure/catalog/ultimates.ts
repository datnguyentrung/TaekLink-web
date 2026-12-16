import type { UltimateSpec } from '../contracts/adventure.types.ts';
import { TECHNIQUE_CATALOG } from './skills.ts';

export const DEFAULT_ULTIMATE_ID = 'cuon360';

export const ULTIMATE_CATALOG: Record<string, UltimateSpec> = {
  cuon360: {
    id: 'cuon360',
    name: 'Cuốn 360',
    description:
      'Tuyệt kỹ xoay người 360° tung cước Tolo tối thượng, gây 650% sát thương Tolo cơ sở (156 × Cường Lực). Không bị đá chặn.',
    ownedByDefault: true,
    unlockCondition: 'Mặc định sở hữu cho mọi võ sinh',
    kiCost: 100,
    gapMin: 22,
    gapMax: 100,
    requiresLos: false,
    damageFormula: 'tolo_650',
    baseDamageMultiplier: 6.5,
    videoUrl: '/game/adventure/cuon360.mp4',
    durationMs: 2300,
  },
  lien_hoan_cuoc: {
    id: 'lien_hoan_cuoc',
    name: 'Tam Liên Hoàn Cước',
    description:
      'Ba đòn cước liên tiếp xuyên phòng ngự ở cự ly cận chiến (18–85px), hiệu quả cao khi Boss đang sơ hở.',
    ownedByDefault: false,
    unlockCondition: 'Hoàn thành Chương 1 và đạt 100% bài kiểm tra kiến thức đai Vàng',
    kiCost: 100,
    gapMin: 18,
    gapMax: 85,
    requiresLos: true,
    damageFormula: 'special_combo',
    baseDamageMultiplier: 6.0,
    videoUrl: '/game/adventure/cuon360.mp4',
    durationMs: 2300,
  },
  chan_khong_pha: {
    id: 'chan_khong_pha',
    name: 'Chấn Không Phá',
    description:
      'Sóng nội lực tầm trung-xa (70–190px) phá thế ra đòn của Boss, yêu cầu đường ngắm thông thoáng.',
    ownedByDefault: false,
    unlockCondition: 'Đánh bại Hộ Vệ Trúc Lâm và được HLV xác nhận kỹ thuật Đạp Ngang',
    kiCost: 100,
    gapMin: 70,
    gapMax: 190,
    requiresLos: true,
    damageFormula: 'shockwave',
    baseDamageMultiplier: 5.5,
    videoUrl: '/game/adventure/cuon360.mp4',
    durationMs: 2300,
  },
};

export const ULTIMATE_LIST: readonly UltimateSpec[] = Object.values(ULTIMATE_CATALOG);

export function getUltimateSpec(id: string): UltimateSpec {
  return ULTIMATE_CATALOG[id] ?? ULTIMATE_CATALOG[DEFAULT_ULTIMATE_ID];
}

export function computeUltimateDamage(
  ultimateId: string,
  powerMult: number,
  statDamageMult = 1
): number {
  const spec = getUltimateSpec(ultimateId);
  const baseTolo = TECHNIQUE_CATALOG.tolo.damage; // 24
  return Math.round(baseTolo * spec.baseDamageMultiplier * powerMult * statDamageMult);
}
