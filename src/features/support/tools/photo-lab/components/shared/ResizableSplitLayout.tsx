import { useRef, useState, type ReactNode } from 'react';
import styles from '../../styles/photoLab.module.scss';

interface ResizableSplitLayoutProps {
  left: ReactNode;
  rightTop: ReactNode;
  rightBottom: ReactNode;
  initialSplitPercent?: number;
  viewportFit?: boolean;
  testId?: string;
}

/**
 * Reusable two-column resizable layout matching AnnotationReviewView's exact grid geometry.
 */
export function ResizableSplitLayout({
  left,
  rightTop,
  rightBottom,
  initialSplitPercent = 50,
  viewportFit = false,
  testId,
}: ResizableSplitLayoutProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [splitPercent, setSplitPercent] = useState(initialSplitPercent);
  const [resizing, setResizing] = useState(false);

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setResizing(true);
    const onMove = (ev: PointerEvent) => {
      const root = rootRef.current;
      if (!root) return;
      const rect = root.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setSplitPercent(Math.max(22, Math.min(72, pct)));
    };
    const onUp = () => {
      setResizing(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  return (
    <div
      ref={rootRef}
      className={`${styles.reviewRoot} ${viewportFit ? styles.reviewRootFit : ''} ${
        resizing ? styles.reviewRootResizing : ''
      }`}
      style={{ '--pl-split-left': `${splitPercent}%` } as React.CSSProperties}
      data-testid={testId}
    >
      <div className={styles.reviewTopGrid}>{left}</div>

      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Kéo trái phải để chỉnh độ rộng video và sidebar"
        tabIndex={0}
        className={`${styles.reviewSplitHandle} ${resizing ? styles.reviewSplitHandleActive : ''}`}
        onPointerDown={startResize}
        onDoubleClick={() => setSplitPercent(initialSplitPercent)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setSplitPercent((p) => Math.max(22, p - 2));
          if (e.key === 'ArrowRight') setSplitPercent((p) => Math.min(72, p + 2));
        }}
        title="Kéo trái/phải để thay đổi tỷ lệ video và sidebar (nhấp đúp để đặt lại)"
      >
        <span className={styles.reviewSplitGrip} aria-hidden="true" />
      </div>

      <div className={styles.playheadSidebarCard}>{rightTop}</div>
      <div className={styles.timelineCard}>{rightBottom}</div>
    </div>
  );
}
