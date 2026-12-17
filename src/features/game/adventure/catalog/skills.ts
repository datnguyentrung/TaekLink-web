import type {
  EnhancementId,
  EnhancementSpec,
  RunBuild,
  SpecialTechniqueId,
  TechniqueId,
  TechniqueSpec,
  UpgradeOffer,
  UpgradeOption,
} from '../contracts/adventure.types.ts';

export type CastQuality = 'normal' | 'good' | 'perfect';

export const HYBRID_COMBAT_CONFIG = {
  timing: {
    goodMinSec: 0.6,
    perfectMinSec: 0.74,
    perfectMaxSec: 0.88,
    goodMaxSec: 1.0,
    ringScaleSec: 1.2,
  },
  quality: {
    normal: { label: 'NORMAL', dmg: 1.0, size: 1.0, speed: 1.0, breakBudget: 8, hitstopSec: 0.025, color: '#c6e4fa' },
    good: { label: 'GOOD', dmg: 1.3, size: 1.22, speed: 1.12, breakBudget: 17, hitstopSec: 0.055, color: '#83f1bf' },
    perfect: { label: 'PERFECT', dmg: 2.0, size: 1.6, speed: 1.3, breakBudget: 35, hitstopSec: 0.105, color: '#ffd270' },
  },
  counter: {
    meleeRangeWorld: 105,
    damageMult: 1.25, // Perfect 2.0 * 1.25 = 2.5 total before modifiers
    breakMult: 1.5,
  },
  bossBreak: {
    maxGuard: 100,
    brokenDurationSec: 1.5,
  },
  caps: {
    speedMultMax: 4.0,
    sizeMultMax: 2.5,
    aoeRadiusMultMax: 2.0,
    rateMultMax: 3.0,
    effectCountMax: 8,
    bounceMax: 3,
    activeEffectsMax: 64,
    minDelaySec: 0.15,
  },
  baseCooldownSec: 1.0,
} as const;

