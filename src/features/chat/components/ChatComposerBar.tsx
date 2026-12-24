import clsx from 'clsx';
import { ArrowUp, FileText, Plus, Sparkles, X } from 'lucide-react';
import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import type { ChatReplyPreview } from '../types/chat.types';
import styles from './chat.module.scss';

export type ChatComposerBarProps = {
  peerName: string;
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onAttachFile: (file: File) => void;
  onToggleQuickActions: () => void;
  showQuickActions: boolean;
  pendingImageUri: string | null;
  pendingFileName?: string | null;
  onClearPendingAttachment: () => void;
  replyingTo: ChatReplyPreview | null;
  onCancelReply: () => void;
  allowAttachments?: boolean;
};

export function ChatComposerBar({
  peerName,
  value,
  onChangeText,
  onSend,
  onAttachFile,
  onToggleQuickActions,
  showQuickActions,
  pendingImageUri,
  pendingFileName,
  onClearPendingAttachment,
  replyingTo,
  onCancelReply,
  allowAttachments = true,
}: ChatComposerBarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const canSend =
    value.trim().length > 0 || Boolean(pendingImageUri) || Boolean(pendingFileName);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    // Reset first so the textarea can shrink again after text is removed.
    textarea.style.height = '0px';
    const nextHeight = Math.min(textarea.scrollHeight, 132);
    textarea.style.height = `${nextHeight}px`;
    textarea.style.overflowY = textarea.scrollHeight > 132 ? 'auto' : 'hidden';
  }, [value]);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (canSend) {
        onSend();
      }
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {replyingTo ? (
        <div className={styles.previewBanner}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--brand-primary)' }}>
              Đang trả lời {replyingTo.senderName}
            </div>
            <div
              style={{
                fontSize: 12.5,
                color: 'var(--text-secondary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {replyingTo.snippet}
            </div>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            aria-label="Hủy trả lời"
            className={styles.composerDismiss}
            style={{ color: 'var(--text-secondary)' }}
          >
            <X size={16} />
          </button>
        </div>
      ) : null}

      {pendingImageUri || pendingFileName ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {pendingImageUri ? (
            <div style={{ position: 'relative', display: 'inline-block' }}>
              <img
                src={pendingImageUri}
                alt="Xem trước"
                style={{
                  width: 68,
                  height: 68,
                  borderRadius: 12,
                  objectFit: 'cover',
                  border: '1px solid var(--border-strong)',
                }}
              />
              <button
                type="button"
                onClick={onClearPendingAttachment}
                aria-label="Xóa ảnh đính kèm"
                style={{
                  position: 'absolute',
                  top: -6,
                  right: -6,
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  backgroundColor: 'var(--brand-primary)',
                  color: '#fff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={13} />
              </button>
            </div>
          ) : (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 12px',
                borderRadius: 10,
                backgroundColor: 'var(--bg-surface-elevated)',
                border: '1px solid var(--border-strong)',
                fontSize: 13,
              }}
            >
              <FileText size={16} color="var(--brand-primary)" />
              <span>{pendingFileName}</span>
              <button
                type="button"
                onClick={onClearPendingAttachment}
                aria-label="Xóa tệp đính kèm"
                className={styles.composerDismiss}
              >
                <X size={14} />
              </button>
            </div>
          )}
        </div>
      ) : null}

      <div className={styles.composerPillShell}>
        {allowAttachments ? <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className={styles.composerIconBtn}
          title="Đính kèm hình ảnh hoặc tài liệu (.png, .jpg, .md, .txt)"
          aria-label="Đính kèm hình ảnh hoặc tài liệu"
        >
          <Plus size={20} />
        </button> : null}
        {allowAttachments ? <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.md,.markdown,.txt,.docx"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onAttachFile(file);
            }
            e.target.value = '';
          }}
        /> : null}

        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(e) => onChangeText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={`Hỏi ${peerName} bất cứ điều gì...`}
          maxLength={1000}
          className={styles.composerTextarea}
        />

        <div className={styles.composerRightActions}>
          <button
            type="button"
            onClick={onToggleQuickActions}
            className={clsx(
              styles.composerIconBtn,
              showQuickActions && styles.composerIconBtnActive,
            )}
            title={showQuickActions ? 'Ẩn gợi ý nhanh' : 'Hiện gợi ý nhanh'}
            aria-label="Bật tắt gợi ý nhanh"
          >
            <Sparkles size={18} />
          </button>

          <button
            type="button"
            disabled={!canSend}
            onClick={onSend}
            className={styles.sendCircleBtn}
            aria-label="Gửi tin nhắn"
          >
            <ArrowUp size={18} strokeWidth={2.4} />
          </button>
        </div>
      </div>
    </div>
  );
}
