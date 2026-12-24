import clsx from 'clsx';
import { Compass, PanelLeftClose, PanelLeftOpen, Plus, Sparkles, Users, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { AvatarPopoverMenu } from '@/features/auth';
import { GuestPrompt } from './GuestPrompt';
import styles from './MainLayout.module.scss';

export type SidebarLink = {
  key: 'knowledge' | 'users';
  label: string;
  title: string;
  active: boolean;
  onClick: () => void;
};

const LINK_ICONS = { knowledge: Sparkles, users: Users };

/** Content of the chat sidebar. Rendered in a column on desktop and in a drawer on phones. */
export function Sidebar({
  expanded,
  inDrawer = false,
  isAuthenticated,
  links,
  onToggle,
  onHome,
  onNewChat,
  onLogin,
  children,
}: {
  expanded: boolean;
  inDrawer?: boolean;
  isAuthenticated: boolean;
  links: SidebarLink[];
  onToggle: () => void;
  onHome: () => void;
  onNewChat: () => void;
  onLogin: () => void;
  /** The conversation history; only shown when expanded. */
  children: ReactNode;
}) {
  const toggleLabel = inDrawer
    ? 'Đóng menu'
    : expanded
      ? 'Thu gọn thanh lịch sử'
      : 'Mở rộng thanh lịch sử';

  return (
    <>
      <div className={styles.sidebarTop}>
        {expanded ? (
          <button type="button" onClick={onHome} className={styles.brandBtn}>
            <span className={styles.brandIcon}>
              <img src="/images/logo/taeklink-logo.png" alt="TaekLink Logo" width={42} height={42} />
            </span>
            <span className={styles.brandText}>
              <span>T</span>Bot
            </span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={onToggle}
          className={styles.iconToggleBtn}
          aria-label={toggleLabel}
          title={toggleLabel}
        >
          {inDrawer ? <X size={20} /> : expanded ? <PanelLeftClose size={19} /> : <PanelLeftOpen size={19} />}
        </button>
      </div>

      <div className={styles.primaryActions}>
        <button
          type="button"
          onClick={onNewChat}
          className={clsx(styles.newChatBtn, !expanded && styles.newChatBtnCollapsed)}
          title="Cuộc trò chuyện mới với TBot"
          aria-label="Cuộc trò chuyện mới"
        >
          <Plus size={18} color="#ffffff" />
          {expanded ? <span>Cuộc trò chuyện mới</span> : null}
        </button>

        {links.map((link) => {
          const Icon = LINK_ICONS[link.key];
          return (
            <button
              key={link.key}
              type="button"
              onClick={link.onClick}
              aria-current={link.active ? 'page' : undefined}
              aria-label={link.label}
              className={clsx(
                styles.navShortcutBtn,
                !expanded && styles.newChatBtnCollapsed,
                link.active && styles.navShortcutActive,
              )}
              title={link.title}
            >
              <Icon size={17} color="var(--brand-primary)" />
              {expanded ? <span>{link.label}</span> : null}
            </button>
          );
        })}
      </div>

      {expanded ? children : <div className={styles.spacer} />}

      <div className={styles.sidebarFooter}>
        {!isAuthenticated ? (
          expanded ? (
            <GuestPrompt onLogin={onLogin} />
          ) : (
            <div className={styles.statusIndicatorRow}>
              <Compass size={18} color="var(--text-muted)" />
            </div>
          )
        ) : (
          <>
            {!expanded ? (
              <div className={styles.statusIndicatorRow}>
                <Compass size={18} color="var(--text-muted)" />
              </div>
            ) : null}
            <AvatarPopoverMenu isSidebarOpen={expanded} />
          </>
        )}
      </div>
    </>
  );
}
