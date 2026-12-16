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

export const TECHNIQUE_CATALOG: Record<TechniqueId, TechniqueSpec> = {
  tolo: {
    id: 'tolo',
    name: 'Tolo thường',
    shortName: 'Tolo',
    kind: 'melee',
    isStarter: true,
    activationMin: 22,
    activationMax: 72,
    impactMin: 12,
    impactMax: 72,
    damage: 24,
    rate: 0.67,
    windupRatio: 0.36,
    step: 10,
    cooldown: 0,
    kiGain: 9,
    color: '#a9e3c0',
    description: 'Đòn đá Tolo cơ bản ở cự ly gần.',
  },
  combo: {
    id: 'combo',
    name: 'Tolo liên hoàn',
    shortName: 'Liên hoàn',
    kind: 'melee',
    isStarter: false,
    activationMin: 26,
    activationMax: 65,
    impactMin: 18,
    impactMax: 65,
    damage: 33,
    rate: 0.76,
    windupRatio: 0.38,
    step: 7,
    cooldown: 1.8,
    kiGain: 12,
    color: '#ffb39d',
    description: 'Chuỗi cước liên hoàn áp sát nhanh.',
  },
  spin: {
    id: 'spin',
    name: 'Đá xoay hậu',
    shortName: 'Xoay hậu',
    kind: 'melee',
    isStarter: false,
    activationMin: 34,
    activationMax: 87,
    impactMin: 24,
    impactMax: 87,
    damage: 48,
    rate: 1.12,
    windupRatio: 0.42,
    step: 8,
    cooldown: 3.1,
    kiGain: 12,
    color: '#e7b2ff',
    description: 'Đòn xoay hậu uy lực cao ở tầm trung-gần.',
  },
  side: {
    id: 'side',
    name: 'Đạp ngang',
    shortName: 'Đạp ngang',
    kind: 'melee',
    isStarter: false,
    activationMin: 55,
    activationMax: 112,
    impactMin: 36,
    impactMax: 112,
    damage: 34,
    rate: 0.88,
    windupRatio: 0.36,
    step: 14,
    cooldown: 1.7,
    kiGain: 12,
    color: '#98dcfb',
    description: 'Đạp ngang tầm trung, kiểm soát khoảng cách.',
  },
  slide: {
    id: 'slide',
    name: 'Lướt Tolo',
    shortName: 'Lướt Tolo',
    kind: 'melee',
    isStarter: false,
    activationMin: 92,
    activationMax: 172,
    impactMin: 28,
    impactMax: 172,
    damage: 38,
    rate: 1.05,
    windupRatio: 0.4,
    step: 48,
    cooldown: 2.5,
    kiGain: 12,
    color: '#ffd082',
    description: 'Lướt nhanh thu hẹp khoảng cách từ tầm xa.',
  },
  shot: {
    id: 'shot',
    name: 'Bắn nội lực',
    shortName: 'Nội lực',
    kind: 'ranged',
    isStarter: true,
    activationMin: 88,
    activationMax: 230,
    impactMin: 88,
    impactMax: 230,
    damage: 8,
    rate: 0.78,
    windupRatio: 0.32,
    step: 0,
    cooldown: 0,
    kiGain: 3,
    color: '#91dbff',
    description: 'Đòn nội lực tầm xa an toàn, sát thương thấp.',
  },
};

export const SPECIAL_TECHNIQUE_IDS: readonly SpecialTechniqueId[] = [
  'slide',
  'side',
  'spin',
  'combo',
] as const;

export const ENHANCEMENT_CATALOG: Record<EnhancementId, EnhancementSpec> = {
  power: {
    id: 'power',
    name: 'Cường Lực',
    description: '+20% sát thương tất cả đòn',
    kind: 'stat',
    maxStacks: 3,
  },
  speed: {
    id: 'speed',
    name: 'Thần Tốc',
    description: '+20% tốc độ đánh (chu kỳ × 0.83)',
    kind: 'stat',
    maxStacks: 3,
  },
  move: {
    id: 'move',
    name: 'Khinh Thân',
    description: '+15% tốc độ di chuyển',
    kind: 'stat',
    maxStacks: 3,
  },
  ki: {
    id: 'ki',
    name: 'Tụ Khí',
    description: '+25% nội năng mỗi đòn trúng',
    kind: 'stat',
    maxStacks: 3,
  },
  pierce: {
    id: 'pierce',
    name: 'Xuyên Vật Cản',
    description: 'Chỉ đạn nội lực xuyên đá',
    kind: 'projectile',
    maxStacks: 1,
  },
  range: {
    id: 'range',
    name: 'Viễn Kích',
    description: '+20% tầm tối đa của nội lực (tối đa 330)',
    kind: 'projectile',
    maxStacks: 2,
  },
  homing: {
    id: 'homing',
    name: 'Dẫn Hướng',
    description: 'Đạn nội lực tìm đường vòng qua đá; -15% sát thương đạn',
    kind: 'projectile',
    maxStacks: 1,
  },
  heal: {
    id: 'heal',
    name: 'Hồi Khí',
    description: 'Hồi 25 HP (khi HP < 90)',
    kind: 'heal',
    maxStacks: 99,
  },
};

