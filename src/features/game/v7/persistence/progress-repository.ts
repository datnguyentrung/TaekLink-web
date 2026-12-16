import { getChapterDefinition, getNextChapterId } from '../catalog/chapters';
import { cloneRunBuild, createInitialRunBuild } from '../catalog/skills';
import { DEFAULT_ULTIMATE_ID } from '../catalog/ultimates';
import {
  V7_CATALOG_VERSION,
  isV7ApiError,
  v7GameApi,
  type V7BossAttemptFinishResponse,
  type V7BossAttemptResponse,
  type V7CheckpointRequest,
  type V7CheckpointResponse,
  type V7CreateOfferRequest,
  type V7FinishBossAttemptRequest,
  type V7GameApiClient,
  type V7OfferResponse,
  type V7ProgressResponse,
  type V7RunDto,
  type V7TutorialFlags,
} from '../api/v7-game.api';
import type {
  ChapterDefinition,
  CombatStats,
  RewardClaimRecord,
  RunContext,
  UpgradeOffer,
  V7SceneState,
} from '../contracts/v7.types';

export const V7_PROGRESS_SCHEMA_VERSION = 2;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PlayerV7Progress {
  schemaVersion: number;
  tenantId: string;
  playerId: string;
  catalogVersion: string;
  revision: number;
  level: number;
  unlockedChapterIds: ChapterDefinition['id'][];
  completedChapterIds: ChapterDefinition['id'][];
  ownedUltimateIds: string[];
  equippedUltimateId: string;
  ownedSkinIds: string[];
  activeSkinId: string;
  coins: number;
  exp: number;
  claims: Record<string, RewardClaimRecord>;
  activeRun: RunContext | null;
  tutorialFlags: V7TutorialFlags;
  updatedAt: string;
}

export interface V7UiPreferences {
  selectedChapterId?: ChapterDefinition['id'];
  showRanges?: boolean;
  reducedMotionOverride?: boolean | null;
}

export type PendingRecoveryOperation =
  | {
      id: string;
      kind: 'checkpoint';
      idempotencyKey: string;
      tenantId: string;
      playerId: string;
      runId: string;
      payload: V7CheckpointRequest;
      createdAt: string;
      attempts: number;
    }
  | {
      id: string;
      kind: 'finish_boss_attempt';
      idempotencyKey: string;
      tenantId: string;
      playerId: string;
      runId: string;
      attemptId: string;
      payload: V7FinishBossAttemptRequest;
      createdAt: string;
      attempts: number;
    };

export type SaveRunResult =
  | { ok: true; progress: PlayerV7Progress }
  | { ok: false; reason: 'REVISION_CONFLICT' | 'TENANT_MISMATCH' };

export function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

const fallbackStorage = createMemoryStorage();

function getDefaultStorage(): StorageLike {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore restricted storage environments and use memory fallback.
  }
  return fallbackStorage;
}

export function buildProgressStorageKey(tenantId: string, playerId: string): string {
  return `taeklink:v7:cache:v${V7_PROGRESS_SCHEMA_VERSION}:${tenantId}:${playerId}`;
}

export function buildRecoveryQueueStorageKey(tenantId: string, playerId: string): string {
  return `taeklink:v7:recovery:v${V7_PROGRESS_SCHEMA_VERSION}:${tenantId}:${playerId}`;
}

export function buildUiPreferencesStorageKey(tenantId: string, playerId: string): string {
  return `taeklink:v7:prefs:v1:${tenantId}:${playerId}`;
}

export function buildRewardClaimKey(
  tenantId: string,
  playerId: string,
  sourceType: RewardClaimRecord['sourceType'],
  sourceId: string
): string {
  return `${tenantId}:${playerId}:${sourceType}:${sourceId}`;
}

