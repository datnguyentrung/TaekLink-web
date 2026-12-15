import { getChapterDefinition, getNextChapterId } from '../catalog/chapters.ts';
import { cloneRunBuild, createInitialRunBuild } from '../catalog/skills.ts';
import { DEFAULT_ULTIMATE_ID } from '../catalog/ultimates.ts';
import type {
  ChapterDefinition,
  CombatStats,
  RewardClaimRecord,
  RunContext,
  UpgradeOffer,
  V7SceneState,
} from '../contracts/v7.types.ts';

export const V7_PROGRESS_SCHEMA_VERSION = 1;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PlayerV7Progress {
  schemaVersion: number;
  tenantId: string;
  playerId: string;
  revision: number;
  unlockedChapterIds: ChapterDefinition['id'][];
  completedChapterIds: ChapterDefinition['id'][];
  ownedUltimateIds: string[];
  equippedUltimateId: string;
  coins: number;
  exp: number;
  claims: Record<string, RewardClaimRecord>;
  activeRun: RunContext | null;
  tutorialFlags: {
    climbDone: boolean;
    bossPracticeDone: boolean;
  };
  updatedAt: string;
}

export type SaveRunResult =
  | { ok: true; progress: PlayerV7Progress }
  | { ok: false; reason: 'REVISION_CONFLICT' | 'TENANT_MISMATCH' };

function createMemoryStorage(): StorageLike {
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
  return `taeklink:v7:progress:v${V7_PROGRESS_SCHEMA_VERSION}:${tenantId}:${playerId}`;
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
    revision: 0,
    unlockedChapterIds: ['ch1_dojo'],
    completedChapterIds: [],
    ownedUltimateIds: [DEFAULT_ULTIMATE_ID],
    equippedUltimateId: DEFAULT_ULTIMATE_ID,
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

export class ProgressRepository {
  private readonly storage: StorageLike;

  constructor(storage?: StorageLike) {
    this.storage = storage ?? getDefaultStorage();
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
      runId: `run_${chapterId}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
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

  /**
   * Restores activeBuild to the pre-attempt climbingBuild so attempt-only
   * Boss loot buffs/heals cannot be farmed across retries.
   */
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
