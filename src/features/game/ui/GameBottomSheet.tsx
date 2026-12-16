import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface GameBottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  footer?: ReactNode;
  sheetClassName?: string;
  variant?: 'sheet' | 'dialog';
  suspended?: boolean;
  guided?: boolean;
  tutorialControl?: boolean;
  preserveBackground?: boolean;
  children: ReactNode;
}

export function GameBottomSheet({ open, onClose, title, footer, sheetClassName, variant = 'sheet', suspended = false, guided = false, tutorialControl = false, preserveBackground = false, children }: GameBottomSheetProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open || suspended || guided) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus({ preventScroll: preserveBackground });
    }, 0);

    const onKeyDown = (e: KeyboardEvent) => {
      // Keep game controls on window from receiving keys intended for this dialog.
      if (preserveBackground) e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab' && sheetRef.current) {
        const focusables = sheetRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus?.({ preventScroll: preserveBackground });
    };
  }, [open, suspended, guided, onClose, preserveBackground]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div className="tk-game-root" style={preserveBackground ? { position: 'fixed', inset: 0, zIndex: 10000, background: 'transparent' } : undefined} data-tutorial-control={tutorialControl || undefined} inert={suspended} aria-hidden={suspended || undefined}>
      <div
        className={`rpg-sheet-backdrop ${variant === 'dialog' ? 'rpg-sheet-backdrop--centered' : ''} ${preserveBackground ? 'rpg-sheet-backdrop--preserve-background' : ''}`}
        style={{ zIndex: tutorialControl ? 14000 : variant === 'dialog' ? 10000 : 9999 }}
        role="dialog"
        aria-modal={guided ? undefined : true}
        aria-label={title ?? 'Chi tiết'}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div ref={sheetRef} className={`rpg-sheet ${variant === 'dialog' ? 'rpg-sheet--dialog' : ''} ${sheetClassName ?? ''}`}>
          {variant === 'sheet' && <div className="flex shrink-0 justify-center pb-2 pt-1">
            <div className="h-1 w-10 rounded-full bg-slate-600" />
          </div>}
          {title && (
            <div className="mb-2.5 flex shrink-0 items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-amber-300">{title}</h3>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={onClose}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-slate-800 px-3 text-xs font-bold text-slate-200"
                aria-label="Đóng"
              >
                ✕
              </button>
            </div>
          )}
          <div className="rpg-sheet-body min-h-0 flex-1">{children}</div>
          {footer && <div className="rpg-sheet-footer shrink-0">{footer}</div>}
        </div>
      </div>
    </div>,
    document.body
  );
}