export function createInitialProgress(
  tenantId: string,
  playerId: string,
  now = new Date().toISOString()
): PlayerV7Progress {
  return {
    schemaVersion: V7_PROGRESS_SCHEMA_VERSION,
    tenantId,
    playerId,
    catalogVersion: V7_CATALOG_VERSION,
    revision: 0,
    level: 1,
    unlockedChapterIds: ['ch1_dojo'],
    completedChapterIds: [],
    ownedUltimateIds: [DEFAULT_ULTIMATE_ID],
    equippedUltimateId: DEFAULT_ULTIMATE_ID,
    ownedSkinIds: ['tbot_classic'],
    activeSkinId: 'tbot_classic',
    coins: 0,
    exp: 0,
    claims: {},
    activeRun: null,
    tutorialFlags: {
      climbDone: false,
      bossPracticeDone: false,
    },
    updatedAt: now,
  };
}

export function mapBackendSceneToV7Scene(scene: string): V7SceneState {
  if (scene === 'BOSS_ARENA') return 'BOSS_COMBAT';
  if (scene === 'VICTORY') return 'BOSS_VICTORY';
  return scene as V7SceneState;
}

export interface RunMappingContext {
  tenantId: string;
  playerId: string;
  equippedUltimateId: string;
  ownedUltimateIds: string[];
  tutorialFlags: V7TutorialFlags;
  existingRun?: RunContext | null;
}

export function mapRunDtoToRunContext(dto: V7RunDto, ctx: RunMappingContext): RunContext {
  const chapter = getChapterDefinition(dto.chapterId);
  const floorId = chapter.platforms[0]?.id ?? `${dto.chapterId}_p0`;
  const visited = Array.isArray(dto.visitedPlatformIds) && dto.visitedPlatformIds.length > 0
    ? dto.visitedPlatformIds
    : [floorId];
  const lastSafePlatformId = visited[visited.length - 1] ?? floorId;
  const now = new Date().toISOString();
  const prev = ctx.existingRun && ctx.existingRun.runId === dto.runId ? ctx.existingRun : null;

  return {
    runId: dto.runId,
    tenantId: ctx.tenantId,
    playerId: ctx.playerId,
    chapterId: dto.chapterId,
    scene: mapBackendSceneToV7Scene(dto.scene),
    seed: dto.seed,
    activeMs: prev?.activeMs ?? 0,
    statSnapshot: dto.combatStats,
    climbingBuild: cloneRunBuild(dto.climbingBuild),
    activeBuild: cloneRunBuild(dto.activeBuild),
    equippedUltimateId: ctx.equippedUltimateId,
    ownedUltimateIds: [...ctx.ownedUltimateIds],
    checkpoint: {
      chapterId: dto.chapterId,
      lastSafePlatformId,
      playerX: dto.lastSafeX,
      playerY: dto.lastSafeY,
      bestHeight: dto.bestHeight,
      claimedPlatformIds: visited,
      collectedSealIds: Array.isArray(dto.collectedSealIds) ? dto.collectedSealIds : [],
      gateUnlocked: Boolean(dto.gateUnlocked),
      revision: dto.revision,
      updatedAt: now,
    },
    offerHistory: prev?.offerHistory ?? [],
    pendingOffer: prev?.pendingOffer ?? null,
    bossAttemptId: dto.activeBossAttemptId ?? null,
    bossLootClaimedThresholds: Array.isArray(dto.bossLootClaimedThresholds)
      ? dto.bossLootClaimedThresholds
      : [],
    tutorialFlags: { ...ctx.tutorialFlags },
    revision: dto.revision,
    updatedAt: dto.startedAt || now,
  };
}

