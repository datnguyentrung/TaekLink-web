import { create } from 'zustand';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import type {
  ChapterDefinition,
  RunContext,
  TechniqueId,
} from '../adventure/contracts/adventure.types';
import {
  isApiError,
  adventureGameApi,
  type GameApiClient,
  type GameRewardLedgerEntryDto,
  type OfferSelectionDto,
  type PregeneratedOfferDto,
  type TutorialFlags,
  type UltimateCastEventDto,
} from '../adventure/api/game-run.api';
import {
  createIdempotencyKey,
  getOrCreateDeviceId,
  parseLeaseConflictError,
  adventureMissionApi,
  type MissionApiClient,
} from '../adventure/api/game-mission.api';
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
} from '../adventure/contracts/mission.contracts';
import {
  LocalCacheRepository,
  RemoteProgressRepository,
  createInitialProgress,
  mapProgressDtoToPlayerProgress,
  mapRunDtoToRunContext,
  type PlayerProgress,
} from '../adventure/persistence/progress-repository';
import { applyUpgradeChoice, cloneRunBuild, generateUpgradeOffer } from '../adventure/catalog/skills';
import { prefersReducedMotion } from '../adventure/runtime/lifecycle';
import type {
  GameProfileDto,
  ParentPolicyDto,
  QualityTier,
} from '../contracts/game.types';
import { gameAudio } from '../audio/GameAudioDirector';
import { resolveAccountProgression } from '../progression/account-level';
export type GameScreenId =
  | 'U02_CONSENT' | 'U04_HUB' | 'U05_MISSIONS' | 'U06_MISSION_DETAIL'
  | 'U07_CAMERA' | 'U08_CAMERA_ERROR' | 'U09_MOVE_RESULT' | 'U10_QUIZ' | 'U11_QUIZ_RESULT'
  | 'U12_COMMANDER' | 'U13_ASSESSMENTS' | 'U35_SHOP' | 'U43_SETTINGS' | 'U44_PLAYTIME_LIMIT'
  | 'U46_PARENT_DASHBOARD' | 'U47_REPORTS' | 'U48_ADMIN'
  | '_LOADOUT' | '_CLIMBING' | '_BOSS_GATE' | '_BOSS_ARENA' | '_COLLECTION' | '_COACH_ATTENDANCE';

export const _SKINS = [
  { id: 'tbot_classic', name: 'TBot Võ Đường', desc: 'Trang phục võ sinh tiêu chuẩn (Mặc định)', costG: 0, badge: 'Mặc định', filter: 'none' },
  { id: 'tbot_gold', name: 'TBot Kim Đai', desc: 'Phiên bản ánh kim kỷ niệm (Chỉ ngoại hình)', costG: 120, badge: 'Kim Đai', filter: 'sepia(0.6) saturate(1.8) brightness(1.08)' },
  { id: 'tbot_shadow', name: 'TBot Ảnh Vệ', desc: 'Phiên bản tím huyền bí (Chỉ ngoại hình)', costG: 180, badge: 'Ảnh Vệ', filter: 'hue-rotate(220deg) saturate(1.3)' },
] as const;

const adventureCacheRepo = new LocalCacheRepository();
let adventureRemoteRepo = new RemoteProgressRepository(adventureGameApi, adventureCacheRepo);
let adventureMissionClient: MissionApiClient = adventureMissionApi;

export function setApiClientForTesting(api: GameApiClient, cache?: LocalCacheRepository): void {
  adventureRemoteRepo = new RemoteProgressRepository(api, cache ?? adventureCacheRepo);
}

export function setMissionApiClientForTesting(api: MissionApiClient): void {
  adventureMissionClient = api;
}

export interface BossAttemptTelemetry {
  clockSec: number;
  damageDone: number;
  ultimateCasts?: UltimateCastEventDto[];
}

interface PendingCheckpointBatch {
  runId: string;
  platformIds: Set<string>;
  lastSafePos: { x: number; y: number; height: number; platformId: string };
  timer: ReturnType<typeof setTimeout> | null;
}

let pendingCheckpointBatch: PendingCheckpointBatch | null = null;

function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function getTenantAndPlayer(profile: GameProfileDto): { tenantId: string; playerId: string } {
  const auth = useAuthStore.getState();
  const tenantId = auth.activeTenant?.tenantId || 'default';
  const playerId =
    auth.activeContext?.personId || auth.user?.userId || profile.studentId || profile.id || 'guest';
  return { tenantId, playerId };
}

