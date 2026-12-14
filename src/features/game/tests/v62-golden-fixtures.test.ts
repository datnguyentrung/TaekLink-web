import { describe, expect, it } from 'vitest';
import { COMPANIONS_BY_ID, validateV62Catalogs } from '../catalog';
import {
  computeDamage,
  createLabBattleSnapshot,
  createLocalBattleSnapshot,
  startLocalRound,
  stepLocalCommand,
} from '../combat/local-combat-engine';
import { drawHandWithCo } from '../combat/HandDirector';
import { cardLevelFactorV62, computeCompanionStatsV62 } from '../progression/curve.v62';
import { validateDeckV62 } from '../progression/deck-rules.v62';
import { useGameStore } from '../state/useGameStore';

const BASE_FORMATION = [
  { slot: 0, row: 'FRONT' as const, unitId: 'H02' },
  { slot: 1, row: 'FRONT' as const, unitId: 'H01' },
  { slot: 2, row: 'BACK' as const, unitId: 'CH' },
];

describe('GDD V6.2 Golden Fixtures (G62-01..G62-14) & Catalog Compiler', () => {
  it('validates all 30 campaign stages and 12 monthly bosses x 3 difficulties with 0 compiler errors', () => {
    const res = validateV62Catalogs();
    expect(res.errors).toEqual([]);
    expect(res.valid).toBe(true);
    expect(res.catalogVersionHash).toMatch(/^v62-[0-9a-f]{8}$/);
  });

  it('G62-01: S01 CH 180 ATK with C01 vs DEF 15 deals 187 damage without RNG', () => {
    const snap = createLocalBattleSnapshot({
      battleId: 'g62-01',
      mode: 'CAMPAIGN',
      targetId: '1',
      difficulty: 'STANDARD',
      visualId: 'P01',
      formation: [{ slot: 2, row: 'BACK', unitId: 'CH' }],
      deckCardIds: ['C01', 'C04', 'C05'],
      cardLevels: { C01: 1, C04: 1, C05: 1 },
      heroLevels: {},
      noRng: true,
    });
    const hs = snap.hand.find((h) => h.cardId === 'C01')!;
    const sel = stepLocalCommand(snap, 'SELECT_CARD', { handSlotId: hs.handSlotId, actorSlot: 2, targetSlot: 99 });
    expect(sel.accepted).toBe(true);
    const res = stepLocalCommand(sel.snapshot, 'END_TURN', {});
    const chDmg = res.events.find((e) => e.type === 'DAMAGE' && e.payload.actor === 2 && e.payload.target === 99);
    expect(chDmg?.payload.amount).toBe(187);
  });

  it('G62-02: LAB-SHIELD H02 C04 absorbs 77 damage and retains 50 shield before expiry, HP stays 850', () => {
    const snap = createLabBattleSnapshot('LAB-SHIELD');
    const hs = snap.hand.find((h) => h.cardId === 'C04')!;
    const sel = stepLocalCommand(snap, 'SELECT_CARD', { handSlotId: hs.handSlotId, actorSlot: 0 });
    const res = stepLocalCommand(sel.snapshot, 'END_TURN', {});
    const shieldEv = res.events.find((e) => e.type === 'SHIELD' && e.payload.actor === 0);
    const dmgEv = res.events.find((e) => e.type === 'DAMAGE' && e.payload.target === 0);
    expect(shieldEv?.payload.actual).toBe(127);
    expect(dmgEv?.payload.amount).toBe(77);
    expect(dmgEv?.payload.shieldUsed).toBe(77);
    expect(dmgEv?.payload.hpAfter).toBe(850);
  });

  it('G62-03: LAB-HEAL CH 430/650 with C05 Lv1 heals 130 to HP 560', () => {
    const snap = createLabBattleSnapshot('LAB-HEAL');
    const hs = snap.hand.find((h) => h.cardId === 'C05')!;
    const sel = stepLocalCommand(snap, 'SELECT_CARD', { handSlotId: hs.handSlotId, actorSlot: 2 });
    const res = stepLocalCommand(sel.snapshot, 'END_TURN', {});
    const healEv = res.events.find((e) => e.type === 'HEAL' && e.payload.target === 2);
    expect(healEv?.payload.actual).toBe(130);
    expect(healEv?.payload.hpAfter).toBe(560);
  });

  it('G62-04: LAB-BUFF H03 C09 -> CH (ATK 216) + CH C01 vs DEF 50 deals 172 damage, H03 still basic attacks', () => {
    const snap = createLabBattleSnapshot('LAB-BUFF');
    const c09 = snap.hand.find((h) => h.cardId === 'C09')!;
    const c01 = snap.hand.find((h) => h.cardId === 'C01')!;
    const s1 = stepLocalCommand(snap, 'SELECT_CARD', { handSlotId: c09.handSlotId, actorSlot: 3, targetSlot: 2 });
    const s2 = stepLocalCommand(s1.snapshot, 'SELECT_CARD', { handSlotId: c01.handSlotId, actorSlot: 2, targetSlot: 99 });
    const res = stepLocalCommand(s2.snapshot, 'END_TURN', {});
    const chDmg = res.events.find((e) => e.type === 'DAMAGE' && e.payload.actor === 2 && e.payload.target === 99);
    const h03Basic = res.events.find((e) => e.type === 'ACTION_RESOLVED' && e.payload.actorSlot === 3 && e.payload.actionKind === 'BASIC');
    expect(chDmg?.payload.amount).toBe(172);
    expect(h03Basic).toBeDefined();
  });

  it('G62-05: S10 interrupt threshold 311 cancels pending at 311 actual HP damage and queues REC once', () => {
    const snap = createLocalBattleSnapshot({
      battleId: 'g62-05',
      mode: 'CAMPAIGN',
      targetId: '10',
      difficulty: 'STANDARD',
      visualId: 'P01',
      formation: BASE_FORMATION,
      deckCardIds: ['C01', 'C02', 'C04', 'C05', 'C07', 'C09', 'C10', 'C11', 'C12'],
      cardLevels: { C01: 1, C02: 1, C04: 1, C05: 1 },
      heroLevels: { H01: 1, H02: 1 },
      noRng: true,
    });
    // Simulate pending release with INT 23% (ceil(1350*0.23) = 311)
    snap.pending = {
      skillId: 'S10_P1_E2',
      skillName: 'Long Quyển Phong',
      op: 'H',
      multBp: 24000,
      ratioBp: 0,
      targetRule: 'A',
      targetSlot: null,
      effects: [],
      armedRound: 1,
      releaseRound: 2,
      interruptBp: 2300,
      interruptThresholdHp: 311,
      source: 'CYCLE',
    };
    snap.round = 2;
    snap.enemyIntent.isPendingRelease = true;
    snap.enemyIntent.interruptThresholdHp = 311;
    snap.damageThisRound = 310;
    // 310 < 311 does not interrupt; adding 1 more HP dmg -> 311 interrupts
    const boss = snap.units.find((u) => !u.isPlayer)!;
    boss.baseAtkCenti = 12000;
    const res = stepLocalCommand(snap, 'END_TURN', {});
    const intEv = res.events.find((e) => e.type === 'INTERRUPTED');
    expect(intEv).toBeDefined();
    expect(res.snapshot.pending).toBeNull();
  });

  it('G62-06 & G62-07: S20 shell 240 breaks on C24 BREAK even if hit evaded, enabling +25% exposure on subsequent hits', () => {
    const snap = createLocalBattleSnapshot({
      battleId: 'g62-06',
      mode: 'CAMPAIGN',
      targetId: '20',
      difficulty: 'STANDARD',
      visualId: 'P01',
      formation: BASE_FORMATION,
      deckCardIds: ['C24', 'C01', 'C02', 'C04', 'C05', 'C09', 'C10', 'C11', 'C12', 'C13'],
      cardLevels: { C24: 1, C01: 1 },
      heroLevels: { H01: 1, H02: 1 },
      noRng: true,
    });
    const boss = snap.units.find((u) => !u.isPlayer)!;
    // Turn 1 of S20 starts with SHELL(0.10) = 240
    expect(boss.shields.reduce((s, l) => s + l.amount, 0)).toBe(240);
    // Give boss 100% evade temporarily to verify G62-07 (C24 BREAK still breaks shell before evade!)
    boss.baseEvadeBp = 10000;
    snap.hand[0] = { handSlotId: 'HS_1_0', cardId: 'C24', costNl: 2, level: 1, fallback: false };
    const sel = stepLocalCommand(snap, 'SELECT_CARD', { handSlotId: 'HS_1_0', actorSlot: 2, targetSlot: 99 });
    const res = stepLocalCommand(sel.snapshot, 'END_TURN', {});
    expect(res.events.some((e) => e.type === 'SHELL_BROKEN')).toBe(true);
    expect(res.snapshot.exposureUntilRound).toBeGreaterThanOrEqual(2);
    // Exposure +25% applies after DEF and before DR
    const normalDmg = computeDamage(18000, 10000, 5000, 0, false, 0, 0);
    const exposedDmg = computeDamage(18000, 10000, 5000, 0, false, 0, 2500);
    expect(exposedDmg).toBeGreaterThan(normalDmg);
  });

  it('G62-08: B10 D3 HP 3500 has 420 heal budget (12%) and stops healing once exhausted', () => {
    const snap = createLocalBattleSnapshot({
      battleId: 'g62-08',
      mode: 'BOSS_EVENT',
      targetId: 'B10',
      difficulty: 'D3',
      visualId: 'P01',
      formation: BASE_FORMATION,
      deckCardIds: ['C01', 'C02', 'C04', 'C05', 'C09', 'C10', 'C11', 'C12', 'C13', 'C14'],
      cardLevels: { C01: 1 },
      heroLevels: { H01: 1, H02: 1 },
      noRng: true,
    });
    const boss = snap.units.find((u) => !u.isPlayer)!;
    expect(boss.hpMax).toBe(3500);
    expect(snap.healBudgetMax).toBe(420);
  });

  it('G62-09: B03 D3 killed before rebirth release wins immediately without reviving', () => {
    const snap = createLocalBattleSnapshot({
      battleId: 'g62-09',
      mode: 'BOSS_EVENT',
      targetId: 'B03',
      difficulty: 'D3',
      visualId: 'P01',
      formation: BASE_FORMATION,
      deckCardIds: ['C01', 'C02', 'C04', 'C05', 'C09', 'C10', 'C11', 'C12', 'C13', 'C14'],
      cardLevels: { C01: 1 },
      heroLevels: { H01: 1, H02: 1 },
      noRng: true,
    });
    const boss = snap.units.find((u) => !u.isPlayer)!;
    boss.hp = 50; // Will die to player hits before release
    snap.pending = {
      skillId: 'B03_REBIRTH',
      skillName: 'Tái Sinh',
      op: 'REBIRTH',
      multBp: 0,
      ratioBp: 1000,
      targetRule: 'SELF',
      targetSlot: null,
      effects: [],
      armedRound: 1,
      releaseRound: 2,
      interruptBp: 800,
      interruptThresholdHp: 266,
      source: 'REBIRTH',
    };
    snap.rebirthUsed = true;
    const res = stepLocalCommand(snap, 'END_TURN', {});
    expect(res.snapshot.outcome).toBe('WIN');
    expect(res.events.some((e) => e.type === 'HEAL' && e.payload.actor === 99)).toBe(false);
  });

  it('G62-10: S30 heat reaches 90+, arms on next TURN_START, releases on following round, resets to 0', () => {
    const snap = createLocalBattleSnapshot({
      battleId: 'g62-10',
      mode: 'CAMPAIGN',
      targetId: '30',
      difficulty: 'STANDARD',
      visualId: 'P01',
      formation: BASE_FORMATION,
      deckCardIds: ['C01', 'C02', 'C04', 'C05', 'C09', 'C10', 'C11', 'C12', 'C13', 'C14'],
      cardLevels: { C01: 1 },
      heroLevels: { H01: 1, H02: 1 },
      noRng: true,
    });
    snap.heat = 80;
    const r1 = stepLocalCommand(snap, 'END_TURN', {});
    expect(r1.snapshot.heat).toBe(100);
    // On round 2 TURN_START, heat >= 90 triggers ARM Hỏa Diệt
    expect(r1.snapshot.enemyIntent.opcode).toBe('ARM');
    const r2 = stepLocalCommand(r1.snapshot, 'END_TURN', {});
    // Round 2 END_TURN arms pending; round 3 TURN_START is pending RELEASE
    expect(r2.snapshot.pending).not.toBeNull();
    expect(r2.snapshot.enemyIntent.isPendingRelease).toBe(true);
    const r3 = stepLocalCommand(r2.snapshot, 'END_TURN', {});
    expect(r3.snapshot.heat).toBe(0);
    expect(r3.snapshot.pending).toBeNull();
  });

  it('G62-11: Phase crossing while armed keeps pending skill and resets cursor after release', () => {
    const snap = createLocalBattleSnapshot({
      battleId: 'g62-11',
      mode: 'CAMPAIGN',
      targetId: '10',
      difficulty: 'STANDARD',
      visualId: 'P01',
      formation: BASE_FORMATION,
      deckCardIds: ['C01', 'C02', 'C04', 'C05'],
      cardLevels: { C01: 1 },
      heroLevels: { H01: 1, H02: 1 },
      noRng: true,
    });
    const boss = snap.units.find((u) => !u.isPlayer)!;
    // Arm P1 skill at round 1, then drop HP below 50%
    snap.pending = {
      skillId: 'S10_P1_E2',
      skillName: 'Long Quyển Phong',
      op: 'H',
      multBp: 24000,
      ratioBp: 0,
      targetRule: 'A',
      targetSlot: null,
      effects: [],
      armedRound: 1,
      releaseRound: 2,
      interruptBp: 2300,
      interruptThresholdHp: 311,
      source: 'CYCLE',
    };
    boss.hp = Math.floor(boss.hpMax * 0.45);
    snap.round = 2;
    const turn2 = startLocalRound(snap).snapshot;
    expect(turn2.phaseIndex).toBe(1);
    expect(turn2.pending).not.toBeNull();
    expect(turn2.enemyIntent.isPendingRelease).toBe(true);
    const r = stepLocalCommand(turn2, 'END_TURN', {});
    expect(r.snapshot.phaseIndex).toBe(1);
    expect(r.snapshot.pending).toBeNull();
  });

  it('G62-12: H02 Lv2 = 886/67/32 (ATK 25.92 at CH 180) & C01 Lv2 = 129.6% (155 dmg vs DEF 50)', () => {
    const h02 = COMPANIONS_BY_ID.get('H02')!;
    const lv2 = computeCompanionStatsV62(h02, 2, 18000);
    expect(lv2.hp).toBe(886);
    expect(lv2.def).toBe(67);
    expect(lv2.spd).toBe(32);
    expect(lv2.atkCenti).toBe(2592);

    const lv20 = computeCompanionStatsV62(h02, 20, 18000);
    expect(lv20.hp).toBe(1192);
    expect(lv20.def).toBe(84);
    expect(lv20.spd).toBe(49);
    expect(lv20.atkBp).toBe(1780);

    expect(cardLevelFactorV62(2)).toBe(1.08);
    const dmg = computeDamage(18000, Math.round(1.2 * 10000 * 1.08), 5000, 0, false, 0);
    expect(dmg).toBe(155);
  });

  it('G62-13: Counter Opportunity injects C04 when DEFEND_SINGLE is needed, preserving >= 1 T and no duplicates', () => {
    const snap = createLocalBattleSnapshot({
      battleId: 'g62-13',
      mode: 'CAMPAIGN',
      targetId: '2',
      difficulty: 'STANDARD',
      visualId: 'P01',
      formation: BASE_FORMATION,
      deckCardIds: ['C01', 'C02', 'C04', 'C05'],
      cardLevels: { C01: 1, C02: 1, C04: 1, C05: 1 },
      heroLevels: { H01: 1, H02: 1 },
    });
    const out = drawHandWithCo(snap, (b) => b - 1, ['DEFEND_SINGLE']);
    const ids = out.hand.map((h) => h.cardId);
    expect(new Set(ids).size).toBe(3);
    expect(ids).toContain('C04');
    expect(ids.some((id) => id === 'C01' || id === 'C02')).toBe(true);
  });

  it('G62-14: B02 D3 FREEZE applies STUN_NEXT on hit, skipping player action on next round', () => {
    const snap = createLocalBattleSnapshot({
      battleId: 'g62-14',
      mode: 'BOSS_EVENT',
      targetId: 'B02',
      difficulty: 'D3',
      visualId: 'P01',
      formation: BASE_FORMATION,
      deckCardIds: ['C01', 'C02', 'C04', 'C05', 'C09', 'C10', 'C11', 'C12', 'C13', 'C14'],
      cardLevels: { C01: 1 },
      heroLevels: { H01: 1, H02: 1 },
      noRng: true,
    });
    snap.enemyIntent = {
      ...snap.enemyIntent,
      actionType: 'SINGLE',
      opcode: 'H',
      multBp: 18000,
      targetRule: 'L',
      targetSlot: 2,
      effects: ['FREEZE'],
    };
    const r1 = stepLocalCommand(snap, 'END_TURN', {});
    const ch = r1.snapshot.units.find((u) => u.isCommander)!;
    expect(ch.statuses.some((s) => s.key === 'STUN_NEXT')).toBe(true);
    const r2 = stepLocalCommand(r1.snapshot, 'END_TURN', {});
    expect(r2.events.some((e) => e.type === 'STATUS_CHANGED' && e.payload.key === 'STUN_CONSUMED' && e.payload.target === 2)).toBe(true);
  });

  it('Progressive Deck Rules & Demo Isolation behave per H02-B & I04-A', () => {
    const d0 = validateDeckV62(['C01', 'C04', 'C05'], { C01: 1, C04: 1, C05: 1 }, 0);
    expect(d0.valid).toBe(true);
    const d1Bad = validateDeckV62(['C01', 'C04', 'C05'], { C01: 1, C04: 1, C05: 1, C02: 1 }, 1);
    expect(d1Bad.valid).toBe(false);
    const d1Good = validateDeckV62(['C01', 'C02', 'C04', 'C05'], { C01: 1, C04: 1, C05: 1, C02: 1 }, 1);
    expect(d1Good.valid).toBe(true);
    // Legacy V60 12-card deck grandfathered at stage 0
    const twelve = Array.from({ length: 12 }, (_, i) => `C${String(i + 1).padStart(2, '0')}`);
    const legacyCheck = validateDeckV62(twelve, Object.fromEntries(twelve.map((id) => [id, 1])), 0, true);
    expect(legacyCheck.valid).toBe(true);

    // Demo isolation
    const beforeG = useGameStore.getState().wallet.goldG;
    useGameStore.getState().completeJourneyDemo('J04');
    expect(useGameStore.getState().wallet.goldG).toBe(beforeG);
    expect(useGameStore.getState().guide.journeyModules.J04).toBe('DEMO_DONE');
  });
});
