import { CheckCircle2, Clock } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { toast } from 'sonner';
import type { KnowledgeItemStatus } from '../types/knowledge.types';

const TOAST_DURATION_MS = 5000;

type KnowledgeSubmitToastCardProps = {
  toastId: string | number;
  title: string;
  status: KnowledgeItemStatus;
  clickable: boolean;
  onOpenWorkbench?: () => void;
};

export function KnowledgeSubmitToastCard({
  toastId,
  title,
  status,
  clickable,
  onOpenWorkbench,
}: KnowledgeSubmitToastCardProps) {
  const startedAtRef = useRef<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    startedAtRef.current = startedAt;
    let rafId = 0;

    const tick = () => {
      const elapsed = Date.now() - startedAt;
      setElapsedMs(Math.min(TOAST_DURATION_MS, elapsed));
      if (elapsed < TOAST_DURATION_MS) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    const timeoutId = window.setTimeout(() => {
      toast.dismiss(toastId);
    }, TOAST_DURATION_MS);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
    };
  }, [toastId]);

  const handleAction = useCallback(() => {
    if (!clickable) return;
    toast.dismiss(toastId);
    onOpenWorkbench?.();
  }, [clickable, onOpenWorkbench, toastId]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!clickable) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleAction();
    }
  };

  const progress = Math.min(1, elapsedMs / TOAST_DURATION_MS);
  const remainingSeconds = Math.max(1, Math.ceil((TOAST_DURATION_MS - elapsedMs) / 1000));
  const strokeDashoffset = 100 * (1 - progress);
  const isProcessing = status === 'PROCESSING';

  return (
    <div
      role={clickable ? 'button' : 'status'}
      tabIndex={clickable ? 0 : undefined}
      onClick={clickable ? handleAction : undefined}
      onKeyDown={clickable ? handleKeyDown : undefined}
      style={{
        position: 'relative',
        width: 'min(380px, calc(100vw - 32px))',
        padding: '14px 16px',
        borderRadius: 12,
        background: 'var(--bg-surface, #ffffff)',
        color: 'var(--text-primary, #0f172a)',
        boxShadow: '0 10px 28px rgba(15, 23, 42, 0.14)',
        cursor: clickable ? 'pointer' : 'default',
        outline: 'none',
        userSelect: 'none',
      }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      >
        <rect
          x="1"
          y="1"
          width="98"
          height="98"
          rx="4"
          ry="8"
          fill="none"
          stroke="var(--border-subtle, #e2e8f0)"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
        <rect
          x="1"
          y="1"
          width="98"
          height="98"
          rx="4"
          ry="8"
          fill="none"
          stroke="var(--brand-primary, #d71113)"
          strokeWidth="2.5"
          pathLength={100}
          strokeDasharray={100}
          strokeDashoffset={strokeDashoffset}
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
        {isProcessing ? (
          <Clock size={18} style={{ color: 'var(--brand-primary, #d71113)', marginTop: 2, flexShrink: 0 }} />
        ) : (
          <CheckCircle2 size={18} style={{ color: 'var(--success, #16a34a)', marginTop: 2, flexShrink: 0 }} />
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <strong style={{ fontSize: 14 }}>
              {isProcessing ? 'Đang lưu tri thức…' : 'Đã tiếp nhận & lưu tri thức'}
            </strong>
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--text-secondary, #64748b)',
                flexShrink: 0,
              }}
            >
              {remainingSeconds}s
            </span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary, #475569)', marginTop: 4 }}>
            {title} • Trạng thái: <strong>{status}</strong>
          </div>
          {clickable ? (
            <div style={{ fontSize: 12, color: 'var(--brand-primary, #d71113)', marginTop: 4, fontWeight: 500 }}>
              Nhấn để mở Quản trị & Duyệt Tri thức
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
