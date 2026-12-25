/**
 * Dedicated Worker implementing persistent session storage over OPFS FileSystemSyncAccessHandle.
 *
 * Layout inside navigator.storage.getDirectory():
 *   taeklink-poomsae-sessions/<sessionId>/media.bin
 *   taeklink-poomsae-sessions/<sessionId>/manifest.json
 *
 * Uses FileSystemSyncAccessHandle exclusively (no createWritable) so it works consistently
 * across Chromium 102+, Firefox 111+, and Safari 16.4+.
 */

export type OpfsWorkerRequest =
  | { id: number; type: 'probe' }
  | { id: number; type: 'open'; sessionId: string }
  | { id: number; type: 'append'; sessionId: string; data: ArrayBuffer }
  | { id: number; type: 'flush'; sessionId: string }
  | { id: number; type: 'readRange'; sessionId: string; offset: number; length: number }
  | { id: number; type: 'readAll'; sessionId: string }
  | { id: number; type: 'getSize'; sessionId: string }
  | { id: number; type: 'writeManifest'; sessionId: string; manifestJson: string }
  | { id: number; type: 'readManifest'; sessionId: string }
  | { id: number; type: 'deleteSession'; sessionId: string }
  | { id: number; type: 'close'; sessionId: string }
  | { id: number; type: 'cleanupOrphans'; maxAgeMs: number; excludeSessionIds?: string[] };

export type OpfsWorkerResponse =
  | { id: number; ok: true; type: 'probe'; supported: boolean }
  | { id: number; ok: true; type: 'open'; size: number }
  | { id: number; ok: true; type: 'append'; offset: number; length: number }
  | { id: number; ok: true; type: 'flush' }
  | { id: number; ok: true; type: 'readRange'; data: ArrayBuffer }
  | { id: number; ok: true; type: 'readAll'; data: ArrayBuffer }
  | { id: number; ok: true; type: 'getSize'; size: number }
  | { id: number; ok: true; type: 'writeManifest' }
  | { id: number; ok: true; type: 'readManifest'; manifestJson: string | null }
  | { id: number; ok: true; type: 'deleteSession' }
  | { id: number; ok: true; type: 'close' }
  | { id: number; ok: true; type: 'cleanupOrphans'; deletedCount: number; deletedIds: string[] }
  | { id: number; ok: false; error: string };

interface SyncAccessHandleLike {
  getSize(): number;
  truncate(newSize: number): void;
  flush(): void;
  close(): void;
  read(buffer: ArrayBufferView, options?: { at?: number }): number;
  write(buffer: ArrayBufferView, options?: { at?: number }): number;
}

interface OpfsFileHandleLike {
  createSyncAccessHandle(): Promise<SyncAccessHandleLike>;
  getFile(): Promise<File>;
}

interface OpfsDirHandleLike {
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<OpfsDirHandleLike>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<OpfsFileHandleLike>;
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>;
  entries?(): AsyncIterableIterator<[string, { kind: 'file' | 'directory'; name: string }]>;
}

interface OpenSession {
  dir: OpfsDirHandleLike;
  mediaHandle: SyncAccessHandleLike;
  writeOffset: number;
}

const ROOT_DIR_NAME = 'taeklink-poomsae-sessions';
const MEDIA_FILE_NAME = 'media.bin';
const MANIFEST_FILE_NAME = 'manifest.json';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const sessions = new Map<string, OpenSession>();

const workerCtx = self as unknown as {
  onmessage: ((ev: MessageEvent<OpfsWorkerRequest>) => void) | null;
  postMessage: (message: OpfsWorkerResponse, transfer?: Transferable[]) => void;
};

function sanitizeSessionId(sessionId: string): string {
  const cleaned = sessionId.replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new Error(`Invalid sessionId: ${sessionId}`);
  }
  return cleaned;
}

async function getSessionsRoot(create = true): Promise<OpfsDirHandleLike> {
  if (typeof navigator === 'undefined' || !navigator.storage || typeof navigator.storage.getDirectory !== 'function') {
    throw new Error('OPFS is not supported in this worker environment');
  }
  const root = (await navigator.storage.getDirectory()) as unknown as OpfsDirHandleLike;
  return root.getDirectoryHandle(ROOT_DIR_NAME, { create });
}

