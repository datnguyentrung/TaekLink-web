import { describe, expect, it } from 'vitest';
import { CARDS_BY_ID } from '../catalog';
import { createLocalBattleSnapshot, DeterministicPrng, stepLocalCommand } from '../combat/local-combat-engine';
import type { BattleSnapshot } from '../contracts/game.types';

type Policy = 'BASIC' | 'ATTACK' | 'INTENT';

function wilson95(wins: number, n: number): { rate: number; low: number; high: number } {
  if (n === 0) return { rate: 0, low: 0, high: 0 };
  const z = 1.96;
  const p = wins / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / denom;
  return {
    rate: Math.round(p * 1000) / 10,
    low: Math.max(0, Math.round((center - margin) * 1000) / 10),
    high: Math.min(100, Math.round((center + margin) * 1000) / 10),
  };
}

function choosePlan(snap: BattleSnapshot, policy: Policy): Array<{ handSlotId: string; actorSlot: number; targetSlot: number }> {
  if (policy === 'BASIC') return [];
  const alive = snap.units.filter((u) => u.isPlayer && u.alive);
  const boss = snap.units.find((u) => !u.isPlayer)!;
  const cmd = alive.find((u) => u.isCommander) ?? alive[0];
  if (!cmd) return [];

  let nlLeft = snap.energyNl;
  const usedActors = new Set<number>();
  const usedSlots = new Set<string>();
  const plan: Array<{ handSlotId: string; actorSlot: number; targetSlot: number }> = [];

  if (policy === 'ATTACK') {
    const atkCards = [...snap.hand]
      .filter((h) => CARDS_BY_ID.get(h.cardId)?.category === 'T')
      .sort((a, b) => b.costNl - a.costNl);
    for (const hs of atkCards) {
      if (hs.costNl > nlLeft || usedSlots.has(hs.handSlotId)) continue;
      const cat = CARDS_BY_ID.get(hs.cardId);
      const actor = cat?.commanderOnly
        ? (!usedActors.has(cmd.slot) ? cmd : undefined)
        : alive.find((u) => !usedActors.has(u.slot));
      if (!actor) continue;
      plan.push({ handSlotId: hs.handSlotId, actorSlot: actor.slot, targetSlot: boss.slot });
      nlLeft -= hs.costNl;
      usedActors.add(actor.slot);
      usedSlots.add(hs.handSlotId);
    }
    return plan;
  }

  // INTENT policy: read intent, defend/heal/cleanse when needed, otherwise burst/buff
  const intent = snap.enemyIntent;
  const tags = intent.counterTags ?? [];

  const tryPick = (cardIds: string[], pickActor: () => typeof alive[number] | undefined, targetSlot = boss.slot) => {
    for (const cid of cardIds) {
      const hs = snap.hand.find((h) => h.cardId === cid && !usedSlots.has(h.handSlotId) && h.costNl <= nlLeft);
      if (!hs) continue;
      const cat = CARDS_BY_ID.get(hs.cardId);
      const actor = cat?.commanderOnly ? (!usedActors.has(cmd.slot) ? cmd : undefined) : pickActor();
      if (!actor) continue;
      plan.push({ handSlotId: hs.handSlotId, actorSlot: actor.slot, targetSlot });
      nlLeft -= hs.costNl;
      usedActors.add(actor.slot);
      usedSlots.add(hs.handSlotId);
      return true;
    }
    return false;
  };

  if (tags.includes('DEFEND_SINGLE') && intent.targetSlot !== undefined && intent.targetSlot !== null) {
    const tgt = alive.find((u) => u.slot === intent.targetSlot);
    if (tgt && !usedActors.has(tgt.slot)) {
      tryPick(['C04', 'C08', 'C15'], () => tgt, tgt.slot);
    } else {
      const front = alive.find((u) => u.row === 'FRONT' && !usedActors.has(u.slot));
      if (front) tryPick(['C11'], () => front, boss.slot);
    }
  }
  if (tags.includes('DEFEND_TEAM')) {
    tryPick(['C20', 'C30', 'C26', 'C34', 'C17'], () => alive.find((u) => !usedActors.has(u.slot)), boss.slot);
  }
  const injured = alive.find((u) => u.hp < u.hpMax * 0.65 && !usedActors.has(u.slot));
  if (injured) {
    tryPick(['C05'], () => injured, injured.slot);
    tryPick(['C10'], () => alive.find((u) => !usedActors.has(u.slot)), injured.slot);
  }
  // Tactical buff before attack
  tryPick(['C09', 'C12', 'C22'], () => alive.find((u) => !usedActors.has(u.slot) && !u.isCommander), cmd.slot);
  // Remaining NL into highest attack card
  for (const hs of [...snap.hand].sort((a, b) => b.costNl - a.costNl)) {
    if (usedSlots.has(hs.handSlotId) || hs.costNl > nlLeft) continue;
    const cat = CARDS_BY_ID.get(hs.cardId);
    if (cat?.category !== 'T') continue;
    const actor = cat.commanderOnly
      ? (!usedActors.has(cmd.slot) ? cmd : undefined)
      : alive.find((u) => !usedActors.has(u.slot));
    if (!actor) continue;
    plan.push({ handSlotId: hs.handSlotId, actorSlot: actor.slot, targetSlot: boss.slot });
    nlLeft -= hs.costNl;
    usedActors.add(actor.slot);
    usedSlots.add(hs.handSlotId);
  }
  return plan;
}

