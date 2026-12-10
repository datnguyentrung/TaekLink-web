import { envConfig } from '@/config/env.config';
import { z } from 'zod';
import { streamSseEvents, type SseEnvelope } from '@/services/realtime/sse.service';
import { formatChatTime } from '@/utils/date.utils';
import type {
  ChatMessage,
  ChatPeer,
  ChatReplyPreview,
  TBotProcessingStatus,
} from '../types/chat.types';
import { buildIntelligentTBotFallbackReply } from '../utils/chat.utils';
import { TBOT_CATALOG_ID } from '../generative-ui/a2ui-adapter';
import type { InteractionEvent } from '../generative-ui/types';

const capabilities = {
  supportsA2ui: true,
  supportedProtocolVersions: ['1.0'],
  supportedCatalogIds: [TBOT_CATALOG_ID],
};

const richResponseSchema = z.object({
  messageId: z.string(), conversationId: z.string(), sessionId: z.string(), requestId: z.string(),
  role: z.literal('assistant'), schemaVersion: z.literal('1.0'),
  catalogId: z.string().nullable().optional(), catalogHash: z.string().nullable().optional(),
  content: z.array(z.discriminatedUnion('type', [
    z.object({ type: z.literal('markdown'), text: z.string() }),
    z.object({ type: z.literal('a2ui'), messages: z.array(z.record(z.string(), z.unknown())) }),
  ])).min(1),
});
export type RichChatResponse = z.infer<typeof richResponseSchema>;

export type AdkSseEvent =
  | { type: 'session'; sessionId: string; userId: string }
  | {
      type: 'status';
      requestId: string;
      status: TBotProcessingStatus;
      message: string;
    }
  | {
      type: 'final';
      requestId: string;
      messageId: string;
      content: string;
      contentBlocks?: RichChatResponse['content'];
      catalogId?: string;
      catalogHash?: string;
      createdAt?: string;
    }
  | { type: 'error'; requestId?: string; code?: string; error: string }
  | { type: 'done'; requestId?: string; sessionId: string; userId: string };

const DEFAULT_STATUS_MESSAGES: Record<TBotProcessingStatus, string> = {
  RECEIVED: 'TBot đang xử lý...',
  PROCESSING: 'TBot đang suy nghĩ...',
  SEARCHING: 'TBot đang tìm thông tin trong GraphRAG...',
  GENERATING: 'TBot đang soạn câu trả lời...',
  COMPLETED: '',
  FAILED: 'TBot chưa thể trả lời lúc này. Vui lòng thử lại.',
};

function normalizeStatus(raw: unknown): TBotProcessingStatus {
  switch (raw) {
    case 'RECEIVED':
    case 'PROCESSING':
    case 'SEARCHING':
    case 'GENERATING':
    case 'COMPLETED':
    case 'FAILED':
      return raw;
    default:
      return 'PROCESSING';
  }
}

