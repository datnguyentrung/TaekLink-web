import {
  Award,
  Calendar,
  CalendarDays,
  ChevronRight,
  Coins,
  FilePenLine,
  FileText,
  MoreHorizontal,
  PanelLeft,
  Phone,
  Share,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import chibiRegistration from '@/assets/images/chibi/chibi-4.png';
import { useAuthStore } from '@/features/auth';
import { useAppStore } from '@/stores/app.store';
import { useChatSession } from '../hooks/useChatSession';
import { ChatComposerBar } from './ChatComposerBar';
import { ChatMessageActionsModal } from './ChatMessageActionsModal';
import { ChatMessageBubble } from './ChatMessageBubble';
import { ChatQuickActionChips } from './ChatQuickActionChips';
import { ChatTypingIndicator } from './ChatTypingIndicator';
import type { InteractionEvent } from '../generative-ui/types';
import styles from './chat.module.scss';

const HERO_PROMPT_CARDS = [
  {
    id: 'schedule',
    title: 'Lịch học & lịch tập',
    prompt: 'Cho mình hỏi lịch học các ca trong tuần và cuối tuần tại cơ sở',
    icon: Calendar,
    iconBg: 'rgba(215, 17, 19, 0.12)',
    iconColor: '#D71113',
  },
  {
    id: 'tuition',
    title: 'Học phí & ưu đãi',
    prompt: 'Cho mình xem bảng học phí các gói tập hiện tại và chính sách ưu đãi',
    icon: Coins,
    iconBg: 'rgba(245, 158, 11, 0.14)',
    iconColor: '#D97706',
  },
  {
    id: 'belt-exam',
    title: 'Thi lên đai',
    prompt: 'Giải thích giúp mình hệ thống cấp đai và quy định thi lên đai tại CLB',
    icon: Award,
    iconBg: 'rgba(139, 92, 246, 0.14)',
    iconColor: '#7C3AED',
  },
  {
    id: 'class-advice',
    title: 'Tư vấn lớp học phù hợp',
    prompt: 'Tư vấn giúp mình lớp học phù hợp theo độ tuổi và mục tiêu rèn luyện',
    icon: Users,
    iconBg: 'rgba(59, 130, 246, 0.14)',
    iconColor: '#2563EB',
  },
  {
    id: 'policy',
    title: 'Chính sách bảo lưu, nghỉ và học bù',
    prompt: 'Cho mình hỏi chính sách bảo lưu, xin nghỉ phép và xếp lịch học bù của CLB',
    icon: ShieldCheck,
    iconBg: 'rgba(22, 163, 74, 0.14)',
    iconColor: '#16A34A',
  },
  {
    id: 'trial',
    title: 'Đăng ký học thử',
    prompt: 'Mình muốn đăng ký buổi học thử miễn phí tại CLB Taekwondo Văn Quán',
    icon: FileText,
    iconBg: 'rgba(236, 72, 153, 0.14)',
    iconColor: '#DB2777',
  },
] as const;

export type ChatWorkspaceProps = {
  guestTenantId?: string;
};

export function ChatWorkspace({ guestTenantId }: ChatWorkspaceProps) {
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const [isRegistrationOpen, setIsRegistrationOpen] = useState(false);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);
  const isSidebarOpen = useAppStore((state) => state.isSidebarOpen);
  const activeTenant = useAuthStore((state) => state.activeTenant);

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
  } = useChatSession({ guestTenantId });
  const isGuest = Boolean(guestTenantId);

  const handleUiInteraction = useCallback(async (event: InteractionEvent) => {
    await submitUiInteraction(event);
  }, [submitUiInteraction]);

  const isEmpty = renderItems.length === 0 && !isPeerTyping;

  const handleRegistrationSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }

    toast.success('Đã nhận đăng ký. TBot sẽ sớm liên hệ với bạn.');
    form.reset();
    setIsRegistrationOpen(false);
  };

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

  return (
    <div className={styles.chatShell}>
      <header className={styles.chatHeader}>
        <div className={styles.headerLeft}>
          {!isGuest && !isSidebarOpen ? (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Mở thanh lịch sử bên trái"
              className={styles.sidebarOpenBtn}
            >
              <PanelLeft size={18} />
            </button>
          ) : null}

          {activeTenant || isGuest ? (
            <div className={styles.tenantHeaderTitle}>
              {activeTenant?.name || activeTenant?.code || 'Trợ lý trung tâm'}
            </div>
          ) : null}
        </div>

        <div className={styles.headerRight}>
          <button
            type="button"
            onClick={resetConversation}
            className={styles.headerIconBtn}
            title="Làm mới cuộc trò chuyện"
            aria-label="Làm mới cuộc trò chuyện"
          >
            <MoreHorizontal size={18} />
          </button>
          <button
            type="button"
            onClick={() => void handleShareConversation()}
            className={styles.headerIconBtn}
            title="Chia sẻ / Sao chép cuộc trò chuyện"
            aria-label="Chia sẻ cuộc trò chuyện"
          >
            <Share size={17} />
          </button>
          <button
            type="button"
            onClick={toggleQuickActions}
            className={styles.headerIconBtn}
            title="Bật/tắt gợi ý nhanh"
            aria-label="Bật tắt gợi ý nhanh"
          >
            <SlidersHorizontal size={17} />
          </button>
        </div>
      </header>

      {isEmpty ? (
        <div className={styles.emptyCenterStage}>
          <div className={styles.emptyCenterInner}>
            <div className={styles.heroRow}>
              <img
                src="/images/chibi/chibi-2.png"
                alt="TBot Mascot"
                className={styles.heroMascot}
              />
              <div className={styles.heroCopy}>
                <div className={styles.heroHello}>Xin chào! 👋</div>
                <h1 className={styles.heroHeading}>
                  Tôi là TBot – Trợ lý AI của
                  <br />
                  {isGuest ? 'trung tâm Taekwondo này.' : <>Hệ thống <span>Taekwondo Văn Quán.</span></>}
                </h1>
                <p className={styles.heroDesc}>
                  Tôi có thể tư vấn lớp học, học phí, lịch tập, thi lên đai, chính sách và hỗ trợ đăng ký cho bạn.
                </p>
              </div>
            </div>

            <div className={styles.starterSection}>
              <div className={styles.starterTitle}>
                <Zap size={16} color="#F59E0B" fill="#F59E0B" />
                <span>Bạn có thể bắt đầu với một số câu hỏi:</span>
              </div>
              <div className={styles.starterGrid}>
                {HERO_PROMPT_CARDS.map((card) => {
                  const IconComponent = card.icon;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => sendMessage(card.prompt)}
                      className={styles.starterCard}
                    >
                      <span
                        className={styles.starterCardIcon}
                        style={{ backgroundColor: card.iconBg, color: card.iconColor }}
                      >
                        <IconComponent size={18} />
                      </span>
                      <span className={styles.starterCardTitle}>{card.title}</span>
                      <ChevronRight size={16} className={styles.starterCardArrow} />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={styles.centeredComposerWrap}>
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
            </div>
          </div>
        </div>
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
                visible={showQuickActions}
                onSelect={sendQuickAction}
              />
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

      <div className={styles.registrationWidget}>
        {isRegistrationOpen ? (
          <section className={styles.registrationPanel} aria-labelledby="registration-title">
            <button
              type="button"
              className={styles.registrationClose}
              onClick={() => setIsRegistrationOpen(false)}
              aria-label="Đóng form đăng ký"
            >
              <X size={20} />
            </button>
            <div className={styles.registrationHeading}>
              <span className={styles.registrationHeadingIcon}><CalendarDays size={20} /></span>
              <div>
                <h2 id="registration-title">Đăng ký học thử</h2>
                <p>Để lại thông tin, TBot sẽ liên hệ tư vấn lớp phù hợp.</p>
              </div>
            </div>

            <form className={styles.registrationForm} onSubmit={handleRegistrationSubmit}>
              <label className={styles.registrationField}>
                <span>Họ tên con <b>*</b></span>
                <span className={styles.registrationInputWrap}>
                  <UserRound size={17} aria-hidden="true" />
                  <input name="childName" required autoComplete="name" placeholder="Nhập họ tên học viên" />
                </span>
              </label>
              <label className={styles.registrationField}>
                <span>Số điện thoại <b>*</b></span>
                <span className={styles.registrationInputWrap}>
                  <Phone size={17} aria-hidden="true" />
                  <input name="phone" required type="tel" autoComplete="tel" placeholder="Nhập số điện thoại" />
                </span>
              </label>
              <label className={styles.registrationField}>
                <span>Ngày sinh <b>*</b></span>
                <span className={styles.registrationInputWrap}>
                  <CalendarDays size={17} aria-hidden="true" />
                  <input name="birthDate" required type="date" aria-label="Ngày sinh" />
                </span>
              </label>
              <label className={styles.registrationField}>
                <span>Yêu cầu / ghi chú <em>(không bắt buộc)</em></span>
                <span className={`${styles.registrationInputWrap} ${styles.registrationTextareaWrap}`}>
                  <FilePenLine size={17} aria-hidden="true" />
                  <textarea name="note" rows={3} placeholder="Ví dụ: mong muốn lớp, khung giờ, cơ sở..." />
                </span>
              </label>
              <div className={styles.registrationActions}>
                <button type="submit" className={styles.registrationSubmit}>Gửi đăng ký</button>
                <button type="button" className={styles.registrationCancel} onClick={() => setIsRegistrationOpen(false)}>Đóng</button>
              </div>
            </form>
          </section>
        ) : null}

        <button
          type="button"
          className={styles.registrationLauncher}
          onClick={() => setIsRegistrationOpen((isOpen) => !isOpen)}
          aria-expanded={isRegistrationOpen}
          aria-controls="registration-title"
          aria-label={isRegistrationOpen ? 'Đóng đăng ký học thử' : 'Mở đăng ký học thử'}
          data-open={isRegistrationOpen}
        >
          <span className={styles.registrationMotion}>
            <img className={styles.registrationMascot} src={chibiRegistration} alt="" />
          </span>
        </button>
      </div>
    </div>
  );
}
