import { useEffect, useMemo } from 'react';
import { X } from 'lucide-react';
import { adaptA2uiMessages } from '../generative-ui/a2ui-adapter';
import { DynamicUiRenderer } from '../generative-ui/renderer/DynamicUiRenderer';
import type { CompiledTemplateBundle } from '../generative-ui/template-cache';
import type { InteractionEvent } from '../generative-ui/types';
import styles from './TemplateSurfaceModal.module.css';

interface TemplateSurfaceModalProps {
  bundle: CompiledTemplateBundle;
  messages: Record<string, unknown>[];
  onInteraction: (event: InteractionEvent) => void | Promise<void | { completed: boolean }>;
  onClose: () => void;
}

export function TemplateSurfaceModal({
  bundle,
  messages,
  onInteraction,
  onClose,
}: TemplateSurfaceModalProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const adapted = useMemo(
    () => adaptA2uiMessages(messages, `tpl-${bundle.templateId}`),
    [bundle.templateId, messages],
  );

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="a2ui-template-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.dialog}>
        <div className={styles.header}>
          <div>
            <h2 id="a2ui-template-modal-title" className={styles.title}>
              {bundle.display.title}
            </h2>
            {bundle.display.subtitle ? (
              <p className={styles.subtitle}>{bundle.display.subtitle}</p>
            ) : null}
          </div>
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label={bundle.display.cancelLabel ?? 'Đóng'}
          >
            <X size={18} />
          </button>
        </div>
        {adapted.map((uiMessage) => (
          <DynamicUiRenderer
            key={uiMessage.messageId}
            message={uiMessage}
            onInteraction={onInteraction}
          />
        ))}
      </div>
    </div>
  );
}
