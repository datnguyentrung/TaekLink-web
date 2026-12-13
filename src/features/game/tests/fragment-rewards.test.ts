import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLocalBattleSnapshot } from '../combat/local-combat-engine';
import { creditFragments, currentWeeklyChallenge, rewardPeriods, towerProgress, victoryFragmentRewards } from '../state/fragment-rewards';
import { useGameStore } from '../state/useGameStore';

const initial = useGameStore.getState();
const now = new Date('2026-12-13T18:00:00Z'); // Monday in Vietnam
function win(mode: 'CAMPAIGN' | 'BOSS_EVENT' | 'TOWER' | 'WEEKLY', target = '5', difficulty = 'STANDARD') {
  const battle = createLocalBattleSnapshot({ battleId: 'reward-test', mode, targetId: mode === 'BOSS_EVENT' ? 'B12' : target,
    difficulty, visualId: 'P01', formation: [{ slot: 1, row: 'FRONT', unitId: 'CH' }],
    deckCardIds: Object.keys(initial.ownedCards), cardLevels: {}, heroLevels: {}, seed: 1 });
  battle.phase = 'TERMINAL'; battle.outcome = 'WIN'; battle.stars = 3;
  return battle;
}
beforeEach(() => useGameStore.setState({ ...initial, rewardClaimIds: [], winningCardIds: [], stageStars: {},
  unlockedAchievements: [], inboxItems: [], wallet: { goldG: 500, attendanceJ: 0, cardFragments: 0 },
  activeBattleTarget: '5', activeBattleRewardPeriods: rewardPeriods(now) }));
afterEach(() => useGameStore.setState(initial));

