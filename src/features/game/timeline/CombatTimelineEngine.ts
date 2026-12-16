import type { BattleEventRecord } from '../contracts/game.types';
import { CARDS_BY_ID } from '../catalog';

export interface TimelineCue {
  id: string;
  seq: number;
  type: 'APPROACH' | 'ACTION' | 'HIT_MARKER' | 'DAMAGE' | 'HEAL' | 'SHIELD' | 'STATUS' | 'KO' | 'RETURN' | 'FINISH';
  actorSlot: number;
  targetSlot?: number;
  clipId?: string;
  vfxId?: string;
  sfxId?: string;
  amount?: number;
  crit?: boolean;
  evaded?: boolean;
  shieldUsed?: number;
  hpAfter?: number;
  shieldAfter?: number;
  statusKey?: string;
  durationMs: number;
}

/**
 * Translates authoritative server battle events into deterministic presentation cues.
 * Capped at 100 queued events per GDD D17; fast-forwards to snapshot if exceeded.
 */
export class CombatTimelineEngine {
  private queue: TimelineCue[] = [];
  private activeCue: TimelineCue | null = null;
  private elapsedInCueMs = 0;
  private emittedMarkerKeys = new Set<string>();
  private onCueStart?: (cue: TimelineCue) => void;
  private onDrainComplete?: () => void;

  setCallbacks(onCueStart: (cue: TimelineCue) => void, onDrainComplete: () => void): void {
    this.onCueStart = onCueStart;
    this.onDrainComplete = onDrainComplete;
  }

