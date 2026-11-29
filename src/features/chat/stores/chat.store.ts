import { create } from 'zustand';
import { STORAGE_KEYS } from '@/constants/storage.constants';
import { localStorageService } from '@/services/storage/local-storage.service';
import { truncateText } from '@/utils/string.utils';
import { TBOT_PEER } from '../constants/chat.constants';
import type {
  ChatMessage,
  ChatThread,
  ConversationMemberState,
  MessageReactionEmoji,
} from '../types/chat.types';
import { advanceCursor, advanceMessageStatus } from '../utils/chat.utils';

function createInitialPeerState(conversationId: string): ConversationMemberState {
  return {
    conversationId,
    userId: TBOT_PEER.id,
    deliveredCursor: 0,
    readCursor: 0,
    readReceiptEnabled: true,
  };
}

function createEmptyInitialThread(): ChatThread {
  const now = Date.now();
  const id = `thread-${now}`;
  return {
    id,
    title: 'Cuộc trò chuyện mới',
    sessionId: null,
    createdAt: now,
    updatedAt: now,
    messages: [],
    peerState: {
      conversationId: `conv-${id}`,
      userId: TBOT_PEER.id,
      deliveredCursor: 0,
      readCursor: 0,
      readReceiptEnabled: true,
    },
  };
}

function loadInitialThreads(): ChatThread[] {
  const saved = localStorageService.get<ChatThread[] | null>(STORAGE_KEYS.CHAT_THREADS, null);
  if (saved && Array.isArray(saved) && saved.length > 0) {
    return saved;
  }
  const seed = [createEmptyInitialThread()];
  localStorageService.set(STORAGE_KEYS.CHAT_THREADS, seed);
  return seed;
}

type ChatThreadsState = {
  threads: ChatThread[];
  activeThreadId: string;
  createNewThread: () => string;
  selectThread: (threadId: string) => void;
  deleteThread: (threadId: string) => void;
  renameThread: (threadId: string, title: string) => void;
  resetActiveThread: () => void;
  bindSessionId: (threadId: string, sessionId: string) => void;
  appendMessage: (threadId: string, message: ChatMessage) => void;
  acknowledgeMessage: (
    threadId: string,
    ack: {
      serverMessageId: string;
      clientMessageId: string;
      sequenceNo: number;
      serverAcceptedAt: number;
    },
  ) => void;
  markMessageFailed: (threadId: string, clientMessageId: string) => void;
  prepareRetryMessage: (threadId: string, clientMessageId: string) => ChatMessage | null;
  updateDeliveryCursor: (threadId: string, deliveredCursor: number, deliveredAt: number) => void;
  updateReadCursor: (threadId: string, readCursor: number, readAt: number) => void;
  toggleMessageReaction: (threadId: string, messageId: string, emoji: MessageReactionEmoji) => void;
  recallMessage: (threadId: string, messageId: string) => void;
};

const initialThreads = loadInitialThreads();
const initialActiveId =
  localStorageService.get<string | null>(STORAGE_KEYS.ACTIVE_THREAD_ID, null) ??
  initialThreads[0].id;

function persistThreads(threads: ChatThread[], activeThreadId?: string) {
  localStorageService.set(STORAGE_KEYS.CHAT_THREADS, threads);
  if (activeThreadId) {
    localStorageService.set(STORAGE_KEYS.ACTIVE_THREAD_ID, activeThreadId);
  }
}

