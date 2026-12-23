import { describe, expect, it } from 'vitest';
import { FrameQueue } from './frame-queue';
import { OrderedProcessor } from './ordered-processor';
import { checkIntegrity } from './integrity';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function harness(maxBacklog: number, delayMs = 0, failSeq?: (seq: number, attempt: number) => boolean) {
  const released: number[] = [];
  const results: number[] = [];
  const attempts = new Map<number, number>();
  let saturated = 0;
  const queue = new FrameQueue<number>({ maxBacklog, release: (p) => released.push(p), onSaturated: () => (saturated += 1) });
  const proc = new OrderedProcessor<number, number>({
    queue,
    process: async (item) => {
      const n = (attempts.get(item.seq) ?? 0) + 1;
      attempts.set(item.seq, n);
      if (delayMs) await sleep(delayMs);
      if (failSeq?.(item.seq, n)) throw new Error('boom');
      return item.payload;
    },
    onResult: (item) => results.push(item.seq),
  });
  return { queue, proc, released, results, saturated: () => saturated };
}

describe('FrameQueue + OrderedProcessor', () => {
  it('processes every frame in capture order with no loss while backlog grows', async () => {
    const h = harness(600, 1);
    for (let i = 0; i < 300; i++) {
      expect(h.queue.enqueue(i * 33, i)).toBe('accepted');
      h.proc.kick();
    }
    expect(h.queue.size).toBeGreaterThan(100); // producer far faster than consumer: latency, not loss
    await h.proc.drain();
    const m = h.queue.metrics();
    expect(m.processed).toBe(300);
    expect(m.backlog).toBe(0);
    expect(m.maxBacklog).toBeGreaterThan(100);
    expect(h.results).toEqual(Array.from({ length: 300 }, (_, i) => i));
    const report = checkIntegrity(m, h.results, { expectedFrames: 300 });
    expect(report.intact).toBe(true);
    expect(report.lost).toBe(0);
    expect(h.released.length).toBe(300);
  });

  it('never overwrites: at the cap new frames are refused, counted, released and the owner is told once', async () => {
    const h = harness(10, 2);
    const out: string[] = [];
    for (let i = 0; i < 25; i++) out.push(h.queue.enqueue(i, i));
    expect(out.filter((r) => r === 'accepted')).toHaveLength(10);
    expect(out.filter((r) => r === 'overflow')).toHaveLength(15);
    expect(h.saturated()).toBe(1); // raised when the 10th frame filled the queue, before any refusal
    h.proc.kick();
    await h.proc.drain();
    const m = h.queue.metrics();
    expect(m.overflowRejected).toBe(15);
    expect(m.processed).toBe(10);
    const report = checkIntegrity(m, h.results);
    expect(report.intact).toBe(false);
    expect(report.lost).toBe(15);
    // queued frames were the OLDEST 10, untouched
    expect(h.results).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('detects duplicate and out-of-order timestamps without processing them twice', async () => {
    const h = harness(100);
    expect(h.queue.enqueue(10, 0)).toBe('accepted');
    expect(h.queue.enqueue(10, 1)).toBe('duplicate');
    expect(h.queue.enqueue(5, 2)).toBe('out_of_order');
    expect(h.queue.enqueue(20, 3)).toBe('accepted');
    h.proc.kick();
    await h.proc.drain();
    const m = h.queue.metrics();
    expect(m.duplicates).toBe(1);
    expect(m.outOfOrder).toBe(1);
    expect(m.processed).toBe(2);
    expect(m.captured).toBe(4);
    expect(h.released.sort()).toEqual([0, 1, 2, 3]);
    expect(checkIntegrity(m, h.results).intact).toBe(false);
  });

  it('retries a transient failure once and counts a permanent failure as loss', async () => {
    const h = harness(100, 0, (seq, attempt) => (seq === 1 && attempt === 1) || seq === 3);
    for (let i = 0; i < 5; i++) h.queue.enqueue(i, i);
    h.proc.kick();
    await h.proc.drain();
    const m = h.queue.metrics();
    expect(m.processed).toBe(4);
    expect(m.failed).toBe(1);
    expect(h.results).toEqual([0, 1, 2, 4]);
    expect(checkIntegrity(m, [0, 1, 2, 4]).problems.join()).toContain('seq gap');
  });

  it('drain() waits for in-flight and queued frames, even when frames arrive during drain', async () => {
    const h = harness(100, 3);
    h.queue.enqueue(0, 0);
    h.proc.kick();
    const drained = h.proc.drain();
    h.queue.enqueue(1, 1);
    h.proc.kick();
    await drained;
    expect(h.queue.metrics().processed).toBe(2);
    expect(h.queue.size).toBe(0);
  });

  it('records source drops explicitly', () => {
    const h = harness(10);
    h.queue.noteSourceDropped(3);
    expect(h.queue.metrics().sourceDropped).toBe(3);
    expect(checkIntegrity(h.queue.metrics(), []).lost).toBe(3);
  });

  it('stop() frees queued payloads and counts them as failed', async () => {
    const h = harness(100, 5);
    for (let i = 0; i < 6; i++) h.queue.enqueue(i, i);
    h.proc.kick();
    h.proc.stop();
    await h.proc.drain();
    await sleep(15);
    const m = h.queue.metrics();
    expect(m.backlog).toBe(0);
    expect(m.processed + m.failed).toBe(6);
    expect(h.released.length).toBe(6);
  });
});
