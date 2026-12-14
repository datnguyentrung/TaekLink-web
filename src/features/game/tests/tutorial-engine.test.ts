import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gameAudio } from '../audio/GameAudioDirector';
import { useGameStore } from '../state/useGameStore';
import { getTutorialPlan, newTutorialCheckpoint, tutorialAllows } from '../guide/TutorialEngine';
const original = useGameStore.getState();
const current = () => useGameStore.getState();
beforeEach(() => { useGameStore.setState(original); current().resetGameProgress(); });
afterEach(() => { useGameStore.setState(original); vi.restoreAllMocks(); });
function formation() { current().acceptWelcomeNoCamera(); current().revealStarterGift(); current().openStarterGift(); }
function deck() {
  formation(); current().openTutorialFormationSlot(0); current().placeTutorialHero(0,'H02');
  current().openTutorialFormationSlot(1); current().placeTutorialHero(1,'H01');
  current().saveFormation(current().guide.checkpoint!.formationDraft!);
}
function battle() {
  deck(); for(const id of ['C05','C01','C04']) current().editTutorialDeck(id);
  current().saveDeck(1,current().guide.checkpoint!.deckDraft!);
  expect(current().startBattle('CAMPAIGN','1')).toBe(true);
}
describe('FTUE V6.2 domain and checkpoint invariants', () => {
  it('presents bootstrap without granting more resources or accepting an early continue', () => {
    const cues = vi.spyOn(gameAudio,'playCue').mockImplementation(() => {});
    const before = current().wallet; current().acceptWelcomeNoCamera(); current().openStarterGift();
    expect(current().guide.coreStepId).toBe('F62.02');
    for(let i=0;i<5;i++) current().revealStarterGift();
    current().openStarterGift(); current().openStarterGift();
    expect(current().wallet).toEqual(before);expect(current().guide.coreStepId).toBe('F62.03');
    expect(cues.mock.calls.filter(([cue])=>cue==='CHEST_OPEN')).toHaveLength(1);
  });
  it('blocks wrong hero, wrong slot, early save and navigation; advances only from verified draft', () => {
    formation(); current().navigate('U12_COMMANDER'); expect(current().screen).toBe('U14_FORMATION');
    expect(current().saveFormation(current().formation)).toBe(false);
    expect(current().openTutorialFormationSlot(1)).toBe(false);
    expect(current().openTutorialFormationSlot(0)).toBe(true);
    expect(current().placeTutorialHero(0,'H01')).toBe(false);
    expect(current().placeTutorialHero(0,'H02')).toBe(true);
    expect(current().guide.coreStepId).toBe('F62.04');
    expect(current().formation).toHaveLength(1);
    expect(current().guide.checkpoint?.formationDraft?.some(f=>f.unitId==='H02'&&f.slot===0)).toBe(true);
    expect(current().saveFormation([{slot:2,unitId:'CH',row:'BACK'}])).toBe(false);
    current().openTutorialFormationSlot(1); current().placeTutorialHero(1,'H01');
    expect(current().guide.coreStepId).toBe('F62.05');
    expect(current().saveFormation(current().guide.checkpoint!.formationDraft!)).toBe(true);
    expect(current().guide.coreStepId).toBe('F62.06');
  });
  it('accepts any starter selection order and returns to choosing if a card is removed', () => {
    deck(); current().editTutorialDeck('C02');expect(current().guide.checkpoint?.deckDraft).toBeNull();
    for(const id of ['C05','C01','C04'])current().editTutorialDeck(id);
    expect(current().guide.coreStepId).toBe('F62.07');
    current().editTutorialDeck('C04');expect(current().guide.coreStepId).toBe('F62.06');
    expect(current().saveDeck(1,['C01','C04','C05'])).toBe(false);
    current().editTutorialDeck('C04');expect(current().saveDeck(1,current().guide.checkpoint!.deckDraft!)).toBe(true);
    expect(current().screen).toBe('U27_BATTLE_PREP');
  });
  it('charges one real S01 entry and requires C01 assigned to the commander before END_TURN', () => {
    battle(); const snap=current().authoritativeBattle!;
    expect(current().stamina).toBe(90);expect(current().startBattle('CAMPAIGN','1')).toBe(false);expect(current().stamina).toBe(90);
    current().selectHandSlot(snap.hand.find(h=>h.cardId==='C05')!.handSlotId);expect(current().selectedHandSlotId).toBeNull();
    current().lockTurn();expect(current().guide.checkpoint?.firstTurnCompleted).toBe(false);
    current().selectHandSlot(snap.hand.find(h=>h.cardId==='C01')!.handSlotId);
    current().assignCardToActor(0,99);expect(current().authoritativeBattle?.plan).toHaveLength(0);
    current().assignCardToActor(2,99);expect(current().guide.coreStepId).toBe('F62.10');
    expect(current().authoritativeBattle?.plan).toMatchObject([{cardId:'C01',actorSlot:2}]);
    current().unassignCard(snap.hand.find(h=>h.cardId==='C01')!.handSlotId);expect(current().authoritativeBattle?.plan).toHaveLength(1);
    current().lockTurn();expect(current().guide.checkpoint?.firstTurnCompleted).toBe(true);expect(getTutorialPlan(current())).toBeNull();
  });
  it('settles S01 once and reward presentation cannot grant again', () => {
    battle();const snap=structuredClone(current().authoritativeBattle!);snap.phase='TERMINAL';snap.outcome='WIN';snap.stars=3;
    useGameStore.setState({authoritativeBattle:snap,guide:{...current().guide,coreStepId:'F62.10'}});
    current().finishPresentationDrain();const paid=current().wallet;
    expect(paid.goldG).toBe(660);expect(current().profile.accountXp).toBe(10);expect(current().ownedCards.C02).toEqual({level:1});
    expect(current().ownedHeroes.H03).toEqual({level:1});expect(current().guide.coreStepId).toBe('F62.11');
    current().finishPresentationDrain();current().acknowledgeTutorialReward();current().acknowledgeTutorialReward();
    expect(current().wallet).toEqual(paid);expect(current().guide.coreStepId).toBe('F62.12');
    expect(current().saveDeck(1,['C01','C04','C05'])).toBe(false);
    current().addTutorialRewardCard();current().addTutorialRewardCard();
    expect(current().guide.checkpoint?.deckDraft).toHaveLength(4);
    expect(current().saveDeck(1,current().guide.checkpoint!.deckDraft!)).toBe(true);expect(current().guide.coreState).toBe('DONE');
    expect(current().formation.some(f=>f.unitId==='H03')).toBe(false);expect(current().wallet).toEqual(paid);
  });
  it('can pause and resume a picker without losing its persisted draft', () => {
    formation();current().openTutorialFormationSlot(0);current().placeTutorialHero(0,'H02');current().openTutorialFormationSlot(1);
    current().deferCoreTutorial();expect(current().guide.coreState).toBe('PAUSED');current().resumeCoreTutorial();
    expect(current().guide.checkpoint?.pickerSlot).toBeNull();expect(current().guide.coreStepId).toBe('F62.04');
  });
  it('leaves the first battle playable when the tutorial is skipped, without auto winning', () => {
    battle();current().skipCoreTutorial();expect(current().screen).toBe('U28_BATTLE');expect(current().guide.coreState).toBe('SKIPPED');
    expect(current().lastBattleReceipt).toBeNull();expect(current().stamina).toBe(90);
  });
  it('pauses the overlay with the battle and resumes or abandons without trapping the guide', () => {
    battle(); current().pauseBattle();expect(getTutorialPlan(current())).toBeNull();
    current().resumeBattle();expect(getTutorialPlan(current())?.targets).toEqual(['battle.hand.C01']);
    current().abandonBattle();expect(current().guide.coreState).toBe('PAUSED');expect(current().guide.coreStepId).toBe('F62.08');
    expect(current().stamina).toBe(90);current().resumeCoreTutorial();expect(current().screen).toBe('U27_BATTLE_PREP');
  });
  it('ignores tutorial-only draft helpers after the player has left the core', () => {
    current().skipCoreTutorial();const before=current().guide;
    expect(current().openTutorialFormationSlot(0)).toBe(false);
    expect(current().placeTutorialHero(0,'H02')).toBe(false);current().editTutorialDeck('C01');
    expect(current().guide).toBe(before);
  });
  it('has a recoverable policy independent of missing DOM targets', () => {
    const ctx={...current(),guide:{...current().guide,coreStepId:'F62.03',checkpoint:newTutorialCheckpoint()}};
    expect(getTutorialPlan(ctx)?.targets).toEqual(['formation.slot0']);
    expect(tutorialAllows(ctx,'formation.save')).toBe(false);
  });
});
