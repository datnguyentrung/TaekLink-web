import axios from 'axios';
import { javaHttpClient } from '@/services/http/http.client';
import type {
  ChapterDefinition,
  CombatStats,
  EnhancementSpec,
  RunBuild,
  StudentPhysicalSnapshot,
  TechniqueSpec,
  UltimateSpec,
  UpgradeOption,
} from '../contracts/v7.types';

export const V7_API_BASE = '/api/v1/game/v7';
export const V7_CATALOG_VERSION = 'v7.1';

export type V7GameErrorCode =
  | 'CATALOG_VERSION_MISMATCH'
  | 'REVISION_CONFLICT'
  | 'CHAPTER_LOCKED'
  | 'INVALID_STATE_TRANSITION'
  | 'OFFER_ALREADY_SELECTED'
  | 'INVALID_SKILL_CHOICE'
  | 'ULTIMATE_NOT_OWNED'
  | 'SKIN_NOT_OWNED'
  | 'INSUFFICIENT_COINS'
  | 'VERIFICATION_REJECTED'
  | 'RUN_NOT_FOUND'
  | 'ATTEMPT_NOT_FOUND'
  | 'ATTEMPT_LEASE_CONFLICT'
  | 'NETWORK_ERROR'
  | 'UNKNOWN_ERROR';

const KNOWN_V7_ERROR_CODES = new Set<string>([
  'CATALOG_VERSION_MISMATCH',
  'REVISION_CONFLICT',
  'CHAPTER_LOCKED',
  'INVALID_STATE_TRANSITION',
  'OFFER_ALREADY_SELECTED',
  'INVALID_SKILL_CHOICE',
  'ULTIMATE_NOT_OWNED',
  'SKIN_NOT_OWNED',
  'INSUFFICIENT_COINS',
  'VERIFICATION_REJECTED',
  'RUN_NOT_FOUND',
  'ATTEMPT_NOT_FOUND',
  'ATTEMPT_LEASE_CONFLICT',
  'NETWORK_ERROR',
]);

export interface V7ProblemDetail {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  code?: string;
  errorCode?: string;
  properties?: Record<string, unknown>;
}

export class V7ApiError extends Error {
  readonly code: V7GameErrorCode;
  readonly status: number;
  readonly detail: string;
  readonly retryable: boolean;
  readonly raw?: unknown;

  constructor(params: {
    code: V7GameErrorCode;
    status: number;
    detail: string;
    retryable?: boolean;
    raw?: unknown;
  }) {
    super(params.detail);
    this.name = 'V7ApiError';
    this.code = params.code;
    this.status = params.status;
    this.detail = params.detail;
    this.retryable =
      params.retryable ??
      (params.code === 'NETWORK_ERROR' || params.status >= 500 || params.status === 0);
    this.raw = params.raw;
  }
}

export function isV7ApiError(err: unknown): err is V7ApiError {
  return err instanceof V7ApiError;
}

export function parseV7ApiError(err: unknown): V7ApiError {
  if (err instanceof V7ApiError) {
    return err;
  }

  if (axios.isAxiosError(err)) {
    const status = err.response?.status ?? 0;
    const data = err.response?.data as V7ProblemDetail | undefined;

    if (!err.response) {
      return new V7ApiError({
        code: 'NETWORK_ERROR',
        status: 0,
        detail: err.message || 'Không thể kết nối máy chủ.',
        retryable: true,
        raw: err,
      });
    }

    const candidateCode =
      data?.errorCode ??
      data?.code ??
      (typeof data?.properties?.errorCode === 'string' ? data.properties.errorCode : undefined) ??
      (typeof data?.properties?.code === 'string' ? data.properties.code : undefined);

    const normalizedCode: V7GameErrorCode =
      candidateCode && KNOWN_V7_ERROR_CODES.has(candidateCode)
        ? (candidateCode as V7GameErrorCode)
        : status === 409
          ? 'REVISION_CONFLICT'
          : status === 422
            ? 'VERIFICATION_REJECTED'
            : 'UNKNOWN_ERROR';

    const detail =
      data?.detail ||
      data?.title ||
      err.message ||
      `Lỗi máy chủ V7 (${status}).`;

    return new V7ApiError({
      code: normalizedCode,
      status,
      detail,
      retryable: status >= 500,
      raw: err,
    });
  }

  if (err instanceof Error) {
    return new V7ApiError({
      code: 'UNKNOWN_ERROR',
      status: 0,
      detail: err.message,
      retryable: false,
      raw: err,
    });
  }

  return new V7ApiError({
    code: 'UNKNOWN_ERROR',
    status: 0,
    detail: 'Lỗi không xác định khi gọi V7 API.',
    retryable: false,
    raw: err,
  });
}

