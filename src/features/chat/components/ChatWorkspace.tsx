import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ROUTES } from '@/constants/route.constants';
import { selectIsChatAuthenticated, useAuthStore } from '@/features/auth';
import { useShellNav } from '@/hooks/useShellNav';
import { useAppStore } from '@/stores/app.store';
import { useChatSession } from '../hooks/useChatSession';
import { useTrialRegistration } from '../hooks/useTrialRegistration';
import { ChatComposerBar } from './ChatComposerBar';
import { ChatHeader } from './ChatHeader';
import { ChatStarters } from './ChatStarters';
import { TrialRegistration } from './TrialRegistration';
import { TemplateSurfaceModal } from './TemplateSurfaceModal';
import { ChatMessageActionsModal } from './ChatMessageActionsModal';
import { ChatMessageBubble } from './ChatMessageBubble';
import { ChatQuickActionChips } from './ChatQuickActionChips';
import { ChatTypingIndicator } from './ChatTypingIndicator';
import type { InteractionEvent } from '../generative-ui/types';
import styles from './chat.module.scss';

export type ChatWorkspaceProps = {
  tenantId?: string;
  guestTenantId?: string;
  tenantPath?: string;
};

export function ChatWorkspace({ tenantId, guestTenantId, tenantPath }: ChatWorkspaceProps) {
  const navigate = useNavigate();
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const [isRegistrationOpen, setIsRegistrationOpen] = useState(false);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);
  const isSidebarOpen = useAppStore((state) => state.isSidebarOpen);
  const activeTenant = useAuthStore((state) => state.activeTenant);
  const isAuthenticated = useAuthStore(selectIsChatAuthenticated);

  const {
    peer,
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
    cancelReply,
    isPeerTyping,
    peerStatusMessage,
    showQuickActions,
    toggleQuickActions,
    selectedMessage,
    openMessageActions,
    closeMessageActions,
    infoMessage,
    openMessageInfo,
    closeMessageInfo,
    sendMessage,
    retryMessage,
    sendQuickAction,
    startReply,
    copyMessage,
    recallMessage,
    resetConversation,
    submitUiInteraction,
    activeTemplate,
    closeActiveTemplate,
  } = useChatSession({ tenantId, guestTenantId, tenantPath });
  const isGuest = Boolean(guestTenantId);

  const handleUiInteraction = useCallback(async (event: InteractionEvent) => {
    return await submitUiInteraction(event);
  }, [submitUiInteraction]);

  const isEmpty = renderItems.length === 0 && !isPeerTyping;

  const isPhone = Boolean(useShellNav());
  const registration = useTrialRegistration(submitUiInteraction, () => setIsRegistrationOpen(false));

  const handleShareConversation = async () => {
    if (activeThread.messages.length === 0) {
      toast.info('Chưa có nội dung hội thoại để sao chép.');
      return;
    }
    const transcript = activeThread.messages
      .filter((m) => !m.isRecalled)
      .map((m) => `${m.sender === 'user' ? 'Bạn' : 'TBot'}: ${m.text}`)
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(transcript);
      toast.success('Đã sao chép toàn bộ nội dung cuộc trò chuyện.');
    } catch {
      toast.error('Không thể sao chép vào clipboard.');
    }
  };

  useEffect(() => {
    if (!isEmpty) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [renderItems.length, isPeerTyping, activeThread.id, isEmpty]);

  const composer = (
    <ChatComposerBar
      peerName={peer.name}
      value={draftText}
      onChangeText={setDraftText}
      onSend={() => sendMessage()}
      onAttachFile={(file) => void attachFile(file)}
      onToggleQuickActions={toggleQuickActions}
      showQuickActions={showQuickActions}
      pendingImageUri={pendingImageUri}
      pendingFileName={pendingFile?.name ?? null}
      onClearPendingAttachment={clearPendingAttachment}
      replyingTo={replyingTo}
      onCancelReply={cancelReply}
      allowAttachments={!isGuest}
    />
  );

  return (
    <div className={styles.chatShell}>
      <ChatHeader
        title={activeTenant || isGuest ? activeTenant?.name || activeTenant?.code || 'Trợ lý trung tâm' : null}
        showSidebarToggle={!isGuest && !isSidebarOpen}
        isAuthenticated={isAuthenticated}
        onOpenSidebar={toggleSidebar}
        onLogin={() => navigate(ROUTES.LOGIN)}
        onReset={resetConversation}
        onShare={() => void handleShareConversation()}
        onToggleQuickActions={toggleQuickActions}
        onOpenTrial={() => setIsRegistrationOpen(true)}
      />

      {isEmpty ? (
        <ChatStarters isGuest={isGuest} onPrompt={(prompt) => sendMessage(prompt)} composer={composer} />
      ) : (
        <>
          <div className={styles.messageScrollArea}>
            <div className={styles.messageContainer}>
              {renderItems.map((item) => (
                <ChatMessageBubble
                  key={item.message.clientMessageId}
                  item={item}
                  peerName={peer.name}
                  isTimestampExpanded={Boolean(expandedTimestampIds[item.message.id])}
                  onToggleTimestamp={toggleTimestamp}
                  onOpenActions={openMessageActions}
                  onRetry={retryMessage}
                  onReply={startReply}
                  onCopy={(msg) => void copyMessage(msg)}
                  onInteraction={handleUiInteraction}
                />
              ))}

              {isPeerTyping ? (
                <ChatTypingIndicator
                  peerName={peer.name}
                  statusMessage={peerStatusMessage}
                />
              ) : null}

              <div ref={scrollEndRef} />
            </div>
          </div>

          <div className={styles.floatingBottomDock}>
            <div className={styles.dockInner}>
              <ChatQuickActionChips
                visible={showQuickActions && isEmpty}
                onSelect={sendQuickAction}
              />
              {composer}
              <div className={styles.disclaimerText}>
                TBot có thể mắc lỗi. Hãy kiểm tra thông tin quan trọng với HLV hoặc quản trị viên CLB.
              </div>
            </div>
          </div>
        </>
      )}

      <ChatMessageActionsModal
        selectedMessage={selectedMessage}
        infoMessage={infoMessage}
        onCloseActions={closeMessageActions}
        onCloseInfo={closeMessageInfo}
        onReply={startReply}
        onCopy={(msg) => void copyMessage(msg)}
        onOpenInfo={openMessageInfo}
        onRecall={recallMessage}
      />

      {activeTemplate ? (
        <TemplateSurfaceModal
          bundle={activeTemplate.bundle}
          messages={activeTemplate.messages}
          onInteraction={handleUiInteraction}
          onClose={closeActiveTemplate}
        />
      ) : null}

      <TrialRegistration
        asSheet={isPhone}
        isOpen={isRegistrationOpen}
        onOpenChange={setIsRegistrationOpen}
        isPending={registration.isPending}
        onSubmit={registration.handleSubmit}
      />
    </div>
  );
}
