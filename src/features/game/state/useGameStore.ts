import { create } from 'zustand';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { formationStep, isStarterDeck, isTutorialFormation, newTutorialCheckpoint, tutorialAllows, type FormationSlot, type TutorialAction, type TutorialCheckpoint } from '../guide/TutorialEngine';
import type {
  ChapterDefinition,
  RunContext,
} from '../v7/contracts/v7.types';
import {
  isV7ApiError,
  v7GameApi,
  type V7GameApiClient,
  type V7UltimateCastEventDto,
} from '../v7/api/v7-game.api';
import {
  createIdempotencyKey,
  getOrCreateV7DeviceId,
  parseLeaseConflictError,
  v7MissionApi,
  type V7MissionApiClient,
} from '../v7/api/v7-mission.api';
import type {
  ActiveForm,
  AttemptLeaseConflictError,
  CancelMissionAttemptRequest,
  ChallengeConfig,
  CharacterStatGrowth,
  ConfirmAttendanceRequest,
  ConfirmAttendanceResponse,
  EntitlementIndex,
  FinishMissionAttemptRequest,
  FinishMissionAttemptResponse,
  GetActiveAttemptResponse,
  GetCharacterStatsAndFormResponse,
  GetDailyMissionsResponse,
  HeartbeatMissionAttemptRequest,
  HeartbeatMissionAttemptResponse,
  MissionAttempt,
  MissionDifficulty,
  QuizSession,
  RetryMissionAttemptRequest,
  RetryMissionAttemptResponse,
  RewardClaim,
  StartMissionAttemptResponse,
  StartQuizSessionRequest,
  SubmitQuizSessionRequest,
  SubmitQuizSessionResponse,
} from '../v7/contracts/v7-mission.contracts';
import {
  LocalV7CacheRepository,
  RemoteV7ProgressRepository,
  createInitialProgress,
  mapOfferDtoToUpgradeOffer,
  mapProgressDtoToPlayerProgress,
  mapRunDtoToRunContext,
  type PlayerV7Progress,
} from '../v7/persistence/progress-repository';
import { cloneRunBuild } from '../v7/catalog/skills';
import { prefersReducedMotion } from '../v7/runtime/lifecycle';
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
import { createLabBattleSnapshot, createLocalBattleSnapshot, stepLocalCommand } from '../combat/local-combat-engine';
import { gameAudio } from '../audio/GameAudioDirector';
import { resolveAccountProgression } from '../progression/account-level';
import { buildSuggestedDeck, FIRST_CLEAR_GRANTS_V62, validateDeckV62 } from '../progression/deck-rules.v62';
import {
  buildUnlockNoticesForStage,
  evaluateMasteryFromEvents,
  FTUE_STEPS_BY_ID,
  getNextCoreStepId,
  type CoreTutorialState,
  type JourneyModuleStatus,
  type LessonMasteryStatus,
  type UnlockNoticeItem,
} from '../guide/GuideDirector';
import { creditFragments, currentWeeklyChallenge, eligibleFragmentAchievements, rewardPeriods, towerProgress, victoryFragmentRewards } from './fragment-rewards';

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
  | 'U47_REPORTS' | 'U48_ADMIN'
  | 'V7_CLIMBING' | 'V7_BOSS_GATE' | 'V7_BOSS_ARENA' | 'V7_COLLECTION'
  | 'V7_COACH_ATTENDANCE';

export const V7_SKINS = [
  { id: 'tbot_classic', name: 'TBot Võ Đường', desc: 'Trang phục võ sinh tiêu chuẩn (Mặc định)', costG: 0, badge: 'Mặc định', filter: 'none' },
  { id: 'tbot_gold', name: 'TBot Kim Đai', desc: 'Phiên bản ánh kim kỷ niệm (Chỉ ngoại hình)', costG: 120, badge: 'Kim Đai', filter: 'sepia(0.6) saturate(1.8) brightness(1.08)' },
  { id: 'tbot_shadow', name: 'TBot Ảnh Vệ', desc: 'Phiên bản tím huyền bí (Chỉ ngoại hình)', costG: 180, badge: 'Ảnh Vệ', filter: 'hue-rotate(220deg) saturate(1.3)' },
] as const;

const v7CacheRepo = new LocalV7CacheRepository();
let v7RemoteRepo = new RemoteV7ProgressRepository(v7GameApi, v7CacheRepo);
let v7MissionClient: V7MissionApiClient = v7MissionApi;

export function setV7ApiClientForTesting(api: V7GameApiClient, cache?: LocalV7CacheRepository): void {
  v7RemoteRepo = new RemoteV7ProgressRepository(api, cache ?? v7CacheRepo);
}

export function setV7MissionApiClientForTesting(api: V7MissionApiClient): void {
  v7MissionClient = api;
}

export interface V7BossAttemptTelemetry {
  clockSec: number;
  damageDone: number;
  ultimateCasts?: V7UltimateCastEventDto[];
}

interface PendingCheckpointBatch {
  runId: string;
  platformIds: Set<string>;
  lastSafePos: { x: number; y: number; height: number; platformId: string };
  timer: ReturnType<typeof setTimeout> | null;
}

let pendingCheckpointBatch: PendingCheckpointBatch | null = null;
const CHECKPOINT_DEBOUNCE_MS = 350;

function getTenantAndPlayer(profile: GameProfileDto): { tenantId: string; playerId: string } {
  const auth = useAuthStore.getState();
  const tenantId = auth.activeTenant?.tenantId || 'default';
  const playerId =
    auth.activeContext?.personId || auth.user?.userId || profile.studentId || profile.id || 'guest';
  return { tenantId, playerId };
}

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
  gainFragments?: number;
  rewardCards?: string[];
  rewardHeroes?: string[];
  stars: number;
  refundSt: number;
  enemyId: string;
  enemyName: string;
  lossReason?: 'TIMEOUT' | 'COMMANDER_KO' | 'DEFEAT';
}

export interface GuideState {
  checkpoint?: TutorialCheckpoint;
  coreState: CoreTutorialState;
  coreStepId: string;
  giftOpened: boolean;
  journeyModules: Record<'J01' | 'J02' | 'J03' | 'J04' | 'J05' | 'J06', JourneyModuleStatus>;
  mastery: Record<string, LessonMasteryStatus>;
  pendingUnlockNotices: UnlockNoticeItem[];
  autoHintsEnabled: boolean;
  activeLabId: string | null;
  dismissedBattleHintKey: string | null;
}

const STORAGE_KEY = 'tk_game_state_v2';
const CURRENT_SCHEMA_VERSION = 62;

const INITIAL_JOURNEY_MODULES: GuideState['journeyModules'] = {
  J01: 'NOT_STARTED',
  J02: 'NOT_STARTED',
  J03: 'NOT_STARTED',
  J04: 'NOT_STARTED',
  J05: 'NOT_STARTED',
  J06: 'NOT_STARTED',
};

