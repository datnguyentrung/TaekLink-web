import type { SkillHudEntry, SkillHudStatus } from '../boss/BossSimulation.ts';
import type {
  CombatStats,
  EnhancementId,
  RunBuild,
  TechniqueId,
} from '../contracts/adventure.types.ts';
import { ENHANCEMENT_CATALOG, TECHNIQUE_CATALOG } from './skills.ts';
import { TECHNIQUE_VISUALS, type RangeArchetypeLabel } from './technique-visuals.ts';

export type SkillStatusTone = 'ready' | 'cooldown' | 'warn' | 'danger';

export interface SkillModifierTag {
  id: EnhancementId;
  label: string;
}

export interface BossSkillInfo {
  id: TechniqueId;
  name: string;
  artworkPath: string;
  themeColor: string;
  tierLabel: string;
  level: number;
  rangeLabel: RangeArchetypeLabel;
  statusLabel: string;
  statusTone: SkillStatusTone;
  baseDamage: number;
  effectiveDamage: number;
  cooldownSec: number;
  cooldownRemainingSec: number;
  baseRateSec: number;
  effectiveRateSec: number;
  activationMin: number;
  activationMax: number;
  stepPx: number;
  baseKiGain: number;
  effectiveKiGain: number;
  description: string;
  shortBenefit: string;
  modifiers: SkillModifierTag[];
}

export interface BossSkillInfoContext {
  build?: RunBuild | null;
  stats?: CombatStats | null;
  hudEntry?: SkillHudEntry | null;
}

function resolveStatusDisplay(
  hudEntry?: SkillHudEntry | null
): { label: string; tone: SkillStatusTone } {
  const status: SkillHudStatus = hudEntry?.status ?? 'READY';
  switch (status) {
    case 'READY':
      return { label: 'Sẵn sàng', tone: 'ready' };
    case 'COOLDOWN': {
      const rem = hudEntry ? hudEntry.cooldownRemaining : 0;
      const text = rem >= 1 ? `${Math.ceil(rem)}s` : `${rem.toFixed(1)}s`;
      return { label: `Hồi chiêu (${text})`, tone: 'cooldown' };
    }
    case 'TOO_CLOSE':
      return { label: 'Quá gần Boss', tone: 'warn' };
    case 'TOO_FAR':
      return { label: 'Ngoài tầm đánh', tone: 'warn' };
    case 'BLOCKED':
      return { label: 'Bị đá chắn đường', tone: 'danger' };
  }
}

function collectModifiers(
  skillId: TechniqueId,
  build: RunBuild | null | undefined,
  effectiveMaxRange: number
): { modifiers: SkillModifierTag[]; relevantStacks: number } {
  if (!build) {
    return { modifiers: [], relevantStacks: 0 };
  }

  const modifiers: SkillModifierTag[] = [];
  let relevantStacks = 0;

  const powerStacks = build.enhancements.power ?? 0;
  if (powerStacks > 0) {
    relevantStacks += powerStacks;
    const bonusPct = Math.round((build.powerMult - 1) * 100);
    modifiers.push({
      id: 'power',
      label: `${ENHANCEMENT_CATALOG.power.name} ×${powerStacks} (+${bonusPct}% DMG)`,
    });
  }

  const speedStacks = build.enhancements.speed ?? 0;
  if (speedStacks > 0) {
    relevantStacks += speedStacks;
    modifiers.push({
      id: 'speed',
      label: `${ENHANCEMENT_CATALOG.speed.name} ×${speedStacks} (Chu kỳ ×${build.rateMult.toFixed(2)})`,
    });
  }

  const kiStacks = build.enhancements.ki ?? 0;
  if (kiStacks > 0) {
    relevantStacks += kiStacks;
    const bonusPct = Math.round((build.kiGainMult - 1) * 100);
    modifiers.push({
      id: 'ki',
      label: `${ENHANCEMENT_CATALOG.ki.name} ×${kiStacks} (+${bonusPct}% KI)`,
    });
  }

  if (skillId === 'shot') {
    const rangeStacks = build.enhancements.range ?? 0;
    if (rangeStacks > 0) {
      relevantStacks += rangeStacks;
      modifiers.push({
        id: 'range',
        label: `${ENHANCEMENT_CATALOG.range.name} ×${rangeStacks} (Tầm ${effectiveMaxRange}px)`,
      });
    }
    if (build.pierce) {
      relevantStacks += 1;
      modifiers.push({
        id: 'pierce',
        label: `${ENHANCEMENT_CATALOG.pierce.name} (Xuyên đá)`,
      });
    }
    if (build.homing) {
      relevantStacks += 1;
      modifiers.push({
        id: 'homing',
        label: `${ENHANCEMENT_CATALOG.homing.name} (Vòng qua đá, -15% DMG)`,
      });
    }
  }

  return { modifiers, relevantStacks };
}

/**
 * Builds an accurate, UI-ready view model for a Boss Arena technique,
 * reflecting BossSimulation's effective damage, cadence, KI, and range formulas.
 */
export function getBossSkillInfo(
  skillId: TechniqueId,
  context: BossSkillInfoContext = {}
): BossSkillInfo {
  const spec = TECHNIQUE_CATALOG[skillId];
  const visual = TECHNIQUE_VISUALS[skillId];
  const build = context.build;
  const stats = context.stats;

  const powerMult = (build?.powerMult ?? 1) * (stats?.damageMult ?? 1);
  const homingPenalty = skillId === 'shot' && build?.homing ? 0.85 : 1;
  const effectiveDamage = Math.round(spec.damage * powerMult * homingPenalty);

  const rateMult = (build?.rateMult ?? 1) * (stats?.cadenceMult ?? 1);
  const effectiveRateSec = Number((spec.rate * rateMult).toFixed(2));

  const effectiveMaxRange =
    skillId === 'shot' ? (build?.shotRange ?? spec.activationMax) : spec.activationMax;

  const effectiveKiGain = Number((spec.kiGain * (build?.kiGainMult ?? 1)).toFixed(1));
  const cooldownRemainingSec =
    context.hudEntry?.status === 'COOLDOWN'
      ? Number(context.hudEntry.cooldownRemaining.toFixed(1))
      : 0;

  const { modifiers, relevantStacks } = collectModifiers(
    skillId,
    build,
    effectiveMaxRange
  );
  const statusDisplay = resolveStatusDisplay(context.hudEntry);

  return {
    id: skillId,
    name: visual?.displayName ?? spec.name,
    artworkPath: visual?.thumbnailPath ?? visual?.artworkPath ?? '',
    themeColor: visual?.themeColor ?? spec.color,
    tierLabel: spec.isStarter ? 'Cơ bản · Bậc I' : 'Đặc biệt · Bậc II',
    level: 1 + relevantStacks,
    rangeLabel: visual?.rangeLabel ?? (spec.kind === 'ranged' ? 'Tầm xa' : 'Cận chiến'),
    statusLabel: statusDisplay.label,
    statusTone: statusDisplay.tone,
    baseDamage: spec.damage,
    effectiveDamage,
    cooldownSec: spec.cooldown,
    cooldownRemainingSec,
    baseRateSec: spec.rate,
    effectiveRateSec,
    activationMin: spec.activationMin,
    activationMax: effectiveMaxRange,
    stepPx: spec.step,
    baseKiGain: spec.kiGain,
    effectiveKiGain,
    description: spec.description,
    shortBenefit: visual?.shortBenefit ?? spec.description,
    modifiers,
  };
}
