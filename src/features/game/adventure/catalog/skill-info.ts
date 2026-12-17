import type { SkillHudEntry, SkillHudStatus } from '../boss/BossSimulation.ts';
import type {
  CombatStats,
  EnhancementId,
  RunBuild,
  TechniqueId,
} from '../contracts/adventure.types.ts';
import {
  ENHANCEMENT_CATALOG,
  TECHNIQUE_CATALOG,
  createInitialRunBuild,
  isModifierCompatibleWithTechnique,
  resolveTechniqueStats,
} from './skills.ts';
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
  build: RunBuild | null | undefined
): { modifiers: SkillModifierTag[]; relevantStacks: number } {
  if (!build) {
    return { modifiers: [], relevantStacks: 0 };
  }

  const modifiers: SkillModifierTag[] = [];
  let relevantStacks = 0;

  for (const [rawId, stacks] of Object.entries(build.enhancements) as Array<[EnhancementId, number]>) {
    if (!stacks || stacks <= 0) continue;
    const spec = ENHANCEMENT_CATALOG[rawId];
    if (!spec || !isModifierCompatibleWithTechnique(rawId, skillId)) continue;
    relevantStacks += stacks;
    modifiers.push({
      id: rawId,
      label: stacks > 1 ? `${spec.name} ×${stacks} (${spec.description})` : `${spec.name} (${spec.description})`,
    });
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
  const spec = TECHNIQUE_CATALOG[skillId] ?? TECHNIQUE_CATALOG.tolo;
  const visual = TECHNIQUE_VISUALS[skillId] ?? TECHNIQUE_VISUALS.tolo;
  const build = context.build ?? createInitialRunBuild();
  const stats = context.stats;

  const resolved = resolveTechniqueStats(
    skillId,
    build,
    stats?.damageMult ?? 1,
    stats?.cadenceMult ?? 1
  );
  const effectiveDamage = Math.round(resolved.damagePerCast);
  const effectiveRateSec = Number(resolved.cooldownSec.toFixed(2));
  const effectiveMaxRange = resolved.range;

  const effectiveKiGain = Number((spec.kiGain * (build?.kiGainMult ?? 1)).toFixed(1));
  const cooldownRemainingSec =
    context.hudEntry?.status === 'COOLDOWN'
      ? Number(context.hudEntry.cooldownRemaining.toFixed(1))
      : 0;

  const { modifiers, relevantStacks } = collectModifiers(skillId, build);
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
