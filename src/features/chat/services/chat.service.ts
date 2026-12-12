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
import { TBOT_CATALOG_ID } from '../generative-ui/a2ui-adapter';
import {
  compiledTemplateBundleSchema,
  type CompiledTemplateBundle,
} from '../generative-ui/template-cache';
import { COMPONENT_TYPES, type InteractionEvent } from '../generative-ui/types';
import {
  classifyFrontendChatError,
  getFallbackMessageForCode,
  InvalidChatResponseError,
  normalizeChatErrorCode,
} from '../utils/chat-error.utils';

export type ClientCapabilities = {
  supportsA2ui: boolean;
  supportedProtocolVersions: string[];
  supportedCatalogIds: string[];
  supportedComponentTypes: string[];
};

const capabilities: ClientCapabilities = {
  supportsA2ui: true,
  supportedProtocolVersions: ['1.0'],
  supportedCatalogIds: [TBOT_CATALOG_ID],
  supportedComponentTypes: [...COMPONENT_TYPES],
};

const richResponseSchema = z.object({
  messageId: z.string(), conversationId: z.string(), sessionId: z.string(), requestId: z.string(),
  role: z.literal('assistant'), schemaVersion: z.literal('1.0'),
  catalogId: z.string().nullable().optional(), catalogHash: z.string().nullable().optional(),
  actionResult: z.object({ kind: z.literal('BUSINESS_ACTION'), status: z.string(), message: z.string(), code: z.string().optional(), completed: z.boolean() }).nullable().optional(),
  templates: z.record(z.string(), z.record(z.string(), z.unknown())).nullable().optional(),
  content: z.array(z.discriminatedUnion('type', [
    z.object({ type: z.literal('markdown'), text: z.string() }),
    z.object({ type: z.literal('a2ui'), messages: z.array(z.record(z.string(), z.unknown())) }),
  ])),
});
export type RichChatResponse = z.infer<typeof richResponseSchema>;

export type AdkSseEvent =
  | { type: 'session'; sessionId: string; userId: string; conversationId?: string }
  | { type: 'content_block'; requestId: string; messageId: string; index: number;
      block: RichChatResponse['content'][number]; catalogId?: string; catalogHash?: string }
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
      conversationId?: string;
      content: string;
      contentBlocks?: RichChatResponse['content'];
      templates?: Record<string, Record<string, unknown>>;
      catalogId?: string;
      catalogHash?: string;
      createdAt?: string;
      fallbackUsed?: boolean;
      errorCode?: string;
    }
  | { type: 'error'; requestId?: string; code?: string; error: string }
  | { type: 'done'; requestId?: string; sessionId: string; userId: string; conversationId?: string };

const DEFAULT_STATUS_MESSAGES: Record<TBotProcessingStatus, string> = {
  RECEIVED: 'TBot đang xử lý...',
  PROCESSING: 'TBot đang suy nghĩ...',
  SEARCHING: 'TBot đang tra cứu thông tin...',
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
        conversationId: typeof parsed.conversationId === 'string' ? parsed.conversationId : undefined,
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
    case 'content_block': {
      const block = richResponseSchema.shape.content.element.safeParse(parsed.block);
      if (!block.success || typeof parsed.messageId !== 'string' || !Number.isInteger(parsed.index)) return null;
      return { type: 'content_block', requestId: String(parsed.requestId ?? ''),
        messageId: parsed.messageId, index: Number(parsed.index), block: block.data,
        catalogId: typeof parsed.catalogId === 'string' ? parsed.catalogId : undefined,
        catalogHash: typeof parsed.catalogHash === 'string' ? parsed.catalogHash : undefined };
    }
    case 'final':
    case 'message':
      return {
        type: 'final',
        requestId: String(parsed.requestId ?? ''),
        messageId: String(parsed.messageId ?? parsed.invocationId ?? ''),
        conversationId: typeof parsed.conversationId === 'string' ? parsed.conversationId : undefined,
        content: String(parsed.content ?? parsed.text ?? ''),
        contentBlocks: Array.isArray(parsed.contentBlocks)
          ? (parsed.contentBlocks as RichChatResponse['content'])
          : undefined,
        templates:
          parsed.templates && typeof parsed.templates === 'object' && !Array.isArray(parsed.templates)
            ? (parsed.templates as Record<string, Record<string, unknown>>)
            : undefined,
        catalogId: typeof parsed.catalogId === 'string' ? parsed.catalogId : undefined,
        catalogHash: typeof parsed.catalogHash === 'string' ? parsed.catalogHash : undefined,
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : undefined,
        fallbackUsed: Boolean(parsed.fallbackUsed),
        errorCode: typeof parsed.errorCode === 'string' ? parsed.errorCode : undefined,
      };
    case 'tool_call':
    case 'tool_response':
      return {
        type: 'status',
        requestId: String(parsed.requestId ?? ''),
        status: 'SEARCHING',
        message: DEFAULT_STATUS_MESSAGES.SEARCHING,
      };
    case 'error': {
      const code = typeof parsed.code === 'string' ? parsed.code : undefined;
      return {
        type: 'error',
        requestId: typeof parsed.requestId === 'string' ? parsed.requestId : undefined,
        code,
        error: getFallbackMessageForCode(code),
      };
    }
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
  backendConversationId?: string | null;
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
  authHeaders?: Record<string, string>;
};