function loadPersistedState(): Record<string, unknown> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export interface GameStoreState {
  schemaVersion: number;
  startVersion: 'V62' | 'V60';

  // Authoritative Domain State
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
  missionDay: string;
  unlockedAchievements: string[];
  inboxItems: Array<{ id: string; itemId: string; quantity: number; claimed: boolean }>;
  towerFloorCleared: number;
  weeklyChallengeCleared: boolean;
  rewardClaimIds: string[];
  winningCardIds: string[];
  activeBattleTarget: string | null;
  activeBattleRewardPeriods: ReturnType<typeof rewardPeriods> | null;

  // V6.2 Guide & FTUE State
  guide: GuideState;
  tutorialReplayBackup: Record<string, unknown> | null;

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
  restartTutorial: () => void;
  exitTutorialReplay: () => void;
  resetGameProgress: () => void;
  acceptWelcomeNoCamera: () => void;
  openStarterGift: () => void;
  revealStarterGift: () => void;
  openTutorialFormationSlot: (slot: number) => boolean;
  placeTutorialHero: (slot: number, unitId: string) => boolean;
  editTutorialDeck: (cardId: string) => void;
  acknowledgeTutorialReward: () => void;
  addTutorialRewardCard: () => void;
  skipCoreTutorial: () => void;
  deferCoreTutorial: () => void;
  resumeCoreTutorial: () => void;
  setAutoHintsEnabled: (enabled: boolean) => void;
  dismissBattleHint: (key: string) => void;
  dismissUnlockNotice: (noticeId: string) => void;
  completeJourneyDemo: (moduleId: 'J03' | 'J04' | 'J05' | 'J06') => void;
  setQualityTier: (tier: QualityTier) => void;
  setReducedMotion: (v: boolean) => void;
  updateParentPolicy: (patch: Partial<ParentPolicyDto>) => void;
  toggleFeatureFlag: (key: keyof GameStoreState['featureFlags'], val: boolean) => void;

  // Missions & Quiz
  completeMissionPass: (group: MissionGroup) => void;
  claimMilestone: (points: number) => boolean;
  replaceMissionWithQuiz: (group: MissionGroup) => void;

  // Team, Cards, Equipment
  recruitCompanion: (heroId: string) => boolean;
  upgradeCompanion: (heroId: string) => boolean;
  setFormationSlot: (slot: number, unitId: string, row: 'FRONT' | 'BACK') => void;
  saveFormation: (slots: Array<{ slot: number; row: 'FRONT' | 'BACK'; unitId: string }>) => boolean;
  upgradeCard: (cardId: string) => boolean;
  saveDeck: (presetIndex: number, cardIds: string[]) => boolean;
  buyEquipment: (equipId: string) => boolean;
  equipItem: (equipId: string) => void;
  upgradeEquipment: (equipId: string) => boolean;
  breakthroughEquipment: (equipId: string) => boolean;
  buyShopSku: (sku: string, useJ?: boolean) => boolean;
  consumePotion: (amount: 10 | 30 | 50) => boolean;
  claimInboxItem: (id: string) => void;
  claimFragmentAchievement: (id: string) => void;

  // V7 Tower Climbing & Boss Arena State
  v7Progress: PlayerV7Progress;
  v7SelectedChapterId: ChapterDefinition['id'];
  v7ActiveSkinId: string;
  v7OwnedSkinIds: string[];
  v7ClimbTutorialReplay: boolean;
  v7BossPracticeReplay: boolean;
  v7Hydrated: boolean;
  v7Syncing: boolean;
  v7SyncNotice: string | null;
  v7PendingRecoveryCount: number;
  v7VictoryInfo: {
    chapterId: ChapterDefinition['id'];
    nextChapterId: ChapterDefinition['id'] | null;
    coins: number;
    exp: number;
    leveledUp?: boolean;
    newLevel?: number;
  } | null;

  // V7 Actions
  v7HydrateProgress: () => Promise<void>;
  v7RetryPendingSync: () => Promise<void>;
  v7DismissSyncNotice: () => void;
  v7SelectChapter: (chapterId: ChapterDefinition['id']) => void;
  v7StartOrContinueRun: (chapterId?: ChapterDefinition['id'], forceNew?: boolean) => Promise<void>;
  v7CompleteClimbTutorial: () => Promise<void>;
  v7ReplayClimbTutorial: () => void;
  v7RecordClimbCoins: (newlyVisitedPlatformIds: string[], lastSafePos: { x: number; y: number; height: number; platformId: string }) => void;
  v7FlushCheckpoint: () => Promise<void>;
  v7TriggerClimbSeal: (sealId: string) => Promise<void>;
  v7SelectUpgradeOption: (selectedId: string) => Promise<void>;
  v7EnterBossGate: () => Promise<void>;
  v7EquipUltimate: (ultimateId: string) => Promise<void>;
  v7StartBossAttempt: (options?: { practice?: boolean }) => Promise<void>;
  v7CompleteBossPractice: () => Promise<void>;
  v7ReplayBossPractice: () => void;
  v7TriggerBossLoot: (threshold: number) => Promise<void>;
  v7ResolveBossDefeat: (telemetry?: V7BossAttemptTelemetry) => Promise<void>;
  v7ResolveBossVictory: (telemetry?: V7BossAttemptTelemetry) => Promise<void>;
  v7AbandonRunToLobby: () => Promise<void>;
  v7EquipSkin: (skinId: string) => Promise<void>;
  v7UnlockSkin: (skinId: string) => Promise<boolean>;

  // V7 Phase 5 Mission, Quiz, Stats & Attendance State (Backend Single Source of Truth)
  v7DailyMissions: GetDailyMissionsResponse | null;
  v7ActiveAttempt: { attempt: MissionAttempt; challengeConfig: ChallengeConfig } | null;
  v7LastMissionResult: FinishMissionAttemptResponse | null;
  v7QuizSession: QuizSession | null;
  v7QuizResult: SubmitQuizSessionResponse | null;
  v7CharacterStats: CharacterStatGrowth | null;
  v7ActiveForm: ActiveForm | null;
  v7RecentClaims: RewardClaim[];
  v7MissionLoading: boolean;
  v7MissionError: string | null;
  v7LeaseConflict: AttemptLeaseConflictError | null;
  v7AttendanceHistory: Array<{
    studentId: string;
    classSessionId: string;
    note?: string;
    claim: RewardClaim;
    confirmedAt: string;
  }>;

  // V7 Phase 5 Mission, Quiz, Stats & Attendance Actions
  v7FetchDailyMissions: () => Promise<GetDailyMissionsResponse | null>;
  v7SwapDailySlot: (slotId: string) => Promise<boolean>;
  v7RecoverActiveAttempt: () => Promise<GetActiveAttemptResponse | null>;
  v7StartMissionAttempt: (
    slotId: string,
    entitlementIndex: EntitlementIndex,
    difficulty: MissionDifficulty
  ) => Promise<StartMissionAttemptResponse | null>;
  v7HeartbeatMissionAttempt: (
    attemptId: string,
    payload: HeartbeatMissionAttemptRequest
  ) => Promise<HeartbeatMissionAttemptResponse>;
  v7FinishMissionAttempt: (
    attemptId: string,
    payload: FinishMissionAttemptRequest
  ) => Promise<FinishMissionAttemptResponse | null>;
  v7RetryMissionAttempt: (
    attemptId: string,
    payload: RetryMissionAttemptRequest
  ) => Promise<RetryMissionAttemptResponse>;
  v7CancelMissionAttempt: (
    attemptId: string,
    payload: CancelMissionAttemptRequest
  ) => Promise<void>;
  v7ExpireMissionAttempt: (attemptId: string, clientElapsedMs?: number) => Promise<void>;
  v7StartQuizSession: (req: StartQuizSessionRequest) => Promise<QuizSession | null>;
  v7SubmitQuizSession: (
    sessionId: string,
    req: SubmitQuizSessionRequest
  ) => Promise<SubmitQuizSessionResponse | null>;
  v7FetchCharacterStats: () => Promise<GetCharacterStatsAndFormResponse | null>;
  v7ConfirmAttendance: (req: ConfirmAttendanceRequest) => Promise<ConfirmAttendanceResponse | null>;
  v7ClearLeaseConflict: () => void;

  // Battle & Training Lab
  startLabBattle: (labId: 'LAB-SHIELD' | 'LAB-HEAL' | 'LAB-BUFF' | 'LAB-TAUNT' | 'LAB-INTENT' | 'LAB-UPGRADE') => boolean;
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

const V62_STARTER_CARDS = ['C01', 'C04', 'C05'];

function buildInitialState(persisted: Record<string, unknown>) {
  const hasPersisted = Object.keys(persisted).length > 0;
  const rawSchema = typeof persisted.schemaVersion === 'number' ? persisted.schemaVersion : 0;
  const isLegacyV60 = hasPersisted && rawSchema < 62;
  const startVersion: 'V62' | 'V60' =
    persisted.startVersion === 'V60' || isLegacyV60 ? 'V60' : 'V62';

  const persistedProfile = persisted.profile as GameProfileDto | undefined;
  const initialXp = typeof persistedProfile?.accountXp === 'number' ? persistedProfile.accountXp : 0;
  const initialLevel = resolveAccountProgression(initialXp).level;
  const highestCleared = persistedProfile?.highestStageCleared ?? 0;

  const profile: GameProfileDto = persistedProfile
    ? {
        ...persistedProfile,
        accountXp: initialXp,
        accountLevel: initialLevel,
      }
    : {
        id: 'local-profile-1',
        studentId: 'student-1',
        visualId: 'P01',
        accountXp: 0,
        accountLevel: 1,
        highestStageCleared: 0,
        leaderboardOptIn: false,
        tutorialCompleted: false,
      };

  const ownedHeroes = (persisted.ownedHeroes as Record<string, { level: number }>) ?? {
    H01: { level: 1 },
    H02: { level: 1 },
  };
  const ownedCards =
    (persisted.ownedCards as Record<string, { level: number }>) ??
    Object.fromEntries(V62_STARTER_CARDS.map((id) => [id, { level: 1 }]));

  const formation =
    (persisted.formation as Array<{ slot: number; row: 'FRONT' | 'BACK'; unitId: string }>) ?? [
      { slot: 2, row: 'BACK', unitId: 'CH' },
    ];

  const decks =
    (persisted.decks as Array<{ presetIndex: number; name: string; cardIds: string[] }>) ?? [
      { presetIndex: 1, name: 'Tân thủ', cardIds: [] },
      { presetIndex: 2, name: 'Bộ bài 2', cardIds: [] },
      { presetIndex: 3, name: 'Bộ bài 3', cardIds: [] },
    ];

  const persistedGuide = persisted.guide as Partial<GuideState> | undefined;
  const legacyCompleted = isLegacyV60 && (highestCleared >= 1 || profile.tutorialCompleted);

  const guide: GuideState = {
    coreState: persistedGuide?.coreState ?? (legacyCompleted ? 'DONE' : 'ACTIVE'),
    coreStepId: persistedGuide?.coreStepId ?? (legacyCompleted ? 'F62.13' : 'F62.01'),
    giftOpened: persistedGuide?.giftOpened ?? legacyCompleted,
    checkpoint: { ...newTutorialCheckpoint(), ...persistedGuide?.checkpoint, pickerSlot: null },
    journeyModules: {
      ...INITIAL_JOURNEY_MODULES,
      ...(persistedGuide?.journeyModules ?? {}),
      ...(formation.length >= 2 ? { J01: 'DONE' as const } : {}),
      ...(highestCleared >= 1 ? { J02: 'DONE' as const } : {}),
    },
    mastery: persistedGuide?.mastery ?? {},
    pendingUnlockNotices: persistedGuide?.pendingUnlockNotices ?? [],
    autoHintsEnabled: persistedGuide?.autoHintsEnabled ?? true,
    activeLabId: null,
    dismissedBattleHintKey: null,
  };

  // Returning V6.0 players keep their grandfathered 12-card deck; never force it through the new 3-card core.
  if (startVersion === 'V60' && (guide.coreState === 'ACTIVE' || guide.coreState === 'PAUSED') &&
      decks.some(deck => validateDeckV62(deck.cardIds, ownedCards, highestCleared, true).valid)) {
    guide.coreState = 'SKIPPED';
    guide.coreStepId = 'F62.13';
    profile.tutorialCompleted = true;
  }
  const restoredBattle = (persisted.authoritativeBattle as BattleSnapshot | null) ?? null;
  if (!FTUE_STEPS_BY_ID.has(guide.coreStepId) || (guide.checkpoint && guide.checkpoint.version !== 1)) guide.coreState = 'PAUSED';
  const receipt = (persisted.lastBattleReceipt as BattleReceipt | null) ?? null;
  if (guide.coreState === 'ACTIVE') {
    if (['F62.03', 'F62.04', 'F62.05'].includes(guide.coreStepId)) {
      guide.coreStepId = formationStep(guide.checkpoint?.formationDraft ?? formation);
    }
    if (['F62.06', 'F62.07'].includes(guide.coreStepId)) {
      guide.coreStepId = isStarterDeck(guide.checkpoint?.deckDraft ?? decks.find(d => d.presetIndex === persisted.activeDeckIndex)?.cardIds ?? decks[0].cardIds) ? 'F62.07' : 'F62.06';
    }
    if (guide.coreStepId === 'F62.11' && !receipt && highestCleared >= 1) guide.coreStepId = 'F62.12';
    if ((restoredBattle?.round ?? 1) > 1 && guide.checkpoint) guide.checkpoint.firstTurnCompleted = true;
  }

  const { tenantId, playerId } = getTenantAndPlayer(profile);
  const v7Progress =
    v7CacheRepo.loadCachedProgress(tenantId, playerId) ?? createInitialProgress(tenantId, playerId);
  const uiPrefs = v7CacheRepo.loadUiPreferences(tenantId, playerId);
  const preferredChapter = (uiPrefs.selectedChapterId ?? persisted.v7SelectedChapterId) as
    | ChapterDefinition['id']
    | undefined;
  const v7SelectedChapterId =
    preferredChapter && v7Progress.unlockedChapterIds.includes(preferredChapter)
      ? preferredChapter
      : v7Progress.unlockedChapterIds[v7Progress.unlockedChapterIds.length - 1] ?? 'ch1_dojo';

  let initialScreen: GameScreenId = 'U04_HUB';
  if (
    persisted.screen === 'V7_CLIMBING' ||
    persisted.screen === 'V7_BOSS_GATE' ||
    persisted.screen === 'V7_BOSS_ARENA'
  ) {
    initialScreen = v7Progress.activeRun ? (persisted.screen as GameScreenId) : 'U04_HUB';
  } else if (persisted.screen === 'V7_COLLECTION') {
    initialScreen = 'V7_COLLECTION';
  }

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    startVersion,
    profile,
    wallet: (persisted.wallet as GameWalletDto) ?? { goldG: 500, attendanceJ: 0, cardFragments: 2 },
    stamina: typeof persisted.stamina === 'number' ? persisted.stamina : 100,
    policy: (persisted.policy as ParentPolicyDto) ?? {
      gameEnabled: true,
      cameraConsentGranted: false,
      cameraConsentVersion: 0,
      cameraProfile: 'P0',
      leaderboardAllowed: false,
      dailyGameplayLimitSec: 1200,
      dailyScreenLimitSec: 1800,
    },
    ownedHeroes,
    ownedCards,
    ownedEquipment: (persisted.ownedEquipment as Record<string, OwnedEquipState>) ?? {},
    decks,
    activeDeckIndex: (persisted.activeDeckIndex as number) ?? 1,
    formation,
    stageStars: (persisted.stageStars as Record<number, number>) ?? {},
    missions: (persisted.missions as MissionProgressState[]) ?? [
      { group: 'LOGIN', status: 'PASS', templateId: 'LOGIN', quizAttemptsUsed: 0, moveAttemptsUsed: 0 },
      { group: 'MOVE_L', status: 'AVAILABLE', templateId: 'V01', quizAttemptsUsed: 0, moveAttemptsUsed: 0 },
      { group: 'MOVE_M', status: 'AVAILABLE', templateId: 'V09', quizAttemptsUsed: 0, moveAttemptsUsed: 0 },
      { group: 'MOVE_H', status: 'AVAILABLE', templateId: 'V17', quizAttemptsUsed: 0, moveAttemptsUsed: 0 },
      { group: 'QUIZ_BASIC', status: 'AVAILABLE', templateId: 'QUIZ_BASIC', quizAttemptsUsed: 0, moveAttemptsUsed: 0 },
      { group: 'QUIZ_ADV', status: 'AVAILABLE', templateId: 'QUIZ_ADV', quizAttemptsUsed: 0, moveAttemptsUsed: 0 },
    ],
    dailyPoints: typeof persisted.dailyPoints === 'number' ? persisted.dailyPoints : 10,
    claimedMilestones: (persisted.claimedMilestones as number[]) ?? [],
    missionDay: (persisted.missionDay as string) ?? rewardPeriods().day,
    unlockedAchievements: (persisted.unlockedAchievements as string[]) ?? [],
    inboxItems: (persisted.inboxItems as Array<{ id: string; itemId: string; quantity: number; claimed: boolean }>) ?? [],
    towerFloorCleared: typeof persisted.towerFloorCleared === 'number' ? persisted.towerFloorCleared : 0,
    weeklyChallengeCleared: Boolean(persisted.weeklyChallengeCleared),
    rewardClaimIds: (persisted.rewardClaimIds as string[]) ?? [],
    winningCardIds: (persisted.winningCardIds as string[]) ?? [],
    guide,
    restoredBattle,
    lastBattleReceipt: receipt,
    restoredScreenParams: (persisted.screenParams as Record<string, unknown>) ?? {},
    settledBattleId: (persisted.settledBattleId as string | null) ?? receipt?.battleId ?? null,
    activeBattleTarget: (persisted.activeBattleTarget as string | null) ?? null,
    initialScreen,
    v7Progress,
    v7SelectedChapterId,
    v7ActiveSkinId: (persisted.v7ActiveSkinId as string) || 'tbot_classic',
    v7OwnedSkinIds: Array.isArray(persisted.v7OwnedSkinIds) && persisted.v7OwnedSkinIds.length > 0
      ? (persisted.v7OwnedSkinIds as string[])
      : ['tbot_classic'],
  };
}

// Share the same initialization path for a new player, replay, and restored saves.
function progressFromSave(saved: Record<string, unknown>) {
  const { restoredBattle, initialScreen, restoredScreenParams, ...progress } = buildInitialState(saved);
  return {
    ...progress,
    authoritativeBattle: restoredBattle,
    presentationBattle: restoredBattle ? structuredClone(restoredBattle) : null,
    activeBattleTarget: progress.activeBattleTarget,
    activeBattleRewardPeriods: null,
    pendingEvents: [],
    isResolvingPresentation: false,
    selectedHandSlotId: null,
    settledBattleId: progress.settledBattleId,
    lastBattleReceipt: progress.lastBattleReceipt,
    playbackRate: 1 as const,
    wsStatus: 'OPEN' as const,
    screen: initialScreen,
    screenParams: restoredScreenParams,
    navHistory: [],
    inlineError: null,
    lastRewardBanner: null,
  };
}

