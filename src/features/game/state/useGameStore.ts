import { create } from 'zustand';
import type {
  AxisKey,
  AxisScoreDto,
  BattleEventRecord,
  BattleSnapshot,
  GameProfileDto,
  GameWalletDto,
  MissionGroup,
  ParentPolicyDto,
  QualityTier,
} from '../contracts/game.types';
import { GAME_CATALOG } from '../catalog';
import { createLocalBattleSnapshot, stepLocalCommand } from '../combat/local-combat-engine';
import { gameAudio } from '../audio/GameAudioDirector';

export type GameScreenId =
  | 'U01_WELCOME' | 'U02_CONSENT' | 'U03_TUTORIAL' | 'U04_HUB'
  | 'U05_MISSIONS' | 'U06_MISSION_DETAIL' | 'U07_CAMERA' | 'U08_CAMERA_ERROR'
  | 'U09_MOVE_RESULT' | 'U10_QUIZ' | 'U11_QUIZ_RESULT'
  | 'U12_COMMANDER' | 'U13_ASSESSMENTS' | 'U14_FORMATION'
  | 'U15_COMPANIONS' | 'U16_COMPANION_DETAIL' | 'U17_RECRUIT'
  | 'U18_CARDS' | 'U19_CARD_DETAIL' | 'U20_DECK_BUILDER'
  | 'U21_EQUIPMENT' | 'U22_INVENTORY' | 'U23_EQUIP_UPGRADE' | 'U24_EQUIP_BREAKTHROUGH'
  | 'U25_CHAPTER_MAP' | 'U26_STAGE_LIST' | 'U27_BATTLE_PREP' | 'U28_BATTLE'
  | 'U29_CARD_ASSIGN' | 'U30_RESOLVE' | 'U31_PAUSE' | 'U32_RECONNECT'
  | 'U33_VICTORY' | 'U34_DEFEAT'
  | 'U35_SHOP' | 'U36_PURCHASE_CONFIRM' | 'U37_REWARD_CHEST' | 'U38_MONTHLY_BOSS'
  | 'U39_ACHIEVEMENTS' | 'U40_LEADERBOARD' | 'U41_TOWER' | 'U42_WEEKLY'
  | 'U43_SETTINGS' | 'U44_PLAYTIME_LIMIT' | 'U45_INBOX' | 'U46_PARENT_DASHBOARD'
  | 'U47_REPORTS' | 'U48_ADMIN';

export interface OwnedEquipState {
  equipmentId: string;
  rarityRank: number;
  level: number;
  equippedSlot: string | null;
}

export interface MissionProgressState {
  group: MissionGroup;
  status: 'AVAILABLE' | 'IN_PROGRESS' | 'PASS' | 'FAIL' | 'REPLACED';
  templateId: string;
  quizAttemptsUsed: number;
  moveAttemptsUsed: number;
}

export interface BattleReceipt {
  battleId: string;
  mode: BattleSnapshot['mode'];
  difficulty: string;
  outcome: 'WIN' | 'LOSS';
  stageNumber: number;
  firstClear: boolean;
  gainG: number;
  gainXp: number;
  stars: number;
  refundSt: number;
  enemyId: string;
  enemyName: string;
}

const STORAGE_KEY = 'tk_game_state_v2';

