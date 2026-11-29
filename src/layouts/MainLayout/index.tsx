import clsx from 'clsx';
import {
  Compass,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ROUTES, tenantRoutes } from '@/constants/route.constants';
import { AvatarPopoverMenu } from '@/features/auth';
import { useAuthStore } from '@/features/auth';
import { useChatStore, type ChatThread } from '@/features/chat';
import { GlobalSettingsAndProfileModals } from '@/features/settings';
import { useAppStore } from '@/stores/app.store';
import { getHistoryGroupLabel } from '@/utils/date.utils';
import styles from './MainLayout.module.scss';

export function MainLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const isSidebarOpen = useAppStore((state) => state.isSidebarOpen);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);
  const provider = useAuthStore((state) => state.provider);

  const threads = useChatStore((state) => state.threads);
  const activeThreadId = useChatStore((state) => state.activeThreadId);
  const createNewThread = useChatStore((state) => state.createNewThread);
  const selectThread = useChatStore((state) => state.selectThread);
  const deleteThread = useChatStore((state) => state.deleteThread);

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

  const handleStartNewChat = () => {
    createNewThread();
    if (location.pathname !== chatPath) {
      navigate(chatPath);
    }
  };

  const handleSelectThread = (threadId: string) => {
    selectThread(threadId);
    if (location.pathname !== chatPath) {
      navigate(chatPath);
    }
  };

  const isKnowledgeRoute = tenantPath
    ? location.pathname.startsWith(knowledgeCatalogPath)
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
                            aria-label={`Xóa ${thread.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteThread(thread.id);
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
            </div>
          </>
        ) : (
          <div style={{ flex: 1 }} />
        )}

        <div className={styles.sidebarFooter}>
          {!isSidebarOpen ? (
            <div className={styles.statusIndicatorRow}>
              <Compass size={18} color="var(--text-muted)" />
            </div>
          ) : null}
          <AvatarPopoverMenu isSidebarOpen={isSidebarOpen} />
        </div>
      </aside>

      <main className={styles.mainStage}>
        <Outlet />
      </main>

      <GlobalSettingsAndProfileModals />
    </div>
  );
}
