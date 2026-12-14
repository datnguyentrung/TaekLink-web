import { CARDS_BY_ID } from '../catalog';
import type { BattleSnapshot, CoDrawEventInfo, HandSlot } from '../contracts/game.types';

/**
 * GDD V6.2 — Appendix I07: Hand Draw & Counter Opportunity (CO) Director.
 * Keeps C07 base draw (3 NL, 3 slots, cooldowns, guaranteed T, anti-repeat)
 * and injects an eligible Counter Opportunity card from the player's active deck
 * when the current encounter intent declares counterTags.
 */

export const CO_PRIORITY_BY_TAG: Record<string, readonly string[]> = {
  DEFEND_SINGLE: ['C04', 'C11', 'C08', 'C15', 'C17', 'C20', 'C30', 'C26', 'C34', 'C05', 'C10'],
  DEFEND_TEAM: ['C20', 'C17', 'C30', 'C26', 'C34', 'C04', 'C10', 'C21', 'C27', 'C36'],
  HEAL: ['C16', 'C32', 'C05', 'C10', 'C21', 'C27', 'C36'],
  CLEANSE: ['C16', 'C32', 'C05', 'C10', 'C21', 'C27', 'C36'],
  BREAK: ['C24', 'C13', 'C07', 'C14', 'C02', 'C01', 'C03', 'C19', 'C25', 'C31', 'C33'],
  BURST: ['C24', 'C13', 'C07', 'C14', 'C02', 'C01', 'C03', 'C19', 'C25', 'C31', 'C33'],
  TACTICAL: ['C09', 'C12', 'C17', 'C06', 'C18', 'C22', 'C29', 'C35'],
  STUN: ['C23', 'C17', 'C13', 'C07', 'C02', 'C01', 'C03'],
  INTERRUPT: ['C23', 'C17', 'C13', 'C07', 'C02', 'C01', 'C03'],
};

function isCardEligibleForHand(cardId: string, snap: BattleSnapshot): boolean {
  const cat = CARDS_BY_ID.get(cardId);
  if (!cat) return false;
  if (cat.costNl > snap.roundEnergyMax) return false;
  const cmdAlive = snap.units.some((u) => u.isPlayer && u.isCommander && u.alive);
  if (cat.commanderOnly && !cmdAlive) return false;
  // STUN immunity check for C23
  if (cardId === 'C23') {
    const boss = snap.units.find((u) => !u.isPlayer);
    if (boss && snap.round < boss.nextStunnableRound) return false;
  }
  return true;
}

export interface HandDrawOutput {
  hand: HandSlot[];
  coEvent: CoDrawEventInfo | null;
}

export function drawHandWithCo(
  snap: BattleSnapshot,
  nextInt: (bound: number) => number,
  counterTags: readonly string[],
): HandDrawOutput {
  const pool = snap.deckCardIds.filter((cid) => (snap.cooldowns[cid] ?? 0) <= snap.round).sort();
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = nextInt(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const chosen = shuffled.slice(0, Math.min(3, shuffled.length));

  // C07 guarantee: at least 1 'T' card if pool has 'T'
  const hasT = chosen.some((id) => CARDS_BY_ID.get(id)?.category === 'T');
  if (!hasT) {
    const tCard = shuffled.find((id) => CARDS_BY_ID.get(id)?.category === 'T');
    if (tCard && chosen.length > 0) {
      chosen[chosen.length - 1] = tCard;
    }
  }

  // I07 Counter Opportunity (CO)
  let coSlotIndex: number | null = null;
  let coEvent: CoDrawEventInfo | null = null;
  const poolSet = new Set(pool);
  const primaryTag = counterTags[0];

  if (primaryTag && snap.mode !== 'LAB') {
    const candidates = (CO_PRIORITY_BY_TAG[primaryTag] ?? []).filter(
      (id) => poolSet.has(id) && isCardEligibleForHand(id, snap),
    );
    // Fallback to secondary tag only if primary has no eligible candidates in pool
    const secondaryTag = counterTags[1];
    const effectiveTag = candidates.length > 0 ? primaryTag : secondaryTag ?? primaryTag;
    const effectiveCandidates =
      candidates.length > 0
        ? candidates
        : secondaryTag
          ? (CO_PRIORITY_BY_TAG[secondaryTag] ?? []).filter(
              (id) => poolSet.has(id) && isCardEligibleForHand(id, snap),
            )
          : [];

    if (effectiveCandidates.length === 0) {
      coEvent = {
        tag: primaryTag,
        selectedId: null,
        replacedSlot: null,
        reason: 'NO_ELIGIBLE_CANDIDATE',
      };
    } else {
      const alreadyHas = chosen.some((id) => effectiveCandidates.includes(id));
      if (!alreadyHas && chosen.length > 0) {
        const pick = effectiveCandidates.find((id) => !chosen.includes(id));
        if (pick) {
          // Replace last non-T slot; if all are T, replace last T only if another T remains or pick itself is T
          let replaceIdx = -1;
          for (let i = chosen.length - 1; i >= 0; i--) {
            if (CARDS_BY_ID.get(chosen[i])?.category !== 'T') {
              replaceIdx = i;
              break;
            }
          }
          if (replaceIdx === -1) {
            const tCount = chosen.filter((id) => CARDS_BY_ID.get(id)?.category === 'T').length;
            const pickIsT = CARDS_BY_ID.get(pick)?.category === 'T';
            if (tCount > 1 || pickIsT || !pool.some((id) => CARDS_BY_ID.get(id)?.category === 'T')) {
              replaceIdx = chosen.length - 1;
            }
          }
          if (replaceIdx >= 0) {
            chosen[replaceIdx] = pick;
            coSlotIndex = replaceIdx;
            coEvent = {
              tag: effectiveTag,
              selectedId: pick,
              replacedSlot: replaceIdx,
              reason: 'INJECTED',
            };
          }
        }
      } else if (alreadyHas) {
        const idx = chosen.findIndex((id) => effectiveCandidates.includes(id));
        coSlotIndex = idx;
        coEvent = {
          tag: effectiveTag,
          selectedId: chosen[idx],
          replacedSlot: null,
          reason: 'ALREADY_IN_HAND',
        };
      }
    }
  }

  // Anti-repeat: if pool >= 4 and chosen matches previous hand exactly, swap 1 non-CO slot
  if (pool.length >= 4 && snap.previousHandCardIds.length === chosen.length) {
    const prevSet = new Set(snap.previousHandCardIds);
    const sameAsPrev = chosen.every((id) => prevSet.has(id));
    if (sameAsPrev) {
      const alt = shuffled.find((id) => !chosen.includes(id));
      const swapIdx = chosen.findIndex((_, idx) => idx !== coSlotIndex);
      if (alt && swapIdx >= 0) {
        chosen[swapIdx] = alt;
      }
    }
  }

  const hand: HandSlot[] = [0, 1, 2].map((i) => {
    const cid = chosen[i];
    if (cid) {
      const cat = CARDS_BY_ID.get(cid)!;
      return {
        handSlotId: `HS_${snap.round}_${i}`,
        cardId: cid,
        costNl: cat.costNl,
        level: snap.cardLevels[cid] ?? 1,
        fallback: false,
        coTag: i === coSlotIndex ? coEvent?.tag ?? null : null,
      };
    }
    return {
      handSlotId: `HS_${snap.round}_${i}`,
      cardId: `BASIC_SLOT_${i}`,
      costNl: 1,
      level: 1,
      fallback: true,
      coTag: null,
    };
  });

  return { hand, coEvent };
}
