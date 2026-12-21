import { isGhostTrack, type GhostTrack, type RunRecord } from '../climbing/ghost.ts';
import { getChapterDefinition, getNextChapterId } from '../catalog/chapters';
import type { ClimbMode } from '../catalog/climb-modes';
import {
  _CATALOG_VERSION,
  isApiError,
  isValidUuid,
  adventureGameApi,
  type CheckpointRequest,
  type CheckpointResponse,
  type GameApiClient,
  type ProgressResponse,
  type RunDto,
  type TutorialFlags,
} from '../api/game-run.api';
import type {
  ChapterDefinition,
  RewardClaimRecord,
  RunContext,
  SceneState,
} from '../contracts/adventure.types';

export const _PROGRESS_SCHEMA_VERSION = 3;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PlayerProgress {
  schemaVersion: number;
  tenantId: string;
  playerId: string;
  catalogVersion: string;
  revision: number;
  level: number;
  unlockedChapterIds: ChapterDefinition['id'][];
  completedChapterIds: ChapterDefinition['id'][];
  ownedSkinIds: string[];
  activeSkinId: string;
  coins: number;
  diamonds?: number;
  exp: number;
  claims: Record<string, RewardClaimRecord>;
  activeRun: RunContext | null;
  tutorialFlags: TutorialFlags;
  updatedAt: string;
}

export interface UiPreferences {
  selectedChapterId?: ChapterDefinition['id'];
  showRanges?: boolean;
  reducedMotionOverride?: boolean | null;
  climbMode?: ClimbMode;
  modifiers?: string[];
  bestHeightByMode?: Partial<Record<ClimbMode, number>>;
}

export type PendingRecoveryOperation =
  | {
      id: string;
      kind: 'checkpoint';
      idempotencyKey: string;
      tenantId: string;
      playerId: string;
      runId: string;
      payload: CheckpointRequest;
      createdAt: string;
      attempts: number;
    };

export type SaveRunResult =
  | { ok: true; progress: PlayerProgress }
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
  return `taeklink:adventure:cache:v${_PROGRESS_SCHEMA_VERSION}:${tenantId}:${playerId}`;
}

export function buildRecoveryQueueStorageKey(tenantId: string, playerId: string): string {
  return `taeklink:adventure:recovery:v${_PROGRESS_SCHEMA_VERSION}:${tenantId}:${playerId}`;
}

export function buildUiPreferencesStorageKey(tenantId: string, playerId: string): string {
  return `taeklink:adventure:prefs:v1:${tenantId}:${playerId}`;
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
): PlayerProgress {
  return {
    schemaVersion: _PROGRESS_SCHEMA_VERSION,
    tenantId,
    playerId,
    catalogVersion: _CATALOG_VERSION,
    revision: 0,
    level: 1,
    unlockedChapterIds: ['ch1_dojo'],
    completedChapterIds: [],
    ownedSkinIds: ['tbot_classic'],
    activeSkinId: 'tbot_classic',
    coins: 0,
    exp: 0,
    claims: {},
    activeRun: null,
    tutorialFlags: {
      climbDone: false,
    },
    updatedAt: now,
  };
}

export function mapBackendSceneToScene(scene: string): SceneState {
  // Legacy backend scenes (boss/upgrade/victory) all collapse into the climb flow.
  if (scene === 'LOBBY' || scene === 'CLIMB_TUTORIAL' || scene === 'PAUSED') return scene;
  return 'CLIMBING';
}

export interface RunMappingContext {
  tenantId: string;
  playerId: string;
  tutorialFlags: TutorialFlags;
  existingRun?: RunContext | null;
}

export function mapRunDtoToRunContext(dto: RunDto, ctx: RunMappingContext): RunContext {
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
    scene: mapBackendSceneToScene(dto.scene),
    seed: dto.seed,
    activeMs: prev?.activeMs ?? 0,
    checkpoint: {
      chapterId: dto.chapterId,
      lastSafePlatformId,
      playerX: dto.lastSafeX,
      playerY: dto.lastSafeY,
      bestHeight: dto.bestHeight,
      claimedPlatformIds: visited,
      revision: dto.revision,
      updatedAt: now,
    },
    tutorialFlags: { ...ctx.tutorialFlags },
    revision: dto.revision,
    updatedAt: dto.startedAt || now,
  };
}