export const TECHNIQUE_CATALOG: Record<TechniqueId, TechniqueSpec> = {
  tolo: {
    id: 'tolo',
    name: 'Kẹp Tolo',
    shortName: 'Kẹp Tolo',
    kind: 'melee',
    effectKind: 'bolt',
    castMode: 'AUTO_TARGET',
    isStarter: true,
    availability: 'STARTER',
    purchasePrice: 0,
    purchaseCurrency: 'GOLD',
    range: 175,
    damage: 25,
    rate: 0.75,
    projectileSpeed: 290,
    size: 6,
    effectCount: 2,
    delaySec: 0.09,
    bounces: 0,
    activationMin: 0,
    activationMax: 175,
    impactMin: 0,
    impactMax: 175,
    windupRatio: 0.3,
    step: 0,
    cooldown: 1.33,
    kiGain: 9,
    color: '#a9e3c0',
    description: '2 bolt nội lực liên tiếp tầm gần (2.5 DMG tổng).',
  },
  bande: {
    id: 'bande',
    name: 'Đá Bande',
    shortName: 'Bande',
    kind: 'ranged',
    effectKind: 'boomerang_arc',
    castMode: 'AUTO_TARGET',
    isStarter: true,
    availability: 'STARTER',
    purchasePrice: 0,
    purchaseCurrency: 'GOLD',
    range: 285,
    damage: 18,
    rate: 0.8,
    projectileSpeed: 290,
    size: 7.2,
    effectCount: 1,
    delaySec: 0,
    bounces: 0,
    activationMin: 0,
    activationMax: 285,
    impactMin: 0,
    impactMax: 285,
    windupRatio: 0.3,
    step: 0,
    cooldown: 1.25,
    kiGain: 10,
    color: '#98dcfb',
    description: 'Boomerang vòng cung, tối đa 1 hit mỗi lượt cast.',
  },
  side: {
    id: 'side',
    name: 'Yop Chagi',
    shortName: 'Yop Chagi',
    kind: 'ranged',
    effectKind: 'bolt_break',
    castMode: 'DIRECTIONAL',
    isStarter: false,
    availability: 'SHOP',
    purchasePrice: 300,
    purchaseCurrency: 'GOLD',
    range: 390,
    damage: 20,
    rate: 0.65,
    projectileSpeed: 348,
    size: 6,
    effectCount: 1,
    delaySec: 0,
    bounces: 0,
    activationMin: 0,
    activationMax: 390,
    impactMin: 0,
    impactMax: 390,
    windupRatio: 0.3,
    step: 0,
    cooldown: 1.54,
    kiGain: 12,
    color: '#7dd3fc',
    description: 'Bolt nội lực đẩy lùi và phá thế Boss tầm xa.',
  },
  slide: {
    id: 'slide',
    name: 'Lướt Tolo',
    shortName: 'Lướt Tolo',
    kind: 'ranged',
    effectKind: 'bolt',
    castMode: 'AUTO_TARGET',
    isStarter: false,
    availability: 'SHOP',
    purchasePrice: 400,
    purchaseCurrency: 'GOLD',
    range: 390,
    damage: 15,
    rate: 1.0,
    projectileSpeed: 580,
    size: 4.8,
    effectCount: 1,
    delaySec: 0,
    bounces: 0,
    activationMin: 0,
    activationMax: 390,
    impactMin: 0,
    impactMax: 390,
    windupRatio: 0.25,
    step: 0,
    cooldown: 1.0,
    kiGain: 8,
    color: '#ffd082',
    description: 'Bolt nhỏ tốc độ cao tầm xa, hồi chiêu nhanh.',
  },
  glide_axe: {
    id: 'glide_axe',
    name: 'Lướt chẻ',
    shortName: 'Lướt chẻ',
    kind: 'ranged',
    effectKind: 'meteor',
    castMode: 'GROUND_TARGET',
    isStarter: false,
    availability: 'SHOP',
    purchasePrice: 500,
    purchaseCurrency: 'GOLD',
    range: 390,
    damage: 20,
    rate: 0.8,
    projectileSpeed: 0,
    size: 26,
    effectCount: 1,
    delaySec: 0.28,
    bounces: 0,
    activationMin: 0,
    activationMax: 390,
    impactMin: 0,
    impactMax: 390,
    windupRatio: 0.3,
    step: 0,
    cooldown: 1.25,
    kiGain: 11,
    color: '#fca5a5',
    description: 'Meteor nội lực giáng nhanh xuống vị trí đánh dấu.',
  },
  heel_hook: {
    id: 'heel_hook',
    name: 'Móc gót',
    shortName: 'Móc gót',
    kind: 'ranged',
    effectKind: 'ricochet',
    castMode: 'DIRECTIONAL',
    isStarter: false,
    availability: 'SHOP',
    purchasePrice: 40,
    purchaseCurrency: 'DIAMOND',
    range: 310,
    damage: 12,
    rate: 1.0,
    projectileSpeed: 290,
    size: 6,
    effectCount: 1,
    delaySec: 0,
    bounces: 1,
    activationMin: 0,
    activationMax: 310,
    impactMin: 0,
    impactMax: 310,
    windupRatio: 0.3,
    step: 0,
    cooldown: 1.0,
    kiGain: 9,
    color: '#c4b5fd',
    description: 'Nội lực phản xạ tường 1 lần.',
  },
  spin: {
    id: 'spin',
    name: 'Móc gót xoay',
    shortName: 'Móc gót xoay',
    kind: 'ranged',
    effectKind: 'return',
    castMode: 'DIRECTIONAL',
    isStarter: false,
    availability: 'SHOP',
    purchasePrice: 60,
    purchaseCurrency: 'DIAMOND',
    range: 390,
    damage: 15,
    rate: 0.7,
    projectileSpeed: 246,
    size: 9,
    effectCount: 1,
    delaySec: 0,
    bounces: 0,
    activationMin: 0,
    activationMax: 390,
    impactMin: 0,
    impactMax: 390,
    windupRatio: 0.35,
    step: 0,
    cooldown: 1.43,
    kiGain: 12,
    color: '#e7b2ff',
    description: 'Boomerang lưỡi nội lực, đi và về mỗi lượt 1 hit.',
  },
  axe_kick: {
    id: 'axe_kick',
    name: 'Đá chẻ',
    shortName: 'Đá chẻ',
    kind: 'ranged',
    effectKind: 'bomb',
    castMode: 'GROUND_TARGET',
    isStarter: false,
    availability: 'SHOP',
    purchasePrice: 600,
    purchaseCurrency: 'GOLD',
    range: 285,
    damage: 25,
    rate: 0.65,
    projectileSpeed: 0,
    size: 40,
    effectCount: 1,
    delaySec: 0.6,
    bounces: 0,
    activationMin: 0,
    activationMax: 285,
    impactMin: 0,
    impactMax: 285,
    windupRatio: 0.35,
    step: 0,
    cooldown: 1.54,
    kiGain: 14,
    color: '#fdba74',
    description: 'Bomb nội lực tại vị trí đánh dấu, nổ sau 600ms.',
  },
  combo: {
    id: 'combo',
    name: 'Đá liên hoàn',
    shortName: 'Liên hoàn',
    kind: 'ranged',
    effectKind: 'lightning',
    castMode: 'AUTO_TARGET',
    isStarter: false,
    availability: 'EVENT',
    purchasePrice: 0,
    purchaseCurrency: 'DIAMOND',
    range: 310,
    damage: 14,
    rate: 1.0,
    projectileSpeed: 0,
    size: 6,
    effectCount: 1,
    delaySec: 0,
    bounces: 0,
    activationMin: 0,
    activationMax: 310,
    impactMin: 0,
    impactMax: 310,
    windupRatio: 0.25,
    step: 0,
    cooldown: 1.0,
    kiGain: 10,
    color: '#fde047',
    description: 'Sét nội lực đánh trực tiếp Boss trong trận đơn.',
  },
};

