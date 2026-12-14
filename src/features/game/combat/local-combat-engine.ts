import {
  BOSSES_BY_ID,
  CARDS_BY_ID,
  COMPANIONS_BY_ID,
  ENCOUNTERS_V62_BY_STAGE,
  EVENT_BOSSES_V62_BY_ID,
  EVENT_DIFFICULTIES_V62,
  GAME_CATALOG,
  STAGES_BY_NUMBER,
} from '../catalog';
import { validateV62Catalogs } from '../catalog/compiler.v62';
import type {
  BattleEventRecord,
  BattleSnapshot,
  CombatUnit,
  EnemyIntent,
  EngineStepResult,
  ShieldLayer,
} from '../contracts/game.types';
import { cardLevelFactorBpV62, computeCompanionStatsV62, PROGRESSION_CURVE_VERSION } from '../progression/curve.v62';
import {
  addPlayerShield,
  effectiveAtkCenti,
  effectiveCritBp,
  effectiveDefCenti,
  effectiveDrBp,
  effectiveEvadeBp,
  effectiveSpdCenti,
  getEncounterRuntimeDef,
  resolveEncounterTurnStart,
  selectTargetByRule,
} from './EncounterDirector';
import { drawHandWithCo } from './HandDirector';

/**
 * Pure deterministic combat engine for TaekLink V6.2 Production.
 * Implements GDD C08 + Appendix I06–I14 formulas, EncounterDirector, and HandDirector.
 */
export class DeterministicPrng {
  private state: number;
  constructor(seed: number) {
    this.state = seed >>> 0 || 1;
  }
  nextUint32(): number {
    let x = this.state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x >>> 0;
    return this.state;
  }
  nextInt(bound: number): number {
    if (bound <= 0) return 0;
    return this.nextUint32() % bound;
  }
  rollBp(bp: number): boolean {
    if (bp <= 0) return false;
    if (bp >= 10000) return true;
    return this.nextInt(10000) < bp;
  }
  getCursor(): number {
    return this.state;
  }
}

export function effectiveScore(val: number | null | undefined): number {
  if (val === null || val === undefined) return 20;
  return Math.max(20, Math.min(100, val));
}

export function computeEquipmentRateBp(rarityRank: number, level: number): number {
  return 400 + 235 * (rarityRank - 1) + 20 * (level - 1);
}

/** V6.2 rational g(L) companion ATK calculation (backwards-compatible export name). */
export function computeCompanionAtkCenti(cmdBaseAtkCenti: number, atkWeight: number, level: number): number {
  return computeCompanionStatsV62({ baseHp: 500, atkWeight, baseDef: 30, baseSpd: 30 }, level, cmdBaseAtkCenti).atkCenti;
}

export function computeDamage(
  effectiveAtkCenti: number,
  multBp: number,
  effectiveDefCenti: number,
  penBp: number,
  isCrit: boolean,
  drBp: number,
  exposureBp = 0,
): number {
  const clampedPen = Math.max(0, Math.min(8000, penBp));
  const defAfterPen = Math.floor((effectiveDefCenti * (10000 - clampedPen)) / 10000) / 100;
  const clampedDr = Math.max(0, Math.min(6000, drBp));
  const atk = effectiveAtkCenti / 100;
  const mult = multBp / 10000;
  const crit = isCrit ? 1.5 : 1.0;
  const exp = 1 + Math.max(0, exposureBp) / 10000;
  const dr = 1 - clampedDr / 10000;
  return Math.max(1, Math.floor(atk * mult * (100 / (100 + defAfterPen)) * crit * exp * dr));
}

const CLEANSE_PRIORITY = ['STUN', 'STUN_NEXT', 'ATK_DOWN', 'DEF_DOWN', 'SPD_DOWN', 'BURN'];

function applyCleanse(unit: CombatUnit, count: number, round: number): string[] {
  const removed: string[] = [];
  for (let i = 0; i < count; i++) {
    let pickedIdx = -1;
    for (const key of CLEANSE_PRIORITY) {
      pickedIdx = unit.statuses.findIndex((s) => s.key === key && s.expiresAtRound >= round);
      if (pickedIdx >= 0) break;
    }
    if (pickedIdx >= 0) {
      removed.push(unit.statuses[pickedIdx].key);
      unit.statuses.splice(pickedIdx, 1);
    }
  }
  return removed;
}

