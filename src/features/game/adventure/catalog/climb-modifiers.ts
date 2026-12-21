/**
 * Optional challenge modifiers. They only make a climb harder in exchange for a
 * small coin bonus (cosmetic currency). No modifier changes character stats.
 */
export type ClimbModifierId = 'FAST_SPIKES' | 'SLIPPERY' | 'FRAGILE';

export interface ClimbModifierSpec {
  id: ClimbModifierId;
  name: string;
  description: string;
  /** Added to the coin multiplier (1 + sum of all active bonuses). */
  coinBonus: number;
}

export const CLIMB_MODIFIERS: Record<ClimbModifierId, ClimbModifierSpec> = {
  FAST_SPIKES: {
    id: 'FAST_SPIKES',
    name: 'Gai nhanh',
    description: 'Gai dâng nhanh hơn 40%.',
    coinBonus: 0.3,
  },
  SLIPPERY: {
    id: 'SLIPPERY',
    name: 'Sàn trơn',
    description: 'Mọi bệ đều trơn như băng.',
    coinBonus: 0.25,
  },
  FRAGILE: {
    id: 'FRAGILE',
    name: 'Bệ mong manh',
    description: 'Bệ thường sẽ vỡ nếu đứng lâu.',
    coinBonus: 0.35,
  },
};

export const CLIMB_MODIFIER_LIST: readonly ClimbModifierSpec[] = Object.values(CLIMB_MODIFIERS);

export function isClimbModifierId(v: unknown): v is ClimbModifierId {
  return typeof v === 'string' && v in CLIMB_MODIFIERS;
}

/** Drops unknown/duplicate ids (e.g. stale local storage) and keeps catalog order. */
export function sanitizeModifiers(input: unknown): ClimbModifierId[] {
  if (!Array.isArray(input)) return [];
  const set = new Set(input.filter(isClimbModifierId));
  return CLIMB_MODIFIER_LIST.map((m) => m.id).filter((id) => set.has(id));
}

export interface ModifierEffects {
  riseSpeedMult: number;
  coinMult: number;
}

export function modifierEffects(ids: readonly ClimbModifierId[]): ModifierEffects {
  const active = sanitizeModifiers(ids);
  return {
    riseSpeedMult: active.includes('FAST_SPIKES') ? 1.4 : 1,
    coinMult: 1 + active.reduce((s, id) => s + CLIMB_MODIFIERS[id].coinBonus, 0),
  };
}