function loadPersistedState(): Partial<GameStoreState> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export interface GameStoreState {
  // Authoritative Domain State (synced from backend or deterministic local fallback in dev/test)
  profile: GameProfileDto;
  wallet: GameWalletDto;
  stamina: number;
  staminaMax: number;
  policy: ParentPolicyDto;
  gameplayUsedSec: number;
  screenUsedSec: number;
  featureFlags: {
    aiCameraEnabled: boolean;
    monthlyBossEnabled: boolean;
    towerEnabled: boolean;
    pvpP2Enabled: boolean;
  };
  radarScores: Record<AxisKey, AxisScoreDto>;
  assessmentHistory: Array<{ id: string; axis: AxisKey; source: 'A' | 'B'; raw: number; score: number; date: string; protocol: string }>;
  ownedHeroes: Record<string, { level: number }>;
  ownedCards: Record<string, { level: number }>;
  ownedEquipment: Record<string, OwnedEquipState>;
  decks: Array<{ presetIndex: number; name: string; cardIds: string[] }>;
  activeDeckIndex: number;
  formation: Array<{ slot: number; row: 'FRONT' | 'BACK'; unitId: string }>;
  stageStars: Record<number, number>;
  missions: MissionProgressState[];
  dailyPoints: number;
  claimedMilestones: number[];
  unlockedAchievements: string[];
  inboxItems: Array<{ id: string; itemId: string; quantity: number; claimed: boolean }>;
  towerFloorCleared: number;
  weeklyChallengeCleared: boolean;

  // Battle Authoritative vs Presentation State
  authoritativeBattle: BattleSnapshot | null;
  presentationBattle: BattleSnapshot | null;
  pendingEvents: BattleEventRecord[];
  isResolvingPresentation: boolean;
  selectedHandSlotId: string | null;
  playbackRate: 1 | 2;
  wsStatus: 'CONNECTING' | 'OPEN' | 'RECONNECTING' | 'CLOSED';
  settledBattleId: string | null;
  lastBattleReceipt: BattleReceipt | null;

  // UI & Settings State
  screen: GameScreenId;
  screenParams: Record<string, unknown>;
  navHistory: Array<{ screen: GameScreenId; params: Record<string, unknown> }>;
  qualityTier: QualityTier;
  reducedMotion: boolean;
  inlineError: string | null;
  lastRewardBanner: string | null;

  // Actions
  navigate: (screen: GameScreenId, params?: Record<string, unknown>) => void;
  goBack: (fallback?: GameScreenId) => void;
  setVisualId: (visualId: 'P01' | 'P02') => void;
  completeTutorial: () => void;
  setQualityTier: (tier: QualityTier) => void;
  setReducedMotion: (v: boolean) => void;
  updateParentPolicy: (patch: Partial<ParentPolicyDto>) => void;
  toggleFeatureFlag: (key: keyof GameStoreState['featureFlags'], val: boolean) => void;

  // Missions & Quiz
  completeMissionPass: (group: MissionGroup) => void;
  replaceMissionWithQuiz: (group: MissionGroup) => void;

  // Team, Cards, Equipment
  recruitCompanion: (heroId: string) => boolean;
  upgradeCompanion: (heroId: string) => boolean;
  setFormationSlot: (slot: number, unitId: string, row: 'FRONT' | 'BACK') => void;
  upgradeCard: (cardId: string) => boolean;
  saveDeck: (presetIndex: number, cardIds: string[]) => boolean;
  buyEquipment: (equipId: string) => boolean;
  equipItem: (equipId: string) => void;
  upgradeEquipment: (equipId: string) => boolean;
  breakthroughEquipment: (equipId: string) => boolean;
  buyShopSku: (sku: string, useJ?: boolean) => boolean;
  consumePotion: (amount: 10 | 30 | 50) => boolean;
  claimInboxItem: (id: string) => void;

  // Battle
  startBattle: (mode: BattleSnapshot['mode'], targetId: string, difficulty?: string) => boolean;
  selectHandSlot: (handSlotId: string | null) => void;
  assignCardToActor: (actorSlot: number, targetSlot?: number | null) => void;
  unassignCard: (handSlotId: string) => void;
  rerollHand: () => void;
  lockTurn: () => void;
  setPlaybackRate: (rate: 1 | 2) => void;
  finishPresentationDrain: () => void;
  pauseBattle: () => void;
  resumeBattle: () => void;
  abandonBattle: () => void;
}

const INITIAL_RADAR: Record<AxisKey, AxisScoreDto> = {
  STRENGTH: { axis: 'STRENGTH', confirmedScoreB: null, provisionalScoreA: null, protocolVersion: 1, reviewRequired: false },
  SPEED: { axis: 'SPEED', confirmedScoreB: null, provisionalScoreA: null, protocolVersion: 1, reviewRequired: false },
  FLEXIBILITY: { axis: 'FLEXIBILITY', confirmedScoreB: null, provisionalScoreA: null, protocolVersion: 1, reviewRequired: false },
  ENDURANCE: { axis: 'ENDURANCE', confirmedScoreB: null, provisionalScoreA: null, protocolVersion: 1, reviewRequired: false },
  TECHNIQUE: { axis: 'TECHNIQUE', confirmedScoreB: null, provisionalScoreA: null, protocolVersion: 1, reviewRequired: false },
  DISCIPLINE: { axis: 'DISCIPLINE', confirmedScoreB: null, provisionalScoreA: null, protocolVersion: 1, reviewRequired: false },
};

const STARTER_CARDS = Array.from({ length: 12 }, (_, i) => `C${String(i + 1).padStart(2, '0')}`);