const STORAGE_KEY = 'tk_game_state_v2';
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
  profile: GameProfileDto;
  wallet: { goldG: number };


  policy: ParentPolicyDto;
  gameplayUsedSec: number;
  screenUsedSec: number;
  featureFlags: {
    aiCameraEnabled: boolean;
  };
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
  setQualityTier: (tier: QualityTier) => void;
  setReducedMotion: (v: boolean) => void;
  updateParentPolicy: (patch: Partial<ParentPolicyDto>) => void;
  toggleFeatureFlag: (key: keyof GameStoreState['featureFlags'], val: boolean) => void;

  //  Tower Climbing & Boss Arena State
  adventureProgress: PlayerProgress;
  adventureSelectedChapterId: ChapterDefinition['id'];
  adventureActiveSkinId: string;
  adventureOwnedSkinIds: string[];
  adventureClimbTutorialReplay: boolean;
  adventureBossPracticeReplay: boolean;
  adventureHydrated: boolean;
  adventureLedger: GameRewardLedgerEntryDto[];
  adventureSyncing: boolean;
  adventurePregeneratedOffers: PregeneratedOfferDto[];
  adventurePendingTutorialFlags: Partial<TutorialFlags> | null;
  adventureSyncNotice: string | null;
  adventurePendingRecoveryCount: number;
  adventureVictoryInfo: {
    chapterId: ChapterDefinition['id'];
    nextChapterId: ChapterDefinition['id'] | null;
    coins: number;
    exp: number;
    leveledUp?: boolean;
    newLevel?: number;
  } | null;

  //  Actions
  adventureHydrateProgress: () => Promise<void>;
  adventureFetchLedger: (entryType?: 'WALLET_TX' | 'REWARD_CLAIM') => Promise<GameRewardLedgerEntryDto[]>;
  adventureRetryPendingSync: () => Promise<void>;
  adventureDismissSyncNotice: () => void;
  adventureSelectChapter: (chapterId: ChapterDefinition['id']) => void;
  adventureStartOrContinueRun: (chapterId?: ChapterDefinition['id'], forceNew?: boolean) => Promise<void>;
  adventureStartRun: (chapterId?: ChapterDefinition['id']) => Promise<void>;
  adventurePurchaseTechnique: (techniqueId: TechniqueId) => Promise<boolean>;
  adventureCompleteClimbTutorial: () => Promise<void>;
  adventureReplayClimbTutorial: () => void;
  adventureResetTutorials: () => Promise<void>;
  adventureRecordClimbCoins: (newlyVisitedPlatformIds: string[], lastSafePos: { x: number; y: number; height: number; platformId: string }) => void;
  adventureFlushCheckpoint: () => Promise<void>;
  adventureTriggerClimbSeal: (sealId: string) => Promise<void>;
  adventureSelectUpgradeOption: (selectedId: string) => Promise<void>;
  adventureEnterBossGate: () => Promise<void>;
  adventureEquipLoadout: (techniqueIds: TechniqueId[]) => Promise<void>;
  adventureEquipUltimate: (ultimateId: string) => Promise<void>;
  autoBasicEnabled: boolean;
  setAutoBasicEnabled: (enabled: boolean) => void;
  adventureStartBossAttempt: (options?: { practice?: boolean }) => Promise<void>;
  adventureCompleteBossPractice: () => Promise<void>;
  adventureReplayBossPractice: () => void;
  adventureTriggerBossLoot: (threshold: number) => Promise<void>;
  adventureResolveBossDefeat: (telemetry?: BossAttemptTelemetry) => Promise<void>;
  adventureResolveBossVictory: (telemetry?: BossAttemptTelemetry) => Promise<void>;
  adventureAbandonRunToLobby: () => Promise<void>;
  adventureEquipSkin: (skinId: string) => Promise<void>;
  adventureUnlockSkin: (skinId: string) => Promise<boolean>;

  //  Phase 5 Mission, Quiz, Stats & Attendance State (Backend Single Source of Truth)
  adventureDailyMissions: GetDailyMissionsResponse | null;
  adventureActiveAttempt: { attempt: MissionAttempt; challengeConfig: ChallengeConfig } | null;
  adventureLastMissionResult: FinishMissionAttemptResponse | null;
  adventureQuizSession: QuizSession | null;
  adventureQuizResult: SubmitQuizSessionResponse | null;
  adventureCharacterStats: CharacterStatGrowth | null;
  adventureActiveForm: ActiveForm | null;
  adventureRecentClaims: RewardClaim[];
  adventureMissionLoading: boolean;
  adventureMissionError: string | null;
  adventureLeaseConflict: AttemptLeaseConflictError | null;
  adventureAttendanceHistory: Array<{
    studentId: string;
    classSessionId: string;
    note?: string;
    claim: RewardClaim;
    confirmedAt: string;
  }>;

  //  Phase 5 Mission, Quiz, Stats & Attendance Actions
  adventureFetchDailyMissions: () => Promise<GetDailyMissionsResponse | null>;
  adventureSwapDailySlot: (slotId: string) => Promise<boolean>;
  adventureRecoverActiveAttempt: () => Promise<GetActiveAttemptResponse | null>;
  adventureStartMissionAttempt: (
    slotId: string,
    entitlementIndex: EntitlementIndex,
    difficulty: MissionDifficulty
  ) => Promise<StartMissionAttemptResponse | null>;
  adventureHeartbeatMissionAttempt: (
    attemptId: string,
    payload: HeartbeatMissionAttemptRequest
  ) => Promise<HeartbeatMissionAttemptResponse>;
  adventureFinishMissionAttempt: (
    attemptId: string,
    payload: FinishMissionAttemptRequest
  ) => Promise<FinishMissionAttemptResponse | null>;
  adventureRetryMissionAttempt: (
    attemptId: string,
    payload: RetryMissionAttemptRequest
  ) => Promise<RetryMissionAttemptResponse>;
  adventureCancelMissionAttempt: (
    attemptId: string,
    payload: CancelMissionAttemptRequest
  ) => Promise<void>;
  adventureExpireMissionAttempt: (attemptId: string, clientElapsedMs?: number) => Promise<void>;
  adventureStartQuizSession: (req: StartQuizSessionRequest) => Promise<QuizSession | null>;
  adventureSubmitQuizSession: (
    sessionId: string,
    req: SubmitQuizSessionRequest
  ) => Promise<SubmitQuizSessionResponse | null>;
  adventureFetchCharacterStats: () => Promise<GetCharacterStatsAndFormResponse | null>;
  adventureConfirmAttendance: (req: ConfirmAttendanceRequest) => Promise<ConfirmAttendanceResponse | null>;
  adventureClearLeaseConflict: () => void;

}

function buildInitialState(persisted: Record<string, unknown>) {
  const persistedProfile = persisted.profile as GameProfileDto | undefined;
  const initialXp = typeof persistedProfile?.accountXp === 'number' ? persistedProfile.accountXp : 0;
  const initialLevel = resolveAccountProgression(initialXp).level;
  const profile: GameProfileDto = {
    id: persistedProfile?.id ?? 'local-profile-1',
    studentId: persistedProfile?.studentId ?? 'student-1',
    visualId: persistedProfile?.visualId === 'P02' ? 'P02' : 'P01',
    accountXp: initialXp,
    accountLevel: initialLevel,
  };

  const { tenantId, playerId } = getTenantAndPlayer(profile);
  const adventureProgress =
    adventureCacheRepo.loadCachedProgress(tenantId, playerId) ?? createInitialProgress(tenantId, playerId);
  const uiPrefs = adventureCacheRepo.loadUiPreferences(tenantId, playerId);
  const preferredChapter = (uiPrefs.selectedChapterId ?? persisted.adventureSelectedChapterId) as
    | ChapterDefinition['id']
    | undefined;
  const adventureSelectedChapterId =
    preferredChapter && adventureProgress.unlockedChapterIds.includes(preferredChapter)
      ? preferredChapter
      : adventureProgress.unlockedChapterIds[adventureProgress.unlockedChapterIds.length - 1] ?? 'ch1_dojo';

  let initialScreen: GameScreenId = 'U04_HUB';
  if (
    persisted.screen === '_CLIMBING' ||
    persisted.screen === '_BOSS_GATE' ||
    persisted.screen === '_BOSS_ARENA'
  ) {
    initialScreen = adventureProgress.activeRun ? (persisted.screen as GameScreenId) : 'U04_HUB';
  } else if (persisted.screen === '_COLLECTION') {
    initialScreen = '_COLLECTION';
  }

  return {
    profile,
    wallet: { goldG: adventureProgress.coins },
    policy: (persisted.policy as ParentPolicyDto) ?? {
      gameEnabled: true,
      cameraConsentGranted: false,
      cameraConsentVersion: 0,
      cameraProfile: 'P0',
      leaderboardAllowed: false,
      dailyGameplayLimitSec: 1200,
      dailyScreenLimitSec: 1800,
    },
    initialScreen,
    adventureProgress,
    adventureSelectedChapterId,
    adventureActiveSkinId: (persisted.adventureActiveSkinId as string) || 'tbot_classic',
    adventureOwnedSkinIds: Array.isArray(persisted.adventureOwnedSkinIds) && persisted.adventureOwnedSkinIds.length > 0
      ? (persisted.adventureOwnedSkinIds as string[])
      : ['tbot_classic'],
  };
}

