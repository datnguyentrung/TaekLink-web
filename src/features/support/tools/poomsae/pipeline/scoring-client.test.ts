import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkerPoseAdapter } from '@/features/motion-core/pose';
import type { PoseWorkerRequest, PoseWorkerResponse } from '@/features/motion-core/pose.worker';
import { scorePoomsae } from '../core/scoring';
import type { PoseSample, ScoreReport } from '../core/scoring';
import { createScoringClient } from './scoring-client';
import type { ScoringWorkerRequest, ScoringWorkerResponse } from './scoring.worker';

class MockScoringWorker {
  onmessage: ((ev: MessageEvent<ScoringWorkerResponse>) => void) | null = null;
  onerror: ((ev: ErrorEvent) => void) | null = null;
  onmessageerror: ((ev: MessageEvent) => void) | null = null;
  posted: ScoringWorkerRequest[] = [];
  terminated = false;

  postMessage(msg: ScoringWorkerRequest): void {
    this.posted.push(msg);
  }

  emit(data: ScoringWorkerResponse): void {
    this.onmessage?.({ data } as MessageEvent<ScoringWorkerResponse>);
  }

  emitError(message: string): void {
    this.onerror?.({ message } as ErrorEvent);
  }

  terminate(): void {
    this.terminated = true;
  }
}

class MockPoseWorker {
  onmessage: ((ev: MessageEvent<PoseWorkerResponse>) => void) | null = null;
  onerror: ((ev: ErrorEvent) => void) | null = null;
  posted: Array<{ msg: PoseWorkerRequest; transfer?: Transferable[] }> = [];
  terminated = false;

  postMessage(msg: PoseWorkerRequest, transfer?: Transferable[]): void {
    this.posted.push({ msg, transfer });
    if (msg.type === 'init') {
      queueMicrotask(() => {
        this.onmessage?.({
          data: { type: 'ready', id: msg.id, delegate: msg.delegate },
        } as MessageEvent<PoseWorkerResponse>);
      });
    } else if (msg.type === 'detect') {
      queueMicrotask(() => {
        this.onmessage?.({
          data: {
            type: 'result',
            id: msg.id,
            tMs: msg.tMs,
            sourceTimeMs: msg.sourceTimeMs,
            completedAtMs: msg.sourceTimeMs + 5,
            aspect: msg.aspect,
            people: [],
            world: [],
            latency: 4,
          },
        } as unknown as MessageEvent<PoseWorkerResponse>);
      });
    }
  }

  terminate(): void {
    this.terminated = true;
  }
}

