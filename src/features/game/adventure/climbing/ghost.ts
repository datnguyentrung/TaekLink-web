import type { ClimbMode } from '../catalog/climb-modes';

/**
 * Local personal-best ghost + personal top list. Pure and headless.
 * (A shared online leaderboard needs a backend; this stays on the device.)
 */
export const GHOST_CONFIG = {
  stepMs: 100,
  maxSamples: 3000,
  maxRecords: 5,
} as const;

export interface GhostTrack {
  v: 1;
  chapterId: string;
  mode: ClimbMode;
  heightPx: number;
  timeMs: number;
  summit: boolean;
  stepMs: number;
  xs: number[];
  ys: number[];
}

export interface RunSummary {
  heightPx: number;
  timeMs: number;
  summit: boolean;
}

export interface RunRecord extends RunSummary {
  at: string;
  modifiers: string[];
}

/** Summit beats no summit; two summits compare by time; otherwise higher wins. */
export function compareRuns(a: RunSummary, b: RunSummary): number {
  if (a.summit !== b.summit) return a.summit ? -1 : 1;
  if (a.summit) return a.timeMs - b.timeMs;
  if (a.heightPx !== b.heightPx) return b.heightPx - a.heightPx;
  return a.timeMs - b.timeMs;
}

export function isBetterRun(candidate: RunSummary, current: RunSummary | null | undefined): boolean {
  return !current || compareRuns(candidate, current) < 0;
}

/** Inserts into a sorted top list; returns the new list and the 1-based rank (null if cut). */
export function insertRecord(
  list: readonly RunRecord[],
  entry: RunRecord,
  max: number = GHOST_CONFIG.maxRecords,
): { list: RunRecord[]; rank: number | null } {
  const next = [...list, entry].sort(compareRuns);
  const idx = next.indexOf(entry);
  const trimmed = next.slice(0, max);
  return { list: trimmed, rank: idx < max ? idx + 1 : null };
}

export class GhostRecorder {
  private readonly xs: number[] = [];
  private readonly ys: number[] = [];
  private nextSampleMs = 0;

  sample(timeMs: number, x: number, y: number): void {
    if (this.xs.length >= GHOST_CONFIG.maxSamples) return;
    while (timeMs >= this.nextSampleMs && this.xs.length < GHOST_CONFIG.maxSamples) {
      this.xs.push(Math.round(x));
      this.ys.push(Math.round(y));
      this.nextSampleMs += GHOST_CONFIG.stepMs;
    }
  }

  get length(): number {
    return this.xs.length;
  }

  finish(meta: Omit<GhostTrack, 'v' | 'stepMs' | 'xs' | 'ys'>): GhostTrack {
    return { v: 1, stepMs: GHOST_CONFIG.stepMs, xs: [...this.xs], ys: [...this.ys], ...meta };
  }
}

export interface GhostPoint {
  x: number;
  y: number;
  /** True once the recording has ended (ghost holds its last position). */
  done: boolean;
}

export function sampleGhost(track: GhostTrack | null | undefined, timeMs: number): GhostPoint | null {
  if (!track || track.xs.length === 0) return null;
  const n = track.xs.length;
  const f = Math.max(0, timeMs) / track.stepMs;
  if (f >= n - 1) return { x: track.xs[n - 1], y: track.ys[n - 1], done: true };
  const i = Math.floor(f);
  const t = f - i;
  return {
    x: track.xs[i] + (track.xs[i + 1] - track.xs[i]) * t,
    y: track.ys[i] + (track.ys[i + 1] - track.ys[i]) * t,
    done: false,
  };
}

export function isGhostTrack(v: unknown): v is GhostTrack {
  if (!v || typeof v !== 'object') return false;
  const g = v as Partial<GhostTrack>;
  return (
    g.v === 1 &&
    typeof g.stepMs === 'number' &&
    g.stepMs > 0 &&
    Array.isArray(g.xs) &&
    Array.isArray(g.ys) &&
    g.xs.length === g.ys.length &&
    g.xs.length <= GHOST_CONFIG.maxSamples &&
    g.xs.every((n) => Number.isFinite(n)) &&
    g.ys.every((n) => Number.isFinite(n))
  );
}