// ---------------------------------------------------------------------------
// DTOs matching Phase 4.1 Frozen Contract (#6)
// ---------------------------------------------------------------------------

export interface V7SkinCatalogItem {
  id: string;
  name: string;
  desc?: string;
  costG: number;
  badge?: string;
  filter?: string;
}

export interface V7CatalogResponse {
  catalogVersion: string;
  catalogHash: string;
  chapters: ChapterDefinition[];
  techniques: TechniqueSpec[];
  enhancements: EnhancementSpec[];
  ultimates: UltimateSpec[];
  skins: V7SkinCatalogItem[];
}

export interface V7TutorialFlags {
  climbDone: boolean;
  bossPracticeDone: boolean;
}

export interface V7RunDto {
  runId: string;
  chapterId: ChapterDefinition['id'];
  catalogVersion: string;
  status: string;
  scene: string;
  seed: number;
  gateUnlocked: boolean;
  lastSafeX: number;
  lastSafeY: number;
  bestHeight: number;
  visitedPlatformIds: string[];
  collectedSealIds: string[];
  bossLootClaimedThresholds: number[];
  physicalSnapshot: StudentPhysicalSnapshot;
  combatStats: CombatStats;
  climbingBuild: RunBuild;
  activeBuild: RunBuild;
  activeBossAttemptId: string | null;
  revision: number;
  startedAt: string;
}

export interface V7ProgressResponse {
  playerId: string;
  tenantId: string;
  catalogVersion: string;
  coins: number;
  exp: number;
  level: number;
  unlockedChapterIds: ChapterDefinition['id'][];
  completedChapterIds: ChapterDefinition['id'][];
  ownedUltimateIds: string[];
  equippedUltimateId: string;
  ownedSkinIds: string[];
  activeSkinId: string;
  tutorialFlags: V7TutorialFlags;
  physicalSnapshot: StudentPhysicalSnapshot;
  combatStats: CombatStats;
  activeRun: V7RunDto | null;
  revision: number;
  updatedAt?: string;
}

export type V7RunResponse = V7RunDto;

export interface V7StartRunRequest {
  chapterId: ChapterDefinition['id'];
  catalogVersion?: string;
}

export interface V7RunEventDto {
  seq?: number;
  eventType: string;
  clientTsMs: number;
  payload?: Record<string, unknown>;
}

export interface V7CheckpointRequest {
  expectedRevision: number;
  platformIds: string[];
  lastSafeX: number;
  lastSafeY: number;
  bestHeight: number;
  events: V7RunEventDto[];
  idempotencyKey?: string;
}

export interface V7CheckpointResponse {
  run: V7RunDto;
  coinsDelta: number;
  totalCoins: number;
}

export interface V7CreateOfferRequest {
  expectedRevision: number;
  sourceType: 'climb_seal' | 'boss_loot';
  sourceId: string;
}

export interface V7OfferResponse {
  offerId: string;
  sourceType: 'climb_seal' | 'boss_loot';
  sourceId: string;
  choices: UpgradeOption[];
  status: 'PENDING' | 'SELECTED';
  selectedOptionId: string | null;
  runRevision: number;
}

export interface V7SelectOfferRequest {
  expectedRevision: number;
  optionId: string;
}

export interface V7BossGateRequest {
  expectedRevision: number;
}

