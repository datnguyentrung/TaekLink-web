import {
  ENCOUNTERS_V62_BY_STAGE,
  EVENT_BOSSES_V62_BY_ID,
  type CycleOpNode,
  type EncounterGaugeConfig,
  type EncounterPhaseDef,
} from '../catalog/compiler.v62';
import type {
  BattleEventRecord,
  BattleSnapshot,
  CombatUnit,
  EnemyIntent,
} from '../contracts/game.types';

export type EmitFn = (type: BattleEventRecord['type'], payload: Record<string, unknown>) => void;

export interface EncounterRuntimeDef {
  phases: EncounterPhaseDef[];
  skills: Record<string, string>;
  growth: boolean;
  gauge: EncounterGaugeConfig | null;
  rebirth: { ratio: number; intRatio: number } | null;
  baseCounterTags: string[];
}

export function getEncounterRuntimeDef(snap: BattleSnapshot): EncounterRuntimeDef {
  if (snap.mode === 'BOSS_EVENT') {
    const boss = EVENT_BOSSES_V62_BY_ID.get(snap.encounterId);
    const diff = (snap.difficulty === 'D2' || snap.difficulty === 'D3' ? snap.difficulty : 'D1') as 'D1' | 'D2' | 'D3';
    if (boss) {
      return {
        phases: boss.difficulties[diff] ?? boss.difficulties.D1,
        skills: boss.skills,
        growth: false,
        gauge: boss.rageByDiff?.[diff] ?? null,
        rebirth: boss.rebirthByDiff?.[diff] ?? null,
        baseCounterTags: ['DEFEND_SINGLE'],
      };
    }
  }

  const stageNum = snap.mode === 'CAMPAIGN' ? Number(snap.encounterId.replace(/^S/, '')) : 1;
  const st = ENCOUNTERS_V62_BY_STAGE.get(stageNum) ?? ENCOUNTERS_V62_BY_STAGE.get(1)!;
  return {
    phases: st.phases,
    skills: {
      single: st.name,
      aoe: `${st.name} · Diện rộng`,
      arm: `${st.name} · Tích lực`,
      mark: `${st.name} · Đánh dấu`,
      def: `${st.name} · Phòng thủ`,
      weak: `${st.name} · Suy yếu`,
      heal: `${st.name} · Hồi phục`,
      rec: 'Sơ hở',
    },
    growth: Boolean(st.growth),
    gauge: st.gauge ?? null,
    rebirth: null,
    baseCounterTags: st.counterTags,
  };
}

export function selectTargetByRule(
  snap: BattleSnapshot,
  rule: string,
  lockedSlot?: number | null,
): CombatUnit | undefined {
  const alivePlayers = snap.units.filter((u) => u.isPlayer && u.alive);
  if (alivePlayers.length === 0) return undefined;

  if (rule === 'L' && lockedSlot !== undefined && lockedSlot !== null) {
    const locked = alivePlayers.find((u) => u.slot === lockedSlot);
    if (locked) return locked;
  }

  if (rule === 'F' || rule === 'FRONT_LOW') {
    const front = alivePlayers
      .filter((u) => u.row === 'FRONT')
      .sort((a, b) => a.hp / a.hpMax - b.hp / b.hpMax || a.slot - b.slot);
    if (front.length > 0) return front[0];
    return [...alivePlayers].sort((a, b) => a.hp / a.hpMax - b.hp / b.hpMax || a.slot - b.slot)[0];
  }

  if (rule === 'B' || rule === 'BACK_LOW') {
    const back = alivePlayers
      .filter((u) => u.row === 'BACK')
      .sort((a, b) => a.hp / a.hpMax - b.hp / b.hpMax || a.slot - b.slot);
    if (back.length > 0) return back[0];
    return [...alivePlayers].sort((a, b) => a.hp / a.hpMax - b.hp / b.hpMax || a.slot - b.slot)[0];
  }

  if (rule === 'TOP') {
    return [...alivePlayers].sort((a, b) => effectiveAtkCenti(b, snap.round) - effectiveAtkCenti(a, snap.round) || a.slot - b.slot)[0];
  }

  return alivePlayers[0];
}

