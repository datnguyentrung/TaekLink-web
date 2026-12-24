import * as Dialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import styles from '../ui.module.scss';

/** Off-canvas panel from the left edge. The title is announced, not drawn. */
export function Drawer({
  isOpen,
  title,
  onClose,
  children,
}: {
  isOpen: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.drawerBackdrop} />
        <Dialog.Content
          className={styles.drawerPanel}
          aria-describedby={undefined}
          // Keep the keyboard closed: do not focus the first field on open.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
        >
          <Dialog.Title className={styles.srOnly}>{title}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
