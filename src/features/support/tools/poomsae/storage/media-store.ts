/**
 * Deep-module Seam for persistent session media storage (PA7 Record-first pipeline).
 *
 * Automatically probes OPFS FileSystemSyncAccessHandle (via Dedicated Worker) and
 * falls back cleanly to IndexedDB chunked storage (`IdbChunkedStore`), or an
 * in-memory store in Node/Vitest environments where neither browser API exists.
 */
import { cleanupOrphanIdbSessions, IdbChunkedStore, isIndexedDbAvailable, sliceOrderedChunks } from './idb-chunks';
import type { OpfsWorkerRequest, OpfsWorkerResponse } from './opfs.worker';

export type MediaStorageBackend = 'opfs' | 'indexeddb' | 'memory';
export type MediaStoragePreference = 'auto' | 'opfs' | 'indexeddb';

export interface ChunkManifestEntry {
  /** 0-based sequential chunk/frame index. */
  seq: number;
  /** Presentation timestamp in microseconds. */
  ptsUs: number;
  /** Optional frame/chunk duration in microseconds. */
  durationUs?: number;
  /** True if this chunk begins with a random-access keyframe (IDR). */
  keyFrame: boolean;
  /** Byte offset inside the session media stream. */
  offset: number;
  /** Byte length of this chunk. */
  length: number;
}

export interface MediaSessionManifest {
  sessionId: string;
  createdAt: number;
  updatedAt: number;
  mimeType: string;
  codec?: string;
  width?: number;
  height?: number;
  /** 'webcodecs-chunks' for raw EncodedVideoChunk stream; 'container-chunks' for MediaRecorder chunks. */
  format: 'webcodecs-chunks' | 'container-chunks';
  /** Base64-encoded AVCC/description buffer for VideoDecoder.configure() when applicable. */
  decoderDescriptionBase64?: string;
  totalBytes: number;
  chunkCount: number;
  entries: ChunkManifestEntry[];
  meta?: Record<string, unknown>;
}

export interface StorageQuotaEstimate {
  supported: boolean;
  usageBytes: number;
  quotaBytes: number;
  availableBytes: number;
  usageRatio: number;
}

export interface PersistentMediaStore {
  readonly sessionId: string;
  readonly backend: MediaStorageBackend;
  appendChunk(
    data: Uint8Array | ArrayBuffer | Blob,
    meta?: Partial<Omit<ChunkManifestEntry, 'offset' | 'length'>>,
  ): Promise<{ offset: number; length: number }>;
  flush(): Promise<void>;
  readRange(offset: number, length: number): Promise<Uint8Array>;
  readAll(): Promise<Uint8Array>;
  readAsBlob(mimeType?: string): Promise<Blob>;
  writeManifest(manifest: MediaSessionManifest): Promise<void>;
  readManifest(): Promise<MediaSessionManifest | null>;
  getSize(): Promise<number>;
  deleteSession(): Promise<void>;
  close(): Promise<void>;
}

const DEFAULT_ORPHAN_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** Shared OPFS worker client with request/response multiplexing. */
class OpfsWorkerClient {
  private readonly worker: Worker;
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (res: OpfsWorkerResponse) => void; reject: (err: Error) => void }
  >();
  private terminated = false;

  constructor() {
    this.worker = new Worker(new URL('./opfs.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (ev: MessageEvent<OpfsWorkerResponse>) => {
      const msg = ev.data;
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.ok) p.resolve(msg);
      else p.reject(new Error(msg.error));
    };
    this.worker.onerror = (ev) => {
      const err = new Error(ev.message || 'OPFS storage worker error');
      for (const p of this.pending.values()) p.reject(err);
      this.pending.clear();
    };
  }

  request<T extends OpfsWorkerRequest['type']>(
    payload: Omit<Extract<OpfsWorkerRequest, { type: T }>, 'id'> & { type: T },
    transfer?: Transferable[],
  ): Promise<Extract<OpfsWorkerResponse, { ok: true; type: T }>> {
    if (this.terminated) return Promise.reject(new Error('OPFS worker has been terminated'));
    const id = this.nextId++;
    const req = { ...payload, id } as OpfsWorkerRequest;
    return new Promise((resolve, reject) => {
      this.pending.set(id, {
        resolve: (res) => resolve(res as Extract<OpfsWorkerResponse, { ok: true; type: T }>),
        reject,
      });
      if (transfer && transfer.length > 0) this.worker.postMessage(req, transfer);
      else this.worker.postMessage(req);
    });
  }

  terminate(): void {
    this.terminated = true;
    const err = new Error('OPFS worker terminated');
    for (const p of this.pending.values()) p.reject(err);
    this.pending.clear();
    this.worker.terminate();
  }
}

