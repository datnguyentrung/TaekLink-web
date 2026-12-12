import clsx from 'clsx';
import {
  BookOpenCheck,
  ChevronRight,
  CircleUserRound,
  Clock,
  Compass,
  LifeBuoy,
  LogIn,
  LogOut,
  Repeat,
  Settings,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Avatar } from '@/components/ui/Avatar';
import { ROUTES, tenantRoutes } from '@/constants/route.constants';
import { useAppStore } from '@/stores/app.store';
import { useLogoutMutation } from '../queries/auth.mutations';
import {
  selectDisplayUserName,
  selectIsChatAuthenticated,
  useAuthStore,
} from '../stores/auth.store';
import { contextRoleLabel } from '../utils/auth.utils';
import styles from './auth.module.scss';

export function AvatarPopoverMenu({ isSidebarOpen }: { isSidebarOpen: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const isAuthenticated = useAuthStore(selectIsChatAuthenticated);
  const displayName = useAuthStore(selectDisplayUserName);
  const provider = useAuthStore((state) => state.provider);
  const activeContext = useAuthStore((state) => state.activeContext);
  const activeTenant = useAuthStore((state) => state.activeTenant);
  const setSettingsModalOpen = useAppStore((state) => state.setSettingsModalOpen);
  const setProfileModalOpen = useAppStore((state) => state.setProfileModalOpen);
  const setExploreModalOpen = useAppStore((state) => state.setExploreModalOpen);

  const logoutMutation = useLogoutMutation();

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen]);

  const roleSubtitle = isAuthenticated
    ? provider === 'supabase' ? 'Tài khoản Google' : `${contextRoleLabel(activeContext)} · Plus`
    : 'Chưa đăng nhập · Khách';

  const { tenantPath: paramTenantPath } = useParams<{ tenantPath: string }>();
  const activeTenantPath = useAuthStore((state) => state.activeTenant?.path);
  const tenantPath = paramTenantPath ?? activeTenantPath ?? '';

  const handleGoLogin = () => {
    setIsOpen(false);
    navigate(ROUTES.LOGIN);
  };

  const handleOpenExplore = () => {
    setIsOpen(false);
    setExploreModalOpen(true);
  };

  const handleSwitchContext = () => {
    setIsOpen(false);
    navigate(`${ROUTES.CONTEXT_SELECT}?mode=switch`);
  };

  const handleOpenProfile = () => {
    setIsOpen(false);
    if (!isAuthenticated) {
      navigate(ROUTES.LOGIN);
      return;
    }
    setProfileModalOpen(true);
  };

  const handleOpenSettings = () => {
    setIsOpen(false);
    setSettingsModalOpen(true);
  };

  const handleLogout = async () => {
    setIsOpen(false);
    await logoutMutation.mutateAsync();
    toast.success('Đã đăng xuất khỏi phiên làm việc.');
    navigate(tenantPath ? tenantRoutes.root(tenantPath) : ROUTES.ROOT);
  };

  return (
    <div ref={rootRef} className={styles.popoverRoot}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={clsx(styles.triggerWrap, !isSidebarOpen && styles.triggerCollapsed)}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label="Mở menu tài khoản và tri thức trung tâm"
      >
        <span className={styles.triggerAvatarFrame}>
          <Avatar
            name={isAuthenticated ? displayName : 'A'}
            size={30}
            tone="teal"
          />
        </span>
        {isSidebarOpen ? (
          <div className={styles.triggerInfo}>
            <div className={styles.triggerName}>
              {isAuthenticated ? displayName : 'Khách (Chưa đăng nhập)'}
            </div>
            <div className={styles.triggerTier}>
              {activeTenant ? activeTenant.code : roleSubtitle}
            </div>
          </div>
        ) : null}
      </button>

      {isOpen ? (
        <div
          role="menu"
          aria-label="Menu tài khoản"
          className={clsx(
            styles.floatingCard,
            isSidebarOpen && styles.floatingCardSidebarOpen,
          )}
        >
          <button
            type="button"
            role="menuitem"
            className={styles.profileHeaderBtn}
            onClick={isAuthenticated ? handleOpenProfile : handleGoLogin}
          >
            <Avatar
              name={isAuthenticated ? displayName : 'A'}
              size={34}
              tone="teal"
            />
            <div className={styles.profileMeta}>
              <div className={styles.profileName}>
                {isAuthenticated ? displayName : 'Khách TaekLink'}
              </div>
              <div className={styles.profileSub}>{roleSubtitle}</div>
            </div>
            <ChevronRight size={16} className={styles.chevron} />
          </button>

          <div className={styles.divider} />

          <div className={styles.menuList}>
            <button
              type="button"
              role="menuitem"
              className={clsx(styles.menuItem, styles.menuItemHighlight)}
              onClick={handleOpenExplore}
            >
              <span className={styles.menuItemLeft}>
                <Compass size={18} className={styles.menuIcon} />
                <span>Khám phá</span>
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              className={styles.menuItem}
              onClick={() => {
                setIsOpen(false);
                navigate(
                  tenantPath ? tenantRoutes.knowledgeWorkbench(tenantPath) : ROUTES.LOGIN,
                );
              }}
            >
              <span className={styles.menuItemLeft}>
                <BookOpenCheck size={18} className={styles.menuIcon} />
                <span>Quản trị & Duyệt tri thức</span>
              </span>
            </button>

            {isAuthenticated && provider === 'legacy' ? (
              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={handleSwitchContext}
              >
                <span className={styles.menuItemLeft}>
                  <Repeat size={18} className={styles.menuIcon} />
                  <span>Tùy chỉnh ngữ cảnh / Hồ sơ</span>
                </span>
              </button>
            ) : (
              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={handleOpenSettings}
              >
                <span className={styles.menuItemLeft}>
                  <Clock size={18} className={styles.menuIcon} />
                  <span>Tùy chỉnh cá nhân</span>
                </span>
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              className={styles.menuItem}
              onClick={handleOpenProfile}
            >
              <span className={styles.menuItemLeft}>
                <CircleUserRound size={18} className={styles.menuIcon} />
                <span>Hồ sơ</span>
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              className={styles.menuItem}
              onClick={handleOpenSettings}
            >
              <span className={styles.menuItemLeft}>
                <Settings size={18} className={styles.menuIcon} />
                <span>Cài đặt</span>
              </span>
            </button>
          </div>

          <div className={styles.divider} />

          <div className={styles.menuList}>
            <button
              type="button"
              role="menuitem"
              className={styles.menuItem}
              onClick={() => {
                setIsOpen(false);
                toast.info(
                  'Trợ giúp TaekLink: Chatbot kết nối Python ADK (SSE), Nghiệp vụ & Tri thức gọi qua Java Gateway.',
                );
              }}
            >
              <span className={styles.menuItemLeft}>
                <LifeBuoy size={18} className={styles.menuIcon} />
                <span>Trợ giúp</span>
              </span>
              <ChevronRight size={16} className={styles.chevron} />
            </button>

            {isAuthenticated ? (
              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={() => void handleLogout()}
              >
                <span className={styles.menuItemLeft}>
                  <LogOut size={18} className={styles.menuIcon} />
                  <span>Đăng xuất</span>
                </span>
              </button>
            ) : (
              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={handleGoLogin}
              >
                <span className={styles.menuItemLeft}>
                  <LogIn size={18} className={styles.menuIcon} />
                  <span>Đăng nhập</span>
                </span>
              </button>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