export interface V7StartBossAttemptRequest {
  expectedRevision: number;
  equippedUltimateId: string;
}

export interface V7BossAttemptResponse {
  attemptId: string;
  runId: string;
  chapterId: ChapterDefinition['id'];
  equippedUltimateId: string;
  status: string;
  runRevision: number;
  startedAt: string;
}

export interface V7UltimateCastEventDto {
  castId: string;
  ultimateId: string;
  damage: number;
  clockSec: number;
}

export interface V7FinishBossAttemptRequest {
  expectedRevision: number;
  outcome: 'victory' | 'defeat';
  clockSec: number;
  damageDone: number;
  ultimateCasts: V7UltimateCastEventDto[];
  bossLootClaimedThresholds: number[];
  events: V7RunEventDto[];
  idempotencyKey?: string;
}

export interface V7BossAttemptFinishResponse {
  verified: boolean;
  verificationReason?: string | null;
  outcome: 'victory' | 'defeat';
  rewardCoins: number;
  rewardExp: number;
  newCoins: number;
  newExp: number;
  newLevel: number;
  leveledUp: boolean;
  unlockedChapterId: ChapterDefinition['id'] | null;
  progress: V7ProgressResponse;
}

export interface V7AbandonRunResponse {
  abandoned: true;
}

export interface V7EquipUltimateRequest {
  ultimateId: string;
}

export interface V7EquipSkinRequest {
  skinId: string;
}

export interface V7PatchTutorialFlagsRequest {
  flags: Partial<V7TutorialFlags>;
}

// ---------------------------------------------------------------------------
// API Client
// ---------------------------------------------------------------------------

function v7Headers(extra?: Record<string, string>): Record<string, string> {
  return {
    'X-V7-Catalog-Version': V7_CATALOG_VERSION,
    ...extra,
  };
}

async function wrapRequest<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw parseV7ApiError(err);
  }
}

export interface V7GameApiClient {
  getCatalog(): Promise<V7CatalogResponse>;
  getProgress(): Promise<V7ProgressResponse>;
  startRun(req: V7StartRunRequest): Promise<V7RunResponse>;
  getActiveRun(): Promise<V7RunResponse | null>;
  checkpointRun(runId: string, req: V7CheckpointRequest): Promise<V7CheckpointResponse>;
  createOffer(runId: string, req: V7CreateOfferRequest): Promise<V7OfferResponse>;
  selectOffer(runId: string, offerId: string, req: V7SelectOfferRequest): Promise<V7RunResponse>;
  enterBossGate(runId: string, req: V7BossGateRequest): Promise<V7RunResponse>;
  startBossAttempt(runId: string, req: V7StartBossAttemptRequest): Promise<V7BossAttemptResponse>;
  finishBossAttempt(
    runId: string,
    attemptId: string,
    req: V7FinishBossAttemptRequest
  ): Promise<V7BossAttemptFinishResponse>;
  abandonRun(runId: string): Promise<V7AbandonRunResponse>;
  equipUltimate(req: V7EquipUltimateRequest): Promise<V7ProgressResponse>;
  equipSkin(req: V7EquipSkinRequest): Promise<V7ProgressResponse>;
  unlockSkin(skinId: string): Promise<V7ProgressResponse>;
  patchTutorialFlags(req: V7PatchTutorialFlagsRequest): Promise<V7ProgressResponse>;
}