export const ENHANCEMENT_IDS: readonly EnhancementId[] = [
  'power',
  'speed',
  'move',
  'ki',
  'pierce',
  'range',
  'homing',
  'heal',
] as const;

export function createInitialRunBuild(maxHp = 100): RunBuild {
  return {
    techniques: ['tolo', 'shot'],
    enhancements: {},
    powerMult: 1,
    rateMult: 1,
    moveMult: 1,
    kiGainMult: 1,
    pierce: false,
    homing: false,
    shotRange: 230,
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

function isEnhancementEligible(id: EnhancementId, build: RunBuild): boolean {
  const spec = ENHANCEMENT_CATALOG[id];
  const stacks = build.enhancements[id] ?? 0;
  if (stacks >= spec.maxStacks) return false;
  if (id === 'heal' && build.hp >= 90) return false;
  if (spec.incompatibleWith?.some((other) => (build.enhancements[other] ?? 0) > 0)) {
    return false;
  }
  return true;
}

function toTechniqueOption(id: SpecialTechniqueId): UpgradeOption {
  const t = TECHNIQUE_CATALOG[id];
  return {
    id: t.id,
    category: 'technique',
    name: t.name,
    description: `Kỹ thuật • Tầm ${t.activationMin}–${t.activationMax} • ${t.damage} sát thương`,
    currentStacks: 0,
    maxStacks: 1,
  };
}

function toEnhancementOption(id: EnhancementId, build: RunBuild): UpgradeOption {
  const e = ENHANCEMENT_CATALOG[id];
  return {
    id: e.id,
    category: 'enhancement',
    name: e.name,
    description: e.description,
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
  prioritizeTechniques?: boolean;
  sealIndex?: number;
}

/**
 * Generates 3 distinct, compatible upgrade options deterministically from seed + build.
 * On the first 2 climbing seals (or when prioritizeTechniques is true), unowned
 * special techniques are placed first, topped up with eligible enhancements if < 3.
 */
export function generateUpgradeOffer(params: GenerateOfferParams): UpgradeOffer {
  const {
    offerId,
    source,
    sourceId,
    seed,
    build,
    prioritizeTechniques = source === 'climb_seal' && (params.sealIndex ?? 0) < 2,
  } = params;

  const rng = createSeededRng(seed);

  const unownedTechniques = seededShuffle(
    SPECIAL_TECHNIQUE_IDS.filter((id) => !build.techniques.includes(id)),
    rng
  ).map(toTechniqueOption);

  const eligibleEnhancements = seededShuffle(
    ENHANCEMENT_IDS.filter((id) => isEnhancementEligible(id, build)),
    rng
  ).map((id) => toEnhancementOption(id, build));

  const selected: UpgradeOption[] = [];
  const seenIds = new Set<string>();

  const pushUnique = (opt: UpgradeOption) => {
    if (selected.length >= 3 || seenIds.has(opt.id)) return;
    seenIds.add(opt.id);
    selected.push(opt);
  };

  if (prioritizeTechniques) {
    for (const opt of unownedTechniques) pushUnique(opt);
    for (const opt of eligibleEnhancements) pushUnique(opt);
  } else {
    const mixedPool = seededShuffle([...unownedTechniques, ...eligibleEnhancements], rng);
    for (const opt of mixedPool) pushUnique(opt);
  }

  return {
    offerId,
    source,
    sourceId,
    seed,
    options: selected,
    selectedId: null,
  };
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
    const techId = chosen.id as TechniqueId;
    if (!nextBuild.techniques.includes(techId)) {
      nextBuild.techniques.push(techId);
    }
  } else {
    const enhId = chosen.id as EnhancementId;
    const prevStacks = nextBuild.enhancements[enhId] ?? 0;
    const maxStacks = ENHANCEMENT_CATALOG[enhId].maxStacks;
    if (prevStacks < maxStacks) {
      nextBuild.enhancements[enhId] = prevStacks + 1;
      switch (enhId) {
        case 'power':
          nextBuild.powerMult = Number((nextBuild.powerMult * 1.2).toFixed(4));
          break;
        case 'speed':
          nextBuild.rateMult = Number((nextBuild.rateMult * 0.83).toFixed(4));
          break;
        case 'move':
          nextBuild.moveMult = Number((nextBuild.moveMult * 1.15).toFixed(4));
          break;
        case 'ki':
          nextBuild.kiGainMult = Number((nextBuild.kiGainMult * 1.25).toFixed(4));
          break;
        case 'pierce':
          nextBuild.pierce = true;
          break;
        case 'range':
          nextBuild.shotRange = Math.min(330, Math.round(nextBuild.shotRange * 1.2));
          break;
        case 'homing':
          nextBuild.homing = true;
          break;
        case 'heal':
          nextBuild.hp = Math.min(nextBuild.maxHp, nextBuild.hp + 25);
          break;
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
