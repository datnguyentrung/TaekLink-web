import axios from 'axios';
import { javaHttpClient } from '@/services/http/http.client';
import { parseApiError, _API_BASE, _CATALOG_VERSION } from './game-run.api';
import type {
  AttemptLeaseConflictError,
  CancelMissionAttemptRequest,
  CancelMissionAttemptResponse,
  ConfirmAttendanceRequest,
  ConfirmAttendanceResponse,
  ExpireMissionAttemptRequest,
  ExpireMissionAttemptResponse,
  FinishMissionAttemptRequest,
  FinishMissionAttemptResponse,
  GetActiveAttemptResponse,
  GetCharacterStatsAndFormResponse,
  GetDailyMissionsResponse,
  HeartbeatMissionAttemptRequest,
  HeartbeatMissionAttemptResponse,
  RetryMissionAttemptRequest,
  RetryMissionAttemptResponse,
  StartMissionAttemptRequest,
  StartMissionAttemptResponse,
  StartQuizSessionRequest,
  StartQuizSessionResponse,
  SubmitQuizSessionRequest,
  SubmitQuizSessionResponse,
  SwapDailySlotRequest,
  SwapDailySlotResponse,
} from '../contracts/mission.contracts';
import { _MISSION_CONTRACT_VERSION } from '../contracts/mission.contracts';

export const _MISSIONS_BASE = `${_API_BASE}/missions`;
export const _QUIZ_BASE = `${_API_BASE}/quiz`;