export function mapProgressDtoToPlayerProgress(dto: ProgressResponse): PlayerProgress {
  const tutorialFlags: TutorialFlags = {
    climbDone: Boolean(dto.tutorialFlags?.climbDone),
  };

  return {
    schemaVersion: _PROGRESS_SCHEMA_VERSION,
    tenantId: dto.tenantId,
    playerId: dto.playerId,
    catalogVersion: dto.catalogVersion || _CATALOG_VERSION,
    revision: dto.revision,
    level: dto.level ?? 1,
    unlockedChapterIds:
      Array.isArray(dto.unlockedChapterIds) && dto.unlockedChapterIds.length > 0
        ? dto.unlockedChapterIds
        : ['ch1_dojo'],
    completedChapterIds: Array.isArray(dto.completedChapterIds) ? dto.completedChapterIds : [],
    ownedSkinIds:
      Array.isArray(dto.ownedSkinIds) && dto.ownedSkinIds.length > 0
        ? dto.ownedSkinIds
        : ['tbot_classic'],
    activeSkinId: dto.activeSkinId || 'tbot_classic',
    coins: dto.coins ?? 0,
    diamonds: dto.diamonds ?? 0,
    exp: dto.exp ?? 0,
    claims: {},
    activeRun: dto.activeRun
      ? mapRunDtoToRunContext(dto.activeRun, {
          tenantId: dto.tenantId,
          playerId: dto.playerId,
          tutorialFlags,
        })
      : null,
    tutorialFlags,
    updatedAt: dto.updatedAt ?? new Date().toISOString(),
  };
}

/**
 * Local cache + offline/network recovery buffer + UI preferences.
 * Never mints authoritative coins, exp, claims, chapters, skins, ultimates, or runIds.
 */
export class LocalCacheRepository {
  private readonly storage: StorageLike;

  constructor(storage?: StorageLike) {
    this.storage = storage ?? getDefaultStorage();
  }

  private ghostKey(kind: 'ghost' | 'records', tenantId: string, playerId: string, chapterId: string, mode: string): string {
    return `taeklink:adventure:${kind}:v1:${tenantId}:${playerId}:${chapterId}:${mode}`;
  }

  loadGhost(tenantId: string, playerId: string, chapterId: string, mode: string): GhostTrack | null {
    const raw = this.storage.getItem(this.ghostKey('ghost', tenantId, playerId, chapterId, mode));
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      return isGhostTrack(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  saveGhost(tenantId: string, playerId: string, track: GhostTrack): void {
    try {
      this.storage.setItem(this.ghostKey('ghost', tenantId, playerId, track.chapterId, track.mode), JSON.stringify(track));
    } catch {
      // Storage full / blocked: the ghost is a nicety, never fail a run for it.
    }
  }

  loadRunRecords(tenantId: string, playerId: string, chapterId: string, mode: string): RunRecord[] {
    const raw = this.storage.getItem(this.ghostKey('records', tenantId, playerId, chapterId, mode));
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed)
        ? (parsed as RunRecord[]).filter(
            (r) => r && Number.isFinite(r.heightPx) && Number.isFinite(r.timeMs) && typeof r.summit === 'boolean',
          )
        : [];
    } catch {
      return [];
    }
  }

  saveRunRecords(tenantId: string, playerId: string, chapterId: string, mode: string, list: RunRecord[]): void {
    try {
      this.storage.setItem(this.ghostKey('records', tenantId, playerId, chapterId, mode), JSON.stringify(list));
    } catch {
      // ignore
    }
  }

