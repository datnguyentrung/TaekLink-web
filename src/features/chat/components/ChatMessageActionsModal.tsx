import { Copy, Info, Reply, Trash2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import type { ChatMessage } from '../types/chat.types';

export function ChatMessageActionsModal({
  selectedMessage,
  infoMessage,
  onCloseActions,
  onCloseInfo,
  onReply,
  onCopy,
  onOpenInfo,
  onRecall,
}: {
  selectedMessage: ChatMessage | null;
  infoMessage: ChatMessage | null;
  onCloseActions: () => void;
  onCloseInfo: () => void;
  onReply: (message: ChatMessage) => void;
  onCopy: (message: ChatMessage) => void;
  onOpenInfo: (message: ChatMessage) => void;
  onRecall: (messageId: string) => void;
}) {
  return (
    <>
      <Modal
        isOpen={Boolean(selectedMessage)}
        title="Tùy chọn tin nhắn"
        onClose={onCloseActions}
      >
        {selectedMessage ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Button
                variant="secondary"
                fullWidth
                leftIcon={<Reply size={16} />}
                onClick={() => onReply(selectedMessage)}
              >
                Trả lời trích dẫn
              </Button>
              {selectedMessage.text ? (
                <Button
                  variant="secondary"
                  fullWidth
                  leftIcon={<Copy size={16} />}
                  onClick={() => onCopy(selectedMessage)}
                >
                  Sao chép văn bản
                </Button>
              ) : null}
              <Button
                variant="secondary"
                fullWidth
                leftIcon={<Info size={16} />}
                onClick={() => onOpenInfo(selectedMessage)}
              >
                Chi tiết trạng thái chuyển phát
              </Button>
              {selectedMessage.sender === 'user' && !selectedMessage.isRecalled ? (
                <Button
                  variant="danger"
                  fullWidth
                  leftIcon={<Trash2 size={16} />}
                  onClick={() => onRecall(selectedMessage.id)}
                >
                  Thu hồi tin nhắn
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={Boolean(infoMessage)}
        title="Thông tin tin nhắn"
        onClose={onCloseInfo}
      >
        {infoMessage ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 14 }}>
            <div>
              <strong>Mã tin nhắn:</strong> <code>{infoMessage.id}</code>
            </div>
            <div>
              <strong>Người gửi:</strong>{' '}
              {infoMessage.sender === 'user' ? 'Bạn' : 'TBot (Python ADK Agent)'}
            </div>
            <div>
              <strong>Thời gian tạo:</strong> {infoMessage.timestamp}
            </div>
            <div>
              <strong>Trạng thái:</strong> {infoMessage.status ?? 'READ'}
            </div>
            {infoMessage.sequenceNo != null ? (
              <div>
                <strong>Sequence No:</strong> #{infoMessage.sequenceNo}
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </>
  );
}