export function mapProgressDtoToPlayerProgress(dto: V7ProgressResponse): PlayerV7Progress {
  const ownedUltimateIds =
    Array.isArray(dto.ownedUltimateIds) && dto.ownedUltimateIds.length > 0
      ? dto.ownedUltimateIds
      : [DEFAULT_ULTIMATE_ID];
  const equippedUltimateId = dto.equippedUltimateId || DEFAULT_ULTIMATE_ID;
  const tutorialFlags: V7TutorialFlags = {
    climbDone: Boolean(dto.tutorialFlags?.climbDone),
    bossPracticeDone: Boolean(dto.tutorialFlags?.bossPracticeDone),
  };

  return {
    schemaVersion: V7_PROGRESS_SCHEMA_VERSION,
    tenantId: dto.tenantId,
    playerId: dto.playerId,
    catalogVersion: dto.catalogVersion || V7_CATALOG_VERSION,
    revision: dto.revision,
    level: dto.level ?? 1,
    unlockedChapterIds:
      Array.isArray(dto.unlockedChapterIds) && dto.unlockedChapterIds.length > 0
        ? dto.unlockedChapterIds
        : ['ch1_dojo'],
    completedChapterIds: Array.isArray(dto.completedChapterIds) ? dto.completedChapterIds : [],
    ownedUltimateIds,
    equippedUltimateId,
    ownedSkinIds:
      Array.isArray(dto.ownedSkinIds) && dto.ownedSkinIds.length > 0
        ? dto.ownedSkinIds
        : ['tbot_classic'],
    activeSkinId: dto.activeSkinId || 'tbot_classic',
    coins: dto.coins ?? 0,
    exp: dto.exp ?? 0,
    claims: {},
    activeRun: dto.activeRun
      ? mapRunDtoToRunContext(dto.activeRun, {
          tenantId: dto.tenantId,
          playerId: dto.playerId,
          equippedUltimateId,
          ownedUltimateIds,
          tutorialFlags,
        })
      : null,
    tutorialFlags,
    updatedAt: dto.updatedAt ?? new Date().toISOString(),
  };
}

export function mapOfferDtoToUpgradeOffer(dto: V7OfferResponse, seed = 0): UpgradeOffer {
  return {
    offerId: dto.offerId,
    source: dto.sourceType,
    sourceId: dto.sourceId,
    seed,
    options: dto.choices,
    selectedId: dto.selectedOptionId ?? null,
  };
}

/**
 * Local cache + offline/network recovery buffer + UI preferences.
 * Never mints authoritative coins, exp, claims, chapters, skins, ultimates, or runIds.
 */
export class LocalV7CacheRepository {
  private readonly storage: StorageLike;

  constructor(storage?: StorageLike) {
    this.storage = storage ?? getDefaultStorage();
  }

  loadCachedProgress(tenantId: string, playerId: string): PlayerV7Progress | null {
    const key = buildProgressStorageKey(tenantId, playerId);
    const raw = this.storage.getItem(key);
    if (!raw) return null;

    try {
      const parsed = JSON.parse(raw) as Partial<PlayerV7Progress>;
      if (
        parsed.schemaVersion !== V7_PROGRESS_SCHEMA_VERSION ||
        parsed.tenantId !== tenantId ||
        parsed.playerId !== playerId
      ) {
        return null;
      }
      const base = createInitialProgress(tenantId, playerId);
      return {
        ...base,
        ...parsed,
        unlockedChapterIds:
          Array.isArray(parsed.unlockedChapterIds) && parsed.unlockedChapterIds.length > 0
            ? parsed.unlockedChapterIds
            : ['ch1_dojo'],
        completedChapterIds: Array.isArray(parsed.completedChapterIds)
          ? parsed.completedChapterIds
          : [],
        ownedUltimateIds:
          Array.isArray(parsed.ownedUltimateIds) && parsed.ownedUltimateIds.length > 0
            ? parsed.ownedUltimateIds
            : [DEFAULT_ULTIMATE_ID],
        equippedUltimateId: parsed.equippedUltimateId || DEFAULT_ULTIMATE_ID,
        ownedSkinIds:
          Array.isArray(parsed.ownedSkinIds) && parsed.ownedSkinIds.length > 0
            ? parsed.ownedSkinIds
            : ['tbot_classic'],
        activeSkinId: parsed.activeSkinId || 'tbot_classic',
        tutorialFlags: {
          climbDone: Boolean(parsed.tutorialFlags?.climbDone),
          bossPracticeDone: Boolean(parsed.tutorialFlags?.bossPracticeDone),
        },
      };
    } catch {
      return null;
    }
  }

  cacheProgress(progress: PlayerV7Progress): PlayerV7Progress {
    const key = buildProgressStorageKey(progress.tenantId, progress.playerId);
    this.storage.setItem(key, JSON.stringify(progress));
    return progress;
  }

  clearTenantCache(tenantId: string, playerId: string): void {
    this.storage.removeItem(buildProgressStorageKey(tenantId, playerId));
  }

