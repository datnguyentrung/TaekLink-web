import axios from 'axios';
import { javaHttpClient } from '@/services/http/http.client';
import { parseV7ApiError, V7_API_BASE, V7_CATALOG_VERSION } from './v7-game.api';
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
} from '../contracts/v7-mission.contracts';
import { V7_MISSION_CONTRACT_VERSION } from '../contracts/v7-mission.contracts';

export const V7_MISSIONS_BASE = `${V7_API_BASE}/missions`;
export const V7_QUIZ_BASE = `${V7_API_BASE}/quiz`;

const DEVICE_ID_STORAGE_KEY = 'taeklink_v7_device_id';

export function getOrCreateV7DeviceId(): string {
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
    'X-V7-Catalog-Version': V7_CATALOG_VERSION,
    'X-V7-Contract-Version': V7_MISSION_CONTRACT_VERSION,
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
    throw parseV7ApiError(err);
  }
}

export interface V7MissionApiClient {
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

export const v7MissionApi: V7MissionApiClient = {
  getDailyMissions: () =>
    wrapMissionRequest(() =>
      javaHttpClient
        .get<GetDailyMissionsResponse>(`${V7_MISSIONS_BASE}/daily`, {
          headers: missionHeaders(),
        })
        .then((r) => r.data)
    ),

  swapDailySlot: (req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<SwapDailySlotResponse>(`${V7_MISSIONS_BASE}/daily/swap`, req, {
          headers: missionHeaders({ 'Idempotency-Key': req.idempotencyKey }),
        })
        .then((r) => r.data)
    ),

  getActiveAttempt: () =>
    wrapMissionRequest(() =>
      javaHttpClient
        .get<GetActiveAttemptResponse>(`${V7_MISSIONS_BASE}/attempts/active`, {
          headers: missionHeaders(),
        })
        .then((r) => r.data)
    ),

  startMissionAttempt: (req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<StartMissionAttemptResponse>(`${V7_MISSIONS_BASE}/attempts/start`, req, {
          headers: missionHeaders({ 'Idempotency-Key': req.idempotencyKey }),
        })
        .then((r) => r.data)
    ),

  heartbeatMissionAttempt: (attemptId, req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<HeartbeatMissionAttemptResponse>(
          `${V7_MISSIONS_BASE}/attempts/${encodeURIComponent(attemptId)}/heartbeat`,
          req,
          { headers: missionHeaders() }
        )
        .then((r) => r.data)
    ),

  finishMissionAttempt: (attemptId, req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<FinishMissionAttemptResponse>(
          `${V7_MISSIONS_BASE}/attempts/${encodeURIComponent(attemptId)}/finish`,
          req,
          { headers: missionHeaders({ 'Idempotency-Key': req.idempotencyKey }) }
        )
        .then((r) => r.data)
    ),

  retryMissionAttempt: (attemptId, req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<RetryMissionAttemptResponse>(
          `${V7_MISSIONS_BASE}/attempts/${encodeURIComponent(attemptId)}/retry`,
          req,
          { headers: missionHeaders() }
        )
        .then((r) => r.data)
    ),

  cancelMissionAttempt: (attemptId, req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<CancelMissionAttemptResponse>(
          `${V7_MISSIONS_BASE}/attempts/${encodeURIComponent(attemptId)}/cancel`,
          req,
          { headers: missionHeaders() }
        )
        .then((r) => r.data)
    ),

  expireMissionAttempt: (attemptId, req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<ExpireMissionAttemptResponse>(
          `${V7_MISSIONS_BASE}/attempts/${encodeURIComponent(attemptId)}/expire`,
          req,
          { headers: missionHeaders() }
        )
        .then((r) => r.data)
    ),

  startQuizSession: (req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<StartQuizSessionResponse>(`${V7_QUIZ_BASE}/sessions/start`, req, {
          headers: missionHeaders(),
        })
        .then((r) => r.data)
    ),

  submitQuizSession: (sessionId, req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<SubmitQuizSessionResponse>(
          `${V7_QUIZ_BASE}/sessions/${encodeURIComponent(sessionId)}/submit`,
          req,
          { headers: missionHeaders({ 'Idempotency-Key': req.idempotencyKey }) }
        )
        .then((r) => r.data)
    ),

  confirmAttendance: (req) =>
    wrapMissionRequest(() =>
      javaHttpClient
        .post<ConfirmAttendanceResponse>(`${V7_MISSIONS_BASE}/attendance/confirm`, req, {
          headers: missionHeaders({ 'Idempotency-Key': req.idempotencyKey }),
        })
        .then((r) => r.data)
    ),

  getCharacterStatsAndForm: () =>
    wrapMissionRequest(() =>
      javaHttpClient
        .get<GetCharacterStatsAndFormResponse>(`${V7_MISSIONS_BASE}/profile/stats`, {
          headers: missionHeaders(),
        })
        .then((r) => r.data)
    ),
};
