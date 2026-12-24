import { Menu, MoreHorizontal, PanelLeft, Share, SlidersHorizontal } from 'lucide-react';
import { useShellNav } from '@/hooks/useShellNav';
import styles from './ChatHeader.module.scss';

export function ChatHeader({
  title,
  showSidebarToggle,
  isAuthenticated,
  onOpenSidebar,
  onLogin,
  onReset,
  onShare,
  onToggleQuickActions,
  onOpenTrial,
}: {
  title: string | null;
  /** Desktop only: the history sidebar is collapsed. */
  showSidebarToggle: boolean;
  isAuthenticated: boolean;
  onOpenSidebar: () => void;
  onLogin: () => void;
  onReset: () => void;
  onShare: () => void;
  onToggleQuickActions: () => void;
  onOpenTrial: () => void;
}) {
  // Present on phones only, where the sidebar and the trial mascot are not on screen.
  const shell = useShellNav();

  return (
    <header className={styles.chatHeader}>
      <div className={styles.headerLeft}>
        {shell ? (
          <button type="button" className={styles.menuBtn} onClick={shell.openMenu} aria-label="Mở menu">
            <Menu size={22} />
          </button>
        ) : showSidebarToggle ? (
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label="Mở thanh lịch sử bên trái"
            className={styles.sidebarOpenBtn}
          >
            <PanelLeft size={18} />
          </button>
        ) : null}

        {title ? <div className={styles.tenantHeaderTitle}>{title}</div> : null}
      </div>

      <div className={styles.headerRight}>
        {shell ? (
          <button type="button" className={styles.trialBtn} onClick={onOpenTrial}>
            Học thử
          </button>
        ) : null}

        {!isAuthenticated ? (
          <>
            <button type="button" onClick={onLogin} className={styles.loginBtn}>
              Đăng nhập
            </button>
            {shell ? null : (
              <button type="button" onClick={onLogin} className={styles.registerBtn}>
                Đăng ký miễn phí
              </button>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onReset}
              className={styles.headerIconBtn}
              title="Làm mới cuộc trò chuyện"
              aria-label="Làm mới cuộc trò chuyện"
            >
              <MoreHorizontal size={18} />
            </button>
            <button
              type="button"
              onClick={onShare}
              className={styles.headerIconBtn}
              title="Chia sẻ / Sao chép cuộc trò chuyện"
              aria-label="Chia sẻ cuộc trò chuyện"
            >
              <Share size={17} />
            </button>
            {/* The composer has the same toggle, so phones can do without this one. */}
            {shell ? null : (
              <button
                type="button"
                onClick={onToggleQuickActions}
                className={styles.headerIconBtn}
                title="Bật/tắt gợi ý nhanh"
                aria-label="Bật tắt gợi ý nhanh"
              >
                <SlidersHorizontal size={17} />
              </button>
            )}
          </>
        )}
      </div>
    </header>
  );
}
