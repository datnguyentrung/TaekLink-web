import { formatChatTime } from '@/utils/date.utils';
import { TBOT_PEER } from '../constants/chat.constants';
import type { ChatMessage, ChatThread } from '../types/chat.types';
import type {
  BackendChatConversation,
  BackendChatMessage,
} from './chat-persistence.api';

export function mapBackendConversation(conv: BackendChatConversation): ChatThread {
  const createdAt = new Date(conv.createdAt).getTime() || Date.now();
  const updatedAt = new Date(conv.updatedAt).getTime() || createdAt;
  return {
    id: conv.id,
    title: conv.title,
    sessionId: conv.id,
    createdAt,
    updatedAt,
    expiresAt: conv.expiresAt ? new Date(conv.expiresAt).getTime() : null,
    isLoaded: false,
    messages: [],
    peerState: {
      conversationId: conv.id,
      userId: TBOT_PEER.id,
      deliveredCursor: 0,
      readCursor: 0,
      readReceiptEnabled: true,
    },
  };
}

export function mapBackendMessage(
  msg: BackendChatMessage,
  currentActorId: string,
): ChatMessage {
  const createdAt = new Date(msg.createdAt).getTime() || Date.now();
  const isUser = msg.role === 'USER';
  const blocks = msg.uiPayload?.contentBlocks;
  const status =
    msg.status === 'FAILED' || msg.status === 'CANCELLED'
      ? 'FAILED'
      : msg.status === 'PENDING'
        ? 'SENDING'
        : 'READ';

  return {
    id: msg.id,
    clientMessageId: msg.clientMessageId || msg.id,
    conversationId: msg.conversationId,
    senderId: isUser ? currentActorId : TBOT_PEER.id,
    sender: isUser ? 'user' : 'peer',
    sequenceNo: msg.sequenceNo,
    type: 'text',
    text: msg.content || (msg.errorMessage ?? ''),
    contentBlocks: Array.isArray(blocks) ? blocks : undefined,
    templates: msg.uiPayload?.templates ?? undefined,
    catalogId: msg.uiPayload?.catalogId,
    catalogHash: msg.uiPayload?.catalogHash,
    timestamp: formatChatTime(new Date(createdAt)),
    createdAt,
    status,
    isHistorical: true,
  };
}