export const SPECIAL_TECHNIQUE_IDS: readonly SpecialTechniqueId[] = [
  'bande',
  'side',
  'slide',
  'glide_axe',
  'heel_hook',
  'spin',
  'axe_kick',
  'combo',
] as const;

export const ENHANCEMENT_CATALOG: Record<EnhancementId, EnhancementSpec> = {
  than_toc: {
    id: 'than_toc',
    name: 'Thần tốc',
    description: 'Tốc độ đạn ×1.5',
    kind: 'projectile',
    maxStacks: 2,
  },
  khong_lo: {
    id: 'khong_lo',
    name: 'Khổng lồ',
    description: 'Kích thước ×1.8, tốc độ ×0.55, DMG ×1.3',
    kind: 'projectile',
    maxStacks: 1,
    incompatibleWith: ['tinh_gon', 'cu_dai'],
  },
  tinh_gon: {
    id: 'tinh_gon',
    name: 'Tinh gọn',
    description: 'Kích thước ×0.6, tốc độ ×1.7, DMG ×0.9',
    kind: 'projectile',
    maxStacks: 1,
    incompatibleWith: ['khong_lo', 'cu_dai'],
  },
  cu_dai: {
    id: 'cu_dai',
    name: 'Cự đại',
    description: 'Kích thước ×2.2, tốc độ ×0.5, DMG ×1.5, tốc độ đánh ×0.85',
    kind: 'projectile',
    maxStacks: 1,
    incompatibleWith: ['khong_lo', 'tinh_gon'],
  },
  tam_xa: {
    id: 'tam_xa',
    name: 'Tầm xa',
    description: 'Tầm đánh ×1.35',
    kind: 'stat',
    maxStacks: 2,
  },
  nhan_doi: {
    id: 'nhan_doi',
    name: 'Nhân đôi',
    description: 'Số hiệu ứng ×2, DMG/hiệu ứng ×0.7',
    kind: 'multishot',
    maxStacks: 1,
    incompatibleWith: ['tam_lien'],
  },
  tam_lien: {
    id: 'tam_lien',
    name: 'Tam liên',
    description: 'Số hiệu ứng ×3, DMG/hiệu ứng ×0.55 (thay Nhân đôi)',
    kind: 'multishot',
    maxStacks: 1,
  },
  lien_xa: {
    id: 'lien_xa',
    name: 'Liên xạ',
    description: 'Tốc độ đánh ×1.3',
    kind: 'stat',
    maxStacks: 2,
  },
  cuong_kich: {
    id: 'cuong_kich',
    name: 'Cuồng kích',
    description: 'Tốc độ đánh ×1.65, DMG ×0.8',
    kind: 'stat',
    maxStacks: 1,
  },
  tu_luc: {
    id: 'tu_luc',
    name: 'Tụ lực',
    description: 'DMG ×1.8, tốc độ đánh ×0.65',
    kind: 'stat',
    maxStacks: 1,
  },
  cuong_luc: {
    id: 'cuong_luc',
    name: 'Cường lực',
    description: 'DMG ×1.25',
    kind: 'stat',
    maxStacks: 3,
  },
  bao_luc: {
    id: 'bao_luc',
    name: 'Bạo lực',
    description: 'Tỉ lệ chí mạng +15%',
    kind: 'stat',
    maxStacks: 2,
  },
  trong_kich: {
    id: 'trong_kich',
    name: 'Trọng kích',
    description: 'Sát thương chí mạng +50%',
    kind: 'stat',
    maxStacks: 2,
  },
  pha_the: {
    id: 'pha_the',
    name: 'Phá thế',
    description: 'DMG lên Boss ×1.25',
    kind: 'stat',
    maxStacks: 2,
  },
  khuech_dai: {
    id: 'khuech_dai',
    name: 'Khuếch đại',
    description: 'Bán kính AoE ×1.4 (chỉ Lướt chẻ / Đá chẻ)',
    kind: 'aoe',
    maxStacks: 2,
  },
  du_luc: {
    id: 'du_luc',
    name: 'Dư lực',
    description: 'Số lần nảy +1 (chỉ Móc gót)',
    kind: 'ricochet',
    maxStacks: 2,
  },
  chan_luc: {
    id: 'chan_luc',
    name: 'Chấn lực',
    description: 'Lực đẩy/phá thế ×1.6 (chỉ Yop Chagi)',
    kind: 'knockback',
    maxStacks: 2,
  },
  tuc_phat: {
    id: 'tuc_phat',
    name: 'Tức phát',
    description: 'Độ trễ ×0.65 (chỉ đòn có độ trễ)',
    kind: 'delay',
    maxStacks: 2,
  },
};

