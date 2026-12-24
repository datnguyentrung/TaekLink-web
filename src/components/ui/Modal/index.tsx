import * as Dialog from '@radix-ui/react-dialog';
import clsx from 'clsx';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import styles from '../ui.module.scss';

export type ModalProps = {
  isOpen: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  size?: 'md' | 'lg';
};

/** Centered dialog on larger screens, bottom sheet on phones. */
export function Modal({ isOpen, title, onClose, children, size = 'md' }: ModalProps) {
  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.modalBackdrop}>
          <Dialog.Content
            className={clsx(styles.modalPanel, size === 'lg' && styles.modalPanelLg)}
            aria-describedby={undefined}
          >
            <div className={styles.modalHeader}>
              <Dialog.Title className={styles.modalTitle}>{title}</Dialog.Title>
              <Dialog.Close className={styles.iconClose} aria-label="Đóng cửa sổ">
                <X size={18} />
              </Dialog.Close>
            </div>
            <div className={styles.modalBody}>{children}</div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
