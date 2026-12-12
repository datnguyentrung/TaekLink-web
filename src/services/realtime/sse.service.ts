import {
  ChatStreamTimeoutError,
  InvalidChatResponseError,
  SseHttpError,
} from '@/features/chat/utils/chat-error.utils';

export type SseEnvelope = {
  id?: string;
  event?: string;
  data?: string;
  retry?: number;
};

export type SseStreamConfig<T> = {
  url: string;
  method?: 'GET' | 'POST';
  body?: BodyInit;
  headers?: Record<string, string>;
  signal: AbortSignal;
  timeoutMs?: number;
  decode: (envelope: SseEnvelope) => T | null;
};

function parseSseFrame(lines: string[]): SseEnvelope | null {
  const envelope: SseEnvelope = {};
  const dataLines: string[] = [];

  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    const sep = line.indexOf(':');
    const field = sep < 0 ? line : line.slice(0, sep);
    const val = sep < 0 ? '' : line.slice(sep + 1).replace(/^ /, '');

    if (field === 'id') envelope.id = val;
    if (field === 'event') envelope.event = val;
    if (field === 'data') dataLines.push(val);
    if (field === 'retry' && /^\d+$/.test(val)) envelope.retry = Number(val);
  }

  if (dataLines.length > 0) {
    envelope.data = dataLines.join('\n');
  }

  return envelope.id !== undefined ||
    envelope.event !== undefined ||
    envelope.data !== undefined ||
    envelope.retry !== undefined
    ? envelope
    : null;
}

export async function* streamSseEvents<T>(config: SseStreamConfig<T>): AsyncGenerator<T> {
  const timeoutMs = config.timeoutMs ?? 60_000;
  const internalController = new AbortController();
  let timedOut = false;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let activeReader: ReadableStreamDefaultReader<Uint8Array> | null = null;

  const resetTimer = () => {
    if (timeoutId !== null) clearTimeout(timeoutId);
    if (timeoutMs > 0) {
      timeoutId = setTimeout(() => {
        timedOut = true;
        internalController.abort();
        void activeReader?.cancel().catch(() => undefined);
      }, timeoutMs);
    }
  };

  const onExternalAbort = () => {
    internalController.abort();
  };

  if (config.signal.aborted) {
    internalController.abort();
  } else {
    config.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  resetTimer();

  let response: Response;
  try {
    response = await fetch(config.url, {
      method: config.method ?? 'POST',
      body: config.body,
      signal: internalController.signal,
      headers: {
        ...config.headers,
        Accept: 'text/event-stream',
      },
    });
  } catch (err) {
    if (timeoutId !== null) clearTimeout(timeoutId);
    config.signal.removeEventListener('abort', onExternalAbort);
    if (timedOut && !config.signal.aborted) {
      throw new ChatStreamTimeoutError();
    }
    throw err;
  }

  if (!response.ok) {
    if (timeoutId !== null) clearTimeout(timeoutId);
    config.signal.removeEventListener('abort', onExternalAbort);
    throw new SseHttpError(response.status);
  }
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType && !contentType.toLowerCase().includes('text/event-stream')) {
    if (timeoutId !== null) clearTimeout(timeoutId);
    config.signal.removeEventListener('abort', onExternalAbort);
    throw new InvalidChatResponseError(`Unexpected SSE content-type: ${contentType}`);
  }
  if (!response.body) {
    if (timeoutId !== null) clearTimeout(timeoutId);
    config.signal.removeEventListener('abort', onExternalAbort);
    throw new InvalidChatResponseError('SSE response has no readable body.');
  }

  const reader = response.body.getReader();
  activeReader = reader;
  const decoder = new TextDecoder();
  let pending = '';
  let frameLines: string[] = [];

  const flushFrame = function* (): Generator<T> {
    const env = parseSseFrame(frameLines);
    frameLines = [];
    if (!env) return;
    const decoded = config.decode(env);
    if (decoded !== null) yield decoded;
  };

  const consumeChunk = function* (chunkText: string): Generator<T> {
    pending += chunkText;
    const regex = /\r\n|\r|\n/g;
    let match: RegExpExecArray | null;
    let offset = 0;

    while ((match = regex.exec(pending)) !== null) {
      const line = pending.slice(offset, match.index);
      offset = match.index + match[0].length;
      if (line === '') {
        yield* flushFrame();
      } else {
        frameLines.push(line);
      }
    }
    pending = pending.slice(offset);
  };

  try {
    while (!internalController.signal.aborted) {
      resetTimer();
      const { done, value } = await reader.read();
      resetTimer();
      if (value) {
        yield* consumeChunk(decoder.decode(value, { stream: !done }));
      }
      if (done) {
        const rest = decoder.decode();
        if (rest) yield* consumeChunk(rest);
        if (pending) frameLines.push(pending);
        if (frameLines.length > 0) yield* flushFrame();
        break;
      }
    }
    if (timedOut && !config.signal.aborted) {
      throw new ChatStreamTimeoutError();
    }
  } catch (err) {
    if (timedOut && !config.signal.aborted) {
      throw new ChatStreamTimeoutError();
    }
    throw err;
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
    config.signal.removeEventListener('abort', onExternalAbort);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
