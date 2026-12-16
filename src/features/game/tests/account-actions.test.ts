import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from '../state/useGameStore';

const original = useGameStore.getState();
beforeEach(() => {
  useGameStore.setState(original);
  useGameStore.setState({
    profile: { ...original.profile, accountXp: 700, accountLevel: 5, highestStageCleared: 8, tutorialCompleted: true },
    wallet: { goldG: 9321, attendanceJ: 45, cardFragments: 88 },
    ownedCards: { C01: { level: 7 }, C02: { level: 4 } },
    stageStars: { 1: 3, 8: 2 }, rewardClaimIds: ['earned-reward'],
    guide: { ...original.guide, coreState: 'DONE', coreStepId: 'F62.13',
      journeyModules: { ...original.guide.journeyModules, J02: 'DONE' } },
    gameplayUsedSec: 600, screenUsedSec: 1000,
    policy: { ...original.policy, dailyGameplayLimitSec: 900 },
    screen: 'U43_SETTINGS',
  });
});
afterEach(() => useGameStore.setState(original));

describe('game account actions', () => {
  it('replays from the very first step with starter progress and an independent backup', () => {
    const before = useGameStore.getState();
    before.restartTutorial();
    const replay = useGameStore.getState();
    expect(replay.screen).toBe('U01_WELCOME');
    expect(replay.guide.coreStepId).toBe('F62.01');
    expect(replay.profile.highestStageCleared).toBe(0);
    expect(replay.stageStars).toEqual({});
    expect(replay.wallet.goldG).toBe(500);
    expect(replay.tutorialReplayBackup?.wallet).toEqual(before.wallet);
    expect(replay.tutorialReplayBackup?.wallet).not.toBe(before.wallet);
  });

  it.each(['completeTutorial', 'skipCoreTutorial', 'deferCoreTutorial', 'exitTutorialReplay'] as const)(
    '%s restores real progress without retaining practice rewards', action => {
      const before = useGameStore.getState();
      before.restartTutorial();
      useGameStore.setState({ wallet: { goldG: 99999, attendanceJ: 99, cardFragments: 99 } });
      useGameStore.getState()[action]();
      const restored = useGameStore.getState();
      expect(restored.wallet).toEqual(before.wallet);
      expect(restored.ownedCards).toEqual(before.ownedCards);
      expect(restored.profile).toEqual(before.profile);
      expect(restored.stageStars).toEqual(before.stageStars);
      expect(restored.rewardClaimIds).toEqual(before.rewardClaimIds);
      expect(restored.guide).toEqual(before.guide);
      expect(restored.tutorialReplayBackup).toBeNull();
      expect(restored.screen).toBe('U04_HUB');
    },
  );

  it('finishing the final quick setup automatically restores the original save', () => {
    const before = useGameStore.getState();
    before.restartTutorial();
    const replay = useGameStore.getState();
    useGameStore.setState({
      profile: { ...replay.profile, highestStageCleared: 1 },
      ownedCards: { ...replay.ownedCards, C02: { level: 1 } },
      guide: { ...replay.guide, coreStepId: 'F62.12' },
    });
    expect(useGameStore.getState().saveDeck(1, ['C01', 'C02', 'C04', 'C05'])).toBe(true);
    expect(useGameStore.getState().wallet).toEqual(before.wallet);
    expect(useGameStore.getState().tutorialReplayBackup).toBeNull();
  });

  it('repeated restart requests cannot overwrite the real save with practice progress', () => {
    useGameStore.getState().restartTutorial();
    const backup = useGameStore.getState().tutorialReplayBackup;
    useGameStore.getState().restartTutorial();
    expect(useGameStore.getState().tutorialReplayBackup).toBe(backup);
  });

  it('full reset removes progress and replay backups but preserves parental limits and usage', () => {
    const before = useGameStore.getState();
    before.restartTutorial();
    useGameStore.getState().resetGameProgress();
    const fresh = useGameStore.getState();
    expect(fresh.profile.accountXp).toBe(0);
    expect(fresh.profile.tutorialCompleted).toBe(false);
    expect(fresh.ownedCards).toEqual({ C01: { level: 1 }, C04: { level: 1 }, C05: { level: 1 } });
    expect(fresh.stageStars).toEqual({});
    expect(fresh.rewardClaimIds).toEqual([]);
    expect(fresh.wallet).toEqual({ goldG: 500, attendanceJ: 0, cardFragments: 2 });
    expect(fresh.guide.coreStepId).toBe('F62.01');
    expect(fresh.screen).toBe('U01_WELCOME');
    expect(fresh.tutorialReplayBackup).toBeNull();
    expect(fresh.policy).toEqual(before.policy);
    expect(fresh.gameplayUsedSec).toBe(600);
    expect(fresh.screenUsedSec).toBe(1000);
    expect(fresh.authoritativeBattle).toBeNull();
    expect(fresh.navHistory).toEqual([]);
  });
});