export function effectiveAtkCenti(unit: CombatUnit, round: number): number {
  let multBp = 10000;
  const up = unit.statuses
    .filter((s) => s.key === 'ATK_UP' && s.expiresAtRound >= round)
    .reduce((m, s) => Math.max(m, s.magnitudeBp), 0);
  const down = unit.statuses
    .filter((s) => s.key === 'ATK_DOWN' && s.expiresAtRound >= round)
    .reduce((m, s) => Math.max(m, s.magnitudeBp), 0);
  multBp += up - down;
  if (unit.passiveAtkStacks > 0) {
    multBp += Math.min(2000, unit.passiveAtkStacks * 500);
  }
  return Math.max(100, Math.floor((unit.baseAtkCenti * multBp) / 10000));
}

export function effectiveDefCenti(unit: CombatUnit, round: number): number {
  let multBp = 10000;
  const up = unit.statuses
    .filter((s) => s.key === 'DEF_UP' && s.expiresAtRound >= round)
    .reduce((m, s) => Math.max(m, s.magnitudeBp), 0);
  const down = unit.statuses
    .filter((s) => (s.key === 'DEF_DOWN' || s.key === 'DEF_DOWN_SELF') && s.expiresAtRound >= round)
    .reduce((m, s) => Math.max(m, s.magnitudeBp), 0);
  multBp += up - down;
  return Math.max(0, Math.floor((unit.baseDefCenti * multBp) / 10000));
}

export function effectiveSpdCenti(unit: CombatUnit, round: number): number {
  let multBp = 10000;
  const up = unit.statuses
    .filter((s) => s.key === 'SPD_UP' && s.expiresAtRound >= round)
    .reduce((m, s) => Math.max(m, s.magnitudeBp), 0);
  const down = unit.statuses
    .filter((s) => s.key === 'SPD_DOWN' && s.expiresAtRound >= round)
    .reduce((m, s) => Math.max(m, s.magnitudeBp), 0);
  multBp += up - down;
  return Math.max(100, Math.floor((unit.baseSpdCenti * multBp) / 10000));
}

export function effectiveEvadeBp(unit: CombatUnit, round: number): number {
  const bonus = unit.statuses
    .filter((s) => s.key === 'EVADE_UP' && s.expiresAtRound >= round)
    .reduce((m, s) => Math.max(m, s.magnitudeBp), 0);
  return Math.min(3000, unit.baseEvadeBp + bonus);
}

export function effectiveCritBp(unit: CombatUnit, round: number): number {
  const bonus = unit.statuses
    .filter((s) => s.key === 'CRIT_UP' && s.expiresAtRound >= round)
    .reduce((m, s) => Math.max(m, s.magnitudeBp), 0);
  return Math.min(5000, unit.baseCritBp + bonus);
}

export function effectiveDrBp(unit: CombatUnit, round: number): number {
  let total = unit.baseDrBp;
  if (unit.passiveKey === 'H02_FRONT_DR15_GUARD_LINK' && unit.row === 'FRONT') {
    total += 1500;
  }
  const drStatus = unit.statuses
    .filter((s) => s.key === 'DR' && s.expiresAtRound >= round)
    .reduce((m, s) => Math.max(m, s.magnitudeBp), 0);
  total += drStatus;
  return Math.min(6000, total);
}

function defaultCounterTagsForEntry(entry: CycleOpNode, isPendingRelease: boolean, hasHealTarget: boolean): string[] {
  const tags: string[] = [];
  if (entry.op === 'H' || isPendingRelease) {
    if (entry.target === 'A') {
      tags.push((entry.mult ?? 1) >= 0.8 ? 'DEFEND_TEAM' : 'DEFEND_SINGLE');
    } else if ((entry.mult ?? 1) >= 1.5) {
      tags.push('DEFEND_SINGLE');
    } else {
      tags.push('BREAK');
    }
    if (entry.interruptRatio && entry.interruptRatio > 0) {
      tags.push('INTERRUPT');
    }
  } else if (entry.op === 'ARM' || entry.op === 'MARK') {
    if (entry.next?.op === 'HEAL' || entry.interruptRatio) {
      tags.push('BREAK');
    } else {
      tags.push('TACTICAL');
    }
  } else if (entry.op === 'SHELL' || entry.op === 'REC' || entry.op === 'ARMOR') {
    tags.push('BREAK');
  } else if (entry.op === 'AIR' || entry.op === 'COUNTER_STANCE') {
    tags.push('TACTICAL');
  } else if (entry.op === 'WEAK') {
    tags.push('CLEANSE');
  } else if (entry.op === 'HEAL') {
    tags.push('BREAK');
  }
  if (hasHealTarget && !tags.includes('HEAL')) {
    tags.push('HEAL');
  }
  return tags.length > 0 ? tags : ['BREAK'];
}

