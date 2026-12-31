import { describe, expect, it, vi } from 'vitest';
import { MultiModelOrchestrator } from '../inference/multi-model-orchestrator';
import { ModelWsClient } from '../inference/model-ws-client';

function createFakeWs(failOnOpen = false) {
  const sent: string[] = [];
  const ws = {
    readyState: 1,
    onopen: null as null | (() => void),
    onmessage: null as null | ((ev: { data: string }) => void),
    onerror: null as null | (() => void),
    onclose: null as null | (() => void),
    send(data: string) {
      sent.push(data);
      const parsed = JSON.parse(data);
      if (parsed.type === 'session.init') {
        ws.onmessage?.({
          data: JSON.stringify({
            type: 'model.metadata',
            session_id: parsed.session_id,
            model_id: parsed.model_id,
            seq: 1,
            payload: { model_id: parsed.model_id, max_in_flight_batches: 4 },
          }),
        });
      }
      if (parsed.type === 'landmark.batch') {
        ws.onmessage?.({
          data: JSON.stringify({
            type: 'batch.ack',
            session_id: parsed.session_id,
            model_id: parsed.model_id,
            seq: 2,
            payload: {
              batch_id: parsed.payload.batch_id,
              accepted_frames: parsed.payload.frames.length,
              buffered_frames: 10,
              queue_depth: 0,
              credits_remaining: 4,
              backpressure: 'ok',
            },
          }),
        });
      }
    },
    close() {
      ws.readyState = 3;
      ws.onclose?.();
    },
    triggerOpen() {
      if (failOnOpen) {
        ws.onerror?.();
      } else {
        ws.onopen?.();
      }
    },
    sent,
  };
  return ws;
}

describe('MultiModelOrchestrator', () => {
  it('fans out a single pose extraction to healthy models even if one model fails to connect', async () => {
    const orchestrator = new MultiModelOrchestrator();
    const sentByModel: Record<string, number> = { model_a: 0, model_b: 0 };
    const extractMock = vi.fn(async (opts) => {
      for (let i = 0; i < 10; i++) {
        await opts.onFrame(
          {
            frameIndex: i,
            sourceFrameIndex: i,
            timestampMs: i * 33.333,
            poseDetected: true,
            imageLandmarks: new Float32Array(99),
            worldLandmarks: Array.from({ length: 33 }, () => [0, 0, 0, 0.9] as [number, number, number, number]),
          },
          10,
        );
      }
      return { totalFrames: 10, detectedFrames: 10, durationSec: 0.33 };
    });

    await orchestrator.run({
      sessionId: 'sess-test',
      videoUrl: 'blob:test',
      videoId: 'v.mp4',
      samplingFps: 30,
      modelVariant: 'full',
      delegate: 'CPU',
      enabledModelIds: ['model_a', 'model_b', 'model_down'],
      extractFn: extractMock,
      createClientFn: (modelId, sessionId, cbs) => {
        const fake = createFakeWs(modelId === 'model_down');
        const origSend = fake.send.bind(fake);
        fake.send = (data: string) => {
          const parsed = JSON.parse(data);
          if (parsed.type === 'landmark.batch') {
            sentByModel[modelId] = (sentByModel[modelId] ?? 0) + parsed.payload.frames.length;
          }
          origSend(data);
        };
        const client = new ModelWsClient({
          modelId,
          sessionId,
          batchSize: 4,
          createWebSocket: () => {
            queueMicrotask(() => fake.triggerOpen());
            return fake as unknown as WebSocket;
          },
          callbacks: {
            onStatusChange: (s) => cbs.onStatusChange(modelId, s),
            onMetadata: (m) => cbs.onMetadata(modelId, m),
            onPrediction: (p) => cbs.onPrediction(modelId, p),
            onEvent: (e) => cbs.onEvent(modelId, e),
            onProgress: (p) => cbs.onProgress(modelId, p),
            onBackpressure: (b) => cbs.onBackpressure(modelId, b),
            onCompleted: (c) => cbs.onCompleted(modelId, c),
            onError: (msg, rec) => cbs.onError(modelId, msg, rec),
          },
        });
        return client;
      },
      modelCallbacks: {
        onStatusChange: () => undefined,
        onMetadata: () => undefined,
        onPrediction: () => undefined,
        onEvent: () => undefined,
        onProgress: () => undefined,
        onBackpressure: () => undefined,
        onCompleted: () => undefined,
        onError: () => undefined,
      },
    });

    // MediaPipe extraction ran ONCE
    expect(extractMock).toHaveBeenCalledTimes(1);
    // Both healthy models received all 10 frames (including flushed tail batch of 2)
    expect(sentByModel.model_a).toBe(10);
    expect(sentByModel.model_b).toBe(10);
    orchestrator.closeAll();
  });

  it('delivers per-frame predictions and action events from the server', async () => {
    const onPrediction = vi.fn();
    const onEvent = vi.fn();
    const fake = createFakeWs();
    const client = new ModelWsClient({
      modelId: 'poomsae_tcn',
      sessionId: 's',
      createWebSocket: () => {
        queueMicrotask(() => fake.triggerOpen());
        return fake as unknown as WebSocket;
      },
      callbacks: {
        onStatusChange: () => undefined,
        onMetadata: () => undefined,
        onPrediction,
        onEvent,
        onProgress: () => undefined,
        onBackpressure: () => undefined,
        onCompleted: () => undefined,
        onError: () => undefined,
      },
    });
    await client.connectAndInit({
      videoId: 'v',
      videoFps: 30,
      samplingFps: 30,
      totalEstimatedFrames: 0,
    });

    const event = { group: 'kick', label: 'AP_CHAGI', side: 'LEFT', start_frame: 1, end_frame: 9 };
    const push = (type: string, payload: unknown) =>
      fake.onmessage?.({ data: JSON.stringify({ type, session_id: 's', seq: 3, payload }) });
    push('prediction.result', { frames: [], latency: { client_sent_at_ms: null } });
    push('event.start', event);
    push('event.end', event);

    expect(onPrediction).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenCalledTimes(2);
    client.close();
  });
});
