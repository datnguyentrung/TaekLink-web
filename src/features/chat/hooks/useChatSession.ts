import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { tenantRoutes } from '@/constants/route.constants';
import {
  selectChatAccessToken,
  selectCurrentTenantId,
  selectCurrentUserId,
  selectIsChatAuthenticated,
  useAuthStore,
} from '@/features/auth';
import { formatChatTime } from '@/utils/date.utils';
import { readFileAsDataUrl } from '@/utils/file.utils';
import { TBOT_PEER } from '../constants/chat.constants';
import { getChatAuthHeaders } from '../services/chat-identity.service';
import { mapBackendMessage } from '../services/chat-mapper';
import { chatPersistenceApi } from '../services/chat-persistence.api';
import { dispatchA2uiAction, dispatchChatMessageStream, fetchA2uiTemplate } from '../services/chat.service';
import { classifyAction, resolveAndOpenLocalTemplate } from '../generative-ui/action-dispatcher';
import { TemplateCache, type CompiledTemplateBundle } from '../generative-ui/template-cache';
import type { InteractionEvent } from '../generative-ui/types';
import { isDraftThreadId, useChatStore } from '../stores/chat.store';
import type {
  ChatMessage,
  ChatQuickAction,
  ChatReplyPreview,
  MessageReactionEmoji,
} from '../types/chat.types';
import { buildChatRenderItems } from '../utils/chat.utils';
import { classifyFrontendChatError, isAuthHttpError } from '../utils/chat-error.utils';