  loadCachedProgress(tenantId: string, playerId: string): PlayerProgress | null {
    const key = buildProgressStorageKey(tenantId, playerId);
    const raw = this.storage.getItem(key);
    if (!raw) return null;

    try {
      const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
      if (
        parsed.schemaVersion !== _PROGRESS_SCHEMA_VERSION ||
        parsed.tenantId !== tenantId ||
        parsed.playerId !== playerId
      ) {
        return null;
      }
      const base = createInitialProgress(tenantId, playerId);
      return {
        ...base,
        ...parsed,
        activeRun: parsed.activeRun ?? null,
        unlockedChapterIds:
          Array.isArray(parsed.unlockedChapterIds) && parsed.unlockedChapterIds.length > 0
            ? parsed.unlockedChapterIds
            : ['ch1_dojo'],
        completedChapterIds: Array.isArray(parsed.completedChapterIds)
          ? parsed.completedChapterIds
          : [],
        ownedSkinIds:
          Array.isArray(parsed.ownedSkinIds) && parsed.ownedSkinIds.length > 0
            ? parsed.ownedSkinIds
            : ['tbot_classic'],
        activeSkinId: parsed.activeSkinId || 'tbot_classic',
        tutorialFlags: {
          climbDone: Boolean(parsed.tutorialFlags?.climbDone),
        },
      };
    } catch {
      return null;
    }
  }

  cacheProgress(progress: PlayerProgress): PlayerProgress {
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

  loadUiPreferences(tenantId: string, playerId: string): UiPreferences {
    const raw = this.storage.getItem(buildUiPreferencesStorageKey(tenantId, playerId));
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as UiPreferences) : {};
    } catch {
      return {};
    }
  }

  saveUiPreferences(tenantId: string, playerId: string, prefs: UiPreferences): UiPreferences {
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
  lastProgress: PlayerProgress | null;
}

/**
 * Server-authoritative  Progress Repository backed by adventureGameApi
 * with LocalCacheRepository for read-only cache and network recovery queue.
 */
export class RemoteProgressRepository {
  readonly api: GameApiClient;
  readonly cache: LocalCacheRepository;
  private hydrateInFlight: Promise<{ dto: ProgressResponse; progress: PlayerProgress }> | null = null;

  constructor(api: GameApiClient = adventureGameApi, cache: LocalCacheRepository = new LocalCacheRepository()) {
    this.api = api;
    this.cache = cache;
  }

  async hydrateProgress(): Promise<{ dto: ProgressResponse; progress: PlayerProgress }> {
    if (this.hydrateInFlight) {
      return this.hydrateInFlight;
    }
    this.hydrateInFlight = (async () => {
      try {
        const dto = await this.api.getProgress();
        const progress = this.cache.cacheProgress(mapProgressDtoToPlayerProgress(dto));
        return { dto, progress };
      } finally {
        this.hydrateInFlight = null;
      }
    })();
    return this.hydrateInFlight;
  }

  async startRun(chapterId: ChapterDefinition['id']): Promise<RunDto> {
    return this.api.startRun({ chapterId, catalogVersion: _CATALOG_VERSION });
  }

