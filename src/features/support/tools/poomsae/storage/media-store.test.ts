import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  _setMemorySessionTimestampForTest,
  cleanupOrphanSessions,
  createMediaStore,
  estimateStorageQuota,
  InMemoryMediaStore,
  type MediaSessionManifest,
} from './media-store';
import { sliceOrderedChunks } from './idb-chunks';
import { pickRecorderMime, RECORDER_MIME_CANDIDATES, startLiveRecorder } from '../pipeline/live-recorder';

describe('PersistentMediaStore (media-store.ts & idb-chunks.ts)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates an in-memory fallback store in Node/Vitest and supports append/readRange/readAll/manifest/delete', async () => {
    const store = await createMediaStore('test-session-1', 'auto');
    expect(store.backend).toBe('memory');
    expect(store.sessionId).toBe('test-session-1');

    const c1 = new Uint8Array([1, 2, 3, 4]);
    const c2 = new Uint8Array([5, 6, 7, 8, 9]);
    const c3 = new Blob([new Uint8Array([10, 11, 12])]);

    const r1 = await store.appendChunk(c1, { seq: 0, ptsUs: 0, keyFrame: true });
    const r2 = await store.appendChunk(c2, { seq: 1, ptsUs: 33_333, keyFrame: false });
    const r3 = await store.appendChunk(c3, { seq: 2, ptsUs: 66_666, keyFrame: false });

    expect(r1).toEqual({ offset: 0, length: 4 });
    expect(r2).toEqual({ offset: 4, length: 5 });
    expect(r3).toEqual({ offset: 9, length: 3 });
    expect(await store.getSize()).toBe(12);

    // Read across chunk boundaries
    const mid = await store.readRange(2, 6);
    expect(Array.from(mid)).toEqual([3, 4, 5, 6, 7, 8]);

    // Read tail clamped to end
    const tail = await store.readRange(10, 100);
    expect(Array.from(tail)).toEqual([11, 12]);

    // Read all & readAsBlob
    expect(Array.from(await store.readAll())).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    const blob = await store.readAsBlob('video/mp4');
    expect(blob.type).toBe('video/mp4');
    expect(blob.size).toBe(12);

    // Manifest round-trip
    const manifest: MediaSessionManifest = {
      sessionId: 'test-session-1',
      createdAt: 1000,
      updatedAt: 1000,
      mimeType: 'video/mp4',
      codec: 'avc1.4d001f',
      width: 1280,
      height: 720,
      format: 'webcodecs-chunks',
      totalBytes: 12,
      chunkCount: 3,
      entries: [
        { seq: 0, ptsUs: 0, keyFrame: true, offset: 0, length: 4 },
        { seq: 1, ptsUs: 33_333, keyFrame: false, offset: 4, length: 5 },
        { seq: 2, ptsUs: 66_666, keyFrame: false, offset: 9, length: 3 },
      ],
    };
    await store.writeManifest(manifest);
    const loaded = await store.readManifest();
    expect(loaded?.codec).toBe('avc1.4d001f');
    expect(loaded?.entries).toHaveLength(3);

    await store.flush();
    await store.deleteSession();
    expect(await store.getSize()).toBe(0);
    expect(await store.readManifest()).toBeNull();
    await store.close();
  });

  it('cleans up orphan sessions older than maxAgeMs while keeping fresh and excluded sessions', async () => {
    const oldStore = new InMemoryMediaStore('orphan-old');
    const excludedStore = new InMemoryMediaStore('orphan-excluded');
    const freshStore = new InMemoryMediaStore('orphan-fresh');

    await oldStore.appendChunk(new Uint8Array([1, 2]));
    await excludedStore.appendChunk(new Uint8Array([3, 4]));
    await freshStore.appendChunk(new Uint8Array([5, 6]));

    const twoDaysAgo = Date.now() - 48 * 60 * 60 * 1000;
    _setMemorySessionTimestampForTest('orphan-old', twoDaysAgo);
    _setMemorySessionTimestampForTest('orphan-excluded', twoDaysAgo);

    const result = await cleanupOrphanSessions(24 * 60 * 60 * 1000, ['orphan-excluded']);
    expect(result.deletedCount).toBeGreaterThanOrEqual(1);
    expect(await oldStore.getSize()).toBe(0);
    expect(await excludedStore.getSize()).toBe(2);
    expect(await freshStore.getSize()).toBe(2);

    await excludedStore.deleteSession();
    await freshStore.deleteSession();
  });

  it('sliceOrderedChunks handles empty, partial, multi-chunk, and out-of-range slices', () => {
    const chunks = [
      { offset: 0, length: 3, data: new Uint8Array([10, 20, 30]) },
      { offset: 3, length: 4, data: new Uint8Array([40, 50, 60, 70]) },
      { offset: 7, length: 2, data: new Uint8Array([80, 90]) },
    ];
    expect(Array.from(sliceOrderedChunks(chunks, 0, 0))).toEqual([]);
    expect(Array.from(sliceOrderedChunks(chunks, 1, 5))).toEqual([20, 30, 40, 50, 60]);
    expect(Array.from(sliceOrderedChunks(chunks, 6, 10))).toEqual([70, 80, 90]);
    expect(Array.from(sliceOrderedChunks(chunks, 100, 5))).toEqual([]);
  });

  it('estimateStorageQuota returns safe fallback when navigator.storage.estimate is absent', async () => {
    const est = await estimateStorageQuota();
    expect(typeof est.supported).toBe('boolean');
    expect(est.availableBytes).toBeGreaterThanOrEqual(0);
    expect(est.usageRatio).toBeGreaterThanOrEqual(0);
    expect(est.usageRatio).toBeLessThanOrEqual(1);
  });
});

