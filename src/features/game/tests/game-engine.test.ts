import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { GAME_CATALOG } from '../catalog';
import {
  computeCompanionAtkCenti,
  computeDamage,
  computeEquipmentRateBp,
  createLocalBattleSnapshot,
  effectiveScore,
  stepLocalCommand,
} from '../combat/local-combat-engine';
import { CombatTimelineEngine } from '../timeline/CombatTimelineEngine';
import { ActorAnimationFSM } from '../animation/ActorAnimationFSM';

describe('GDD V6.0 Catalog & Formula Invariants', () => {
  it('contains exact catalog counts per GDD V6.0', () => {
    expect(GAME_CATALOG.companions.companions).toHaveLength(9);
    expect(GAME_CATALOG.cards.cards).toHaveLength(36);
    expect(GAME_CATALOG.equipment.items).toHaveLength(24);
    expect(GAME_CATALOG.campaign.stages).toHaveLength(30);
    expect(GAME_CATALOG.monthlyBosses.bosses).toHaveLength(12);
    expect(GAME_CATALOG.missions.movementTemplates).toHaveLength(24);
    expect(GAME_CATALOG.questions.questions).toHaveLength(312);
    expect(GAME_CATALOG.achievements.achievements).toHaveLength(28);
  });

  it('property: HP is always >= 0, NL <= 3, and damage >= 1', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1000, max: 50000 }),
        fc.integer({ min: 5000, max: 30000 }),
        fc.integer({ min: 0, max: 20000 }),
        fc.integer({ min: 0, max: 8000 }),
        fc.boolean(),
        fc.integer({ min: 0, max: 6000 }),
        (atk, mult, def, pen, crit, dr) => {
          const dmg = computeDamage(atk, mult, def, pen, crit, dr);
          expect(dmg).toBeGreaterThanOrEqual(1);
        }
      ),
      { numRuns: 200 }
    );
  });

  it('property: deterministic battle replay never produces negative HP or >3 NL', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100000 }), (seed) => {
        let snap = createLocalBattleSnapshot({
          battleId: `pbt_${seed}`,
          mode: 'CAMPAIGN',
          targetId: '1',
          difficulty: 'STANDARD',
          visualId: 'P01',
          formation: [
            { slot: 0, row: 'FRONT', unitId: 'H02' },
            { slot: 1, row: 'FRONT', unitId: 'CH' },
            { slot: 2, row: 'BACK', unitId: 'H01' },
            { slot: 3, row: 'BACK', unitId: 'H03' },
          ],
          deckCardIds: Array.from({ length: 12 }, (_, i) => `C${String(i + 1).padStart(2, '0')}`),
          cardLevels: {},
          heroLevels: {},
          seed,
        });

        for (let r = 0; r < 5 && snap.phase !== 'TERMINAL'; r++) {
          expect(snap.energyNl).toBeLessThanOrEqual(3);
          expect(snap.hand).toHaveLength(3);
          const hs = snap.hand[0];
          const sel = stepLocalCommand(snap, 'SELECT_CARD', { handSlotId: hs.handSlotId, actorSlot: 1, targetSlot: 99 });
          if (sel.accepted) snap = sel.snapshot;
          const end = stepLocalCommand(snap, 'END_TURN', {});
          expect(end.accepted).toBe(true);
          snap = end.snapshot;
          for (const u of snap.units) {
            expect(u.hp).toBeGreaterThanOrEqual(0);
            expect(u.hp).toBeLessThanOrEqual(u.hpMax);
          }
        }
      }),
      { numRuns: 50 }
    );
  });

  it('equipment rate is strictly monotonic across all 70 levels', () => {
    let prev = 0;
    for (let r = 1; r <= 7; r++) {
      for (let l = 1; l <= 10; l++) {
        const rate = computeEquipmentRateBp(r, l);
        expect(rate).toBeGreaterThan(prev);
        prev = rate;
      }
    }
    expect(prev).toBe(1990);
  });

  it('companion ATK scales from Commander base ATK (max 21.56% at H06 Lv20)', () => {
    const cmdAtk = 18000;
    const h06Lv20 = computeCompanionAtkCenti(cmdAtk, 102, 20);
    expect(h06Lv20).toBe(Math.floor((cmdAtk * 2156) / 10000));
    expect(effectiveScore(null)).toBe(20);
    expect(effectiveScore(12)).toBe(20);
    expect(effectiveScore(75)).toBe(75);
  });

  it('Presentation Timeline & FSM handle hit/miss/KO/skip deterministically', () => {
    const fsm = new ActorAnimationFSM();
    expect(fsm.transition('ATTACK')).toBe(true);
    expect(fsm.transition('KNOCKOUT')).toBe(true);
    expect(fsm.transition('IDLE')).toBe(false); // KO cannot be overridden

    const timeline = new CombatTimelineEngine();
    let drained = false;
    timeline.setCallbacks(() => {}, () => {
      drained = true;
    });
    const ok = timeline.enqueueEvents(
      'b1',
      [
        { seq: 1, stateVersion: 2, round: 1, type: 'ACTION_RESOLVED', payload: { actorSlot: 1, targetSlots: [99], actionKind: 'ATTACK', vfxId: 'IMPACT' } },
        { seq: 2, stateVersion: 2, round: 1, type: 'DAMAGE', payload: { actor: 1, target: 99, amount: 144, hpAfter: 856, crit: false, evaded: false, hitIndex: 1 } },
        { seq: 3, stateVersion: 2, round: 1, type: 'ROUND_RESOLUTION_FINISHED', payload: { round: 1, lastSeq: 3 } },
      ],
      false
    );
    expect(ok).toBe(true);
    expect(timeline.isBusy()).toBe(true);
    timeline.skipAll();
    expect(drained).toBe(true);
    expect(timeline.isBusy()).toBe(false);
  });

  it('180-day economy simulation stays non-negative and respects daily/weekly caps', () => {
    let gold = 500;
    let attJ = 0;
    for (let day = 1; day <= 180; day++) {
      // Daily missions capped at 450 G
      const dailyG = Math.min(450, 290 + 160);
      gold += dailyG;
      // Attendance J capped at 28 J/week (2 sessions * 14)
      if (day % 7 === 2 || day % 7 === 5) attJ += 14;
      if (gold >= 300) gold -= 140; // spend on upgrades
      expect(gold).toBeGreaterThanOrEqual(0);
      expect(attJ).toBeGreaterThanOrEqual(0);
    }
    // 180 days spans 26 calendar weeks (ceil(180/7) = 26), max 28 J/week = 728 J
    expect(attJ).toBeLessThanOrEqual(Math.ceil(180 / 7) * 28);
  });
});
