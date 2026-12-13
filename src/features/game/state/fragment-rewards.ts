import { GAME_CATALOG } from '../catalog';
import type { BattleSnapshot } from '../contracts/game.types';
import type { GameStoreState } from './useGameStore';

// Calendar boundaries use the game's Vietnam timezone, including Monday resets.
export function rewardPeriods(now = new Date()) {
  const local = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const day = local.toISOString().slice(0, 10);
  const month = day.slice(0, 7);
  local.setUTCDate(local.getUTCDate() - (local.getUTCDay() + 6) % 7);
  return { day, month, week: local.toISOString().slice(0, 10) };
}

export function currentWeeklyChallenge(now = new Date()) {
  const { week } = rewardPeriods(now);
  const weekIndex = Math.floor((Date.parse(week) - Date.UTC(1970, 0, 5)) / 604800000);
  return GAME_CATALOG.endgame.weeklyChallenges[((weekIndex % 4) + 4) % 4];
}

export function towerProgress(claims: string[], now = new Date()) {
  const { month } = rewardPeriods(now);
  let floor = 0;
  while (claims.includes(`tower:${month}:${floor + 1}`)) floor++;
  return floor;
}

export function eligibleFragmentAchievements(s: Pick<GameStoreState, 'ownedCards' | 'winningCardIds' | 'rewardClaimIds'>) {
  return [
    Object.keys(s.ownedCards).length >= 18 && 'A11',
    Object.keys(s.ownedCards).length >= 30 && 'A12',
    s.winningCardIds.length >= 12 && 'A19',
    s.rewardClaimIds.some((id) => /^tower:[^:]+:5$/.test(id)) && 'A23',
  ].filter((id): id is string => Boolean(id));
}

// GDD V6 Ch.08: fixed rewards, one credit per entitlement, never replay fragments.
export function victoryFragmentRewards(s: GameStoreState, battle: BattleSnapshot, now = new Date()) {
  const claims = [...s.rewardClaimIds];
  const ownedCards = { ...s.ownedCards };
  const achievements = [...s.unlockedAchievements];
  const stageStars = { ...s.stageStars };
  const winningCardIds = Array.from(new Set([...s.winningCardIds, ...battle.usedCardIds]));
  const periods = s.activeBattleRewardPeriods ?? rewardPeriods(now);
  let gold = 0;
  let fragments = 0;
  const cards: string[] = [];
  const grant = (key: string, g: number, f: number) => {
    if (claims.includes(key)) return;
    claims.push(key);
    gold += g;
    fragments += f;
  };
  const target = s.activeBattleTarget;
  if (battle.mode === 'CAMPAIGN') {
    const stage = Number(target ?? s.screenParams.stageNumber);
    if (battle.difficulty === 'STANDARD') stageStars[stage] = Math.max(stageStars[stage] ?? 0, battle.stars);
    const total = Object.values(stageStars).reduce((a, b) => a + b, 0);
    for (const milestone of GAME_CATALOG.campaign.starMilestones) {
      if (total >= milestone.stars) grant(`stars:${milestone.stars}`, milestone.rewardG, milestone.rewardFragments);
    }
    const rewardCard = ({ 10: 'C13', 20: 'C19', 30: 'C25' } as Record<number, string>)[stage];
    // A pre-existing clear is not a new card entitlement after migration.
    if (rewardCard && s.stageStars[stage] === undefined && !claims.includes(`stage-card:${stage}`)) {
      claims.push(`stage-card:${stage}`);
      if (ownedCards[rewardCard]) fragments += 10;
      else { ownedCards[rewardCard] = { level: 1 }; cards.push(rewardCard); }
    }
  } else if (battle.mode === 'BOSS_EVENT') {
    const cfg = GAME_CATALOG.monthlyBosses.difficulties[battle.difficulty as 'D1' | 'D2' | 'D3'];
    if (cfg) grant(`boss:${periods.month}:${target}:${battle.difficulty}`, cfg.rewardG, cfg.rewardFragments);
  } else if (battle.mode === 'TOWER') {
    const cfg = GAME_CATALOG.endgame.tower.floors.find((f) => f.floor === Number(target));
    if (cfg) grant(`tower:${periods.month}:${cfg.floor}`, cfg.rewardG, cfg.rewardFragments);
  } else if (battle.mode === 'WEEKLY') {
    grant(`weekly:${periods.week}`, 150, 3);
  }
  const earned = eligibleFragmentAchievements({ ownedCards, winningCardIds, rewardClaimIds: claims });
  for (const id of earned) {
    const cfg = GAME_CATALOG.achievements.achievements.find((a) => a.id === id)!;
    if (!achievements.includes(id)) { achievements.push(id); grant(`achievement:${id}`, cfg.rewardG, cfg.rewardFragments); }
  }
  return { gold, fragments, cards, rewardClaimIds: claims, ownedCards, unlockedAchievements: achievements, winningCardIds, stageStars };
}

export function creditFragments(s: Pick<GameStoreState, 'wallet' | 'inboxItems'>, amount: number, rewardId: string) {
  const credited = Math.min(amount, Math.max(0, 999 - s.wallet.cardFragments));
  const overflow = amount - credited;
  return {
    wallet: { ...s.wallet, cardFragments: s.wallet.cardFragments + credited },
    inboxItems: overflow > 0
      ? [...s.inboxItems, { id: `fragment-overflow:${rewardId}`, itemId: 'CARD_FRAGMENT', quantity: overflow, claimed: false }]
      : s.inboxItems,
  };
}
