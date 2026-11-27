import type {
  ChatMessage,
  ChatPeer,
  ChatQuickAction,
  MessageReactionEmoji,
} from '../types/chat.types';

export const TBOT_PEER: ChatPeer = {
  id: 'tbot',
  name: 'TBot',
  subtitle: 'Trợ lý AI của TaekLink',
  isBot: true,
  isOnline: true,
};

export const REACTION_EMOJIS: readonly MessageReactionEmoji[] = ['❤️', '👍', '🔥', '👏', '😊'];

const SEED_BASE_MS = Date.now() - 10 * 60 * 1000;

export const INITIAL_TBOT_MESSAGES: readonly ChatMessage[] = [
  {
    id: 'seed-1',
    clientMessageId: 'seed-client-1',
    conversationId: 'conv-tbot',
    senderId: 'current-user',
    sender: 'user',
    sequenceNo: 1,
    type: 'text',
    text: 'Bé 8 tuổi có lớp nào phù hợp không?',
    timestamp: '09:40',
    createdAt: SEED_BASE_MS,
    serverAcceptedAt: SEED_BASE_MS + 200,
    deliveredAt: SEED_BASE_MS + 500,
    readAt: SEED_BASE_MS + 900,
    status: 'READ',
  },
  {
    id: 'seed-2',
    clientMessageId: 'seed-client-2',
    conversationId: 'conv-tbot',
    senderId: 'tbot',
    sender: 'peer',
    sequenceNo: 2,
    type: 'text',
    text: 'Dạ có ạ. Bé 8 tuổi phù hợp **Lớp Cơ bản thiếu nhi (7-11 tuổi)** tại CLB Taekwondo Văn Quán. Lớp giúp bé rèn thể lực, phản xạ tự vệ và tính kỷ luật nề nếp.',
    timestamp: '09:40',
    createdAt: SEED_BASE_MS + 15_000,
    serverAcceptedAt: SEED_BASE_MS + 15_200,
  },
  {
    id: 'seed-3',
    clientMessageId: 'seed-client-3',
    conversationId: 'conv-tbot',
    senderId: 'current-user',
    sender: 'user',
    sequenceNo: 3,
    type: 'text',
    text: 'Học phí thế nào?',
    timestamp: '09:41',
    createdAt: SEED_BASE_MS + 60_000,
    serverAcceptedAt: SEED_BASE_MS + 60_200,
    deliveredAt: SEED_BASE_MS + 60_500,
    readAt: SEED_BASE_MS + 60_900,
    status: 'READ',
  },
  {
    id: 'seed-4',
    clientMessageId: 'seed-client-4',
    conversationId: 'conv-tbot',
    senderId: 'tbot',
    sender: 'peer',
    sequenceNo: 4,
    type: 'text',
    text: 'Em có thể gửi chi tiết **bảng học phí, ưu đãi đóng theo quý/6 tháng, lịch học** và hỗ trợ **đăng ký buổi học thử miễn phí** ngay cho anh/chị.',
    timestamp: '09:41',
    createdAt: SEED_BASE_MS + 75_000,
    serverAcceptedAt: SEED_BASE_MS + 75_200,
  },
];

export const CHAT_QUICK_ACTIONS: readonly ChatQuickAction[] = [
  {
    id: 'class-advice',
    title: 'Tư vấn lớp học',
    prompt: 'Tư vấn giúp mình lớp học phù hợp theo độ tuổi và mục tiêu rèn luyện',
    iconKey: 'class-advice',
  },
  {
    id: 'tuition',
    title: 'Xem học phí & Ưu đãi',
    prompt: 'Cho mình xem bảng học phí các gói tập hiện tại và chính sách ưu đãi',
    iconKey: 'tuition',
  },
  {
    id: 'trial',
    title: 'Đăng ký học thử',
    prompt: 'Mình muốn đăng ký buổi học thử miễn phí tại CLB Taekwondo Văn Quán',
    iconKey: 'trial',
  },
  {
    id: 'schedule',
    title: 'Lịch tập trong tuần',
    prompt: 'Cho mình hỏi lịch học các ca trong tuần và cuối tuần tại cơ sở',
    iconKey: 'schedule',
  },
  {
    id: 'belt-exam',
    title: 'Hệ thống cấp đai & Thi',
    prompt: 'Giải thích giúp mình hệ thống cấp đai và quy định thi lên đai tại CLB',
    iconKey: 'belt-exam',
  },
];