export const useGameStore = create<GameStoreState>((set, get) => {
  const persisted = loadPersistedState();
  const init = buildInitialState(persisted);

  return {
    profile: init.profile,
    wallet: init.wallet,
    policy: init.policy,
    gameplayUsedSec: 0,
    screenUsedSec: 0,
    featureFlags: {
      aiCameraEnabled: false,
    },
    screen: init.initialScreen,
    screenParams: {},
    navHistory: [],
    qualityTier: 'NORMAL',
    reducedMotion: prefersReducedMotion(),
    inlineError: null,
    lastRewardBanner: null,

    adventureProgress: init.adventureProgress,
    adventureSelectedChapterId: init.adventureSelectedChapterId,
    adventureActiveSkinId: init.adventureProgress.activeSkinId || init.adventureActiveSkinId,
    adventureOwnedSkinIds: init.adventureProgress.ownedSkinIds.length > 0 ? init.adventureProgress.ownedSkinIds : init.adventureOwnedSkinIds,
    adventureClimbTutorialReplay: false,
    adventureBossPracticeReplay: false,
    adventureHydrated: false,
    adventureLedger: [],
    adventureSyncing: false,
    adventurePregeneratedOffers: [],
    adventurePendingTutorialFlags: null,
    adventureSyncNotice: null,
    adventurePendingRecoveryCount: 0,
    adventureVictoryInfo: null,

    adventureDailyMissions: null,
    adventureActiveAttempt: null,
    adventureLastMissionResult: null,
    adventureQuizSession: null,
    adventureQuizResult: null,
    adventureCharacterStats: null,
    adventureActiveForm: null,
    adventureRecentClaims: [],
    adventureMissionLoading: false,
    adventureMissionError: null,
    adventureLeaseConflict: null,
    adventureAttendanceHistory: [],

    adventureDismissSyncNotice: () => set({ adventureSyncNotice: null }),

    adventureFetchLedger: async (entryType) => {
      if (!adventureRemoteRepo.api.getLedger) return [];
      try {
        const entries = await adventureRemoteRepo.api.getLedger(entryType);
        set({ adventureLedger: entries });
        return entries;
      } catch {
        return get().adventureLedger;
      }
    },

    adventureHydrateProgress: async () => {
      const s = get();
      const { tenantId, playerId } = getTenantAndPlayer(s.profile);
      set({ adventureSyncing: true });
      try {
        const flushRes = await adventureRemoteRepo.flushPendingRecoveryOps(tenantId, playerId);
        const { dto, progress } = await adventureRemoteRepo.hydrateProgress();
        set((prev) => {
          const nextSelected = progress.unlockedChapterIds.includes(prev.adventureSelectedChapterId)
            ? prev.adventureSelectedChapterId
            : progress.unlockedChapterIds[progress.unlockedChapterIds.length - 1] ?? 'ch1_dojo';
          return {
            adventureProgress: progress,
            adventurePregeneratedOffers: dto.activeRun?.pregeneratedOffers ?? [],
            adventureSelectedChapterId: nextSelected,
            adventureActiveSkinId: progress.activeSkinId,
            adventureOwnedSkinIds: progress.ownedSkinIds,
            adventureHydrated: true,
            adventureSyncing: false,
            adventurePendingRecoveryCount: flushRes.remainingCount,
            adventureSyncNotice: flushRes.conflictDetected
              ? 'Tiến trình đã được đồng bộ lại từ máy chủ.'
              : prev.adventureSyncNotice,
            wallet: { ...prev.wallet, goldG: progress.coins },
            profile: {
              ...prev.profile,
              accountXp: progress.exp,
              accountLevel: progress.level,
            },
          };
        });
      } catch (err) {
        const pendingCount = adventureRemoteRepo.cache.listRecoveryOps(tenantId, playerId).length;
        const notice = isApiError(err) && err.code === 'CATALOG_VERSION_MISMATCH'
          ? 'Phiên bản dữ liệu trò chơi đã thay đổi. Vui lòng tải lại trang.'
          : 'Không thể kết nối máy chủ  — đang hiển thị dữ liệu lưu tạm.';
        set({
          adventureSyncing: false,
          adventurePendingRecoveryCount: pendingCount,
          adventureSyncNotice: notice,
        });
      }
    },

    adventureRetryPendingSync: async () => {
      await get().adventureHydrateProgress();
    },

    adventureSelectChapter: (chapterId) =>
      set((s) => {
        if (!s.adventureProgress.unlockedChapterIds.includes(chapterId)) return s;
        const { tenantId, playerId } = getTenantAndPlayer(s.profile);
        adventureRemoteRepo.cache.saveUiPreferences(tenantId, playerId, { selectedChapterId: chapterId });
        return { adventureSelectedChapterId: chapterId };
      }),

    adventureStartOrContinueRun: async (chapterId, forceNew = false) => {
      const s = get();
      const targetChapter = chapterId ?? s.adventureSelectedChapterId;
      const existing = s.adventureProgress.activeRun;
      if (!forceNew && existing && existing.chapterId === targetChapter) {
        const nextScene =
          existing.scene === 'BOSS_GATE' || existing.scene === 'ULTIMATE_EQUIP'
            ? '_BOSS_GATE'
            : existing.scene === 'BOSS_COMBAT' || existing.scene === 'BOSS_PRACTICE' || existing.scene === 'BOSS_UPGRADE_SELECT'
              ? '_BOSS_ARENA'
              : '_CLIMBING';
        set({ adventureSelectedChapterId: targetChapter, adventureVictoryInfo: null, screen: nextScene, navHistory: [] });
        return;
      }

      // V8 Flow: Game Home -> Select Chapter -> Technique Loadout (2 techniques + fixed Ultimate) -> Climbing
      set({
        adventureSelectedChapterId: targetChapter,
        adventureVictoryInfo: null,
        screen: '_LOADOUT',
        screenParams: {},
        navHistory: [{ screen: 'U04_HUB', params: {} }],
      });
    },

    adventureStartRun: async (chapterId) => {
      const s = get();
      const targetChapter = chapterId ?? s.adventureSelectedChapterId;
      const { tenantId, playerId } = getTenantAndPlayer(s.profile);
      if (adventureRemoteRepo.cache.listRecoveryOps(tenantId, playerId).length > 0) {
        await get().adventureHydrateProgress();
      }

      set({ adventureSyncing: true, inlineError: null });
      try {
        const serverRunDto = await adventureRemoteRepo.startRun(targetChapter);
        set((prev) => {
          const serverRun = mapRunDtoToRunContext(serverRunDto, {
            tenantId: prev.adventureProgress.tenantId,
            playerId: prev.adventureProgress.playerId,
            equippedUltimateId: prev.adventureProgress.equippedUltimateId,
            ownedUltimateIds: prev.adventureProgress.ownedUltimateIds,
            tutorialFlags: prev.adventureProgress.tutorialFlags,
          });
          const nextProgress: PlayerProgress = {
            ...prev.adventureProgress,
            revision: serverRun.revision,
            activeRun: serverRun,
            updatedAt: serverRun.updatedAt,
          };
          adventureRemoteRepo.cache.cacheProgress(nextProgress);
          return {
            adventureProgress: nextProgress,
            adventurePregeneratedOffers: serverRunDto.pregeneratedOffers ?? [],
            adventureSelectedChapterId: targetChapter,
            adventureClimbTutorialReplay: false,
            adventureBossPracticeReplay: false,
            adventureVictoryInfo: null,
            adventureSyncing: false,
            screen: '_CLIMBING',
            navHistory: [],
          };
        });
      } catch (err) {
        set({ adventureSyncing: false });
        throw err;
      }
    },

    adventurePurchaseTechnique: async (techniqueId) => {
      set({ adventureSyncing: true, inlineError: null });
      try {
        const dto = await adventureGameApi.purchaseTechnique(techniqueId);
        const mapped = mapProgressDtoToPlayerProgress(dto);
        adventureRemoteRepo.cache.cacheProgress(mapped);
        set({
          adventureProgress: mapped,
          adventureSyncing: false,
          adventureSyncNotice: null,
        });
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Không thể mua thẻ kỹ thuật.';
        set({
          adventureSyncing: false,
          inlineError: msg,
          adventureSyncNotice: msg,
        });
        return false;
      }
    },

    adventureCompleteClimbTutorial: async () => {
      set((prev) => {
        const nextTutorialFlags = { ...prev.adventureProgress.tutorialFlags, climbDone: true };
        const nextRun = prev.adventureProgress.activeRun
          ? { ...prev.adventureProgress.activeRun, tutorialFlags: nextTutorialFlags }
          : null;
        const nextProgress: PlayerProgress = {
          ...prev.adventureProgress,
          tutorialFlags: nextTutorialFlags,
          activeRun: nextRun,
        };
        adventureRemoteRepo.cache.cacheProgress(nextProgress);
        return {
          adventureClimbTutorialReplay: false,
          adventureProgress: nextProgress,
          adventurePendingTutorialFlags: {
            ...(prev.adventurePendingTutorialFlags ?? {}),
            climbDone: true,
          },
        };
      });
    },

    adventureReplayClimbTutorial: () => {
      set({ adventureClimbTutorialReplay: true, screen: '_CLIMBING' });
    },

    adventureResetTutorials: async () => {
      const nextTutorialFlags = { climbDone: false, bossPracticeDone: false };
      set((prev) => {
        const nextRun = prev.adventureProgress.activeRun
          ? { ...prev.adventureProgress.activeRun, tutorialFlags: nextTutorialFlags }
          : null;
        const nextProgress: PlayerProgress = {
          ...prev.adventureProgress,
          tutorialFlags: nextTutorialFlags,
          activeRun: nextRun,
        };
        adventureRemoteRepo.cache.cacheProgress(nextProgress);
        return {
          adventureClimbTutorialReplay: false,
          adventureBossPracticeReplay: false,
          adventureProgress: nextProgress,
          adventurePendingTutorialFlags: {
            ...(prev.adventurePendingTutorialFlags ?? {}),
            climbDone: false,
            bossPracticeDone: false,
          },
        };
      });

      try {
        await adventureRemoteRepo.patchTutorialFlags(nextTutorialFlags);
        set({ adventurePendingTutorialFlags: null });
      } catch {
        // Keep adventurePendingTutorialFlags queued on network/API error without blocking the user
      }
    },

    adventureRecordClimbCoins: (newlyVisitedPlatformIds, lastSafePos) => {
      const s = get();
      const run = s.adventureProgress.activeRun;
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

      set((prev) => {
        const curRun = prev.adventureProgress.activeRun;
        if (!curRun || curRun.runId !== run.runId) return {};
        const existingSet = new Set(curRun.checkpoint.claimedPlatformIds);
        const mergedPlatformIds = [...curRun.checkpoint.claimedPlatformIds];
        for (const pid of newlyVisitedPlatformIds) {
          if (!existingSet.has(pid)) {
            existingSet.add(pid);
            mergedPlatformIds.push(pid);
          }
        }
        const nextRun: RunContext = {
          ...curRun,
          checkpoint: {
            ...curRun.checkpoint,
            claimedPlatformIds: mergedPlatformIds,
            lastSafePlatformId: lastSafePos.platformId,
            playerX: lastSafePos.x,
            playerY: lastSafePos.y,
            bestHeight: Math.max(curRun.checkpoint.bestHeight, lastSafePos.height),
          },
          updatedAt: new Date().toISOString(),
        };
        const nextProgress: PlayerProgress = {
          ...prev.adventureProgress,
          activeRun: nextRun,
          updatedAt: nextRun.updatedAt,
        };
        adventureRemoteRepo.cache.cacheProgress(nextProgress);
        return { adventureProgress: nextProgress };
      });
    },

    adventureFlushCheckpoint: async () => {
      const batch = pendingCheckpointBatch;
      if (!batch) return;
      if (batch.timer) {
        clearTimeout(batch.timer);
      }
      pendingCheckpointBatch = null;

      const s = get();
      const run = s.adventureProgress.activeRun;
      if (!run || run.runId !== batch.runId) return;
      const { tenantId, playerId } = getTenantAndPlayer(s.profile);
      const platformIds = Array.from(batch.platformIds);

      try {
        const res = await adventureRemoteRepo.checkpointRun(tenantId, playerId, run.runId, {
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
            tenantId: prev.adventureProgress.tenantId,
            playerId: prev.adventureProgress.playerId,
            equippedUltimateId: prev.adventureProgress.equippedUltimateId,
            ownedUltimateIds: prev.adventureProgress.ownedUltimateIds,
            tutorialFlags: prev.adventureProgress.tutorialFlags,
            existingRun: prev.adventureProgress.activeRun,
          });
          const nextProgress: PlayerProgress = {
            ...prev.adventureProgress,
            revision: mappedRun.revision,
            coins: res.totalCoins,
            activeRun: mappedRun,
            updatedAt: mappedRun.updatedAt,
          };
          adventureRemoteRepo.cache.cacheProgress(nextProgress);
          return {
            adventureProgress: nextProgress,
            wallet: { ...prev.wallet, goldG: res.totalCoins },
          };
        });
      } catch (err) {
        if (isApiError(err)) {
          if (err.code === 'REVISION_CONFLICT') {
            set({ adventureSyncNotice: 'Tiến trình đã được cập nhật từ thiết bị khác — đang đồng bộ lại.' });
            await get().adventureHydrateProgress();
          } else if (err.retryable) {
            set({
              adventurePendingRecoveryCount: adventureRemoteRepo.cache.listRecoveryOps(tenantId, playerId).length,
              adventureSyncNotice: 'Mất kết nối — điểm dừng đã lưu tạm và sẽ tự đồng bộ khi có mạng.',
            });
          }
        }
      }
    },

    adventureTriggerClimbSeal: async (sealId) => {
      const s = get();
      const run = s.adventureProgress.activeRun;
      if (!run) return;
      if (run.checkpoint.collectedSealIds.includes(sealId)) return;
      if (run.pendingOffer && run.pendingOffer.sourceId === sealId && !run.pendingOffer.selectedId) {
        return;
      }

      const pregenerated = s.adventurePregeneratedOffers.find(
        (o) => o.sourceType === 'climb_seal' && o.sourceId === sealId
      );
      const offer = pregenerated
        ? {
            offerId: `pregen_climb_seal_${sealId}_${run.runId}`,
            source: 'climb_seal' as const,
            sourceId: sealId,
            options: pregenerated.choices,
            seed: run.seed,
            selectedId: null,
          }
        : generateUpgradeOffer({
            offerId: `local_climb_seal_${sealId}_${run.runId}`,
            source: 'climb_seal',
            sourceId: sealId,
            seed: run.seed,
            build: run.climbingBuild,
            sealIndex: run.checkpoint.collectedSealIds.length,
          });

      set((prev) => {
        const curRun = prev.adventureProgress.activeRun;
        if (!curRun) return {};
        const nextRun: RunContext = {
          ...curRun,
          scene: 'UPGRADE_SELECT',
          pendingOffer: offer,
          offerHistory: [...curRun.offerHistory.filter((o) => o.offerId !== offer.offerId), offer],
          checkpoint: {
            ...curRun.checkpoint,
            collectedSealIds: curRun.checkpoint.collectedSealIds.includes(sealId)
              ? curRun.checkpoint.collectedSealIds
              : [...curRun.checkpoint.collectedSealIds, sealId],
          },
        };
        const nextProgress: PlayerProgress = {
          ...prev.adventureProgress,
          activeRun: nextRun,
        };
        adventureRemoteRepo.cache.cacheProgress(nextProgress);
        return { adventureProgress: nextProgress };
      });
    },

    adventureSelectUpgradeOption: async (selectedId) => {
      const s = get();
      const run = s.adventureProgress.activeRun;
      if (!run || !run.pendingOffer) return;

      const isBossLoot = run.pendingOffer.source === 'boss_loot';
      const targetBuild = isBossLoot ? run.activeBuild : run.climbingBuild;
      const { build: updatedBuild, offer: resolvedOffer } = applyUpgradeChoice(
        targetBuild,
        run.pendingOffer,
        selectedId
      );

      set((prev) => {
        const curRun = prev.adventureProgress.activeRun;
        if (!curRun) return {};
        const nextRun: RunContext = {
          ...curRun,
          scene: isBossLoot ? 'BOSS_COMBAT' : 'CLIMBING',
          climbingBuild: isBossLoot ? curRun.climbingBuild : updatedBuild,
          activeBuild: isBossLoot ? updatedBuild : cloneRunBuild(updatedBuild),
          pendingOffer: null,
          offerHistory: [
            ...curRun.offerHistory.filter((o) => o.offerId !== resolvedOffer.offerId),
            resolvedOffer,
          ],
          updatedAt: new Date().toISOString(),
        };
        const nextProgress: PlayerProgress = {
          ...prev.adventureProgress,
          activeRun: nextRun,
          updatedAt: nextRun.updatedAt,
        };
        adventureRemoteRepo.cache.cacheProgress(nextProgress);
        return { adventureProgress: nextProgress };
      });
    },

    adventureEnterBossGate: async () => {
      const s = get();
      const run = s.adventureProgress.activeRun;
      if (!run) return;

      let nextRevision = run.revision;
      if (!run.checkpoint.gateUnlocked) {
        try {
          const gatedRun = await adventureRemoteRepo.enterBossGate(run.runId, run.revision);
          if (typeof gatedRun?.revision === 'number') {
            nextRevision = gatedRun.revision;
          }
        } catch (err) {
          if (isApiError(err) && err.code === 'REVISION_CONFLICT') {
            await get().adventureHydrateProgress();
            return;
          }
          // Offline / transient fallback: still open boss gate locally
        }
      }

      set((prev) => {
        const curRun = prev.adventureProgress.activeRun;
        if (!curRun) return {};
        const nextRun: RunContext = {
          ...curRun,
          scene: 'BOSS_GATE',
          revision: nextRevision,
          activeBuild: cloneRunBuild(curRun.climbingBuild),
          checkpoint: {
            ...curRun.checkpoint,
            gateUnlocked: true,
          },
          updatedAt: new Date().toISOString(),
        };
        const nextProgress: PlayerProgress = {
          ...prev.adventureProgress,
          activeRun: nextRun,
          updatedAt: nextRun.updatedAt,
        };
        adventureRemoteRepo.cache.cacheProgress(nextProgress);
        return {
          adventureProgress: nextProgress,
          screen: '_BOSS_GATE',
        };
      });
    },

    adventureEquipLoadout: async (techniqueIds) => {
      set({ adventureSyncing: true, inlineError: null });
      try {
        const updated = await adventureRemoteRepo.equipLoadout(techniqueIds);
        set({ adventureProgress: updated, adventureSyncing: false });
      } catch (err) {
        set({ adventureSyncing: false });
        if (isApiError(err) && err.code === 'REVISION_CONFLICT') {
          await get().adventureHydrateProgress();
        } else {
          set({ inlineError: isApiError(err) ? err.detail : 'Không thể trang bị bộ kỹ thuật.' });
        }
      }
    },

    autoBasicEnabled: false,
    setAutoBasicEnabled: (enabled) => set({ autoBasicEnabled: enabled }),

    adventureEquipUltimate: async (ultimateId) => {
      set({ adventureSyncing: true });
      try {
        const updated = await adventureRemoteRepo.equipUltimate(ultimateId);
        set({ adventureProgress: updated, adventureSyncing: false });
      } catch (err) {
        set({ adventureSyncing: false });
        if (isApiError(err) && err.code === 'REVISION_CONFLICT') {
          await get().adventureHydrateProgress();
        } else {
          set({ inlineError: isApiError(err) ? err.detail : 'Không thể trang bị Tuyệt kỹ.' });
        }
      }
    },

    adventureStartBossAttempt: async (options) => {
      const s = get();
      const run = s.adventureProgress.activeRun;
      if (!run || s.adventureSyncing) return;

      const equippedUltimateId = s.adventureProgress.equippedUltimateId || run.equippedUltimateId;
      const equippedLoadout = s.adventureProgress.equippedLoadout;
      let attemptId = generateUuidV4();
      let nextRevision = run.revision;

      if (!options?.practice) {
        try {
          const remoteAttempt = await adventureRemoteRepo.startBossAttempt(
            run.runId,
            run.revision,
            equippedUltimateId,
            equippedLoadout
          );
          if (remoteAttempt?.attemptId) {
            attemptId = remoteAttempt.attemptId;
          }
          if (typeof remoteAttempt?.runRevision === 'number') {
            nextRevision = remoteAttempt.runRevision;
          }
        } catch (err) {
          if (isApiError(err) && err.code === 'INVALID_STATE_TRANSITION') {
            try {
              const gatedRun = await adventureRemoteRepo.enterBossGate(run.runId, nextRevision);
              nextRevision = gatedRun.revision;
              const remoteAttempt = await adventureRemoteRepo.startBossAttempt(
                run.runId,
                nextRevision,
                equippedUltimateId,
                equippedLoadout
              );
              if (remoteAttempt?.attemptId) {
                attemptId = remoteAttempt.attemptId;
              }
              if (typeof remoteAttempt?.runRevision === 'number') {
                nextRevision = remoteAttempt.runRevision;
              }
            } catch {
              // Offline / fallback: keep UUID v4 locally
            }
          } else if (isApiError(err) && err.code === 'REVISION_CONFLICT') {
            await get().adventureHydrateProgress();
            return;
          }
          // Offline / transient fallback: keep UUID v4 locally so finish can still sync
        }
      }

      set((prev) => {
        const curRun = prev.adventureProgress.activeRun;
        if (!curRun) return {};
        const nextRun: RunContext = {
          ...curRun,
          scene: 'BOSS_COMBAT',
          bossAttemptId: attemptId,
          revision: nextRevision,
          equippedUltimateId,
          activeBuild: cloneRunBuild(curRun.climbingBuild),
          bossLootClaimedThresholds: [],
          offerHistory: curRun.offerHistory.filter((offer) => offer.source !== 'boss_loot'),
          pendingOffer: null,
          updatedAt: new Date().toISOString(),
        };
        const nextProgress: PlayerProgress = {
          ...prev.adventureProgress,
          activeRun: nextRun,
          updatedAt: nextRun.updatedAt,
        };
        adventureRemoteRepo.cache.cacheProgress(nextProgress);
        return {
          adventureProgress: nextProgress,
          adventureBossPracticeReplay: Boolean(options?.practice),
          adventureVictoryInfo: null,
          inlineError: null,
          screen: '_BOSS_ARENA',
        };
      });
    },

    adventureCompleteBossPractice: async () => {
      set((prev) => {
        const nextTutorialFlags = { ...prev.adventureProgress.tutorialFlags, bossPracticeDone: true };
        const nextRun = prev.adventureProgress.activeRun
          ? { ...prev.adventureProgress.activeRun, tutorialFlags: nextTutorialFlags }
          : null;
        const nextProgress: PlayerProgress = {
          ...prev.adventureProgress,
          tutorialFlags: nextTutorialFlags,
          activeRun: nextRun,
        };
        adventureRemoteRepo.cache.cacheProgress(nextProgress);
        return {
          adventureBossPracticeReplay: false,
          adventureProgress: nextProgress,
          adventurePendingTutorialFlags: {
            ...(prev.adventurePendingTutorialFlags ?? {}),
            bossPracticeDone: true,
          },
        };
      });
    },

    adventureReplayBossPractice: () => {
      set({ adventureBossPracticeReplay: true, screen: '_BOSS_ARENA' });
    },

    adventureTriggerBossLoot: async (threshold) => {
      const s = get();
      const run = s.adventureProgress.activeRun;
      if (!run) return;
      if (run.bossLootClaimedThresholds.includes(threshold)) return;

      const sourceId = String(threshold);
      const pregenerated = s.adventurePregeneratedOffers.find(
        (o) => o.sourceType === 'boss_loot' && o.sourceId === sourceId
      );
      const offer = pregenerated
        ? {
            offerId: `pregen_boss_loot_${sourceId}_${run.runId}`,
            source: 'boss_loot' as const,
            sourceId,
            options: pregenerated.choices,
            seed: run.seed,
            selectedId: null,
          }
        : generateUpgradeOffer({
            offerId: `local_boss_loot_${sourceId}_${run.runId}`,
            source: 'boss_loot',
            sourceId,
            seed: run.seed,
            build: run.activeBuild,
          });

      set((prev) => {
        const curRun = prev.adventureProgress.activeRun;
        if (!curRun) return {};
        const nextRun: RunContext = {
          ...curRun,
          scene: 'BOSS_UPGRADE_SELECT',
          pendingOffer: offer,
          offerHistory: [...curRun.offerHistory.filter((o) => o.offerId !== offer.offerId), offer],
          bossLootClaimedThresholds: curRun.bossLootClaimedThresholds.includes(threshold)
            ? curRun.bossLootClaimedThresholds
            : [...curRun.bossLootClaimedThresholds, threshold],
        };
        const nextProgress: PlayerProgress = {
          ...prev.adventureProgress,
          activeRun: nextRun,
        };
        adventureRemoteRepo.cache.cacheProgress(nextProgress);
        return { adventureProgress: nextProgress };
      });
    },

    adventureResolveBossDefeat: async (telemetry) => {
      const s = get();
      const run = s.adventureProgress.activeRun;
      if (!run || !run.bossAttemptId || s.adventureSyncing) return;
      const { tenantId, playerId } = getTenantAndPlayer(s.profile);

      set({ adventureSyncing: true });
      try {
        const res = await adventureRemoteRepo.finishBossAttempt(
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
            offerSelections: run.offerHistory
              .filter((o): o is typeof o & { selectedId: string } => Boolean(o.selectedId))
              .map(
                (o): OfferSelectionDto => ({
                  sourceType: o.source,
                  sourceId: o.sourceId,
                  optionId: o.selectedId,
                })
              ),
            collectedSealIds: run.checkpoint.collectedSealIds,
            platformIds: run.checkpoint.claimedPlatformIds,
            tutorialFlags: s.adventurePendingTutorialFlags ?? undefined,
            events: [{ eventType: 'FINISH', clientTsMs: Date.now(), payload: { outcome: 'defeat' } }],
          }
        );
        const nextProgress = res.progress
          ? mapProgressDtoToPlayerProgress(res.progress)
          : s.adventureProgress;
        set({
          adventureProgress: nextProgress,
          adventurePendingTutorialFlags: null,
          adventureSyncing: false,
          wallet: { ...s.wallet, goldG: res.newCoins },
        });
      } catch (err) {
        set({ adventureSyncing: false });
        if (isApiError(err)) {
          if (err.code === 'REVISION_CONFLICT') {
            set({ adventureSyncNotice: 'Tiến trình đã được đồng bộ lại từ máy chủ.' });
            await get().adventureHydrateProgress();
          } else if (err.retryable) {
            set({
              adventurePendingRecoveryCount: adventureRemoteRepo.cache.listRecoveryOps(tenantId, playerId).length,
              adventureSyncNotice: 'Mất kết nối — kết quả trận đấu đã lưu tạm để đồng bộ lại.',
            });
          }
        }
      }
    },

    adventureResolveBossVictory: async (telemetry) => {
      const s = get();
      const run = s.adventureProgress.activeRun;
      if (!run || !run.bossAttemptId || s.adventureSyncing) return;
      const { tenantId, playerId } = getTenantAndPlayer(s.profile);

      set({ adventureSyncing: true, inlineError: null, adventureVictoryInfo: null });
      try {
        const res = await adventureRemoteRepo.finishBossAttempt(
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
            offerSelections: run.offerHistory
              .filter((o): o is typeof o & { selectedId: string } => Boolean(o.selectedId))
              .map(
                (o): OfferSelectionDto => ({
                  sourceType: o.source,
                  sourceId: o.sourceId,
                  optionId: o.selectedId,
                })
              ),
            collectedSealIds: run.checkpoint.collectedSealIds,
            platformIds: run.checkpoint.claimedPlatformIds,
            tutorialFlags: s.adventurePendingTutorialFlags ?? undefined,
            events: [{ eventType: 'FINISH', clientTsMs: Date.now(), payload: { outcome: 'victory' } }],
          }
        );
        if (!res.verified || res.outcome !== 'victory') {
          set({ adventureSyncing: false, inlineError: 'Máy chủ chưa xác nhận chiến thắng.' });
          return;
        }
        const nextProgress = res.progress
          ? mapProgressDtoToPlayerProgress(res.progress)
          : s.adventureProgress;
        const nextChapterId = res.unlockedChapterId ?? null;
        set((prev) => ({
          adventureProgress: nextProgress,
          adventurePendingTutorialFlags: null,
          adventureSelectedChapterId: nextChapterId ?? run.chapterId,
          adventureSyncing: false,
          adventureVictoryInfo: {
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
        set({ adventureSyncing: false });
        if (isApiError(err)) {
          if (err.code === 'REVISION_CONFLICT') {
            set({ adventureSyncNotice: 'Tiến trình đã được đồng bộ lại từ máy chủ.' });
            await get().adventureHydrateProgress();
          } else if (err.code === 'VERIFICATION_REJECTED') {
            set({ inlineError: 'Máy chủ chưa xác nhận kết quả trận đấu.' });
            await get().adventureHydrateProgress();
          } else if (err.retryable) {
            set({
              adventurePendingRecoveryCount: adventureRemoteRepo.cache.listRecoveryOps(tenantId, playerId).length,
              adventureSyncNotice: 'Mất kết nối — kết quả chiến thắng đã được lưu tạm để xác thực lại khi có mạng.',
            });
          } else {
            set({ inlineError: err.detail });
          }
        }
      }
    },

    adventureAbandonRunToLobby: async () => {
      const run = get().adventureProgress.activeRun;
      if (pendingCheckpointBatch?.timer) {
        clearTimeout(pendingCheckpointBatch.timer);
      }
      pendingCheckpointBatch = null;
      if (run) {
        try {
          await adventureRemoteRepo.abandonRun(run.runId);
        } catch {
          // Non-blocking: return to lobby even if offline
        }
      }
      set({ screen: 'U04_HUB', navHistory: [], adventureVictoryInfo: null });
    },

    adventureEquipSkin: async (skinId) => {
      set({ adventureSyncing: true });
      try {
        const updated = await adventureRemoteRepo.equipSkin(skinId);
        set({
          adventureProgress: updated,
          adventureActiveSkinId: updated.activeSkinId,
          adventureOwnedSkinIds: updated.ownedSkinIds,
          adventureSyncing: false,
        });
      } catch (err) {
        set({
          adventureSyncing: false,
          inlineError: isApiError(err) ? err.detail : 'Không thể trang bị ngoại hình.',
        });
      }
    },

    adventureUnlockSkin: async (skinId) => {
      set({ adventureSyncing: true, inlineError: null });
      try {
        const updated = await adventureRemoteRepo.unlockSkin(skinId);
        const skin = _SKINS.find((sk) => sk.id === skinId);
        set((prev) => ({
          adventureProgress: updated,
          adventureActiveSkinId: updated.activeSkinId,
          adventureOwnedSkinIds: updated.ownedSkinIds,
          wallet: { ...prev.wallet, goldG: updated.coins },
          adventureSyncing: false,
          lastRewardBanner: skin ? `Đã mở khóa ${skin.name}!` : 'Đã mở khóa ngoại hình mới!',
        }));
        return true;
      } catch (err) {
        set({
          adventureSyncing: false,
          inlineError: isApiError(err) ? err.detail : 'Không thể mở khóa ngoại hình này.',
        });
        return false;
      }
    },

    adventureClearLeaseConflict: () => set({ adventureLeaseConflict: null }),

    adventureFetchDailyMissions: async () => {
      set({ adventureMissionLoading: true, adventureMissionError: null });
      try {
        const res = await adventureMissionClient.getDailyMissions();
        set({
          adventureDailyMissions: res,
          adventureActiveForm: res.activeForm,
          adventureMissionLoading: false,
        });
        return res;
      } catch (err) {
        const msg = isApiError(err) ? err.detail : 'Không thể tải danh sách nhiệm vụ ngày.';
        set({ adventureMissionLoading: false, adventureMissionError: msg });
        return null;
      }
    },

    adventureSwapDailySlot: async (slotId) => {
      const current = get().adventureDailyMissions;
      if (!current) return false;
      set({ adventureMissionLoading: true, adventureMissionError: null, inlineError: null });
      try {
        const res = await adventureMissionClient.swapDailySlot({
          dailyAssignmentId: current.assignment.slots.find((sl) => sl.slotId === slotId)?.dailyAssignmentId ?? '',
          slotId,
          idempotencyKey: createIdempotencyKey(`swap:${slotId}`),
        });
        set((prev) => ({
          adventureDailyMissions: prev.adventureDailyMissions
            ? { ...prev.adventureDailyMissions, assignment: res.assignment }
            : prev.adventureDailyMissions,
          adventureMissionLoading: false,
          lastRewardBanner: 'Đã đổi nhiệm vụ ngày thành công!',
        }));
        return true;
      } catch (err) {
        const msg = isApiError(err) ? err.detail : 'Không thể đổi nhiệm vụ.';
        set({ adventureMissionLoading: false, adventureMissionError: msg, inlineError: msg });
        return false;
      }
    },

    adventureRecoverActiveAttempt: async () => {
      try {
        const scope = getTenantAndPlayer(get().profile);
        const key = 'adventure.pendingFinish:' + scope.tenantId + ':' + scope.playerId;
        let pending: { attempt: MissionAttempt; challengeConfig: ChallengeConfig; payload: FinishMissionAttemptRequest } | null = null;
        try {
          const saved = typeof window !== 'undefined' ? window.sessionStorage.getItem(key) : null;
          if (saved) pending = JSON.parse(saved);
        } catch { /* Storage unavailable or corrupt. Server recovery still applies. */ }
        if (pending?.attempt?.attemptId && pending.payload?.idempotencyKey && pending.challengeConfig) {
          set({ adventureActiveAttempt: { attempt: pending.attempt, challengeConfig: pending.challengeConfig } });
          if (await get().adventureFinishMissionAttempt(pending.attempt.attemptId, pending.payload)) return null;
          return null; // Preserve uncertain submission until a later recovery attempt.
        }
        const res = await adventureMissionClient.getActiveAttempt();
        if (res.attempt && res.challengeConfig) {
          set({ adventureActiveAttempt: { attempt: res.attempt, challengeConfig: res.challengeConfig } });
        } else {
          set({ adventureActiveAttempt: null });
        }
        return res;
      } catch {
        return null;
      }
    },

    adventureStartMissionAttempt: async (slotId, entitlementIndex, difficulty) => {
      const identity = getTenantAndPlayer(get().profile);
      try {
        const saved = typeof window !== 'undefined' && window.sessionStorage.getItem(
          'adventure.pendingFinish:' + identity.tenantId + ':' + identity.playerId);
        if (saved) {
          await get().adventureRecoverActiveAttempt();
          set({ inlineError: 'Đã kiểm tra lại kết quả trước đó. Hãy chọn nhiệm vụ sau khi có xác nhận.' });
          return null;
        }
      } catch { /* Server remains authoritative if local storage is unavailable. */ }
      const current = get().adventureDailyMissions;
      const slot = current?.assignment.slots.find((s) => s.slotId === slotId);
      if (!current || !slot) {
        set({ inlineError: 'Không tìm thấy nhiệm vụ hợp lệ.' });
        return null;
      }
      const expectedRevision = current.assignment.revision ?? 0;
      set({ adventureMissionLoading: true, adventureMissionError: null, adventureLeaseConflict: null, inlineError: null });
      try {
        const res = await adventureMissionClient.startMissionAttempt({
          dailyAssignmentId: slot.dailyAssignmentId,
          slotId,
          entitlementIndex,
          difficulty,
          deviceId: getOrCreateDeviceId(),
          expectedRevision,
          idempotencyKey: createIdempotencyKey(`start:${slotId}:${entitlementIndex}`),
        });
        set({
          adventureActiveAttempt: { attempt: res.attempt, challengeConfig: res.challengeConfig },
          adventureLastMissionResult: null,
          adventureMissionLoading: false,
        });
        return res;
      } catch (err) {
        const rawErr = isApiError(err) ? err.raw : err;
        const conflict = parseLeaseConflictError(rawErr);
        if (conflict || (isApiError(err) && err.code === 'ATTEMPT_LEASE_CONFLICT')) {
          const fallbackConflict: AttemptLeaseConflictError = conflict ?? {
            code: 'ATTEMPT_LEASE_CONFLICT',
            httpStatus: 409,
            activeAttemptId: '',
            activeDeviceId: 'other-device',
            leaseExpiresAt: '',
          };
          set({
            adventureMissionLoading: false,
            adventureLeaseConflict: fallbackConflict,
            inlineError: 'Nhiệm vụ đang được thực hiện trên thiết bị khác.',
          });
          return null;
        }
        if (isApiError(err) && err.code === 'REVISION_CONFLICT') {
          try {
            await get().fetchAdventureMissions();
            const refreshed = get().adventureMissionOverview;
            const refreshedSlot = refreshed?.assignment.slots.find((s) => s.slotId === slotId);
            if (refreshed && refreshedSlot) {
              const retryRes = await adventureMissionClient.startMissionAttempt({
                dailyAssignmentId: refreshedSlot.dailyAssignmentId,
                slotId,
                entitlementIndex,
                difficulty,
                deviceId: getOrCreateDeviceId(),
                expectedRevision: refreshed.assignment.revision ?? 0,
                idempotencyKey: createIdempotencyKey(`start:${slotId}:${entitlementIndex}`),
              });
              set({
                adventureActiveAttempt: { attempt: retryRes.attempt, challengeConfig: retryRes.challengeConfig },
                adventureLastMissionResult: null,
                adventureMissionLoading: false,
              });
              return retryRes;
            }
          } catch (retryErr) {
            const retryMsg = isApiError(retryErr) ? retryErr.detail : 'Không thể bắt đầu nhiệm vụ.';
            set({ adventureMissionLoading: false, adventureMissionError: retryMsg, inlineError: retryMsg });
            return null;
          }
        }
        const msg = isApiError(err) ? err.detail : 'Không thể bắt đầu nhiệm vụ.';
        set({ adventureMissionLoading: false, adventureMissionError: msg, inlineError: msg });
        return null;
      }
    },

    adventureHeartbeatMissionAttempt: async (attemptId, payload) => {
      const res = await adventureMissionClient.heartbeatMissionAttempt(attemptId, payload);
      set((prev) =>
        prev.adventureActiveAttempt && prev.adventureActiveAttempt.attempt.attemptId === attemptId
          ? {
              adventureActiveAttempt: {
                ...prev.adventureActiveAttempt,
                attempt: {
                  ...prev.adventureActiveAttempt.attempt,
                  lease: res.lease,
                  accountedElapsedMs: res.accountedElapsedMs,
                },
              },
            }
          : prev
      );
      return res;
    },

    adventureFinishMissionAttempt: async (attemptId, payload) => {
      set({ adventureMissionLoading: true, adventureMissionError: null, inlineError: null });
      try {
        const identity = getTenantAndPlayer(get().profile);
        const samePlayer = () => {
          const current = getTenantAndPlayer(get().profile);
          return current.tenantId === identity.tenantId && current.playerId === identity.playerId;
        };
        const journalKey = 'adventure.pendingFinish:' + identity.tenantId + ':' + identity.playerId;
        const active = get().adventureActiveAttempt;
        if (active?.attempt.attemptId === attemptId && typeof window !== 'undefined') {
          try { window.sessionStorage.setItem(journalKey, JSON.stringify({ ...active, payload })); }
          catch { /* Private browsing may disable storage. In-memory replay remains available. */ }
        }
        const submit = () => adventureMissionClient.finishMissionAttempt(attemptId, payload);
        const res = await submit().catch((error: unknown) => {
          // A lost response can hide a committed reward. Replay the identical request once.
          if (!isApiError(error) || error.code !== 'NETWORK_ERROR' || !samePlayer() ||
              get().adventureActiveAttempt?.attempt.attemptId !== attemptId) throw error;
          return submit();
        });
        if (!samePlayer() || get().adventureActiveAttempt?.attempt.attemptId !== attemptId) {
          set({ adventureMissionLoading: false });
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
          adventureActiveAttempt: null,
          adventureLastMissionResult: res,
          adventureCharacterStats: res.updatedStats ?? prev.adventureCharacterStats,
          adventureActiveForm: res.updatedForm ?? prev.adventureActiveForm,
          adventureDailyMissions: prev.adventureDailyMissions
            ? {
                ...prev.adventureDailyMissions,
                quotasBySlot: {
                  ...prev.adventureDailyMissions.quotasBySlot,
                  [res.attempt.slotId]: res.updatedQuota,
                },
                activeForm: res.updatedForm ?? prev.adventureDailyMissions.activeForm,
              }
            : prev.adventureDailyMissions,
          adventureMissionLoading: false,
          lastRewardBanner: res.result.passed ? banner : null,
        }));
        await Promise.allSettled([
          get().adventureFetchDailyMissions(),
          get().adventureFetchCharacterStats(),
          get().adventureHydrateProgress(),
        ]);
        return res;
      } catch (err) {
        const msg = isApiError(err) ? err.detail : 'Không thể xác thực kết quả nhiệm vụ.';
        set({ adventureMissionLoading: false, adventureMissionError: msg, inlineError: msg });
        return null;
      }
    },

    adventureRetryMissionAttempt: async (attemptId, payload) => {
      const res = await adventureMissionClient.retryMissionAttempt(attemptId, payload);
      set((prev) =>
        prev.adventureActiveAttempt && prev.adventureActiveAttempt.attempt.attemptId === attemptId
          ? {
              adventureActiveAttempt: {
                ...prev.adventureActiveAttempt,
                attempt: res.attempt,
              },
            }
          : prev
      );
      return res;
    },

    adventureCancelMissionAttempt: async (attemptId, payload) => {
      set({ adventureMissionLoading: true });
      try {
        await adventureMissionClient.cancelMissionAttempt(attemptId, payload);
        set((state) => state.adventureActiveAttempt?.attempt.attemptId === attemptId
          ? { adventureActiveAttempt: null } : {});
      } catch (error) {
        set({ inlineError: 'Chưa xác nhận được việc thoát. Hãy kiểm tra lại lượt tập khi có mạng.' });
        throw error;
      } finally {
        set({ adventureMissionLoading: false });
        await get().adventureFetchDailyMissions();
      }
    },

    adventureExpireMissionAttempt: async (attemptId, clientElapsedMs) => {
      set({ adventureMissionLoading: true });
      try {
        await adventureMissionClient.expireMissionAttempt(attemptId, {
          attemptId,
          deviceId: getOrCreateDeviceId(),
          clientElapsedMs,
        });
      } finally {
        set({ adventureActiveAttempt: null, adventureMissionLoading: false });
        await get().adventureFetchDailyMissions();
      }
    },

    adventureStartQuizSession: async (req) => {
      set({ adventureMissionLoading: true, adventureMissionError: null, adventureQuizResult: null, inlineError: null });
      try {
        const res = await adventureMissionClient.startQuizSession(req);
        set({ adventureQuizSession: res.session, adventureMissionLoading: false });
        return res.session;
      } catch (err) {
        const msg = isApiError(err) ? err.detail : 'Không thể khởi tạo phiên Quiz.';
        set({ adventureMissionLoading: false, adventureMissionError: msg, inlineError: msg });
        return null;
      }
    },

    adventureSubmitQuizSession: async (sessionId, req) => {
      set({ adventureMissionLoading: true, adventureMissionError: null, inlineError: null });
      try {
        const res = await adventureMissionClient.submitQuizSession(sessionId, req);
        if (res.session.status === 'PASSED') {
          gameAudio.playCue(res.unlockedEntitlement ? 'ACHIEVEMENT' : 'REWARD');
        }
        set({
          adventureQuizSession: res.session,
          adventureQuizResult: res,
          adventureMissionLoading: false,
          lastRewardBanner: res.unlockedEntitlement
            ? 'Mở khóa +1 lượt thưởng nhiệm vụ thành công!'
            : res.rewardClaim
              ? `Hoàn thành Quiz! +${res.rewardClaim.coinsDelta} G · +${res.rewardClaim.expDelta} XP`
              : null,
        });
        await Promise.allSettled([
          get().adventureFetchDailyMissions(),
          get().adventureFetchCharacterStats(),
          get().adventureHydrateProgress(),
        ]);
        return res;
      } catch (err) {
        const msg = isApiError(err) ? err.detail : 'Không thể nộp bài Quiz.';
        set({ adventureMissionLoading: false, adventureMissionError: msg, inlineError: msg });
        return null;
      }
    },

    adventureFetchCharacterStats: async () => {
      set({ adventureMissionLoading: true, adventureMissionError: null });
      try {
        const res = await adventureMissionClient.getCharacterStatsAndForm();
        set({
          adventureCharacterStats: res.stats,
          adventureActiveForm: res.activeForm,
          adventureRecentClaims: res.recentClaims,
          adventureMissionLoading: false,
        });
        return res;
      } catch (err) {
        const msg = isApiError(err) ? err.detail : 'Không thể tải chỉ số nhân vật.';
        set({ adventureMissionLoading: false, adventureMissionError: msg });
        return null;
      }
    },

    adventureConfirmAttendance: async (req) => {
      set({ adventureMissionLoading: true, adventureMissionError: null, inlineError: null });
      try {
        const res = await adventureMissionClient.confirmAttendance(req);
        gameAudio.playCue('REWARD');
        set((prev) => ({
          adventureActiveForm: res.updatedForm,
          adventureMissionLoading: false,
          lastRewardBanner: `Đã xác nhận điểm danh! +${res.rewardClaim.coinsDelta} G · +${res.rewardClaim.expDelta} XP`,
          adventureAttendanceHistory: [
            {
              studentId: req.studentId,
              classSessionId: req.classSessionId,
              note: req.note,
              claim: res.rewardClaim,
              confirmedAt: res.rewardClaim.createdAt,
            },
            ...prev.adventureAttendanceHistory,
          ].slice(0, 30),
        }));
        await Promise.allSettled([
          get().adventureFetchDailyMissions(),
          get().adventureFetchCharacterStats(),
        ]);
        return res;
      } catch (err) {
        const msg = isApiError(err) ? err.detail : 'Không thể xác nhận điểm danh.';
        set({ adventureMissionLoading: false, adventureMissionError: msg, inlineError: msg });
        return null;
      }
    },

    navigate: (screen, params = {}) => {
      gameAudio.playCue('UI_TAP');
      const TOP_TABS: GameScreenId[] = ['U04_HUB', 'U05_MISSIONS', 'U12_COMMANDER', '_COLLECTION'];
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

  };
});

function gameSave(state: GameStoreState) {
  return {
    profile: state.profile,
    policy: state.policy,
    screen: state.screen,
    adventureSelectedChapterId: state.adventureSelectedChapterId,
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