let sharedOpfsClient: OpfsWorkerClient | null = null;
let opfsProbeCache: Promise<boolean> | null = null;

function canSpawnOpfsWorker(): boolean {
  return (
    typeof Worker !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.storage !== 'undefined' &&
    typeof navigator.storage.getDirectory === 'function'
  );
}

function getSharedOpfsClient(): OpfsWorkerClient {
  if (!sharedOpfsClient) {
    sharedOpfsClient = new OpfsWorkerClient();
  }
  return sharedOpfsClient;
}

export function probeOpfsWorkerSupport(): Promise<boolean> {
  if (opfsProbeCache) return opfsProbeCache;
  opfsProbeCache = (async () => {
    if (!canSpawnOpfsWorker()) return false;
    try {
      const client = getSharedOpfsClient();
      const res = await client.request({ type: 'probe' });
      return res.supported;
    } catch {
      return false;
    }
  })();
  return opfsProbeCache;
}

async function toTransferableBuffer(data: Uint8Array | ArrayBuffer | Blob): Promise<ArrayBuffer> {
  if (data instanceof ArrayBuffer) return data.slice(0);
  if (data instanceof Uint8Array) {
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    return copy.buffer;
  }
  return data.arrayBuffer();
}

export class OpfsMediaStore implements PersistentMediaStore {
  readonly sessionId: string;
  readonly backend = 'opfs' as const;
  private readonly client: OpfsWorkerClient;

  constructor(sessionId: string, client: OpfsWorkerClient) {
    this.sessionId = sessionId;
    this.client = client;
  }

  static async open(sessionId: string): Promise<OpfsMediaStore> {
    const client = getSharedOpfsClient();
    await client.request({ type: 'open', sessionId });
    return new OpfsMediaStore(sessionId, client);
  }

  async appendChunk(
    data: Uint8Array | ArrayBuffer | Blob,
    _meta?: Partial<Omit<ChunkManifestEntry, 'offset' | 'length'>>,
  ): Promise<{ offset: number; length: number }> {
    void _meta;
    const buf = await toTransferableBuffer(data);
    const res = await this.client.request({ type: 'append', sessionId: this.sessionId, data: buf }, [buf]);
    return { offset: res.offset, length: res.length };
  }

  async flush(): Promise<void> {
    await this.client.request({ type: 'flush', sessionId: this.sessionId });
  }

  async readRange(offset: number, length: number): Promise<Uint8Array> {
    const res = await this.client.request({ type: 'readRange', sessionId: this.sessionId, offset, length });
    return new Uint8Array(res.data);
  }

  async readAll(): Promise<Uint8Array> {
    const res = await this.client.request({ type: 'readAll', sessionId: this.sessionId });
    return new Uint8Array(res.data);
  }

  async readAsBlob(mimeType = 'application/octet-stream'): Promise<Blob> {
    const res = await this.client.request({ type: 'readAll', sessionId: this.sessionId });
    return new Blob([res.data], { type: mimeType });
  }

  async writeManifest(manifest: MediaSessionManifest): Promise<void> {
    await this.client.request({
      type: 'writeManifest',
      sessionId: this.sessionId,
      manifestJson: JSON.stringify(manifest),
    });
  }