const DEVICE_ID_STORAGE_KEY = 'taeklink_device_id';

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') {
    return 'ssr-device';
  }
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.trim().length > 0) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `web-${crypto.randomUUID()}`
        : `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `web-ephemeral-${Date.now()}`;
  }
}

export function createIdempotencyKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}:${crypto.randomUUID()}`;
  }
  return `${prefix}:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
}

function missionHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    'X-Game-Catalog-Version': _CATALOG_VERSION,
    'X-Game-Contract-Version': _MISSION_CONTRACT_VERSION,
    ...extra,
  };
}

export function parseLeaseConflictError(err: unknown): AttemptLeaseConflictError | null {
  if (!axios.isAxiosError(err)) return null;
  if (err.response?.status !== 409) return null;
  const data = err.response.data as Partial<AttemptLeaseConflictError> & {
    properties?: Partial<AttemptLeaseConflictError>;
  };
  const code = data?.code ?? data?.properties?.code;
  if (code !== 'ATTEMPT_LEASE_CONFLICT') return null;
  return {
    code: 'ATTEMPT_LEASE_CONFLICT',
    httpStatus: 409,
    activeAttemptId: data.activeAttemptId ?? data.properties?.activeAttemptId ?? '',
    activeDeviceId: data.activeDeviceId ?? data.properties?.activeDeviceId ?? '',
    leaseExpiresAt: data.leaseExpiresAt ?? data.properties?.leaseExpiresAt ?? '',
  };
}

async function wrapMissionRequest<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw parseApiError(err);
  }
}

export interface MissionApiClient {
  getDailyMissions(): Promise<GetDailyMissionsResponse>;
  swapDailySlot(req: SwapDailySlotRequest): Promise<SwapDailySlotResponse>;
  getActiveAttempt(): Promise<GetActiveAttemptResponse>;
  startMissionAttempt(req: StartMissionAttemptRequest): Promise<StartMissionAttemptResponse>;
  heartbeatMissionAttempt(
    attemptId: string,
    req: HeartbeatMissionAttemptRequest
  ): Promise<HeartbeatMissionAttemptResponse>;
  finishMissionAttempt(
    attemptId: string,
    req: FinishMissionAttemptRequest
  ): Promise<FinishMissionAttemptResponse>;
  retryMissionAttempt(
    attemptId: string,
    req: RetryMissionAttemptRequest
  ): Promise<RetryMissionAttemptResponse>;
  cancelMissionAttempt(
    attemptId: string,
    req: CancelMissionAttemptRequest
  ): Promise<CancelMissionAttemptResponse>;
  expireMissionAttempt(
    attemptId: string,
    req: ExpireMissionAttemptRequest
  ): Promise<ExpireMissionAttemptResponse>;
  startQuizSession(req: StartQuizSessionRequest): Promise<StartQuizSessionResponse>;
  submitQuizSession(
    sessionId: string,
    req: SubmitQuizSessionRequest
  ): Promise<SubmitQuizSessionResponse>;
  confirmAttendance(req: ConfirmAttendanceRequest): Promise<ConfirmAttendanceResponse>;
  getCharacterStatsAndForm(): Promise<GetCharacterStatsAndFormResponse>;
}

export const adventureMissionApi: MissionApiClient = {
  getDailyMissions: () =>
    wrapMissionRequest(() =>
      javaHttpClient
        .get<GetDailyMissionsResponse>(`${_MISSIONS_BASE}/daily`, {
          headers: missionHeaders(),
        })
        .then((r) => r.data)
    ),

  swapDailySlot: (req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<SwapDailySlotResponse>(`${_MISSIONS_BASE}/daily/swap`, req, {
          headers: missionHeaders({ 'Idempotency-Key': req.idempotencyKey }),
        })
        .then((r) => r.data)
    ),

  getActiveAttempt: () =>
    wrapMissionRequest(() =>
      javaHttpClient
        .get<GetActiveAttemptResponse>(`${_MISSIONS_BASE}/attempts/active`, {
          headers: missionHeaders(),
        })
        .then((r) => r.data)
    ),

  startMissionAttempt: (req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<StartMissionAttemptResponse>(`${_MISSIONS_BASE}/attempts/start`, req, {
          headers: missionHeaders({ 'Idempotency-Key': req.idempotencyKey }),
        })
        .then((r) => r.data)
    ),

  heartbeatMissionAttempt: (attemptId, req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<HeartbeatMissionAttemptResponse>(
          `${_MISSIONS_BASE}/attempts/${encodeURIComponent(attemptId)}/heartbeat`,
          req,
          { headers: missionHeaders() }
        )
        .then((r) => r.data)
    ),

  finishMissionAttempt: (attemptId, req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<FinishMissionAttemptResponse>(
          `${_MISSIONS_BASE}/attempts/${encodeURIComponent(attemptId)}/finish`,
          req,
          { headers: missionHeaders({ 'Idempotency-Key': req.idempotencyKey }) }
        )
        .then((r) => r.data)
    ),

  retryMissionAttempt: (attemptId, req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<RetryMissionAttemptResponse>(
          `${_MISSIONS_BASE}/attempts/${encodeURIComponent(attemptId)}/retry`,
          req,
          { headers: missionHeaders() }
        )
        .then((r) => r.data)
    ),

  cancelMissionAttempt: (attemptId, req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<CancelMissionAttemptResponse>(
          `${_MISSIONS_BASE}/attempts/${encodeURIComponent(attemptId)}/cancel`,
          req,
          { headers: missionHeaders() }
        )
        .then((r) => r.data)
    ),

  expireMissionAttempt: (attemptId, req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<ExpireMissionAttemptResponse>(
          `${_MISSIONS_BASE}/attempts/${encodeURIComponent(attemptId)}/expire`,
          req,
          { headers: missionHeaders() }
        )
        .then((r) => r.data)
    ),

  startQuizSession: (req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<StartQuizSessionResponse>(`${_QUIZ_BASE}/sessions/start`, req, {
          headers: missionHeaders(),
        })
        .then((r) => r.data)
    ),

  submitQuizSession: (sessionId, req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<SubmitQuizSessionResponse>(
          `${_QUIZ_BASE}/sessions/${encodeURIComponent(sessionId)}/submit`,
          req,
          { headers: missionHeaders({ 'Idempotency-Key': req.idempotencyKey }) }
        )
        .then((r) => r.data)
    ),

  confirmAttendance: (req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<ConfirmAttendanceResponse>(`${_MISSIONS_BASE}/attendance/confirm`, req, {
          headers: missionHeaders({ 'Idempotency-Key': req.idempotencyKey }),
        })
        .then((r) => r.data)
    ),

  getCharacterStatsAndForm: () =>
    wrapMissionRequest(() =>
      javaHttpClient
        .get<GetCharacterStatsAndFormResponse>(`${_MISSIONS_BASE}/profile/stats`, {
          headers: missionHeaders(),
        })
        .then((r) => r.data)
    ),
};