export function resolveEncounterTurnStart(snap: BattleSnapshot, emit: EmitFn): string[] {
  const boss = snap.units.find((u) => !u.isPlayer)!;
  snap.damageThisRound = 0;
  snap.counterStanceMultBp = 0;
  snap.counterStanceUsed = false;

  // 1. Expire old shields & statuses, run round-start companion passives
  if (snap.round > 1) {
    for (const u of snap.units) {
      u.shields = u.shields.filter((s) => s.expiresAtRound >= snap.round);
      u.statuses = u.statuses.filter((s) => s.expiresAtRound >= snap.round);
    }
    if (!boss.shields.some((s) => s.isSignature)) {
      snap.signatureShieldId = null;
      snap.signatureShieldInitial = 0;
    }
  }

  // H05 round 1,4,7... & H09 round 3,5,7...
  for (const u of snap.units) {
    if (!u.isPlayer || !u.alive) continue;
    if (u.passiveKey === 'H05_FRONT_SHIELD_8' && (snap.round - 1) % 3 === 0) {
      for (const ally of snap.units.filter((a) => a.isPlayer && a.alive && a.row === 'FRONT')) {
        const amt = Math.floor(ally.hpMax * 0.08 * (snap.shieldHalvedByWeekly ? 0.7 : 1));
        addPlayerShield(ally, `H05_${snap.round}`, amt, snap.round, emit);
      }
    }
    if (u.passiveKey === 'H09_TEAM_SHIELD_5' && snap.round >= 3 && snap.round % 2 === 1) {
      for (const ally of snap.units.filter((a) => a.isPlayer && a.alive)) {
        const amt = Math.floor(ally.hpMax * 0.05 * (snap.shieldHalvedByWeekly ? 0.7 : 1));
        addPlayerShield(ally, `H09_${snap.round}`, amt, snap.round, emit);
      }
    }
  }

  // Lab mode uses fixed minimal intent
  if (snap.mode === 'LAB') {
    return snap.enemyIntent.counterTags ?? ['DEFEND_SINGLE'];
  }

  const def = getEncounterRuntimeDef(snap);

  // 2. One-way phase latch (HP <= thresholdBp% of hpMax)
  let latchedPhaseIdx = snap.phaseIndex;
  for (let i = snap.phaseIndex + 1; i < def.phases.length; i++) {
    if (boss.hp * 10000 <= boss.hpMax * def.phases[i].thresholdBp) {
      latchedPhaseIdx = i;
    }
  }
  if (latchedPhaseIdx > snap.phaseIndex) {
    snap.phaseIndex = latchedPhaseIdx;
    snap.phaseLabel = def.phases[latchedPhaseIdx].label;
    snap.phaseRound = 1;
    snap.cycleCursor = 0;
    emit('PHASE_CHANGED', {
      phaseIndex: latchedPhaseIdx + 1,
      phaseCount: def.phases.length,
      phaseLabel: snap.phaseLabel,
    });
  } else {
    snap.phaseRound = snap.round === 1 ? 1 : snap.phaseRound + 1;
  }

  const currentPhase = def.phases[snap.phaseIndex] ?? def.phases[0];
  const cycle = currentPhase.cycle;

  // 3. Select entry by I08-D priority
  let selectedEntry: CycleOpNode;
  let isPendingRelease = false;
  let entrySource: 'CYCLE' | 'GAUGE' | 'REBIRTH' = 'CYCLE';

  if (snap.pending && snap.pending.releaseRound === snap.round) {
    isPendingRelease = true;
    selectedEntry = {
      op: 'RELEASE',
      target: (snap.pending.targetRule as CycleOpNode['target']) ?? 'F',
      mult: snap.pending.multBp / 10000,
      ratio: snap.pending.ratioBp / 10000,
      interruptRatio: snap.pending.interruptBp / 10000,
      effects: snap.pending.effects,
    };
    if (cycle[snap.cycleCursor]?.op === 'RELEASE') {
      snap.cycleCursor = (snap.cycleCursor + 1) % cycle.length;
    }
  } else if (snap.recoveryQueued) {
    snap.recoveryQueued = false;
    selectedEntry = { op: 'REC', ratio: 0.25 };
    if (cycle[snap.cycleCursor]?.op === 'REC') {
      snap.cycleCursor = (snap.cycleCursor + 1) % cycle.length;
    }
  } else if (def.rebirth && !snap.rebirthUsed && boss.hp * 10000 <= boss.hpMax * 2500) {
    snap.rebirthUsed = true;
    entrySource = 'REBIRTH';
    selectedEntry = {
      op: 'ARM',
      next: { op: 'HEAL', ratio: def.rebirth.ratio },
      interruptRatio: def.rebirth.intRatio,
    };
  } else if (
    def.gauge &&
    (def.gauge.type === 'HEAT' ? snap.heat : snap.rage) >= def.gauge.threshold &&
    snap.round >= snap.gaugeCooldownUntilRound
  ) {
    entrySource = 'GAUGE';
    selectedEntry = def.gauge.ultimate;
  } else {
    selectedEntry = cycle[snap.cycleCursor] ?? cycle[0];
    snap.cycleCursor = (snap.cycleCursor + 1) % cycle.length;
    // Fallback if cycle points to RELEASE without pending (e.g. ARM was stunned)
    if (selectedEntry.op === 'RELEASE') {
      selectedEntry = { op: 'REC', ratio: 0.2 };
      if (cycle[snap.cycleCursor]?.op === 'REC') {
        snap.cycleCursor = (snap.cycleCursor + 1) % cycle.length;
      }
    }
    // Check HEAL budget/cooldown before ARM(HEAL)
    if (
      (selectedEntry.op === 'ARM' && selectedEntry.next?.op === 'HEAL') &&
      (snap.healUsed >= snap.healBudgetMax || (snap.lastHealRound > 0 && snap.round - snap.lastHealRound < 4))
    ) {
      selectedEntry = { op: 'REC', ratio: 0.2 };
      if (cycle[snap.cycleCursor]?.op === 'RELEASE') {
        snap.cycleCursor = (snap.cycleCursor + 1) % cycle.length;
      }
    }
  }

  // 4. Apply START_EFFECTS before hand draw & intent broadcast
  let recDefDownBp = 0;
  let airEvadeBp = 0;

  if (selectedEntry.op === 'REC') {
    const ratio = selectedEntry.ratio ?? 0.25;
    recDefDownBp = Math.round(ratio * 10000);
    boss.statuses.push({
      effectId: `REC_${snap.round}`,
      key: 'DEF_DOWN_SELF',
      magnitudeBp: recDefDownBp,
      expiresAtRound: snap.round,
      charges: 1,
      sequence: snap.lastSeq + 1,
    });
    emit('STATUS_CHANGED', { target: boss.slot, key: 'DEF_DOWN_SELF', magnitudeBp: recDefDownBp });
  } else if (selectedEntry.op === 'AIR') {
    const ratio = selectedEntry.ratio ?? 0.15;
    airEvadeBp = Math.round(ratio * 10000);
    boss.statuses.push({
      effectId: `AIR_${snap.round}`,
      key: 'EVADE_UP',
      magnitudeBp: airEvadeBp,
      expiresAtRound: snap.round,
      charges: 1,
      sequence: snap.lastSeq + 1,
    });
    emit('STATUS_CHANGED', { target: boss.slot, key: 'EVADE_UP', magnitudeBp: airEvadeBp });
  } else if (selectedEntry.op === 'SHELL') {
    if (!boss.shields.some((s) => s.isSignature)) {
      const ratio = selectedEntry.ratio ?? 0.1;
      const amt = Math.floor(boss.hpMax * ratio);
      const shieldId = `SHELL_${snap.round}`;
      boss.shields.push({ effectId: shieldId, amount: amt, expiresAtRound: snap.round + 1, isSignature: true });
      snap.signatureShieldId = shieldId;
      snap.signatureShieldInitial = amt;
      emit('SHELL_CREATED', { target: boss.slot, amount: amt, shieldId });
    }
  } else if (selectedEntry.op === 'COUNTER_STANCE') {
    snap.counterStanceMultBp = Math.round((selectedEntry.mult ?? 0.8) * 10000);
    emit('STATUS_CHANGED', { target: boss.slot, key: 'COUNTER_STANCE', magnitudeBp: snap.counterStanceMultBp });
  }

  // 5. Build EnemyIntent
  let actionType: EnemyIntent['actionType'] = 'SINGLE';
  let skillName = def.skills.single ?? boss.name;
  let targetRule: string = selectedEntry.target ?? 'F';
  let targetSlot: number | null = null;
  let targetLabel = 'Hàng trước';
  let multBp = Math.round((selectedEntry.mult ?? 1.0) * 10000);
  let ratioBp = Math.round((selectedEntry.ratio ?? 0) * 10000);
  let interruptBp = Math.round((selectedEntry.interruptRatio ?? 0) * 10000);
  let interruptThresholdHp = interruptBp > 0 ? Math.ceil((boss.hpMax * interruptBp) / 10000) : 0;
  let armedSkillName: string | null = null;

  if (isPendingRelease && snap.pending) {
    const p = snap.pending;
    skillName = p.skillName;
    interruptBp = p.interruptBp;
    interruptThresholdHp = p.interruptThresholdHp;
    multBp = p.multBp;
    ratioBp = p.ratioBp;
    if (p.op === 'HEAL' || p.op === 'REBIRTH') {
      actionType = 'HEAL';
      targetRule = 'SELF';
      targetLabel = boss.name;
    } else if (p.targetRule === 'A') {
      actionType = 'AOE';
      targetRule = 'A';
      targetLabel = 'Toàn đội';
    } else {
      actionType = 'SINGLE';
      targetRule = p.targetSlot !== null ? 'L' : p.targetRule;
      const tgt = selectTargetByRule(snap, targetRule, p.targetSlot);
      targetSlot = tgt?.slot ?? null;
      targetLabel = tgt?.name ?? 'Võ sĩ';
    }
  } else if (selectedEntry.op === 'ARM' || selectedEntry.op === 'MARK') {
    actionType = 'CHARGE';
    const nextOp = selectedEntry.next!;
    const nextIsAoe = nextOp.target === 'A';
    const nextIsHeal = nextOp.op === 'HEAL';
    armedSkillName = nextIsHeal
      ? def.skills.heal ?? 'Hồi phục'
      : nextIsAoe
        ? def.skills.aoe ?? 'Đòn diện rộng'
        : def.skills.single ?? 'Đòn tập kích';
    skillName = selectedEntry.op === 'MARK' ? def.skills.mark ?? 'Đánh dấu' : def.skills.arm ?? 'Tích lực';
    if (selectedEntry.op === 'MARK') {
      const tgt = selectTargetByRule(snap, selectedEntry.target ?? 'B');
      targetSlot = tgt?.slot ?? null;
      targetLabel = tgt ? `Đánh dấu: ${tgt.name}` : 'Đánh dấu mục tiêu';
      targetRule = selectedEntry.target ?? 'B';
    } else {
      targetRule = nextOp.target ?? 'A';
      targetLabel = nextIsHeal ? 'Chuẩn bị hồi phục' : nextIsAoe ? 'Vòng sau: Toàn đội' : 'Vòng sau: Đòn mạnh';
    }
    multBp = Math.round((nextOp.mult ?? 1.5) * 10000);
    ratioBp = Math.round((nextOp.ratio ?? 0) * 10000);
  } else if (selectedEntry.op === 'H') {
    if (selectedEntry.target === 'A') {
      actionType = 'AOE';
      skillName = def.skills.aoe ?? 'Đòn diện rộng';
      targetLabel = 'Toàn đội';
    } else {
      actionType = 'SINGLE';
      skillName = def.skills.single ?? 'Đòn đánh';
      const tgt = selectTargetByRule(snap, targetRule);
      targetSlot = tgt?.slot ?? null;
      targetLabel = tgt?.name ?? 'Hàng trước';
    }
  } else if (selectedEntry.op === 'REC') {
    actionType = 'REC';
    skillName = def.skills.rec ?? 'Sơ hở';
    targetLabel = `DEF giảm ${Math.round((selectedEntry.ratio ?? 0.25) * 100)}%`;
  } else if (selectedEntry.op === 'AIR') {
    actionType = 'AIR';
    skillName = def.skills.def ?? 'Bay cao';
    targetLabel = `Né +${Math.round((selectedEntry.ratio ?? 0.15) * 100)}% · vòng này`;
  } else if (selectedEntry.op === 'SHELL') {
    actionType = 'SHIELD';
    skillName = def.skills.def ?? 'Giáp';
    targetLabel = `Tạo giáp ${Math.round((selectedEntry.ratio ?? 0.1) * 100)}% HP`;
  } else if (selectedEntry.op === 'ARMOR') {
    actionType = 'BUFF';
    skillName = def.skills.def ?? 'Tăng giáp';
    targetLabel = `DEF +${Math.round((selectedEntry.ratio ?? 0.2) * 100)}%`;
  } else if (selectedEntry.op === 'WEAK') {
    actionType = 'DEBUFF';
    skillName = def.skills.weak ?? 'Làm yếu';
    const tgt = selectTargetByRule(snap, targetRule);
    targetSlot = tgt?.slot ?? null;
    targetLabel = tgt ? `Giảm ATK: ${tgt.name}` : 'Giảm ATK';
  } else if (selectedEntry.op === 'COUNTER_STANCE') {
    actionType = 'COUNTER_STANCE';
    skillName = def.skills.def ?? 'Tư thế phản kích';
    targetLabel = `Phản đòn đầu ${Math.round((selectedEntry.mult ?? 0.8) * 100)}% ATK`;
  }

  const hasMissingHp = snap.units.some((u) => u.isPlayer && u.alive && u.hp <= u.hpMax * 0.9);
  const counterTags = defaultCounterTagsForEntry(selectedEntry, isPendingRelease, hasMissingHp);

  snap.enemyIntent = {
    patternId: snap.encounterId,
    cycleStep: snap.cycleCursor,
    actionType,
    opcode: selectedEntry.op,
    skillId: `${snap.encounterId}_${snap.difficulty}_P${snap.phaseIndex + 1}_E${snap.cycleCursor}`,
    skillName,
    multBp,
    ratioBp,
    targetRule,
    targetSlot,
    targetLabel,
    statusKey: selectedEntry.effects?.[0] ?? null,
    statusMagBp: 0,
    statusDurationRounds: 1,
    effects: selectedEntry.effects ?? [],
    phase2Triggered: snap.phaseIndex > 0,
    isPendingRelease,
    armedSkillName,
    interruptBp,
    interruptThresholdHp,
    counterTags,
    exposureActive: snap.exposureUntilRound >= snap.round,
    airEvadeBp,
    counterStanceMultBp: snap.counterStanceMultBp,
    recDefDownBp,
  };

  // Store source hint for BOSS_ACTION ARM
  if ((selectedEntry.op === 'ARM' || selectedEntry.op === 'MARK') && entrySource !== 'CYCLE') {
    snap.enemyIntent.patternId = `${snap.encounterId}::${entrySource}`;
  }

  return counterTags;
}

export function addPlayerShield(
  unit: CombatUnit,
  effectId: string,
  rawAmount: number,
  expiresAtRound: number,
  emit: EmitFn,
): number {
  const cap = Math.floor(unit.hpMax * 0.5);
  const currentTotal = unit.shields.reduce((s, l) => s + l.amount, 0);
  const room = Math.max(0, cap - currentTotal);
  const actual = Math.min(room, Math.max(0, rawAmount));
  if (actual > 0) {
    unit.shields.push({ effectId, amount: actual, expiresAtRound });
    emit('SHIELD', {
      actor: unit.slot,
      target: unit.slot,
      actual,
      shieldAfter: currentTotal + actual,
    });
  }
  return actual;
}