describe('createScoringClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('falls back to synchronous scorePoomsae when Worker is unavailable', async () => {
    const samples: PoseSample[] = [];
    const client = createScoringClient();
    expect(client.mode).toBe('sync');

    const report = await client.score(samples, { live: false });
    expect(report).toEqual(scorePoomsae(samples, { live: false }));
    client.close();
  });

  it('uses synchronous fallback when useWorker is false even if Worker exists', async () => {
    const factory = vi.fn(() => new MockScoringWorker() as unknown as Worker);
    const client = createScoringClient({ useWorker: false, workerFactory: factory });
    expect(client.mode).toBe('sync');
    expect(factory).not.toHaveBeenCalled();

    const report = await client.score([]);
    expect(report.failure).toBeTruthy();
    client.close();
  });

  it('falls back to synchronous mode when Worker construction throws', async () => {
    const client = createScoringClient({
      workerFactory: () => {
        throw new Error('worker blocked');
      },
    });
    expect(client.mode).toBe('sync');
    const report = await client.score([]);
    expect(report).toEqual(scorePoomsae([]));
    client.close();
  });

  it('round-trips requests and responses over the scoring worker protocol', async () => {
    const mockWorker = new MockScoringWorker();
    const client = createScoringClient({
      workerFactory: () => mockWorker as unknown as Worker,
    });
    expect(client.mode).toBe('worker');

    const expected: ScoreReport = scorePoomsae([]);
    const p1 = client.score([], { live: true, running: false, form: 'koryo' });
    const p2 = client.score([], { live: false });

    expect(mockWorker.posted).toHaveLength(2);
    expect(mockWorker.posted[0]).toEqual({
      type: 'score',
      id: 1,
      samples: [],
      opts: { live: true, running: false, form: 'koryo' },
    });
    expect(mockWorker.posted[1]).toEqual({
      type: 'score',
      id: 2,
      samples: [],
      opts: { live: false },
    });

    mockWorker.emit({ type: 'result', id: 1, report: expected, durationMs: 12.5 });
    mockWorker.emit({ type: 'error', id: 2, message: 'scoring failed' });

    await expect(p1).resolves.toEqual(expected);
    await expect(p2).rejects.toThrow('scoring failed');

    client.close();
    expect(mockWorker.terminated).toBe(true);
  });

  it('rejects in-flight and future calls after close()', async () => {
    const mockWorker = new MockScoringWorker();
    const client = createScoringClient({
      workerFactory: () => mockWorker as unknown as Worker,
    });

    const inflight = client.score([]);
    client.close();

    await expect(inflight).rejects.toThrow('Scoring client closed.');
    await expect(client.score([])).rejects.toThrow('Scoring client is closed.');
    expect(mockWorker.terminated).toBe(true);
  });

  it('rejects in-flight calls on worker crash and degrades to sync mode', async () => {
    const mockWorker = new MockScoringWorker();
    const client = createScoringClient({
      workerFactory: () => mockWorker as unknown as Worker,
    });

    const inflight = client.score([]);
    mockWorker.emitError('worker boom');

    await expect(inflight).rejects.toThrow('worker boom');
    expect(mockWorker.terminated).toBe(true);
    expect(client.mode).toBe('sync');

    const fallbackReport = await client.score([]);
    expect(fallbackReport).toEqual(scorePoomsae([]));
    client.close();
  });
});

describe('AsyncPoseDetector zero-copy transferSource', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('transfers ImageBitmap directly without calling createImageBitmap when transferSource is true', async () => {
    class FakeImageBitmap {
      width = 640;
      height = 360;
      close = vi.fn();
    }

    let createdWorker!: MockPoseWorker;
    class FakeWorker {
      constructor() {
        createdWorker = new MockPoseWorker();
        return createdWorker as unknown as FakeWorker;
      }
    }

    const clonedBitmap = new FakeImageBitmap();
    const createBitmapSpy = vi.fn(async () => clonedBitmap);

    vi.stubGlobal('ImageBitmap', FakeImageBitmap);
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('createImageBitmap', createBitmapSpy);

    const det = await createWorkerPoseAdapter({
      modelAssetPath: '/assets/pose_full.task',
      wasmRoot: '/assets/wasm',
      delegate: 'CPU',
    });

    const sourceBitmap = new FakeImageBitmap() as unknown as ImageBitmap;

    // Zero-copy path: no createImageBitmap clone, source transferred directly.
    await det.detectAsync(sourceBitmap, 100, 10, { transferSource: true });
    expect(createBitmapSpy).not.toHaveBeenCalled();
    const zeroCopyCall = createdWorker.posted.find((p) => p.msg.type === 'detect' && p.msg.tMs === 100);
    expect(zeroCopyCall?.msg.type).toBe('detect');
    if (zeroCopyCall?.msg.type === 'detect') {
      expect(zeroCopyCall.msg.bitmap).toBe(sourceBitmap);
    }
    expect(zeroCopyCall?.transfer).toEqual([sourceBitmap]);

    // Default backwards-compatible path: clones via createImageBitmap.
    await det.detectAsync(sourceBitmap, 200, 20);
    expect(createBitmapSpy).toHaveBeenCalledTimes(1);
    const defaultCall = createdWorker.posted.find((p) => p.msg.type === 'detect' && p.msg.tMs === 200);
    if (defaultCall?.msg.type === 'detect') {
      expect(defaultCall.msg.bitmap).toBe(clonedBitmap);
    }
    expect(defaultCall?.transfer).toEqual([clonedBitmap]);

    det.close();
  });
});
