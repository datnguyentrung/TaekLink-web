import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  selectChatAccessToken,
  selectIsChatAuthenticated,
  useAuthStore,
} from '@/features/auth';
import {
  chatPersistenceApi,
  clearStoredGuestToken,
  getChatAuthHeaders,
  getStoredGuestToken,
  mapBackendConversation,
  useChatStore,
  type ChatThread,
} from '@/features/chat';
import { getHistoryGroupLabel } from '@/utils/date.utils';

/** Conversation history of the current tenant: syncing, searching, paging, editing. */
export function useThreadHistory(tenantId: string, tenantPath: string) {
  const threads = useChatStore((state) => state.threads);
  const isLoading = useChatStore((state) => state.isLoadingThreads);
  const hasMore = useChatStore((state) => state.hasMoreThreads);
  const threadsOffset = useChatStore((state) => state.threadsOffset);
  const setLoadingThreads = useChatStore((state) => state.setLoadingThreads);
  const setThreads = useChatStore((state) => state.setThreads);
  const appendThreads = useChatStore((state) => state.appendThreads);
  const renameThread = useChatStore((state) => state.renameThread);
  const deleteThread = useChatStore((state) => state.deleteThread);

  const isAuthenticated = useAuthStore(selectIsChatAuthenticated);
  const accessToken = useAuthStore(selectChatAccessToken);

  const [searchQuery, setSearchQuery] = useState('');

  const groups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? threads.filter((t) => t.title.toLowerCase().includes(q))
      : threads;

    const byLabel = new Map<string, ChatThread[]>();
    for (const thread of filtered) {
      const label = getHistoryGroupLabel(thread.updatedAt);
      const list = byLabel.get(label) ?? [];
      list.push(thread);
      byLabel.set(label, list);
    }
    return Array.from(byLabel.entries());
  }, [searchQuery, threads]);

  const getHeaders = useCallback(
    () => getChatAuthHeaders({ tenantId, tenantPath, isAuthenticated, accessToken }),
    [tenantId, tenantPath, isAuthenticated, accessToken],
  );

  // Sync conversation history from backend only when authenticated
  useEffect(() => {
    if (!isAuthenticated || !tenantId || !tenantPath) return;
    let cancelled = false;
    setLoadingThreads(true);

    void (async () => {
      try {
        const headers = await getHeaders();

        const guestToken = getStoredGuestToken(tenantId);
        if (guestToken) {
          try {
            const claimed = await chatPersistenceApi.claimGuestConversations(headers, guestToken);
            clearStoredGuestToken(tenantId);
            if (claimed.claimedCount > 0 && !cancelled) {
              toast.success(
                `Đã đồng bộ ${claimed.claimedCount} cuộc trò chuyện vào tài khoản của bạn.`,
              );
            }
          } catch {
            // Ignore expired/invalid guest token during claim
            clearStoredGuestToken(tenantId);
          }
        }

        const list = await chatPersistenceApi.listConversations(headers, {
          q: searchQuery.trim() || undefined,
          limit: 30,
          offset: 0,
        });
        if (cancelled) return;
        setThreads(
          list.items.map(mapBackendConversation),
          list.hasMore,
          list.nextOffset ?? list.items.length,
        );
      } catch {
        // Keep UI responsive if backend is temporarily unreachable
      } finally {
        if (!cancelled) setLoadingThreads(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    tenantId,
    tenantPath,
    isAuthenticated,
    getHeaders,
    searchQuery,
    setLoadingThreads,
    setThreads,
  ]);

  const loadMore = useCallback(async () => {
    if (!tenantId || !tenantPath || !hasMore) return;
    try {
      const headers = await getHeaders();
      const list = await chatPersistenceApi.listConversations(headers, {
        q: searchQuery.trim() || undefined,
        limit: 30,
        offset: threadsOffset,
      });
      appendThreads(
        list.items.map(mapBackendConversation),
        list.hasMore,
        list.nextOffset ?? threadsOffset + list.items.length,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải thêm được lịch sử.');
    }
  }, [tenantId, tenantPath, hasMore, getHeaders, searchQuery, threadsOffset, appendThreads]);

  const rename = async (thread: ChatThread, nextTitle: string) => {
    try {
      const headers = await getHeaders();
      const updated = await chatPersistenceApi.renameConversation(headers, thread.id, nextTitle);
      renameThread(thread.id, updated.title);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không đổi được tên hội thoại.');
    }
  };

  /** Resolves to true when the conversation was deleted. */
  const remove = async (thread: ChatThread) => {
    try {
      const headers = await getHeaders();
      await chatPersistenceApi.deleteConversation(headers, thread.id);
      deleteThread(thread.id);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không xóa được hội thoại.');
      return false;
    }
  };

  return { searchQuery, setSearchQuery, groups, isLoading, hasMore, loadMore, rename, remove };
}
