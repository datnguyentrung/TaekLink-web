/**
 * IndexedDB chunked persistent media store (`taeklink-poomsae-chunks`).
 *
 * Used as the automatic fallback when OPFS FileSystemSyncAccessHandle is unavailable
 * (e.g. Safari Private Mode or older browsers). Keeps a single open IDBDatabase
 * connection per session to avoid open/close overhead on every 1s chunk write.
 */
import type { ChunkManifestEntry, MediaSessionManifest, PersistentMediaStore } from './media-store';

export const CHUNKS_DB_NAME = 'taeklink-poomsae-chunks';
export const CHUNKS_DB_VERSION = 1;
const STORE_CHUNKS = 'chunks';
const STORE_MANIFESTS = 'manifests';
const STORE_SESSIONS = 'sessions';
const INDEX_BY_SESSION = 'bySession';

interface StoredChunkRecord {
  sessionId: string;
  seq: number;
  offset: number;
  length: number;
  data: Uint8Array;
  createdAt: number;
}

interface StoredManifestRecord {
  sessionId: string;
  updatedAt: number;
  manifest: MediaSessionManifest;
}

interface StoredSessionRecord {
  sessionId: string;
  createdAt: number;
  updatedAt: number;
  totalBytes: number;
  chunkCount: number;
}

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

export function openChunksDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB is not available'));
      return;
    }
    const req = indexedDB.open(CHUNKS_DB_NAME, CHUNKS_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CHUNKS)) {
        const chunks = db.createObjectStore(STORE_CHUNKS, { keyPath: ['sessionId', 'seq'] });
        chunks.createIndex(INDEX_BY_SESSION, 'sessionId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_MANIFESTS)) {
        db.createObjectStore(STORE_MANIFESTS, { keyPath: 'sessionId' });
      }
      if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
        db.createObjectStore(STORE_SESSIONS, { keyPath: 'sessionId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open taeklink-poomsae-chunks DB'));
  });
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

async function toUint8Array(data: Uint8Array | ArrayBuffer | Blob): Promise<Uint8Array> {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  return new Uint8Array(await data.arrayBuffer());
}

/**
 * Pure helper to slice an arbitrary `[offset, offset + length)` byte range across ordered chunks.
 * Exported for unit testing.
 */
export function sliceOrderedChunks(
  chunks: ReadonlyArray<{ offset: number; length: number; data: Uint8Array }>,
  offset: number,
  length: number,
): Uint8Array {
  if (length <= 0 || chunks.length === 0) return new Uint8Array(0);
  const start = Math.max(0, offset);
  const end = start + length;
  const parts: Array<{ destOffset: number; slice: Uint8Array }> = [];
  let maxWritten = 0;

  for (const c of chunks) {
    const cStart = c.offset;
    const cEnd = c.offset + c.length;
    if (cEnd <= start) continue;
    if (cStart >= end) break;
    const readFrom = Math.max(0, start - cStart);
    const readTo = Math.min(c.length, end - cStart);
    if (readTo <= readFrom) continue;
    const destOffset = cStart + readFrom - start;
    const slice = c.data.subarray(readFrom, readTo);
    parts.push({ destOffset, slice });
    maxWritten = Math.max(maxWritten, destOffset + slice.byteLength);
  }

  const out = new Uint8Array(maxWritten);
  for (const p of parts) {
    out.set(p.slice, p.destOffset);
  }
  return out;
}

export class IdbChunkedStore implements PersistentMediaStore {
  readonly sessionId: string;
  readonly backend = 'indexeddb' as const;

  private db: IDBDatabase | null = null;
  private totalBytes = 0;
  private nextSeq = 0;
  private initialized = false;
  private closed = false;

  constructor(sessionId: string) {
    this.sessionId = sessionId;
  }

  static async open(sessionId: string): Promise<IdbChunkedStore> {
    const store = new IdbChunkedStore(sessionId);
    await store.ensureDb();
    return store;
  }

  private async ensureDb(): Promise<IDBDatabase> {
    if (this.closed) throw new Error(`IdbChunkedStore(${this.sessionId}) is already closed`);
    if (this.db && this.initialized) return this.db;
    if (!this.db) {
      this.db = await openChunksDb();
    }
    if (!this.initialized) {
      const tx = this.db.transaction(STORE_SESSIONS, 'readwrite');
      const sessions = tx.objectStore(STORE_SESSIONS);
      const existing = await reqToPromise<StoredSessionRecord | undefined>(sessions.get(this.sessionId));
      if (existing) {
        this.totalBytes = existing.totalBytes;
        this.nextSeq = existing.chunkCount;
      } else {
        const now = Date.now();
        sessions.put({
          sessionId: this.sessionId,
          createdAt: now,
          updatedAt: now,
          totalBytes: 0,
          chunkCount: 0,
        } satisfies StoredSessionRecord);
      }
      await txDone(tx);
      this.initialized = true;
    }
    return this.db;
  }

  async appendChunk(
    data: Uint8Array | ArrayBuffer | Blob,
    _meta?: Partial<Omit<ChunkManifestEntry, 'offset' | 'length'>>,
  ): Promise<{ offset: number; length: number }> {
    void _meta;
    const db = await this.ensureDb();
    const bytes = await toUint8Array(data);
    const offset = this.totalBytes;
    const length = bytes.byteLength;
    const seq = this.nextSeq;
    const now = Date.now();

    const tx = db.transaction([STORE_CHUNKS, STORE_SESSIONS], 'readwrite');
    tx.objectStore(STORE_CHUNKS).put({
      sessionId: this.sessionId,
      seq,
      offset,
      length,
      data: bytes,
      createdAt: now,
    } satisfies StoredChunkRecord);

    const sessionsStore = tx.objectStore(STORE_SESSIONS);
    const existing = await reqToPromise<StoredSessionRecord | undefined>(sessionsStore.get(this.sessionId));
    sessionsStore.put({
      sessionId: this.sessionId,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      totalBytes: offset + length,
      chunkCount: seq + 1,
    } satisfies StoredSessionRecord);

    await txDone(tx);
    this.totalBytes = offset + length;
    this.nextSeq = seq + 1;
    return { offset, length };
  }

