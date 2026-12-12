export type ChatErrorCode =
  | 'MODEL_OVERLOADED'
  | 'RATE_LIMITED'
  | 'REQUEST_TIMEOUT'
  | 'CONNECTION_LOST'
  | 'PROCESSING_FAILED'
  | 'UNKNOWN_ERROR';

export const CHAT_FALLBACK_MESSAGES: Record<ChatErrorCode, string> = {
  MODEL_OVERLOADED:
    'TBot đang hơi bận một chút. Bạn vui lòng thử lại sau ít phút nhé!',
  RATE_LIMITED:
    'Hiện tại TBot đang tiếp nhận khá nhiều yêu cầu. Bạn vui lòng thử lại sau ít phút nhé!',
  REQUEST_TIMEOUT:
    'TBot chưa kịp xử lý yêu cầu của bạn. Bạn có thể thử lại nhé!',
  CONNECTION_LOST:
    'TBot đang gặp một chút gián đoạn kết nối. Bạn vui lòng thử lại sau nhé!',
  PROCESSING_FAILED:
    'TBot chưa thể xử lý yêu cầu của bạn lúc này. Bạn vui lòng thử lại sau nhé!',
  UNKNOWN_ERROR:
    'TBot đang gặp một chút trục trặc. Bạn vui lòng thử lại sau nhé!',
};

export class SseHttpError extends Error {
  readonly status: number;

  constructor(status: number, message?: string) {
    super(message ?? `SSE stream failed with HTTP ${status}`);
    this.name = 'SseHttpError';
    this.status = status;
  }
}

export class ChatStreamTimeoutError extends Error {
  constructor(message = 'Chat stream timed out') {
    super(message);
    this.name = 'ChatStreamTimeoutError';
  }
}

export class InvalidChatResponseError extends Error {
  constructor(message = 'Invalid chat response') {
    super(message);
    this.name = 'InvalidChatResponseError';
  }
}

const VALID_ERROR_CODES = new Set<ChatErrorCode>([
  'MODEL_OVERLOADED',
  'RATE_LIMITED',
  'REQUEST_TIMEOUT',
  'CONNECTION_LOST',
  'PROCESSING_FAILED',
  'UNKNOWN_ERROR',
]);

export function normalizeChatErrorCode(raw?: string | null): ChatErrorCode | null {
  if (!raw) return null;
  if (VALID_ERROR_CODES.has(raw as ChatErrorCode)) {
    return raw as ChatErrorCode;
  }
  if (raw === 'AI_PROCESSING_FAILED') {
    return 'PROCESSING_FAILED';
  }
  return null;
}

export function getFallbackMessageForCode(code?: string | null): string {
  const normalized = normalizeChatErrorCode(code) ?? 'UNKNOWN_ERROR';
  return CHAT_FALLBACK_MESSAGES[normalized];
}

export function isAuthHttpError(error: unknown): boolean {
  if (error instanceof SseHttpError) {
    return error.status === 401 || error.status === 403;
  }
  const status = (error as { response?: { status?: number }; status?: number } | null)
    ?.response?.status ?? (error as { status?: number } | null)?.status;
  return status === 401 || status === 403;
}

export function classifyFrontendChatError(
  error: unknown,
  explicitCode?: string | null,
): { code: ChatErrorCode; message: string } {
  const normalizedExplicit = normalizeChatErrorCode(explicitCode);
  if (normalizedExplicit) {
    return {
      code: normalizedExplicit,
      message: CHAT_FALLBACK_MESSAGES[normalizedExplicit],
    };
  }

  if (
    error instanceof ChatStreamTimeoutError ||
    (error instanceof Error &&
      (error.name === 'TimeoutError' ||
        error.message.toLowerCase().includes('timeout') ||
        error.message.toLowerCase().includes('timed out')))
  ) {
    return {
      code: 'REQUEST_TIMEOUT',
      message: CHAT_FALLBACK_MESSAGES.REQUEST_TIMEOUT,
    };
  }

  if (error instanceof SseHttpError) {
    if (error.status === 503) {
      return { code: 'MODEL_OVERLOADED', message: CHAT_FALLBACK_MESSAGES.MODEL_OVERLOADED };
    }
    if (error.status === 429) {
      return { code: 'RATE_LIMITED', message: CHAT_FALLBACK_MESSAGES.RATE_LIMITED };
    }
    if (error.status === 408 || error.status === 504) {
      return { code: 'REQUEST_TIMEOUT', message: CHAT_FALLBACK_MESSAGES.REQUEST_TIMEOUT };
    }
    if (error.status === 502) {
      return { code: 'CONNECTION_LOST', message: CHAT_FALLBACK_MESSAGES.CONNECTION_LOST };
    }
    if (error.status >= 500) {
      return { code: 'PROCESSING_FAILED', message: CHAT_FALLBACK_MESSAGES.PROCESSING_FAILED };
    }
  }

  const axiosStatus = (error as { response?: { status?: number } } | null)?.response?.status;
  if (typeof axiosStatus === 'number') {
    if (axiosStatus === 503) {
      return { code: 'MODEL_OVERLOADED', message: CHAT_FALLBACK_MESSAGES.MODEL_OVERLOADED };
    }
    if (axiosStatus === 429) {
      return { code: 'RATE_LIMITED', message: CHAT_FALLBACK_MESSAGES.RATE_LIMITED };
    }
    if (axiosStatus === 408 || axiosStatus === 504) {
      return { code: 'REQUEST_TIMEOUT', message: CHAT_FALLBACK_MESSAGES.REQUEST_TIMEOUT };
    }
    if (axiosStatus === 502) {
      return { code: 'CONNECTION_LOST', message: CHAT_FALLBACK_MESSAGES.CONNECTION_LOST };
    }
    if (axiosStatus >= 500) {
      return { code: 'PROCESSING_FAILED', message: CHAT_FALLBACK_MESSAGES.PROCESSING_FAILED };
    }
  }

  if (error instanceof InvalidChatResponseError) {
    return { code: 'PROCESSING_FAILED', message: CHAT_FALLBACK_MESSAGES.PROCESSING_FAILED };
  }

  if (
    error instanceof TypeError ||
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    (error instanceof Error &&
      /failed to fetch|network|load failed|connection|gián đoạn|err_connection/i.test(
        error.message,
      ))
  ) {
    return { code: 'CONNECTION_LOST', message: CHAT_FALLBACK_MESSAGES.CONNECTION_LOST };
  }

  return {
    code: 'UNKNOWN_ERROR',
    message: CHAT_FALLBACK_MESSAGES.UNKNOWN_ERROR,
  };
}