  listRecoveryOps(tenantId: string, playerId: string): PendingRecoveryOperation[] {
    const key = buildRecoveryQueueStorageKey(tenantId, playerId);
    const raw = this.storage.getItem(key);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as PendingRecoveryOperation[]) : [];
    } catch {
      return [];
    }
  }

  enqueueRecoveryOp(op: PendingRecoveryOperation): PendingRecoveryOperation[] {
    const existing = this.listRecoveryOps(op.tenantId, op.playerId);
    if (existing.some((item) => item.idempotencyKey === op.idempotencyKey)) {
      return existing;
    }
    const next = [...existing, op];
    this.storage.setItem(
      buildRecoveryQueueStorageKey(op.tenantId, op.playerId),
      JSON.stringify(next)
    );
    return next;
  }

  removeRecoveryOp(tenantId: string, playerId: string, idempotencyKey: string): PendingRecoveryOperation[] {
    const next = this.listRecoveryOps(tenantId, playerId).filter(
      (item) => item.idempotencyKey !== idempotencyKey
    );
    const key = buildRecoveryQueueStorageKey(tenantId, playerId);
    if (next.length === 0) {
      this.storage.removeItem(key);
    } else {
      this.storage.setItem(key, JSON.stringify(next));
    }
    return next;
  }

  clearRecoveryOps(tenantId: string, playerId: string): void {
    this.storage.removeItem(buildRecoveryQueueStorageKey(tenantId, playerId));
  }

  loadUiPreferences(tenantId: string, playerId: string): V7UiPreferences {
    const raw = this.storage.getItem(buildUiPreferencesStorageKey(tenantId, playerId));
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as V7UiPreferences) : {};
    } catch {
      return {};
    }
  }

  saveUiPreferences(tenantId: string, playerId: string, prefs: V7UiPreferences): V7UiPreferences {
    const merged = { ...this.loadUiPreferences(tenantId, playerId), ...prefs };
    this.storage.setItem(
      buildUiPreferencesStorageKey(tenantId, playerId),
      JSON.stringify(merged)
    );
    return merged;
  }
}

export interface FlushRecoveryResult {
  flushedCount: number;
  remainingCount: number;
  conflictDetected: boolean;
  lastProgress: PlayerV7Progress | null;
}

/**
 * Server-authoritative V7 Progress Repository backed by v7GameApi
 * with LocalV7CacheRepository for read-only cache and network recovery queue.
 */
export class RemoteV7ProgressRepository {
  readonly api: V7GameApiClient;
  readonly cache: LocalV7CacheRepository;

  constructor(api: V7GameApiClient = v7GameApi, cache: LocalV7CacheRepository = new LocalV7CacheRepository()) {
    this.api = api;
    this.cache = cache;
  }

  async hydrateProgress(): Promise<{ dto: V7ProgressResponse; progress: PlayerV7Progress }> {
    const dto = await this.api.getProgress();
    const progress = this.cache.cacheProgress(mapProgressDtoToPlayerProgress(dto));
    return { dto, progress };
  }

  async startRun(chapterId: ChapterDefinition['id']): Promise<V7RunDto> {
    return this.api.startRun({ chapterId, catalogVersion: V7_CATALOG_VERSION });
  }

  async checkpointRun(
    tenantId: string,
    playerId: string,
    runId: string,
    req: V7CheckpointRequest
  ): Promise<V7CheckpointResponse> {
    const idempotencyKey =
      req.idempotencyKey ?? `chk_${runId}_${req.expectedRevision}_${req.platformIds.join('_')}`;
    const payload: V7CheckpointRequest = { ...req, idempotencyKey };
    try {
      return await this.api.checkpointRun(runId, payload);
    } catch (err) {
      if (isV7ApiError(err) && err.retryable) {
        this.cache.enqueueRecoveryOp({
          id: idempotencyKey,
          kind: 'checkpoint',
          idempotencyKey,
          tenantId,
          playerId,
          runId,
          payload,
          createdAt: new Date().toISOString(),
          attempts: 1,
        });
      }
      throw err;
    }
  }

  async createOffer(runId: string, req: V7CreateOfferRequest): Promise<V7OfferResponse> {
    return this.api.createOffer(runId, req);
  }

  async selectOffer(runId: string, offerId: string, expectedRevision: number, optionId: string): Promise<V7RunDto> {
    return this.api.selectOffer(runId, offerId, { expectedRevision, optionId });
  }