export const ENHANCEMENT_IDS: readonly EnhancementId[] = [
  'than_toc',
  'khong_lo',
  'tinh_gon',
  'cu_dai',
  'tam_xa',
  'nhan_doi',
  'tam_lien',
  'lien_xa',
  'cuong_kich',
  'tu_luc',
  'cuong_luc',
  'bao_luc',
  'trong_kich',
  'pha_the',
  'khuech_dai',
  'du_luc',
  'chan_luc',
  'tuc_phat',
] as const;

const LEGACY_TECHNIQUE_MAP: Record<string, TechniqueId> = {
  shot: 'tolo',
};

const LEGACY_ENHANCEMENT_MAP: Record<string, EnhancementId> = {
  power: 'cuong_luc',
  speed: 'lien_xa',
  range: 'tam_xa',
};

export function normalizeTechniqueId(rawId: string): TechniqueId {
  const mapped = LEGACY_TECHNIQUE_MAP[rawId] ?? rawId;
  if (mapped in TECHNIQUE_CATALOG) {
    return mapped as TechniqueId;
  }
  return 'tolo';
}

export function isModifierCompatibleWithTechnique(
  modId: EnhancementId,
  techId: TechniqueId
): boolean {
  const spec = TECHNIQUE_CATALOG[techId];
  if (!spec) return false;
  switch (modId) {
    case 'than_toc':
      return spec.projectileSpeed > 0;
    case 'khuech_dai':
      return spec.effectKind === 'meteor' || spec.effectKind === 'bomb';
    case 'du_luc':
      return spec.effectKind === 'ricochet';
    case 'chan_luc':
      return spec.effectKind === 'bolt_break';
    case 'tuc_phat':
      return spec.delaySec > 0;
    default:
      return true;
  }
}

export function countCompatibleTechniquesInLoadout(
  modId: EnhancementId,
  loadout: readonly TechniqueId[]
): number {
  const list = loadout.length > 0 ? loadout : (['tolo'] as const);
  return list.filter((tid) => isModifierCompatibleWithTechnique(modId, tid)).length;
}

export interface ResolvedTechniqueStats {
  range: number;
  damagePerCast: number;
  rate: number;
  cooldownSec: number;
  projectileSpeed: number;
  size: number;
  aoeRadius: number;
  effectCount: number;
  delaySec: number;
  bounces: number;
  knockbackBreakMult: number;
  critChance: number;
  critDamageMult: number;
}

