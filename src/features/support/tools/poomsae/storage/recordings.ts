import type { ScoreReport } from '../core/scoring';
import type { SkeletonTrack } from '../pipeline/session';
import { STORE_RECORDINGS, runTx } from './db';

/** A scored performance (camera or uploaded video) kept on this device so it can be replayed with its skeleton. */
export interface StoredRecording {
  id: string;
  createdAt: number;
  mime: string;
  video: Blob;
  report: ScoreReport;
  track: SkeletonTrack;
  bytes: number;
}

/** Videos are large: only the newest few are kept. */
export const MAX_RECORDINGS = 5;

export async function saveRecording(rec: Omit<StoredRecording, 'bytes' | 'createdAt'>): Promise<void> {
  const full: StoredRecording = { ...rec, createdAt: Date.now(), bytes: rec.video.size };
  await runTx(STORE_RECORDINGS, 'readwrite', (s) => s.put(full));
  const all = await runTx<StoredRecording[]>(STORE_RECORDINGS, 'readonly', (s) => s.getAll());
  const stale = all.sort((a, b) => b.createdAt - a.createdAt).slice(MAX_RECORDINGS);
  for (const old of stale) await runTx(STORE_RECORDINGS, 'readwrite', (s) => s.delete(old.id));
}

export async function loadRecording(id: string): Promise<StoredRecording | null> {
  return (await runTx<StoredRecording | undefined>(STORE_RECORDINGS, 'readonly', (s) => s.get(id))) ?? null;
}

export async function listRecordingIds(): Promise<Set<string>> {
  const keys = await runTx<IDBValidKey[]>(STORE_RECORDINGS, 'readonly', (s) => s.getAllKeys());
  return new Set(keys.map(String));
}

export async function clearRecordings(): Promise<void> {
  await runTx(STORE_RECORDINGS, 'readwrite', (s) => s.clear());
}
