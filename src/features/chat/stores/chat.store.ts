import { create } from 'zustand';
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

export function createDraftThread(): ChatThread {
  const now = Date.now();
  const id = `draft-${now}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    title: 'Cuộc trò chuyện mới',
    sessionId: null,
    createdAt: now,
    updatedAt: now,
    isLoaded: true,
    messages: [],
    peerState: createInitialPeerState(id),
  };
}

export function isDraftThreadId(threadId: string | null | undefined): boolean {
  return Boolean(threadId && threadId.startsWith('draft-'));
}

type ChatThreadsState = {
  threads: ChatThread[];
  draftThread: ChatThread;
  activeThreadId: string;
  isLoadingThreads: boolean;
  isLoadingMessages: boolean;
  hasMoreThreads: boolean;
  threadsOffset: number;

  setLoadingThreads: (loading: boolean) => void;
  setLoadingMessages: (loading: boolean) => void;
  setThreads: (threads: ChatThread[], hasMore: boolean, nextOffset: number) => void;
  appendThreads: (threads: ChatThread[], hasMore: boolean, nextOffset: number) => void;
  setThreadMessages: (threadId: string, messages: ChatMessage[], title?: string) => void;
  promoteDraftThread: (draftId: string, conversationId: string) => void;
  clearAll: () => void;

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

const initialDraft = createDraftThread();

export const useChatStore = create<ChatThreadsState>((set, get) => ({
  threads: [],
  draftThread: initialDraft,
  activeThreadId: initialDraft.id,
  isLoadingThreads: false,
  isLoadingMessages: false,
  hasMoreThreads: false,
  threadsOffset: 0,

  setLoadingThreads: (loading) => set({ isLoadingThreads: loading }),
  setLoadingMessages: (loading) => set({ isLoadingMessages: loading }),

  setThreads: (incoming, hasMore, nextOffset) => {
    set((state) => {
      const existingById = new Map(state.threads.map((t) => [t.id, t]));
      const merged = incoming.map((item) => {
        const prev = existingById.get(item.id);
        if (prev && prev.isLoaded && prev.messages.length > 0) {
          return {
            ...item,
            isLoaded: true,
            messages: prev.messages,
            peerState: prev.peerState,
          };
        }
        return item;
      });
      return {
        threads: merged,
        hasMoreThreads: hasMore,
        threadsOffset: nextOffset,
      };
    });
  },

  appendThreads: (incoming, hasMore, nextOffset) => {
    set((state) => {
      const existingIds = new Set(state.threads.map((t) => t.id));
      const additions = incoming.filter((t) => !existingIds.has(t.id));
      return {
        threads: [...state.threads, ...additions],
        hasMoreThreads: hasMore,
        threadsOffset: nextOffset,
      };
    });
  },

  setThreadMessages: (threadId, messages, title) => {
    set((state) => ({
      threads: state.threads.map((t) =>
        t.id === threadId
          ? {
              ...t,
              title: title ?? t.title,
              isLoaded: true,
              messages,
            }
          : t,
      ),
    }));
  },

  promoteDraftThread: (draftId, conversationId) => {
    set((state) => {
      const target =
        state.draftThread.id === draftId
          ? state.draftThread
          : state.threads.find((t) => t.id === draftId);
      if (!target) return state;

      const promoted: ChatThread = {
        ...target,
        id: conversationId,
        sessionId: conversationId,
        isLoaded: true,
        messages: target.messages.map((m) => ({ ...m, conversationId })),
        peerState: { ...target.peerState, conversationId },
      };

      const withoutDup = state.threads.filter((t) => t.id !== conversationId && t.id !== draftId);
      const nextDraft =
        state.draftThread.id === draftId ? createDraftThread() : state.draftThread;

      return {
        threads: [promoted, ...withoutDup],
        draftThread: nextDraft,
        activeThreadId:
          state.activeThreadId === draftId ? conversationId : state.activeThreadId,
      };
    });
  },

  clearAll: () => {
    const freshDraft = createDraftThread();
    set({
      threads: [],
      draftThread: freshDraft,
      activeThreadId: freshDraft.id,
      isLoadingThreads: false,
      isLoadingMessages: false,
      hasMoreThreads: false,
      threadsOffset: 0,
    });
  },

  createNewThread: () => {
    const freshDraft = createDraftThread();
    set({
      draftThread: freshDraft,
      activeThreadId: freshDraft.id,
    });
    return freshDraft.id;
  },

  selectThread: (threadId) => {
    const state = get();
    if (state.draftThread.id === threadId || state.threads.some((t) => t.id === threadId)) {
      set({ activeThreadId: threadId });
    }
  },

  deleteThread: (threadId) => {
    set((state) => {
      const remaining = state.threads.filter((t) => t.id !== threadId);
      const nextActiveId =
        state.activeThreadId === threadId
          ? (remaining[0]?.id ?? state.draftThread.id)
          : state.activeThreadId;
      return { threads: remaining, activeThreadId: nextActiveId };
    });
  },

  renameThread: (threadId, title) => {
    const cleaned = title.trim();
    if (!cleaned) return;
    set((state) => ({
      threads: state.threads.map((t) =>
        t.id === threadId ? { ...t, title: cleaned, updatedAt: Date.now() } : t,
      ),
    }));
  },

  resetActiveThread: () => {
    const freshDraft = createDraftThread();
    set({ draftThread: freshDraft, activeThreadId: freshDraft.id });
  },

  bindSessionId: (threadId, sessionId) => {
    set((state) => {
      if (state.draftThread.id === threadId) {
        return { draftThread: { ...state.draftThread, sessionId } };
      }
      return {
        threads: state.threads.map((t) =>
          t.id === threadId ? { ...t, sessionId } : t,
        ),
      };
    });
  },

  appendMessage: (threadId, message) => {
    const updateThread = (t: ChatThread): ChatThread => {
      if (
        t.messages.some(
          (m) => m.id === message.id || m.clientMessageId === message.clientMessageId,
        )
      ) {
        if (message.sender === 'peer') {
          return {
            ...t,
            messages: t.messages.map((existing) =>
              existing.id === message.id ? { ...existing, ...message } : existing,
            ),
          };
        }
        return t;
      }
      const isFirstUserMessage =
        message.sender === 'user' &&
        !t.messages.some((m) => m.sender === 'user') &&
        t.title === 'Cuộc trò chuyện mới';
      const nextTitle =
        isFirstUserMessage && message.text.trim()
          ? truncateText(message.text, 55)
          : t.title;
      return {
        ...t,
        title: nextTitle,
        updatedAt: Date.now(),
        messages: [...t.messages, message],
      };
    };

    set((state) => {
      if (state.draftThread.id === threadId) {
        return { draftThread: updateThread(state.draftThread) };
      }
      return {
        threads: state.threads.map((t) => (t.id === threadId ? updateThread(t) : t)),
      };
    });
  },

  acknowledgeMessage: (threadId, ack) => {
    const updateThread = (t: ChatThread): ChatThread => ({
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
    });

    set((state) => {
      if (state.draftThread.id === threadId) {
        return { draftThread: updateThread(state.draftThread) };
      }
      return {
        threads: state.threads.map((t) => (t.id === threadId ? updateThread(t) : t)),
      };
    });
  },

  markMessageFailed: (threadId, clientMessageId) => {
    const updateThread = (t: ChatThread): ChatThread => ({
      ...t,
      messages: t.messages.map((m) =>
        m.clientMessageId === clientMessageId ? { ...m, status: 'FAILED' } : m,
      ),
    });

    set((state) => {
      if (state.draftThread.id === threadId) {
        return { draftThread: updateThread(state.draftThread) };
      }
      return {
        threads: state.threads.map((t) => (t.id === threadId ? updateThread(t) : t)),
      };
    });
  },

  prepareRetryMessage: (threadId, clientMessageId) => {
    const state = get();
    const thread =
      state.draftThread.id === threadId
        ? state.draftThread
        : state.threads.find((t) => t.id === threadId);
    const target = thread?.messages.find((m) => m.clientMessageId === clientMessageId) ?? null;
    if (!target) return null;

    const now = Date.now();
    const fallbackId = `tbot-fallback-${clientMessageId}`;
    const updateThread = (t: ChatThread): ChatThread => ({
      ...t,
      messages: t.messages
        .filter(
          (m) =>
            m.id !== fallbackId &&
            m.retryClientMessageId !== clientMessageId,
        )
        .map((m) =>
          m.clientMessageId === clientMessageId
            ? { ...m, status: 'SENDING', createdAt: now }
            : m,
        ),
    });

    set((s) =>
      s.draftThread.id === threadId
        ? { draftThread: updateThread(s.draftThread) }
        : { threads: s.threads.map((t) => (t.id === threadId ? updateThread(t) : t)) },
    );

    return { ...target, status: 'SENDING', createdAt: now };
  },

  updateDeliveryCursor: (threadId, deliveredCursor, deliveredAt) => {
    const updateThread = (t: ChatThread): ChatThread => {
      const nextCursor = advanceCursor(t.peerState.deliveredCursor, deliveredCursor);
      return {
        ...t,
        peerState: { ...t.peerState, deliveredCursor: nextCursor, deliveredAt },
        messages: t.messages.map((m) => {
          if (m.sender !== 'user' || !m.sequenceNo || m.sequenceNo > nextCursor) return m;
          return {
            ...m,
            deliveredAt: m.deliveredAt ?? deliveredAt,
            status: advanceMessageStatus(m.status, 'DELIVERED'),
          };
        }),
      };
    };

    set((state) =>
      state.draftThread.id === threadId
        ? { draftThread: updateThread(state.draftThread) }
        : { threads: state.threads.map((t) => (t.id === threadId ? updateThread(t) : t)) },
    );
  },

  updateReadCursor: (threadId, readCursor, readAt) => {
    const updateThread = (t: ChatThread): ChatThread => {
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
        messages: t.messages.map((m) => {
          if (m.sender !== 'user' || !m.sequenceNo || m.sequenceNo > nextRead) return m;
          return {
            ...m,
            deliveredAt: m.deliveredAt ?? readAt,
            readAt: m.readAt ?? readAt,
            status: advanceMessageStatus(m.status, 'READ'),
          };
        }),
      };
    };

    set((state) =>
      state.draftThread.id === threadId
        ? { draftThread: updateThread(state.draftThread) }
        : { threads: state.threads.map((t) => (t.id === threadId ? updateThread(t) : t)) },
    );
  },

  toggleMessageReaction: (threadId, messageId, emoji) => {
    const updateThread = (t: ChatThread): ChatThread => ({
      ...t,
      messages: t.messages.map((m) => {
        if (m.id !== messageId) return m;
        const current = m.reactions ?? [];
        const next = current.includes(emoji)
          ? current.filter((item) => item !== emoji)
          : [...current, emoji];
        return { ...m, reactions: next };
      }),
    });

    set((state) =>
      state.draftThread.id === threadId
        ? { draftThread: updateThread(state.draftThread) }
        : { threads: state.threads.map((t) => (t.id === threadId ? updateThread(t) : t)) },
    );
  },

  recallMessage: (threadId, messageId) => {
    const recalledAt = Date.now();
    const updateThread = (t: ChatThread): ChatThread => ({
      ...t,
      messages: t.messages.map((m) =>
        m.id === messageId
          ? {
              ...m,
              isRecalled: true,
              recalledAt,
              text: 'Tin nhắn đã được thu hồi',
              imageUri: undefined,
            }
          : m,
      ),
    });

    set((state) =>
      state.draftThread.id === threadId
        ? { draftThread: updateThread(state.draftThread) }
        : { threads: state.threads.map((t) => (t.id === threadId ? updateThread(t) : t)) },
    );
  },
}));