export const useGameStore = create<GameStoreState>((set, get) => {
  const persisted = loadPersistedState();
  const init = buildInitialState(persisted);

  const refreshDailyProgress = () => {
    const state = get();
    const today = rewardPeriods().day;
    if (state.missionDay === today) return;
    set({
      missionDay: today,
      dailyPoints: 10,
      claimedMilestones: [],
      missions: state.missions.map((mission) => ({
        ...mission,
        status: mission.group === 'LOGIN' ? 'PASS' : 'AVAILABLE',
        quizAttemptsUsed: 0,
        moveAttemptsUsed: 0,
      })),
    });
  };

  const allow = (action: TutorialAction, payload: Record<string, unknown> = {}) => tutorialAllows(get(), action, payload);
  return {
    schemaVersion: init.schemaVersion,
    startVersion: init.startVersion,
    profile: init.profile,
    wallet: init.wallet,
    stamina: init.stamina,
    staminaMax: 100,
    policy: init.policy,
    gameplayUsedSec: 0,
    screenUsedSec: 0,
    featureFlags: {
      aiCameraEnabled: false,
      monthlyBossEnabled: true,
      towerEnabled: true,
      pvpP2Enabled: false,
    },
    radarScores: INITIAL_RADAR,
    assessmentHistory: [],
    ownedHeroes: init.ownedHeroes,
    ownedCards: init.ownedCards,
    ownedEquipment: init.ownedEquipment,
    decks: init.decks,
    activeDeckIndex: init.activeDeckIndex,
    formation: init.formation,
    stageStars: init.stageStars,
    missions: init.missions,
    dailyPoints: init.dailyPoints,
    claimedMilestones: init.claimedMilestones,
    missionDay: init.missionDay,
    unlockedAchievements: init.unlockedAchievements,
    inboxItems: init.inboxItems,
    towerFloorCleared: init.towerFloorCleared,
    weeklyChallengeCleared: init.weeklyChallengeCleared,
    rewardClaimIds: init.rewardClaimIds,
    winningCardIds: init.winningCardIds,
    guide: init.guide,
    tutorialReplayBackup: (persisted.tutorialReplayBackup as Record<string, unknown>) ?? null,

    activeBattleTarget: init.activeBattleTarget,
    activeBattleRewardPeriods: null,
    authoritativeBattle: init.restoredBattle,
    presentationBattle: init.restoredBattle ? structuredClone(init.restoredBattle) : null,
    pendingEvents: [],
    isResolvingPresentation: false,
    selectedHandSlotId: null,
    playbackRate: 1,
    wsStatus: 'OPEN',
    settledBattleId: init.settledBattleId,
    lastBattleReceipt: init.lastBattleReceipt,

    screen: init.initialScreen,
    screenParams: init.restoredBattle ? { stageNumber: Number(init.restoredBattle.encounterId.replace(/^S/, '')) || 1 } : {},
    navHistory: [],
    qualityTier: 'NORMAL',
    reducedMotion: prefersReducedMotion(),
    inlineError: null,
    lastRewardBanner: null,

    v7Progress: init.v7Progress,
    v7SelectedChapterId: init.v7SelectedChapterId,
    v7ActiveSkinId: init.v7Progress.activeSkinId || init.v7ActiveSkinId,
    v7OwnedSkinIds: init.v7Progress.ownedSkinIds.length > 0 ? init.v7Progress.ownedSkinIds : init.v7OwnedSkinIds,
    v7ClimbTutorialReplay: false,
    v7BossPracticeReplay: false,
    v7Hydrated: false,
    v7Syncing: false,
    v7SyncNotice: null,
    v7PendingRecoveryCount: 0,
    v7VictoryInfo: null,

    v7DailyMissions: null,
    v7ActiveAttempt: null,
    v7LastMissionResult: null,
    v7QuizSession: null,
    v7QuizResult: null,
    v7CharacterStats: null,
    v7ActiveForm: null,
    v7RecentClaims: [],
    v7MissionLoading: false,
    v7MissionError: null,
    v7LeaseConflict: null,
    v7AttendanceHistory: [],

    v7DismissSyncNotice: () => set({ v7SyncNotice: null }),

    v7HydrateProgress: async () => {
      const s = get();
      const { tenantId, playerId } = getTenantAndPlayer(s.profile);
      set({ v7Syncing: true });
      try {
        const flushRes = await v7RemoteRepo.flushPendingRecoveryOps(tenantId, playerId);
        const { progress } = await v7RemoteRepo.hydrateProgress();
        set((prev) => {
          const nextSelected = progress.unlockedChapterIds.includes(prev.v7SelectedChapterId)
            ? prev.v7SelectedChapterId
            : progress.unlockedChapterIds[progress.unlockedChapterIds.length - 1] ?? 'ch1_dojo';
          return {
            v7Progress: progress,
            v7SelectedChapterId: nextSelected,
            v7ActiveSkinId: progress.activeSkinId,
            v7OwnedSkinIds: progress.ownedSkinIds,
            v7Hydrated: true,
            v7Syncing: false,
            v7PendingRecoveryCount: flushRes.remainingCount,
            v7SyncNotice: flushRes.conflictDetected
              ? 'Tiến trình đã được đồng bộ lại từ máy chủ.'
              : prev.v7SyncNotice,
            wallet: { ...prev.wallet, goldG: progress.coins },
            profile: {
              ...prev.profile,
              accountXp: progress.exp,
              accountLevel: progress.level,
            },
          };
        });
      } catch (err) {
        const pendingCount = v7RemoteRepo.cache.listRecoveryOps(tenantId, playerId).length;
        const notice = isV7ApiError(err) && err.code === 'CATALOG_VERSION_MISMATCH'
          ? 'Phiên bản dữ liệu trò chơi đã thay đổi. Vui lòng tải lại trang.'
          : 'Không thể kết nối máy chủ V7 — đang hiển thị dữ liệu lưu tạm.';
        set({
          v7Syncing: false,
          v7PendingRecoveryCount: pendingCount,
          v7SyncNotice: notice,
        });
      }
    },

    v7RetryPendingSync: async () => {
      await get().v7HydrateProgress();
    },

    v7SelectChapter: (chapterId) =>
      set((s) => {
        if (!s.v7Progress.unlockedChapterIds.includes(chapterId)) return s;
        const { tenantId, playerId } = getTenantAndPlayer(s.profile);
        v7RemoteRepo.cache.saveUiPreferences(tenantId, playerId, { selectedChapterId: chapterId });
        return { v7SelectedChapterId: chapterId };
      }),

    v7StartOrContinueRun: async (chapterId, forceNew = false) => {
      const s = get();
      const targetChapter = chapterId ?? s.v7SelectedChapterId;
      const existing = s.v7Progress.activeRun;
      if (!forceNew && existing && existing.chapterId === targetChapter) {
        const nextScene =
          existing.scene === 'BOSS_GATE' || existing.scene === 'ULTIMATE_EQUIP'
            ? 'V7_BOSS_GATE'
            : existing.scene === 'BOSS_COMBAT' || existing.scene === 'BOSS_PRACTICE' || existing.scene === 'BOSS_UPGRADE_SELECT'
              ? 'V7_BOSS_ARENA'
              : 'V7_CLIMBING';
        set({ v7SelectedChapterId: targetChapter, v7VictoryInfo: null, screen: nextScene, navHistory: [] });
        return;
      }

      const { tenantId, playerId } = getTenantAndPlayer(s.profile);
      if (v7RemoteRepo.cache.listRecoveryOps(tenantId, playerId).length > 0) {
        await get().v7HydrateProgress();
      }

      set({ v7Syncing: true, inlineError: null });
      try {
        const serverRunDto = await v7RemoteRepo.startRun(targetChapter);
        set((prev) => {
          const serverRun = mapRunDtoToRunContext(serverRunDto, {
            tenantId: prev.v7Progress.tenantId,
            playerId: prev.v7Progress.playerId,
            equippedUltimateId: prev.v7Progress.equippedUltimateId,
            ownedUltimateIds: prev.v7Progress.ownedUltimateIds,
            tutorialFlags: prev.v7Progress.tutorialFlags,
          });
          const nextProgress: PlayerV7Progress = {
            ...prev.v7Progress,
            revision: serverRun.revision,
            activeRun: serverRun,
            updatedAt: serverRun.updatedAt,
          };
          v7RemoteRepo.cache.cacheProgress(nextProgress);
          return {
            v7Progress: nextProgress,
            v7SelectedChapterId: targetChapter,
            v7ClimbTutorialReplay: false,
            v7BossPracticeReplay: false,
            v7VictoryInfo: null,
            v7Syncing: false,
            screen: 'V7_CLIMBING',
            navHistory: [],
          };
        });
      } catch (err) {
        set({ v7Syncing: false });
        if (isV7ApiError(err) && err.code === 'REVISION_CONFLICT') {
          set({ v7SyncNotice: 'Tiến trình đã thay đổi trên thiết bị khác — đang đồng bộ lại.' });
          await get().v7HydrateProgress();
        } else {
          set({ inlineError: isV7ApiError(err) ? err.detail : 'Không thể bắt đầu lượt leo tháp.' });
        }
      }
    },

    v7CompleteClimbTutorial: async () => {
      set({ v7ClimbTutorialReplay: false });
      try {
        const updated = await v7RemoteRepo.patchTutorialFlags({ climbDone: true });
        set({ v7Progress: updated });
      } catch (err) {
        if (isV7ApiError(err) && err.code === 'REVISION_CONFLICT') {
          await get().v7HydrateProgress();
        }
      }
    },

    v7ReplayClimbTutorial: () => {
      set({ v7ClimbTutorialReplay: true, screen: 'V7_CLIMBING' });
    },

    v7RecordClimbCoins: (newlyVisitedPlatformIds, lastSafePos) => {
      const s = get();
      const run = s.v7Progress.activeRun;
      if (!run) return;

      if (!pendingCheckpointBatch || pendingCheckpointBatch.runId !== run.runId) {
        if (pendingCheckpointBatch?.timer) {
          clearTimeout(pendingCheckpointBatch.timer);
        }
        pendingCheckpointBatch = {
          runId: run.runId,
          platformIds: new Set(newlyVisitedPlatformIds),
          lastSafePos,
          timer: null,
        };
      } else {
        for (const pid of newlyVisitedPlatformIds) {
          pendingCheckpointBatch.platformIds.add(pid);
        }
        pendingCheckpointBatch.lastSafePos = lastSafePos;
      }

      if (pendingCheckpointBatch.timer) {
        clearTimeout(pendingCheckpointBatch.timer);
      }
      pendingCheckpointBatch.timer = setTimeout(() => {
        void get().v7FlushCheckpoint();
      }, CHECKPOINT_DEBOUNCE_MS);
    },

    v7FlushCheckpoint: async () => {
      const batch = pendingCheckpointBatch;
      if (!batch) return;
      if (batch.timer) {
        clearTimeout(batch.timer);
      }
      pendingCheckpointBatch = null;

      const s = get();
      const run = s.v7Progress.activeRun;
      if (!run || run.runId !== batch.runId) return;
      const { tenantId, playerId } = getTenantAndPlayer(s.profile);
      const platformIds = Array.from(batch.platformIds);

      try {
        const res = await v7RemoteRepo.checkpointRun(tenantId, playerId, run.runId, {
          expectedRevision: run.revision,
          platformIds,
          lastSafeX: batch.lastSafePos.x,
          lastSafeY: batch.lastSafePos.y,
          bestHeight: Math.max(run.checkpoint.bestHeight, batch.lastSafePos.height),
          events: [
            {
              eventType: 'CHECKPOINT',
              clientTsMs: Date.now(),
              payload: { platformIds, lastSafePlatformId: batch.lastSafePos.platformId },
            },
          ],
        });
        set((prev) => {
          const mappedRun = mapRunDtoToRunContext(res.run, {
            tenantId: prev.v7Progress.tenantId,
            playerId: prev.v7Progress.playerId,
            equippedUltimateId: prev.v7Progress.equippedUltimateId,
            ownedUltimateIds: prev.v7Progress.ownedUltimateIds,
            tutorialFlags: prev.v7Progress.tutorialFlags,
            existingRun: prev.v7Progress.activeRun,
          });
          const nextProgress: PlayerV7Progress = {
            ...prev.v7Progress,
            revision: mappedRun.revision,
            coins: res.totalCoins,
            activeRun: mappedRun,
            updatedAt: mappedRun.updatedAt,
          };
          v7RemoteRepo.cache.cacheProgress(nextProgress);
          return {
            v7Progress: nextProgress,
            wallet: { ...prev.wallet, goldG: res.totalCoins },
          };
        });
      } catch (err) {
        if (isV7ApiError(err)) {
          if (err.code === 'REVISION_CONFLICT') {
            set({ v7SyncNotice: 'Tiến trình đã được cập nhật từ thiết bị khác — đang đồng bộ lại.' });
            await get().v7HydrateProgress();
          } else if (err.retryable) {
            set({
              v7PendingRecoveryCount: v7RemoteRepo.cache.listRecoveryOps(tenantId, playerId).length,
              v7SyncNotice: 'Mất kết nối — điểm dừng đã lưu tạm và sẽ tự đồng bộ khi có mạng.',
            });
          }
        }
      }
    },

    v7TriggerClimbSeal: async (sealId) => {
      await get().v7FlushCheckpoint();
      const s = get();
      const run = s.v7Progress.activeRun;
      if (!run) return;
      if (run.checkpoint.collectedSealIds.includes(sealId)) return;
      if (run.pendingOffer && run.pendingOffer.sourceId === sealId && !run.pendingOffer.selectedId) {
        return;
      }

      set({ v7Syncing: true });
      try {
        const offerDto = await v7RemoteRepo.createOffer(run.runId, {
          expectedRevision: run.revision,
          sourceType: 'climb_seal',
          sourceId: sealId,
        });
        const offer = mapOfferDtoToUpgradeOffer(offerDto, run.seed);
        set((prev) => {
          const curRun = prev.v7Progress.activeRun;
          if (!curRun) return { v7Syncing: false };
          const nextRun: RunContext = {
            ...curRun,
            scene: 'UPGRADE_SELECT',
            revision: offerDto.runRevision,
            pendingOffer: offer,
            offerHistory: [...curRun.offerHistory.filter((o) => o.offerId !== offer.offerId), offer],
            checkpoint: {
              ...curRun.checkpoint,
              collectedSealIds: curRun.checkpoint.collectedSealIds.includes(sealId)
                ? curRun.checkpoint.collectedSealIds
                : [...curRun.checkpoint.collectedSealIds, sealId],
            },
          };
          const nextProgress: PlayerV7Progress = {
            ...prev.v7Progress,
            revision: offerDto.runRevision,
            activeRun: nextRun,
          };
          v7RemoteRepo.cache.cacheProgress(nextProgress);
          return { v7Progress: nextProgress, v7Syncing: false };
        });
      } catch (err) {
        set({ v7Syncing: false });
        if (isV7ApiError(err) && err.code === 'REVISION_CONFLICT') {
          set({ v7SyncNotice: 'Tiến trình đã thay đổi — đang đồng bộ lại từ máy chủ.' });
          await get().v7HydrateProgress();
        } else {
          set({ inlineError: isV7ApiError(err) ? err.detail : 'Không thể tạo lựa chọn kỹ năng.' });
        }
      }
    },

    v7SelectUpgradeOption: async (selectedId) => {
      const s = get();
      const run = s.v7Progress.activeRun;
      if (!run || !run.pendingOffer) return;

      set({ v7Syncing: true });
      try {
        const serverRunDto = await v7RemoteRepo.selectOffer(
          run.runId,
          run.pendingOffer.offerId,
          run.revision,
          selectedId
        );
        set((prev) => {
          const mappedRun = mapRunDtoToRunContext(serverRunDto, {
            tenantId: prev.v7Progress.tenantId,
            playerId: prev.v7Progress.playerId,
            equippedUltimateId: prev.v7Progress.equippedUltimateId,
            ownedUltimateIds: prev.v7Progress.ownedUltimateIds,
            tutorialFlags: prev.v7Progress.tutorialFlags,
            existingRun: prev.v7Progress.activeRun,
          });
          mappedRun.pendingOffer = null;
          const nextProgress: PlayerV7Progress = {
            ...prev.v7Progress,
            revision: mappedRun.revision,
            activeRun: mappedRun,
            updatedAt: mappedRun.updatedAt,
          };
          v7RemoteRepo.cache.cacheProgress(nextProgress);
          return { v7Progress: nextProgress, v7Syncing: false };
        });
      } catch (err) {
        set({ v7Syncing: false });
        if (isV7ApiError(err) && (err.code === 'REVISION_CONFLICT' || err.code === 'OFFER_ALREADY_SELECTED')) {
          set({ v7SyncNotice: 'Lựa chọn đã được đồng bộ lại từ máy chủ.' });
          await get().v7HydrateProgress();
        } else {
          set({ inlineError: isV7ApiError(err) ? err.detail : 'Không thể áp dụng nâng cấp.' });
        }
      }
    },

    v7EnterBossGate: async () => {
      await get().v7FlushCheckpoint();
      const s = get();
      const run = s.v7Progress.activeRun;
      if (!run) return;

      set({ v7Syncing: true });
      try {
        const serverRunDto = await v7RemoteRepo.enterBossGate(run.runId, run.revision);
        set((prev) => {
          const serverRun = mapRunDtoToRunContext(serverRunDto, {
            tenantId: prev.v7Progress.tenantId,
            playerId: prev.v7Progress.playerId,
            equippedUltimateId: prev.v7Progress.equippedUltimateId,
            ownedUltimateIds: prev.v7Progress.ownedUltimateIds,
            tutorialFlags: prev.v7Progress.tutorialFlags,
            existingRun: prev.v7Progress.activeRun,
          });
          const nextProgress: PlayerV7Progress = {
            ...prev.v7Progress,
            revision: serverRun.revision,
            activeRun: serverRun,
            updatedAt: serverRun.updatedAt,
          };
          v7RemoteRepo.cache.cacheProgress(nextProgress);
          return {
            v7Progress: nextProgress,
            v7Syncing: false,
            screen: 'V7_BOSS_GATE',
          };
        });
      } catch (err) {
        set({ v7Syncing: false });
        if (isV7ApiError(err) && err.code === 'REVISION_CONFLICT') {
          set({ v7SyncNotice: 'Tiến trình đã thay đổi — đang đồng bộ lại.' });
          await get().v7HydrateProgress();
        } else {
          set({ inlineError: isV7ApiError(err) ? err.detail : 'Không thể vào Cổng Boss.' });
        }
      }
    },

    v7EquipUltimate: async (ultimateId) => {
      set({ v7Syncing: true });
      try {
        const updated = await v7RemoteRepo.equipUltimate(ultimateId);
        set({ v7Progress: updated, v7Syncing: false });
      } catch (err) {
        set({ v7Syncing: false });
        if (isV7ApiError(err) && err.code === 'REVISION_CONFLICT') {
          await get().v7HydrateProgress();
        } else {
          set({ inlineError: isV7ApiError(err) ? err.detail : 'Không thể trang bị Tuyệt kỹ.' });
        }
      }
    },

    v7StartBossAttempt: async (options) => {
      const s = get();
      const run = s.v7Progress.activeRun;
      if (!run) return;

      set({ v7Syncing: true, inlineError: null });
      try {
        const res = await v7RemoteRepo.startBossAttempt(
          run.runId,
          run.revision,
          s.v7Progress.equippedUltimateId
        );
        set((prev) => {
          const curRun = prev.v7Progress.activeRun;
          if (!curRun) return { v7Syncing: false };
          const serverRun: RunContext = {
            ...curRun,
            scene: 'BOSS_COMBAT',
            bossAttemptId: res.attemptId,
            equippedUltimateId: res.equippedUltimateId || curRun.equippedUltimateId,
            activeBuild: cloneRunBuild(curRun.climbingBuild),
            bossLootClaimedThresholds: [],
            pendingOffer: null,
            revision: res.runRevision,
            updatedAt: res.startedAt || new Date().toISOString(),
          };
          const nextProgress: PlayerV7Progress = {
            ...prev.v7Progress,
            revision: serverRun.revision,
            activeRun: serverRun,
            updatedAt: serverRun.updatedAt,
          };
          v7RemoteRepo.cache.cacheProgress(nextProgress);
          return {
            v7Progress: nextProgress,
            v7BossPracticeReplay: Boolean(options?.practice),
            v7VictoryInfo: null,
            v7Syncing: false,
            screen: 'V7_BOSS_ARENA',
          };
        });
      } catch (err) {
        set({ v7Syncing: false });
        if (isV7ApiError(err) && err.code === 'REVISION_CONFLICT') {
          set({ v7SyncNotice: 'Tiến trình đã thay đổi — đang đồng bộ lại.' });
          await get().v7HydrateProgress();
        } else {
          set({ inlineError: isV7ApiError(err) ? err.detail : 'Không thể bắt đầu trận Boss.' });
        }
      }
    },

    v7CompleteBossPractice: async () => {
      set({ v7BossPracticeReplay: false });
      try {
        const updated = await v7RemoteRepo.patchTutorialFlags({ bossPracticeDone: true });
        set({ v7Progress: updated });
      } catch (err) {
        if (isV7ApiError(err) && err.code === 'REVISION_CONFLICT') {
          await get().v7HydrateProgress();
        }
      }
    },

    v7ReplayBossPractice: () => {
      set({ v7BossPracticeReplay: true, screen: 'V7_BOSS_ARENA' });
    },

    v7TriggerBossLoot: async (threshold) => {
      const s = get();
      const run = s.v7Progress.activeRun;
      if (!run) return;
      if (run.bossLootClaimedThresholds.includes(threshold)) return;

      set({ v7Syncing: true });
      try {
        const offerDto = await v7RemoteRepo.createOffer(run.runId, {
          expectedRevision: run.revision,
          sourceType: 'boss_loot',
          sourceId: String(threshold),
        });
        const offer = mapOfferDtoToUpgradeOffer(offerDto, run.seed);
        set((prev) => {
          const curRun = prev.v7Progress.activeRun;
          if (!curRun) return { v7Syncing: false };
          const nextRun: RunContext = {
            ...curRun,
            scene: 'BOSS_UPGRADE_SELECT',
            revision: offerDto.runRevision,
            pendingOffer: offer,
            offerHistory: [...curRun.offerHistory.filter((o) => o.offerId !== offer.offerId), offer],
            bossLootClaimedThresholds: curRun.bossLootClaimedThresholds.includes(threshold)
              ? curRun.bossLootClaimedThresholds
              : [...curRun.bossLootClaimedThresholds, threshold],
          };
          const nextProgress: PlayerV7Progress = {
            ...prev.v7Progress,
            revision: offerDto.runRevision,
            activeRun: nextRun,
          };
          v7RemoteRepo.cache.cacheProgress(nextProgress);
          return { v7Progress: nextProgress, v7Syncing: false };
        });
      } catch (err) {
        set({ v7Syncing: false });
        if (isV7ApiError(err) && err.code === 'REVISION_CONFLICT') {
          await get().v7HydrateProgress();
        }
      }
    },

    v7ResolveBossDefeat: async (telemetry) => {
      const s = get();
      const run = s.v7Progress.activeRun;
      if (!run || !run.bossAttemptId) return;
      const { tenantId, playerId } = getTenantAndPlayer(s.profile);

      set({ v7Syncing: true });
      try {
        const res = await v7RemoteRepo.finishBossAttempt(
          tenantId,
          playerId,
          run.runId,
          run.bossAttemptId,
          {
            expectedRevision: run.revision,
            outcome: 'defeat',
            clockSec: telemetry?.clockSec ?? 0,
            damageDone: telemetry?.damageDone ?? 0,
            ultimateCasts: telemetry?.ultimateCasts ?? [],
            bossLootClaimedThresholds: run.bossLootClaimedThresholds,
            events: [{ eventType: 'FINISH', clientTsMs: Date.now(), payload: { outcome: 'defeat' } }],
          }
        );
        const nextProgress = res.progress
          ? mapProgressDtoToPlayerProgress(res.progress)
          : s.v7Progress;
        set({
          v7Progress: nextProgress,
          v7Syncing: false,
          wallet: { ...s.wallet, goldG: res.newCoins },
        });
      } catch (err) {
        set({ v7Syncing: false });
        if (isV7ApiError(err)) {
          if (err.code === 'REVISION_CONFLICT') {
            set({ v7SyncNotice: 'Tiến trình đã được đồng bộ lại từ máy chủ.' });
            await get().v7HydrateProgress();
          } else if (err.retryable) {
            set({
              v7PendingRecoveryCount: v7RemoteRepo.cache.listRecoveryOps(tenantId, playerId).length,
              v7SyncNotice: 'Mất kết nối — kết quả trận đấu đã lưu tạm để đồng bộ lại.',
            });
          }
        }
      }
    },

    v7ResolveBossVictory: async (telemetry) => {
      const s = get();
      const run = s.v7Progress.activeRun;
      if (!run || !run.bossAttemptId) return;
      const { tenantId, playerId } = getTenantAndPlayer(s.profile);

      set({ v7Syncing: true, inlineError: null });
      try {
        const res = await v7RemoteRepo.finishBossAttempt(
          tenantId,
          playerId,
          run.runId,
          run.bossAttemptId,
          {
            expectedRevision: run.revision,
            outcome: 'victory',
            clockSec: telemetry?.clockSec ?? 0,
            damageDone: telemetry?.damageDone ?? 0,
            ultimateCasts: telemetry?.ultimateCasts ?? [],
            bossLootClaimedThresholds: run.bossLootClaimedThresholds,
            events: [{ eventType: 'FINISH', clientTsMs: Date.now(), payload: { outcome: 'victory' } }],
          }
        );
        const nextProgress = res.progress
          ? mapProgressDtoToPlayerProgress(res.progress)
          : s.v7Progress;
        const nextChapterId = res.unlockedChapterId ?? null;
        set((prev) => ({
          v7Progress: nextProgress,
          v7SelectedChapterId: nextChapterId ?? run.chapterId,
          v7Syncing: false,
          v7VictoryInfo: {
            chapterId: run.chapterId,
            nextChapterId,
            coins: res.rewardCoins,
            exp: res.rewardExp,
            leveledUp: res.leveledUp,
            newLevel: res.newLevel,
          },
          wallet: { ...prev.wallet, goldG: res.newCoins },
          profile: {
            ...prev.profile,
            accountXp: res.newExp,
            accountLevel: res.newLevel,
          },
        }));
      } catch (err) {
        set({ v7Syncing: false });
        if (isV7ApiError(err)) {
          if (err.code === 'REVISION_CONFLICT') {
            set({ v7SyncNotice: 'Tiến trình đã được đồng bộ lại từ máy chủ.' });
            await get().v7HydrateProgress();
          } else if (err.code === 'VERIFICATION_REJECTED') {
            set({ inlineError: err.detail || 'Kết quả trận đấu không hợp lệ theo máy chủ.' });
            await get().v7HydrateProgress();
          } else if (err.retryable) {
            set({
              v7PendingRecoveryCount: v7RemoteRepo.cache.listRecoveryOps(tenantId, playerId).length,
              v7SyncNotice: 'Mất kết nối — kết quả chiến thắng đã được lưu tạm để xác thực lại khi có mạng.',
            });
          } else {
            set({ inlineError: err.detail });
          }
        }
      }
    },

    v7AbandonRunToLobby: async () => {
      const run = get().v7Progress.activeRun;
      if (pendingCheckpointBatch?.timer) {
        clearTimeout(pendingCheckpointBatch.timer);
      }
      pendingCheckpointBatch = null;
      if (run) {
        try {
          await v7RemoteRepo.abandonRun(run.runId);
        } catch {
          // Non-blocking: return to lobby even if offline
        }
      }
      set({ screen: 'U04_HUB', navHistory: [], v7VictoryInfo: null });
    },

    v7EquipSkin: async (skinId) => {
      set({ v7Syncing: true });
      try {
        const updated = await v7RemoteRepo.equipSkin(skinId);
        set({
          v7Progress: updated,
          v7ActiveSkinId: updated.activeSkinId,
          v7OwnedSkinIds: updated.ownedSkinIds,
          v7Syncing: false,
        });
      } catch (err) {
        set({
          v7Syncing: false,
          inlineError: isV7ApiError(err) ? err.detail : 'Không thể trang bị ngoại hình.',
        });
      }
    },

    v7UnlockSkin: async (skinId) => {
      set({ v7Syncing: true, inlineError: null });
      try {
        const updated = await v7RemoteRepo.unlockSkin(skinId);
        const skin = V7_SKINS.find((sk) => sk.id === skinId);
        set((prev) => ({
          v7Progress: updated,
          v7ActiveSkinId: updated.activeSkinId,
          v7OwnedSkinIds: updated.ownedSkinIds,
          wallet: { ...prev.wallet, goldG: updated.coins },
          v7Syncing: false,
          lastRewardBanner: skin ? `Đã mở khóa ${skin.name}!` : 'Đã mở khóa ngoại hình mới!',
        }));
        return true;
      } catch (err) {
        set({
          v7Syncing: false,
          inlineError: isV7ApiError(err) ? err.detail : 'Không thể mở khóa ngoại hình này.',
        });
        return false;
      }
    },

    v7ClearLeaseConflict: () => set({ v7LeaseConflict: null }),

    v7FetchDailyMissions: async () => {
      set({ v7MissionLoading: true, v7MissionError: null });
      try {
        const res = await v7MissionClient.getDailyMissions();
        set({
          v7DailyMissions: res,
          v7ActiveForm: res.activeForm,
          v7MissionLoading: false,
        });
        return res;
      } catch (err) {
        const msg = isV7ApiError(err) ? err.detail : 'Không thể tải danh sách nhiệm vụ ngày.';
        set({ v7MissionLoading: false, v7MissionError: msg });
        return null;
      }
    },

    v7SwapDailySlot: async (slotId) => {
      const current = get().v7DailyMissions;
      if (!current) return false;
      set({ v7MissionLoading: true, v7MissionError: null, inlineError: null });
      try {
        const res = await v7MissionClient.swapDailySlot({
          dailyAssignmentId: current.assignment.slots.find((sl) => sl.slotId === slotId)?.dailyAssignmentId ?? '',
          slotId,
          idempotencyKey: createIdempotencyKey(`swap:${slotId}`),
        });
        set((prev) => ({
          v7DailyMissions: prev.v7DailyMissions
            ? { ...prev.v7DailyMissions, assignment: res.assignment }
            : prev.v7DailyMissions,
          v7MissionLoading: false,
          lastRewardBanner: 'Đã đổi nhiệm vụ ngày thành công!',
        }));
        return true;
      } catch (err) {
        const msg = isV7ApiError(err) ? err.detail : 'Không thể đổi nhiệm vụ.';
        set({ v7MissionLoading: false, v7MissionError: msg, inlineError: msg });
        return false;
      }
    },

    v7RecoverActiveAttempt: async () => {
      try {
        const scope = getTenantAndPlayer(get().profile);
        const key = 'v7.pendingFinish:' + scope.tenantId + ':' + scope.playerId;
        let pending: { attempt: MissionAttempt; challengeConfig: ChallengeConfig; payload: FinishMissionAttemptRequest } | null = null;
        try {
          const saved = typeof window !== 'undefined' ? window.sessionStorage.getItem(key) : null;
          if (saved) pending = JSON.parse(saved);
        } catch { /* Storage unavailable or corrupt. Server recovery still applies. */ }
        if (pending?.attempt?.attemptId && pending.payload?.idempotencyKey && pending.challengeConfig) {
          set({ v7ActiveAttempt: { attempt: pending.attempt, challengeConfig: pending.challengeConfig } });
          if (await get().v7FinishMissionAttempt(pending.attempt.attemptId, pending.payload)) return null;
          return null; // Preserve uncertain submission until a later recovery attempt.
        }
        const res = await v7MissionClient.getActiveAttempt();
        if (res.attempt && res.challengeConfig) {
          set({ v7ActiveAttempt: { attempt: res.attempt, challengeConfig: res.challengeConfig } });
        } else {
          set({ v7ActiveAttempt: null });
        }
        return res;
      } catch {
        return null;
      }
    },

    v7StartMissionAttempt: async (slotId, entitlementIndex, difficulty) => {
      const identity = getTenantAndPlayer(get().profile);
      try {
        const saved = typeof window !== 'undefined' && window.sessionStorage.getItem(
          'v7.pendingFinish:' + identity.tenantId + ':' + identity.playerId);
        if (saved) {
          await get().v7RecoverActiveAttempt();
          set({ inlineError: 'Đã kiểm tra lại kết quả trước đó. Hãy chọn nhiệm vụ sau khi có xác nhận.' });
          return null;
        }
      } catch { /* Server remains authoritative if local storage is unavailable. */ }
      const current = get().v7DailyMissions;
      const slot = current?.assignment.slots.find((s) => s.slotId === slotId);
      if (!current || !slot) {
        set({ inlineError: 'Không tìm thấy nhiệm vụ hợp lệ.' });
        return null;
      }
      const expectedRevision = current.assignment.revision ?? 0;
      set({ v7MissionLoading: true, v7MissionError: null, v7LeaseConflict: null, inlineError: null });
      try {
        const res = await v7MissionClient.startMissionAttempt({
          dailyAssignmentId: slot.dailyAssignmentId,
          slotId,
          entitlementIndex,
          difficulty,
          deviceId: getOrCreateV7DeviceId(),
          expectedRevision,
          idempotencyKey: createIdempotencyKey(`start:${slotId}:${entitlementIndex}`),
        });
        set({
          v7ActiveAttempt: { attempt: res.attempt, challengeConfig: res.challengeConfig },
          v7LastMissionResult: null,
          v7MissionLoading: false,
        });
        return res;
      } catch (err) {
        const rawErr = isV7ApiError(err) ? err.raw : err;
        const conflict = parseLeaseConflictError(rawErr);
        if (conflict || (isV7ApiError(err) && err.code === 'ATTEMPT_LEASE_CONFLICT')) {
          const fallbackConflict: AttemptLeaseConflictError = conflict ?? {
            code: 'ATTEMPT_LEASE_CONFLICT',
            httpStatus: 409,
            activeAttemptId: '',
            activeDeviceId: 'other-device',
            leaseExpiresAt: '',
          };
          set({
            v7MissionLoading: false,
            v7LeaseConflict: fallbackConflict,
            inlineError: 'Nhiệm vụ đang được thực hiện trên thiết bị khác.',
          });
          return null;
        }
        const msg = isV7ApiError(err) ? err.detail : 'Không thể bắt đầu nhiệm vụ.';
        set({ v7MissionLoading: false, v7MissionError: msg, inlineError: msg });
        return null;
      }
    },

    v7HeartbeatMissionAttempt: async (attemptId, payload) => {
      const res = await v7MissionClient.heartbeatMissionAttempt(attemptId, payload);
      set((prev) =>
        prev.v7ActiveAttempt && prev.v7ActiveAttempt.attempt.attemptId === attemptId
          ? {
              v7ActiveAttempt: {
                ...prev.v7ActiveAttempt,
                attempt: {
                  ...prev.v7ActiveAttempt.attempt,
                  lease: res.lease,
                  accountedElapsedMs: res.accountedElapsedMs,
                },
              },
            }
          : prev
      );
      return res;
    },

    v7FinishMissionAttempt: async (attemptId, payload) => {
      set({ v7MissionLoading: true, v7MissionError: null, inlineError: null });
      try {
        const identity = getTenantAndPlayer(get().profile);
        const samePlayer = () => {
          const current = getTenantAndPlayer(get().profile);
          return current.tenantId === identity.tenantId && current.playerId === identity.playerId;
        };
        const journalKey = 'v7.pendingFinish:' + identity.tenantId + ':' + identity.playerId;
        const active = get().v7ActiveAttempt;
        if (active?.attempt.attemptId === attemptId && typeof window !== 'undefined') {
          try { window.sessionStorage.setItem(journalKey, JSON.stringify({ ...active, payload })); }
          catch { /* Private browsing may disable storage. In-memory replay remains available. */ }
        }
        const submit = () => v7MissionClient.finishMissionAttempt(attemptId, payload);
        const res = await submit().catch((error: unknown) => {
          // A lost response can hide a committed reward. Replay the identical request once.
          if (!isV7ApiError(error) || error.code !== 'NETWORK_ERROR' || !samePlayer() ||
              get().v7ActiveAttempt?.attempt.attemptId !== attemptId) throw error;
          return submit();
        });
        if (!samePlayer() || get().v7ActiveAttempt?.attempt.attemptId !== attemptId) {
          set({ v7MissionLoading: false });
          return null;
        }
        if (typeof window !== 'undefined') {
          try { window.sessionStorage.removeItem(journalKey); } catch { /* optional storage */ }
        }
        if (res.result.passed) {
          gameAudio.playCue('REWARD');
        }
        const reward = res.result.rewards;
        const banner = res.result.passed
          ? `Hoàn thành! +${reward.coins} G · +${reward.exp} XP`
          : `Chưa đạt (${res.result.verificationReason}). Lượt thưởng chưa bị trừ.`;
        set((prev) => ({
          v7ActiveAttempt: null,
          v7LastMissionResult: res,
          v7CharacterStats: res.updatedStats ?? prev.v7CharacterStats,
          v7ActiveForm: res.updatedForm ?? prev.v7ActiveForm,
          v7DailyMissions: prev.v7DailyMissions
            ? {
                ...prev.v7DailyMissions,
                quotasBySlot: {
                  ...prev.v7DailyMissions.quotasBySlot,
                  [res.attempt.slotId]: res.updatedQuota,
                },
                activeForm: res.updatedForm ?? prev.v7DailyMissions.activeForm,
              }
            : prev.v7DailyMissions,
          v7MissionLoading: false,
          lastRewardBanner: res.result.passed ? banner : null,
        }));
        await Promise.allSettled([
          get().v7FetchDailyMissions(),
          get().v7FetchCharacterStats(),
          get().v7HydrateProgress(),
        ]);
        return res;
      } catch (err) {
        const msg = isV7ApiError(err) ? err.detail : 'Không thể xác thực kết quả nhiệm vụ.';
        set({ v7MissionLoading: false, v7MissionError: msg, inlineError: msg });
        return null;
      }
    },

    v7RetryMissionAttempt: async (attemptId, payload) => {
      const res = await v7MissionClient.retryMissionAttempt(attemptId, payload);
      set((prev) =>
        prev.v7ActiveAttempt && prev.v7ActiveAttempt.attempt.attemptId === attemptId
          ? {
              v7ActiveAttempt: {
                ...prev.v7ActiveAttempt,
                attempt: res.attempt,
              },
            }
          : prev
      );
      return res;
    },

    v7CancelMissionAttempt: async (attemptId, payload) => {
      set({ v7MissionLoading: true });
      try {
        await v7MissionClient.cancelMissionAttempt(attemptId, payload);
        set((state) => state.v7ActiveAttempt?.attempt.attemptId === attemptId
          ? { v7ActiveAttempt: null } : {});
      } catch (error) {
        set({ inlineError: 'Chưa xác nhận được việc thoát. Hãy kiểm tra lại lượt tập khi có mạng.' });
        throw error;
      } finally {
        set({ v7MissionLoading: false });
        await get().v7FetchDailyMissions();
      }
    },

    v7ExpireMissionAttempt: async (attemptId, clientElapsedMs) => {
      set({ v7MissionLoading: true });
      try {
        await v7MissionClient.expireMissionAttempt(attemptId, {
          attemptId,
          deviceId: getOrCreateV7DeviceId(),
          clientElapsedMs,
        });
      } finally {
        set({ v7ActiveAttempt: null, v7MissionLoading: false });
        await get().v7FetchDailyMissions();
      }
    },

    v7StartQuizSession: async (req) => {
      set({ v7MissionLoading: true, v7MissionError: null, v7QuizResult: null, inlineError: null });
      try {
        const res = await v7MissionClient.startQuizSession(req);
        set({ v7QuizSession: res.session, v7MissionLoading: false });
        return res.session;
      } catch (err) {
        const msg = isV7ApiError(err) ? err.detail : 'Không thể khởi tạo phiên Quiz.';
        set({ v7MissionLoading: false, v7MissionError: msg, inlineError: msg });
        return null;
      }
    },

    v7SubmitQuizSession: async (sessionId, req) => {
      set({ v7MissionLoading: true, v7MissionError: null, inlineError: null });
      try {
        const res = await v7MissionClient.submitQuizSession(sessionId, req);
        if (res.session.status === 'PASSED') {
          gameAudio.playCue(res.unlockedEntitlement ? 'ACHIEVEMENT' : 'REWARD');
        }
        set({
          v7QuizSession: res.session,
          v7QuizResult: res,
          v7MissionLoading: false,
          lastRewardBanner: res.unlockedEntitlement
            ? 'Mở khóa +1 lượt thưởng nhiệm vụ thành công!'
            : res.rewardClaim
              ? `Hoàn thành Quiz! +${res.rewardClaim.coinsDelta} G · +${res.rewardClaim.expDelta} XP`
              : null,
        });
        await Promise.allSettled([
          get().v7FetchDailyMissions(),
          get().v7FetchCharacterStats(),
          get().v7HydrateProgress(),
        ]);
        return res;
      } catch (err) {
        const msg = isV7ApiError(err) ? err.detail : 'Không thể nộp bài Quiz.';
        set({ v7MissionLoading: false, v7MissionError: msg, inlineError: msg });
        return null;
      }
    },

    v7FetchCharacterStats: async () => {
      set({ v7MissionLoading: true, v7MissionError: null });
      try {
        const res = await v7MissionClient.getCharacterStatsAndForm();
        set({
          v7CharacterStats: res.stats,
          v7ActiveForm: res.activeForm,
          v7RecentClaims: res.recentClaims,
          v7MissionLoading: false,
        });
        return res;
      } catch (err) {
        const msg = isV7ApiError(err) ? err.detail : 'Không thể tải chỉ số nhân vật.';
        set({ v7MissionLoading: false, v7MissionError: msg });
        return null;
      }
    },

    v7ConfirmAttendance: async (req) => {
      set({ v7MissionLoading: true, v7MissionError: null, inlineError: null });
      try {
        const res = await v7MissionClient.confirmAttendance(req);
        gameAudio.playCue('REWARD');
        set((prev) => ({
          v7ActiveForm: res.updatedForm,
          v7MissionLoading: false,
          lastRewardBanner: `Đã xác nhận điểm danh! +${res.rewardClaim.coinsDelta} G · +${res.rewardClaim.expDelta} XP`,
          v7AttendanceHistory: [
            {
              studentId: req.studentId,
              classSessionId: req.classSessionId,
              note: req.note,
              claim: res.rewardClaim,
              confirmedAt: res.rewardClaim.createdAt,
            },
            ...prev.v7AttendanceHistory,
          ].slice(0, 30),
        }));
        await Promise.allSettled([
          get().v7FetchDailyMissions(),
          get().v7FetchCharacterStats(),
        ]);
        return res;
      } catch (err) {
        const msg = isV7ApiError(err) ? err.detail : 'Không thể xác nhận điểm danh.';
        set({ v7MissionLoading: false, v7MissionError: msg, inlineError: msg });
        return null;
      }
    },

    navigate: (screen, params = {}) => {
      const isLegacyFtueScreen = ['U01_WELCOME', 'U14_FORMATION', 'U20_DECK_BUILDER'].includes(get().screen);
      if (isLegacyFtueScreen && !screen.startsWith('V7_') && screen !== 'U04_HUB' && !allow('navigate', { screen })) return;
      refreshDailyProgress();
      gameAudio.playCue('UI_TAP');
      const TOP_TABS: GameScreenId[] = ['U04_HUB', 'U05_MISSIONS', 'U12_COMMANDER', 'V7_COLLECTION'];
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
      if (!allow('navigate', { screen: fallback })) { get().deferCoreTutorial(); return; }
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

    restartTutorial: () => {
      const s = get();
      if (s.tutorialReplayBackup) return;
      const backup = structuredClone(gameSave(s));
      if (typeof window !== 'undefined') {
        try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...backup, tutorialReplayBackup: backup })); }
        catch { set({ inlineError: 'Chưa lưu được tiến trình gốc. Hãy giải phóng bộ nhớ rồi thử lại.' }); return; }
      }
      set({ ...progressFromSave({}), policy: s.policy, tutorialReplayBackup: backup, screen: 'U01_WELCOME' });
    },

    exitTutorialReplay: () => {
      const s = get();
      if (!s.tutorialReplayBackup) return;
      set({
        ...progressFromSave(s.tutorialReplayBackup),
        policy: s.policy,
        tutorialReplayBackup: null,
        screen: (s.tutorialReplayBackup.authoritativeBattle as BattleSnapshot | null)?.phase && (s.tutorialReplayBackup.authoritativeBattle as BattleSnapshot).phase !== 'TERMINAL' ? 'U28_BATTLE' : 'U04_HUB',
        lastRewardBanner: 'Đã trở về tiến trình của bạn.',
      });
    },

    resetGameProgress: () => {
      const s = get();
      // Keep parental restrictions and today's timers; resetting is not a time-limit bypass.
      set({ ...progressFromSave({}), policy: s.policy, tutorialReplayBackup: null,
        radarScores: structuredClone(INITIAL_RADAR), assessmentHistory: [], screen: 'U01_WELCOME' });
    },

    completeTutorial: () => {
      if (get().tutorialReplayBackup) { get().exitTutorialReplay(); return; }
      gameAudio.playCue('ACHIEVEMENT');
      set((s) => ({
        profile: { ...s.profile, tutorialCompleted: true },
        guide: { ...s.guide, coreState: 'DONE', coreStepId: 'F62.13' },
        screen: 'U04_HUB',
      }));
    },

    acceptWelcomeNoCamera: () => {
      gameAudio.playCue('UI_CONFIRM');
      set((s) => ({
        policy: s.tutorialReplayBackup ? s.policy : { ...s.policy, cameraConsentGranted: false },
        guide: s.guide.coreState === 'ACTIVE' && s.guide.coreStepId === 'F62.01'
          ? { ...s.guide, coreStepId: 'F62.02' }
          : s.guide,
      }));
    },

    openStarterGift: () => {
      if (get().guide.coreState !== 'ACTIVE' || get().guide.coreStepId !== 'F62.02' || !get().guide.checkpoint?.giftRevealed) return;
      gameAudio.playCue('UI_CONFIRM');
      set((s) => ({
        guide: {
          ...s.guide,
          giftOpened: true,
          coreStepId: s.guide.coreState === 'ACTIVE' && s.guide.coreStepId === 'F62.02' ? 'F62.03' : s.guide.coreStepId,
        },
        screen: 'U14_FORMATION',
        inlineError: null,
      }));
    },

    revealStarterGift: () => {
      const s = get();
      if (s.guide.coreState !== 'ACTIVE' || s.guide.coreStepId !== 'F62.02' || s.guide.checkpoint?.giftRevealed) return;
      gameAudio.playCue('CHEST_OPEN');
      set({ guide: { ...s.guide, checkpoint: { ...newTutorialCheckpoint(), ...s.guide.checkpoint, giftRevealed: true } } });
    },
    openTutorialFormationSlot: slot => {
      if (get().guide.coreState !== 'ACTIVE' || !['F62.03','F62.04'].includes(get().guide.coreStepId)) return false;
      if (!allow('formation.open', { slot })) return false;
      set(s => ({ guide: { ...s.guide, checkpoint: { ...newTutorialCheckpoint(), ...s.guide.checkpoint, pickerSlot: slot } } }));
      return true;
    },
    placeTutorialHero: (slot, unitId) => {
      const s = get();
      if (s.guide.coreState !== 'ACTIVE' || !['F62.03','F62.04'].includes(s.guide.coreStepId)) return false;
      if (!allow('formation.place', { slot, unitId }) || !s.ownedHeroes[unitId] || s.guide.checkpoint?.pickerSlot !== slot) return false;
      const draft = s.guide.checkpoint?.formationDraft ?? s.formation;
      const next: FormationSlot[] = [...draft.filter(f => f.slot !== slot && f.unitId !== unitId), { slot, unitId, row: slot < 2 ? 'FRONT' as const : 'BACK' as const }].sort((a,b) => a.slot-b.slot);
      set({ guide: { ...s.guide, coreStepId: formationStep(next), checkpoint: { ...newTutorialCheckpoint(), ...s.guide.checkpoint, formationDraft: next, pickerSlot: null } }, inlineError: null });
      return true;
    },
    editTutorialDeck: cardId => {
      const s = get();
      if (s.guide.coreState !== 'ACTIVE' || !['F62.06','F62.07'].includes(s.guide.coreStepId)) return;
      if (!allow('deck.edit', { cardId }) || !s.ownedCards[cardId]) return;
      const ids = s.guide.checkpoint?.deckDraft ?? s.decks.find(d => d.presetIndex === s.activeDeckIndex)?.cardIds ?? [];
      const next = ids.includes(cardId) ? ids.filter(id => id !== cardId) : [...ids, cardId];
      set({ guide: { ...s.guide, coreStepId: isStarterDeck(next) ? 'F62.07' : 'F62.06', checkpoint: { ...newTutorialCheckpoint(), ...s.guide.checkpoint, deckDraft: next } } });
    },
    acknowledgeTutorialReward: () => {
      const s = get();
      if (s.guide.coreState !== 'ACTIVE' || s.guide.coreStepId !== 'F62.11' || s.lastBattleReceipt?.outcome !== 'WIN' || s.lastBattleReceipt.stageNumber !== 1) return;
      set({ guide: { ...s.guide, coreStepId: 'F62.12', checkpoint: { ...newTutorialCheckpoint(), ...s.guide.checkpoint, deckDraft: [...(s.decks.find(d => d.presetIndex === s.activeDeckIndex)?.cardIds ?? [])] } } });
    },
    addTutorialRewardCard: () => {
      const s = get();
      if (s.guide.coreState !== 'ACTIVE' || s.guide.coreStepId !== 'F62.12' || !s.ownedCards.C02) return;
      const ids = s.guide.checkpoint?.deckDraft ?? s.decks.find(d => d.presetIndex === s.activeDeckIndex)?.cardIds ?? [];
      set({ guide: { ...s.guide, checkpoint: { ...newTutorialCheckpoint(), ...s.guide.checkpoint, deckDraft: ids.includes('C02') ? ids : [...ids, 'C02'] } } });
    },

    skipCoreTutorial: () => {
      if (get().tutorialReplayBackup) { get().exitTutorialReplay(); return; }
      gameAudio.playCue('UI_CONFIRM');
      set((s) => {
        const hasValidFormation = s.formation.some((f) => f.unitId === 'CH') && s.formation.length >= 2;
        const nextFormation = hasValidFormation
          ? s.formation
          : [
              { slot: 0, row: 'FRONT' as const, unitId: 'H02' },
              { slot: 1, row: 'FRONT' as const, unitId: 'H01' },
              { slot: 2, row: 'BACK' as const, unitId: 'CH' },
            ];

        const activeDeck = s.decks.find((d) => d.presetIndex === s.activeDeckIndex) ?? s.decks[0];
        const deckCheck = validateDeckV62(activeDeck.cardIds, s.ownedCards, s.profile.highestStageCleared, s.startVersion === 'V60');
        const nextDecks = s.profile.highestStageCleared >= 1 || deckCheck.valid
          ? s.decks
          : s.decks.map((d) =>
              d.presetIndex === s.activeDeckIndex
                ? { ...d, cardIds: buildSuggestedDeck(s.ownedCards, s.profile.highestStageCleared) }
                : d,
            );

        return {
          formation: nextFormation,
          decks: nextDecks,
          profile: { ...s.profile, tutorialCompleted: true },
          guide: {
            ...s.guide,
            coreState: 'SKIPPED',
            giftOpened: true,
            journeyModules: {
              ...s.guide.journeyModules,
              J01: 'DONE',
            },
          },
          screen: s.authoritativeBattle && s.authoritativeBattle.phase !== 'TERMINAL' ? 'U28_BATTLE' : 'U04_HUB',
          inlineError: null,
        };
      });
    },

    deferCoreTutorial: () => {
      if (get().tutorialReplayBackup) { get().exitTutorialReplay(); return; }
      set((s) => ({
        guide: { ...s.guide, coreState: 'PAUSED' },
        screen: 'U04_HUB',
        inlineError: null,
      }));
    },

    resumeCoreTutorial: () => {
      set((s) => {
        const hasBattle = s.authoritativeBattle && s.authoritativeBattle.phase !== 'TERMINAL';
        const stepId = hasBattle ? s.guide.coreStepId : (s.guide.coreStepId === 'F62.09' || s.guide.coreStepId === 'F62.10') ? 'F62.08' : s.guide.coreStepId;
        const step = FTUE_STEPS_BY_ID.get(stepId);
        if (!step) return { inlineError: 'Phiên hướng dẫn này cần được cập nhật. Bạn vẫn có thể tự chơi hoặc tập lại trong Cài đặt.' };
        return {
          guide: { ...s.guide, coreState: 'ACTIVE', coreStepId: stepId, checkpoint: { ...newTutorialCheckpoint(), ...s.guide.checkpoint, pickerSlot: null } },
          screen: hasBattle ? 'U28_BATTLE' : (step?.screenId as GameScreenId) ?? 'U01_WELCOME',
          inlineError: null,
        };
      });
    },

    setAutoHintsEnabled: (enabled) =>
      set((s) => ({ guide: { ...s.guide, autoHintsEnabled: enabled } })),

    dismissBattleHint: (key) =>
      set((s) => ({ guide: { ...s.guide, dismissedBattleHintKey: key } })),

    dismissUnlockNotice: (noticeId) =>
      set((s) => ({
        guide: {
          ...s.guide,
          pendingUnlockNotices: s.guide.pendingUnlockNotices.filter((n) => n.noticeId !== noticeId),
        },
      })),

    completeJourneyDemo: (moduleId) => {
      gameAudio.playCue('UI_CONFIRM');
      set((s) => ({
        guide: {
          ...s.guide,
          journeyModules: {
            ...s.guide.journeyModules,
            [moduleId]: s.guide.journeyModules[moduleId] === 'DONE' ? 'DONE' : 'DEMO_DONE',
          },
        },
        lastRewardBanner: 'Đã hoàn thành tập mẫu (không thay đổi vật phẩm thật).',
      }));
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

    completeMissionPass: (group) => {
      if (!allow('progress.change')) return;
      refreshDailyProgress();
      set((s) => {
        const m = s.missions.find((x) => x.group === group);
        if (!m || m.status === 'PASS') return s;
        const gCfg = GAME_CATALOG.missions.groups.find((x) => x.group === group);
        const pts = gCfg?.points ?? 10;
        const rewG = gCfg?.rewardG ?? 30;
        const rewXp = gCfg?.rewardXp ?? 10;
        const nextPts = Math.min(100, s.dailyPoints + pts);

        // H08-A AUTO_CREDIT milestones atomically
        const newlyReached = GAME_CATALOG.missions.milestones.filter(
          (ms) => nextPts >= ms.points && !s.claimedMilestones.includes(ms.points),
        );
        let autoG = 0;
        let autoFrag = 0;
        let autoSt = 0;
        const nextClaimed = [...s.claimedMilestones];
        for (const ms of newlyReached) {
          nextClaimed.push(ms.points);
          autoG += ms.rewardG;
          if (ms.item === 'CARD_FRAGMENT') autoFrag += ms.qty ?? 2;
          if (ms.item === 'ST_POTION_SMALL') autoSt += 10;
        }

        const unlockHint =
          newlyReached.length > 0
            ? ` · Tự nhận mốc ${newlyReached.map((ms) => `${ms.points}đ`).join(', ')} (+${autoG} G${autoFrag > 0 ? `, +${autoFrag} mảnh` : ''}${autoSt > 0 ? `, +${autoSt} ST` : ''})`
            : '';
        const nextXp = s.profile.accountXp + rewXp;
        const nextLevel = resolveAccountProgression(nextXp).level;
        const leveledUp = nextLevel > s.profile.accountLevel;
        const levelUpHint = leveledUp ? ` · Lên cấp Lv.${nextLevel}!` : '';
        gameAudio.playCue('REWARD');
        if (leveledUp) {
          gameAudio.playCue('ACHIEVEMENT');
        }
        return {
          missions: s.missions.map((x) => (x.group === group ? { ...x, status: 'PASS' } : x)),
          dailyPoints: nextPts,
          claimedMilestones: nextClaimed,
          wallet: {
            ...s.wallet,
            goldG: s.wallet.goldG + rewG + autoG,
            cardFragments: Math.min(999, s.wallet.cardFragments + autoFrag),
          },
          stamina: Math.min(s.staminaMax, s.stamina + autoSt),
          profile: {
            ...s.profile,
            accountXp: nextXp,
            accountLevel: nextLevel,
          },
          guide: group === 'QUIZ_BASIC' || group === 'QUIZ_ADV'
            ? { ...s.guide, journeyModules: { ...s.guide.journeyModules, J03: 'DONE' } }
            : s.guide,
          lastRewardBanner: `+${rewG} G, +${rewXp} XP${unlockHint}${levelUpHint}`,
        };
      });
    },

    claimMilestone: (points) => {
      if (!allow('progress.change')) return false;
      // Retained for legacy API compatibility; AUTO_CREDIT already grants milestones on dailyPoints increase
      const s = get();
      if (s.claimedMilestones.includes(points)) return false;
      const ms = GAME_CATALOG.missions.milestones.find((m) => m.points === points);
      if (!ms || s.dailyPoints < ms.points) return false;
      return true;
    },

    replaceMissionWithQuiz: (group) =>
      set((s) => ({
        missions: s.missions.map((x) => (x.group === group ? { ...x, status: 'REPLACED' } : x)),
      })),

    recruitCompanion: (heroId) => {
      if (!allow('progress.change')) return false;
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
      if (!allow('progress.change')) return false;
      const s = get();
      const cur = s.ownedHeroes[heroId];
      if (!cur) return false;
      const costG = 140 + 60 * (cur.level - 1);
      const cap = GAME_CATALOG.companions.levelCapsByStage.reduce(
        (acc, t) => (s.profile.highestStageCleared >= t.minStageCleared ? t.maxLevel : acc),
        3,
      );
      if (cur.level >= cap || s.wallet.goldG < costG) {
        set({ inlineError: cur.level >= cap ? `Đã đạt giới hạn cấp ${cap} theo ải.` : 'Không đủ G.' });
        return false;
      }
      gameAudio.playCue('UPGRADE');
      set({
        wallet: { ...s.wallet, goldG: s.wallet.goldG - costG },
        ownedHeroes: { ...s.ownedHeroes, [heroId]: { level: cur.level + 1 } },
        guide: { ...s.guide, journeyModules: { ...s.guide.journeyModules, J06: 'DONE' } },
        inlineError: null,
      });
      return true;
    },

    setFormationSlot: (slot, unitId, row) => {
      const current = get();
      const optionalRewardHero = current.guide.coreState === 'ACTIVE' && current.guide.coreStepId === 'F62.12' && slot === 3 && unitId === 'H03' && row === 'BACK' && current.ownedHeroes.H03;
      if (!optionalRewardHero && !allow('progress.change')) return;
      if (slot < 0 || slot > 3 || row !== (slot < 2 ? 'FRONT' : 'BACK') || (unitId !== 'CH' && !current.ownedHeroes[unitId])) return;
      gameAudio.playCue('UI_SELECT');
      set((s) => {
        const filtered = s.formation.filter((f) => f.slot !== slot && f.unitId !== unitId);
        const next = [...filtered, { slot, unitId, row }].sort((a, b) => a.slot - b.slot);
        return { formation: next, inlineError: null };
      });
    },

    saveFormation: (slots) => {
      const current = get();
      if (!allow('formation.save')) return false;
      if (current.guide.coreState === 'ACTIVE' && !isTutorialFormation(slots)) return false;
      if (new Set(slots.map(f => f.slot)).size !== slots.length || slots.some(f => f.slot < 0 || f.slot > 3 || f.row !== (f.slot < 2 ? 'FRONT' : 'BACK') || (f.unitId !== 'CH' && !current.ownedHeroes[f.unitId]))) return false;
      if (!slots.some((f) => f.unitId === 'CH')) {
        set({ inlineError: 'Chỉ huy luôn phải có mặt trong đội hình.' });
        return false;
      }
      const uniqueUnits = new Set(slots.map((f) => f.unitId));
      if (uniqueUnits.size !== slots.length || slots.length > 4) {
        set({ inlineError: 'Đội hình không được trùng võ sĩ và tối đa 4 ô.' });
        return false;
      }
      gameAudio.playCue('UI_CONFIRM');
      set((s) => {
        const inCoreSave =
          s.guide.coreState === 'ACTIVE' &&
          (s.guide.coreStepId === 'F62.03' || s.guide.coreStepId === 'F62.04' || s.guide.coreStepId === 'F62.05');
        return {
          formation: [...slots].sort((a, b) => a.slot - b.slot),
          guide: {
            ...s.guide,
            coreStepId: inCoreSave ? 'F62.06' : s.guide.coreStepId,
            journeyModules: { ...s.guide.journeyModules, J01: 'DONE' },
          },
          screen: inCoreSave ? 'U20_DECK_BUILDER' : s.screen,
          inlineError: null,
          lastRewardBanner: 'Đã lưu đội hình!',
        };
      });
      return true;
    },

    upgradeCard: (cardId) => {
      if (!allow('progress.change')) return false;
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
        guide: { ...s.guide, journeyModules: { ...s.guide.journeyModules, J05: 'DONE' } },
        inlineError: null,
      });
      return true;
    },

    saveDeck: (presetIndex, cardIds) => {
      const s = get();
      if (!allow('deck.save') || !s.decks.some(d => d.presetIndex === presetIndex)) return false;
      if (s.guide.coreState === 'ACTIVE' && ['F62.06', 'F62.07'].includes(s.guide.coreStepId) && !isStarterDeck(cardIds)) return false;
      if (s.guide.coreState === 'ACTIVE' && s.guide.coreStepId === 'F62.12' && (cardIds.length !== 4 || !cardIds.includes('C02'))) return false;
      const check = validateDeckV62(
        cardIds,
        s.ownedCards,
        s.profile.highestStageCleared,
        s.startVersion === 'V60',
      );
      if (!check.valid) {
        set({ inlineError: check.error });
        return false;
      }
      gameAudio.playCue('UI_CONFIRM');
      const inCoreDeckSave =
        s.guide.coreState === 'ACTIVE' &&
        (s.guide.coreStepId === 'F62.06' || s.guide.coreStepId === 'F62.07');
      const inCoreQuickSetup =
        s.guide.coreState === 'ACTIVE' &&
        (s.guide.coreStepId === 'F62.11' || s.guide.coreStepId === 'F62.12');

      if (inCoreQuickSetup && s.tutorialReplayBackup) {
        get().exitTutorialReplay();
        return true;
      }

      set((cur) => ({
        decks: cur.decks.map((d) => (d.presetIndex === presetIndex ? { ...d, cardIds } : d)),
        activeDeckIndex: presetIndex,
        profile: inCoreQuickSetup ? { ...cur.profile, tutorialCompleted: true } : cur.profile,
        guide: {
          ...cur.guide,
          coreState: inCoreQuickSetup ? 'DONE' : cur.guide.coreState,
          coreStepId: inCoreDeckSave
            ? 'F62.08'
            : inCoreQuickSetup
              ? 'F62.13'
              : cur.guide.coreStepId,
        },
        screen: inCoreDeckSave ? 'U27_BATTLE_PREP' : inCoreQuickSetup ? 'U04_HUB' : cur.screen,
        screenParams: inCoreDeckSave ? { stageNumber: 1 } : cur.screenParams,
        inlineError: null,
        lastRewardBanner: 'Bộ bài đã sẵn sàng!',
      }));
      return true;
    },

    buyEquipment: (equipId) => {
      if (!allow('progress.change')) return false;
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
      if (!allow('progress.change')) return;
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
      if (!allow('progress.change')) return false;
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
      if (!allow('progress.change')) return false;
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
      if (!allow('progress.change')) return false;
      const s = get();
      const item = GAME_CATALOG.shop.skus.find((x) => x.sku === sku);
      if (!item) return false;

      if (sku === 'STARTER_C03') {
        if (s.profile.highestStageCleared < 1) {
          set({ inlineError: 'Mở sau khi vượt Ải 1.' });
          return false;
        }
        if (s.ownedCards.C03) {
          set({ inlineError: 'Bạn đã sở hữu thẻ Đấm thẳng (C03).' });
          return false;
        }
        if (s.wallet.goldG < 120) {
          set({ inlineError: `Cần thêm ${120 - s.wallet.goldG} G.` });
          return false;
        }
        gameAudio.playCue('COIN');
        set({
          wallet: { ...s.wallet, goldG: s.wallet.goldG - 120 },
          ownedCards: { ...s.ownedCards, C03: { level: 1 } },
          guide: { ...s.guide, journeyModules: { ...s.guide.journeyModules, J04: 'DONE' } },
          inlineError: null,
          lastRewardBanner: 'Đã mua thẻ Đấm thẳng (C03)!',
        });
        return true;
      }

      const fragmentChest = sku === 'S01' || sku === 'S02';
      const period = rewardPeriods();
      const chestKey = `shop:${sku}:${sku === 'S01' ? period.day : period.week}`;
      if (s.profile.highestStageCleared < item.unlockStage) {
        set({ inlineError: `Mở sau Ải ${item.unlockStage}.` });
        return false;
      }
      if (fragmentChest && s.rewardClaimIds.includes(chestKey)) {
        set({ inlineError: 'Đã mua rương này trong kỳ hiện tại.' });
        return false;
      }
      const fragGain = sku === 'S01' ? 10 : sku === 'S02' ? 20 : 0;
      if (s.wallet.cardFragments + fragGain > 999) {
        set({ inlineError: 'Túi không đủ chỗ chứa mảnh. Hãy dùng bớt trước khi mua.' });
        return false;
      }
      const costG = useJ ? 0 : item.costG;
      const costJ = useJ ? item.costJ : 0;
      if (s.wallet.goldG < costG || s.wallet.attendanceJ < costJ) {
        set({ inlineError: 'Số dư không đủ.' });
        return false;
      }
      gameAudio.playCue('CHEST_OPEN');
      set({
        rewardClaimIds: fragmentChest ? [...s.rewardClaimIds, chestKey] : s.rewardClaimIds,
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
      if (!allow('progress.change')) return false;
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
      if (!allow('progress.change')) return;
      gameAudio.playCue('REWARD');
      set((s) => {
        const item = s.inboxItems.find((it) => it.id === id && !it.claimed);
        if (!item) return s;
        if (item.itemId !== 'CARD_FRAGMENT') return { inboxItems: s.inboxItems.map((it) => (it.id === id ? { ...it, claimed: true } : it)) };
        const amount = Math.min(item.quantity, 999 - s.wallet.cardFragments);
        if (amount <= 0) return { inlineError: 'Túi đã đủ 999 mảnh. Hãy dùng bớt trước khi nhận.' };
        return {
          wallet: { ...s.wallet, cardFragments: s.wallet.cardFragments + amount },
          inboxItems: s.inboxItems.map((it) => (it.id === id ? { ...it, quantity: it.quantity - amount, claimed: amount === it.quantity } : it)),
          lastRewardBanner: `+${amount} mảnh thẻ`,
        };
      });
    },

    claimFragmentAchievement: (id) => {
      if (!allow('progress.change')) return;
      const s = get();
      if (s.unlockedAchievements.includes(id) || !eligibleFragmentAchievements(s).includes(id)) return;
      const achievement = GAME_CATALOG.achievements.achievements.find((a) => a.id === id);
      if (!achievement) return;
      const credited = creditFragments(s, achievement.rewardFragments, `achievement:${id}`);
      set({
        ...credited,
        wallet: { ...credited.wallet, goldG: s.wallet.goldG + achievement.rewardG },
        unlockedAchievements: [...s.unlockedAchievements, id],
        rewardClaimIds: [...s.rewardClaimIds, `achievement:${id}`],
        lastRewardBanner: `+${achievement.rewardFragments} mảnh thẻ`,
      });
    },

    startLabBattle: (labId) => {
      if (!allow('progress.change')) return false;
      const s = get();
      const snap = createLabBattleSnapshot(labId, s.profile.visualId);
      gameAudio.playCue('ROUND_START');
      set({
        activeBattleTarget: labId,
        authoritativeBattle: snap,
        presentationBattle: structuredClone(snap),
        pendingEvents: [],
        isResolvingPresentation: false,
        selectedHandSlotId: null,
        settledBattleId: null,
        lastBattleReceipt: null,
        guide: { ...s.guide, activeLabId: labId, dismissedBattleHintKey: null },
        screen: 'U28_BATTLE',
        inlineError: null,
        lastRewardBanner: null,
      });
      return true;
    },

    startBattle: (mode, targetId, difficulty = 'STANDARD') => {
      const s = get();
      if (!allow('battle.start', { mode, targetId }) || (s.authoritativeBattle && s.authoritativeBattle.phase !== 'TERMINAL')) return false;
      if (!s.policy.gameEnabled) {
        set({ inlineError: 'Phụ huynh đang tạm khóa chế độ chơi.' });
        return false;
      }
      if (mode === 'BOSS_EVENT' && (s.profile.highestStageCleared < 10 || !s.featureFlags.monthlyBossEnabled)) {
        set({ inlineError: 'Boss tháng mở sau Ải 10.' });
        return false;
      }
      if (
        mode === 'TOWER' &&
        (s.profile.highestStageCleared < 30 ||
          !s.featureFlags.towerEnabled ||
          Number(targetId) > towerProgress(s.rewardClaimIds) + 1 ||
          !GAME_CATALOG.endgame.tower.floors.some((f) => f.floor === Number(targetId)))
      ) {
        set({ inlineError: 'Tháp mở sau Ải 30; cần vượt tầng trước.' });
        return false;
      }
      if (mode === 'WEEKLY') {
        const challenge = currentWeeklyChallenge();
        const hasStage = challenge.suggestedStages.some((stage) => s.stageStars[stage] !== undefined);
        if (s.profile.highestStageCleared < 15 || targetId !== challenge.id || !hasStage) {
          set({ inlineError: 'Thử thách tuần mở sau Ải 15 và cần vượt một ải gợi ý.' });
          return false;
        }
        if (targetId === 'W3' && s.formation.filter((f) => f.unitId !== 'CH').length > 2) {
          set({ inlineError: 'Tuần này chỉ dùng Chỉ huy và tối đa 2 đồng hành.' });
          return false;
        }
        const activeDeck = s.decks.find((d) => d.presetIndex === s.activeDeckIndex) ?? s.decks[0];
        if (targetId === 'W4' && activeDeck.cardIds.some((id) => GAME_CATALOG.cards.cards.find((c) => c.id === id)?.costNl === 3)) {
          set({ inlineError: 'Tuần này bộ bài không được có thẻ 3 NL.' });
          return false;
        }
      }

      const deck = s.decks.find((d) => d.presetIndex === s.activeDeckIndex) ?? s.decks[0];
      const deckCheck = validateDeckV62(deck.cardIds, s.ownedCards, s.profile.highestStageCleared, s.startVersion === 'V60');
      if (mode !== 'TUTORIAL' && !deckCheck.valid) {
        set({ inlineError: `Bộ bài chưa hợp lệ: ${deckCheck.error}` });
        return false;
      }

      const stCost = mode === 'TUTORIAL' || mode === 'BOSS_EVENT' ? 0 : mode === 'CAMPAIGN' && Number(targetId) % 10 === 0 ? 20 : 10;
      if (s.stamina < stCost) {
        set({ inlineError: `Cần ${stCost} ST để vào trận.` });
        return false;
      }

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
        weeklyStageNumber: mode === 'WEEKLY' ? currentWeeklyChallenge().suggestedStages.find((stage) => s.stageStars[stage] !== undefined) : undefined,
      });

      gameAudio.playCue('ROUND_START');
      set({
        stamina: s.stamina - stCost,
        activeBattleTarget: targetId,
        activeBattleRewardPeriods: rewardPeriods(),
        screenParams: { ...s.screenParams, stageNumber: mode === 'CAMPAIGN' ? Number(targetId) : 0 },
        authoritativeBattle: snap,
        presentationBattle: structuredClone(snap),
        pendingEvents: [],
        isResolvingPresentation: false,
        selectedHandSlotId: null,
        settledBattleId: null,
        lastBattleReceipt: null,
        guide: {
          ...s.guide,
          activeLabId: null,
          dismissedBattleHintKey: null,
          checkpoint: { ...newTutorialCheckpoint(), ...s.guide.checkpoint, firstTurnCompleted: false },
          coreStepId:
            s.guide.coreState === 'ACTIVE' && s.guide.coreStepId === 'F62.08'
              ? 'F62.09'
              : s.guide.coreStepId,
        },
        screen: 'U28_BATTLE',
        inlineError: null,
        lastRewardBanner: null,
      });
      return true;
    },

    selectHandSlot: (handSlotId) => {
      const s = get();
      const cardId = handSlotId === null ? null : s.authoritativeBattle?.hand.find(h => h.handSlotId === handSlotId)?.cardId;
      if (!allow('battle.select', { cardId })) return;
      gameAudio.playCue('CARD_SELECT');
      set({ selectedHandSlotId: handSlotId, inlineError: null });
    },

    assignCardToActor: (actorSlot, targetSlot = null) => {
      const s = get();
      if (!s.authoritativeBattle || !s.selectedHandSlotId || s.isResolvingPresentation) return;
      const cardId = s.authoritativeBattle.hand.find(h => h.handSlotId === s.selectedHandSlotId)?.cardId;
      if (!allow('battle.assign', { cardId, commander: s.authoritativeBattle.units.some(u => u.slot === actorSlot && u.isCommander && u.isPlayer) })) return;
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
      const advanceToEndTurn =
        s.guide.coreState === 'ACTIVE' && s.guide.coreStepId === 'F62.09' && cardId === 'C01' && res.snapshot.plan.some(p => p.cardId === 'C01' && p.actorSlot === actorSlot) && res.snapshot.energyNl - res.snapshot.plan.reduce((sum,p) => sum + (res.snapshot.hand.find(h => h.handSlotId === p.handSlotId)?.costNl ?? 0), 0) === 2;
      set({
        authoritativeBattle: res.snapshot,
        presentationBattle: structuredClone(res.snapshot),
        selectedHandSlotId: null,
        guide: advanceToEndTurn ? { ...s.guide, coreStepId: 'F62.10' } : s.guide,
        inlineError: null,
      });
    },

    unassignCard: (handSlotId) => {
      if (!allow('battle.edit')) return;
      const s = get();
      if (!s.authoritativeBattle || s.isResolvingPresentation) return;
      const res = stepLocalCommand(s.authoritativeBattle, 'UNSELECT_CARD', { handSlotId });
      if (res.accepted) {
        gameAudio.playCue('UI_CANCEL');
        set({ authoritativeBattle: res.snapshot, presentationBattle: structuredClone(res.snapshot), inlineError: null });
      }
    },

    rerollHand: () => {
      if (!allow('battle.edit')) return;
      const s = get();
      if (!s.authoritativeBattle || s.isResolvingPresentation) return;
      const res = stepLocalCommand(s.authoritativeBattle, 'REROLL_ALL', {});
      if (!res.accepted) {
        gameAudio.playCue('UI_ERROR');
        set({ inlineError: 'Chỉ được đổi bài 1 lần/trận trước khi chọn thẻ (cần >= 4 thẻ sẵn sàng).' });
        return;
      }
      gameAudio.playCue('CARD_DRAW');
      set({ authoritativeBattle: res.snapshot, presentationBattle: structuredClone(res.snapshot), inlineError: null });
    },

    lockTurn: () => {
      const s = get();
      if (!allow('battle.lock')) return;
      if (!s.authoritativeBattle || s.isResolvingPresentation) return;
      const res = stepLocalCommand(s.authoritativeBattle, 'END_TURN', {});
      if (!res.accepted) return;
      gameAudio.playCue('UI_CONFIRM');
      const updatedMastery = evaluateMasteryFromEvents(res.snapshot, res.events, s.guide.mastery);
      set({
        authoritativeBattle: res.snapshot,
        pendingEvents: res.events,
        isResolvingPresentation: true,
        selectedHandSlotId: null,
        guide: { ...s.guide, mastery: updatedMastery, checkpoint: { ...newTutorialCheckpoint(), ...s.guide.checkpoint, firstTurnCompleted: true } },
        inlineError: null,
      });
    },

    setPlaybackRate: (playbackRate) => set({ playbackRate }),

    finishPresentationDrain: () => {
      const s = get();
      if (!s.authoritativeBattle) return;
      const auth = s.authoritativeBattle;

      // Training Lab resolution (0 ST, 0 rewards)
      if (auth.mode === 'LAB') {
        set({
          presentationBattle: structuredClone(auth),
          isResolvingPresentation: false,
          pendingEvents: [],
          guide: {
            ...s.guide,
            mastery: {
              ...s.guide.mastery,
              ...(auth.labId ? { [auth.labId]: 'DEMO_PRACTICED' as const } : {}),
            },
          },
          lastRewardBanner: 'Hoàn thành lượt tập mẫu (0 ST · Không đổi vật phẩm).',
        });
        return;
      }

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
          const stNum = Number(auth.mode === 'CAMPAIGN' ? (s.activeBattleTarget ?? s.screenParams.stageNumber ?? 1) : 0);
          const rewards = victoryFragmentRewards(s, auth);
          const { gold: bonusG, fragments: gainFragments, cards: rewardCards, ...progress } = rewards;

          if (auth.mode === 'CAMPAIGN' && stNum > 0) {
            const stCfg = GAME_CATALOG.campaign.stages.find((x) => x.stageNumber === stNum);
            const firstClear = s.stageStars[stNum] === undefined;
            const gainG = (firstClear ? (stCfg?.firstClearG ?? 160) : Math.floor((stCfg?.firstClearG ?? 160) * 0.1)) + bonusG;
            const gainXp = firstClear ? (stCfg?.firstClearXp ?? 10) : 0;

            // H02-A First-Clear Grants (idempotent on firstClear)
            const nextHeroes = { ...s.ownedHeroes };
            const nextCards = { ...s.ownedCards };
            const grantedHeroes: string[] = [];
            const grantedCards: string[] = [...rewardCards];
            if (firstClear) {
              const fcGrant = FIRST_CLEAR_GRANTS_V62[stNum];
              if (fcGrant?.heroes) {
                for (const hId of fcGrant.heroes) {
                  if (!nextHeroes[hId]) {
                    nextHeroes[hId] = { level: 1 };
                    grantedHeroes.push(hId);
                  }
                }
              }
              if (fcGrant?.cards) {
                for (const cId of fcGrant.cards) {
                  if (!nextCards[cId]) {
                    nextCards[cId] = { level: 1 };
                    if (!grantedCards.includes(cId)) grantedCards.push(cId);
                  }
                }
              }
              if (fcGrant?.conditionalCardsIfUnowned) {
                for (const cId of fcGrant.conditionalCardsIfUnowned) {
                  if (!nextCards[cId]) {
                    nextCards[cId] = { level: 1 };
                    if (!grantedCards.includes(cId)) grantedCards.push(cId);
                  }
                }
              }
            } else {
              for (const cId of rewardCards) {
                if (!nextCards[cId]) nextCards[cId] = { level: 1 };
              }
            }

            const credited = creditFragments(s, gainFragments, auth.battleId);
            const nextXp = s.profile.accountXp + gainXp;
            const nextLevel = resolveAccountProgression(nextXp).level;
            const leveledUp = nextLevel > s.profile.accountLevel;
            if (leveledUp) gameAudio.playCue('ACHIEVEMENT');
            const earnedStars = auth.difficulty === 'STANDARD' ? auth.stars : 0;

            const newNotices = firstClear ? buildUnlockNoticesForStage(stNum, s.featureFlags) : [];
            const existingNoticeIds = new Set(s.guide.pendingUnlockNotices.map((n) => n.noticeId));
            const mergedNotices = [
              ...s.guide.pendingUnlockNotices,
              ...newNotices.filter((n) => !existingNoticeIds.has(n.noticeId)),
            ];

            const nextCoreStepId =
              (s.guide.coreState === 'ACTIVE' || s.guide.coreState === 'PAUSED') && stNum === 1 && (s.guide.coreStepId === 'F62.09' || s.guide.coreStepId === 'F62.10')
                ? 'F62.11'
                : s.guide.coreStepId;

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
                gainFragments,
                rewardCards: grantedCards,
                rewardHeroes: grantedHeroes,
                stars: earnedStars,
                refundSt: 0,
                enemyId,
                enemyName,
              },
              ...progress,
              ownedHeroes: nextHeroes,
              ownedCards: nextCards,
              inboxItems: credited.inboxItems,
              wallet: { ...credited.wallet, goldG: s.wallet.goldG + gainG },
              profile: {
                ...s.profile,
                highestStageCleared: Math.max(s.profile.highestStageCleared, stNum),
                accountXp: nextXp,
                accountLevel: nextLevel,
              },
              stageStars: {
                ...s.stageStars,
                [stNum]: auth.difficulty === 'STANDARD' ? Math.max(s.stageStars[stNum] ?? 0, auth.stars) : (s.stageStars[stNum] ?? 0),
              },
              guide: {
                ...s.guide,
                coreStepId: nextCoreStepId,
                pendingUnlockNotices: mergedNotices,
                journeyModules: stNum === 1 ? { ...s.guide.journeyModules, J02: 'DONE' } : s.guide.journeyModules,
              },
              screen: 'U33_VICTORY',
              lastRewardBanner: leveledUp
                ? (s.lastRewardBanner ? `${s.lastRewardBanner} · Lên cấp Lv.${nextLevel}!` : `Lên cấp Lv.${nextLevel}!`)
                : null,
            });
            return;
          }

          const credited = creditFragments(s, gainFragments, auth.battleId);
          set({
            ...progress,
            inboxItems: credited.inboxItems,
            wallet: { ...credited.wallet, goldG: s.wallet.goldG + bonusG },
            towerFloorCleared: towerProgress(progress.rewardClaimIds),
            weeklyChallengeCleared: progress.rewardClaimIds.includes(`weekly:${rewardPeriods().week}`),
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
              gainG: bonusG,
              gainXp: 0,
              gainFragments,
              rewardCards,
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
          const cmdAlive = auth.units.find((u) => u.isCommander)?.alive ?? false;
          const lossReason: BattleReceipt['lossReason'] = !cmdAlive ? 'COMMANDER_KO' : auth.round >= auth.maxRounds ? 'TIMEOUT' : 'DEFEAT';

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
              lossReason,
            },
            stamina: Math.min(s.staminaMax, s.stamina + refund),
            guide: s.guide.coreState === 'ACTIVE' && stNum === 1
              ? { ...s.guide, coreState: 'PAUSED' }
              : s.guide,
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
      set((s) => ({
        authoritativeBattle: null,
        presentationBattle: null,
        pendingEvents: [],
        isResolvingPresentation: false,
        lastRewardBanner: null,
        guide: { ...s.guide, activeLabId: null,
          ...((s.guide.coreState === 'ACTIVE' || s.guide.coreState === 'PAUSED') && ['F62.09','F62.10'].includes(s.guide.coreStepId)
            ? { coreState: 'PAUSED' as const, coreStepId: 'F62.08' } : {}),
        },
        screen: 'U04_HUB',
      })),
  };
});

