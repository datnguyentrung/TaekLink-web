import clsx from 'clsx';
import { Menu, Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useOutletContext, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Drawer } from '@/components/ui/Drawer';
import { ROUTES, tenantRoutes } from '@/constants/route.constants';
import {
  selectCurrentTenantId,
  selectIsChatAuthenticated,
  useAuthStore,
} from '@/features/auth';
import { useChatStore } from '@/features/chat';
import { GlobalSettingsAndProfileModals } from '@/features/settings';
import { canViewDeletionRequests } from '@/features/users';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { ShellNavContext } from '@/hooks/useShellNav';
import { useVisualViewportHeight } from '@/hooks/useVisualViewportHeight';
import { useAppStore } from '@/stores/app.store';
import { Sidebar, type SidebarLink } from './Sidebar';
import { ThreadList } from './ThreadList';
import { useThreadHistory } from './useThreadHistory';
import styles from './MainLayout.module.scss';

const PHONE = '(max-width: 767.98px)';

export function MainLayout() {
  const outletContext = useOutletContext<{ publicTenant?: { tenantId: string } } | null>();
  const navigate = useNavigate();
  const location = useLocation();
  const isSidebarOpen = useAppStore((state) => state.isSidebarOpen);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);
  const provider = useAuthStore((state) => state.provider);

  const activeThreadId = useChatStore((state) => state.activeThreadId);
  const createNewThread = useChatStore((state) => state.createNewThread);
  const selectThread = useChatStore((state) => state.selectThread);

  const isAuthenticated = useAuthStore(selectIsChatAuthenticated);
  const storedTenantId = useAuthStore(selectCurrentTenantId);
  const currentTenantId = outletContext?.publicTenant?.tenantId ?? storedTenantId;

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

  const history = useThreadHistory(currentTenantId, tenantPath);

  const isPhone = useMediaQuery(PHONE);
  const frameRef = useRef<HTMLDivElement>(null);
  useVisualViewportHeight(frameRef);

  // The drawer belongs to the page it was opened on, so navigating closes it.
  const [menuOpenedAt, setMenuOpenedAt] = useState<string | null>(null);
  const isMenuOpen = isPhone && menuOpenedAt === location.key;
  const closeMenu = useCallback(() => setMenuOpenedAt(null), []);
  const shellNav = useMemo(
    () => (isPhone ? { openMenu: () => setMenuOpenedAt(location.key) } : null),
    [isPhone, location.key],
  );

  // Settings, profile and explore open over the page, so get the drawer out of the way.
  useEffect(
    () =>
      useAppStore.subscribe((state) => {
        if (state.isSettingsModalOpen || state.isProfileModalOpen || state.isExploreModalOpen) {
          closeMenu();
        }
      }),
    [closeMenu],
  );

  const handleStartNewChat = () => {
    closeMenu();
    createNewThread();
    if (location.pathname !== chatPath) {
      navigate(chatPath);
    }
  };

  const handleSelectThread = (threadId: string) => {
    closeMenu();
    selectThread(threadId);
    if (tenantPath) {
      navigate(tenantRoutes.chatSession(tenantPath, threadId));
    } else if (location.pathname !== chatPath) {
      navigate(chatPath);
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

  const links: SidebarLink[] = [];
  if (provider !== 'supabase') {
    links.push({
      key: 'knowledge',
      label: 'Bộ sưu tập biểu mẫu (9)',
      title: 'Bộ sưu tập biểu mẫu (9)',
      active: isKnowledgeRoute,
      onClick: () => navigate(knowledgeCatalogPath),
    });
    if (canViewUsers) {
      links.push({
        key: 'users',
        label: 'Quản lý người dùng',
        title: 'Quản lý người dùng · Yêu cầu xoá tài khoản',
        active: isUsersRoute,
        onClick: () => navigate(userManagementPath),
      });
    }
  }

  const renderSidebar = (inDrawer: boolean) => (
    <Sidebar
      expanded={inDrawer || isSidebarOpen}
      inDrawer={inDrawer}
      isAuthenticated={isAuthenticated}
      links={links}
      onToggle={inDrawer ? closeMenu : toggleSidebar}
      onHome={() => {
        closeMenu();
        navigate(chatPath);
      }}
      onNewChat={handleStartNewChat}
      onLogin={() => navigate(ROUTES.LOGIN)}
    >
      <ThreadList
        history={history}
        activeThreadId={isChatRoute ? activeThreadId : null}
        onSelect={handleSelectThread}
        onDeleted={(threadId) => {
          if (threadId === activeThreadId && tenantPath) {
            navigate(chatPath);
          }
        }}
      />
    </Sidebar>
  );

  return (
    <ShellNavContext.Provider value={shellNav}>
      <div ref={frameRef} className={styles.appFrame}>
        {isChatRoute ? <div className={styles.fixedChatBackground} aria-hidden="true" /> : null}
        {isPhone ? (
          <Drawer isOpen={isMenuOpen} title="Lịch sử trò chuyện và tài khoản" onClose={closeMenu}>
            {renderSidebar(true)}
          </Drawer>
        ) : (
          <aside
            aria-label="Thanh lịch sử trò chuyện và tài khoản"
            className={clsx(
              styles.sidebar,
              isSidebarOpen ? styles.sidebarExpanded : styles.sidebarCollapsed,
            )}
          >
            {renderSidebar(false)}
          </aside>
        )}

        <main className={styles.mainStage}>
          {/* The chat page has its own header with the menu button. */}
          {isPhone && !isChatRoute ? (
            <div className={styles.phoneBar}>
              <button
                type="button"
                className={styles.phoneBarBtn}
                onClick={shellNav?.openMenu}
                aria-label="Mở menu"
              >
                <Menu size={22} />
              </button>
              <button type="button" className={styles.phoneBarTitle} onClick={() => navigate(chatPath)}>
                <span>T</span>Bot
              </button>
              <button
                type="button"
                className={styles.phoneBarBtn}
                onClick={handleStartNewChat}
                aria-label="Cuộc trò chuyện mới"
              >
                <Plus size={22} />
              </button>
            </div>
          ) : null}
          <div className={styles.page}>
            <Outlet context={outletContext} />
          </div>
        </main>

        <GlobalSettingsAndProfileModals />
      </div>
    </ShellNavContext.Provider>
  );
}
