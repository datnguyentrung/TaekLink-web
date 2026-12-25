import type { PoseSample } from '../core/scoring';
import type { FrameManifestJSON } from '../pipeline/reconciler';

export const CHECKPOINT_DB_NAME = 'taeklink-poomsae-checkpoints';
export const CHECKPOINT_DB_VERSION = 1;
export const CHECKPOINT_STORE_NAME = 'checkpoints';
export const DEFAULT_CHECKPOINT_THROTTLE_MS = 5_000;

export interface CheckpointState {
  sessionId: string;
  lastProcessedSeq: number;
  partialSamples: PoseSample[];
  manifestJson: FrameManifestJSON | string;
  savedAt: number;
}

export interface CheckpointManagerOptions {
  /** Minimum interval between persisted checkpoints per session (default 5000ms). */
  throttleMs?: number;
  /** Clock provider for deterministic testing. */
  now?: () => number;
  /** Optional shared in-memory store (useful for crash/resume tests in Node/Vitest). */
  memoryStore?: Map<string, CheckpointState>;
}

/**
 * Persists incremental post-recording analysis progress so sessions can recover after
 * Worker crashes or unexpected page reloads.
 *
 * Uses IndexedDB (`taeklink-poomsae-checkpoints`) in browsers and falls back gracefully
 * to an in-memory store in Node/Vitest or restricted storage environments.
 */
export class CheckpointManager {
  private readonly throttleMs: number;
  private readonly now: () => number;
  private readonly memoryFallback: Map<string, CheckpointState>;
  private readonly lastSavedAt = new Map<string, number>();
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  constructor(options: CheckpointManagerOptions = {}) {
    this.throttleMs = options.throttleMs ?? DEFAULT_CHECKPOINT_THROTTLE_MS;
    this.now = options.now ?? (() => Date.now());
    this.memoryFallback = options.memoryStore ?? new Map<string, CheckpointState>();
  }

  private openDb(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') {
      return Promise.resolve(null);
    }
    if (!this.dbPromise) {
      this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
        try {
          const req = indexedDB.open(CHECKPOINT_DB_NAME, CHECKPOINT_DB_VERSION);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(CHECKPOINT_STORE_NAME)) {
              db.createObjectStore(CHECKPOINT_STORE_NAME, { keyPath: 'sessionId' });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }
    return this.dbPromise;
  }

  /**
   * Save a checkpoint snapshot, throttled to at most once every `throttleMs` (default 5s)
   * per `sessionId` unless `opts.force` is true.
   * Returns `true` if persisted, `false` if throttled.
   */
  async save(
    state: Omit<CheckpointState, 'savedAt'> & { savedAt?: number },
    opts: { force?: boolean } = {},
  ): Promise<boolean> {
    const currentTime = state.savedAt ?? this.now();
    const prevSaved = this.lastSavedAt.get(state.sessionId);
    if (!opts.force && prevSaved !== undefined && currentTime - prevSaved < this.throttleMs) {
      return false;
    }

    const record: CheckpointState = {
      sessionId: state.sessionId,
      lastProcessedSeq: state.lastProcessedSeq,
      partialSamples: state.partialSamples.map((s) => ({
        ...s,
        world: [...s.world],
        ...(s.image ? { image: [...s.image] } : {}),
        ...(s.camera ? { camera: [...s.camera] as [number, number, number] } : {}),
      })),
      manifestJson:
        typeof state.manifestJson === 'string'
          ? state.manifestJson
          : JSON.parse(JSON.stringify(state.manifestJson)),
      savedAt: currentTime,
    };

    const db = await this.openDb();
    if (db) {
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(CHECKPOINT_STORE_NAME, 'readwrite');
          tx.objectStore(CHECKPOINT_STORE_NAME).put(record);
          tx.oncomplete = () => resolve();
          tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Checkpoint save failed'));
        });
        this.lastSavedAt.set(state.sessionId, currentTime);
        return true;
      } catch {
        // Fall back to in-memory store without disrupting analysis
      }
    }

    this.memoryFallback.set(state.sessionId, record);
    this.lastSavedAt.set(state.sessionId, currentTime);
    return true;
  }

  /** Load the latest persisted checkpoint for `sessionId`, or `null` if none exists. */
  async load(sessionId: string): Promise<CheckpointState | null> {
    const db = await this.openDb();
    if (db) {
      try {
        const result = await new Promise<CheckpointState | undefined>((resolve, reject) => {
          const tx = db.transaction(CHECKPOINT_STORE_NAME, 'readonly');
          const req = tx.objectStore(CHECKPOINT_STORE_NAME).get(sessionId);
          req.onsuccess = () => resolve(req.result as CheckpointState | undefined);
          req.onerror = () => reject(req.error ?? new Error('Checkpoint load failed'));
        });
        if (result) return result;
      } catch {
        // Fall through to in-memory fallback
      }
    }
    return this.memoryFallback.get(sessionId) ?? null;
  }

  /** Remove the checkpoint for `sessionId` once analysis completes or is cancelled. */
  async clear(sessionId: string): Promise<void> {
    this.lastSavedAt.delete(sessionId);
    this.memoryFallback.delete(sessionId);
    const db = await this.openDb();
    if (db) {
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(CHECKPOINT_STORE_NAME, 'readwrite');
          tx.objectStore(CHECKPOINT_STORE_NAME).delete(sessionId);
          tx.oncomplete = () => resolve();
          tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Checkpoint clear failed'));
        });
      } catch {
        // Best-effort cleanup
      }
    }
  }

  /** List all pending checkpoints ordered by `savedAt` descending (most recent first). */
  async listPending(): Promise<CheckpointState[]> {
    const db = await this.openDb();
    if (db) {
      try {
        const rows = await new Promise<CheckpointState[]>((resolve, reject) => {
          const tx = db.transaction(CHECKPOINT_STORE_NAME, 'readonly');
          const req = tx.objectStore(CHECKPOINT_STORE_NAME).getAll();
          req.onsuccess = () => resolve((req.result as CheckpointState[]) ?? []);
          req.onerror = () => reject(req.error ?? new Error('Checkpoint list failed'));
        });
        return rows.sort((a, b) => b.savedAt - a.savedAt);
      } catch {
        // Fall through to in-memory fallback
      }
    }
    return Array.from(this.memoryFallback.values()).sort((a, b) => b.savedAt - a.savedAt);
  }
}