export function decodeAdkSseEnvelope(envelope: SseEnvelope): AdkSseEvent | null {
  if (!envelope.event || !envelope.data) return null;

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(envelope.data) as Record<string, unknown>;
  } catch {
    return null;
  }

  switch (envelope.event) {
    case 'session':
      return {
        type: 'session',
        sessionId: String(parsed.sessionId ?? ''),
        userId: String(parsed.userId ?? ''),
      };
    case 'status': {
      const status = normalizeStatus(parsed.status);
      const message =
        typeof parsed.message === 'string' && parsed.message.trim().length > 0
          ? parsed.message
          : DEFAULT_STATUS_MESSAGES[status];
      return {
        type: 'status',
        requestId: String(parsed.requestId ?? ''),
        status,
        message,
      };
    }
    case 'final':
    case 'message':
      return {
        type: 'final',
        requestId: String(parsed.requestId ?? ''),
        messageId: String(parsed.messageId ?? parsed.invocationId ?? ''),
        content: String(parsed.content ?? parsed.text ?? ''),
        contentBlocks: Array.isArray(parsed.contentBlocks)
          ? (parsed.contentBlocks as RichChatResponse['content'])
          : undefined,
        catalogId: typeof parsed.catalogId === 'string' ? parsed.catalogId : undefined,
        catalogHash: typeof parsed.catalogHash === 'string' ? parsed.catalogHash : undefined,
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : undefined,
      };
    case 'tool_call':
    case 'tool_response':
      return {
        type: 'status',
        requestId: String(parsed.requestId ?? ''),
        status: 'SEARCHING',
        message: DEFAULT_STATUS_MESSAGES.SEARCHING,
      };
    case 'error':
      return {
        type: 'error',
        requestId: typeof parsed.requestId === 'string' ? parsed.requestId : undefined,
        code: typeof parsed.code === 'string' ? parsed.code : undefined,
        error: String(
          parsed.message ??
            parsed.error ??
            'TBot chưa thể trả lời lúc này. Vui lòng thử lại.',
        ),
      };
    case 'done':
      return {
        type: 'done',
        requestId: typeof parsed.requestId === 'string' ? parsed.requestId : undefined,
        sessionId: String(parsed.sessionId ?? ''),
        userId: String(parsed.userId ?? ''),
      };
    default:
      return null;
  }
}

export type SendChatStreamPayload = {
  clientMessageId: string;
  conversationId: string;
  senderId: string;
  tenantId: string;
  sessionId: string | null;
  text: string;
  imageUri?: string;
  attachmentFile?: File | null;
  replyTo?: ChatReplyPreview;
  createdAt: number;
  accessToken?: string | null;
  guestTenantId?: string | null;
};

export type ChatStreamCallbacks = {
  onAcknowledged: (ack: {
    serverMessageId: string;
    clientMessageId: string;
    sequenceNo: number;
    serverAcceptedAt: number;
  }) => void;
  onSessionBound: (sessionId: string) => void;
  onDeliveryCursorUpdated: (deliveredCursor: number, deliveredAt: number) => void;
  onReadCursorUpdated: (readCursor: number, readAt: number) => void;
  onPeerTyping: (isTyping: boolean) => void;
  onPeerStatus: (status: TBotProcessingStatus, message: string) => void;
  onPeerMessage: (message: ChatMessage) => void;
  onFailed: (clientMessageId: string) => void;
};

let sequenceCounter = 20;

