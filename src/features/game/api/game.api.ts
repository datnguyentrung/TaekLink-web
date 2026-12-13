import { javaHttpClient } from '@/services/http/http.client';
import type { BattleEventRecord, BattleSnapshot, EngineStepResult } from '../contracts/game.types';

export const gameApi = {
  getProfile: (visualId?: 'P01' | 'P02') =>
    javaHttpClient.get('/api/v1/game/profile', { params: visualId ? { visualId } : undefined }).then((r) => r.data),

  getDailyMissions: () => javaHttpClient.get('/api/v1/game/daily').then((r) => r.data),

  submitQuiz: (group: string, answers: Array<{ questionId: string; answer: string }>, idempotencyKey: string) =>
    javaHttpClient.post(`/api/v1/game/missions/${group}/quiz/submit`, { answers, idempotencyKey }).then((r) => r.data),

  getRadar: () => javaHttpClient.get('/api/v1/game/commander/radar').then((r) => r.data),

  upgradeHero: (heroId: string, idempotencyKey: string) =>
    javaHttpClient.post(`/api/v1/game/heroes/${heroId}/upgrade`, { idempotencyKey }).then((r) => r.data),

  upgradeEquipment: (equipId: string, idempotencyKey: string) =>
    javaHttpClient.post(`/api/v1/game/equipment/${equipId}/upgrade`, { idempotencyKey }).then((r) => r.data),

  breakthroughEquipment: (equipId: string, idempotencyKey: string) =>
    javaHttpClient.post(`/api/v1/game/equipment/${equipId}/breakthrough`, { idempotencyKey }).then((r) => r.data),

  useStaminaPotion: (amount: number) =>
    javaHttpClient.post('/api/v1/game/stamina/potion', { amount }).then((r) => r.data),

  startBattle: (mode: string, targetId: string, difficulty: string, idempotencyKey: string) =>
    javaHttpClient.post('/api/v1/game/battles/start', { mode, targetId, difficulty, idempotencyKey }).then((r) => r.data),

  getBattleSnapshot: (battleId: string): Promise<BattleSnapshot> =>
    javaHttpClient.get(`/api/v1/game/battles/${battleId}/snapshot`).then((r) => r.data),

  sendBattleCommand: (
    battleId: string,
    type: string,
    expectedVersion: number,
    payload: Record<string, unknown> = {},
    actionId: string = crypto.randomUUID()
  ): Promise<EngineStepResult> =>
    javaHttpClient.post(`/api/v1/game/battles/${battleId}/command`, { actionId, type, expectedVersion, payload }).then((r) => r.data),

  getParentPolicy: () => javaHttpClient.get('/api/v1/game/parent/policy').then((r) => r.data),

  heartbeatLease: (sessionToken: string, inBattle: boolean, elapsedSec = 10) =>
    javaHttpClient.post('/api/v1/game/lease/heartbeat', { sessionToken, inBattle, elapsedSec }).then((r) => r.data),
};

export interface BattleSocketCallbacks {
  onSnapshot: (snap: BattleSnapshot) => void;
  onEvents: (events: BattleEventRecord[]) => void;
  onLeaseLost: () => void;
  onStatusChange: (status: 'CONNECTING' | 'OPEN' | 'RECONNECTING' | 'CLOSED') => void;
}

const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000];

/**
 * WebSocket client for /game/battle with seq dedupe, gap recovery, and backoff reconnect.
 */
export class GameBattleSocket {
  private ws: WebSocket | null = null;
  private battleId: string;
  private studentId: string;
  private tenantId: string;
  private lastSeq = 0;
  private retryCount = 0;
  private closedExplicitly = false;
  private callbacks: BattleSocketCallbacks;

  constructor(battleId: string, studentId: string, tenantId: string, callbacks: BattleSocketCallbacks) {
    this.battleId = battleId;
    this.studentId = studentId;
    this.tenantId = tenantId;
    this.callbacks = callbacks;
  }

  connect(wsBaseUrl: string): void {
    this.closedExplicitly = false;
    this.callbacks.onStatusChange(this.retryCount > 0 ? 'RECONNECTING' : 'CONNECTING');
    const url = `${wsBaseUrl.replace(/^http/, 'ws')}/game/battle`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.retryCount = 0;
      this.callbacks.onStatusChange('OPEN');
      ws.send(JSON.stringify({ type: 'HELLO', battleId: this.battleId, studentId: this.studentId, tenantId: this.tenantId, payload: { lastSeq: this.lastSeq } }));
    };

    ws.onmessage = (msg) => {
      try {
        const data = JSON.parse(String(msg.data)) as { type: string; seq?: number; stateVersion?: number; round?: number; payload?: unknown };
        if (data.type === 'STATE_SNAPSHOT') {
          const snap = data.payload as BattleSnapshot;
          this.lastSeq = snap.lastSeq;
          this.callbacks.onSnapshot(snap);
        } else if (data.type === 'CONNECTION_REPLACED') {
          this.callbacks.onLeaseLost();
          this.close();
        } else if (typeof data.seq === 'number') {
          if (data.seq <= this.lastSeq) return; // dedupe
          if (data.seq > this.lastSeq + 1) {
            // seq gap -> request snapshot
            ws.send(JSON.stringify({ type: 'RESUME', battleId: this.battleId, studentId: this.studentId, tenantId: this.tenantId, payload: { lastSeq: this.lastSeq } }));
            return;
          }
          this.lastSeq = data.seq;
          this.callbacks.onEvents([{
            seq: data.seq,
            stateVersion: data.stateVersion ?? 1,
            round: data.round ?? 1,
            type: data.type as BattleEventRecord['type'],
            payload: (data.payload as Record<string, unknown>) ?? {},
          }]);
        }
      } catch {
        // ignore malformed frames
      }
    };

    ws.onclose = () => {
      if (this.closedExplicitly) {
        this.callbacks.onStatusChange('CLOSED');
        return;
      }
      const delay = BACKOFF_MS[Math.min(this.retryCount, BACKOFF_MS.length - 1)] + Math.floor(Math.random() * 400);
      this.retryCount++;
      window.setTimeout(() => {
        if (!this.closedExplicitly) this.connect(wsBaseUrl);
      }, delay);
    };
  }

  sendCommand(type: string, expectedVersion: number, payload: Record<string, unknown> = {}, actionId: string = crypto.randomUUID()): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        type,
        battleId: this.battleId,
        studentId: this.studentId,
        tenantId: this.tenantId,
        actionId,
        expectedVersion,
        payload,
      }));
    }
  }

  close(): void {
    this.closedExplicitly = true;
    this.ws?.close();
    this.ws = null;
  }
}