export function createLocalBattleSnapshot(params: {
  battleId: string;
  mode: BattleSnapshot['mode'];
  targetId: string;
  difficulty: string;
  visualId: 'P01' | 'P02';
  formation: Array<{ slot: number; row: 'FRONT' | 'BACK'; unitId: string }>;
  deckCardIds: string[];
  cardLevels: Record<string, number>;
  heroLevels: Record<string, number>;
  radarScores?: Record<string, number | null>;
  seed?: number;
  weeklyStageNumber?: number;
  noRng?: boolean;
}): BattleSnapshot {
  const r = params.radarScores ?? {};
  const s = effectiveScore(r.STRENGTH);
  const v = effectiveScore(r.SPEED);
  const f = effectiveScore(r.FLEXIBILITY);
  const e = effectiveScore(r.ENDURANCE);
  const t = effectiveScore(r.TECHNIQUE);
  const k = effectiveScore(r.DISCIPLINE);

  const cmdHp = 550 + 5 * e;
  const cmdAtk = (120 + 3 * s) * 100;
  const cmdDef = (30 + Math.floor(0.6 * k)) * 100;
  const cmdSpd = (35 + Math.floor(0.5 * v)) * 100;

  const units: CombatUnit[] = params.formation.map((sl) => {
    if (sl.unitId === 'CH') {
      return {
        slot: sl.slot,
        unitId: 'CH',
        visualId: params.visualId,
        name: 'Chỉ huy',
        isPlayer: true,
        isCommander: true,
        row: sl.row,
        hp: cmdHp,
        hpMax: cmdHp,
        baseAtkCenti: cmdAtk,
        baseDefCenti: cmdDef,
        baseSpdCenti: cmdSpd,
        baseCritBp: 500 + 12 * t,
        baseEvadeBp: 200 + 10 * f,
        baseDrBp: 0,
        cardHealFactorBp: 10000,
        alive: true,
        shields: [],
        statuses: [],
        nextStunnableRound: 1,
        passiveAtkStacks: 0,
      };
    }
    const hc = COMPANIONS_BY_ID.get(sl.unitId)!;
    const lv = params.heroLevels[sl.unitId] ?? 1;
    const computed = computeCompanionStatsV62(hc, lv, cmdAtk);
    return {
      slot: sl.slot,
      unitId: hc.id,
      visualId: hc.id,
      name: hc.name,
      isPlayer: true,
      isCommander: false,
      row: sl.row,
      hp: computed.hp,
      hpMax: computed.hp,
      baseAtkCenti: computed.atkCenti,
      baseDefCenti: computed.def * 100,
      baseSpdCenti: computed.spd * 100,
      baseCritBp: hc.passiveKey === 'H04_BASIC_CRIT_12' ? 1700 : 500,
      baseEvadeBp: 200,
      baseDrBp: 0,
      cardHealFactorBp: hc.passiveKey === 'H07_CARD_HEAL_MULT_20' ? 12000 : 10000,
      alive: true,
      passiveKey: hc.passiveKey,
      shields: [],
      statuses: [],
      nextStunnableRound: 1,
      passiveAtkStacks: 0,
    };
  });

  let enemyUnit: CombatUnit;
  let encounterId: string;
  let maxRounds = 15;
  let phaseCount = 1;
  let phaseLabel = 'Cơ bản';
  let gaugeType: BattleSnapshot['gaugeType'] = 'NONE';
  let gaugeThreshold = 0;

  if (params.mode === 'TUTORIAL') {
    encounterId = 'S01';
    enemyUnit = {
      slot: 99,
      unitId: 'S01',
      visualId: 'S01',
      name: 'Mầm Gió',
      isPlayer: false,
      isCommander: false,
      row: 'ENEMY',
      hp: 350,
      hpMax: 350,
      baseAtkCenti: 3500,
      baseDefCenti: 1500,
      baseSpdCenti: 0,
      baseCritBp: 0,
      baseEvadeBp: 0,
      baseDrBp: 0,
      cardHealFactorBp: 10000,
      alive: true,
      shields: [],
      statuses: [],
      nextStunnableRound: 1,
      passiveAtkStacks: 0,
    };
  } else if (params.mode === 'BOSS_EVENT') {
    const boss = BOSSES_BY_ID.get(params.targetId)!;
    const bossV62 = EVENT_BOSSES_V62_BY_ID.get(params.targetId);
    const diffKey = (params.difficulty === 'D2' || params.difficulty === 'D3' ? params.difficulty : 'D1') as 'D1' | 'D2' | 'D3';
    const diff = EVENT_DIFFICULTIES_V62[diffKey];
    const hp = Math.floor(diff.hp * (bossV62?.hpMult ?? boss.hpMult));
    const atk = Math.floor(diff.atk * (bossV62?.atkMult ?? boss.atkMult));
    encounterId = boss.id;
    maxRounds = 20;
    const diffPhases = bossV62?.difficulties[diffKey] ?? [];
    phaseCount = Math.max(1, diffPhases.length);
    phaseLabel = diffPhases[0]?.label ?? 'P1';
    if (bossV62?.rageByDiff?.[diffKey]) {
      gaugeType = 'RAGE';
      gaugeThreshold = bossV62.rageByDiff[diffKey].threshold;
    }
    enemyUnit = {
      slot: 99,
      unitId: boss.id,
      visualId: boss.id,
      name: boss.name,
      isPlayer: false,
      isCommander: false,
      row: 'ENEMY',
      hp,
      hpMax: hp,
      baseAtkCenti: atk * 100,
      baseDefCenti: diff.def * 100,
      baseSpdCenti: 0,
      baseCritBp: 500,
      baseEvadeBp: 0,
      baseDrBp: 0,
      cardHealFactorBp: 10000,
      alive: true,
      shields: [],
      statuses: [],
      nextStunnableRound: 1,
      passiveAtkStacks: 0,
    };
  } else {
    const tower = params.mode === 'TOWER'
      ? GAME_CATALOG.endgame.tower.floors.find((fl) => fl.floor === Number(params.targetId))
      : undefined;
    const stageNum = params.mode === 'WEEKLY' ? (params.weeklyStageNumber ?? 1) : Number(params.targetId);
    const v62Stage = ENCOUNTERS_V62_BY_STAGE.get(stageNum) ?? ENCOUNTERS_V62_BY_STAGE.get(1)!;
    const st = STAGES_BY_NUMBER.get(stageNum) ?? STAGES_BY_NUMBER.get(1)!;
    const friendly = params.difficulty === 'FRIENDLY';
    const rawHp = tower?.hp ?? v62Stage.hp;
    const rawAtk = tower?.atk ?? v62Stage.atk;
    const rawDef = tower?.def ?? v62Stage.def;
    const hp = friendly ? Math.floor(rawHp * 0.82) : rawHp;
    const atk = friendly ? Math.floor(rawAtk * 0.85) : rawAtk;
    const def = friendly ? Math.floor(rawDef * 0.9) : rawDef;

    encounterId = v62Stage.id;
    maxRounds = tower ? 15 : v62Stage.maxRounds;
    phaseCount = v62Stage.phases.length;
    phaseLabel = v62Stage.phases[0]?.label ?? 'Cơ bản';
    if (v62Stage.gauge) {
      gaugeType = v62Stage.gauge.type;
      gaugeThreshold = v62Stage.gauge.threshold;
    }

    enemyUnit = {
      slot: 99,
      unitId: st.enemyId,
      visualId: st.enemyId,
      name: st.enemyName,
      isPlayer: false,
      isCommander: false,
      row: 'ENEMY',
      hp,
      hpMax: hp,
      baseAtkCenti: atk * 100,
      baseDefCenti: def * 100,
      baseSpdCenti: 0,
      baseCritBp: v62Stage.critBp,
      baseEvadeBp: 0,
      baseDrBp: 0,
      cardHealFactorBp: 10000,
      alive: true,
      shields: [],
      statuses: [],
      nextStunnableRound: 1,
      passiveAtkStacks: 0,
    };
  }

  units.push(enemyUnit);
  const { catalogVersionHash } = validateV62Catalogs();

  const snap: BattleSnapshot = {
    battleId: params.battleId,
    mode: params.mode,
    difficulty: params.difficulty,
    phase: 'CREATED',
    outcome: 'NONE',
    round: 1,
    maxRounds,
    energyNl: 3,
    roundEnergyMax: params.mode === 'WEEKLY' && params.targetId === 'W2' ? 2 : 3,
    rerollsRemaining: 1,
    shieldHalvedByWeekly: params.mode === 'WEEKLY' && params.targetId === 'W1',
    units,
    deckCardIds: params.deckCardIds,
    cardLevels: params.cardLevels,
    cooldowns: {},
    previousHandCardIds: [],
    hand: [],
    plan: [],
    enemyIntent: {
      patternId: encounterId,
      cycleStep: 0,
      actionType: 'SINGLE',
      opcode: 'H',
      skillId: `${encounterId}_1`,
      skillName: enemyUnit.name,
      multBp: 10000,
      ratioBp: 0,
      targetRule: 'F',
      targetSlot: 0,
      targetLabel: 'Hàng trước',
      statusMagBp: 0,
      statusDurationRounds: 0,
      phase2Triggered: false,
      counterTags: ['DEFEND_SINGLE'],
    },
    stateVersion: 1,
    lastSeq: 0,
    rngCursor: params.seed ?? 1337,
    catalogVersion: catalogVersionHash,
    stars: 0,
    commanderSurvived: true,
    companionsKoCount: 0,
    usedCardIds: [],

    encounterId,
    encounterVersion: 62,
    progressionCurveVersion: PROGRESSION_CURVE_VERSION,
    phaseIndex: 0,
    phaseCount,
    phaseLabel,
    phaseRound: 0,
    cycleCursor: 0,
    pending: null,
    exposureUntilRound: 0,
    signatureShieldId: null,
    signatureShieldInitial: 0,
    healUsed: 0,
    healBudgetMax: Math.floor(enemyUnit.hpMax * 0.12),
    lastHealRound: 0,
    rebirthUsed: false,
    heat: 0,
    rage: 0,
    gaugeType,
    gaugeThreshold,
    gaugeCooldownUntilRound: 0,
    recoveryQueued: false,
    damageThisRound: 0,
    counterStanceMultBp: 0,
    counterStanceUsed: false,
    coEvent: null,
    noRng: params.noRng,
  };

  return startLocalRound(snap).snapshot;
}

/**
 * GDD V6.2 — Appendix I05-B: Deterministic Training Lab fixtures (0 ST, 0 rewards).
 */
