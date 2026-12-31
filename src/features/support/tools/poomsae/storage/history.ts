import type { ScoreReport } from '../core/scoring';
import type { Decisions } from '../core/review';
import type { SessionMode } from '../pipeline/session';
import { STORE_RESULTS, runTx } from './db';

/** Small result record. The video of a run, when kept, lives in the separate `recordings` store. */
export interface HistoryEntry {
  id: string;
  createdAt: number;
  mode: SessionMode;
  label: string;
  total: number;
  accuracy: number;
  speedPower: number;
  rhythmTempo: number;
  energy: number;
  techniqueCount: number;
  durationSec: number;
  reliable: boolean;
  topFaults: string[];
  /** Frames lost during capture/processing (0 = intact). */
  lostFrames: number;
  /** Name of the rule set it was scored with; absent in older entries. */
  ruleSet?: string;
  /** Decisions taken on the faults; the scores above already include them. */
  review?: Decisions;
  /** Steps of the form that could be read; absent when not graded with the model. */
  coverage?: { read: number; total: number };
}

const MAX_ENTRIES = 50;
const tx = <T,>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) => runTx(STORE_RESULTS, mode, run);

export function entryFromReport(
  report: ScoreReport,
  meta: { mode: SessionMode; label: string; lostFrames: number },
): HistoryEntry {
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
    mode: meta.mode,
    label: meta.label,
    total: report.total,
    accuracy: report.accuracy,
    speedPower: report.presentation.speedPower,
    rhythmTempo: report.presentation.rhythmTempo,
    energy: report.presentation.energy,
    techniqueCount: report.techniqueCount,
    durationSec: report.durationSec,
    reliable: report.reliable,
    topFaults: report.topFaults.map((f) => f.text),
    lostFrames: meta.lostFrames,
    ruleSet: report.detail?.ruleSet,
    coverage: report.detail?.formCoverage,
  };
}

/** The entry after a decision: same record, new score. `reviewed` is the report with the decisions applied. */
export const withReview = (entry: HistoryEntry, reviewed: ScoreReport, review: Decisions): HistoryEntry => ({
  ...entry,
  total: reviewed.total,
  accuracy: reviewed.accuracy,
  topFaults: reviewed.topFaults.map((f) => f.text),
  review,
});

export async function listHistory(): Promise<HistoryEntry[]> {
  const all = await tx<HistoryEntry[]>('readonly', (s) => s.getAll());
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveHistory(entry: HistoryEntry): Promise<void> {
  await tx('readwrite', (s) => s.put(entry));
  const all = await listHistory();
  for (const old of all.slice(MAX_ENTRIES)) await tx('readwrite', (s) => s.delete(old.id));
}

export async function clearHistory(): Promise<void> {
  await tx('readwrite', (s) => s.clear());
}