describe('live-recorder.ts codec priority & PersistentMediaStore streaming', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('prefers hardware-friendly H.264/MP4 codecs before software VP9', () => {
    expect(RECORDER_MIME_CANDIDATES[0]).toBe('video/mp4;codecs=avc1.42E01E');
    expect(RECORDER_MIME_CANDIDATES.indexOf('video/webm;codecs=vp8')).toBeLessThan(
      RECORDER_MIME_CANDIDATES.indexOf('video/webm;codecs=vp9'),
    );

    class MockMediaRecorder {
      static isTypeSupported(mime: string) {
        return mime === 'video/webm;codecs=vp8' || mime === 'video/webm;codecs=vp9';
      }
    }
    vi.stubGlobal('MediaRecorder', MockMediaRecorder);
    expect(pickRecorderMime()).toBe('video/webm;codecs=vp8');
  });

  it('streams chunks directly into PersistentMediaStore when store option is provided', async () => {
    const store = new InMemoryMediaStore('live-rec-test');
    const persisted: number[] = [];

    class FakeMediaRecorder {
      static isTypeSupported(mime: string) {
        return mime === 'video/mp4;codecs=avc1.42E01E';
      }
      state: 'inactive' | 'recording' = 'inactive';
      ondataavailable: ((ev: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;

      start() {
        this.state = 'recording';
        this.ondataavailable?.({ data: new Blob([new Uint8Array([1, 2, 3])]) });
        this.ondataavailable?.({ data: new Blob([new Uint8Array([4, 5, 6, 7])]) });
      }

      stop() {
        this.state = 'inactive';
        this.onstop?.();
      }
    }

    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);

    const rec = startLiveRecorder({} as MediaStream, {
      bitsPerSecond: 4_000_000,
      store,
      onChunkPersisted: (info) => persisted.push(info.bytes),
    });

    expect(rec).not.toBeNull();
    expect(rec?.mimeType).toBe('video/mp4;codecs=avc1.42E01E');

    const blob = await rec!.stop();
    expect(blob).not.toBeNull();
    expect(blob?.size).toBe(7);
    expect(Array.from(new Uint8Array(await blob!.arrayBuffer()))).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(persisted).toEqual([3, 4]);

    const manifest = await store.readManifest();
    expect(manifest?.format).toBe('container-chunks');
    expect(manifest?.chunkCount).toBe(2);
    expect(manifest?.totalBytes).toBe(7);

    await store.deleteSession();
  });
});