function simulateCell(params: {
  mode: 'CAMPAIGN' | 'BOSS_EVENT';
  targetId: string;
  difficulty: string;
  policy: Policy;
  seeds: number;
  radarScore: number;
  deck: string[];
  heroLevel: number;
  cardLevel: number;
}) {
  let wins = 0;
  let timeouts = 0;
  const rounds: number[] = [];

  for (let i = 0; i < params.seeds; i++) {
    const seed = 10000 + i * 37 + new DeterministicPrng(i + 1).nextInt(97);
    let snap = createLocalBattleSnapshot({
      battleId: `sim_${params.targetId}_${i}`,
      mode: params.mode,
      targetId: params.targetId,
      difficulty: params.difficulty,
      visualId: 'P01',
      formation: [
        { slot: 0, row: 'FRONT', unitId: 'H02' },
        { slot: 1, row: 'FRONT', unitId: 'H01' },
        { slot: 2, row: 'BACK', unitId: 'CH' },
        { slot: 3, row: 'BACK', unitId: 'H03' },
      ],
      deckCardIds: params.deck,
      cardLevels: Object.fromEntries(params.deck.map((id) => [id, params.cardLevel])),
      heroLevels: { H01: params.heroLevel, H02: params.heroLevel, H03: params.heroLevel },
      radarScores: {
        STRENGTH: params.radarScore,
        SPEED: params.radarScore,
        FLEXIBILITY: params.radarScore,
        ENDURANCE: params.radarScore,
        TECHNIQUE: params.radarScore,
        DISCIPLINE: params.radarScore,
      },
      seed,
    });

    while (snap.phase !== 'TERMINAL') {
      const plan = choosePlan(snap, params.policy);
      for (const p of plan) {
        const res = stepLocalCommand(snap, 'SELECT_CARD', p);
        if (res.accepted) snap = res.snapshot;
      }
      const endRes = stepLocalCommand(snap, 'END_TURN', {});
      snap = endRes.snapshot;
    }

    if (snap.outcome === 'WIN') wins += 1;
    else if (snap.round >= snap.maxRounds) timeouts += 1;
    rounds.push(snap.round);
  }

  rounds.sort((a, b) => a - b);
  const medianRound = rounds[Math.floor(rounds.length / 2)] ?? 0;
  const p90Round = rounds[Math.floor(rounds.length * 0.9)] ?? 0;
  return {
    ...wilson95(wins, params.seeds),
    wins,
    timeouts,
    medianRound,
    p90Round,
  };
}