  async enterBossGate(runId: string, expectedRevision: number): Promise<V7RunDto> {
    return this.api.enterBossGate(runId, { expectedRevision });
  }

  async startBossAttempt(
    runId: string,
    expectedRevision: number,
    equippedUltimateId: string
  ): Promise<V7BossAttemptResponse> {
    return this.api.startBossAttempt(runId, { expectedRevision, equippedUltimateId });
  }

  async finishBossAttempt(
    tenantId: string,
    playerId: string,
    runId: string,
    attemptId: string,
    req: V7FinishBossAttemptRequest
  ): Promise<V7BossAttemptFinishResponse> {
    const idempotencyKey =
      req.idempotencyKey ?? `fin_${runId}_${attemptId}_${req.outcome}`;
    const payload: V7FinishBossAttemptRequest = { ...req, idempotencyKey };
    try {
      const res = await this.api.finishBossAttempt(runId, attemptId, payload);
      if (res.progress) {
        this.cache.cacheProgress(mapProgressDtoToPlayerProgress(res.progress));
      }
      return res;
    } catch (err) {
      if (isV7ApiError(err) && err.retryable) {
        this.cache.enqueueRecoveryOp({
          id: idempotencyKey,
          kind: 'finish_boss_attempt',
          idempotencyKey,
          tenantId,
          playerId,
          runId,
          attemptId,
          payload,
          createdAt: new Date().toISOString(),
          attempts: 1,
        });
      }
      throw err;
    }
  }

  async abandonRun(runId: string): Promise<void> {
    await this.api.abandonRun(runId);
  }

  async equipUltimate(ultimateId: string): Promise<PlayerV7Progress> {
    const dto = await this.api.equipUltimate({ ultimateId });
    return this.cache.cacheProgress(mapProgressDtoToPlayerProgress(dto));
  }

  async equipSkin(skinId: string): Promise<PlayerV7Progress> {
    const dto = await this.api.equipSkin({ skinId });
    return this.cache.cacheProgress(mapProgressDtoToPlayerProgress(dto));
  }

  async unlockSkin(skinId: string): Promise<PlayerV7Progress> {
    const dto = await this.api.unlockSkin(skinId);
    return this.cache.cacheProgress(mapProgressDtoToPlayerProgress(dto));
  }

  async patchTutorialFlags(flags: Partial<V7TutorialFlags>): Promise<PlayerV7Progress> {
    const dto = await this.api.patchTutorialFlags({ flags });
    return this.cache.cacheProgress(mapProgressDtoToPlayerProgress(dto));
  }

  async flushPendingRecoveryOps(tenantId: string, playerId: string): Promise<FlushRecoveryResult> {
    const queue = this.cache.listRecoveryOps(tenantId, playerId);
    if (queue.length === 0) {
      return { flushedCount: 0, remainingCount: 0, conflictDetected: false, lastProgress: null };
    }

    let flushedCount = 0;
    let conflictDetected = false;
    let lastProgress: PlayerV7Progress | null = null;

    for (const op of queue) {
      try {
        if (op.kind === 'checkpoint') {
          await this.api.checkpointRun(op.runId, op.payload);
        } else if (op.kind === 'finish_boss_attempt') {
          const res = await this.api.finishBossAttempt(op.runId, op.attemptId, op.payload);
          if (res.progress) {
            lastProgress = this.cache.cacheProgress(mapProgressDtoToPlayerProgress(res.progress));
          }
        }
        this.cache.removeRecoveryOp(tenantId, playerId, op.idempotencyKey);
        flushedCount += 1;
      } catch (err) {
        if (isV7ApiError(err)) {
          if (err.code === 'REVISION_CONFLICT') {
            conflictDetected = true;
            this.cache.removeRecoveryOp(tenantId, playerId, op.idempotencyKey);
            continue;
          }
          if (!err.retryable) {
            // Permanent rejection (e.g. RUN_NOT_FOUND, VERIFICATION_REJECTED) — drop from queue
            this.cache.removeRecoveryOp(tenantId, playerId, op.idempotencyKey);
            continue;
          }
        }
        // Still offline / retryable error — stop flushing and keep remaining items queued
        break;
      }
    }

    const remainingCount = this.cache.listRecoveryOps(tenantId, playerId).length;
    return { flushedCount, remainingCount, conflictDetected, lastProgress };
  }
}