  async checkpointRun(
    tenantId: string,
    playerId: string,
    runId: string,
    req: CheckpointRequest
  ): Promise<CheckpointResponse> {
    const idempotencyKey =
      req.idempotencyKey ?? `chk_${runId}_${req.expectedRevision}_${req.platformIds.join('_')}`;
    const payload: CheckpointRequest = { ...req, idempotencyKey };
    try {
      return await this.api.checkpointRun(runId, payload);
    } catch (err) {
      if (isApiError(err) && err.retryable) {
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

  /** Records the summit on the server (chapter reward + next chapter unlock). */
  async completeRun(runId: string): Promise<void> {
    await this.api.completeRun(runId);
  }

  async abandonRun(runId: string): Promise<void> {
    await this.api.abandonRun(runId);
  }

  async equipSkin(skinId: string): Promise<PlayerProgress> {
    const dto = await this.api.equipSkin({ skinId });
    return this.cache.cacheProgress(mapProgressDtoToPlayerProgress(dto));
  }

  async unlockSkin(skinId: string): Promise<PlayerProgress> {
    const dto = await this.api.unlockSkin(skinId);
    return this.cache.cacheProgress(mapProgressDtoToPlayerProgress(dto));
  }

  async patchTutorialFlags(flags: Partial<TutorialFlags>): Promise<PlayerProgress> {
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
    const lastProgress: PlayerProgress | null = null;

    for (const op of queue) {
      if (!isValidUuid(op.runId) || op.kind !== 'checkpoint') {
        // Drop legacy/corrupt non-UUID recovery ops (e.g. local_attempt_*) so they never loop forever
        this.cache.removeRecoveryOp(tenantId, playerId, op.idempotencyKey);
        continue;
      }
      try {
        await this.api.checkpointRun(op.runId, op.payload);
        this.cache.removeRecoveryOp(tenantId, playerId, op.idempotencyKey);
        flushedCount += 1;
      } catch (err) {
        if (isApiError(err)) {
          if (err.code === 'REVISION_CONFLICT') {
            conflictDetected = true;
            this.cache.removeRecoveryOp(tenantId, playerId, op.idempotencyKey);
            continue;
          }
          if (!err.retryable) {
            // Permanent rejection (e.g. 400, RUN_NOT_FOUND, VERIFICATION_REJECTED) — drop from queue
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
 * Production code MUST use RemoteProgressRepository + LocalCacheRepository.
 */
export class InMemoryRepository {
  private readonly storage: StorageLike;

  constructor(storage?: StorageLike) {
    this.storage = storage ?? createMemoryStorage();
  }

  loadProgress(tenantId: string, playerId: string): PlayerProgress {
    const key = buildProgressStorageKey(tenantId, playerId);
    const raw = this.storage.getItem(key);
    if (!raw) {
      return createInitialProgress(tenantId, playerId);
    }

    try {
      const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
      if (
        parsed.schemaVersion !== _PROGRESS_SCHEMA_VERSION ||
        parsed.tenantId !== tenantId ||
        parsed.playerId !== playerId
      ) {
        return createInitialProgress(tenantId, playerId);
      }
      const base = createInitialProgress(tenantId, playerId);
      return {
        ...base,
        ...parsed,
        activeRun: parsed.activeRun ?? null,
        unlockedChapterIds:
          Array.isArray(parsed.unlockedChapterIds) && parsed.unlockedChapterIds.length > 0
            ? parsed.unlockedChapterIds
            : ['ch1_dojo'],
        completedChapterIds: Array.isArray(parsed.completedChapterIds)
          ? parsed.completedChapterIds
          : [],
        claims: parsed.claims && typeof parsed.claims === 'object' ? parsed.claims : {},
        tutorialFlags: {
          climbDone: Boolean(parsed.tutorialFlags?.climbDone),
        },
      };
    } catch {
      return createInitialProgress(tenantId, playerId);
    }
  }

  private writeProgress(progress: PlayerProgress): PlayerProgress {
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

    const nextProgress: PlayerProgress = {
      ...current,
      revision: nextRevision,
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
    seed?: number;
    scene?: SceneState;
  }): RunContext {
    const { tenantId, playerId, chapterId } = params;
    const progress = this.loadProgress(tenantId, playerId);
    const chapter = getChapterDefinition(chapterId);
    const floor = chapter.platforms[0];
    const now = new Date().toISOString();
    const scene: SceneState =
      params.scene ?? (progress.tutorialFlags.climbDone ? 'CLIMBING' : 'CLIMB_TUTORIAL');

    const run: RunContext = {
      runId: `test_run_${chapterId}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
      tenantId,
      playerId,
      chapterId: chapter.id,
      scene,
      seed: params.seed ?? (Date.now() & 0x7fffffff),
      activeMs: 0,
      checkpoint: {
        chapterId: chapter.id,
        lastSafePlatformId: floor.id,
        playerX: chapter.worldWidth / 2,
        playerY: floor.y,
        bestHeight: 0,
        claimedPlatformIds: [floor.id],
        revision: 1,
        updatedAt: now,
      },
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

  claimReward(params: {
    tenantId: string;
    playerId: string;
    sourceType: RewardClaimRecord['sourceType'];
    sourceId: string;
    coins: number;
    exp: number;
  }): { claimed: boolean; record: RewardClaimRecord; progress: PlayerProgress } {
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
    progress: PlayerProgress;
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

/** @deprecated Use RemoteProgressRepository in production or InMemoryRepository in tests. */
export { InMemoryRepository as ProgressRepository };
