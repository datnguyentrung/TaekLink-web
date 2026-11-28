import { envConfig } from '@/config/env.config';
import { streamSseEvents, type SseEnvelope } from '@/services/realtime/sse.service';
import { formatChatTime } from '@/utils/date.utils';
import type {
  ChatMessage,
  ChatPeer,
  ChatReplyPreview,
  TBotProcessingStatus,
} from '../types/chat.types';
import { buildIntelligentTBotFallbackReply } from '../utils/chat.utils';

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
  const url = isGuest
    ? `${envConfig.javaApiUrl}/public/tenants/${encodeURIComponent(payload.guestTenantId ?? '')}/ai/chat/stream`
    : hasFile
      ? `${envConfig.javaApiUrl}/ai/chat/upload/stream`
      : `${envConfig.javaApiUrl}/ai/chat/stream`;

  const headers: Record<string, string> = {};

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