/**
 * In-memory deterministic repository strictly for unit tests and local simulation harnesses.
 * Production code MUST use RemoteV7ProgressRepository + LocalV7CacheRepository.
 */
export class InMemoryV7Repository {
  private readonly storage: StorageLike;

  constructor(storage?: StorageLike) {
    this.storage = storage ?? createMemoryStorage();
  }

  loadProgress(tenantId: string, playerId: string): PlayerV7Progress {
    const key = buildProgressStorageKey(tenantId, playerId);
    const raw = this.storage.getItem(key);
    if (!raw) {
      return createInitialProgress(tenantId, playerId);
    }

    try {
      const parsed = JSON.parse(raw) as Partial<PlayerV7Progress>;
      if (
        parsed.schemaVersion !== V7_PROGRESS_SCHEMA_VERSION ||
        parsed.tenantId !== tenantId ||
        parsed.playerId !== playerId
      ) {
        return createInitialProgress(tenantId, playerId);
      }
      const base = createInitialProgress(tenantId, playerId);
      return {
        ...base,
        ...parsed,
        unlockedChapterIds:
          Array.isArray(parsed.unlockedChapterIds) && parsed.unlockedChapterIds.length > 0
            ? parsed.unlockedChapterIds
            : ['ch1_dojo'],
        completedChapterIds: Array.isArray(parsed.completedChapterIds)
          ? parsed.completedChapterIds
          : [],
        ownedUltimateIds:
          Array.isArray(parsed.ownedUltimateIds) && parsed.ownedUltimateIds.length > 0
            ? parsed.ownedUltimateIds
            : [DEFAULT_ULTIMATE_ID],
        equippedUltimateId: parsed.equippedUltimateId || DEFAULT_ULTIMATE_ID,
        claims: parsed.claims && typeof parsed.claims === 'object' ? parsed.claims : {},
        tutorialFlags: {
          climbDone: Boolean(parsed.tutorialFlags?.climbDone),
          bossPracticeDone: Boolean(parsed.tutorialFlags?.bossPracticeDone),
        },
      };
    } catch {
      return createInitialProgress(tenantId, playerId);
    }
  }

  private writeProgress(progress: PlayerV7Progress): PlayerV7Progress {
    const key = buildProgressStorageKey(progress.tenantId, progress.playerId);
    this.storage.setItem(key, JSON.stringify(progress));
    return progress;
  }

  saveRunSnapshot(run: RunContext, expectedRevision?: number): SaveRunResult {
    const current = this.loadProgress(run.tenantId, run.playerId);
    if (current.tenantId !== run.tenantId || current.playerId !== run.playerId) {
      return { ok: false, reason: 'TENANT_MISMATCH' };
    }
    if (expectedRevision !== undefined && current.revision !== expectedRevision) {
      return { ok: false, reason: 'REVISION_CONFLICT' };
    }

    const now = new Date().toISOString();
    const nextRevision = current.revision + 1;
    const savedRun: RunContext = {
      ...run,
      revision: nextRevision,
      updatedAt: now,
    };

    const nextProgress: PlayerV7Progress = {
      ...current,
      revision: nextRevision,
      equippedUltimateId: run.equippedUltimateId,
      tutorialFlags: { ...run.tutorialFlags },
      activeRun: savedRun,
      updatedAt: now,
    };

    return { ok: true, progress: this.writeProgress(nextProgress) };
  }

