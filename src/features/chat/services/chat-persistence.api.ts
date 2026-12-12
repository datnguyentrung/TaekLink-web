import { envConfig } from '@/config/env.config';

export type BackendChatConversation = {
  id: string;
  tenantId: string;
  userId: string | null;
  guestId: string | null;
  title: string;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type BackendChatMessage = {
  id: string;
  conversationId: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  uiPayload: {
    schemaVersion?: string;
    catalogId?: string;
    catalogHash?: string;
    contentBlocks?: Array<
      | { type: 'markdown'; text: string }
      | { type: 'a2ui'; messages: Record<string, unknown>[] }
    >;
    templates?: Record<string, Record<string, unknown>>;
  } | null;
  status: 'PENDING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  sequenceNo: number;
  clientMessageId: string | null;
  requestId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
};

export type BackendConversationListResponse = {
  items: BackendChatConversation[];
  total: number;
  hasMore: boolean;
  nextOffset: number | null;
};

export type BackendConversationDetailResponse = {
  conversation: BackendChatConversation;
  messages: BackendChatMessage[];
  hasMore: boolean;
  nextOffset: number | null;
};

export type ClaimGuestConversationsResponse = {
  claimedCount: number;
  conversationIds: string[];
};

async function requestJson<T>(
  path: string,
  init: RequestInit,
): Promise<T> {
  const response = await fetch(`${envConfig.agentApiUrl}${path}`, init);
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    let message = `HTTP ${response.status}`;
    if (text) {
      try {
        const parsed = JSON.parse(text) as { detail?: string; message?: string };
        message = parsed.detail || parsed.message || text;
      } catch {
        message = text;
      }
    }
    throw new Error(message);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export const chatPersistenceApi = {
  listConversations(
    headers: Record<string, string>,
    params: { q?: string; limit?: number; offset?: number } = {},
  ): Promise<BackendConversationListResponse> {
    const search = new URLSearchParams();
    if (params.q?.trim()) search.set('q', params.q.trim());
    if (params.limit !== undefined) search.set('limit', String(params.limit));
    if (params.offset !== undefined) search.set('offset', String(params.offset));
    const qs = search.toString();
    return requestJson<BackendConversationListResponse>(
      `/api/v1/chat/conversations${qs ? `?${qs}` : ''}`,
      { method: 'GET', headers },
    );
  },

  getConversation(
    headers: Record<string, string>,
    conversationId: string,
    params: { limit?: number; offset?: number } = {},
  ): Promise<BackendConversationDetailResponse> {
    const search = new URLSearchParams();
    if (params.limit !== undefined) search.set('limit', String(params.limit));
    if (params.offset !== undefined) search.set('offset', String(params.offset));
    const qs = search.toString();
    return requestJson<BackendConversationDetailResponse>(
      `/api/v1/chat/conversations/${encodeURIComponent(conversationId)}${qs ? `?${qs}` : ''}`,
      { method: 'GET', headers },
    );
  },

  renameConversation(
    headers: Record<string, string>,
    conversationId: string,
    title: string,
  ): Promise<BackendChatConversation> {
    return requestJson<BackendChatConversation>(
      `/api/v1/chat/conversations/${encodeURIComponent(conversationId)}`,
      {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      },
    );
  },

  deleteConversation(
    headers: Record<string, string>,
    conversationId: string,
  ): Promise<void> {
    return requestJson<void>(
      `/api/v1/chat/conversations/${encodeURIComponent(conversationId)}`,
      { method: 'DELETE', headers },
    );
  },

  claimGuestConversations(
    headers: Record<string, string>,
    guestToken: string,
  ): Promise<ClaimGuestConversationsResponse> {
    return requestJson<ClaimGuestConversationsResponse>(
      '/api/v1/chat/conversations/claim',
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ guestToken }),
      },
    );
  },
};