export async function dispatchChatMessageStream(
  payload: SendChatStreamPayload,
  peer: ChatPeer,
  callbacks: ChatStreamCallbacks,
  signal: AbortSignal,
): Promise<void> {
  if (payload.text.includes('[fail]')) {
    window.setTimeout(() => {
      callbacks.onFailed(payload.clientMessageId);
    }, 300);
    return;
  }

  sequenceCounter += 1;
  const userSeq = sequenceCounter;

  let acknowledged = false;
  let hasReceivedFinal = false;

  const markAccepted = () => {
    if (acknowledged) return;
    acknowledged = true;
    const now = Date.now();
    callbacks.onAcknowledged({
      serverMessageId: `srv-${userSeq}-${payload.clientMessageId}`,
      clientMessageId: payload.clientMessageId,
      sequenceNo: userSeq,
      serverAcceptedAt: now,
    });
    callbacks.onDeliveryCursorUpdated(userSeq, now);
    callbacks.onReadCursorUpdated(userSeq, now);
    callbacks.onPeerTyping(true);
  };

  const isGuest = Boolean(payload.guestTenantId);
  const hasFile = Boolean(payload.attachmentFile) && !isGuest;
  const url = hasFile
    ? `${envConfig.agentApiUrl}/api/v1/agent/chat/upload/stream`
    : `${envConfig.agentApiUrl}/api/v1/agent/chat/stream`;

  const headers: Record<string, string> = {
    'X-Tenant-Id': payload.guestTenantId || payload.tenantId || envConfig.defaultTenantId,
    'X-User-Id': isGuest
      ? `guest-${payload.sessionId || payload.conversationId || 'visitor'}`
      : payload.senderId,
  };

  if (!isGuest && payload.accessToken) {
    headers.Authorization = `Bearer ${payload.accessToken}`;
  }

  let body: BodyInit;
  if (hasFile && payload.attachmentFile) {
    const formData = new FormData();
    formData.append('message', payload.text);
    formData.append('user_id', payload.senderId);
    if (payload.sessionId) {
      formData.append('session_id', payload.sessionId);
    }
    formData.append('stream_tokens', 'false');
    formData.append('capabilities', JSON.stringify(capabilities));
    formData.append('files', payload.attachmentFile);
    body = formData;
  } else {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({
      message: payload.text,
      user_id: payload.senderId,
      session_id: payload.sessionId,
      attachments: [],
      stream_tokens: false,
      capabilities,
      referralJourneyToken: new URLSearchParams(window.location.search).get('referralJourneyToken'),
    });
  }

  try {
    const stream = streamSseEvents<AdkSseEvent>({
      url,
      method: 'POST',
      body,
      headers,
      signal,
      decode: decodeAdkSseEnvelope,
    });

    for await (const event of stream) {
      if (signal.aborted) return;

      switch (event.type) {
        case 'session': {
          if (event.sessionId) {
            callbacks.onSessionBound(event.sessionId);
          }
          markAccepted();
          break;
        }
        case 'status': {
          markAccepted();
          if (hasReceivedFinal) break;
          callbacks.onPeerTyping(true);
          callbacks.onPeerStatus(event.status, event.message);
          break;
        }
        case 'final': {
          markAccepted();
          if (!event.content.trim()) break;
          hasReceivedFinal = true;
          callbacks.onPeerTyping(false);
          callbacks.onPeerStatus('COMPLETED', '');
          sequenceCounter += 1;
          const replySeq = sequenceCounter;
          const createdAtMs = event.createdAt ? Date.parse(event.createdAt) || Date.now() : Date.now();
          const messageId = event.messageId || `tbot-${payload.clientMessageId}`;
          callbacks.onPeerMessage({
            id: messageId,
            clientMessageId: messageId,
            conversationId: payload.conversationId,
            senderId: peer.id,
            sender: 'peer',
            sequenceNo: replySeq,
            type: 'text',
            text: event.content,
            contentBlocks: event.contentBlocks,
            catalogId: event.catalogId,
            catalogHash: event.catalogHash,
            timestamp: formatChatTime(new Date(createdAtMs)),
            createdAt: createdAtMs,
          });
          break;
        }
        case 'error': {
          callbacks.onPeerTyping(false);
          callbacks.onPeerStatus('FAILED', event.error);
          if (!hasReceivedFinal) {
            callbacks.onFailed(payload.clientMessageId);
          }
          return;
        }
        case 'done': {
          if (event.sessionId) {
            callbacks.onSessionBound(event.sessionId);
          }
          callbacks.onPeerTyping(false);
          break;
        }
      }
    }
  } catch {
    if (signal.aborted) return;
    // Khi Python/Java server chưa chạy cục bộ, tự động chạy luồng TBot mô phỏng các bước SSE (RECEIVED -> SEARCHING -> GENERATING -> FINAL)
    markAccepted();
    callbacks.onPeerStatus('RECEIVED', DEFAULT_STATUS_MESSAGES.RECEIVED);

    await new Promise((r) => window.setTimeout(r, 320));
    if (signal.aborted) return;
    callbacks.onPeerStatus('SEARCHING', DEFAULT_STATUS_MESSAGES.SEARCHING);

    await new Promise((r) => window.setTimeout(r, 420));
    if (signal.aborted) return;
    callbacks.onPeerStatus('GENERATING', DEFAULT_STATUS_MESSAGES.GENERATING);

    await new Promise((r) => window.setTimeout(r, 380));
    if (signal.aborted) return;

    callbacks.onPeerTyping(false);
    callbacks.onPeerStatus('COMPLETED', '');
    sequenceCounter += 1;
    const replySeq = sequenceCounter;
    const now = Date.now();
    const fallbackReply = buildIntelligentTBotFallbackReply(
      payload.text,
      peer,
      Boolean(payload.imageUri || payload.attachmentFile),
    );

    callbacks.onPeerMessage({
      id: `tbot-local-${now}-${replySeq}`,
      clientMessageId: `tbot-local-${now}-${replySeq}`,
      conversationId: payload.conversationId,
      senderId: peer.id,
      sender: 'peer',
      sequenceNo: replySeq,
      type: 'text',
      text: fallbackReply,
      timestamp: formatChatTime(new Date(now)),
      createdAt: now,
      serverAcceptedAt: now,
    });
  }
}