function gameSave(state: GameStoreState) {
  return {
        schemaVersion: state.schemaVersion,
        startVersion: state.startVersion,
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
        missionDay: state.missionDay,
        unlockedAchievements: state.unlockedAchievements,
        inboxItems: state.inboxItems,
        towerFloorCleared: state.towerFloorCleared,
        weeklyChallengeCleared: state.weeklyChallengeCleared,
        rewardClaimIds: state.rewardClaimIds,
        winningCardIds: state.winningCardIds,
        guide: state.guide,
        tutorialReplayBackup: state.tutorialReplayBackup,
        lastBattleReceipt: state.lastBattleReceipt,
        settledBattleId: state.settledBattleId,
        activeBattleTarget: state.activeBattleTarget,
        screenParams: state.screenParams,
        screen: state.screen,
        v7SelectedChapterId: state.v7SelectedChapterId,
        v7ActiveSkinId: state.v7ActiveSkinId,
        v7OwnedSkinIds: state.v7OwnedSkinIds,
        authoritativeBattle:
          state.authoritativeBattle && state.authoritativeBattle.mode !== 'LAB'
            ? state.authoritativeBattle
            : null,
  };
}

if (typeof window !== 'undefined') {
  useGameStore.subscribe((state) => {
    try {
      const snapshot = gameSave(state);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota errors
    }
  });
}

// Re-export for convenience
export { getNextCoreStepId };