describe('GDD V6 fragment entitlements', () => {
  it('old daily progress cannot be claimed again after midnight and the next day has a fresh entitlement', () => {
    useGameStore.setState({ missionDay: '2000-01-01', dailyPoints: 100, claimedMilestones: [100] });
    expect(useGameStore.getState().claimMilestone(100)).toBe(false);
    expect(useGameStore.getState().dailyPoints).toBe(10);
    expect(useGameStore.getState().claimedMilestones).toEqual([]);
    useGameStore.setState({ dailyPoints: 100 });
    expect(useGameStore.getState().claimMilestone(100)).toBe(true);
    expect(useGameStore.getState().claimMilestone(100)).toBe(false);
    expect(useGameStore.getState().wallet.cardFragments).toBe(2);
  });
  it('resets weeks on Monday and months at midnight Vietnam time', () => {
    expect(rewardPeriods(new Date('2026-12-13T16:59:59Z')).week).toBe('2026-12-07');
    expect(rewardPeriods(now).week).toBe('2026-12-14');
    expect(rewardPeriods(new Date('2026-12-31T17:00:00Z')).month).toBe('2027-01');
  });
  it('credits the 15-star milestone once even when replaying or calling settlement again', () => {
    useGameStore.setState({ stageStars: { 1: 3, 2: 3, 3: 3, 4: 3 }, authoritativeBattle: win('CAMPAIGN'), settledBattleId: null });
    useGameStore.getState().finishPresentationDrain();
    expect(useGameStore.getState().wallet.cardFragments).toBe(2);
    expect(useGameStore.getState().lastBattleReceipt?.gainFragments).toBe(2);
    useGameStore.getState().finishPresentationDrain();
    expect(useGameStore.getState().wallet.cardFragments).toBe(2);
    const next = victoryFragmentRewards(useGameStore.getState(), win('CAMPAIGN'), now);
    expect(next.fragments).toBe(0);
  });
  it('credits all crossed star milestones, including 90 stars', () => {
    useGameStore.setState({ activeBattleTarget: '30', stageStars: Object.fromEntries(Array.from({ length: 29 }, (_, i) => [i + 1, 3])) });
    const reward = victoryFragmentRewards(useGameStore.getState(), win('CAMPAIGN', '30'), now);
    expect(reward.fragments).toBe(20);
    expect(reward.gold).toBe(1000);
    expect(reward.cards).toEqual(['C25']);
  });
  it('friendly first clear grants the card, not standard stars; an owned reward card becomes 10 fragments', () => {
    useGameStore.setState({ activeBattleTarget: '10', ownedCards: { ...initial.ownedCards, C13: { level: 2 } } });
    const reward = victoryFragmentRewards(useGameStore.getState(), win('CAMPAIGN', '10', 'FRIENDLY'), now);
    expect(reward.fragments).toBe(10);
    expect(reward.ownedCards.C13.level).toBe(2);
    expect(reward.stageStars).toEqual({});
    useGameStore.setState({ stageStars: { 10: 0 } });
    expect(victoryFragmentRewards(useGameStore.getState(), win('CAMPAIGN', '10'), now).fragments).toBe(0);
  });
  it.each([['D1', 300, 5], ['D2', 500, 10], ['D3', 800, 15]] as const)('Boss %s pays once per month and difficulty', (difficulty, gold, fragments) => {
    useGameStore.setState({ activeBattleTarget: 'B12' });
    const reward = victoryFragmentRewards(useGameStore.getState(), win('BOSS_EVENT', 'B12', difficulty), now);
    expect([reward.gold, reward.fragments]).toEqual([gold, fragments]);
    useGameStore.setState({ rewardClaimIds: reward.rewardClaimIds });
    expect(victoryFragmentRewards(useGameStore.getState(), win('BOSS_EVENT', 'B12', difficulty), now).fragments).toBe(0);
    useGameStore.setState({ activeBattleRewardPeriods: rewardPeriods(new Date('2027-12-14T00:00:00Z')) });
    expect(victoryFragmentRewards(useGameStore.getState(), win('BOSS_EVENT', 'B12', difficulty), now).fragments).toBe(fragments);
  });
  it('weekly reward is shared across rules and reopens next week', () => {
    const reward = victoryFragmentRewards(useGameStore.getState(), win('WEEKLY', 'W1'), now);
    expect([reward.gold, reward.fragments]).toEqual([150, 3]);
    useGameStore.setState({ rewardClaimIds: reward.rewardClaimIds });
    expect(victoryFragmentRewards(useGameStore.getState(), win('WEEKLY', 'W2'), now).fragments).toBe(0);
    useGameStore.setState({ activeBattleRewardPeriods: rewardPeriods(new Date('2026-12-21T00:00:00Z')) });
    expect(victoryFragmentRewards(useGameStore.getState(), win('WEEKLY', 'W1'), now).fragments).toBe(3);
  });
  it('tower gives 5/10 fragments monthly, A23 only once, and progress resets with the month', () => {
    useGameStore.setState({ activeBattleTarget: '5' });
    const reward = victoryFragmentRewards(useGameStore.getState(), win('TOWER'), now);
    expect(reward.fragments).toBe(10); // floor 5 + lifetime A23
    useGameStore.setState({ rewardClaimIds: reward.rewardClaimIds, unlockedAchievements: reward.unlockedAchievements, activeBattleTarget: '10' });
    expect(victoryFragmentRewards(useGameStore.getState(), win('TOWER', '10'), now).fragments).toBe(10);
    const claims = [1, 2, 3, 4, 5].map((n) => `tower:2026-12:${n}`);
    expect(towerProgress(claims, now)).toBe(5);
    expect(towerProgress(claims, new Date('2027-01-01T00:00:00Z'))).toBe(0);
  });
  it('ownership achievements can be claimed only when eligible and only once', () => {
    useGameStore.getState().claimFragmentAchievement('A11');
    expect(useGameStore.getState().wallet.cardFragments).toBe(0);
    useGameStore.setState({ ownedCards: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`C${String(i + 1).padStart(2, '0')}`, { level: 1 }])) });
    for (const id of ['A11', 'A12', 'A11', 'A12']) useGameStore.getState().claimFragmentAchievement(id);
    expect(useGameStore.getState().wallet.cardFragments).toBe(30);
  });
  it('sends overflow to inbox and claims only available space without duplicate credit', () => {
    useGameStore.setState({ wallet: { ...initial.wallet, cardFragments: 998 } });
    useGameStore.setState(creditFragments(useGameStore.getState(), 5, 'test'));
    expect(useGameStore.getState().wallet.cardFragments).toBe(999);
    expect(useGameStore.getState().inboxItems[0].quantity).toBe(4);
    useGameStore.setState({ wallet: { ...initial.wallet, cardFragments: 990 } });
    useGameStore.getState().claimInboxItem('fragment-overflow:test');
    useGameStore.getState().claimInboxItem('fragment-overflow:test');
    expect(useGameStore.getState().wallet.cardFragments).toBe(994);
  });
  it('uses the catalog tower stats and an already-cleared suggested weekly stage', () => {
    const tower = win('TOWER');
    expect(tower.units.find((u) => !u.isPlayer)?.hpMax).toBe(4700);
    const rule = currentWeeklyChallenge(now);
    expect(rule.suggestedStages.length).toBe(3);
    useGameStore.setState({ profile: { ...initial.profile, highestStageCleared: 0 } });
    expect(useGameStore.getState().startBattle('TOWER', '1')).toBe(false);
    expect(useGameStore.getState().startBattle('WEEKLY', rule.id)).toBe(false);
    expect(useGameStore.getState().startBattle('BOSS_EVENT', 'B12', 'D1')).toBe(false);
  });
  it.each([
    ['BOSS_EVENT', 'B12', 'D1', 5],
    ['TOWER', '5', 'STANDARD', 10],
    ['WEEKLY', 'W1', 'STANDARD', 3],
  ] as const)('settles %s into wallet and receipt atomically without replay credit', (mode, target, difficulty, fragments) => {
    useGameStore.setState({ activeBattleTarget: target, authoritativeBattle: win(mode, target, difficulty), settledBattleId: null });
    useGameStore.getState().finishPresentationDrain();
    expect(useGameStore.getState().wallet.cardFragments).toBe(fragments);
    expect(useGameStore.getState().lastBattleReceipt?.gainFragments).toBe(fragments);
    useGameStore.getState().finishPresentationDrain();
    expect(useGameStore.getState().wallet.cardFragments).toBe(fragments);
  });
  it('chest buying respects period limits and rejects overflow before spending', () => {
    useGameStore.setState({ profile: { ...initial.profile, highestStageCleared: 3 }, wallet: { goldG: 10000, attendanceJ: 100, cardFragments: 0 } });
    expect(useGameStore.getState().buyShopSku('S01')).toBe(true);
    expect(useGameStore.getState().buyShopSku('S01', true)).toBe(false);
    expect(useGameStore.getState().wallet.cardFragments).toBe(10);
    useGameStore.setState({ wallet: { goldG: 9000, attendanceJ: 100, cardFragments: 990 } });
    expect(useGameStore.getState().buyShopSku('S02')).toBe(false);
    expect(useGameStore.getState().wallet.goldG).toBe(9000);
  });
});
