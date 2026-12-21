import axios from 'axios';
import { javaHttpClient } from '@/services/http/http.client';
import type { ChapterDefinition } from '../contracts/adventure.types';

export const _API_BASE = '/api/v1/game';
export const _CATALOG_VERSION = 'adventure.2';
const UUID_V4_OR_ANY_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_V4_OR_ANY_RE.test(value.trim());
}

export type GameErrorCode =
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

const KNOWN__ERROR_CODES = new Set<string>([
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

export interface ProblemDetail {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  code?: string;
  errorCode?: string;
  properties?: Record<string, unknown>;
}

export class ApiError extends Error {
  readonly code: GameErrorCode;
  readonly status: number;
  readonly detail: string;
  readonly retryable: boolean;
  readonly raw?: unknown;

  constructor(params: {
    code: GameErrorCode;
    status: number;
    detail: string;
    retryable?: boolean;
    raw?: unknown;
  }) {
    super(params.detail);
    this.name = 'ApiError';
    this.code = params.code;
    this.status = params.status;
    this.detail = params.detail;
    this.retryable =
      params.retryable ??
      (params.code === 'NETWORK_ERROR' || params.status >= 500 || params.status === 0);
    this.raw = params.raw;
  }
}

export function isApiError(err: unknown): err is ApiError {
  return err instanceof ApiError;
}

export function parseApiError(err: unknown): ApiError {
  if (err instanceof ApiError) {
    return err;
  }

  if (axios.isAxiosError(err)) {
    const status = err.response?.status ?? 0;
    const data = err.response?.data as ProblemDetail | undefined;

    if (!err.response) {
      return new ApiError({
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

    const normalizedCode: GameErrorCode =
      candidateCode && KNOWN__ERROR_CODES.has(candidateCode)
        ? (candidateCode as GameErrorCode)
        : status === 409
          ? 'REVISION_CONFLICT'
          : status === 422
            ? 'VERIFICATION_REJECTED'
            : 'UNKNOWN_ERROR';

    const detail =
      data?.detail ||
      data?.title ||
      err.message ||
      `Lỗi máy chủ  (${status}).`;

    return new ApiError({
      code: normalizedCode,
      status,
      detail,
      retryable: status >= 500,
      raw: err,
    });
  }

  if (err instanceof Error) {
    return new ApiError({
      code: 'UNKNOWN_ERROR',
      status: 0,
      detail: err.message,
      retryable: false,
      raw: err,
    });
  }

  return new ApiError({
    code: 'UNKNOWN_ERROR',
    status: 0,
    detail: 'Lỗi không xác định khi gọi  API.',
    retryable: false,
    raw: err,
  });
}

// ---------------------------------------------------------------------------
// DTOs matching Phase 4.1 Frozen Contract (#6)
// ---------------------------------------------------------------------------

export interface SkinCatalogItem {
  id: string;
  name: string;
  desc?: string;
  costG: number;
  badge?: string;
  filter?: string;
}

export interface CatalogResponse {
  catalogVersion: string;
  catalogHash: string;
  chapters: ChapterDefinition[];
  skins: SkinCatalogItem[];
}

export interface TutorialFlags {
  climbDone: boolean;
}

export interface RunDto {
  runId: string;
  chapterId: ChapterDefinition['id'];
  catalogVersion: string;
  status: string;
  scene: string;
  seed: number;
  lastSafeX: number;
  lastSafeY: number;
  bestHeight: number;
  visitedPlatformIds: string[];
  revision: number;
  startedAt: string;
}

export interface ProgressResponse {
  playerId: string;
  tenantId: string;
  catalogVersion: string;
  coins: number;
  diamonds?: number;
  exp: number;
  level: number;
  unlockedChapterIds: ChapterDefinition['id'][];
  completedChapterIds: ChapterDefinition['id'][];
  ownedSkinIds: string[];
  activeSkinId: string;
  tutorialFlags: TutorialFlags;
  activeRun: RunDto | null;
  revision: number;
  updatedAt?: string;
}

export type RunResponse = RunDto;

export interface StartRunRequest {
  chapterId: ChapterDefinition['id'];
  catalogVersion?: string;
}

export interface RunEventDto {
  seq?: number;
  eventType: string;
  clientTsMs: number;
  payload?: Record<string, unknown>;
}

export interface CheckpointRequest {
  expectedRevision: number;
  platformIds: string[];
  lastSafeX: number;
  lastSafeY: number;
  bestHeight: number;
  events: RunEventDto[];
  idempotencyKey?: string;
}

export interface CheckpointResponse {
  run: RunDto;
  coinsDelta: number;
  totalCoins: number;
}

export interface CompleteRunResponse {
  completed: boolean;
  rewardCoins: number;
  rewardExp: number;
  leveledUp: boolean;
  unlockedChapterId: string | null;
  progress: ProgressResponse;
}

export interface AbandonRunResponse {
  abandoned: true;
}

export interface EquipSkinRequest {
  skinId: string;
}

export interface PatchTutorialFlagsRequest {
  flags: Partial<TutorialFlags>;
}

export interface GameRewardLedgerEntryDto {
  ledgerId?: string;
  entryType: 'WALLET_TX' | 'REWARD_CLAIM';
  operationKey: string;
  currency?: string | null;
  deltaAmount: number;
  balanceAfter?: number | null;
  expAmount?: number;
  reason?: string | null;
  refId?: string | null;
  sessionId?: string | null;
  metadata?: Record<string, unknown> | string | null;
  createdAt?: string;
}

// ---------------------------------------------------------------------------
// API Client
// ---------------------------------------------------------------------------

function adventureHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    'X-Game-Catalog-Version': _CATALOG_VERSION,
    ...extra,
  };
}

async function wrapRequest<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw parseApiError(err);
  }
}

export interface GameApiClient {
  getCatalog(): Promise<CatalogResponse>;
  getProgress(): Promise<ProgressResponse>;
  startRun(req: StartRunRequest): Promise<RunResponse>;
  getActiveRun(): Promise<RunResponse | null>;
  checkpointRun(runId: string, req: CheckpointRequest): Promise<CheckpointResponse>;
  completeRun(runId: string): Promise<CompleteRunResponse>;
  abandonRun(runId: string): Promise<AbandonRunResponse>;
  equipSkin(req: EquipSkinRequest): Promise<ProgressResponse>;
  unlockSkin(skinId: string): Promise<ProgressResponse>;
  patchTutorialFlags(req: PatchTutorialFlagsRequest): Promise<ProgressResponse>;
  getLedger?(entryType?: 'WALLET_TX' | 'REWARD_CLAIM'): Promise<GameRewardLedgerEntryDto[]>;
}

export const adventureGameApi: GameApiClient = {
  getCatalog: () =>
    wrapRequest(() =>
      javaHttpClient
        .get<CatalogResponse>(`${_API_BASE}/catalog`, { headers: adventureHeaders() })
        .then((r) => r.data)
    ),

  getProgress: () =>
    wrapRequest(() =>
      javaHttpClient
        .get<ProgressResponse>(`${_API_BASE}/progress`, { headers: adventureHeaders() })
        .then((r) => r.data)
    ),

  startRun: (req) =>
    wrapRequest(() =>
      javaHttpClient
        .post<RunResponse>(
          `${_API_BASE}/runs`,
          { chapterId: req.chapterId, catalogVersion: req.catalogVersion ?? _CATALOG_VERSION },
          { headers: adventureHeaders() }
        )
        .then((r) => r.data)
    ),

  getActiveRun: () =>
    wrapRequest(async () => {
      const res = await javaHttpClient.get<RunResponse | ''>(`${_API_BASE}/runs/active`, {
        headers: adventureHeaders(),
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
        .post<CheckpointResponse>(`${_API_BASE}/runs/${runId}/checkpoint`, req, {
          headers: adventureHeaders(
            req.idempotencyKey ? { 'Idempotency-Key': req.idempotencyKey } : undefined
          ),
        })
        .then((r) => r.data)
    ),

  completeRun: (runId) =>
    wrapRequest(() =>
      javaHttpClient
        .post<CompleteRunResponse>(`${_API_BASE}/runs/${runId}/complete`, {}, { headers: adventureHeaders() })
        .then((r) => r.data)
    ),

  abandonRun: (runId) =>
    wrapRequest(() =>
      javaHttpClient
        .post<AbandonRunResponse>(`${_API_BASE}/runs/${runId}/abandon`, {}, { headers: adventureHeaders() })
        .then((r) => r.data)
    ),

  equipSkin: (req) =>
    wrapRequest(() =>
      javaHttpClient
        .put<ProgressResponse>(`${_API_BASE}/loadout/skin`, req, { headers: adventureHeaders() })
        .then((r) => r.data)
    ),

  unlockSkin: (skinId) =>
    wrapRequest(() =>
      javaHttpClient
        .post<ProgressResponse>(`${_API_BASE}/shop/skins/${skinId}/unlock`, {}, { headers: adventureHeaders() })
        .then((r) => r.data)
    ),

  patchTutorialFlags: (req) =>
    wrapRequest(() =>
      javaHttpClient
        .patch<ProgressResponse>(`${_API_BASE}/tutorial-flags`, req, { headers: adventureHeaders() })
        .then((r) => r.data)
    ),

  getLedger: (entryType) =>
    wrapRequest(() =>
      javaHttpClient
        .get<GameRewardLedgerEntryDto[]>(`${_API_BASE}/ledger`, {
          params: entryType ? { entryType } : undefined,
          headers: adventureHeaders(),
        })
        .then((r) => r.data)
    ),
};