function createClientMessageId(): string {
  return `client-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export type ChatSessionOptions = {
  tenantId?: string;
  guestTenantId?: string;
  tenantPath?: string;
};

const INITIAL_PROCESSING_STATUS = 'TBot đang xử lý...';

export function useChatSession(options: ChatSessionOptions = {}) {
  const navigate = useNavigate();
  const { tenantPath: paramTenantPath = '', sessionId: urlSessionId } = useParams<{
    tenantPath?: string;
    sessionId?: string;
  }>();
  const currentUserId = useAuthStore(selectCurrentUserId);
  const currentTenantId = useAuthStore(selectCurrentTenantId);
  const activeTenantPath = useAuthStore((state) => state.activeTenant?.path);
  const isAuthenticated = useAuthStore(selectIsChatAuthenticated);
  const accessToken = useAuthStore(selectChatAccessToken);

  const effectiveTenantId = options.guestTenantId ?? options.tenantId ?? currentTenantId;
  const effectiveTenantPath = options.tenantPath || paramTenantPath || activeTenantPath || '';
  const isGuest = !isAuthenticated || Boolean(options.guestTenantId);
  const effectiveUserId = isGuest ? `guest-${effectiveTenantId}` : currentUserId;

  const threads = useChatStore((state) => state.threads);
  const draftThread = useChatStore((state) => state.draftThread);
  const activeThreadId = useChatStore((state) => state.activeThreadId);
  const setLoadingMessages = useChatStore((state) => state.setLoadingMessages);
  const setThreadMessages = useChatStore((state) => state.setThreadMessages);
  const promoteDraftThread = useChatStore((state) => state.promoteDraftThread);
  const selectThread = useChatStore((state) => state.selectThread);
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
    () =>
      draftThread.id === activeThreadId
        ? draftThread
        : (threads.find((t) => t.id === activeThreadId) ?? draftThread),
    [draftThread, threads, activeThreadId],
  );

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
  const [activeTemplate, setActiveTemplate] = useState<{
    bundle: CompiledTemplateBundle;
    messages: Record<string, unknown>[];
  } | null>(null);

  const templateCacheRef = useRef(new TemplateCache());
  const abortControllerRef = useRef<AbortController | null>(null);
  const promotedDraftIdRef = useRef<string | null>(null);

  useEffect(() => {
    for (const msg of activeThread.messages) {
      if (msg.templates) {
        templateCacheRef.current.hydrate(msg.templates);
      }
    }
  }, [activeThread.messages]);

  useEffect(() => {
    const currentThreadId = activeThread.id;
    return () => {
      if (promotedDraftIdRef.current === currentThreadId) {
        promotedDraftIdRef.current = null;
        return;
      }
      abortControllerRef.current?.abort();
    };
  }, [activeThread.id]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // Sync URL :sessionId -> activeThreadId & load messages lazily from backend
  useEffect(() => {
    if (urlSessionId && urlSessionId !== useChatStore.getState().activeThreadId) {
      selectThread(urlSessionId);
    }
  }, [urlSessionId, selectThread]);

  useEffect(() => {
    const targetId = urlSessionId || activeThread.id;
    if (!targetId || isDraftThreadId(targetId)) return;
    const existing = threads.find((t) => t.id === targetId);
    if (existing?.isLoaded) return;

    let cancelled = false;
    setLoadingMessages(true);
    void (async () => {
      try {
        const headers = await getChatAuthHeaders({
          tenantId: effectiveTenantId,
          tenantPath: effectiveTenantPath,
          isAuthenticated,
          accessToken,
        });
        const detail = await chatPersistenceApi.getConversation(headers, targetId, {
          limit: 100,
          offset: 0,
        });
        if (cancelled) return;
        const mapped = detail.messages.map((m) => mapBackendMessage(m, effectiveUserId));
        setThreadMessages(targetId, mapped, detail.conversation.title);
      } catch (err) {
        if (cancelled) return;
        toast.error(err instanceof Error ? err.message : 'Không tải được nội dung hội thoại.');
      } finally {
        if (!cancelled) setLoadingMessages(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    urlSessionId,
    activeThread.id,
    threads,
    effectiveTenantId,
    effectiveTenantPath,
    isAuthenticated,
    accessToken,
    effectiveUserId,
    setLoadingMessages,
    setThreadMessages,
  ]);

  const dispatchToStream = useCallback(
    (message: ChatMessage, fileToUpload?: File | null) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      // Show feedback immediately, then replace it with the be-py SSE status.
      setIsPeerTyping(true);
      setPeerStatusMessage(INITIAL_PROCESSING_STATUS);

      let threadId = activeThread.id;
      const backendConvId = isDraftThreadId(threadId) ? null : threadId;

      void (async () => {
        let authHeaders: Record<string, string> | undefined;
        try {
          authHeaders = await getChatAuthHeaders({
            tenantId: effectiveTenantId,
            tenantPath: effectiveTenantPath,
            isAuthenticated,
            accessToken,
          });
        } catch (authError) {
          if (controller.signal.aborted) return;
          setIsPeerTyping(false);
          setPeerStatusMessage(null);
          if (isAuthHttpError(authError)) {
            markMessageFailed(threadId, message.clientMessageId ?? message.id);
            toast.error('Không xác thực được phiên chat. Vui lòng thử lại.');
            return;
          }
          const classified = classifyFrontendChatError(authError);
          const now = Date.now();
          acknowledgeMessage(threadId, {
            serverMessageId: `srv-local-${message.clientMessageId}`,
            clientMessageId: message.clientMessageId,
            sequenceNo: message.sequenceNo ?? 0,
            serverAcceptedAt: now,
          });
          const fallbackId = `tbot-fallback-${message.clientMessageId}`;
          appendMessage(threadId, {
            id: fallbackId,
            clientMessageId: fallbackId,
            conversationId: message.conversationId,
            senderId: TBOT_PEER.id,
            sender: 'peer',
            type: 'text',
            text: classified.message,
            timestamp: formatChatTime(new Date(now)),
            createdAt: now,
            deliveredAt: now,
            readAt: now,
            isFallback: true,
            errorCode: classified.code,
            retryClientMessageId: message.clientMessageId,
          });
          return;
        }

        try {
          await dispatchChatMessageStream(
            {
              clientMessageId: message.clientMessageId,
              conversationId: message.conversationId,
              backendConversationId: backendConvId,
              senderId: message.senderId,
              tenantId: effectiveTenantId,
              sessionId: activeThread.sessionId,
              text: message.text,
              imageUri: message.imageUri,
              attachmentFile: fileToUpload,
              replyTo: message.replyTo,
              createdAt: message.createdAt,
              accessToken,
              guestTenantId: isGuest ? effectiveTenantId : undefined,
              authHeaders,
            },
            TBOT_PEER,
            {
              onAcknowledged: (ack) => acknowledgeMessage(threadId, ack),
              onSessionBound: (sessionId) => bindSessionId(threadId, sessionId),
              onConversationBound: (conversationId) => {
                if (isDraftThreadId(threadId)) {
                  promotedDraftIdRef.current = threadId;
                  promoteDraftThread(threadId, conversationId);
                  threadId = conversationId;
                  if (effectiveTenantPath) {
                    navigate(tenantRoutes.chatSession(effectiveTenantPath, conversationId), {
                      replace: true,
                    });
                  }
                }
              },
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
              },
            },
            controller.signal,
          );
        } finally {
          if (!controller.signal.aborted) {
            setIsPeerTyping(false);
            setPeerStatusMessage(null);
          }
        }
      })();
    },
    [
      accessToken,
      acknowledgeMessage,
      activeThread.id,
      activeThread.sessionId,
      appendMessage,
      bindSessionId,
      effectiveTenantId,
      effectiveTenantPath,
      isAuthenticated,
      isGuest,
      markMessageFailed,
      navigate,
      promoteDraftThread,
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

    try {
      if (classifyAction(event) === 'UI_LOCAL') {
        const opened = await resolveAndOpenLocalTemplate(
          event,
          templateCacheRef.current,
          async (templateId, version) => {
            const authHeaders = await getChatAuthHeaders({
              tenantId: effectiveTenantId,
              tenantPath: effectiveTenantPath,
              isAuthenticated,
              accessToken,
            });
            return fetchA2uiTemplate({
              templateId,
              version,
              accessToken,
              guestTenantId: isGuest ? effectiveTenantId : undefined,
              tenantId: effectiveTenantId,
              userId: effectiveUserId,
              authHeaders,
            });
          },
        );
        setActiveTemplate(opened);
        return;
      }

      const authHeaders = await getChatAuthHeaders({
        tenantId: effectiveTenantId,
        tenantPath: effectiveTenantPath,
        isAuthenticated,
        accessToken,
      });
      const resolvedConversationId = isDraftThreadId(activeThread.id)
        ? (activeThread.sessionId ?? activeThread.id)
        : activeThread.id;
      const response = await dispatchA2uiAction({
        event, sessionId: activeThread.sessionId ?? activeThread.id,
        conversationId: resolvedConversationId, accessToken,
        guestTenantId: isGuest ? effectiveTenantId : undefined,
        tenantId: effectiveTenantId,
        userId: effectiveUserId,
        authHeaders,
      });
      if (response.templates) {
        templateCacheRef.current.hydrate(response.templates);
      }
      if (response.actionResult) {
        if (!response.actionResult.completed) throw new Error(response.actionResult.message);
        toast.success(response.actionResult.message);
        setActiveTemplate(null);
        return { completed: true };
      }
      const now = Date.now();
      appendMessage(activeThread.id, {
        id: response.messageId, clientMessageId: response.messageId,
        conversationId: resolvedConversationId, senderId: TBOT_PEER.id,
        sender: 'peer', type: 'text',
        text: response.content.filter((block) => block.type === 'markdown').map((block) => block.text).join('\n\n'),
        contentBlocks: response.content,
        templates: response.templates ?? undefined,
        catalogId: response.catalogId ?? undefined, catalogHash: response.catalogHash ?? undefined,
        timestamp: formatChatTime(new Date(now)), createdAt: now,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không gửi được tương tác.');
      throw error;
    }
  }, [accessToken, activeThread.id, activeThread.sessionId, appendMessage, effectiveTenantId, effectiveTenantPath, effectiveUserId, isAuthenticated, isGuest]);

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
    activeTemplate,
    closeActiveTemplate: () => setActiveTemplate(null),
  };
}