export function createLabBattleSnapshot(
  labId: 'LAB-SHIELD' | 'LAB-HEAL' | 'LAB-BUFF' | 'LAB-TAUNT' | 'LAB-INTENT' | 'LAB-UPGRADE',
  visualId: 'P01' | 'P02' = 'P01',
): BattleSnapshot {
  const baseUnit = (
    slot: number,
    unitId: string,
    name: string,
    row: 'FRONT' | 'BACK',
    hp: number,
    hpMax: number,
    atk: number,
    def: number,
    spd: number,
    isCommander: boolean,
    passiveKey?: string | null,
  ): CombatUnit => ({
    slot,
    unitId,
    visualId: isCommander ? visualId : unitId,
    name,
    isPlayer: true,
    isCommander,
    row,
    hp,
    hpMax,
    baseAtkCenti: Math.round(atk * 100),
    baseDefCenti: Math.round(def * 100),
    baseSpdCenti: Math.round(spd * 100),
    baseCritBp: 0,
    baseEvadeBp: 0,
    baseDrBp: 0,
    cardHealFactorBp: 10000,
    alive: true,
    passiveKey: passiveKey ?? null,
    shields: [],
    statuses: [],
    nextStunnableRound: 1,
    passiveAtkStacks: 0,
  });

  let units: CombatUnit[];
  let deckCardIds: string[];
  let cardLevels: Record<string, number> = { C01: 1, C04: 1, C05: 1, C09: 1, C11: 1 };
  let enemyAtk = 150;
  let enemyDef = 0;
  let intentMultBp = 10000;
  let intentAction: EnemyIntent['actionType'] = 'SINGLE';
  let targetRule = 'F';
  let targetSlot = 0;
  let targetLabel = 'Thiết Sơn';

  if (labId === 'LAB-SHIELD') {
    units = [baseUnit(0, 'H02', 'Thiết Sơn', 'FRONT', 850, 850, 25.2, 65, 30, false, 'H02_FRONT_DR15_GUARD_LINK')];
    deckCardIds = ['C04', 'C01', 'C05'];
  } else if (labId === 'LAB-HEAL') {
    units = [baseUnit(2, 'CH', 'Chỉ huy', 'BACK', 430, 650, 180, 42, 45, true)];
    deckCardIds = ['C05', 'C01', 'C04'];
    intentMultBp = 0;
    intentAction = 'REC';
    targetLabel = 'Không tấn công';
  } else if (labId === 'LAB-BUFF') {
    units = [
      baseUnit(2, 'CH', 'Chỉ huy', 'BACK', 650, 650, 180, 42, 45, true),
      baseUnit(3, 'H03', 'Thanh Vân', 'BACK', 580, 580, 25.92, 40, 48, false, 'H03_END_ROUND_HEAL_4'),
    ];
    deckCardIds = ['C09', 'C01', 'C04'];
    enemyAtk = 100;
    enemyDef = 50;
  } else if (labId === 'LAB-TAUNT') {
    units = [
      baseUnit(0, 'H02', 'Thiết Sơn', 'FRONT', 850, 850, 25.2, 65, 30, false, 'H02_FRONT_DR15_GUARD_LINK'),
      baseUnit(2, 'CH', 'Chỉ huy', 'BACK', 650, 650, 180, 42, 45, true),
    ];
    deckCardIds = ['C11', 'C04', 'C01'];
    targetRule = 'B';
    targetSlot = 2;
    targetLabel = 'Chỉ huy';
  } else if (labId === 'LAB-INTENT') {
    units = [
      baseUnit(0, 'H02', 'Thiết Sơn', 'FRONT', 850, 850, 25.2, 65, 30, false, 'H02_FRONT_DR15_GUARD_LINK'),
      baseUnit(2, 'CH', 'Chỉ huy', 'BACK', 650, 650, 180, 42, 45, true),
    ];
    deckCardIds = ['C04', 'C11', 'C01'];
    intentMultBp = 22000;
  } else {
    // LAB-UPGRADE
    units = [baseUnit(2, 'CH', 'Chỉ huy', 'BACK', 650, 650, 180, 42, 45, true)];
    deckCardIds = ['C01', 'C04', 'C05'];
    cardLevels = { C01: 2, C04: 1, C05: 1 };
    enemyDef = 50;
    enemyAtk = 80;
  }

  units.push({
    slot: 99,
    unitId: 'S01',
    visualId: 'S01',
    name: 'Hình nhân tập luyện',
    isPlayer: false,
    isCommander: false,
    row: 'ENEMY',
    hp: 1000,
    hpMax: 1000,
    baseAtkCenti: enemyAtk * 100,
    baseDefCenti: enemyDef * 100,
    baseSpdCenti: 0,
    baseCritBp: 0,
    baseEvadeBp: 0,
    baseDrBp: 0,
    cardHealFactorBp: 10000,
    alive: true,
    shields: [],
    statuses: [],
    nextStunnableRound: 1,
    passiveAtkStacks: 0,
  });

  const hand = deckCardIds.map((cid, i) => {
    const cat = CARDS_BY_ID.get(cid)!;
    return {
      handSlotId: `HS_1_${i}`,
      cardId: cid,
      costNl: cat.costNl,
      level: cardLevels[cid] ?? 1,
      fallback: false,
      coTag: null,
    };
  });

  return {
    battleId: `lab_${labId}_${Date.now()}`,
    mode: 'LAB',
    difficulty: 'LAB',
    phase: 'PLAN',
    outcome: 'NONE',
    round: 1,
    maxRounds: 5,
    energyNl: 3,
    roundEnergyMax: 3,
    rerollsRemaining: 0,
    shieldHalvedByWeekly: false,
    units,
    deckCardIds,
    cardLevels,
    cooldowns: {},
    previousHandCardIds: [],
    hand,
    plan: [],
    enemyIntent: {
      patternId: labId,
      cycleStep: 0,
      actionType: intentAction,
      opcode: intentMultBp > 0 ? 'H' : 'REC',
      skillId: labId,
      skillName: labId,
      multBp: intentMultBp,
      ratioBp: 0,
      targetRule,
      targetSlot,
      targetLabel,
      statusMagBp: 0,
      statusDurationRounds: 0,
      phase2Triggered: false,
      counterTags: ['DEFEND_SINGLE'],
    },
    stateVersion: 2,
    lastSeq: 1,
    rngCursor: 1,
    catalogVersion: 'v62-lab',
    stars: 0,
    commanderSurvived: true,
    companionsKoCount: 0,
    usedCardIds: [],
    encounterId: labId,
    encounterVersion: 62,
    progressionCurveVersion: PROGRESSION_CURVE_VERSION,
    phaseIndex: 0,
    phaseCount: 1,
    phaseLabel: 'Phòng tập',
    phaseRound: 1,
    cycleCursor: 0,
    pending: null,
    exposureUntilRound: 0,
    signatureShieldId: null,
    signatureShieldInitial: 0,
    healUsed: 0,
    healBudgetMax: 0,
    lastHealRound: 0,
    rebirthUsed: false,
    heat: 0,
    rage: 0,
    gaugeType: 'NONE',
    gaugeThreshold: 0,
    gaugeCooldownUntilRound: 0,
    recoveryQueued: false,
    damageThisRound: 0,
    counterStanceMultBp: 0,
    counterStanceUsed: false,
    coEvent: null,
    noRng: true,
    labId,
  };
}