  createNewRun(params: {
    tenantId: string;
    playerId: string;
    chapterId: ChapterDefinition['id'];
    statSnapshot: CombatStats;
    seed?: number;
    scene?: V7SceneState;
  }): RunContext {
    const { tenantId, playerId, chapterId, statSnapshot } = params;
    const progress = this.loadProgress(tenantId, playerId);
    const chapter = getChapterDefinition(chapterId);
    const floor = chapter.platforms[0];
    const now = new Date().toISOString();
    const initialBuild = createInitialRunBuild(statSnapshot.maxHp);
    const scene: V7SceneState =
      params.scene ?? (progress.tutorialFlags.climbDone ? 'CLIMBING' : 'CLIMB_TUTORIAL');

    const run: RunContext = {
      runId: `test_run_${chapterId}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
      tenantId,
      playerId,
      chapterId: chapter.id,
      scene,
      seed: params.seed ?? (Date.now() & 0x7fffffff),
      activeMs: 0,
      statSnapshot,
      climbingBuild: cloneRunBuild(initialBuild),
      activeBuild: cloneRunBuild(initialBuild),
      equippedUltimateId: progress.equippedUltimateId,
      ownedUltimateIds: [...progress.ownedUltimateIds],
      checkpoint: {
        chapterId: chapter.id,
        lastSafePlatformId: floor.id,
        playerX: chapter.worldWidth / 2,
        playerY: floor.y,
        bestHeight: 0,
        claimedPlatformIds: [floor.id],
        collectedSealIds: [],
        gateUnlocked: false,
        revision: 1,
        updatedAt: now,
      },
      offerHistory: [],
      pendingOffer: null,
      bossAttemptId: null,
      bossLootClaimedThresholds: [],
      tutorialFlags: { ...progress.tutorialFlags },
      revision: progress.revision + 1,
      updatedAt: now,
    };

    this.saveRunSnapshot(run, progress.revision);
    return run;
  }

  saveSafePlatformCheckpoint(
    run: RunContext,
    update: { platformId: string; x: number; y: number; height: number }
  ): RunContext {
    const now = new Date().toISOString();
    const claimed = run.checkpoint.claimedPlatformIds.includes(update.platformId)
      ? run.checkpoint.claimedPlatformIds
      : [...run.checkpoint.claimedPlatformIds, update.platformId];

    const updatedRun: RunContext = {
      ...run,
      checkpoint: {
        ...run.checkpoint,
        lastSafePlatformId: update.platformId,
        playerX: update.x,
        playerY: update.y,
        bestHeight: Math.max(run.checkpoint.bestHeight, update.height),
        claimedPlatformIds: claimed,
        revision: run.checkpoint.revision + 1,
        updatedAt: now,
      },
      updatedAt: now,
    };

    const result = this.saveRunSnapshot(updatedRun);
    return result.ok && result.progress.activeRun ? result.progress.activeRun : updatedRun;
  }

  recordOffer(run: RunContext, offer: UpgradeOffer): RunContext {
    const existing = run.offerHistory.find((o) => o.offerId === offer.offerId);
    const nextHistory = existing
      ? run.offerHistory.map((o) => (o.offerId === offer.offerId ? offer : o))
      : [...run.offerHistory, offer];

    const updatedRun: RunContext = {
      ...run,
      offerHistory: nextHistory,
      pendingOffer: offer.selectedId ? null : offer,
      updatedAt: new Date().toISOString(),
    };

    const result = this.saveRunSnapshot(updatedRun);
    return result.ok && result.progress.activeRun ? result.progress.activeRun : updatedRun;
  }

  enterBossGate(run: RunContext): RunContext {
    const now = new Date().toISOString();
    const updatedRun: RunContext = {
      ...run,
      scene: 'BOSS_GATE',
      climbingBuild: cloneRunBuild(run.activeBuild),
      checkpoint: {
        ...run.checkpoint,
        gateUnlocked: true,
        revision: run.checkpoint.revision + 1,
        updatedAt: now,
      },
      updatedAt: now,
    };

    const result = this.saveRunSnapshot(updatedRun);
    return result.ok && result.progress.activeRun ? result.progress.activeRun : updatedRun;
  }

  startBossAttempt(run: RunContext, attemptId: string): RunContext {
    const updatedRun: RunContext = {
      ...run,
      scene: 'BOSS_COMBAT',
      bossAttemptId: attemptId,
      bossLootClaimedThresholds: [],
      activeBuild: cloneRunBuild(run.climbingBuild),
      updatedAt: new Date().toISOString(),
    };
    const result = this.saveRunSnapshot(updatedRun);
    return result.ok && result.progress.activeRun ? result.progress.activeRun : updatedRun;
  }

  resetOnBossDefeat(run: RunContext): RunContext {
    const restored = cloneRunBuild(run.climbingBuild);
    restored.hp = restored.maxHp;

    const updatedRun: RunContext = {
      ...run,
      scene: 'BOSS_DEFEAT',
      activeBuild: restored,
      bossAttemptId: null,
      bossLootClaimedThresholds: [],
      pendingOffer: null,
      updatedAt: new Date().toISOString(),
    };

    const result = this.saveRunSnapshot(updatedRun);
    return result.ok && result.progress.activeRun ? result.progress.activeRun : updatedRun;
  }

  equipUltimate(tenantId: string, playerId: string, ultimateId: string): PlayerV7Progress {
    const progress = this.loadProgress(tenantId, playerId);
    if (!progress.ownedUltimateIds.includes(ultimateId)) {
      return progress;
    }
    const now = new Date().toISOString();
    const updatedRun = progress.activeRun
      ? { ...progress.activeRun, equippedUltimateId: ultimateId, updatedAt: now }
      : null;

    return this.writeProgress({
      ...progress,
      revision: progress.revision + 1,
      equippedUltimateId: ultimateId,
      activeRun: updatedRun,
      updatedAt: now,
    });
  }

  claimReward(params: {
    tenantId: string;
    playerId: string;
    sourceType: RewardClaimRecord['sourceType'];
    sourceId: string;
    coins: number;
    exp: number;
  }): { claimed: boolean; record: RewardClaimRecord; progress: PlayerV7Progress } {
    const { tenantId, playerId, sourceType, sourceId, coins, exp } = params;
    const progress = this.loadProgress(tenantId, playerId);
    const claimKey = buildRewardClaimKey(tenantId, playerId, sourceType, sourceId);

    const existing = progress.claims[claimKey];
    if (existing) {
      return { claimed: false, record: existing, progress };
    }

    const now = new Date().toISOString();
    const record: RewardClaimRecord = {
      claimKey,
      tenantId,
      playerId,
      sourceType,
      sourceId,
      coins: Math.max(0, coins),
      exp: Math.max(0, exp),
      claimedAt: now,
    };

    const nextProgress = this.writeProgress({
      ...progress,
      revision: progress.revision + 1,
      coins: progress.coins + record.coins,
      exp: progress.exp + record.exp,
      claims: {
        ...progress.claims,
        [claimKey]: record,
      },
      updatedAt: now,
    });

    return { claimed: true, record, progress: nextProgress };
  }

  completeChapterVictory(params: {
    tenantId: string;
    playerId: string;
    chapterId: ChapterDefinition['id'];
    coins: number;
    exp: number;
  }): {
    progress: PlayerV7Progress;
    claimed: boolean;
    nextChapterId: ChapterDefinition['id'] | null;
  } {
    const { tenantId, playerId, chapterId, coins, exp } = params;
    const claimRes = this.claimReward({
      tenantId,
      playerId,
      sourceType: 'chapter_victory',
      sourceId: chapterId,
      coins,
      exp,
    });

    const nextChapterId = getNextChapterId(chapterId);
    const completed = claimRes.progress.completedChapterIds.includes(chapterId)
      ? claimRes.progress.completedChapterIds
      : [...claimRes.progress.completedChapterIds, chapterId];

    const unlocked =
      nextChapterId && !claimRes.progress.unlockedChapterIds.includes(nextChapterId)
        ? [...claimRes.progress.unlockedChapterIds, nextChapterId]
        : claimRes.progress.unlockedChapterIds;

    const updated = this.writeProgress({
      ...claimRes.progress,
      revision: claimRes.progress.revision + 1,
      completedChapterIds: completed,
      unlockedChapterIds: unlocked,
      activeRun: null,
      updatedAt: new Date().toISOString(),
    });

    return {
      progress: updated,
      claimed: claimRes.claimed,
      nextChapterId,
    };
  }

  clearTenantCache(tenantId: string, playerId: string): void {
    this.storage.removeItem(buildProgressStorageKey(tenantId, playerId));
  }
}

/** @deprecated Use RemoteV7ProgressRepository in production or InMemoryV7Repository in tests. */
export { InMemoryV7Repository as ProgressRepository };
