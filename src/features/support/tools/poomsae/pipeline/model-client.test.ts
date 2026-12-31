import { describe, expect, it } from 'vitest';
import type { PoseSample } from '../core/scoring';
import { recognizeActions, toModelFrames } from './model-client';

const sample = (t: number, x = 0): PoseSample => ({ seq: Math.round(t * 1000), t, world: new Array(132).fill(x) });

/** A server that answers every frame it is sent, or closes at once. */
function fakeSocket(mode: 'answer' | 'refuse') {
  return () => {
    const socket = {
      readyState: 1,
      onopen: null as null | (() => void),
      onmessage: null as null | ((e: { data: string }) => void),
      onerror: null as null | (() => void),
      onclose: null as null | (() => void),
      close() {},
      send(raw: string) {
        const { type, payload } = JSON.parse(raw);
        const reply = (t: string, p: unknown) => socket.onmessage?.({ data: JSON.stringify({ type: t, payload: p }) });
        queueMicrotask(() => {
          if (type === 'session.init') reply('model.metadata', { max_in_flight_batches: 4 });
          if (type === 'landmark.batch') {
            reply('prediction.result', { latency: {}, frames: payload.frames.map((f: { frame_index: number; timestamp_ms: number }) => ({ frame_index: f.frame_index, timestamp_ms: f.timestamp_ms, heads: {} })) });
            reply('batch.ack', { backpressure: 'ok' });
          }
          if (type === 'stream.eos') reply('stream.completed', {});
        });
      },
    };
    queueMicrotask(() => (mode === 'answer' ? socket.onopen?.() : socket.onerror?.()));
    return socket as unknown as WebSocket;
  };
}

describe('toModelFrames', () => {
  it('puts the samples on a 30 fps grid and fills only short gaps', () => {
    const frames = toModelFrames([sample(0, 0), sample(0.1, 3), sample(1, 1)]);
    expect(frames).toHaveLength(31);
    expect(frames[1].world_landmarks![0][0]).toBeCloseTo(1, 5);
    expect([frames[10].pose_detected, frames[30].pose_detected]).toEqual([false, true]);
  });
});

describe('recognizeActions', () => {
  const samples = Array.from({ length: 100 }, (_, i) => sample(i / 30));
  it('returns one prediction per frame, in order', async () => {
    const out = await recognizeActions(samples, { wsUrl: 'ws://x', createWebSocket: fakeSocket('answer') });
    expect(out.map((f) => f.frame_index)).toEqual(samples.map((_, i) => i));
  });
  it('fails when the server cannot be reached', async () => {
    await expect(recognizeActions(samples, { wsUrl: 'ws://x', createWebSocket: fakeSocket('refuse') })).rejects.toThrow(/WebSocket/);
  });
});