export function startLocalRound(snapInput: BattleSnapshot): EngineStepResult {
  const snap: BattleSnapshot = structuredClone(snapInput);
  const rng = new DeterministicPrng(snap.rngCursor);
  const events: BattleEventRecord[] = [];
  const emit = (type: BattleEventRecord['type'], payload: Record<string, unknown>) => {
    snap.lastSeq += 1;
    events.push({ seq: snap.lastSeq, stateVersion: snap.stateVersion, round: snap.round, type, payload });
  };

  const counterTags = resolveEncounterTurnStart(snap, emit);

  snap.energyNl = snap.roundEnergyMax;
  const drawOut = drawHandWithCo(snap, (b) => rng.nextInt(b), counterTags);
  snap.hand = drawOut.hand;
  snap.coEvent = drawOut.coEvent;
  if (drawOut.coEvent) {
    if (drawOut.coEvent.selectedId) {
      emit('DRAW_CO', { ...drawOut.coEvent });
    } else {
      emit('CO_UNAVAILABLE', { ...drawOut.coEvent });
    }
  }

  snap.plan = [];
  snap.phase = 'PLAN';
  snap.stateVersion += 1;
  snap.rngCursor = rng.getCursor();

  emit('TURN_STARTED', { round: snap.round, hand: snap.hand, intent: snap.enemyIntent, energy: snap.energyNl });
  return { snapshot: snap, events, accepted: true };
}