export const useGameStore = create<GameStoreState>((set, get) => {
  const persisted = loadPersistedState();
  return {
  profile: persisted.profile ?? {
    id: 'local-profile-1',
    studentId: 'student-1',
    visualId: 'P01',
    accountXp: 0,
    accountLevel: 1,
    highestStageCleared: 0,
    leaderboardOptIn: false,
    tutorialCompleted: false,
  },
  wallet: persisted.wallet ?? { goldG: 500, attendanceJ: 0, cardFragments: 0 },
  stamina: typeof persisted.stamina === 'number' ? persisted.stamina : 100,
  staminaMax: 100,
  policy: persisted.policy ?? {
    gameEnabled: true,
    cameraConsentGranted: false,
    cameraConsentVersion: 0,
    cameraProfile: 'P0',
    leaderboardAllowed: false,
    dailyGameplayLimitSec: 1200,
    dailyScreenLimitSec: 1800,
  },
  gameplayUsedSec: 0,
  screenUsedSec: 0,
  featureFlags: {
    aiCameraEnabled: false, // GDD Gate G4: OFF by default until validated
    monthlyBossEnabled: true,
    towerEnabled: true,
    pvpP2Enabled: false,
  },
  radarScores: INITIAL_RADAR,
  assessmentHistory: [],
  ownedHeroes: persisted.ownedHeroes ?? { H01: { level: 1 }, H02: { level: 1 }, H03: { level: 1 } },
  ownedCards: persisted.ownedCards ?? Object.fromEntries(STARTER_CARDS.map((id) => [id, { level: 1 }])),
  ownedEquipment: persisted.ownedEquipment ?? {},
  decks: persisted.decks ?? [
    { presetIndex: 1, name: 'Tân thủ', cardIds: STARTER_CARDS },
    { presetIndex: 2, name: 'Bộ bài 2', cardIds: STARTER_CARDS },
    { presetIndex: 3, name: 'Bộ bài 3', cardIds: STARTER_CARDS },
  ],
  activeDeckIndex: persisted.activeDeckIndex ?? 1,
  formation: persisted.formation ?? [
    { slot: 0, row: 'FRONT', unitId: 'H02' },
    { slot: 1, row: 'FRONT', unitId: 'CH' },
    { slot: 2, row: 'BACK', unitId: 'H01' },
    { slot: 3, row: 'BACK', unitId: 'H03' },
  ],
  stageStars: persisted.stageStars ?? {},
  missions: persisted.missions ?? [
    { group: 'LOGIN', status: 'PASS', templateId: 'LOGIN', quizAttemptsUsed: 0, moveAttemptsUsed: 0 },
    { group: 'MOVE_L', status: 'AVAILABLE', templateId: 'V01', quizAttemptsUsed: 0, moveAttemptsUsed: 0 },
    { group: 'MOVE_M', status: 'AVAILABLE', templateId: 'V09', quizAttemptsUsed: 0, moveAttemptsUsed: 0 },
    { group: 'MOVE_H', status: 'AVAILABLE', templateId: 'V17', quizAttemptsUsed: 0, moveAttemptsUsed: 0 },
    { group: 'QUIZ_BASIC', status: 'AVAILABLE', templateId: 'QUIZ_BASIC', quizAttemptsUsed: 0, moveAttemptsUsed: 0 },
    { group: 'QUIZ_ADV', status: 'AVAILABLE', templateId: 'QUIZ_ADV', quizAttemptsUsed: 0, moveAttemptsUsed: 0 },
  ],
  dailyPoints: typeof persisted.dailyPoints === 'number' ? persisted.dailyPoints : 10,
  claimedMilestones: persisted.claimedMilestones ?? [],
  unlockedAchievements: persisted.unlockedAchievements ?? [],
  inboxItems: persisted.inboxItems ?? [],
  towerFloorCleared: typeof persisted.towerFloorCleared === 'number' ? persisted.towerFloorCleared : 0,
  weeklyChallengeCleared: Boolean(persisted.weeklyChallengeCleared),

  authoritativeBattle: null,
  presentationBattle: null,
  pendingEvents: [],
  isResolvingPresentation: false,
  selectedHandSlotId: null,
  playbackRate: 1,
  wsStatus: 'OPEN',
  settledBattleId: null,
  lastBattleReceipt: null,

  screen: 'U04_HUB',
  screenParams: {},
  navHistory: [],
  qualityTier: 'NORMAL',
  reducedMotion: typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false,
  inlineError: null,
  lastRewardBanner: null,

  navigate: (screen, params = {}) => {
    gameAudio.playCue('UI_TAP');
    const TOP_TABS: GameScreenId[] = ['U04_HUB', 'U05_MISSIONS', 'U12_COMMANDER', 'U14_FORMATION', 'U25_CHAPTER_MAP'];
    set((s) => {
      if (TOP_TABS.includes(screen)) {
        return { screen, screenParams: params, navHistory: [], inlineError: null, lastRewardBanner: null };
      }
      if (s.screen === screen) {
        return { screenParams: params, inlineError: null, lastRewardBanner: null };
      }
      const last = s.navHistory[s.navHistory.length - 1];
      const nextHistory =
        last?.screen === s.screen
          ? s.navHistory
          : [...s.navHistory.slice(-19), { screen: s.screen, params: s.screenParams }];
      if (typeof window !== 'undefined') {
        window.history.pushState({ tkGameScreen: screen }, '');
      }
      return { screen, screenParams: params, navHistory: nextHistory, inlineError: null, lastRewardBanner: null };
    });
  },

  goBack: (fallback = 'U04_HUB') => {
    gameAudio.playCue('UI_TAP');
    set((s) => {
      if (s.navHistory.length > 0) {
        const prev = s.navHistory[s.navHistory.length - 1];
        return {
          screen: prev.screen,
          screenParams: prev.params,
          navHistory: s.navHistory.slice(0, -1),
          inlineError: null,
          lastRewardBanner: null,
        };
      }
      return { screen: fallback, screenParams: {}, navHistory: [], inlineError: null, lastRewardBanner: null };
    });
  },

  setVisualId: (visualId) =>
    set((s) => ({ profile: { ...s.profile, visualId } })),

  completeTutorial: () => {
    gameAudio.playCue('ACHIEVEMENT');
    set((s) => ({ profile: { ...s.profile, tutorialCompleted: true }, screen: 'U04_HUB' }));
  },

  setQualityTier: (qualityTier) => {
    gameAudio.setQualityCap(qualityTier === 'LOW');
    set({ qualityTier });
  },

  setReducedMotion: (reducedMotion) => set({ reducedMotion }),

  updateParentPolicy: (patch) =>
    set((s) => ({
      policy: {
        ...s.policy,
        ...patch,
        cameraConsentVersion:
          patch.cameraConsentGranted !== undefined && patch.cameraConsentGranted !== s.policy.cameraConsentGranted
            ? s.policy.cameraConsentVersion + 1
            : s.policy.cameraConsentVersion,
      },
    })),

  toggleFeatureFlag: (key, val) =>
    set((s) => ({ featureFlags: { ...s.featureFlags, [key]: val } })),

  completeMissionPass: (group) =>
    set((s) => {
      const m = s.missions.find((x) => x.group === group);
      if (!m || m.status === 'PASS') return s;
      const gCfg = GAME_CATALOG.missions.groups.find((x) => x.group === group);
      const pts = gCfg?.points ?? 10;
      const rewG = gCfg?.rewardG ?? 30;
      const rewXp = gCfg?.rewardXp ?? 10;
      const nextPts = Math.min(100, s.dailyPoints + pts);
      let bonusG = 0;
      let bonusFrag = 0;
      const newClaimed = [...s.claimedMilestones];
      for (const ms of GAME_CATALOG.missions.milestones) {
        if (nextPts >= ms.points && !newClaimed.includes(ms.points)) {
          newClaimed.push(ms.points);
          bonusG += ms.rewardG;
          if (ms.item === 'CARD_FRAGMENT') bonusFrag += ms.qty ?? 2;
        }
      }
      gameAudio.playCue('REWARD');
      return {
        missions: s.missions.map((x) => (x.group === group ? { ...x, status: 'PASS' } : x)),
        dailyPoints: nextPts,
        claimedMilestones: newClaimed,
        wallet: {
          ...s.wallet,
          goldG: s.wallet.goldG + rewG + bonusG,
          cardFragments: Math.min(999, s.wallet.cardFragments + bonusFrag),
        },
        profile: { ...s.profile, accountXp: s.profile.accountXp + rewXp },
        lastRewardBanner: `+${rewG + bonusG} G${bonusFrag > 0 ? `, +${bonusFrag} mảnh thẻ` : ''}`,
      };
    }),

  replaceMissionWithQuiz: (group) =>
    set((s) => ({
      missions: s.missions.map((x) => (x.group === group ? { ...x, status: 'REPLACED' } : x)),
    })),

  recruitCompanion: (heroId) => {
    const s = get();
    if (s.ownedHeroes[heroId]) return false;
    const cat = GAME_CATALOG.companions.companions.find((h) => h.id === heroId);
    if (!cat || s.profile.highestStageCleared < cat.unlockStage || s.wallet.goldG < cat.costG) {
      set({ inlineError: 'Chưa đủ điều kiện mở khóa hoặc thiếu G.' });
      return false;
    }
    gameAudio.playCue('UPGRADE');
    set({
      wallet: { ...s.wallet, goldG: s.wallet.goldG - cat.costG },
      ownedHeroes: { ...s.ownedHeroes, [heroId]: { level: 1 } },
      inlineError: null,
    });
    return true;
  },

  upgradeCompanion: (heroId) => {
    const s = get();
    const cur = s.ownedHeroes[heroId];
    if (!cur) return false;
    const costG = 140 + 60 * (cur.level - 1);
    const cap = GAME_CATALOG.companions.levelCapsByStage.reduce(
      (acc, t) => (s.profile.highestStageCleared >= t.minStageCleared ? t.maxLevel : acc),
      3
    );
    if (cur.level >= cap || s.wallet.goldG < costG) {
      set({ inlineError: cur.level >= cap ? `Đã đạt giới hạn cấp ${cap} theo ải.` : 'Không đủ G.' });
      return false;
    }
    gameAudio.playCue('UPGRADE');
    set({
      wallet: { ...s.wallet, goldG: s.wallet.goldG - costG },
      ownedHeroes: { ...s.ownedHeroes, [heroId]: { level: cur.level + 1 } },
      inlineError: null,
    });
    return true;
  },

  setFormationSlot: (slot, unitId, row) => {
    gameAudio.playCue('UI_SELECT');
    set((s) => {
      const next = s.formation.map((f) => (f.slot === slot ? { ...f, unitId, row } : f));
      return { formation: next };
    });
  },

  upgradeCard: (cardId) => {
    const s = get();
    const cur = s.ownedCards[cardId];
    const cat = GAME_CATALOG.cards.cards.find((c) => c.id === cardId);
    if (!cur || !cat || cur.level >= 5) return false;
    const rankMap: Record<string, number> = { WHITE: 1, GREEN: 2, BLUE: 3, PURPLE: 4, ORANGE: 5, PINK: 6, RED: 7 };
    const rar = rankMap[cat.rarity] ?? 1;
    const costG = 180 * cur.level * rar;
    const costFrag = 2 * cur.level;
    if (s.wallet.goldG < costG || s.wallet.cardFragments < costFrag) {
      set({ inlineError: `Cần ${costG} G và ${costFrag} mảnh thẻ.` });
      return false;
    }
    gameAudio.playCue('UPGRADE');
    set({
      wallet: { ...s.wallet, goldG: s.wallet.goldG - costG, cardFragments: s.wallet.cardFragments - costFrag },
      ownedCards: { ...s.ownedCards, [cardId]: { level: cur.level + 1 } },
      inlineError: null,
    });
    return true;
  },

  saveDeck: (presetIndex, cardIds) => {
    const unique = new Set(cardIds);
    if (unique.size !== 12) {
      set({ inlineError: 'Bộ bài phải gồm đúng 12 thẻ khác nhau.' });
      return false;
    }
    let tCount = 0;
    let phCount = 0;
    for (const id of unique) {
      const c = GAME_CATALOG.cards.cards.find((x) => x.id === id);
      if (c?.category === 'T') tCount++;
      if (c?.category === 'P' || c?.category === 'H') phCount++;
    }
    if (tCount < 3 || phCount < 2) {
      set({ inlineError: 'Bộ bài cần tối thiểu 3 thẻ Tấn công (T) và 2 thẻ Phòng thủ/Hồi phục (P/H).' });
      return false;
    }
    gameAudio.playCue('UI_CONFIRM');
    set((s) => ({
      decks: s.decks.map((d) => (d.presetIndex === presetIndex ? { ...d, cardIds } : d)),
      activeDeckIndex: presetIndex,
      inlineError: null,
    }));
    return true;
  },

  buyEquipment: (equipId) => {
    const s = get();
    if (s.ownedEquipment[equipId]) return false;
    const cat = GAME_CATALOG.equipment.items.find((e) => e.id === equipId);
    if (!cat || s.profile.highestStageCleared < cat.unlockStage || s.wallet.goldG < cat.costG) {
      set({ inlineError: 'Chưa đủ điều kiện mở khóa hoặc thiếu G.' });
      return false;
    }
    gameAudio.playCue('COIN');
    set({
      wallet: { ...s.wallet, goldG: s.wallet.goldG - cat.costG },
      ownedEquipment: { ...s.ownedEquipment, [equipId]: { equipmentId: equipId, rarityRank: 1, level: 1, equippedSlot: null } },
      inlineError: null,
    });
    return true;
  },

  equipItem: (equipId) => {
    gameAudio.playCue('UI_SELECT');
    set((s) => {
      const item = s.ownedEquipment[equipId];
      const cat = GAME_CATALOG.equipment.items.find((e) => e.id === equipId);
      if (!item || !cat) return s;
      const next = { ...s.ownedEquipment };
      for (const [k, v] of Object.entries(next)) {
        if (v.equippedSlot === cat.slot) next[k] = { ...v, equippedSlot: null };
      }
      next[equipId] = { ...item, equippedSlot: cat.slot };
      return { ownedEquipment: next };
    });
  },

  upgradeEquipment: (equipId) => {
    const s = get();
    const item = s.ownedEquipment[equipId];
    if (!item || item.level >= 10) return false;
    const costG = 12 * item.level * item.rarityRank;
    if (s.wallet.goldG < costG) {
      set({ inlineError: `Cần ${costG} G để nâng cấp.` });
      return false;
    }
    gameAudio.playCue('UPGRADE');
    set({
      wallet: { ...s.wallet, goldG: s.wallet.goldG - costG },
      ownedEquipment: { ...s.ownedEquipment, [equipId]: { ...item, level: item.level + 1 } },
      inlineError: null,
    });
    return true;
  },

  breakthroughEquipment: (equipId) => {
    const s = get();
    const item = s.ownedEquipment[equipId];
    if (!item || item.level !== 10 || item.rarityRank >= 7) return false;
    const costG = 150 * item.rarityRank;
    const costJ = 3 * item.rarityRank;
    if (s.wallet.goldG < costG || s.wallet.attendanceJ < costJ) {
      set({ inlineError: `Đột phá cần ${costG} G và ${costJ} J.` });
      return false;
    }
    gameAudio.playCue('ACHIEVEMENT');
    set({
      wallet: { ...s.wallet, goldG: s.wallet.goldG - costG, attendanceJ: s.wallet.attendanceJ - costJ },
      ownedEquipment: { ...s.ownedEquipment, [equipId]: { ...item, rarityRank: item.rarityRank + 1, level: 1 } },
      inlineError: null,
    });
    return true;
  },

  buyShopSku: (sku, useJ = false) => {
    const s = get();
    const item = GAME_CATALOG.shop.skus.find((x) => x.sku === sku);
    if (!item) return false;
    const costG = useJ ? 0 : item.costG;
    const costJ = useJ ? item.costJ : 0;
    if (s.wallet.goldG < costG || s.wallet.attendanceJ < costJ) {
      set({ inlineError: 'Số dư không đủ.' });
      return false;
    }
    gameAudio.playCue('CHEST_OPEN');
    const fragGain = sku === 'S01' ? 10 : sku === 'S02' ? 20 : 0;
    set({
      wallet: {
        ...s.wallet,
        goldG: s.wallet.goldG - costG,
        attendanceJ: s.wallet.attendanceJ - costJ,
        cardFragments: Math.min(999, s.wallet.cardFragments + fragGain),
      },
      inlineError: null,
      lastRewardBanner: `Đã mua ${item.name}`,
    });
    return true;
  },

  consumePotion: (amount) => {
    const s = get();
    if (s.stamina + amount > s.staminaMax) {
      set({ inlineError: `Không thể dùng bình +${amount} ST vì sẽ vượt giới hạn ${s.staminaMax} ST.` });
      return false;
    }
    gameAudio.playCue('UI_CONFIRM');
    set({ stamina: s.stamina + amount, inlineError: null });
    return true;
  },

  claimInboxItem: (id) => {
    gameAudio.playCue('REWARD');
    set((s) => ({
      inboxItems: s.inboxItems.map((it) => (it.id === id ? { ...it, claimed: true } : it)),
    }));
  },

  startBattle: (mode, targetId, difficulty = 'STANDARD') => {
    const s = get();
    if (!s.policy.gameEnabled) {
      set({ inlineError: 'Phụ huynh đang tạm khóa chế độ chơi.' });
      return false;
    }
    const stCost = mode === 'TUTORIAL' || mode === 'BOSS_EVENT' ? 0 : (Number(targetId) % 10 === 0 ? 20 : 10);
    if (s.stamina < stCost) {
      set({ inlineError: `Cần ${stCost} ST để vào trận.` });
      return false;
    }
    const deck = s.decks.find((d) => d.presetIndex === s.activeDeckIndex) ?? s.decks[0];
    const radarMap = Object.fromEntries(Object.entries(s.radarScores).map(([k, v]) => [k, v.confirmedScoreB]));
    const snap = createLocalBattleSnapshot({
      battleId: `battle_${Date.now()}`,
      mode,
      targetId,
      difficulty,
      visualId: s.profile.visualId,
      formation: s.formation,
      deckCardIds: deck.cardIds,
      cardLevels: Object.fromEntries(Object.entries(s.ownedCards).map(([k, v]) => [k, v.level])),
      heroLevels: Object.fromEntries(Object.entries(s.ownedHeroes).map(([k, v]) => [k, v.level])),
      radarScores: radarMap,
      seed: Date.now() & 0xfffffff,
    });
    gameAudio.playCue('ROUND_START');
    set({
      stamina: s.stamina - stCost,
      authoritativeBattle: snap,
      presentationBattle: structuredClone(snap),
      pendingEvents: [],
      isResolvingPresentation: false,
      selectedHandSlotId: null,
      settledBattleId: null,
      lastBattleReceipt: null,
      screen: 'U28_BATTLE',
      inlineError: null,
      lastRewardBanner: null,
    });
    return true;
  },

  selectHandSlot: (handSlotId) => {
    gameAudio.playCue('CARD_SELECT');
    set({ selectedHandSlotId: handSlotId, inlineError: null });
  },

  assignCardToActor: (actorSlot, targetSlot = null) => {
    const s = get();
    if (!s.authoritativeBattle || !s.selectedHandSlotId || s.isResolvingPresentation) return;
    const res = stepLocalCommand(s.authoritativeBattle, 'SELECT_CARD', {
      handSlotId: s.selectedHandSlotId,
      actorSlot,
      targetSlot,
    });
    if (!res.accepted) {
      gameAudio.playCue('UI_ERROR');
      set({ inlineError: res.errorCode === 'NL_INSUFFICIENT' ? 'Không đủ NL (3 NL/vòng).' : 'Không thể gán thẻ cho võ sĩ này.' });
      return;
    }
    gameAudio.playCue('CARD_ASSIGN');
    set({
      authoritativeBattle: res.snapshot,
      presentationBattle: structuredClone(res.snapshot),
      selectedHandSlotId: null,
      inlineError: null,
    });
  },

  unassignCard: (handSlotId) => {
    const s = get();
    if (!s.authoritativeBattle || s.isResolvingPresentation) return;
    const res = stepLocalCommand(s.authoritativeBattle, 'UNSELECT_CARD', { handSlotId });
    if (res.accepted) {
      gameAudio.playCue('UI_CANCEL');
      set({ authoritativeBattle: res.snapshot, presentationBattle: structuredClone(res.snapshot), inlineError: null });
    }
  },

  rerollHand: () => {
    const s = get();
    if (!s.authoritativeBattle || s.isResolvingPresentation) return;
    const res = stepLocalCommand(s.authoritativeBattle, 'REROLL_ALL', {});
    if (!res.accepted) {
      gameAudio.playCue('UI_ERROR');
      set({ inlineError: 'Chỉ được đổi bài 1 lần/trận trước khi chọn thẻ.' });
      return;
    }
    gameAudio.playCue('CARD_DRAW');
    set({ authoritativeBattle: res.snapshot, presentationBattle: structuredClone(res.snapshot), inlineError: null });
  },

  lockTurn: () => {
    const s = get();
    if (!s.authoritativeBattle || s.isResolvingPresentation) return;
    const res = stepLocalCommand(s.authoritativeBattle, 'END_TURN', {});
    if (!res.accepted) return;
    gameAudio.playCue('UI_CONFIRM');
    set({
      authoritativeBattle: res.snapshot,
      pendingEvents: res.events,
      isResolvingPresentation: true,
      selectedHandSlotId: null,
      inlineError: null,
    });
  },

  setPlaybackRate: (playbackRate) => set({ playbackRate }),

  finishPresentationDrain: () => {
    const s = get();
    if (!s.authoritativeBattle) return;
    const auth = s.authoritativeBattle;
    if (auth.phase === 'TERMINAL') {
      if (s.settledBattleId === auth.battleId) {
        set({ isResolvingPresentation: false, pendingEvents: [] });
        return;
      }
      if (auth.outcome === 'WIN') {
        gameAudio.playCue('WIN');
        const enemyUnit = auth.units.find((u) => !u.isPlayer);
        const enemyId = enemyUnit?.unitId ?? 'S01';
        const enemyName = enemyUnit?.name ?? 'Đối thủ';
        const stNum = Number(auth.mode === 'CAMPAIGN' ? (s.screenParams.stageNumber ?? 1) : 0);
        if (auth.mode === 'CAMPAIGN' && stNum > 0) {
          const stCfg = GAME_CATALOG.campaign.stages.find((x) => x.stageNumber === stNum);
          const firstClear = s.stageStars[stNum] === undefined;
          const gainG = firstClear ? (stCfg?.firstClearG ?? 160) : Math.floor((stCfg?.firstClearG ?? 160) * 0.1);
          const gainXp = firstClear ? (stCfg?.firstClearXp ?? 10) : 0;
          const earnedStars = auth.difficulty === 'STANDARD' ? auth.stars : 0;
          set({
            presentationBattle: structuredClone(auth),
            isResolvingPresentation: false,
            pendingEvents: [],
            settledBattleId: auth.battleId,
            lastBattleReceipt: {
              battleId: auth.battleId,
              mode: auth.mode,
              difficulty: auth.difficulty,
              outcome: 'WIN',
              stageNumber: stNum,
              firstClear,
              gainG,
              gainXp,
              stars: earnedStars,
              refundSt: 0,
              enemyId,
              enemyName,
            },
            wallet: { ...s.wallet, goldG: s.wallet.goldG + gainG },
            profile: {
              ...s.profile,
              highestStageCleared: Math.max(s.profile.highestStageCleared, stNum),
              accountXp: s.profile.accountXp + gainXp,
            },
            stageStars: {
              ...s.stageStars,
              [stNum]: auth.difficulty === 'STANDARD' ? Math.max(s.stageStars[stNum] ?? 0, auth.stars) : (s.stageStars[stNum] ?? 0),
            },
            screen: 'U33_VICTORY',
            lastRewardBanner: null,
          });
          return;
        }
        set({
          presentationBattle: structuredClone(auth),
          isResolvingPresentation: false,
          pendingEvents: [],
          settledBattleId: auth.battleId,
          lastBattleReceipt: {
            battleId: auth.battleId,
            mode: auth.mode,
            difficulty: auth.difficulty,
            outcome: 'WIN',
            stageNumber: stNum,
            firstClear: false,
            gainG: 0,
            gainXp: 0,
            stars: 0,
            refundSt: 0,
            enemyId,
            enemyName,
          },
          screen: 'U33_VICTORY',
          lastRewardBanner: null,
        });
        return;
      }
      if (auth.outcome === 'LOSS') {
        gameAudio.playCue('LOSS');
        const enemyUnit = auth.units.find((u) => !u.isPlayer);
        const enemyId = enemyUnit?.unitId ?? 'S01';
        const enemyName = enemyUnit?.name ?? 'Đối thủ';
        const stNum = Number(s.screenParams.stageNumber ?? 1);
        const stCost = auth.mode === 'TUTORIAL' || auth.mode === 'BOSS_EVENT' ? 0 : (stNum % 10 === 0 ? 20 : 10);
        const refund = stCost > 0 ? Math.floor(stCost / 2) : 0;
        set({
          presentationBattle: structuredClone(auth),
          isResolvingPresentation: false,
          pendingEvents: [],
          settledBattleId: auth.battleId,
          lastBattleReceipt: {
            battleId: auth.battleId,
            mode: auth.mode,
            difficulty: auth.difficulty,
            outcome: 'LOSS',
            stageNumber: stNum,
            firstClear: false,
            gainG: 0,
            gainXp: 0,
            stars: 0,
            refundSt: refund,
            enemyId,
            enemyName,
          },
          stamina: Math.min(s.staminaMax, s.stamina + refund),
          screen: 'U34_DEFEAT',
          lastRewardBanner: null,
        });
        return;
      }
    }
    set({
      presentationBattle: structuredClone(auth),
      isResolvingPresentation: false,
      pendingEvents: [],
    });
  },

  pauseBattle: () => set({ screen: 'U31_PAUSE' }),
  resumeBattle: () => set({ screen: 'U28_BATTLE' }),
  abandonBattle: () =>
    set({
      authoritativeBattle: null,
      presentationBattle: null,
      pendingEvents: [],
      isResolvingPresentation: false,
      lastRewardBanner: null,
      screen: 'U04_HUB',
    }),
  };
});

if (typeof window !== 'undefined') {
  useGameStore.subscribe((state) => {
    try {
      const snapshot = {
        profile: state.profile,
        wallet: state.wallet,
        stamina: state.stamina,
        policy: state.policy,
        ownedHeroes: state.ownedHeroes,
        ownedCards: state.ownedCards,
        ownedEquipment: state.ownedEquipment,
        decks: state.decks,
        activeDeckIndex: state.activeDeckIndex,
        formation: state.formation,
        stageStars: state.stageStars,
        missions: state.missions,
        dailyPoints: state.dailyPoints,
        claimedMilestones: state.claimedMilestones,
        unlockedAchievements: state.unlockedAchievements,
        inboxItems: state.inboxItems,
        towerFloorCleared: state.towerFloorCleared,
        weeklyChallengeCleared: state.weeklyChallengeCleared,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota errors
    }
  });
}