export function resolveTechniqueStats(
  techId: TechniqueId,
  build: RunBuild,
  statDamageMult = 1.0,
  statCadenceMult = 1.0
): ResolvedTechniqueStats {
  const base = TECHNIQUE_CATALOG[techId] ?? TECHNIQUE_CATALOG.tolo;
  const enh = build.enhancements ?? {};

  const getStacks = (id: EnhancementId): number => enh[id] ?? 0;

  let dmgMult = 1.0;
  let speedMult = 1.0;
  let sizeMult = 1.0;
  let aoeMult = 1.0;
  let rateMult = 1.0;
  let rangeMult = 1.0;
  let countMult = 1;
  let delayMult = 1.0;
  let extraBounces = 0;
  let knockbackBreakMult = 1.0;
  let critChance = 0.0;
  let critDamageMult = 1.5;

  // Projectile speed modifiers (only apply to projectile techniques)
  if (base.projectileSpeed > 0) {
    const thanToc = getStacks('than_toc');
    if (thanToc > 0) speedMult *= Math.pow(1.5, thanToc);
  }

  // Size exclusivity group
  if (getStacks('khong_lo') > 0) {
    sizeMult *= 1.8;
    aoeMult *= 1.8;
    if (base.projectileSpeed > 0) speedMult *= 0.55;
    dmgMult *= 1.3;
  } else if (getStacks('tinh_gon') > 0) {
    sizeMult *= 0.6;
    aoeMult *= 0.6;
    if (base.projectileSpeed > 0) speedMult *= 1.7;
    dmgMult *= 0.9;
  } else if (getStacks('cu_dai') > 0) {
    sizeMult *= 2.2;
    aoeMult *= 2.2;
    if (base.projectileSpeed > 0) speedMult *= 0.5;
    dmgMult *= 1.5;
    rateMult *= 0.85;
  }

  const tamXa = getStacks('tam_xa');
  if (tamXa > 0) rangeMult *= Math.pow(1.35, tamXa);

  if (getStacks('tam_lien') > 0) {
    countMult = 3;
    dmgMult *= 0.55 * 3; // total cast dmg * 0.55 per effect * 3 effects
  } else if (getStacks('nhan_doi') > 0) {
    countMult = 2;
    dmgMult *= 0.7 * 2;
  }

  const lienXa = getStacks('lien_xa');
  if (lienXa > 0) rateMult *= Math.pow(1.3, lienXa);

  if (getStacks('cuong_kich') > 0) {
    rateMult *= 1.65;
    dmgMult *= 0.8;
  }
  if (getStacks('tu_luc') > 0) {
    dmgMult *= 1.8;
    rateMult *= 0.65;
  }

  const cuongLuc = getStacks('cuong_luc');
  if (cuongLuc > 0) dmgMult *= Math.pow(1.25, cuongLuc);

  const phaThe = getStacks('pha_the');
  if (phaThe > 0) dmgMult *= Math.pow(1.25, phaThe);

  critChance = Math.min(0.85, getStacks('bao_luc') * 0.15);
  critDamageMult += getStacks('trong_kich') * 0.5;

  if (base.effectKind === 'meteor' || base.effectKind === 'bomb') {
    const khuechDai = getStacks('khuech_dai');
    if (khuechDai > 0) aoeMult *= Math.pow(1.4, khuechDai);
  }
  if (base.effectKind === 'ricochet') {
    extraBounces = getStacks('du_luc');
  }
  if (base.effectKind === 'bolt_break') {
    const chanLuc = getStacks('chan_luc');
    if (chanLuc > 0) knockbackBreakMult *= Math.pow(1.6, chanLuc);
  }
  if (base.delaySec > 0) {
    const tucPhat = getStacks('tuc_phat');
    if (tucPhat > 0) delayMult *= Math.pow(0.65, tucPhat);
  }

  const cappedSpeedMult = Math.min(HYBRID_COMBAT_CONFIG.caps.speedMultMax, speedMult);
  const cappedSizeMult = Math.min(HYBRID_COMBAT_CONFIG.caps.sizeMultMax, sizeMult);
  const cappedAoeMult = Math.min(HYBRID_COMBAT_CONFIG.caps.aoeRadiusMultMax, aoeMult);
  const effectiveCadenceRate = statCadenceMult > 0 ? 1 / statCadenceMult : 1;
  const cappedRate = Math.min(
    base.rate * HYBRID_COMBAT_CONFIG.caps.rateMultMax,
    base.rate * rateMult * effectiveCadenceRate
  );
  const effectCount = Math.min(HYBRID_COMBAT_CONFIG.caps.effectCountMax, base.effectCount * countMult);
  const bounces = Math.min(HYBRID_COMBAT_CONFIG.caps.bounceMax, base.bounces + extraBounces);
  const delaySec = base.delaySec > 0
    ? Math.max(HYBRID_COMBAT_CONFIG.caps.minDelaySec, base.delaySec * delayMult)
    : 0;

  return {
    range: Math.round(base.range * rangeMult),
    damagePerCast: base.damage * dmgMult * statDamageMult,
    rate: cappedRate,
    cooldownSec: Math.max(0.2, 1 / Math.max(0.1, cappedRate)),
    projectileSpeed: base.projectileSpeed > 0 ? base.projectileSpeed * cappedSpeedMult : 0,
    size: base.size * cappedSizeMult,
    aoeRadius: (base.effectKind === 'meteor' || base.effectKind === 'bomb')
      ? base.size * cappedAoeMult
      : base.size * cappedSizeMult,
    effectCount,
    delaySec,
    bounces,
    knockbackBreakMult,
    critChance,
    critDamageMult,
  };
}