  async readManifest(): Promise<MediaSessionManifest | null> {
    const res = await this.client.request({ type: 'readManifest', sessionId: this.sessionId });
    if (!res.manifestJson) return null;
    return JSON.parse(res.manifestJson) as MediaSessionManifest;
  }

  async getSize(): Promise<number> {
    const res = await this.client.request({ type: 'getSize', sessionId: this.sessionId });
    return res.size;
  }

  async deleteSession(): Promise<void> {
    await this.client.request({ type: 'deleteSession', sessionId: this.sessionId });
  }

  async close(): Promise<void> {
    await this.client.request({ type: 'close', sessionId: this.sessionId });
  }
}

/**
 * In-memory implementation of PersistentMediaStore.
 * Used automatically in Node/Vitest environments where neither OPFS nor IndexedDB exists.
 */
interface InMemorySessionData {
  createdAt: number;
  updatedAt: number;
  chunks: Array<{ offset: number; length: number; data: Uint8Array }>;
  totalBytes: number;
  manifest: MediaSessionManifest | null;
}

const memoryRegistry = new Map<string, InMemorySessionData>();

export class InMemoryMediaStore implements PersistentMediaStore {
  readonly sessionId: string;
  readonly backend = 'memory' as const;

  constructor(sessionId: string) {
    this.sessionId = sessionId;
    if (!memoryRegistry.has(sessionId)) {
      const now = Date.now();
      memoryRegistry.set(sessionId, {
        createdAt: now,
        updatedAt: now,
        chunks: [],
        totalBytes: 0,
        manifest: null,
      });
    }
  }

  private getBucket(): InMemorySessionData {
    let bucket = memoryRegistry.get(this.sessionId);
    if (!bucket) {
      const now = Date.now();
      bucket = { createdAt: now, updatedAt: now, chunks: [], totalBytes: 0, manifest: null };
      memoryRegistry.set(this.sessionId, bucket);
    }
    return bucket;
  }

  async appendChunk(
    data: Uint8Array | ArrayBuffer | Blob,
    _meta?: Partial<Omit<ChunkManifestEntry, 'offset' | 'length'>>,
  ): Promise<{ offset: number; length: number }> {
    void _meta;
    const bucket = this.getBucket();
    let bytes: Uint8Array;
    if (data instanceof Uint8Array) bytes = data.slice();
    else if (data instanceof ArrayBuffer) bytes = new Uint8Array(data.slice(0));
    else bytes = new Uint8Array(await data.arrayBuffer());

    const offset = bucket.totalBytes;
    const length = bytes.byteLength;
    bucket.chunks.push({ offset, length, data: bytes });
    bucket.totalBytes += length;
    bucket.updatedAt = Date.now();
    return { offset, length };
  }

  async flush(): Promise<void> {
    // No-op in memory
  }

  async readRange(offset: number, length: number): Promise<Uint8Array> {
    const bucket = this.getBucket();
    return sliceOrderedChunks(bucket.chunks, offset, length);
  }

  async readAll(): Promise<Uint8Array> {
    const bucket = this.getBucket();
    const out = new Uint8Array(bucket.totalBytes);
    let pos = 0;
    for (const c of bucket.chunks) {
      out.set(c.data, pos);
      pos += c.length;
    }
    return out;
  }

  async readAsBlob(mimeType = 'application/octet-stream'): Promise<Blob> {
    const all = await this.readAll();
    const copy = new Uint8Array(all.byteLength);
    copy.set(all);
    return new Blob([copy.buffer], { type: mimeType });
  }

  async writeManifest(manifest: MediaSessionManifest): Promise<void> {
    const bucket = this.getBucket();
    const now = Date.now();
    bucket.manifest = { ...manifest, updatedAt: now };
    bucket.updatedAt = now;
  }

  async readManifest(): Promise<MediaSessionManifest | null> {
    const bucket = memoryRegistry.get(this.sessionId);
    return bucket?.manifest ?? null;
  }

  async getSize(): Promise<number> {
    return memoryRegistry.get(this.sessionId)?.totalBytes ?? 0;
  }

