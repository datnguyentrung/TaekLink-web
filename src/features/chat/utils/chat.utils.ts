import type {
  ChatMessage,
  ChatMessageStatus,
  ChatReceiptDisplay,
  ChatRenderItem,
  ConversationMemberState,
} from '../types/chat.types';

export const MESSAGE_GROUP_WINDOW_MS = 2 * 60 * 1000;

const STATUS_RANK: Record<ChatMessageStatus, number> = {
  FAILED: 0,
  SENDING: 1,
  SENT: 2,
  DELIVERED: 3,
  READ: 4,
};

export function canTransitionStatus(
  from: ChatMessageStatus | undefined,
  to: ChatMessageStatus,
): boolean {
  if (!from) return true;
  if (from === to) return true;
  if (from === 'FAILED') return to === 'SENDING';
  if (from === 'SENDING') return to === 'SENT' || to === 'FAILED';
  return STATUS_RANK[to] > STATUS_RANK[from];
}

export function advanceMessageStatus(
  current: ChatMessageStatus | undefined,
  next: ChatMessageStatus,
): ChatMessageStatus {
  if (!current) return next;
  return canTransitionStatus(current, next) ? next : current;
}

export function advanceCursor(current: number, next: number): number {
  return next > current ? next : current;
}

export function formatReceiptLabel(status: ChatMessageStatus): string {
  switch (status) {
    case 'SENDING':
      return 'Đang gửi…';
    case 'FAILED':
      return 'Không gửi được · Chạm để thử lại';
    case 'SENT':
      return 'Đã gửi';
    case 'DELIVERED':
      return 'Đã nhận';
    case 'READ':
      return 'Đã xem';
  }
}

export function resolveEffectiveOutgoingStatus(
  message: ChatMessage,
  peerState?: ConversationMemberState,
): ChatMessageStatus {
  const baseStatus = message.status ?? 'SENT';
  if (baseStatus === 'SENDING' || baseStatus === 'FAILED') {
    return baseStatus;
  }

  if (message.sequenceNo != null && peerState) {
    if (peerState.readReceiptEnabled && message.sequenceNo <= peerState.readCursor) {
      return advanceMessageStatus(baseStatus, 'READ');
    }
    if (message.sequenceNo <= peerState.deliveredCursor) {
      return advanceMessageStatus(baseStatus, 'DELIVERED');
    }
  }

  return baseStatus;
}

export function computeReceiptMap(
  messages: readonly ChatMessage[],
  peerState?: ConversationMemberState,
): Map<string, ChatReceiptDisplay> {
  const result = new Map<string, ChatReceiptDisplay>();
  let latestOutgoingIndex = -1;
  let lastPeerIndex = -1;

  for (let i = 0; i < messages.length; i += 1) {
    const msg = messages[i];
    if (msg.sender === 'peer' && msg.type !== 'system') {
      lastPeerIndex = i;
    }
    if (msg.sender === 'user' && !msg.isRecalled) {
      latestOutgoingIndex = i;
      const effective = resolveEffectiveOutgoingStatus(msg, peerState);
      if (effective === 'FAILED' || effective === 'SENDING') {
        result.set(msg.id, {
          status: effective,
          label: formatReceiptLabel(effective),
          isError: effective === 'FAILED',
        });
      }
    }
  }

  if (latestOutgoingIndex === -1) return result;

  const latestOutgoing = messages[latestOutgoingIndex];
  const latestEffective = resolveEffectiveOutgoingStatus(latestOutgoing, peerState);
  const peerRepliedAfterLatest = lastPeerIndex > latestOutgoingIndex;

  if (latestEffective !== 'FAILED' && latestEffective !== 'SENDING') {
    const shouldHideReadBecausePeerReplied =
      latestEffective === 'READ' && peerRepliedAfterLatest;

    if (!shouldHideReadBecausePeerReplied) {
      result.set(latestOutgoing.id, {
        status: latestEffective,
        label: formatReceiptLabel(latestEffective),
        isError: false,
      });
    }
  }

  return result;
}

export function buildChatRenderItems(
  messages: readonly ChatMessage[],
  peerState?: ConversationMemberState,
): ChatRenderItem[] {
  const receiptMap = computeReceiptMap(messages, peerState);

  return messages.map((message, index) => {
    const prev = index > 0 ? messages[index - 1] : undefined;
    const next = index < messages.length - 1 ? messages[index + 1] : undefined;

    const sameSenderAsPrev =
      Boolean(prev) &&
      prev!.sender === message.sender &&
      prev!.type !== 'system' &&
      message.type !== 'system' &&
      message.createdAt - prev!.createdAt <= MESSAGE_GROUP_WINDOW_MS;

    const sameSenderAsNext =
      Boolean(next) &&
      next!.sender === message.sender &&
      next!.type !== 'system' &&
      message.type !== 'system' &&
      next!.createdAt - message.createdAt <= MESSAGE_GROUP_WINDOW_MS;

    const showTimeSeparator =
      !prev || message.createdAt - prev.createdAt > MESSAGE_GROUP_WINDOW_MS;

    return {
      message,
      isClusterStart: !sameSenderAsPrev,
      isClusterEnd: !sameSenderAsNext,
      showTimeSeparator,
      receipt: receiptMap.get(message.id) ?? null,
    };
  });
}

