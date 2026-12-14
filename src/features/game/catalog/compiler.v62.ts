import encountersData from './data/encounters.v62.json';
import eventBossesData from './data/eventBosses.v62.json';

export type CycleTargetCode = 'F' | 'B' | 'A' | 'L' | 'TOP';

export interface CycleOpNode {
  op: 'H' | 'ARM' | 'MARK' | 'RELEASE' | 'REC' | 'ARMOR' | 'AIR' | 'WEAK' | 'SHELL' | 'COUNTER_STANCE' | 'HEAL';
  mult?: number;
  ratio?: number;
  target?: CycleTargetCode;
  effects?: string[];
  next?: CycleOpNode;
  interruptRatio?: number;
}

export interface EncounterPhaseDef {
  thresholdBp: number;
  label: string;
  cycle: CycleOpNode[];
}

export interface EncounterGaugeConfig {
  type: 'HEAT' | 'RAGE';
  threshold: number;
  cooldownRounds: number;
  ultimate: CycleOpNode;
  recRatio: number;
}

export interface StageEncounterV62 {
  stage: number;
  id: string;
  name: string;
  hp: number;
  atk: number;
  def: number;
  critBp: number;
  maxRounds: number;
  isBoss: boolean;
  isMiniBoss?: boolean;
  growth?: boolean;
  gauge?: EncounterGaugeConfig;
  counterTags: string[];
  lesson: { key: string; title: string; tbot: string; loss: string };
  phases: EncounterPhaseDef[];
}

export interface EventBossV62 {
  id: string;
  hpMult: number;
  atkMult: number;
  mechanic: string;
  tbot: string;
  loss: string;
  skills: Record<string, string>;
  rebirthByDiff?: Record<string, { ratio: number; intRatio: number }>;
  rageByDiff?: Record<string, EncounterGaugeConfig>;
  difficulties: Record<'D1' | 'D2' | 'D3', EncounterPhaseDef[]>;
}

const VALID_COUNTER_TAGS = new Set([
  'DEFEND_SINGLE',
  'DEFEND_TEAM',
  'HEAL',
  'CLEANSE',
  'BREAK',
  'BURST',
  'TACTICAL',
  'STUN',
  'INTERRUPT',
]);

function validatePhases(
  id: string,
  phases: EncounterPhaseDef[],
  isEvent: boolean,
  errors: string[],
): void {
  if (!phases || phases.length === 0) {
    errors.push(`${id}: missing phases`);
    return;
  }
  let prevThresh = 10001;
  for (let pIdx = 0; pIdx < phases.length; pIdx++) {
    const phase = phases[pIdx];
    if (phase.thresholdBp >= prevThresh) {
      errors.push(`${id} P${pIdx + 1}: thresholdBp ${phase.thresholdBp} not strictly descending`);
    }
    prevThresh = phase.thresholdBp;
    if (!phase.cycle || phase.cycle.length === 0) {
      errors.push(`${id} P${pIdx + 1}: empty cycle`);
      continue;
    }
    for (let i = 0; i < phase.cycle.length; i++) {
      const entry = phase.cycle[i];
      if (entry.op === 'ARM' || entry.op === 'MARK') {
        const nextEntry = phase.cycle[(i + 1) % phase.cycle.length];
        if (!nextEntry || nextEntry.op !== 'RELEASE') {
          errors.push(`${id} P${pIdx + 1}[${i}]: ${entry.op} not immediately followed by RELEASE`);
        }
        if (!entry.next) {
          errors.push(`${id} P${pIdx + 1}[${i}]: ${entry.op} missing next op`);
        }
      }
      if (entry.op === 'SHELL' && (entry.ratio ?? 0) > (isEvent ? 0.1 : 0.12)) {
        errors.push(`${id} P${pIdx + 1}[${i}]: SHELL ratio ${entry.ratio} exceeds cap`);
      }
      if (entry.op === 'HEAL' && (entry.ratio ?? 0) > 0.06) {
        errors.push(`${id} P${pIdx + 1}[${i}]: HEAL ratio ${entry.ratio} exceeds 0.06`);
      }
      if (entry.next?.op === 'HEAL' && (entry.next.ratio ?? 0) > 0.06) {
        errors.push(`${id} P${pIdx + 1}[${i}]: pending HEAL ratio ${entry.next.ratio} exceeds 0.06`);
      }
    }
    if (phases.length > 1 && !phase.cycle.some((e) => e.op === 'REC') && id !== 'S01') {
      errors.push(`${id} P${pIdx + 1}: multi-phase cycle missing REC window`);
    }
  }
}

export interface CatalogValidationResult {
  valid: boolean;
  errors: string[];
  catalogVersionHash: string;
}

export function validateV62Catalogs(): CatalogValidationResult {
  const errors: string[] = [];
  const stages = encountersData.stages as unknown as StageEncounterV62[];
  if (stages.length !== 30) {
    errors.push(`Expected 30 campaign stages, found ${stages.length}`);
  }
  const seenStageIds = new Set<string>();
  for (const st of stages) {
    if (seenStageIds.has(st.id)) errors.push(`Duplicate stage id ${st.id}`);
    seenStageIds.add(st.id);
    for (const tag of st.counterTags) {
      if (!VALID_COUNTER_TAGS.has(tag)) errors.push(`${st.id}: invalid counterTag ${tag}`);
    }
    validatePhases(st.id, st.phases, false, errors);
  }

  const bosses = eventBossesData.bosses as unknown as EventBossV62[];
  if (bosses.length !== 12) {
    errors.push(`Expected 12 event bosses, found ${bosses.length}`);
  }
  for (const b of bosses) {
    for (const diff of ['D1', 'D2', 'D3'] as const) {
      if (!b.difficulties[diff]) {
        errors.push(`${b.id}: missing difficulty ${diff}`);
      } else {
        validatePhases(`${b.id}_${diff}`, b.difficulties[diff], true, errors);
      }
    }
  }

  // Deterministic FNV-1a hash of V6.2 catalog contents
  const payload = JSON.stringify({ encountersData, eventBossesData });
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const catalogVersionHash = `v62-${(hash >>> 0).toString(16).padStart(8, '0')}`;
  return { valid: errors.length === 0, errors, catalogVersionHash };
}

export const ENCOUNTERS_V62 = encountersData.stages as unknown as StageEncounterV62[];
export const ENCOUNTERS_V62_BY_STAGE = new Map(ENCOUNTERS_V62.map((s) => [s.stage, s]));
export const EVENT_BOSSES_V62 = eventBossesData.bosses as unknown as EventBossV62[];
export const EVENT_BOSSES_V62_BY_ID = new Map(EVENT_BOSSES_V62.map((b) => [b.id, b]));
export const EVENT_DIFFICULTIES_V62 = eventBossesData.difficulties;
