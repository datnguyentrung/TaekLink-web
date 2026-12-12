import type {
  ChatPeer,
  ChatQuickAction,
  MessageReactionEmoji,
} from '../types/chat.types';

export const TBOT_PEER: ChatPeer = {
  id: 'tbot',
  name: 'TBot',
  subtitle: 'Trợ lý AI của TaekLink',
  isBot: true,
};

export const REACTION_EMOJIS: readonly MessageReactionEmoji[] = ['❤️', '👍', '🔥', '👏', '😊'];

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
    prompt: 'Mình muốn đăng ký buổi học thử tại trung tâm',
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