  async deleteSession(): Promise<void> {
    memoryRegistry.delete(this.sessionId);
  }

  async close(): Promise<void> {
    // Keep data in registry until deleteSession() so callers can reopen or clean up
  }
}

/**
 * Factory creating the best available PersistentMediaStore for `sessionId`.
 * Order for 'auto': OPFS Worker -> IndexedDB Chunked Store -> InMemoryMediaStore (Node/Vitest).
 */
export async function createMediaStore(
  sessionId: string,
  pref: MediaStoragePreference = 'auto',
): Promise<PersistentMediaStore> {
  if (pref === 'auto' || pref === 'opfs') {
    const opfsSupported = await probeOpfsWorkerSupport();
    if (opfsSupported) {
      try {
        return await OpfsMediaStore.open(sessionId);
      } catch {
        // Fall through to IndexedDB / memory fallback
      }
    }
  }

  if (isIndexedDbAvailable()) {
    try {
      return await IdbChunkedStore.open(sessionId);
    } catch {
      // Fall through to memory fallback
    }
  }

  return new InMemoryMediaStore(sessionId);
}

/** Estimates browser storage usage and remaining quota. */
export async function estimateStorageQuota(): Promise<StorageQuotaEstimate> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.estimate !== 'function'
  ) {
    return {
      supported: false,
      usageBytes: 0,
      quotaBytes: 0,
      availableBytes: 0,
      usageRatio: 0,
    };
  }

  try {
    const est = await navigator.storage.estimate();
    const usageBytes = est.usage ?? 0;
    const quotaBytes = est.quota ?? 0;
    const availableBytes = Math.max(0, quotaBytes - usageBytes);
    const usageRatio = quotaBytes > 0 ? Math.min(1, usageBytes / quotaBytes) : 0;
    return {
      supported: true,
      usageBytes,
      quotaBytes,
      availableBytes,
      usageRatio,
    };
  } catch {
    return {
      supported: false,
      usageBytes: 0,
      quotaBytes: 0,
      availableBytes: 0,
      usageRatio: 0,
    };
  }
}

/** Removes orphaned session data older than `maxAgeMs` across active storage backends. */
export async function cleanupOrphanSessions(
  maxAgeMs = DEFAULT_ORPHAN_MAX_AGE_MS,
  excludeSessionIds: string[] = [],
): Promise<{ deletedCount: number; backends: MediaStorageBackend[] }> {
  let deletedCount = 0;
  const backends: MediaStorageBackend[] = [];

  if (await probeOpfsWorkerSupport()) {
    try {
      const client = getSharedOpfsClient();
      const res = await client.request({ type: 'cleanupOrphans', maxAgeMs, excludeSessionIds });
      deletedCount += res.deletedCount;
      backends.push('opfs');
    } catch {
      // Ignore OPFS cleanup failure
    }
  }

  if (isIndexedDbAvailable()) {
    try {
      const res = await cleanupOrphanIdbSessions(maxAgeMs, excludeSessionIds);
      deletedCount += res.deletedCount;
      backends.push('indexeddb');
    } catch {
      // Ignore IDB cleanup failure
    }
  }

  // Also clean in-memory registry entries (useful in tests & memory fallback)
  const excluded = new Set(excludeSessionIds);
  const cutoff = Date.now() - Math.max(0, maxAgeMs);
  let memoryDeleted = 0;
  for (const [id, data] of memoryRegistry.entries()) {
    if (excluded.has(id)) continue;
    if (data.updatedAt < cutoff) {
      memoryRegistry.delete(id);
      memoryDeleted += 1;
    }
  }
  if (memoryDeleted > 0 || backends.length === 0) {
    deletedCount += memoryDeleted;
    backends.push('memory');
  }

  return { deletedCount, backends };
}

/** Test-only helper to backdate an in-memory session timestamp for orphan cleanup tests. */
export function _setMemorySessionTimestampForTest(sessionId: string, updatedAt: number): void {
  const bucket = memoryRegistry.get(sessionId);
  if (bucket) bucket.updatedAt = updatedAt;
}