export type A2uiActionDispatch = {
  event: InteractionEvent;
  sessionId: string;
  conversationId: string;
  accessToken?: string | null;
  guestTenantId?: string | null;
  tenantId?: string | null;
  userId?: string | null;
  signal?: AbortSignal;
};

export async function dispatchA2uiAction(input: A2uiActionDispatch): Promise<RichChatResponse> {
  if (!input.event.surfaceId || !input.event.actionName) {
    throw new Error('Component does not declare a server action');
  }
  const isGuest = Boolean(input.guestTenantId);
  const url = `${envConfig.agentApiUrl}/api/v1/agent/actions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Tenant-Id': input.guestTenantId || input.tenantId || envConfig.defaultTenantId,
    'X-User-Id': isGuest
      ? `guest-${input.sessionId || input.conversationId || 'visitor'}`
      : (input.userId || 'user'),
  };
  if (!isGuest && input.accessToken) headers.Authorization = `Bearer ${input.accessToken}`;
  const response = await fetch(url, {
    method: 'POST', headers, signal: input.signal,
    body: JSON.stringify({
      version: '1.0', sessionId: input.sessionId, conversationId: input.conversationId,
      eventId: `${input.event.messageId}:${input.event.componentId}:${input.event.submittedAt ?? Date.now()}`,
      capabilities,
      action: {
        name: input.event.actionName, userMessage: input.event.userMessage,
        surfaceId: input.event.surfaceId, sourceComponentId: input.event.componentId,
        timestamp: input.event.submittedAt ?? new Date().toISOString(),
        context: { ...(input.event.actionContext ?? {}), value: input.event.value, eventType: input.event.eventType },
      },
    }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { detail?: unknown } | null;
    const detail = z.object({ message: z.string(), fieldErrors: z.record(z.string(), z.string()) }).safeParse(body?.detail);
    if (detail.success) throw Object.assign(new Error(detail.data.message), { fieldErrors: detail.data.fieldErrors });
    throw new Error(typeof body?.detail === 'string' ? body.detail : `Không gửi được tương tác (${response.status}).`);
  }
  const parsed = richResponseSchema.parse(await response.json());
  if (parsed.catalogId !== TBOT_CATALOG_ID) throw new Error('A2UI catalog mismatch');
  return parsed;
}

export async function syncInteractionLifecycle(input: Omit<A2uiActionDispatch, 'event'>): Promise<void> {
  const response = await fetch(`${envConfig.agentApiUrl}/api/v1/agent/interactions?session_id=${encodeURIComponent(input.sessionId)}`, {
    headers: {
      'X-Tenant-Id': input.guestTenantId || input.tenantId || envConfig.defaultTenantId,
      'X-User-Id': input.userId || 'guest-anonymous',
      ...(!input.guestTenantId && input.accessToken ? { Authorization: `Bearer ${input.accessToken}` } : {}),
    }, signal: input.signal,
  });
  if (!response.ok) return;
  const body = z.object({ interactions: z.array(z.object({ surfaceId: z.string(), status: z.string() }).passthrough()) }).parse(await response.json());
  window.dispatchEvent(new CustomEvent('tbot:a2ui:lifecycle', { detail: body.interactions }));
}
