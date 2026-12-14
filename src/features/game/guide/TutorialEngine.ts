import type { BattleSnapshot } from '../contracts/game.types';
import type { CoreTutorialState } from './GuideDirector';

export interface FormationSlot { slot: number; row: 'FRONT' | 'BACK'; unitId: string }
export interface TutorialCheckpoint {
  version: 1;
  formationDraft: FormationSlot[] | null;
  deckDraft: string[] | null;
  pickerSlot: number | null;
  firstTurnCompleted: boolean;
  giftRevealed: boolean;
}
export const newTutorialCheckpoint = (): TutorialCheckpoint => ({
  version: 1, formationDraft: null, deckDraft: null, pickerSlot: null,
  firstTurnCompleted: false, giftRevealed: false,
});
export const STARTER_CARD_IDS = ['C01', 'C04', 'C05'] as const;
export function isStarterDeck(ids: readonly string[]) {
  return ids.length === 3 && STARTER_CARD_IDS.every(id => ids.includes(id));
}
export function isTutorialFormation(slots: readonly FormationSlot[]) {
  return slots.length === 3 && [[0, 'H02', 'FRONT'], [1, 'H01', 'FRONT'], [2, 'CH', 'BACK']]
    .every(([slot, unitId, row]) => slots.some(s => s.slot === slot && s.unitId === unitId && s.row === row));
}
export function formationStep(slots: readonly FormationSlot[]): string {
  if (!slots.some(s => s.slot === 0 && s.unitId === 'H02' && s.row === 'FRONT')) return 'F62.03';
  if (!slots.some(s => s.slot === 1 && s.unitId === 'H01' && s.row === 'FRONT')) return 'F62.04';
  return 'F62.05';
}
export interface TutorialContext {
  guide: { coreState: CoreTutorialState; coreStepId: string; checkpoint?: TutorialCheckpoint };
  screen: string;
  selectedHandSlotId: string | null;
  authoritativeBattle: BattleSnapshot | null;
  isResolvingPresentation: boolean;
}
export interface TutorialPlan {
  key: string; screen: string; targets: string[]; allowedTargets: string[]; text: string;
}
// A single declarative policy drives DOM focus/spotlight and the domain action guard.
const STEPS: Record<string, { screen: string; targets: string[]; text: string }> = {
  'F62.05': { screen: 'U14_FORMATION', targets: ['formation.save'], text: 'Đội đã sẵn sàng. Lưu và chọn kỹ năng nào!' },
  'F62.06': { screen: 'U20_DECK_BUILDER', targets: STARTER_CARD_IDS.map(id => `deck.card.${id}`), text: 'Chọn 3 kỹ năng: Đá trước, Thủ thế và Hồi sức.' },
  'F62.07': { screen: 'U20_DECK_BUILDER', targets: ['deck.save'], text: 'Thẻ không mất khi dùng. Lưu để tới trận đầu nhé!' },
  'F62.08': { screen: 'U27_BATTLE_PREP', targets: ['battlePrep.start'], text: 'Ải đầu cần 10 thể lực. Bắt đầu khi bạn sẵn sàng!' },
  'F62.10': { screen: 'U28_BATTLE', targets: ['battle.endTurn'], text: 'Võ sĩ chưa dùng thẻ vẫn đánh thường. Cho cả đội hành động nào!' },
  'F62.12': { screen: 'U33_VICTORY', targets: ['quickSetup.C02'], text: 'Thêm Đá vòng cầu để bộ bài đủ 4 thẻ nhé! Thanh Vân vào đội là tùy chọn.' },
};
export function getTutorialPlan(s: TutorialContext): TutorialPlan | null {
  if (s.guide.coreState !== 'ACTIVE' || s.screen === 'U31_PAUSE') return null;
  const id = s.guide.coreStepId;
  const cp = s.guide.checkpoint ?? newTutorialCheckpoint();
  if ((id === 'F62.09' || id === 'F62.10') && (cp.firstTurnCompleted || s.isResolvingPresentation)) return null;
  if (id === 'F62.03' || id === 'F62.04') {
    const slot = id === 'F62.03' ? 0 : 1, hero = slot === 0 ? 'H02' : 'H01';
    const picking = cp.pickerSlot === slot;
    const target = picking ? `formation.pick.${hero}` : `formation.slot${slot}`;
    return { key: id + ':' + target, screen: 'U14_FORMATION', targets: [target], allowedTargets: [target],
      text: picking ? (slot === 0 ? 'Chọn Thiết Sơn, Hộ vệ của đội!' : 'Chọn Minh Phong, võ sĩ tấn công của đội!')
        : (slot === 0 ? 'Hàng trước bảo vệ đồng đội. Chạm ô đang sáng nhé!' : 'Đặt Minh Phong cạnh Thiết Sơn nhé!') };
  }
  if (id === 'F62.09') {
    const selected = s.authoritativeBattle?.hand.find(h => h.handSlotId === s.selectedHandSlotId);
    const target = selected?.cardId === 'C01' ? 'battle.actor.CH' : 'battle.hand.C01';
    return { key: id + ':' + target, screen: 'U28_BATTLE', targets: [target], allowedTargets: [target, 'battle.hand.C01', 'battle.pause'],
      text: selected?.cardId === 'C01' ? 'Chọn Chỉ huy để gán Đá trước nhé!' : 'Chọn Đá trước. Thẻ này dùng 1 năng lượng.' };
  }
  const def = STEPS[id];
  if (!def) return null;
  let targets = def.targets;
  if (id === 'F62.12' && cp.deckDraft?.includes('C02')) targets = ['quickSetup.save'];
  const allowedTargets = [...targets];
  if (id === 'F62.07') allowedTargets.push(...STARTER_CARD_IDS.map(card => `deck.card.${card}`));
  if (id === 'F62.08') allowedTargets.push('prep.difficulty.STANDARD', 'prep.difficulty.FRIENDLY');
  if (id === 'F62.10') allowedTargets.push('battle.pause');
  if (id === 'F62.12') allowedTargets.push('quickSetup.H03', 'quickSetup.C02');
  return { ...def, targets, allowedTargets, key: id + ':' + targets.join(',') };
}
export type TutorialAction = 'navigate' | 'formation.open' | 'formation.place' | 'formation.save' |
  'deck.edit' | 'deck.save' | 'battle.start' | 'battle.select' | 'battle.assign' |
  'battle.edit' | 'battle.lock' | 'progress.change';