async function probeOpfsSupport(): Promise<boolean> {
  try {
    const root = await getSessionsRoot(true);
    const probeFile = await root.getFileHandle('.probe', { create: true });
    if (typeof probeFile.createSyncAccessHandle !== 'function') return false;
    const handle = await probeFile.createSyncAccessHandle();
    handle.close();
    try {
      await root.removeEntry('.probe');
    } catch {
      // Ignore cleanup error for probe file
    }
    return true;
  } catch {
    return false;
  }
}

async function ensureOpen(sessionId: string): Promise<OpenSession> {
  const safeId = sanitizeSessionId(sessionId);
  const existing = sessions.get(safeId);
  if (existing) return existing;

  const root = await getSessionsRoot(true);
  const dir = await root.getDirectoryHandle(safeId, { create: true });
  const fileHandle = await dir.getFileHandle(MEDIA_FILE_NAME, { create: true });
  const mediaHandle = await fileHandle.createSyncAccessHandle();
  const writeOffset = mediaHandle.getSize();
  const session: OpenSession = { dir, mediaHandle, writeOffset };
  sessions.set(safeId, session);
  return session;
}

function closeSessionHandle(sessionId: string): void {
  const safeId = sanitizeSessionId(sessionId);
  const existing = sessions.get(safeId);
  if (!existing) return;
  try {
    existing.mediaHandle.flush();
  } catch {
    // Ignore flush error on close
  }
  try {
    existing.mediaHandle.close();
  } catch {
    // Ignore close error
  }
  sessions.delete(safeId);
}

async function writeTextFile(dir: OpfsDirHandleLike, fileName: string, content: string): Promise<void> {
  const fileHandle = await dir.getFileHandle(fileName, { create: true });
  const handle = await fileHandle.createSyncAccessHandle();
  try {
    const bytes = encoder.encode(content);
    handle.truncate(0);
    if (bytes.byteLength > 0) {
      handle.write(bytes, { at: 0 });
    }
    handle.flush();
  } finally {
    handle.close();
  }
}

async function readTextFile(dir: OpfsDirHandleLike, fileName: string): Promise<string | null> {
  try {
    const fileHandle = await dir.getFileHandle(fileName, { create: false });
    const handle = await fileHandle.createSyncAccessHandle();
    try {
      const size = handle.getSize();
      if (size === 0) return '';
      const bytes = new Uint8Array(size);
      const readBytes = handle.read(bytes, { at: 0 });
      return decoder.decode(bytes.subarray(0, readBytes));
    } finally {
      handle.close();
    }
  } catch {
    return null;
  }
}

async function cleanupOrphans(maxAgeMs: number, excludeSessionIds: string[] = []): Promise<{ deletedCount: number; deletedIds: string[] }> {
  const excluded = new Set(excludeSessionIds.map((id) => sanitizeSessionId(id)));
  for (const activeId of sessions.keys()) excluded.add(activeId);

  let root: OpfsDirHandleLike;
  try {
    root = await getSessionsRoot(false);
  } catch {
    return { deletedCount: 0, deletedIds: [] };
  }

  if (typeof root.entries !== 'function') {
    return { deletedCount: 0, deletedIds: [] };
  }

  const cutoff = Date.now() - Math.max(0, maxAgeMs);
  const deletedIds: string[] = [];

  for await (const [name, handle] of root.entries()) {
    if (handle.kind !== 'directory') continue;
    if (excluded.has(name)) continue;

    let lastTouchMs = 0;
    try {
      const dir = await root.getDirectoryHandle(name, { create: false });
      const manifestRaw = await readTextFile(dir, MANIFEST_FILE_NAME);
      if (manifestRaw) {
        const parsed = JSON.parse(manifestRaw) as { updatedAt?: number; createdAt?: number };
        lastTouchMs = parsed.updatedAt ?? parsed.createdAt ?? 0;
      }
      if (!lastTouchMs) {
        try {
          const mediaFileHandle = await dir.getFileHandle(MEDIA_FILE_NAME, { create: false });
          const file = await mediaFileHandle.getFile();
          lastTouchMs = file.lastModified || 0;
        } catch {
          lastTouchMs = 0;
        }
      }
    } catch {
      lastTouchMs = 0;
    }

    if (lastTouchMs === 0 || lastTouchMs < cutoff) {
      try {
        await root.removeEntry(name, { recursive: true });
        deletedIds.push(name);
      } catch {
        // Skip entries currently locked by another tab/worker
      }
    }
  }

  return { deletedCount: deletedIds.length, deletedIds };
}