export type ChatStreamCallbacks = {
  onAcknowledged: (ack: {
    serverMessageId: string;
    clientMessageId: string;
    sequenceNo: number;
    serverAcceptedAt: number;
  }) => void;
  onSessionBound: (sessionId: string) => void;
  onConversationBound?: (conversationId: string) => void;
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
  sequenceCounter += 1;
  const userSeq = sequenceCounter;

  let acknowledged = false;
  let hasReceivedFinal = false;
  let lastSseErrorCode: string | null = null;
  let streamMessageId: string | null = null;
  const streamedBlocks: RichChatResponse['content'] = [];
  let streamSequence: number | undefined;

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
    callbacks.onPeerTyping(true);
  };

  const emitGracefulFallback = (cause: unknown) => {
    const classified = classifyFrontendChatError(cause, lastSseErrorCode);
    markAccepted();
    callbacks.onPeerTyping(false);
    callbacks.onPeerStatus('COMPLETED', '');

    if (streamedBlocks.length > 0 && streamMessageId) {
      const now = Date.now();
      const partialText =
        streamedBlocks
          .filter((block) => block.type === 'markdown')
          .map((block) => block.text)
          .join('\n\n') || 'Nội dung tương tác';
      callbacks.onPeerMessage({
        id: streamMessageId,
        clientMessageId: streamMessageId,
        conversationId: payload.conversationId,
        senderId: peer.id,
        sender: 'peer',
        sequenceNo: streamSequence ?? ++sequenceCounter,
        type: 'text',
        text: partialText,
        contentBlocks: [...streamedBlocks],
        timestamp: formatChatTime(new Date(now)),
        createdAt: now,
        isIncomplete: true,
        errorCode: classified.code,
        retryClientMessageId: payload.clientMessageId,
      });
      return;
    }

    const now = Date.now();
    const fallbackId = `tbot-fallback-${payload.clientMessageId}`;
    callbacks.onPeerMessage({
      id: fallbackId,
      clientMessageId: fallbackId,
      conversationId: payload.conversationId,
      senderId: peer.id,
      sender: 'peer',
      sequenceNo: streamSequence ?? ++sequenceCounter,
      type: 'text',
      text: classified.message,
      timestamp: formatChatTime(new Date(now)),
      createdAt: now,
      isFallback: true,
      errorCode: classified.code,
      retryClientMessageId: payload.clientMessageId,
    });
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
    ...(payload.authHeaders ?? {}),
  };

  if (!isGuest && payload.accessToken && !headers.Authorization) {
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
    if (payload.backendConversationId) {
      formData.append('conversationId', payload.backendConversationId);
    }
    formData.append('clientMessageId', payload.clientMessageId);
    formData.append('stream_tokens', 'true');
    formData.append('capabilities', JSON.stringify(capabilities));
    formData.append('files', payload.attachmentFile);
    body = formData;
  } else {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({
      message: payload.text,
      user_id: payload.senderId,
      session_id: payload.sessionId,
      conversationId: payload.backendConversationId ?? undefined,
      clientMessageId: payload.clientMessageId,
      attachments: [],
      stream_tokens: true,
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
          if (event.conversationId) {
            callbacks.onConversationBound?.(event.conversationId);
          }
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
        case 'content_block': {
          if (event.index !== streamedBlocks.length || event.catalogId !== TBOT_CATALOG_ID) break;
          markAccepted();
          streamMessageId = event.messageId;
          streamedBlocks.push(event.block);
          streamSequence ??= ++sequenceCounter;
          callbacks.onPeerMessage({
            id: event.messageId, clientMessageId: event.messageId,
            conversationId: payload.conversationId, senderId: peer.id, sender: 'peer',
            sequenceNo: streamSequence, type: 'text',
            text: streamedBlocks.filter(block => block.type === 'markdown').map(block => block.text).join('\n\n') || 'Nội dung tương tác',
            contentBlocks: [...streamedBlocks], catalogId: event.catalogId, catalogHash: event.catalogHash,
            timestamp: formatChatTime(new Date()), createdAt: Date.now(),
          });
          break;
        }
        case 'final': {
          markAccepted();
          if (!event.content.trim() && !event.contentBlocks?.length) break;
          hasReceivedFinal = true;
          callbacks.onPeerTyping(false);
          callbacks.onPeerStatus('COMPLETED', '');
          const replySeq = streamSequence ?? ++sequenceCounter;
          const createdAtMs = event.createdAt ? Date.parse(event.createdAt) || Date.now() : Date.now();
          const messageId = event.messageId || `tbot-${payload.clientMessageId}`;
          const normalizedCode = normalizeChatErrorCode(event.errorCode) ?? undefined;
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
            templates: event.templates,
            catalogId: event.catalogId,
            catalogHash: event.catalogHash,
            timestamp: formatChatTime(new Date(createdAtMs)),
            createdAt: createdAtMs,
            isFallback: Boolean(event.fallbackUsed),
            errorCode: normalizedCode,
            retryClientMessageId: event.fallbackUsed ? payload.clientMessageId : undefined,
          });
          break;
        }
        case 'error': {
          if (event.code) {
            lastSseErrorCode = event.code;
          }
          break;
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
    if (!hasReceivedFinal && !signal.aborted) {
      throw new InvalidChatResponseError('Stream ended without final response');
    }
  } catch (error) {
    if (signal.aborted) return;
    emitGracefulFallback(error);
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
  authHeaders?: Record<string, string>;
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
    ...(input.authHeaders ?? {}),
  };
  if (!isGuest && input.accessToken && !headers.Authorization) headers.Authorization = `Bearer ${input.accessToken}`;
  const response = await fetch(url, {
    method: 'POST', headers, signal: input.signal,
    body: JSON.stringify({
      version: '1.0', sessionId: input.sessionId, conversationId: input.conversationId,
      eventId: input.event.eventId ?? crypto.randomUUID(),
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
  if (parsed.catalogId && parsed.catalogId !== TBOT_CATALOG_ID) throw new Error('A2UI catalog mismatch');
  return parsed;
}

export async function fetchA2uiTemplate(input: {
  templateId: string;
  version?: string;
  accessToken?: string | null;
  guestTenantId?: string;
  tenantId?: string | null;
  userId?: string | null;
  authHeaders?: Record<string, string>;
  signal?: AbortSignal;
}): Promise<CompiledTemplateBundle> {
  const isGuest = Boolean(input.guestTenantId);
  const query = input.version ? `?version=${encodeURIComponent(input.version)}` : '';
  const url = `${envConfig.agentApiUrl}/api/v1/agent/a2ui/templates/${encodeURIComponent(input.templateId)}${query}`;
  const headers: Record<string, string> = {
    'X-Tenant-Id': input.guestTenantId || input.tenantId || envConfig.defaultTenantId,
    'X-User-Id': isGuest ? 'guest-visitor' : (input.userId || 'user'),
    ...(input.authHeaders ?? {}),
  };
  if (!isGuest && input.accessToken && !headers.Authorization) {
    headers.Authorization = `Bearer ${input.accessToken}`;
  }
  const response = await fetch(url, { method: 'GET', headers, signal: input.signal });
  if (!response.ok) {
    throw new Error(`Không tải được biểu mẫu (${response.status}).`);
  }
  return compiledTemplateBundleSchema.parse(await response.json());
}