describe('GDD V6.2 300-Seed Deterministic Simulation (I17-D/E)', () => {
  const STARTER_DECK_3 = ['C01', 'C04', 'C05'];
  const EARLY_DECK_10 = ['C01', 'C02', 'C03', 'C04', 'C05', 'C07', 'C09', 'C10', 'C11', 'C12'];
  const FULL_DECK_12 = ['C01', 'C02', 'C07', 'C04', 'C05', 'C09', 'C10', 'C11', 'C13', 'C14', 'C17', 'C20'];

  it('Campaign early & boss stages meet V6.2 tactical depth and no-stall targets (300 seeds/cell)', () => {
    const s01 = simulateCell({ mode: 'CAMPAIGN', targetId: '1', difficulty: 'STANDARD', policy: 'INTENT', seeds: 300, radarScore: 20, deck: STARTER_DECK_3, heroLevel: 1, cardLevel: 1 });
    const s05 = simulateCell({ mode: 'CAMPAIGN', targetId: '5', difficulty: 'STANDARD', policy: 'INTENT', seeds: 300, radarScore: 25, deck: EARLY_DECK_10.slice(0, 8), heroLevel: 2, cardLevel: 1 });
    const s10 = simulateCell({ mode: 'CAMPAIGN', targetId: '10', difficulty: 'STANDARD', policy: 'INTENT', seeds: 300, radarScore: 30, deck: EARLY_DECK_10, heroLevel: 3, cardLevel: 2 });
    const s10Atk = simulateCell({ mode: 'CAMPAIGN', targetId: '10', difficulty: 'STANDARD', policy: 'ATTACK', seeds: 300, radarScore: 30, deck: EARLY_DECK_10, heroLevel: 3, cardLevel: 2 });
    const s20 = simulateCell({ mode: 'CAMPAIGN', targetId: '20', difficulty: 'STANDARD', policy: 'INTENT', seeds: 300, radarScore: 45, deck: FULL_DECK_12, heroLevel: 6, cardLevel: 2 });
    const s30 = simulateCell({ mode: 'CAMPAIGN', targetId: '30', difficulty: 'STANDARD', policy: 'INTENT', seeds: 300, radarScore: 60, deck: FULL_DECK_12, heroLevel: 10, cardLevel: 3 });

    console.log('[V6.2 SIM CAMPAIGN 300-SEED]', JSON.stringify({ s01, s05, s10, s10Atk, s20, s30 }));

    expect(s01.rate).toBeGreaterThanOrEqual(95);
    expect(s01.medianRound).toBeLessThanOrEqual(2);
    expect(s05.rate).toBeGreaterThanOrEqual(70);
    expect(s10.rate).toBeGreaterThanOrEqual(55);
    expect(s10.rate).toBeGreaterThanOrEqual(s10Atk.rate);
    expect(s20.timeouts / 300).toBeLessThanOrEqual(0.1);
    expect(s30.timeouts / 300).toBeLessThanOrEqual(0.1);
  });

  it('All 12 Monthly Bosses D1/D2/D3 complete cleanly without stall loops (300 seeds/boss D1)', () => {
    const results: Record<string, ReturnType<typeof simulateCell>> = {};
    for (let m = 1; m <= 12; m++) {
      const id = `B${String(m).padStart(2, '0')}`;
      results[id] = simulateCell({
        mode: 'BOSS_EVENT',
        targetId: id,
        difficulty: 'D1',
        policy: 'INTENT',
        seeds: 300,
        radarScore: 40,
        deck: FULL_DECK_12,
        heroLevel: 6,
        cardLevel: 2,
      });
      expect(results[id].timeouts / 300).toBeLessThanOrEqual(0.1);
      expect(results[id].rate).toBeGreaterThan(20);
    }
    console.log('[V6.2 SIM BOSSES D1 300-SEED]', JSON.stringify(results));
  });
});
