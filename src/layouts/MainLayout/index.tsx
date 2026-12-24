import clsx from 'clsx';
import {
  Compass,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Outlet, useOutletContext, useLocation, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ROUTES, tenantRoutes } from '@/constants/route.constants';
import {
  AvatarPopoverMenu,
  selectChatAccessToken,
  selectCurrentTenantId,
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
import { GlobalSettingsAndProfileModals } from '@/features/settings';
import { canViewDeletionRequests } from '@/features/users';
import { useAppStore } from '@/stores/app.store';
import { getHistoryGroupLabel } from '@/utils/date.utils';
import styles from './MainLayout.module.scss';

export function MainLayout() {
  const outletContext = useOutletContext<{ publicTenant?: { tenantId: string } } | null>();
  const navigate = useNavigate();
  const location = useLocation();
  const isSidebarOpen = useAppStore((state) => state.isSidebarOpen);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);
  const provider = useAuthStore((state) => state.provider);

  const threads = useChatStore((state) => state.threads);
  const activeThreadId = useChatStore((state) => state.activeThreadId);
  const isLoadingThreads = useChatStore((state) => state.isLoadingThreads);
  const hasMoreThreads = useChatStore((state) => state.hasMoreThreads);
  const threadsOffset = useChatStore((state) => state.threadsOffset);
  const setLoadingThreads = useChatStore((state) => state.setLoadingThreads);
  const setThreads = useChatStore((state) => state.setThreads);
  const appendThreads = useChatStore((state) => state.appendThreads);
  const createNewThread = useChatStore((state) => state.createNewThread);
  const selectThread = useChatStore((state) => state.selectThread);
  const renameThread = useChatStore((state) => state.renameThread);
  const deleteThread = useChatStore((state) => state.deleteThread);

  const isAuthenticated = useAuthStore(selectIsChatAuthenticated);
  const accessToken = useAuthStore(selectChatAccessToken);
  const storedTenantId = useAuthStore(selectCurrentTenantId);
  const currentTenantId = outletContext?.publicTenant?.tenantId ?? storedTenantId;

  const [searchQuery, setSearchQuery] = useState('');

  const groupedThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? threads.filter((t) => t.title.toLowerCase().includes(q))
      : threads;

    const groups = new Map<string, ChatThread[]>();
    for (const thread of filtered) {
      const label = getHistoryGroupLabel(thread.updatedAt);
      const list = groups.get(label) ?? [];
      list.push(thread);
      groups.set(label, list);
    }
    return Array.from(groups.entries());
  }, [searchQuery, threads]);

  const { tenantPath: paramTenantPath } = useParams<{ tenantPath: string }>();
  const activeTenantPath = useAuthStore((state) => state.activeTenant?.path);
  const tenantPath = paramTenantPath ?? activeTenantPath ?? '';
  const chatPath = tenantPath ? tenantRoutes.root(tenantPath) : ROUTES.ROOT;
  const knowledgeCatalogPath = tenantPath
    ? tenantRoutes.knowledgeCatalog(tenantPath)
    : ROUTES.LOGIN;
  const userManagementPath = tenantPath
    ? tenantRoutes.userDeletionRequests(tenantPath)
    : ROUTES.LOGIN;
  const authUser = useAuthStore((state) => state.user);
  const canViewUsers = canViewDeletionRequests(authUser?.permissions);

  // Sync conversation history from backend only when authenticated
  useEffect(() => {
    if (!isAuthenticated || !currentTenantId || !tenantPath) return;
    let cancelled = false;
    setLoadingThreads(true);

    void (async () => {
      try {
        const headers = await getChatAuthHeaders({
          tenantId: currentTenantId,
          tenantPath,
          isAuthenticated,
          accessToken,
        });

        if (isAuthenticated) {
          const guestToken = getStoredGuestToken(currentTenantId);
          if (guestToken) {
            try {
              const claimed = await chatPersistenceApi.claimGuestConversations(
                headers,
                guestToken,
              );
              clearStoredGuestToken(currentTenantId);
              if (claimed.claimedCount > 0 && !cancelled) {
                toast.success(
                  `Đã đồng bộ ${claimed.claimedCount} cuộc trò chuyện vào tài khoản của bạn.`,
                );
              }
            } catch {
              // Ignore expired/invalid guest token during claim
              clearStoredGuestToken(currentTenantId);
            }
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
    currentTenantId,
    tenantPath,
    isAuthenticated,
    accessToken,
    searchQuery,
    setLoadingThreads,
    setThreads,
  ]);

  const handleLoadMoreThreads = useCallback(async () => {
    if (!currentTenantId || !tenantPath || !hasMoreThreads) return;
    try {
      const headers = await getChatAuthHeaders({
        tenantId: currentTenantId,
        tenantPath,
        isAuthenticated,
        accessToken,
      });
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
  }, [
    currentTenantId,
    tenantPath,
    hasMoreThreads,
    isAuthenticated,
    accessToken,
    searchQuery,
    threadsOffset,
    appendThreads,
  ]);

  const handleStartNewChat = () => {
    createNewThread();
    if (location.pathname !== chatPath) {
      navigate(chatPath);
    }
  };

  const handleSelectThread = (threadId: string) => {
    selectThread(threadId);
    if (tenantPath) {
      navigate(tenantRoutes.chatSession(tenantPath, threadId));
    } else if (location.pathname !== chatPath) {
      navigate(chatPath);
    }
  };

  const handleRenameThread = async (thread: ChatThread) => {
    const nextTitle = window.prompt('Đổi tên cuộc trò chuyện', thread.title)?.trim();
    if (!nextTitle || nextTitle === thread.title) return;
    try {
      const headers = await getChatAuthHeaders({
        tenantId: currentTenantId,
        tenantPath,
        isAuthenticated,
        accessToken,
      });
      const updated = await chatPersistenceApi.renameConversation(
        headers,
        thread.id,
        nextTitle,
      );
      renameThread(thread.id, updated.title);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không đổi được tên hội thoại.');
    }
  };

  const handleDeleteThread = async (thread: ChatThread) => {
    try {
      const headers = await getChatAuthHeaders({
        tenantId: currentTenantId,
        tenantPath,
        isAuthenticated,
        accessToken,
      });
      await chatPersistenceApi.deleteConversation(headers, thread.id);
      deleteThread(thread.id);
      if (thread.id === activeThreadId && tenantPath) {
        navigate(chatPath);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không xóa được hội thoại.');
    }
  };

  const isKnowledgeRoute = tenantPath
    ? location.pathname.startsWith(knowledgeCatalogPath)
    : false;
  const isUsersRoute = tenantPath
    ? location.pathname.startsWith(tenantRoutes.users(tenantPath))
    : false;
  const isChatRoute = tenantPath
    ? location.pathname === chatPath || location.pathname.startsWith(`${chatPath}/c/`)
    : false;

  return (
    <div className={styles.appFrame}>
      {isChatRoute ? <div className={styles.fixedChatBackground} aria-hidden="true" /> : null}
      <aside
        aria-label="Thanh lịch sử trò chuyện và tài khoản"
        className={clsx(
          styles.sidebar,
          isSidebarOpen ? styles.sidebarExpanded : styles.sidebarCollapsed,
        )}
      >
        <div className={styles.sidebarTop}>
          {isSidebarOpen ? (
            <button
              type="button"
              onClick={() => navigate(chatPath)}
              className={styles.brandBtn}
            >
              <span className={styles.brandIcon}>
                <img
                  src="/images/logo/taeklink-logo.png"
                  alt="TaekLink Logo"
                  style={{ width: 42, height: 42, objectFit: 'contain' }}
                />
              </span>
              <span className={styles.brandText}>
                <span>T</span>Bot
              </span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={toggleSidebar}
            className={styles.iconToggleBtn}
            aria-label={isSidebarOpen ? 'Thu gọn thanh lịch sử' : 'Mở rộng thanh lịch sử'}
            title={isSidebarOpen ? 'Đóng lịch sử bên trái' : 'Mở lịch sử bên trái'}
          >
            {isSidebarOpen ? <PanelLeftClose size={19} /> : <PanelLeftOpen size={19} />}
          </button>
        </div>

        <div className={styles.primaryActions}>
          <button
            type="button"
            onClick={handleStartNewChat}
            className={clsx(
              styles.newChatBtn,
              !isSidebarOpen && styles.newChatBtnCollapsed,
            )}
            title="Cuộc trò chuyện mới với TBot"
          >
            <Plus size={18} color="#ffffff" />
            {isSidebarOpen ? <span>Cuộc trò chuyện mới</span> : null}
          </button>

          {provider !== 'supabase' ? (
            <button
              type="button"
              onClick={() => navigate(knowledgeCatalogPath)}
              className={clsx(
                styles.navShortcutBtn,
                !isSidebarOpen && styles.newChatBtnCollapsed,
                isKnowledgeRoute && styles.navShortcutActive,
              )}
              title="Bộ sưu tập biểu mẫu (9)"
            >
              <Sparkles size={17} color="var(--brand-primary)" />
              {isSidebarOpen ? <span>Bộ sưu tập biểu mẫu (9)</span> : null}
            </button>
          ) : null}

          {provider !== 'supabase' && canViewUsers ? (
            <button
              type="button"
              onClick={() => navigate(userManagementPath)}
              className={clsx(
                styles.navShortcutBtn,
                !isSidebarOpen && styles.newChatBtnCollapsed,
                isUsersRoute && styles.navShortcutActive,
              )}
              title="Quản lý người dùng · Yêu cầu xoá tài khoản"
            >
              <Users size={17} color="var(--brand-primary)" />
              {isSidebarOpen ? <span>Quản lý người dùng</span> : null}
            </button>
          ) : null}
        </div>

        {isSidebarOpen ? (
          <>
            <div className={styles.searchWrap}>
              <div className={styles.searchBox}>
                <Search size={14} color="var(--text-muted)" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm lịch sử trò chuyện..."
                  aria-label="Tìm lịch sử trò chuyện"
                />
              </div>
            </div>

            <div className={styles.historyListArea}>
              {groupedThreads.map(([groupLabel, items]) => (
                <div key={groupLabel}>
                  <div className={styles.historyGroupLabel}>{groupLabel}</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {items.map((thread) => {
                      const active =
                        thread.id === activeThreadId &&
                        isChatRoute;
                      return (
                        <div
                          key={thread.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleSelectThread(thread.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleSelectThread(thread.id);
                            }
                          }}
                          className={clsx(
                            styles.threadItem,
                            active && styles.threadItemActive,
                          )}
                        >
                          <MessageSquare size={15} style={{ flexShrink: 0 }} />
                          <span className={styles.threadTitle}>{thread.title}</span>
                          <button
                            type="button"
                            aria-label={`Đổi tên ${thread.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleRenameThread(thread);
                            }}
                            className={styles.deleteThreadBtn}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Xóa ${thread.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteThread(thread);
                            }}
                            className={styles.deleteThreadBtn}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
              {isLoadingThreads && groupedThreads.length === 0 ? (
                <div style={{ padding: '12px 10px', fontSize: 12.5, opacity: 0.7 }}>
                  Đang tải lịch sử...
                </div>
              ) : null}
              {!isLoadingThreads && groupedThreads.length === 0 ? (
                <div style={{ padding: '12px 10px', fontSize: 12.5, opacity: 0.65 }}>
                  Chưa có cuộc trò chuyện nào.
                </div>
              ) : null}
              {hasMoreThreads ? (
                <button
                  type="button"
                  onClick={() => void handleLoadMoreThreads()}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    marginTop: 6,
                    fontSize: 12.5,
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    opacity: 0.8,
                  }}
                >
                  Tải thêm...
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <div style={{ flex: 1 }} />
        )}

        <div className={styles.sidebarFooter}>
          {!isAuthenticated ? (
            isSidebarOpen ? (
              <div
                style={{
                  padding: '12px 10px 6px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div
                  style={{
                    fontSize: 14,
                    fontWeight: 700,
                    lineHeight: 1.35,
                    color: '#111827',
                  }}
                >
                  Nhận phản hồi phù hợp với nhu cầu của bạn
                </div>
                <div
                  style={{
                    fontSize: 12.5,
                    lineHeight: 1.45,
                    color: '#4b5563',
                  }}
                >
                  Đăng nhập để nhận câu trả lời dựa trên các đoạn chat đã lưu, cũng như tạo hình ảnh và tải lên tệp.
                </div>
                <button
                  type="button"
                  onClick={() => navigate(ROUTES.LOGIN)}
                  style={{
                    marginTop: 4,
                    width: '100%',
                    height: 38,
                    borderRadius: 9999,
                    border: 'none',
                    backgroundColor: '#f3f4f6',
                    color: '#111827',
                    fontSize: 13.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Đăng nhập
                </button>
              </div>
            ) : (
              <div className={styles.statusIndicatorRow}>
                <Compass size={18} color="var(--text-muted)" />
              </div>
            )
          ) : (
            <>
              {!isSidebarOpen ? (
                <div className={styles.statusIndicatorRow}>
                  <Compass size={18} color="var(--text-muted)" />
                </div>
              ) : null}
              <AvatarPopoverMenu isSidebarOpen={isSidebarOpen} />
            </>
          )}
        </div>
      </aside>

      <main className={styles.mainStage}>
        <Outlet context={outletContext} />
      </main>

      <GlobalSettingsAndProfileModals />
    </div>
  );
}