export function createInitialRunBuild(maxHp = 100): RunBuild {
  return {
    techniques: ['tolo'],
    enhancements: {},
    powerMult: 1,
    rateMult: 1,
    moveMult: 1,
    kiGainMult: 1,
    pierce: false,
    homing: false,
    shotRange: 390,
    hp: maxHp,
    maxHp,
    appliedOfferIds: [],
  };
}

export function cloneRunBuild(build: RunBuild): RunBuild {
  return {
    ...build,
    techniques: [...build.techniques],
    enhancements: { ...build.enhancements },
    appliedOfferIds: [...build.appliedOfferIds],
  };
}

/**
 * Deterministic Mulberry32 PRNG returning floats in [0, 1).
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(items: readonly T[], rng: () => number): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function isEnhancementEligible(
  id: EnhancementId,
  build: RunBuild,
  loadout?: readonly TechniqueId[]
): boolean {
  const spec = ENHANCEMENT_CATALOG[id];
  const stacks = build.enhancements[id] ?? 0;
  if (stacks >= spec.maxStacks) return false;
  if (spec.incompatibleWith?.some((other) => (build.enhancements[other] ?? 0) > 0)) {
    return false;
  }
  if (id === 'nhan_doi' && (build.enhancements.tam_lien ?? 0) > 0) {
    return false;
  }
  const activePool = loadout && loadout.length > 0 ? loadout : build.techniques;
  return countCompatibleTechniquesInLoadout(id, activePool) > 0;
}

function toTechniqueOption(id: SpecialTechniqueId): UpgradeOption {
  const t = TECHNIQUE_CATALOG[id];
  return {
    id: t.id,
    category: 'technique',
    name: t.name,
    description: `Kỹ thuật • Tầm ${t.range} • ${t.damage} DMG`,
    currentStacks: 0,
    maxStacks: 1,
  };
}

function toEnhancementOption(
  id: EnhancementId,
  build: RunBuild,
  loadout?: readonly TechniqueId[]
): UpgradeOption {
  const e = ENHANCEMENT_CATALOG[id];
  const pool = loadout && loadout.length > 0 ? loadout : build.techniques;
  const compatCount = countCompatibleTechniquesInLoadout(id, pool);
  const compatSuffix = pool.length > 1 ? ` (${compatCount}/${pool.length} kỹ thuật)` : '';
  return {
    id: e.id,
    category: 'enhancement',
    name: e.name,
    description: `${e.description}${compatSuffix}`,
    currentStacks: build.enhancements[id] ?? 0,
    maxStacks: e.maxStacks,
  };
}

export interface GenerateOfferParams {
  offerId: string;
  source: 'climb_seal' | 'boss_loot';
  sourceId: string;
  seed: number;
  build: RunBuild;
  loadout?: readonly TechniqueId[];
  prioritizeTechniques?: boolean;
  sealIndex?: number;
}

export function generateUpgradeOffer(params: GenerateOfferParams): UpgradeOffer {
  const {
    offerId,
    source,
    sourceId,
    seed,
    build,
    loadout,
  } = params;

  const rng = createSeededRng(seed);

  // V8 Rule: Gameplay pickups (Climbing & Boss Arena) ONLY drop Skill Cards (Enhancements/Buffs).
  // Technique Cards are long-term assets owned/purchased in Collection/Shop and NEVER dropped in runs.
  const eligibleEnhancements = seededShuffle(
    ENHANCEMENT_IDS.filter((id) => isEnhancementEligible(id, build, loadout)),
    rng
  ).map((id) => toEnhancementOption(id, build, loadout));

  const selected: UpgradeOption[] = [];
  const seenIds = new Set<string>();

  const pushUnique = (opt: UpgradeOption) => {
    if (selected.length >= 3 || seenIds.has(opt.id)) return;
    seenIds.add(opt.id);
    selected.push(opt);
  };

  for (const opt of eligibleEnhancements) pushUnique(opt);

  return {
    offerId,
    source,
    sourceId,
    seed,
    options: selected,
    selectedId: null,
  };
}

export function rollInstantSkillBuff(
  seed: number,
  build: RunBuild,
  loadout?: readonly TechniqueId[]
): UpgradeOption | null {
  const rng = createSeededRng(seed);
  const eligible = seededShuffle(
    ENHANCEMENT_IDS.filter((id) => isEnhancementEligible(id, build, loadout)),
    rng
  );
  if (eligible.length === 0) return null;
  return toEnhancementOption(eligible[0], build, loadout);
}

export function applyUpgradeChoice(
  build: RunBuild,
  offer: UpgradeOffer,
  selectedId: string,
  resolvedAt = new Date().toISOString()
): { build: RunBuild; offer: UpgradeOffer } {
  const nextBuild = cloneRunBuild(build);
  if (nextBuild.appliedOfferIds.includes(offer.offerId)) {
    return {
      build: nextBuild,
      offer: {
        ...offer,
        selectedId: offer.selectedId ?? selectedId,
        resolvedAt: offer.resolvedAt ?? resolvedAt,
      },
    };
  }

  const chosen = offer.options.find((o) => o.id === selectedId);
  if (!chosen) {
    throw new Error(`Invalid upgrade choice "${selectedId}" for offer "${offer.offerId}"`);
  }

  if (chosen.category === 'technique') {
    const techId = normalizeTechniqueId(chosen.id);
    if (!nextBuild.techniques.includes(techId)) {
      nextBuild.techniques.push(techId);
    }
  } else {
    const enhId = (LEGACY_ENHANCEMENT_MAP[chosen.id] ?? chosen.id) as EnhancementId;
    const spec = ENHANCEMENT_CATALOG[enhId];
    if (spec) {
      const prevStacks = nextBuild.enhancements[enhId] ?? 0;
      if (prevStacks < spec.maxStacks) {
        if (enhId === 'tam_lien') {
          delete nextBuild.enhancements.nhan_doi;
        }
        nextBuild.enhancements[enhId] = prevStacks + 1;
        switch (enhId) {
          case 'cuong_luc':
            nextBuild.powerMult = Number((nextBuild.powerMult * 1.25).toFixed(4));
            break;
          case 'tu_luc':
            nextBuild.powerMult = Number((nextBuild.powerMult * 1.8).toFixed(4));
            nextBuild.rateMult = Number((nextBuild.rateMult / 0.65).toFixed(4));
            break;
          case 'cuong_kich':
            nextBuild.powerMult = Number((nextBuild.powerMult * 0.8).toFixed(4));
            nextBuild.rateMult = Number((nextBuild.rateMult / 1.65).toFixed(4));
            break;
          case 'lien_xa':
            nextBuild.rateMult = Number((nextBuild.rateMult / 1.3).toFixed(4));
            break;
          case 'tam_xa':
            nextBuild.shotRange = Math.min(780, Math.round(nextBuild.shotRange * 1.35));
            break;
          default:
            break;
        }
      }
    }
  }

  nextBuild.appliedOfferIds.push(offer.offerId);

  return {
    build: nextBuild,
    offer: {
      ...offer,
      selectedId,
      resolvedAt,
    },
  };
}