export function stepLocalCommand(
  snapInput: BattleSnapshot,
  type: string,
  payload: Record<string, unknown> = {},
): EngineStepResult {
  const snap: BattleSnapshot = structuredClone(snapInput);
  if (snap.phase === 'TERMINAL') {
    return { snapshot: snap, events: [], accepted: false, errorCode: 'ALREADY_FINISHED' };
  }
  const emitList: BattleEventRecord[] = [];
  const emit = (evType: BattleEventRecord['type'], evPayload: Record<string, unknown>) => {
    snap.lastSeq += 1;
    emitList.push({ seq: snap.lastSeq, stateVersion: snap.stateVersion, round: snap.round, type: evType, payload: evPayload });
  };

  if (type === 'SELECT_CARD') {
    const handSlotId = String(payload.handSlotId);
    const actorSlot = Number(payload.actorSlot);
    const targetSlot = payload.targetSlot !== undefined && payload.targetSlot !== null ? Number(payload.targetSlot) : null;
    const hs = snap.hand.find((h) => h.handSlotId === handSlotId);
    const actor = snap.units.find((u) => u.slot === actorSlot && u.isPlayer && u.alive);
    if (!hs || !actor) return { snapshot: snap, events: [], accepted: false, errorCode: 'INVALID_CARD' };
    if (snap.plan.some((p) => p.handSlotId === handSlotId || p.actorSlot === actorSlot)) {
      return { snapshot: snap, events: [], accepted: false, errorCode: 'INVALID_CARD' };
    }
    const spent = snap.plan.reduce((s, p) => s + (snap.hand.find((h) => h.handSlotId === p.handSlotId)?.costNl ?? 0), 0);
    if (spent + hs.costNl > snap.energyNl) {
      return { snapshot: snap, events: [], accepted: false, errorCode: 'NL_INSUFFICIENT' };
    }
    const cat = CARDS_BY_ID.get(hs.cardId);
    if (cat?.commanderOnly && !actor.isCommander) {
      return { snapshot: snap, events: [], accepted: false, errorCode: 'INVALID_CARD' };
    }
    if (cat?.targetType === 'ALLY' && targetSlot !== null) {
      const tgt = snap.units.find((u) => u.slot === targetSlot && u.isPlayer && u.alive);
      if (!tgt) return { snapshot: snap, events: [], accepted: false, errorCode: 'INVALID_TARGET' };
    }
    snap.plan.push({ handSlotId, cardId: hs.cardId, actorSlot, targetSlot });
    snap.stateVersion += 1;
    emit('PLAN_UPDATED', { plan: snap.plan, energyRemaining: snap.energyNl - (spent + hs.costNl) });
    return { snapshot: snap, events: emitList, accepted: true };
  }

  if (type === 'UNSELECT_CARD') {
    const handSlotId = String(payload.handSlotId);
    snap.plan = snap.plan.filter((p) => p.handSlotId !== handSlotId);
    snap.stateVersion += 1;
    emit('PLAN_UPDATED', { plan: snap.plan });
    return { snapshot: snap, events: emitList, accepted: true };
  }

  if (type === 'REROLL_ALL') {
    const eligiblePool = snap.deckCardIds.filter((cid) => (snap.cooldowns[cid] ?? 0) <= snap.round);
    if (snap.rerollsRemaining <= 0 || snap.plan.length > 0 || eligiblePool.length < 4) {
      return { snapshot: snap, events: [], accepted: false, errorCode: 'REROLL_REJECTED' };
    }
    snap.previousHandCardIds = snap.hand.map((h) => h.cardId);
    snap.rerollsRemaining -= 1;
    const rng = new DeterministicPrng(snap.rngCursor);
    const drawOut = drawHandWithCo(snap, (b) => rng.nextInt(b), snap.enemyIntent.counterTags ?? []);
    snap.hand = drawOut.hand;
    snap.coEvent = drawOut.coEvent;
    snap.rngCursor = rng.getCursor();
    snap.stateVersion += 1;
    emit('HAND_REROLLED', { hand: snap.hand, rerollsRemaining: snap.rerollsRemaining });
    return { snapshot: snap, events: emitList, accepted: true };
  }

  if (type === 'END_TURN') {
    const rng = new DeterministicPrng(snap.rngCursor);
    const rollBp = (bp: number) => (snap.noRng ? false : rng.rollBp(bp));

    snap.previousHandCardIds = snap.hand.map((h) => h.cardId);
    for (const pa of snap.plan) {
      const c = CARDS_BY_ID.get(pa.cardId);
      if (c && c.cooldown > 0) snap.cooldowns[pa.cardId] = snap.round + c.cooldown + 1;
    }
    snap.stateVersion += 1;
    emit('ROUND_LOCKED', { round: snap.round });
    emit('ROUND_RESOLUTION_STARTED', { round: snap.round });

    const boss = snap.units.find((u) => !u.isPlayer)!;
    // Lock SPD order BEFORE TACTICAL cards apply
    const players = snap.units
      .filter((u) => u.isPlayer && u.alive)
      .sort((a, b) => effectiveSpdCenti(b, snap.round) - effectiveSpdCenti(a, snap.round) || a.slot - b.slot);

    const applyDmg = (actor: CombatUnit, target: CombatUnit, raw: number, crit: boolean, hitIndex: number): number => {
      let rem = raw;
      let shieldUsed = 0;
      let brokeSignature = false;
      target.shields = target.shields.filter((sl: ShieldLayer) => {
        if (rem <= 0) return true;
        const abs = Math.min(sl.amount, rem);
        sl.amount -= abs;
        rem -= abs;
        shieldUsed += abs;
        if (sl.amount <= 0 && sl.isSignature) {
          brokeSignature = true;
        }
        return sl.amount > 0;
      });
      const actualHpLoss = Math.min(target.hp, rem);
      target.hp = Math.max(0, target.hp - rem);
      if (!target.isPlayer && actor.isPlayer) {
        snap.damageThisRound += actualHpLoss;
      }
      emit('DAMAGE', {
        actor: actor.slot,
        target: target.slot,
        amount: raw,
        actualHpLoss,
        shieldUsed,
        hpAfter: target.hp,
        crit,
        evaded: false,
        hitIndex,
      });
      if (brokeSignature && !target.isPlayer) {
        snap.signatureShieldId = null;
        snap.exposureUntilRound = snap.round + 1;
        emit('SHELL_BROKEN', { target: target.slot, exposureUntilRound: snap.exposureUntilRound });
        emit('EXPOSURE_APPLIED', { target: target.slot, magnitudeBp: 2500, expiresAtRound: snap.exposureUntilRound });
      }
      if (target.hp <= 0 && target.alive) {
        target.alive = false;
        if (target.isPlayer && !target.isCommander) snap.companionsKoCount += 1;
        emit('UNIT_KO', { slot: target.slot, source: actor.slot, reason: 'HP_ZERO' });
      }
      return actualHpLoss;
    };

    const applyCardBuffStatus = (target: CombatUnit, key: string, magBp: number, expiresAtRound: number, cardId: string) => {
      target.statuses.push({
        effectId: `${cardId}_${key}_${snap.round}`,
        key,
        magnitudeBp: magBp,
        expiresAtRound,
        charges: 1,
        sequence: snap.lastSeq + 1,
      });
      emit('STATUS_CHANGED', { target: target.slot, key, magnitudeBp: magBp, expiresAtRound });
    };

    // Phase 1 of Player Resolution: Apply TACTICAL cards in slot order (unless actor is stunned)
    const slotOrderPlayers = [...players].sort((a, b) => a.slot - b.slot);
    for (const actor of slotOrderPlayers) {
      if (!actor.alive) continue;
      const isStunned = actor.statuses.some((s) => (s.key === 'STUN' || s.key === 'STUN_NEXT') && s.expiresAtRound >= snap.round);
      if (isStunned) continue;
      const pa = snap.plan.find((p) => p.actorSlot === actor.slot);
      const card = pa ? CARDS_BY_ID.get(pa.cardId) : undefined;
      if (!card || card.actionType !== 'TACTICAL') continue;
      if (!snap.usedCardIds.includes(card.id)) snap.usedCardIds.push(card.id);

      const targets: CombatUnit[] =
        card.targetType === 'TEAM'
          ? snap.units.filter((u) => u.isPlayer && u.alive)
          : card.targetType === 'ALLY'
            ? [snap.units.find((u) => u.slot === pa?.targetSlot && u.isPlayer && u.alive) ?? actor]
            : [actor];

      emit('ACTION_RESOLVED', {
        actorSlot: actor.slot,
        cardId: card.id,
        actionKind: 'TACTICAL',
        targetSlots: targets.map((t) => t.slot),
        vfxId: card.vfxId,
        hitCount: 0,
      });
      emit('TACTICAL_APPLIED', { actorSlot: actor.slot, cardId: card.id, targetSlots: targets.map((t) => t.slot) });

      for (const op of card.program as Array<Record<string, unknown>>) {
        const opName = String(op.op);
        const magBp = Math.round(Number(op.magnitude ?? 0) * 10000);
        if (opName === 'ATK_UP') targets.forEach((t) => applyCardBuffStatus(t, 'ATK_UP', magBp, snap.round, card.id));
        else if (opName === 'CRIT_UP') targets.forEach((t) => applyCardBuffStatus(t, 'CRIT_UP', magBp, snap.round, card.id));
        else if (opName === 'EVADE') targets.forEach((t) => applyCardBuffStatus(t, 'EVADE_UP', magBp, snap.round, card.id));
        else if (opName === 'SPD_UP') targets.forEach((t) => applyCardBuffStatus(t, 'SPD_UP', magBp, snap.round + 1, card.id));
        else if (opName === 'ATK_DOWN') applyCardBuffStatus(boss, 'ATK_DOWN', magBp, snap.round, card.id);
      }
    }

    // Phase 2 of Player Resolution: Execute unit actions in locked SPD order
    const triggerBossCounterIfEligible = (attacker: CombatUnit) => {
      if (
        snap.counterStanceMultBp > 0 &&
        !snap.counterStanceUsed &&
        boss.alive &&
        attacker.alive
      ) {
        snap.counterStanceUsed = true;
        const cRaw = computeDamage(
          effectiveAtkCenti(boss, snap.round),
          snap.counterStanceMultBp,
          effectiveDefCenti(attacker, snap.round),
          0,
          false,
          effectiveDrBp(attacker, snap.round),
        );
        emit('COUNTER_TRIGGERED', { actor: boss.slot, target: attacker.slot, multBp: snap.counterStanceMultBp });
        applyDmg(boss, attacker, cRaw, false, 1);
      }
    };

    for (const actor of players) {
      if (!boss.alive || !actor.alive) break;
      const stunIdx = actor.statuses.findIndex((s) => (s.key === 'STUN' || s.key === 'STUN_NEXT') && s.expiresAtRound >= snap.round);
      if (stunIdx >= 0) {
        actor.statuses.splice(stunIdx, 1);
        emit('STATUS_CHANGED', { target: actor.slot, key: 'STUN_CONSUMED' });
        continue;
      }

      const pa = snap.plan.find((p) => p.actorSlot === actor.slot);
      const card = pa ? CARDS_BY_ID.get(pa.cardId) : undefined;
      const cardLv = pa ? (snap.cardLevels[pa.cardId] ?? 1) : 1;
      const levelFactorBp = cardLevelFactorBpV62(cardLv);

      if (card && !snap.usedCardIds.includes(card.id)) snap.usedCardIds.push(card.id);

      if (!card || card.actionType === 'TACTICAL') {
        emit('ACTION_RESOLVED', { actorSlot: actor.slot, cardId: 'BASIC', actionKind: 'BASIC', targetSlots: [boss.slot], vfxId: 'IMPACT', hitCount: 1 });
        if (rollBp(effectiveEvadeBp(boss, snap.round))) {
          emit('DAMAGE', { actor: actor.slot, target: boss.slot, amount: 0, actualHpLoss: 0, shieldUsed: 0, hpAfter: boss.hp, crit: false, evaded: true, hitIndex: 1 });
        } else {
          const crit = rollBp(effectiveCritBp(actor, snap.round));
          const multBp = actor.passiveKey === 'H01_BASIC_DMG_15' ? 11500 : 10000;
          const expBp = snap.exposureUntilRound >= snap.round ? 2500 : 0;
          const raw = computeDamage(
            effectiveAtkCenti(actor, snap.round),
            multBp,
            effectiveDefCenti(boss, snap.round),
            0,
            crit,
            effectiveDrBp(boss, snap.round),
            expBp,
          );
          applyDmg(actor, boss, raw, crit, 1);
          triggerBossCounterIfEligible(actor);
        }
        // H02 Guard Link on basic attack
        if (actor.passiveKey === 'H02_FRONT_DR15_GUARD_LINK' && actor.alive) {
          const lowAlly = snap.units
            .filter((u) => u.isPlayer && u.alive && u.slot !== actor.slot)
            .sort((a, b) => a.hp / a.hpMax - b.hp / b.hpMax || a.slot - b.slot)[0];
          if (lowAlly) {
            lowAlly.statuses = lowAlly.statuses.filter((s) => s.key !== 'GUARD_LINK');
            lowAlly.statuses.push({
              effectId: `GUARD_${snap.round}`,
              key: 'GUARD_LINK',
              magnitudeBp: 3000,
              expiresAtRound: snap.round,
              charges: 1,
              linkedSlot: actor.slot,
              sequence: snap.lastSeq + 1,
            });
          }
        }
      } else if (card.actionType === 'ATTACK') {
        const hits = card.program.filter((op) => op.op === 'HIT');
        emit('ACTION_RESOLVED', { actorSlot: actor.slot, cardId: card.id, actionKind: 'ATTACK', targetSlots: [boss.slot], vfxId: card.vfxId, hitCount: hits.length });
        const bossHadShieldAtStart = boss.shields.length > 0;
        let hIdx = 0;

        for (const op of card.program as Array<Record<string, unknown>>) {
          if (op.op === 'BREAK') {
            // C24 BREAK pre-hit even if hit is evaded
            if (boss.shields.length > 0) {
              const hadSig = boss.shields.some((s) => s.isSignature);
              boss.shields = [];
              emit('SHIELD', { actor: actor.slot, target: boss.slot, actual: 0, shieldAfter: 0, broken: true });
              if (hadSig) {
                snap.signatureShieldId = null;
                snap.exposureUntilRound = snap.round + 1;
                emit('SHELL_BROKEN', { target: boss.slot, exposureUntilRound: snap.exposureUntilRound });
                emit('EXPOSURE_APPLIED', { target: boss.slot, magnitudeBp: 2500, expiresAtRound: snap.exposureUntilRound });
              }
            }
          } else if (op.op === 'HIT' && boss.alive && actor.alive) {
            hIdx += 1;
            if (rollBp(effectiveEvadeBp(boss, snap.round))) {
              emit('DAMAGE', { actor: actor.slot, target: boss.slot, amount: 0, actualHpLoss: 0, shieldUsed: 0, hpAfter: boss.hp, crit: false, evaded: true, hitIndex: hIdx });
              continue;
            }
            const baseMultBp = Math.round(Number(op.mult ?? 1.2) * 10000);
            const scaledMultBp = Math.round((baseMultBp * levelFactorBp) / 10000);
            const penBp = Math.round(
              (Number(op.pen ?? 0) + (bossHadShieldAtStart ? Number(op.penIfShield ?? 0) : 0)) * 10000,
            );
            const crit = rollBp(effectiveCritBp(actor, snap.round));
            const expBp = snap.exposureUntilRound >= snap.round ? 2500 : 0;
            const raw = computeDamage(
              effectiveAtkCenti(actor, snap.round),
              scaledMultBp,
              effectiveDefCenti(boss, snap.round),
              penBp,
              crit,
              effectiveDrBp(boss, snap.round),
              expBp,
            );
            applyDmg(actor, boss, raw, crit, hIdx);
            if (boss.alive && op.onHit && typeof op.onHit === 'object') {
              const oh = op.onHit as { key: string; magnitude: number };
              applyCardBuffStatus(boss, oh.key, Math.round(oh.magnitude * 10000), snap.round, card.id);
            }
            triggerBossCounterIfEligible(actor);
          }
        }
      } else if (card.actionType === 'REPLACE') {
        const targets: CombatUnit[] =
          card.targetType === 'TEAM'
            ? snap.units.filter((u) => u.isPlayer && u.alive)
            : card.targetType === 'ALLY'
              ? [snap.units.find((u) => u.slot === pa?.targetSlot && u.isPlayer && u.alive) ?? actor]
              : card.targetType === 'ENEMY'
                ? [boss]
                : [actor];

        emit('ACTION_RESOLVED', {
          actorSlot: actor.slot,
          cardId: card.id,
          actionKind: 'REPLACE',
          targetSlots: targets.map((t) => t.slot),
          vfxId: card.vfxId,
          hitCount: 0,
        });

        for (const op of card.program as Array<Record<string, unknown>>) {
          if (op.op === 'SHIELD' && typeof op.ratio === 'number') {
            const shieldMult = snap.shieldHalvedByWeekly ? 0.7 : 1;
            for (const tgt of targets) {
              const rawAmt = Math.floor((tgt.hpMax * op.ratio * levelFactorBp * shieldMult) / 10000);
              addPlayerShield(tgt, card.id, rawAmt, snap.round, emit);
            }
          } else if (op.op === 'HEAL' && typeof op.ratio === 'number') {
            for (const tgt of targets) {
              const rawAmt = Math.floor((tgt.hpMax * op.ratio * levelFactorBp * actor.cardHealFactorBp) / 100000000);
              const actual = Math.min(rawAmt, tgt.hpMax - tgt.hp);
              tgt.hp += actual;
              emit('HEAL', { actor: actor.slot, target: tgt.slot, actual, hpAfter: tgt.hp });
            }
          } else if (op.op === 'DR' && typeof op.magnitude === 'number') {
            const magBp = Math.round(op.magnitude * 10000);
            targets.forEach((t) => applyCardBuffStatus(t, 'DR', magBp, snap.round, card.id));
          } else if (op.op === 'TAUNT') {
            if (actor.row === 'FRONT') {
              applyCardBuffStatus(actor, 'TAUNT', 10000, snap.round, card.id);
            }
          } else if (op.op === 'COUNTER' && typeof op.mult === 'number') {
            applyCardBuffStatus(actor, 'COUNTER', Math.round(op.mult * 10000), snap.round, card.id);
          } else if (op.op === 'CLEANSE') {
            const cnt = Number(op.count ?? 1);
            targets.forEach((t) => {
              const removed = applyCleanse(t, cnt, snap.round);
              if (removed.length > 0) {
                emit('STATUS_CHANGED', { target: t.slot, key: 'CLEANSED', removed });
              }
            });
          } else if (op.op === 'STUN') {
            if (snap.round >= boss.nextStunnableRound) {
              applyCardBuffStatus(boss, 'STUN', 10000, snap.round, card.id);
              boss.nextStunnableRound = snap.round + 3; // Immune r+1 and r+2
            } else {
              emit('STATUS_CHANGED', { target: boss.slot, key: 'STUN_IMMUNE' });
            }
          }
        }
      }
    }

    // Check immediate WIN before boss action
    const cmd = snap.units.find((u) => u.isCommander) ?? snap.units.find((u) => u.isPlayer)!;
    if (!boss.alive) {
      snap.phase = 'TERMINAL';
      snap.outcome = 'WIN';
      snap.commanderSurvived = cmd.alive;
      snap.stars = 1 + (cmd.alive && snap.companionsKoCount === 0 ? 1 : 0) + (snap.round <= (snap.maxRounds >= 20 ? 10 : 8) ? 1 : 0);
      emit('BATTLE_FINISHED', { outcome: 'WIN', stars: snap.stars });
      return { snapshot: snap, events: emitList, accepted: true };
    }

    // Phase 3: Boss Action (I08-C)
    if (boss.alive) {
      const bossStunned = boss.statuses.some((s) => s.key === 'STUN' && s.expiresAtRound >= snap.round);
      const intent = snap.enemyIntent;
      const isPendingRelease = Boolean(intent.isPendingRelease && snap.pending);
      const interruptedByDamage =
        isPendingRelease &&
        (intent.interruptThresholdHp ?? 0) > 0 &&
        snap.damageThisRound >= (intent.interruptThresholdHp ?? 0);

      if (bossStunned || interruptedByDamage) {
        if (isPendingRelease || intent.opcode === 'ARM' || intent.opcode === 'MARK') {
          snap.pending = null;
          snap.recoveryQueued = true;
          if (snap.gaugeType !== 'NONE' && intent.patternId.includes('::GAUGE')) {
            snap.gaugeCooldownUntilRound = snap.round + 2;
            if (snap.gaugeType === 'HEAT') snap.heat = 0;
            if (snap.gaugeType === 'RAGE') snap.rage = 0;
          }
          emit('INTERRUPTED', {
            reason: bossStunned ? 'STUN' : 'DAMAGE_THRESHOLD',
            damageThisRound: snap.damageThisRound,
            threshold: intent.interruptThresholdHp ?? 0,
          });
        }
      } else if (intent.opcode === 'ARM' || intent.opcode === 'MARK') {
        const def = getEncounterRuntimeDef(snap);
        const source: 'CYCLE' | 'GAUGE' | 'REBIRTH' = intent.patternId.includes('::GAUGE')
          ? 'GAUGE'
          : intent.patternId.includes('::REBIRTH')
            ? 'REBIRTH'
            : 'CYCLE';
        const currentPhase = def.phases[snap.phaseIndex] ?? def.phases[0];
        const cycleIdx = (snap.cycleCursor - 1 + currentPhase.cycle.length) % currentPhase.cycle.length;
        const cycleOp = source === 'GAUGE' ? def.gauge?.ultimate : currentPhase.cycle[cycleIdx];
        const nextOp = source === 'REBIRTH' && def.rebirth
          ? { op: 'HEAL' as const, ratio: def.rebirth.ratio }
          : cycleOp?.next;
        const intRatio = source === 'REBIRTH' && def.rebirth
          ? def.rebirth.intRatio
          : (cycleOp?.interruptRatio ?? 0);
        const intBp = Math.round(intRatio * 10000);
        snap.pending = {
          skillId: intent.skillId,
          skillName: intent.armedSkillName ?? intent.skillName,
          op: nextOp?.op === 'HEAL' ? (source === 'REBIRTH' ? 'REBIRTH' : 'HEAL') : 'H',
          multBp: Math.round((nextOp?.mult ?? 1.5) * 10000),
          ratioBp: Math.round((nextOp?.ratio ?? 0) * 10000),
          targetRule: nextOp?.target ?? intent.targetRule ?? 'F',
          targetSlot: intent.opcode === 'MARK' ? (intent.targetSlot ?? null) : null,
          effects: nextOp?.effects ?? [],
          armedRound: snap.round,
          releaseRound: snap.round + 1,
          interruptBp: intBp,
          interruptThresholdHp: intBp > 0 ? Math.ceil((boss.hpMax * intBp) / 10000) : 0,
          source,
        };
        emit('BOSS_ARMED', { skillName: snap.pending.skillName, releaseRound: snap.pending.releaseRound, targetSlot: snap.pending.targetSlot });
      } else if (intent.actionType === 'BUFF') {
        // ARMOR(d) -> DEF_UP through end of next round
        boss.statuses.push({
          effectId: `ARMOR_${snap.round}`,
          key: 'DEF_UP',
          magnitudeBp: intent.ratioBp || 2000,
          expiresAtRound: snap.round + 1,
          charges: 1,
          sequence: snap.lastSeq + 1,
        });
        emit('STATUS_CHANGED', { target: boss.slot, key: 'DEF_UP', magnitudeBp: intent.ratioBp });
      } else if (intent.actionType === 'DEBUFF') {
        // WEAK(d, target)
        const tgt = selectTargetByRule(snap, intent.targetRule, intent.targetSlot);
        if (tgt) {
          tgt.statuses.push({
            effectId: `WEAK_${snap.round}`,
            key: 'ATK_DOWN',
            magnitudeBp: intent.ratioBp || 2000,
            expiresAtRound: snap.round + 1,
            charges: 1,
            sequence: snap.lastSeq + 1,
          });
          emit('STATUS_CHANGED', { target: tgt.slot, key: 'ATK_DOWN', magnitudeBp: intent.ratioBp });
        }
      } else if (intent.actionType === 'HEAL') {
        const isRebirth = snap.pending?.op === 'REBIRTH';
        const ratioBp = snap.pending?.ratioBp ?? intent.ratioBp;
        const rawHeal = Math.floor((boss.hpMax * ratioBp) / 10000);
        const capRoom = isRebirth ? rawHeal : Math.max(0, snap.healBudgetMax - snap.healUsed);
        const actual = Math.min(rawHeal, capRoom, boss.hpMax - boss.hp);
        boss.hp += actual;
        if (!isRebirth) {
          snap.healUsed += actual;
          snap.lastHealRound = snap.round;
        }
        snap.pending = null;
        emit('HEAL', { actor: boss.slot, target: boss.slot, actual, hpAfter: boss.hp });
        if (isRebirth) snap.recoveryQueued = true;
      } else if ((intent.actionType === 'SINGLE' || intent.actionType === 'AOE') && intent.multBp > 0) {
        let targets: CombatUnit[];
        if (intent.actionType === 'AOE') {
          targets = snap.units.filter((u) => u.isPlayer && u.alive);
        } else {
          let chosen = selectTargetByRule(snap, intent.targetRule, intent.targetSlot);
          const tauntActor = snap.units.find(
            (u) => u.isPlayer && u.alive && u.row === 'FRONT' && u.statuses.some((s) => s.key === 'TAUNT' && s.expiresAtRound >= snap.round),
          );
          if (tauntActor && chosen && tauntActor.slot !== chosen.slot) {
            emit('TARGET_REDIRECTED', { fromSlot: chosen.slot, toSlot: tauntActor.slot, reason: 'TAUNT' });
            chosen = tauntActor;
          }
          targets = chosen ? [chosen] : [];
        }

        if (isPendingRelease && snap.pending) {
          if (snap.pending.source === 'GAUGE') {
            snap.gaugeCooldownUntilRound = snap.round + 2;
            if (snap.gaugeType === 'HEAT') snap.heat = 0;
            if (snap.gaugeType === 'RAGE') snap.rage = 0;
            snap.recoveryQueued = true;
          }
          emit('BOSS_RELEASED', { skillName: snap.pending.skillName, targetSlots: targets.map((t) => t.slot) });
          snap.pending = null;
        }

        if (targets.length > 0) {
          emit('ACTION_RESOLVED', {
            actorSlot: boss.slot,
            actionKind: intent.actionType,
            targetSlots: targets.map((t) => t.slot),
            vfxId: 'IMPACT',
            hitCount: 1,
          });
          for (const tgt of targets) {
            if (!tgt.alive) continue;
            if (rollBp(effectiveEvadeBp(tgt, snap.round))) {
              emit('DAMAGE', { actor: boss.slot, target: tgt.slot, amount: 0, actualHpLoss: 0, shieldUsed: 0, hpAfter: tgt.hp, crit: false, evaded: true, hitIndex: 1 });
              continue;
            }
            const crit = rollBp(boss.baseCritBp);
            const raw = computeDamage(
              effectiveAtkCenti(boss, snap.round),
              intent.multBp,
              effectiveDefCenti(tgt, snap.round),
              0,
              crit,
              effectiveDrBp(tgt, snap.round),
            );

            // H02 Guard Link transfer (30% on single-target hit)
            const guardStatusIdx = intent.actionType === 'SINGLE'
              ? tgt.statuses.findIndex((s) => s.key === 'GUARD_LINK' && s.expiresAtRound >= snap.round)
              : -1;
            if (guardStatusIdx >= 0) {
              const gs = tgt.statuses[guardStatusIdx];
              const protector = snap.units.find((u) => u.slot === gs.linkedSlot && u.alive);
              tgt.statuses.splice(guardStatusIdx, 1);
              if (protector && protector.slot !== tgt.slot) {
                const redirected = Math.floor(raw * 0.3);
                const mainDmg = raw - redirected;
                applyDmg(boss, tgt, mainDmg, crit, 1);
                applyDmg(boss, protector, redirected, false, 1);
              } else {
                applyDmg(boss, tgt, raw, crit, 1);
              }
            } else {
              applyDmg(boss, tgt, raw, crit, 1);
            }

            // Apply on-hit effects if target survived
            if (tgt.alive && intent.effects) {
              for (const eff of intent.effects) {
                if (eff === 'BURN' && !tgt.statuses.some((s) => s.key === 'BURN' && s.expiresAtRound >= snap.round)) {
                  tgt.statuses.push({ effectId: `BURN_${snap.round}`, key: 'BURN', magnitudeBp: 300, expiresAtRound: snap.round + 1, charges: 1, sequence: snap.lastSeq + 1 });
                  emit('STATUS_CHANGED', { target: tgt.slot, key: 'BURN', expiresAtRound: snap.round + 1 });
                } else if (eff.startsWith('SLOW_')) {
                  const pct = Number(eff.split('_')[1] ?? 20) * 100;
                  tgt.statuses.push({ effectId: `SLOW_${snap.round}`, key: 'SPD_DOWN', magnitudeBp: pct, expiresAtRound: snap.round + 1, charges: 1, sequence: snap.lastSeq + 1 });
                  emit('STATUS_CHANGED', { target: tgt.slot, key: 'SPD_DOWN', magnitudeBp: pct });
                } else if (eff.startsWith('WEAK_')) {
                  const pct = Number(eff.split('_')[1] ?? 15) * 100;
                  tgt.statuses.push({ effectId: `WEAK_${snap.round}`, key: 'ATK_DOWN', magnitudeBp: pct, expiresAtRound: snap.round + 1, charges: 1, sequence: snap.lastSeq + 1 });
                  emit('STATUS_CHANGED', { target: tgt.slot, key: 'ATK_DOWN', magnitudeBp: pct });
                } else if (eff === 'FREEZE') {
                  if (!tgt.statuses.some((s) => s.key === 'STUN_NEXT' && s.expiresAtRound >= snap.round + 1)) {
                    tgt.statuses.push({ effectId: `FREEZE_${snap.round}`, key: 'STUN_NEXT', magnitudeBp: 10000, expiresAtRound: snap.round + 1, charges: 1, sequence: snap.lastSeq + 1 });
                    emit('STATUS_CHANGED', { target: tgt.slot, key: 'STUN_NEXT', expiresAtRound: snap.round + 1 });
                  }
                }
              }
            }

            // Player COUNTER card reaction (1/round, no chain)
            const counterIdx = tgt.alive
              ? tgt.statuses.findIndex((s) => s.key === 'COUNTER' && s.expiresAtRound >= snap.round)
              : -1;
            if (counterIdx >= 0 && boss.alive) {
              const cs = tgt.statuses[counterIdx];
              tgt.statuses.splice(counterIdx, 1);
              const counterRaw = computeDamage(
                effectiveAtkCenti(tgt, snap.round),
                cs.magnitudeBp,
                effectiveDefCenti(boss, snap.round),
                0,
                false,
                effectiveDrBp(boss, snap.round),
                snap.exposureUntilRound >= snap.round ? 2500 : 0,
              );
              emit('COUNTER_TRIGGERED', { actor: tgt.slot, target: boss.slot, multBp: cs.magnitudeBp });
              applyDmg(tgt, boss, counterRaw, false, 1);
            }
          }
        }
      }
    }

    // Phase 4: END_ROUND (H03 heal, BURN tick, GROWTH, HEAT/RAGE)
    if (boss.alive && cmd.alive) {
      for (const u of snap.units) {
        if (!u.isPlayer || !u.alive) continue;
        if (u.passiveKey === 'H03_END_ROUND_HEAL_4') {
          const low = snap.units
            .filter((a) => a.isPlayer && a.alive && a.hp < a.hpMax)
            .sort((a, b) => a.hp / a.hpMax - b.hp / b.hpMax || a.slot - b.slot)[0];
          if (low) {
            const amt = Math.floor(low.hpMax * 0.04);
            const actual = Math.min(amt, low.hpMax - low.hp);
            if (actual > 0) {
              low.hp += actual;
              emit('HEAL', { actor: u.slot, target: low.slot, actual, hpAfter: low.hp });
            }
          }
        }
        // BURN ticks at end of round it expires (round + 1)
        const burnIdx = u.statuses.findIndex((s) => s.key === 'BURN' && s.expiresAtRound === snap.round);
        if (burnIdx >= 0) {
          u.statuses.splice(burnIdx, 1);
          const burnDmg = Math.max(1, Math.floor(u.hpMax * 0.03));
          applyDmg(boss, u, burnDmg, false, 1);
        }
      }

      // GROWTH (S23): +5% ATK every 3 rounds, cap 20%
      if (snap.encounterId === 'S23' && snap.round % 3 === 0 && boss.passiveAtkStacks < 4) {
        boss.passiveAtkStacks += 1;
        emit('STATUS_CHANGED', { target: boss.slot, key: 'GROWTH', stacks: boss.passiveAtkStacks });
      }

      // HEAT / RAGE gauge update (paused during ARM/MARK, RELEASE, REC)
      const inGaugePause =
        snap.pending !== null ||
        snap.enemyIntent.isPendingRelease ||
        snap.enemyIntent.opcode === 'REC' ||
        snap.round < snap.gaugeCooldownUntilRound;

      if (snap.gaugeType === 'HEAT' && !inGaugePause) {
        const baseGain = snap.phaseIndex === 0 ? 20 : snap.phaseIndex === 1 ? 25 : 30;
        const hasAtkDown = boss.statuses.some((s) => s.key === 'ATK_DOWN' && s.expiresAtRound >= snap.round);
        const gain = Math.max(0, baseGain - (hasAtkDown ? 10 : 0));
        snap.heat = Math.min(100, snap.heat + gain);
        emit('GAUGE_UPDATED', { type: 'HEAT', value: snap.heat, threshold: snap.gaugeThreshold });
      } else if (snap.gaugeType === 'RAGE' && !inGaugePause) {
        const thresh5 = Math.ceil(boss.hpMax * 0.05);
        const gain = snap.damageThisRound >= thresh5 ? 30 : 10;
        snap.rage = Math.min(100, snap.rage + gain);
        emit('GAUGE_UPDATED', { type: 'RAGE', value: snap.rage, threshold: snap.gaugeThreshold });
      }
    }

    // Terminal checks
    if (!boss.alive) {
      snap.phase = 'TERMINAL';
      snap.outcome = 'WIN';
      snap.commanderSurvived = cmd.alive;
      snap.stars = 1 + (cmd.alive && snap.companionsKoCount === 0 ? 1 : 0) + (snap.round <= (snap.maxRounds >= 20 ? 10 : 8) ? 1 : 0);
      emit('BATTLE_FINISHED', { outcome: 'WIN', stars: snap.stars });
      return { snapshot: snap, events: emitList, accepted: true };
    }
    if (!cmd.alive || snap.round >= snap.maxRounds) {
      snap.phase = 'TERMINAL';
      snap.outcome = 'LOSS';
      snap.commanderSurvived = cmd.alive;
      snap.stars = 0;
      emit('BATTLE_FINISHED', { outcome: 'LOSS', stars: 0 });
      return { snapshot: snap, events: emitList, accepted: true };
    }

    snap.round += 1;
    snap.rngCursor = rng.getCursor();
    emit('ROUND_RESOLUTION_FINISHED', { round: snap.round - 1, lastSeq: snap.lastSeq, terminal: false });
    if (snap.mode === 'LAB') {
      // Lab keeps static fixture intent and refreshes energy/plan
      snap.energyNl = snap.roundEnergyMax;
      snap.plan = [];
      snap.phase = 'PLAN';
      snap.stateVersion += 1;
      emit('TURN_STARTED', { round: snap.round, hand: snap.hand, intent: snap.enemyIntent, energy: snap.energyNl });
      return { snapshot: snap, events: emitList, accepted: true };
    }
    const next = startLocalRound(snap);
    return { snapshot: next.snapshot, events: [...emitList, ...next.events], accepted: true };
  }

  return { snapshot: snap, events: [], accepted: false, errorCode: 'UNKNOWN_COMMAND' };
}