workerCtx.onmessage = async (ev: MessageEvent<OpfsWorkerRequest>) => {
  const msg = ev.data;
  try {
    switch (msg.type) {
      case 'probe': {
        const supported = await probeOpfsSupport();
        workerCtx.postMessage({ id: msg.id, ok: true, type: 'probe', supported });
        return;
      }
      case 'open': {
        const session = await ensureOpen(msg.sessionId);
        workerCtx.postMessage({ id: msg.id, ok: true, type: 'open', size: session.writeOffset });
        return;
      }
      case 'append': {
        const session = await ensureOpen(msg.sessionId);
        const bytes = new Uint8Array(msg.data);
        const offset = session.writeOffset;
        const written = bytes.byteLength > 0 ? session.mediaHandle.write(bytes, { at: offset }) : 0;
        session.writeOffset += written;
        workerCtx.postMessage({ id: msg.id, ok: true, type: 'append', offset, length: written });
        return;
      }
      case 'flush': {
        const session = await ensureOpen(msg.sessionId);
        session.mediaHandle.flush();
        workerCtx.postMessage({ id: msg.id, ok: true, type: 'flush' });
        return;
      }
      case 'getSize': {
        const session = await ensureOpen(msg.sessionId);
        workerCtx.postMessage({ id: msg.id, ok: true, type: 'getSize', size: session.mediaHandle.getSize() });
        return;
      }
      case 'readRange': {
        const session = await ensureOpen(msg.sessionId);
        const totalSize = session.mediaHandle.getSize();
        const start = Math.max(0, Math.min(msg.offset, totalSize));
        const len = Math.max(0, Math.min(msg.length, totalSize - start));
        const out = new Uint8Array(len);
        const readLen = len > 0 ? session.mediaHandle.read(out, { at: start }) : 0;
        const slice = readLen === len ? out : out.slice(0, readLen);
        workerCtx.postMessage({ id: msg.id, ok: true, type: 'readRange', data: slice.buffer }, [slice.buffer]);
        return;
      }
      case 'readAll': {
        const session = await ensureOpen(msg.sessionId);
        const totalSize = session.mediaHandle.getSize();
        const out = new Uint8Array(totalSize);
        const readLen = totalSize > 0 ? session.mediaHandle.read(out, { at: 0 }) : 0;
        const slice = readLen === totalSize ? out : out.slice(0, readLen);
        workerCtx.postMessage({ id: msg.id, ok: true, type: 'readAll', data: slice.buffer }, [slice.buffer]);
        return;
      }
      case 'writeManifest': {
        const session = await ensureOpen(msg.sessionId);
        await writeTextFile(session.dir, MANIFEST_FILE_NAME, msg.manifestJson);
        workerCtx.postMessage({ id: msg.id, ok: true, type: 'writeManifest' });
        return;
      }
      case 'readManifest': {
        const session = await ensureOpen(msg.sessionId);
        const manifestJson = await readTextFile(session.dir, MANIFEST_FILE_NAME);
        workerCtx.postMessage({ id: msg.id, ok: true, type: 'readManifest', manifestJson });
        return;
      }
      case 'deleteSession': {
        const safeId = sanitizeSessionId(msg.sessionId);
        closeSessionHandle(safeId);
        try {
          const root = await getSessionsRoot(false);
          await root.removeEntry(safeId, { recursive: true });
        } catch {
          // Directory already gone
        }
        workerCtx.postMessage({ id: msg.id, ok: true, type: 'deleteSession' });
        return;
      }
      case 'close': {
        closeSessionHandle(msg.sessionId);
        workerCtx.postMessage({ id: msg.id, ok: true, type: 'close' });
        return;
      }
      case 'cleanupOrphans': {
        const res = await cleanupOrphans(msg.maxAgeMs, msg.excludeSessionIds);
        workerCtx.postMessage({ id: msg.id, ok: true, type: 'cleanupOrphans', ...res });
        return;
      }
    }
  } catch (err) {
    workerCtx.postMessage({
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