export const v7GameApi: V7GameApiClient = {
  getCatalog: () =>
    wrapRequest(() =>
      javaHttpClient
        .get<V7CatalogResponse>(`${V7_API_BASE}/catalog`, { headers: v7Headers() })
        .then((r) => r.data)
    ),

  getProgress: () =>
    wrapRequest(() =>
      javaHttpClient
        .get<V7ProgressResponse>(`${V7_API_BASE}/progress`, { headers: v7Headers() })
        .then((r) => r.data)
    ),

  startRun: (req) =>
    wrapRequest(() =>
      javaHttpClient
        .post<V7RunResponse>(
          `${V7_API_BASE}/runs`,
          { chapterId: req.chapterId, catalogVersion: req.catalogVersion ?? V7_CATALOG_VERSION },
          { headers: v7Headers() }
        )
        .then((r) => r.data)
    ),

  getActiveRun: () =>
    wrapRequest(async () => {
      const res = await javaHttpClient.get<V7RunResponse | ''>(`${V7_API_BASE}/runs/active`, {
        headers: v7Headers(),
        validateStatus: (s) => s === 200 || s === 204,
      });
      if (res.status === 204 || !res.data) {
        return null;
      }
      return res.data;
    }),

  checkpointRun: (runId, req) =>
    wrapRequest(() =>
      javaHttpClient
        .post<V7CheckpointResponse>(`${V7_API_BASE}/runs/${runId}/checkpoint`, req, {
          headers: v7Headers(
            req.idempotencyKey ? { 'Idempotency-Key': req.idempotencyKey } : undefined
          ),
        })
        .then((r) => r.data)
    ),

  createOffer: (runId, req) =>
    wrapRequest(() =>
      javaHttpClient
        .post<V7OfferResponse>(`${V7_API_BASE}/runs/${runId}/offers`, req, {
          headers: v7Headers(),
        })
        .then((r) => r.data)
    ),

  selectOffer: (runId, offerId, req) =>
    wrapRequest(() =>
      javaHttpClient
        .post<V7RunResponse>(`${V7_API_BASE}/runs/${runId}/offers/${offerId}/select`, req, {
          headers: v7Headers(),
        })
        .then((r) => r.data)
    ),

  enterBossGate: (runId, req) =>
    wrapRequest(() =>
      javaHttpClient
        .post<V7RunResponse>(`${V7_API_BASE}/runs/${runId}/boss-gate`, req, {
          headers: v7Headers(),
        })
        .then((r) => r.data)
    ),

  startBossAttempt: (runId, req) =>
    wrapRequest(() =>
      javaHttpClient
        .post<V7BossAttemptResponse>(`${V7_API_BASE}/runs/${runId}/boss-attempts`, req, {
          headers: v7Headers(),
        })
        .then((r) => r.data)
    ),

  finishBossAttempt: (runId, attemptId, req) =>
    wrapRequest(() =>
      javaHttpClient
        .post<V7BossAttemptFinishResponse>(
          `${V7_API_BASE}/runs/${runId}/boss-attempts/${attemptId}/finish`,
          req,
          {
            headers: v7Headers(
              req.idempotencyKey ? { 'Idempotency-Key': req.idempotencyKey } : undefined
            ),
          }
        )
        .then((r) => r.data)
    ),

  abandonRun: (runId) =>
    wrapRequest(() =>
      javaHttpClient
        .post<V7AbandonRunResponse>(`${V7_API_BASE}/runs/${runId}/abandon`, {}, { headers: v7Headers() })
        .then((r) => r.data)
    ),

  equipUltimate: (req) =>
    wrapRequest(() =>
      javaHttpClient
        .put<V7ProgressResponse>(`${V7_API_BASE}/loadout/ultimate`, req, { headers: v7Headers() })
        .then((r) => r.data)
    ),

  equipSkin: (req) =>
    wrapRequest(() =>
      javaHttpClient
        .put<V7ProgressResponse>(`${V7_API_BASE}/loadout/skin`, req, { headers: v7Headers() })
        .then((r) => r.data)
    ),

  unlockSkin: (skinId) =>
    wrapRequest(() =>
      javaHttpClient
        .post<V7ProgressResponse>(`${V7_API_BASE}/shop/skins/${skinId}/unlock`, {}, { headers: v7Headers() })
        .then((r) => r.data)
    ),

  patchTutorialFlags: (req) =>
    wrapRequest(() =>
      javaHttpClient
        .patch<V7ProgressResponse>(`${V7_API_BASE}/tutorial-flags`, req, { headers: v7Headers() })
        .then((r) => r.data)
    ),
};