export const useChatStore = create<ChatThreadsState>((set, get) => ({
  threads: initialThreads,
  activeThreadId: initialThreads.some((t) => t.id === initialActiveId)
    ? initialActiveId
    : initialThreads[0].id,

  createNewThread: () => {
    const existingEmpty = get().threads.find((t) => t.messages.length === 0);
    if (existingEmpty) {
      localStorageService.set(STORAGE_KEYS.ACTIVE_THREAD_ID, existingEmpty.id);
      set({ activeThreadId: existingEmpty.id });
      return existingEmpty.id;
    }

    const now = Date.now();
    const id = `thread-${now}-${Math.random().toString(36).slice(2, 7)}`;
    const newThread: ChatThread = {
      id,
      title: 'Cuộc trò chuyện mới',
      sessionId: null,
      createdAt: now,
      updatedAt: now,
      messages: [],
      peerState: createInitialPeerState(`conv-${id}`),
    };
    const nextThreads = [newThread, ...get().threads];
    persistThreads(nextThreads, id);
    set({ threads: nextThreads, activeThreadId: id });
    return id;
  },

  selectThread: (threadId) => {
    if (!get().threads.some((t) => t.id === threadId)) return;
    localStorageService.set(STORAGE_KEYS.ACTIVE_THREAD_ID, threadId);
    set({ activeThreadId: threadId });
  },

  deleteThread: (threadId) => {
    const remaining = get().threads.filter((t) => t.id !== threadId);
    if (remaining.length === 0) {
      const now = Date.now();
      const fallbackId = `thread-${now}`;
      const fallback: ChatThread = {
        id: fallbackId,
        title: 'Cuộc trò chuyện mới',
        sessionId: null,
        createdAt: now,
        updatedAt: now,
        messages: [],
        peerState: createInitialPeerState(`conv-${fallbackId}`),
      };
      persistThreads([fallback], fallbackId);
      set({ threads: [fallback], activeThreadId: fallbackId });
      return;
    }

    const nextActiveId =
      get().activeThreadId === threadId ? remaining[0].id : get().activeThreadId;
    persistThreads(remaining, nextActiveId);
    set({ threads: remaining, activeThreadId: nextActiveId });
  },

  renameThread: (threadId, title) => {
    const cleaned = title.trim();
    if (!cleaned) return;
    const nextThreads = get().threads.map((t) =>
      t.id === threadId ? { ...t, title: cleaned, updatedAt: Date.now() } : t,
    );
    persistThreads(nextThreads);
    set({ threads: nextThreads });
  },

  resetActiveThread: () => {
    const activeId = get().activeThreadId;
    const now = Date.now();
    const nextThreads = get().threads.map((t) =>
      t.id === activeId
        ? {
            ...t,
            title: 'Cuộc trò chuyện mới',
            sessionId: null,
            updatedAt: now,
            messages: [],
            peerState: createInitialPeerState(`conv-${activeId}`),
          }
        : t,
    );
    persistThreads(nextThreads);
    set({ threads: nextThreads });
  },

  bindSessionId: (threadId, sessionId) => {
    const nextThreads = get().threads.map((t) =>
      t.id === threadId ? { ...t, sessionId } : t,
    );
    persistThreads(nextThreads);
    set({ threads: nextThreads });
  },

  appendMessage: (threadId, message) => {
    const nextThreads = get().threads.map((t) => {
      if (t.id !== threadId) return t;
      if (
        t.messages.some(
          (m) => m.id === message.id || m.clientMessageId === message.clientMessageId,
        )
      ) {
        return t;
      }
      const isFirstUserMessage =
        message.sender === 'user' &&
        !t.messages.some((m) => m.sender === 'user') &&
        t.title === 'Cuộc trò chuyện mới';
      const nextTitle =
        isFirstUserMessage && message.text.trim()
          ? truncateText(message.text, 38)
          : t.title;
      return {
        ...t,
        title: nextTitle,
        updatedAt: Date.now(),
        messages: [...t.messages, message],
      };
    });
    persistThreads(nextThreads);
    set({ threads: nextThreads });
  },

  acknowledgeMessage: (threadId, ack) => {
    const nextThreads = get().threads.map((t) => {
      if (t.id !== threadId) return t;
      return {
        ...t,
        messages: t.messages.map((m) =>
          m.clientMessageId === ack.clientMessageId
            ? {
                ...m,
                id: ack.serverMessageId,
                sequenceNo: ack.sequenceNo,
                serverAcceptedAt: ack.serverAcceptedAt,
                status: advanceMessageStatus(m.status, 'SENT'),
              }
            : m,
        ),
      };
    });
    persistThreads(nextThreads);
    set({ threads: nextThreads });
  },

  markMessageFailed: (threadId, clientMessageId) => {
    const nextThreads = get().threads.map((t) => {
      if (t.id !== threadId) return t;
      return {
        ...t,
        messages: t.messages.map((m) =>
          m.clientMessageId === clientMessageId
            ? { ...m, status: advanceMessageStatus(m.status, 'FAILED') }
            : m,
        ),
      };
    });
    persistThreads(nextThreads);
    set({ threads: nextThreads });
  },

  prepareRetryMessage: (threadId, clientMessageId) => {
    const thread = get().threads.find((t) => t.id === threadId);
    if (!thread) return null;
    const target = thread.messages.find(
      (m) => m.clientMessageId === clientMessageId && m.status === 'FAILED',
    );
    if (!target) return null;

    const cleanedText = target.text.replace(/\s*\[fail\]\s*/g, ' ').trim();
    const retried: ChatMessage = {
      ...target,
      text: cleanedText || target.text,
      status: 'SENDING',
    };

    const nextThreads = get().threads.map((t) =>
      t.id === threadId
        ? {
            ...t,
            messages: t.messages.map((m) =>
              m.clientMessageId === clientMessageId ? retried : m,
            ),
          }
        : t,
    );
    persistThreads(nextThreads);
    set({ threads: nextThreads });
    return retried;
  },

  updateDeliveryCursor: (threadId, deliveredCursor, deliveredAt) => {
    const nextThreads = get().threads.map((t) => {
      if (t.id !== threadId) return t;
      const nextCursor = advanceCursor(t.peerState.deliveredCursor, deliveredCursor);
      return {
        ...t,
        peerState: {
          ...t.peerState,
          deliveredCursor: nextCursor,
          deliveredAt,
        },
        messages: t.messages.map((m) =>
          m.sender === 'user' && m.sequenceNo != null && m.sequenceNo <= nextCursor
            ? {
                ...m,
                deliveredAt: m.deliveredAt ?? deliveredAt,
                status: advanceMessageStatus(m.status, 'DELIVERED'),
              }
            : m,
        ),
      };
    });
    persistThreads(nextThreads);
    set({ threads: nextThreads });
  },

  updateReadCursor: (threadId, readCursor, readAt) => {
    const nextThreads = get().threads.map((t) => {
      if (t.id !== threadId) return t;
      const nextRead = advanceCursor(t.peerState.readCursor, readCursor);
      const nextDelivered = advanceCursor(t.peerState.deliveredCursor, nextRead);
      return {
        ...t,
        peerState: {
          ...t.peerState,
          deliveredCursor: nextDelivered,
          readCursor: nextRead,
          readAt,
        },
        messages: t.messages.map((m) =>
          m.sender === 'user' && m.sequenceNo != null && m.sequenceNo <= nextRead
            ? {
                ...m,
                deliveredAt: m.deliveredAt ?? readAt,
                readAt: m.readAt ?? readAt,
                status: advanceMessageStatus(m.status, 'READ'),
              }
            : m,
        ),
      };
    });
    persistThreads(nextThreads);
    set({ threads: nextThreads });
  },

  toggleMessageReaction: (threadId, messageId, emoji) => {
    const nextThreads = get().threads.map((t) => {
      if (t.id !== threadId) return t;
      return {
        ...t,
        messages: t.messages.map((m) => {
          if (m.id !== messageId || m.isRecalled) return m;
          const existing = m.reactions ?? [];
          const next = existing.includes(emoji)
            ? existing.filter((item) => item !== emoji)
            : [...existing, emoji];
          return { ...m, reactions: next };
        }),
      };
    });
    persistThreads(nextThreads);
    set({ threads: nextThreads });
  },

  recallMessage: (threadId, messageId) => {
    const recalledAt = Date.now();
    const nextThreads = get().threads.map((t) => {
      if (t.id !== threadId) return t;
      return {
        ...t,
        messages: t.messages.map((m) =>
          m.id === messageId && m.sender === 'user'
            ? {
                ...m,
                text: 'Bạn đã thu hồi một tin nhắn',
                imageUri: undefined,
                attachmentName: undefined,
                reactions: undefined,
                recalledAt,
                isRecalled: true,
              }
            : m,
        ),
      };
    });
    persistThreads(nextThreads);
    set({ threads: nextThreads });
  },
}));
