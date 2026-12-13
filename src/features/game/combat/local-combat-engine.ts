import { CARDS_BY_ID, COMPANIONS_BY_ID, STAGES_BY_NUMBER, BOSSES_BY_ID, GAME_CATALOG } from '../catalog';
import type {
  BattleEventRecord,
  BattleSnapshot,
  CombatUnit,
  EnemyIntent,
  EngineStepResult,
  HandSlot,
  ShieldLayer,
} from '../contracts/game.types';

/**
 * Pure deterministic local combat engine mirror for unit/property testing
 * and explicit offline/dev fallback when the Java backend is unavailable.
 * Implements exact GDD V6.0 formulas & invariants.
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

export function computeCompanionAtkCenti(cmdBaseAtkCenti: number, atkWeight: number, level: number): number {
  const bp = 1400 + 8 * (atkWeight - 55) + 20 * (level - 1);
  return Math.floor((cmdBaseAtkCenti * bp) / 10000);
}

export function computeDamage(
  effectiveAtkCenti: number,
  multBp: number,
  effectiveDefCenti: number,
  penBp: number,
  isCrit: boolean,
  drBp: number
): number {
  const clampedPen = Math.max(0, Math.min(8000, penBp));
  const defAfterPen = Math.floor((effectiveDefCenti * (10000 - clampedPen)) / 10000) / 100;
  const clampedDr = Math.max(0, Math.min(6000, drBp));
  const atk = effectiveAtkCenti / 100;
  const mult = multBp / 10000;
  const crit = isCrit ? 1.5 : 1.0;
  const dr = 1 - clampedDr / 10000;
  return Math.max(1, Math.floor(atk * mult * (100 / (100 + defAfterPen)) * crit * dr));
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
        slot: sl.slot, unitId: 'CH', visualId: params.visualId, name: 'Chỉ huy',
        isPlayer: true, isCommander: true, row: sl.row, hp: cmdHp, hpMax: cmdHp,
        baseAtkCenti: cmdAtk, baseDefCenti: cmdDef, baseSpdCenti: cmdSpd,
        baseCritBp: 500 + 12 * t, baseEvadeBp: 200 + 10 * f, baseDrBp: 0,
        cardHealFactorBp: 10000, alive: true, shields: [], statuses: [], nextStunnableRound: 1, passiveAtkStacks: 0,
      };
    }
    const hc = COMPANIONS_BY_ID.get(sl.unitId)!;
    const lv = params.heroLevels[sl.unitId] ?? 1;
    const hp = hc.baseHp + 18 * (lv - 1);
    return {
      slot: sl.slot, unitId: hc.id, visualId: hc.id, name: hc.name,
      isPlayer: true, isCommander: false, row: sl.row, hp, hpMax: hp,
      baseAtkCenti: computeCompanionAtkCenti(cmdAtk, hc.atkWeight, lv),
      baseDefCenti: (hc.baseDef + (lv - 1)) * 100,
      baseSpdCenti: (hc.baseSpd + (lv - 1)) * 100,
      baseCritBp: 500, baseEvadeBp: 200, baseDrBp: 0,
      cardHealFactorBp: hc.passiveKey === 'H07_CARD_HEAL_MULT_20' ? 12000 : 10000,
      alive: true, passiveKey: hc.passiveKey, shields: [], statuses: [], nextStunnableRound: 1, passiveAtkStacks: 0,
    };
  });

  let enemyUnit: CombatUnit;
  let patternId = 'A';
  if (params.mode === 'TUTORIAL') {
    enemyUnit = {
      slot: 99, unitId: 'S01', visualId: 'S01', name: 'Mầm Gió (Hướng dẫn)',
      isPlayer: false, isCommander: false, row: 'ENEMY', hp: 300, hpMax: 300,
      baseAtkCenti: 4500, baseDefCenti: 1500, baseSpdCenti: 0, baseCritBp: 0, baseEvadeBp: 0, baseDrBp: 0,
      cardHealFactorBp: 10000, alive: true, shields: [], statuses: [], nextStunnableRound: 1, passiveAtkStacks: 0,
    };
  } else if (params.mode === 'BOSS_EVENT') {
    const boss = BOSSES_BY_ID.get(params.targetId)!;
    const diff = GAME_CATALOG.monthlyBosses.difficulties[params.difficulty as 'D1' | 'D2' | 'D3'] ?? GAME_CATALOG.monthlyBosses.difficulties.D1;
    const hp = Math.floor(diff.hp * boss.hpMult);
    enemyUnit = {
      slot: 99, unitId: boss.id, visualId: boss.id, name: boss.name,
      isPlayer: false, isCommander: false, row: 'ENEMY', hp, hpMax: hp,
      baseAtkCenti: Math.floor(diff.atk * boss.atkMult) * 100, baseDefCenti: diff.def * 100,
      baseSpdCenti: 0, baseCritBp: 500, baseEvadeBp: 0, baseDrBp: 0,
      cardHealFactorBp: 10000, alive: true, shields: [], statuses: [], nextStunnableRound: 1, passiveAtkStacks: 0,
    };
    patternId = boss.id;
  } else {
    const tower = params.mode === 'TOWER' ? GAME_CATALOG.endgame.tower.floors.find((fl) => fl.floor === Number(params.targetId)) : undefined;
    const st = STAGES_BY_NUMBER.get(params.mode === 'WEEKLY' ? (params.weeklyStageNumber ?? 1) : Number(params.targetId)) ?? STAGES_BY_NUMBER.get(1)!;
    const friendly = params.difficulty === 'FRIENDLY';
    const hp = tower?.hp ?? (friendly ? Math.floor(st.hp * 0.82) : st.hp);
    enemyUnit = {
      slot: 99, unitId: st.enemyId, visualId: st.enemyId, name: st.enemyName,
      isPlayer: false, isCommander: false, row: 'ENEMY', hp, hpMax: hp,
      baseAtkCenti: (tower?.atk ?? (friendly ? Math.floor(st.atk * 0.85) : st.atk)) * 100,
      baseDefCenti: (tower?.def ?? (friendly ? Math.floor(st.def * 0.9) : st.def)) * 100,
      baseSpdCenti: 0, baseCritBp: 500, baseEvadeBp: 0, baseDrBp: 0,
      cardHealFactorBp: 10000, alive: true, shields: [], statuses: [], nextStunnableRound: 1, passiveAtkStacks: 0,
    };
    patternId = tower?.aiPattern ?? st.aiPattern;
  }

  units.push(enemyUnit);
  const snap: BattleSnapshot = {
    battleId: params.battleId,
    mode: params.mode,
    difficulty: params.difficulty,
    phase: 'CREATED',
    outcome: 'NONE',
    round: 1,
    maxRounds: params.mode === 'BOSS_EVENT' ? 20 : 15,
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
    enemyIntent: { patternId, cycleStep: 0, actionType: 'SINGLE', multBp: 10000, ratioBp: 0, targetRule: 'FRONT_LOW', targetSlot: 0, statusMagBp: 0, statusDurationRounds: 0, phase2Triggered: false },
    stateVersion: 1,
    lastSeq: 0,
    rngCursor: params.seed ?? 1337,
    catalogVersion: '6.0.0',
    stars: 0,
    commanderSurvived: true,
    companionsKoCount: 0,
    usedCardIds: [],
  };
  return startLocalRound(snap).snapshot;
}

export function startLocalRound(snapInput: BattleSnapshot): EngineStepResult {
  const snap: BattleSnapshot = structuredClone(snapInput);
  const rng = new DeterministicPrng(snap.rngCursor);
  const events: BattleEventRecord[] = [];
  const emit = (type: BattleEventRecord['type'], payload: Record<string, unknown>) => {
    snap.lastSeq += 1;
    events.push({ seq: snap.lastSeq, stateVersion: snap.stateVersion, round: snap.round, type, payload });
  };

  if (snap.round > 1) {
    for (const u of snap.units) {
      u.shields = u.shields.filter((s) => s.expiresAtRound >= snap.round);
      u.statuses = u.statuses.filter((s) => s.expiresAtRound >= snap.round);
    }
  }

  // Draw 3 cards from eligible pool with guaranteed T & anti-repeat
  const pool = snap.deckCardIds.filter((cid) => (snap.cooldowns[cid] ?? 0) <= snap.round).sort();
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const chosen = shuffled.slice(0, Math.min(3, shuffled.length));
  const hasT = chosen.some((id) => CARDS_BY_ID.get(id)?.category === 'T');
  if (!hasT) {
    const tCard = shuffled.find((id) => CARDS_BY_ID.get(id)?.category === 'T');
    if (tCard && chosen.length > 0) chosen[chosen.length - 1] = tCard;
  }

  const hand: HandSlot[] = [0, 1, 2].map((i) => {
    const cid = chosen[i];
    if (cid) {
      const cat = CARDS_BY_ID.get(cid)!;
      return { handSlotId: `HS_${snap.round}_${i}`, cardId: cid, costNl: cat.costNl, level: snap.cardLevels[cid] ?? 1, fallback: false };
    }
    return { handSlotId: `HS_${snap.round}_${i}`, cardId: `BASIC_SLOT_${i}`, costNl: 1, level: 1, fallback: true };
  });

  snap.hand = hand;
  snap.plan = [];
  snap.energyNl = snap.roundEnergyMax;
  snap.phase = 'PLAN';
  snap.stateVersion += 1;
  snap.rngCursor = rng.getCursor();

  const boss = snap.units.find((u) => !u.isPlayer);
  const frontLow = snap.units.filter((u) => u.isPlayer && u.alive && u.row === 'FRONT').sort((a, b) => a.hp / a.hpMax - b.hp / b.hpMax || a.slot - b.slot)[0]
    ?? snap.units.find((u) => u.isPlayer && u.alive);
  const intent: EnemyIntent = {
    ...snap.enemyIntent,
    actionType: snap.round % 3 === 0 ? 'AOE' : 'SINGLE',
    multBp: snap.round % 3 === 0 ? 6500 : 10000,
    targetRule: snap.round % 3 === 0 ? 'ALL' : 'FRONT_LOW',
    targetSlot: frontLow?.slot ?? 0,
    phase2Triggered: snap.enemyIntent.phase2Triggered || (boss ? boss.hp * 2 <= boss.hpMax : false),
  };
  snap.enemyIntent = intent;
  emit('TURN_STARTED', { round: snap.round, hand, intent, energy: snap.energyNl });
  return { snapshot: snap, events, accepted: true };
}

export function stepLocalCommand(
  snapInput: BattleSnapshot,
  type: string,
  payload: Record<string, unknown> = {}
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
    const targetSlot = payload.targetSlot !== undefined ? Number(payload.targetSlot) : null;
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
    if (snap.rerollsRemaining <= 0 || snap.plan.length > 0) {
      return { snapshot: snap, events: [], accepted: false, errorCode: 'REROLL_REJECTED' };
    }
    snap.rerollsRemaining -= 1;
    const res = startLocalRound(snap);
    res.snapshot.rerollsRemaining = snap.rerollsRemaining;
    return res;
  }

  if (type === 'END_TURN') {
    const rng = new DeterministicPrng(snap.rngCursor);
    for (const pa of snap.plan) {
      const c = CARDS_BY_ID.get(pa.cardId);
      if (c && c.cooldown > 0) snap.cooldowns[pa.cardId] = snap.round + c.cooldown + 1;
    }
    snap.stateVersion += 1;
    emit('ROUND_LOCKED', { round: snap.round });
    emit('ROUND_RESOLUTION_STARTED', { round: snap.round });

    const boss = snap.units.find((u) => !u.isPlayer)!;
    const players = snap.units.filter((u) => u.isPlayer && u.alive).sort((a, b) => b.baseSpdCenti - a.baseSpdCenti || a.slot - b.slot);

    const applyDmg = (actor: CombatUnit, target: CombatUnit, raw: number, crit: boolean, hitIndex: number) => {
      let rem = raw;
      let shieldUsed = 0;
      target.shields = target.shields.filter((sl: ShieldLayer) => {
        if (rem <= 0) return true;
        const abs = Math.min(sl.amount, rem);
        sl.amount -= abs;
        rem -= abs;
        shieldUsed += abs;
        return sl.amount > 0;
      });
      target.hp = Math.max(0, target.hp - rem);
      emit('DAMAGE', { actor: actor.slot, target: target.slot, amount: raw, shieldUsed, hpAfter: target.hp, crit, evaded: false, hitIndex });
      if (target.hp <= 0 && target.alive) {
        target.alive = false;
        if (target.isPlayer && !target.isCommander) snap.companionsKoCount += 1;
        emit('UNIT_KO', { slot: target.slot, source: actor.slot, reason: 'HP_ZERO' });
      }
    };

    for (const actor of players) {
      if (!boss.alive || !actor.alive) break;
      const pa = snap.plan.find((p) => p.actorSlot === actor.slot);
      const card = pa ? CARDS_BY_ID.get(pa.cardId) : undefined;
      if (card && !snap.usedCardIds.includes(card.id)) snap.usedCardIds.push(card.id);
      if (!card || card.actionType === 'TACTICAL') {
        if (card?.actionType === 'TACTICAL') {
          emit('ACTION_RESOLVED', { actorSlot: actor.slot, cardId: card.id, actionKind: 'TACTICAL', targetSlots: [actor.slot], vfxId: card.vfxId, hitCount: 0 });
        }
        emit('ACTION_RESOLVED', { actorSlot: actor.slot, cardId: 'BASIC', actionKind: 'BASIC', targetSlots: [boss.slot], vfxId: 'IMPACT', hitCount: 1 });
        const crit = rng.rollBp(actor.baseCritBp);
        const raw = computeDamage(actor.baseAtkCenti, actor.passiveKey === 'H01_BASIC_DMG_15' ? 11500 : 10000, boss.baseDefCenti, 0, crit, 0);
        applyDmg(actor, boss, raw, crit, 1);
      } else if (card.actionType === 'ATTACK') {
        const hits = card.program.filter((op) => op.op === 'HIT');
        emit('ACTION_RESOLVED', { actorSlot: actor.slot, cardId: card.id, actionKind: 'ATTACK', targetSlots: [boss.slot], vfxId: card.vfxId, hitCount: hits.length });
        let hIdx = 0;
        for (const op of card.program) {
          if (op.op === 'BREAK' && boss.shields.length > 0) {
            boss.shields = [];
            emit('SHIELD', { actor: actor.slot, target: boss.slot, actual: 0, shieldAfter: 0, broken: true });
          } else if (op.op === 'HIT' && boss.alive) {
            hIdx++;
            const multBp = Math.round(('mult' in op && typeof op.mult === 'number' ? op.mult : 1.2) * 10000);
            const penBp = Math.round(('pen' in op && typeof op.pen === 'number' ? op.pen : 0) * 10000);
            const crit = rng.rollBp(actor.baseCritBp);
            const raw = computeDamage(actor.baseAtkCenti, multBp, boss.baseDefCenti, penBp, crit, 0);
            applyDmg(actor, boss, raw, crit, hIdx);
          }
        }
      } else if (card.actionType === 'REPLACE') {
        emit('ACTION_RESOLVED', { actorSlot: actor.slot, cardId: card.id, actionKind: 'REPLACE', targetSlots: [actor.slot], vfxId: card.vfxId, hitCount: 0 });
        for (const op of card.program) {
          if (op.op === 'SHIELD' && 'ratio' in op && op.ratio) {
            const amt = Math.floor(actor.hpMax * op.ratio);
            actor.shields.push({ effectId: card.id, amount: amt, expiresAtRound: snap.round });
            emit('SHIELD', { actor: actor.slot, target: actor.slot, actual: amt, shieldAfter: actor.shields.reduce((s, x) => s + x.amount, 0) });
          } else if (op.op === 'HEAL' && 'ratio' in op && op.ratio) {
            const amt = Math.floor(actor.hpMax * op.ratio);
            const actual = Math.min(amt, actor.hpMax - actor.hp);
            actor.hp += actual;
            emit('HEAL', { actor: actor.slot, target: actor.slot, actual, hpAfter: actor.hp });
          }
        }
      }
    }

    // Enemy action if still alive
    if (boss.alive) {
      const targets = snap.enemyIntent.actionType === 'AOE'
        ? snap.units.filter((u) => u.isPlayer && u.alive)
        : [snap.units.find((u) => u.slot === snap.enemyIntent.targetSlot && u.alive) ?? snap.units.find((u) => u.isPlayer && u.alive)!].filter(Boolean);
      if (targets.length > 0) {
        emit('ACTION_RESOLVED', { actorSlot: boss.slot, actionKind: snap.enemyIntent.actionType, targetSlots: targets.map((t) => t.slot), vfxId: 'IMPACT', hitCount: 1 });
        for (const tgt of targets) {
          const evaded = rng.rollBp(tgt.baseEvadeBp);
          if (evaded) {
            emit('DAMAGE', { actor: boss.slot, target: tgt.slot, amount: 0, shieldUsed: 0, hpAfter: tgt.hp, crit: false, evaded: true, hitIndex: 1 });
          } else {
            const dr = tgt.passiveKey === 'H02_FRONT_DR15_GUARD_LINK' && tgt.row === 'FRONT' ? 1500 : 0;
            const raw = computeDamage(boss.baseAtkCenti, snap.enemyIntent.multBp, tgt.baseDefCenti, 0, false, dr);
            applyDmg(boss, tgt, raw, false, 1);
          }
        }
      }
    }

    const cmd = snap.units.find((u) => u.isCommander)!;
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
    const next = startLocalRound(snap);
    return { snapshot: next.snapshot, events: [...emitList, ...next.events], accepted: true };
  }

  return { snapshot: snap, events: [], accepted: false, errorCode: 'UNKNOWN_COMMAND' };
}