  async flush(): Promise<void> {
    // Each IndexedDB transaction commits durably on completion.
  }

  private async loadAllChunkRecords(): Promise<StoredChunkRecord[]> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_CHUNKS, 'readonly');
    const idx = tx.objectStore(STORE_CHUNKS).index(INDEX_BY_SESSION);
    const records = await reqToPromise<StoredChunkRecord[]>(idx.getAll(IDBKeyRange.only(this.sessionId)));
    await txDone(tx);
    records.sort((a, b) => a.seq - b.seq);
    return records;
  }

  async readRange(offset: number, length: number): Promise<Uint8Array> {
    if (length <= 0) return new Uint8Array(0);
    const records = await this.loadAllChunkRecords();
    return sliceOrderedChunks(records, offset, length);
  }

  async readAll(): Promise<Uint8Array> {
    const records = await this.loadAllChunkRecords();
    const total = records.reduce((acc, r) => acc + r.length, 0);
    const out = new Uint8Array(total);
    let pos = 0;
    for (const r of records) {
      out.set(r.data, pos);
      pos += r.length;
    }
    return out;
  }

  async readAsBlob(mimeType = 'application/octet-stream'): Promise<Blob> {
    const records = await this.loadAllChunkRecords();
    const parts: BlobPart[] = records.map((r) => {
      const copy = new Uint8Array(r.data.byteLength);
      copy.set(r.data);
      return copy.buffer;
    });
    return new Blob(parts, { type: mimeType });
  }

  async writeManifest(manifest: MediaSessionManifest): Promise<void> {
    const db = await this.ensureDb();
    const now = Date.now();
    const tx = db.transaction([STORE_MANIFESTS, STORE_SESSIONS], 'readwrite');
    tx.objectStore(STORE_MANIFESTS).put({
      sessionId: this.sessionId,
      updatedAt: now,
      manifest: { ...manifest, updatedAt: now },
    } satisfies StoredManifestRecord);

    const sessionsStore = tx.objectStore(STORE_SESSIONS);
    const existing = await reqToPromise<StoredSessionRecord | undefined>(sessionsStore.get(this.sessionId));
    sessionsStore.put({
      sessionId: this.sessionId,
      createdAt: existing?.createdAt ?? manifest.createdAt ?? now,
      updatedAt: now,
      totalBytes: existing?.totalBytes ?? this.totalBytes,
      chunkCount: existing?.chunkCount ?? this.nextSeq,
    } satisfies StoredSessionRecord);

    await txDone(tx);
  }

  async readManifest(): Promise<MediaSessionManifest | null> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_MANIFESTS, 'readonly');
    const rec = await reqToPromise<StoredManifestRecord | undefined>(tx.objectStore(STORE_MANIFESTS).get(this.sessionId));
    await txDone(tx);
    return rec?.manifest ?? null;
  }

  async getSize(): Promise<number> {
    await this.ensureDb();
    return this.totalBytes;
  }

  async deleteSession(): Promise<void> {
    const db = await this.ensureDb();
    await deleteSessionFromDb(db, this.sessionId);
    this.totalBytes = 0;
    this.nextSeq = 0;
    this.initialized = false;
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}

async function deleteSessionFromDb(db: IDBDatabase, sessionId: string): Promise<void> {
  const tx = db.transaction([STORE_CHUNKS, STORE_MANIFESTS, STORE_SESSIONS], 'readwrite');
  const idx = tx.objectStore(STORE_CHUNKS).index(INDEX_BY_SESSION);
  await new Promise<void>((resolve, reject) => {
    const cursorReq = idx.openCursor(IDBKeyRange.only(sessionId));
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      } else {
        resolve();
      }
    };
    cursorReq.onerror = () => reject(cursorReq.error ?? new Error('Cursor failed while deleting chunks'));
  });
  tx.objectStore(STORE_MANIFESTS).delete(sessionId);
  tx.objectStore(STORE_SESSIONS).delete(sessionId);
  await txDone(tx);
}

/** Deletes IndexedDB chunk sessions older than `maxAgeMs`. */
export async function cleanupOrphanIdbSessions(
  maxAgeMs: number,
  excludeSessionIds: string[] = [],
): Promise<{ deletedCount: number; deletedIds: string[] }> {
  if (!isIndexedDbAvailable()) return { deletedCount: 0, deletedIds: [] };
  const excluded = new Set(excludeSessionIds);
  const cutoff = Date.now() - Math.max(0, maxAgeMs);
  const db = await openChunksDb();
  const deletedIds: string[] = [];
  try {
    const tx = db.transaction(STORE_SESSIONS, 'readonly');
    const all = await reqToPromise<StoredSessionRecord[]>(tx.objectStore(STORE_SESSIONS).getAll());
    await txDone(tx);

    for (const s of all) {
      if (excluded.has(s.sessionId)) continue;
      if ((s.updatedAt || s.createdAt || 0) < cutoff) {
        await deleteSessionFromDb(db, s.sessionId);
        deletedIds.push(s.sessionId);
      }
    }
  } finally {
    db.close();
  }
  return { deletedCount: deletedIds.length, deletedIds };
}
