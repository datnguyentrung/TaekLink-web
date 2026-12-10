import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  selectCurrentTenantId,
  selectCurrentUserId,
  useAuthStore,
} from '@/features/auth';
import { formatChatTime } from '@/utils/date.utils';
import { readFileAsDataUrl } from '@/utils/file.utils';
import { TBOT_PEER } from '../constants/chat.constants';
import { dispatchA2uiAction, dispatchChatMessageStream, syncInteractionLifecycle } from '../services/chat.service';
import type { InteractionEvent } from '../generative-ui/types';
import { useChatStore } from '../stores/chat.store';
import type {
  ChatMessage,
  ChatQuickAction,
  ChatReplyPreview,
  MessageReactionEmoji,
} from '../types/chat.types';
import { buildChatRenderItems } from '../utils/chat.utils';

function createClientMessageId(): string {
  return `client-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export type ChatSessionOptions = {
  guestTenantId?: string;
};

const INITIAL_PROCESSING_STATUS = 'TBot đang xử lý...';

export function useChatSession(options: ChatSessionOptions = {}) {
  const currentUserId = useAuthStore(selectCurrentUserId);
  const currentTenantId = useAuthStore(selectCurrentTenantId);
  const accessToken = useAuthStore((state) => state.accessToken);
  const isGuest = Boolean(options.guestTenantId);
  const effectiveTenantId = options.guestTenantId ?? currentTenantId;
  const effectiveUserId = isGuest ? `guest-${options.guestTenantId}` : currentUserId;

  const threads = useChatStore((state) => state.threads);
  const activeThreadId = useChatStore((state) => state.activeThreadId);
  const appendMessage = useChatStore((state) => state.appendMessage);
  const acknowledgeMessage = useChatStore((state) => state.acknowledgeMessage);
  const markMessageFailed = useChatStore((state) => state.markMessageFailed);
  const prepareRetryMessage = useChatStore((state) => state.prepareRetryMessage);
  const updateDeliveryCursor = useChatStore((state) => state.updateDeliveryCursor);
  const updateReadCursor = useChatStore((state) => state.updateReadCursor);
  const bindSessionId = useChatStore((state) => state.bindSessionId);
  const toggleMessageReaction = useChatStore((state) => state.toggleMessageReaction);
  const recallMessageInStore = useChatStore((state) => state.recallMessage);
  const resetActiveThread = useChatStore((state) => state.resetActiveThread);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? threads[0],
    [threads, activeThreadId],
  );

  useEffect(() => {
    if (!activeThread.sessionId || !activeThread.messages.some(message => message.contentBlocks?.some(block => block.type === 'a2ui'))) return;
    const controller = new AbortController();
    const sync = () => void syncInteractionLifecycle({
      sessionId: activeThread.sessionId!, conversationId: activeThread.id,
      accessToken, guestTenantId: options.guestTenantId,
      tenantId: effectiveTenantId, userId: effectiveUserId, signal: controller.signal,
    }).catch(() => undefined);
    sync();
    window.addEventListener('online', sync);
    return () => { controller.abort(); window.removeEventListener('online', sync); };
  }, [activeThread.sessionId, activeThread.id, activeThread.messages, accessToken, options.guestTenantId, effectiveTenantId, effectiveUserId]);

  const [draftText, setDraftText] = useState('');
  const [pendingImageUri, setPendingImageUri] = useState<string | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [replyingTo, setReplyingTo] = useState<ChatReplyPreview | null>(null);
  const [isPeerTyping, setIsPeerTyping] = useState(false);
  const [peerStatusMessage, setPeerStatusMessage] = useState<string | null>(null);
  const [showQuickActions, setShowQuickActions] = useState(true);
  const [selectedMessage, setSelectedMessage] = useState<ChatMessage | null>(null);
  const [infoMessage, setInfoMessage] = useState<ChatMessage | null>(null);
  const [expandedTimestampIds, setExpandedTimestampIds] = useState<Record<string, boolean>>({});

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [activeThread.id]);

  const dispatchToStream = useCallback(
    (message: ChatMessage, fileToUpload?: File | null) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      // Show feedback immediately, then replace it with the be-py SSE status.
      setIsPeerTyping(true);
      setPeerStatusMessage(INITIAL_PROCESSING_STATUS);

      const threadId = activeThread.id;
      void dispatchChatMessageStream(
        {
          clientMessageId: message.clientMessageId,
          conversationId: message.conversationId,
          senderId: message.senderId,
          tenantId: effectiveTenantId,
          sessionId: activeThread.sessionId,
          text: message.text,
          imageUri: message.imageUri,
          attachmentFile: fileToUpload,
          replyTo: message.replyTo,
          createdAt: message.createdAt,
          accessToken,
          guestTenantId: options.guestTenantId,
        },
        TBOT_PEER,
        {
          onAcknowledged: (ack) => acknowledgeMessage(threadId, ack),
          onSessionBound: (sessionId) => bindSessionId(threadId, sessionId),
          onDeliveryCursorUpdated: (cursor, at) => updateDeliveryCursor(threadId, cursor, at),
          onReadCursorUpdated: (cursor, at) => updateReadCursor(threadId, cursor, at),
          onPeerTyping: (typing) => {
            setIsPeerTyping(typing);
            if (!typing) setPeerStatusMessage(null);
          },
          onPeerStatus: (status, msg) => {
            if (status === 'COMPLETED' || status === 'FAILED') {
              setPeerStatusMessage(null);
              return;
            }
            setPeerStatusMessage(msg);
          },
          onPeerMessage: (incoming) => {
            setPeerStatusMessage(null);
            setIsPeerTyping(false);
            const now = Date.now();
            appendMessage(threadId, {
              ...incoming,
              deliveredAt: now,
              readAt: now,
            });
          },
          onFailed: (clientId) => {
            setIsPeerTyping(false);
            setPeerStatusMessage(null);
            markMessageFailed(threadId, clientId);
            toast.error('Không gửi được tin nhắn. Nhấn vào tin nhắn để thử lại.');
          },
        },
        controller.signal,
      );
    },
    [
      accessToken,
      acknowledgeMessage,
      activeThread.id,
      activeThread.sessionId,
      appendMessage,
      bindSessionId,
      effectiveTenantId,
      markMessageFailed,
      options.guestTenantId,
      updateDeliveryCursor,
      updateReadCursor,
    ],
  );

  const sendMessage = useCallback(
    (overrideText?: string) => {
      const text = (overrideText ?? draftText).trim();
      const imageUri = overrideText ? undefined : (pendingImageUri ?? undefined);
      const attachmentFile = overrideText ? null : pendingFile;
      if (!text && !imageUri && !attachmentFile) return;

      const now = Date.now();
      const clientMessageId = createClientMessageId();
      const conversationId = `conv-${activeThread.id}`;

      const optimisticMessage: ChatMessage = {
        id: clientMessageId,
        clientMessageId,
        conversationId,
        senderId: effectiveUserId,
        sender: 'user',
        type: imageUri && !text ? 'image' : 'text',
        text,
        timestamp: formatChatTime(new Date(now)),
        createdAt: now,
        status: 'SENDING',
        imageUri,
        attachmentName: attachmentFile?.name,
        replyTo: replyingTo ?? undefined,
      };

      appendMessage(activeThread.id, optimisticMessage);
      if (!overrideText) {
        setDraftText('');
        setPendingImageUri(null);
        setPendingFile(null);
      }
      setReplyingTo(null);

      dispatchToStream(optimisticMessage, attachmentFile);
    },
    [
      activeThread.id,
      appendMessage,
      effectiveUserId,
      dispatchToStream,
      draftText,
      pendingFile,
      pendingImageUri,
      replyingTo,
    ],
  );

  const retryMessage = useCallback(
    (clientMessageId: string) => {
      const retried = prepareRetryMessage(activeThread.id, clientMessageId);
      if (!retried) return;
      dispatchToStream(retried);
    },
    [activeThread.id, dispatchToStream, prepareRetryMessage],
  );

  const sendQuickAction = useCallback(
    (action: ChatQuickAction) => {
      sendMessage(action.prompt);
    },
    [sendMessage],
  );

  const attachFile = useCallback(async (file: File) => {
    setPendingFile(file);
    if (file.type.startsWith('image/')) {
      try {
        const dataUrl = await readFileAsDataUrl(file);
        setPendingImageUri(dataUrl);
      } catch {
        toast.error('Không thể tạo bản xem trước ảnh.');
      }
    } else {
      setPendingImageUri(null);
      toast.info(`Đã đính kèm tệp: ${file.name}`);
    }
  }, []);

  const clearPendingAttachment = useCallback(() => {
    setPendingImageUri(null);
    setPendingFile(null);
  }, []);

  const toggleTimestamp = useCallback((messageId: string) => {
    setExpandedTimestampIds((prev) => ({
      ...prev,
      [messageId]: !prev[messageId],
    }));
  }, []);

  const toggleReaction = useCallback(
    (messageId: string, emoji: MessageReactionEmoji) => {
      toggleMessageReaction(activeThread.id, messageId, emoji);
      setSelectedMessage(null);
    },
    [activeThread.id, toggleMessageReaction],
  );

  const startReply = useCallback((message: ChatMessage) => {
    if (message.isRecalled) return;
    setReplyingTo({
      messageId: message.id,
      senderName: message.sender === 'user' ? 'Bạn' : TBOT_PEER.name,
      snippet:
        message.text ||
        (message.imageUri ? '[Hình ảnh]' : message.attachmentName ?? 'Tin nhắn'),
    });
    setSelectedMessage(null);
  }, []);

  const copyMessage = useCallback(async (message: ChatMessage) => {
    if (message.isRecalled || !message.text) {
      setSelectedMessage(null);
      return;
    }
    try {
      await navigator.clipboard.writeText(message.text);
      toast.success('Đã sao chép nội dung tin nhắn.');
    } catch {
      toast.error('Trình duyệt không cho phép sao chép.');
    }
    setSelectedMessage(null);
  }, []);

  const recallMessage = useCallback(
    (messageId: string) => {
      recallMessageInStore(activeThread.id, messageId);
      setSelectedMessage(null);
      toast.info('Đã thu hồi tin nhắn.');
    },
    [activeThread.id, recallMessageInStore],
  );

  const resetConversation = useCallback(() => {
    abortControllerRef.current?.abort();
    resetActiveThread();
    setDraftText('');
    setPendingImageUri(null);
    setPendingFile(null);
    setReplyingTo(null);
    setIsPeerTyping(false);
    setPeerStatusMessage(null);
    setSelectedMessage(null);
    setInfoMessage(null);
    setExpandedTimestampIds({});
    toast.info('Đã làm mới cuộc trò chuyện.');
  }, [resetActiveThread]);

  const submitUiInteraction = useCallback(async (event: InteractionEvent) => {
    if (!event.actionName || !event.surfaceId) return;
    if (!activeThread.sessionId) throw new Error('Phiên hội thoại chưa sẵn sàng.');
    setIsPeerTyping(true);
    setPeerStatusMessage('TBot đang xử lý lựa chọn...');
    try {
      const response = await dispatchA2uiAction({
        event, sessionId: activeThread.sessionId,
        conversationId: `conv-${activeThread.id}`, accessToken,
        guestTenantId: options.guestTenantId,
        tenantId: effectiveTenantId,
        userId: effectiveUserId,
      });
      const now = Date.now();
      appendMessage(activeThread.id, {
        id: response.messageId, clientMessageId: response.messageId,
        conversationId: `conv-${activeThread.id}`, senderId: TBOT_PEER.id,
        sender: 'peer', type: 'text',
        text: response.content.filter((block) => block.type === 'markdown').map((block) => block.text).join('\n\n'),
        contentBlocks: response.content,
        catalogId: response.catalogId ?? undefined, catalogHash: response.catalogHash ?? undefined,
        timestamp: formatChatTime(new Date(now)), createdAt: now,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không gửi được tương tác.');
      throw error;
    } finally {
      setIsPeerTyping(false);
      setPeerStatusMessage(null);
    }
  }, [accessToken, activeThread.id, activeThread.sessionId, appendMessage, options.guestTenantId, effectiveTenantId, effectiveUserId]);

  const renderItems = useMemo(
    () => buildChatRenderItems(activeThread.messages, activeThread.peerState),
    [activeThread.messages, activeThread.peerState],
  );

  return {
    peer: TBOT_PEER,
    activeThread,
    renderItems,
    expandedTimestampIds,
    toggleTimestamp,
    draftText,
    setDraftText,
    pendingImageUri,
    pendingFile,
    clearPendingAttachment,
    attachFile,
    replyingTo,
    cancelReply: () => setReplyingTo(null),
    isPeerTyping,
    peerStatusMessage,
    showQuickActions,
    toggleQuickActions: () => setShowQuickActions((prev) => !prev),
    selectedMessage,
    openMessageActions: setSelectedMessage,
    closeMessageActions: () => setSelectedMessage(null),
    infoMessage,
    openMessageInfo: (msg: ChatMessage) => {
      setSelectedMessage(null);
      setInfoMessage(msg);
    },
    closeMessageInfo: () => setInfoMessage(null),
    sendMessage,
    retryMessage,
    sendQuickAction,
    toggleReaction,
    startReply,
    copyMessage,
    recallMessage,
    resetConversation,
    submitUiInteraction,
  };
}
