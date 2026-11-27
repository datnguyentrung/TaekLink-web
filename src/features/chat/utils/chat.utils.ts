import type {
  ChatMessage,
  ChatMessageStatus,
  ChatPeer,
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

export function buildIntelligentTBotFallbackReply(
  userText: string,
  peer: ChatPeer,
  hasAttachment = false,
): string {
  if (!peer.isBot) {
    return `Cảm ơn bạn đã nhắn tin cho ${peer.name}. Mình đã nhận được thông tin và sẽ phản hồi sớm nhất ạ!`;
  }

  const normalized = userText.trim().toLowerCase();

  if (hasAttachment && !normalized) {
    return 'Em đã nhận được tệp hình ảnh/tài liệu anh/chị đính kèm. Anh/chị cần em kiểm tra thông tin võ phục, lịch tập hay trích xuất tri thức từ tệp này ạ?';
  }

  if (
    normalized.includes('học phí') ||
    normalized.includes('giá') ||
    normalized.includes('gói') ||
    normalized.includes('ưu đãi') ||
    normalized.includes('tiền')
  ) {
    return [
      'Dạ tại **CLB Taekwondo Văn Quán**, các gói học phí hiện tại gồm:',
      '- **Gói Cơ bản (3 buổi/tuần):** 450.000đ/tháng.',
      '- **Gói Chuyên sâu & Đội tuyển:** 650.000đ/tháng.',
      '- **Ưu đãi đặc biệt:** Giảm **10%** khi đóng gói 3 tháng, giảm **15% + tặng võ phục** khi đóng 6 tháng, hoặc giảm thêm **5%** cho nhóm anh chị em ruột.',
      '',
      'Anh/chị muốn em tính học phí cụ thể cho mấy học viên hoặc gói mấy tháng ạ?',
    ].join('\n');
  }

  if (
    normalized.includes('học thử') ||
    normalized.includes('đăng ký') ||
    normalized.includes('trải nghiệm')
  ) {
    return [
      'Dạ CLB có chương trình **Học thử miễn phí 02 buổi đầu tiên** cho học viên mới!',
      '- **Quy trình đăng ký:** Anh/chị chỉ cần cung cấp **Họ tên học viên + Năm sinh + Cơ sở muốn tập** (Hà Đông hoặc Mỗ Lao).',
      '- **Trang phục:** Khi đi học thử bé mặc đồ thể thao thoải mái, CLB đã trang bị thảm EVA 4cm và dụng cụ bảo hộ đầy đủ ạ.',
    ].join('\n');
  }

  if (
    normalized.includes('lớp') ||
    normalized.includes('tuổi') ||
    normalized.includes('thiếu nhi') ||
    normalized.includes('tư vấn')
  ) {
    return [
      'CLB phân chia lớp theo độ tuổi và mục tiêu tập luyện chuẩn giáo trình Kukkiwon:',
      '- **Lớp Mầm non (5 - 6 tuổi):** Làm quen vận động, phản xạ, rèn sự tự tin.',
      '- **Lớp Cơ bản Thiếu nhi (7 - 11 tuổi):** Tấn pháp, đòn đá cơ bản, bài quyền Taegeuk 1-4 và kỷ luật võ đạo.',
      '- **Lớp Thiếu niên & Người lớn (12+ tuổi):** Thể lực chuyên sâu, kỹ thuật tự vệ và đối kháng Kyorugi.',
      '',
      'Bé hoặc học viên nhà mình bao nhiêu tuổi để em gợi ý ca tập phù hợp nhất ạ?',
    ].join('\n');
  }

  if (
    normalized.includes('lịch') ||
    normalized.includes('giờ') ||
    normalized.includes('thời khóa biểu')
  ) {
    return [
      'Lịch hoạt động các ca tập tại **CLB Taekwondo Văn Quán**:',
      '- **Thứ 2 đến Thứ 6:** Ca 1 (17:30 - 19:00) · Ca 2 (19:00 - 20:30).',
      '- **Thứ 7 & Chủ nhật:** Ca sáng (08:30 - 10:00) · Ca chiều (16:00 - 17:30 & 17:30 - 19:00).',
      '',
      'Anh/chị có thể linh hoạt chọn lịch 2-4-6 hoặc 3-5-CN tùy thời gian biểu của gia đình ạ.',
    ].join('\n');
  }

  if (
    normalized.includes('đai') ||
    normalized.includes('thi') ||
    normalized.includes('quyền') ||
    normalized.includes('poomsae')
  ) {
    return [
      'Hệ thống cấp đai tại CLB đi từ **Đai Trắng (Cấp 10) -> Đai Vàng -> Đai Xanh Lá -> Đai Xanh Lam -> Đai Đỏ -> Đai Đen (Dan)**.',
      '- **Kỳ thi lên đai:** Tổ chức định kỳ **3 tháng/lần**.',
      '- **Nội dung thi:** Bài quyền (Poomsae: Thái Cực 1 đến 8), kỹ thuật đòn chân cơ bản, đối kháng (Kyorugi) và thể lực.',
    ].join('\n');
  }

  return 'Em đã ghi nhận câu hỏi của anh/chị. Anh/chị có thể chọn nhanh các gợi ý **Tư vấn lớp học, Xem học phí, Đăng ký học thử, Lịch tập** ở thanh bên dưới hoặc mở mục **Bổ sung tri thức trung tâm** từ menu Avatar góc trái dưới để cập nhật dữ liệu cho TBot nhé!';
}
