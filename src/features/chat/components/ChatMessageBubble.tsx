import clsx from 'clsx';
import {
  AlertCircle,
  Copy,
  FileText,
  MoreHorizontal,
  Reply,
  RotateCcw,
} from 'lucide-react';
import type {
  ChatMessage,
  ChatRenderItem,
} from '../types/chat.types';
import styles from './chat.module.scss';
import { DynamicUiRenderer } from '../generative-ui/renderer/DynamicUiRenderer';
import { parseChatContent } from '../generative-ui/schema';
import type { InteractionEvent } from '../generative-ui/types';
import { adaptA2uiMessages } from '../generative-ui/a2ui-adapter';

export type ChatMessageBubbleProps = {
  item: ChatRenderItem;
  peerName: string;
  isTimestampExpanded: boolean;
  onToggleTimestamp: (messageId: string) => void;
  onOpenActions: (message: ChatMessage) => void;
  onRetry: (clientMessageId: string) => void;
  onReply: (message: ChatMessage) => void;
  onCopy: (message: ChatMessage) => void;
  onInteraction?: (event: InteractionEvent) => Promise<void | { completed: boolean }> | void;
};

export function ChatMessageBubble({
  item,
  peerName,
  isTimestampExpanded,
  onToggleTimestamp,
  onOpenActions,
  onRetry,
  onReply,
  onCopy,
  onInteraction,
}: ChatMessageBubbleProps) {
  const { message, isClusterStart, isClusterEnd, showTimeSeparator, receipt } = item;
  const isUser = message.sender === 'user';

  return (
    <div
      className={clsx(
        styles.msgWrapper,
        isClusterEnd ? styles.clusterEndGap : styles.inClusterGap,
      )}
    >
      {showTimeSeparator ? (
        <div className={styles.timeSeparator}>{message.timestamp}</div>
      ) : null}

      <div className={clsx(styles.msgRow, isUser ? styles.userRow : styles.peerRow)}>
        {!isUser ? (
          isClusterStart ? (
            <img
              src="/images/chibi/avatar-chatbot.webp"
              alt={peerName}
              className={styles.peerAvatar}
            />
          ) : (
            <div className={styles.peerAvatarSpacer} />
          )
        ) : null}

        <div
          className={clsx(
            styles.bubbleColumn,
            isUser ? styles.userColumn : styles.peerColumn,
          )}
        >
          {!isUser && isClusterStart ? (
            <span className={styles.peerNameLabel}>{peerName}</span>
          ) : null}

          <div
            role="button"
            tabIndex={0}
            onClick={() => onToggleTimestamp(message.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              onOpenActions(message);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                onToggleTimestamp(message.id);
              }
            }}
            className={clsx(
              isUser ? styles.bubble : styles.assistantContent,
              isUser ? styles.userBubble : styles.peerPlain,
              message.isRecalled && styles.recalledBubble,
            )}
            style={
              isUser
                ? {
                    borderTopRightRadius: isClusterStart ? 20 : 8,
                    borderBottomRightRadius: isClusterEnd ? 20 : 8,
                  }
                : undefined
            }
          >
            {message.replyTo && !message.isRecalled ? (
              <div className={styles.replyQuote}>
                <div className={styles.replySender}>{message.replyTo.senderName}</div>
                <div className={styles.replySnippet}>{message.replyTo.snippet}</div>
              </div>
            ) : null}

            {message.imageUri && !message.isRecalled ? (
              <img
                src={message.imageUri}
                alt="Đính kèm"
                className={styles.attachedImg}
              />
            ) : null}

            {message.attachmentName && !message.imageUri && !message.isRecalled ? (
              <div className={styles.attachmentChip}>
                <FileText size={15} />
                <span>{message.attachmentName}</span>
              </div>
            ) : null}

            {message.contentBlocks && !isUser && !message.isRecalled
              ? message.contentBlocks.map((block, index) => block.type === 'markdown'
                ? <DynamicUiRenderer key={`md-${index}`} message={parseChatContent(block.text, `${message.id}-${index}`)} onInteraction={onInteraction} />
                : adaptA2uiMessages(block.messages, `${message.id}-${index}`).map((surface) =>
                    <DynamicUiRenderer key={surface.messageId} message={surface} onInteraction={onInteraction} />))
              : message.text
                ? (isUser || message.isRecalled ? message.text : <DynamicUiRenderer message={parseChatContent(message.text, message.id)} onInteraction={onInteraction} />)
                : null}
          </div>

          {!isUser && !message.isRecalled && (message.isFallback || message.isIncomplete) && message.retryClientMessageId ? (
            <div className={styles.fallbackFooter}>
              {message.isIncomplete ? (
                <span className={styles.incompleteBadge}>Phản hồi bị gián đoạn</span>
              ) : null}
              <button
                type="button"
                onClick={() => onRetry(message.retryClientMessageId!)}
                className={styles.fallbackRetryBtn}
              >
                <RotateCcw size={12} />
                <span>Thử lại</span>
              </button>
            </div>
          ) : null}

          {!message.isRecalled ? (
            <div className={styles.hoverToolbar}>
              <button
                type="button"
                onClick={() => onReply(message)}
                className={styles.miniActionBtn}
                title="Trả lời"
              >
                <Reply size={12} />
                <span>Trả lời</span>
              </button>
              {message.text ? (
                <button
                  type="button"
                  onClick={() => onCopy(message)}
                  className={styles.miniActionBtn}
                  title="Sao chép"
                >
                  <Copy size={12} />
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => onOpenActions(message)}
                className={styles.miniActionBtn}
                title="Tùy chọn khác"
              >
                <MoreHorizontal size={12} />
              </button>
            </div>
          ) : null}

          {isTimestampExpanded || receipt ? (
            <div className={styles.metaRow}>
              {isTimestampExpanded ? <span>{message.timestamp}</span> : null}
              {receipt ? (
                receipt.isError ? (
                  <button
                    type="button"
                    onClick={() => onRetry(message.clientMessageId)}
                    className={styles.retryBtn}
                  >
                    <AlertCircle size={13} />
                    <span>{receipt.label}</span>
                    <RotateCcw size={12} />
                  </button>
                ) : (
                  <span>{receipt.label}</span>
                )
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