  enqueueEvents(battleId: string, events: BattleEventRecord[], reducedMotion: boolean): boolean {
    if (events.length > 100) {
      this.skipAll();
      return false; // caller should sync directly to snapshot
    }
    const durScale = reducedMotion ? 0.45 : 1;
    let activeDashActor: number | null = null;
    const flushReturn = () => {
      if (activeDashActor !== null) {
        this.queue.push({
          id: `${battleId}:ret:${this.queue.length}`,
          seq: this.queue.length,
          type: 'RETURN',
          actorSlot: activeDashActor,
          durationMs: Math.round(140 * durScale),
        });
        activeDashActor = null;
      }
    };

    for (const ev of events) {
      const p = ev.payload;
      if (ev.type === 'ACTION_RESOLVED') {
        flushReturn();
        const actorSlot = Number(p.actorSlot ?? 0);
        const targets = (p.targetSlots as number[]) ?? [];
        const kind = String(p.actionKind ?? 'BASIC');
        const vfxId = String(p.vfxId ?? 'IMPACT');
        const cardId = p.cardId ? String(p.cardId) : '';
        const cardSfx = cardId ? CARDS_BY_ID.get(cardId)?.sfxId : undefined;
        if (kind === 'ATTACK' || kind === 'BASIC' || kind === 'SINGLE') {
          activeDashActor = actorSlot;
          this.queue.push({
            id: `${battleId}:${ev.seq}:app`,
            seq: ev.seq,
            type: 'APPROACH',
            actorSlot,
            targetSlot: targets[0],
            clipId: actorSlot === 99 ? 'N_MOVE' : 'A04',
            sfxId: 'DASH',
            durationMs: Math.round(140 * durScale),
          });
        }
        this.queue.push({
          id: `${battleId}:${ev.seq}:act`,
          seq: ev.seq,
          type: 'ACTION',
          actorSlot,
          targetSlot: targets[0],
          clipId: actorSlot === 99 ? (kind === 'AOE' ? 'N_HIT_AOE' : 'N_HIT_SINGLE') : 'A08',
          vfxId,
          sfxId: cardSfx ?? (kind === 'TACTICAL' ? 'BUFF' : 'SWING'),
          durationMs: Math.round(240 * durScale),
        });
      } else if (ev.type === 'STATUS_CHANGED') {
        const op = String(p.op ?? 'ADD');
        const key = String(p.key ?? '');
        if (op === 'ADD') {
          const isDebuff = key.includes('DOWN') || key === 'STUN' || key === 'BURN';
          this.queue.push({
            id: `${battleId}:${ev.seq}:st`,
            seq: ev.seq,
            type: 'STATUS',
            actorSlot: Number(p.target ?? 0),
            targetSlot: Number(p.target ?? 0),
            statusKey: key,
            sfxId: isDebuff ? 'DEBUFF' : 'BUFF',
            durationMs: Math.round(100 * durScale),
          });
        }
      } else if (ev.type === 'DAMAGE') {
        const key = `${battleId}:${ev.seq}:${p.hitIndex ?? 1}:DAMAGE`;
        if (this.emittedMarkerKeys.has(key)) continue;
        this.emittedMarkerKeys.add(key);
        const evaded = Boolean(p.evaded);
        const crit = Boolean(p.crit);
        this.queue.push({
          id: key,
          seq: ev.seq,
          type: 'DAMAGE',
          actorSlot: Number(p.actor ?? 0),
          targetSlot: Number(p.target ?? 0),
          amount: Number(p.amount ?? 0),
          crit,
          evaded,
          shieldUsed: Number(p.shieldUsed ?? 0),
          hpAfter: Number(p.hpAfter ?? 0),
          sfxId: evaded ? 'MISS' : crit ? 'CRITICAL' : 'HIT_LIGHT',
          vfxId: evaded ? undefined : crit ? 'CRIT' : 'IMPACT',
          durationMs: Math.round((evaded ? 140 : crit ? 220 : 160) * durScale),
        });
      } else if (ev.type === 'HEAL') {
        this.queue.push({
          id: `${battleId}:${ev.seq}:heal`,
          seq: ev.seq,
          type: 'HEAL',
          actorSlot: Number(p.actor ?? 0),
          targetSlot: Number(p.target ?? 0),
          amount: Number(p.actual ?? 0),
          hpAfter: Number(p.hpAfter ?? 0),
          vfxId: 'HEAL',
          sfxId: 'HEAL',
          durationMs: Math.round(180 * durScale),
        });
      } else if (ev.type === 'SHIELD') {
        const broken = Boolean(p.broken);
        this.queue.push({
          id: `${battleId}:${ev.seq}:sh`,
          seq: ev.seq,
          type: 'SHIELD',
          actorSlot: Number(p.actor ?? 0),
          targetSlot: Number(p.target ?? 0),
          amount: Number(p.actual ?? 0),
          shieldAfter: Number(p.shieldAfter ?? 0),
          vfxId: broken ? 'BREAK' : 'SHIELD',
          sfxId: broken ? 'SHIELD_BREAK' : 'BLOCK',
          durationMs: Math.round(160 * durScale),
        });
      } else if (ev.type === 'UNIT_KO') {
        this.queue.push({
          id: `${battleId}:${ev.seq}:ko`,
          seq: ev.seq,
          type: 'KO',
          actorSlot: Number(p.slot ?? 0),
          sfxId: 'KNOCKOUT',
          durationMs: Math.round(280 * durScale),
        });
      } else if (ev.type === 'INTERRUPTED') {
        this.queue.push({
          id: `${battleId}:${ev.seq}:int`,
          seq: ev.seq,
          type: 'STATUS',
          actorSlot: 99,
          targetSlot: 99,
          statusKey: 'Phá nhịp!',
          vfxId: 'BREAK',
          sfxId: 'SHIELD_BREAK',
          durationMs: Math.round(180 * durScale),
        });
      } else if (ev.type === 'SHELL_BROKEN') {
        this.queue.push({
          id: `${battleId}:${ev.seq}:sbrk`,
          seq: ev.seq,
          type: 'STATUS',
          actorSlot: 99,
          targetSlot: 99,
          statusKey: 'Vỡ giáp! +25%',
          vfxId: 'BREAK',
          sfxId: 'SHIELD_BREAK',
          durationMs: Math.round(180 * durScale),
        });
      } else if (ev.type === 'PHASE_CHANGED') {
        this.queue.push({
          id: `${battleId}:${ev.seq}:ph`,
          seq: ev.seq,
          type: 'STATUS',
          actorSlot: 99,
          targetSlot: 99,
          statusKey: String(p.phaseLabel ?? 'Phase mới!'),
          vfxId: 'BUFF',
          sfxId: 'BUFF',
          durationMs: Math.round(200 * durScale),
        });
      } else if (ev.type === 'TARGET_REDIRECTED') {
        this.queue.push({
          id: `${battleId}:${ev.seq}:taunt`,
          seq: ev.seq,
          type: 'STATUS',
          actorSlot: Number(p.toSlot ?? 0),
          targetSlot: Number(p.toSlot ?? 0),
          statusKey: 'Khiêu khích!',
          vfxId: 'SHIELD',
          sfxId: 'BLOCK',
          durationMs: Math.round(140 * durScale),
        });
      } else if (ev.type === 'BOSS_ARMED') {
        this.queue.push({
          id: `${battleId}:${ev.seq}:arm`,
          seq: ev.seq,
          type: 'STATUS',
          actorSlot: 99,
          targetSlot: 99,
          statusKey: 'Tích lực!',
          vfxId: 'BUFF',
          sfxId: 'BUFF',
          durationMs: Math.round(150 * durScale),
        });
      } else if (ev.type === 'ROUND_RESOLUTION_FINISHED' || ev.type === 'BATTLE_FINISHED') {
        flushReturn();
        this.queue.push({
          id: `${battleId}:${ev.seq}:fin`,
          seq: ev.seq,
          type: 'FINISH',
          actorSlot: 0,
          durationMs: 60,
        });
      }
    }
    flushReturn();
    return true;
  }

  isBusy(): boolean {
    return this.activeCue !== null || this.queue.length > 0;
  }

  advance(dtMs: number): void {
    if (!this.activeCue) {
      if (this.queue.length === 0) return;
      this.activeCue = this.queue.shift()!;
      this.elapsedInCueMs = 0;
      this.onCueStart?.(this.activeCue);
    }
    this.elapsedInCueMs += dtMs;
    // Watchdog: +150ms max over cue duration
    if (this.elapsedInCueMs >= this.activeCue.durationMs) {
      this.activeCue = null;
      if (this.queue.length === 0) {
        this.onDrainComplete?.();
      }
    }
  }

  skipAll(): void {
    this.queue = [];
    this.activeCue = null;
    this.elapsedInCueMs = 0;
    this.onDrainComplete?.();
  }

  syncFromSnapshot(): void {
    this.queue = [];
    this.activeCue = null;
    this.elapsedInCueMs = 0;
  }
}