export function tutorialAllows(s: TutorialContext, action: TutorialAction, payload: Record<string, unknown> = {}): boolean {
  if (s.guide.coreState !== 'ACTIVE') return true;
  const id = s.guide.coreStepId;
  const plan = getTutorialPlan(s);
  if (!plan) return id === 'F62.10' || id === 'F62.13' || (action === 'navigate' && id === 'F62.01' && (payload.screen === 'U02_CONSENT' || payload.screen === 'U01_WELCOME'));
  if (action === 'navigate') return payload.screen === plan.screen;
  if (action === 'formation.open') return payload.slot === (id === 'F62.03' ? 0 : id === 'F62.04' ? 1 : -1);
  if (action === 'formation.place') return (id === 'F62.03' && payload.slot === 0 && payload.unitId === 'H02') || (id === 'F62.04' && payload.slot === 1 && payload.unitId === 'H01');
  if (action === 'formation.save') return id === 'F62.05';
  if (action === 'deck.edit') return (id === 'F62.06' || id === 'F62.07') && STARTER_CARD_IDS.includes(payload.cardId as typeof STARTER_CARD_IDS[number]);
  if (action === 'deck.save') return id === 'F62.07' || id === 'F62.12';
  if (action === 'battle.start') return id === 'F62.08' && payload.mode === 'CAMPAIGN' && Number(payload.targetId) === 1;
  if (action === 'battle.select') return id === 'F62.09' && (payload.cardId === 'C01' || payload.cardId === null);
  if (action === 'battle.assign') return id === 'F62.09' && payload.cardId === 'C01' && payload.commander === true;
  if (action === 'battle.lock') return id === 'F62.10';
  return false;
}
