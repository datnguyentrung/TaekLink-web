export type MessageReactionEmoji = '❤️' | '👍' | '🔥' | '👏' | '😊';

export type ChatPeer = {
  id: string;
  name: string;
  subtitle: string;
  isBot?: boolean;
  isOnline?: boolean;
};

export type ChatReplyPreview = {
  messageId: string;
  senderName: string;
  snippet: string;
};

export type ChatMessageStatus = 'SENDING' | 'FAILED' | 'SENT' | 'DELIVERED' | 'READ';

export type ChatMessageType = 'text' | 'image' | 'system';

export type ChatContentBlock =
  | { type: 'markdown'; text: string }
  | { type: 'a2ui'; messages: Record<string, unknown>[] };

export type ChatMessage = {
  id: string;
  clientMessageId: string;
  conversationId: string;
  senderId: string;
  sender: 'user' | 'peer';
  sequenceNo?: number;
  type: ChatMessageType;
  text: string;
  contentBlocks?: ChatContentBlock[];
  templates?: Record<string, Record<string, unknown>>;
  catalogId?: string;
  catalogHash?: string;
  timestamp: string;
  createdAt: number;
  serverAcceptedAt?: number;
  deliveredAt?: number;
  readAt?: number;
  status?: ChatMessageStatus;
  imageUri?: string;
  attachmentName?: string;
  replyTo?: ChatReplyPreview;
  reactions?: MessageReactionEmoji[];
  recalledAt?: number;
  isRecalled?: boolean;
  isHistorical?: boolean;
  isFallback?: boolean;
  isIncomplete?: boolean;
  errorCode?: string;
  retryClientMessageId?: string;
};

export type ConversationMemberState = {
  conversationId: string;
  userId: string;
  deliveredCursor: number;
  readCursor: number;
  deliveredAt?: number;
  readAt?: number;
  readReceiptEnabled: boolean;
};

export type ChatQuickAction = {
  id: string;
  title: string;
  prompt: string;
  iconKey: 'class-advice' | 'tuition' | 'trial' | 'schedule' | 'belt-exam';
};

export type ChatReceiptDisplay = {
  status: ChatMessageStatus;
  label: string;
  isError: boolean;
};

export type TBotProcessingStatus =
  | 'RECEIVED'
  | 'PROCESSING'
  | 'SEARCHING'
  | 'GENERATING'
  | 'COMPLETED'
  | 'FAILED';

export type ChatRenderItem = {
  message: ChatMessage;
  isClusterStart: boolean;
  isClusterEnd: boolean;
  showTimeSeparator: boolean;
  receipt: ChatReceiptDisplay | null;
};

export type ChatThread = {
  id: string;
  title: string;
  sessionId: string | null;
  createdAt: number;
  updatedAt: number;
  expiresAt?: number | null;
  isLoaded?: boolean;
  messages: ChatMessage[];
  peerState: ConversationMemberState;
};
