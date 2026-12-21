import { useEffect, useEffectEvent, useRef, useState, type PointerEvent } from 'react';

interface JumpControlProps {
  highlighted?: boolean;
  onHoldChange: (held: boolean) => void;
  onSteerChange?: (dir: -1 | 0 | 1) => void;
  onCancel: () => void;
}

const STEER_DEADZONE_PX = 14;
const CANCEL_UP_PX = 56;

// Single-thumb center control:
// - Press & hold to charge jump height (longer hold = higher jump).
// - Drag left/right while holding to aim jump direction (or steer/walk if jump was cancelled).
// - Dragging to the opposite side dynamically switches direction.
// - Swipe up >= 56px to cancel the jump charge without launching.
export function JumpControl({
  highlighted = false,
  onHoldChange,
  onSteerChange,
  onCancel,
}: JumpControlProps) {
  const gesture = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    cancel: boolean;
    dir: -1 | 0 | 1;
  } | null>(null);
  const clearSteerTimerRef = useRef<number | null>(null);
  const [phase, setPhase] = useState<'idle' | 'holding' | 'dragging'>('idle');
  const [aimDir, setAimDir] = useState<-1 | 0 | 1>(0);
  const cancelOnUnmount = useEffectEvent(() => {
    onSteerChange?.(0);
    onCancel();
  });

  useEffect(() => () => {
    if (clearSteerTimerRef.current !== null) {
      window.clearTimeout(clearSteerTimerRef.current);
      clearSteerTimerRef.current = null;
    }
    if (gesture.current) {
      const alreadyCancelled = gesture.current.cancel;
      gesture.current = null;
      if (!alreadyCancelled) cancelOnUnmount();
    }
  }, []);

  const scheduleClearSteer = () => {
    if (clearSteerTimerRef.current !== null) {
      window.clearTimeout(clearSteerTimerRef.current);
    }
    // Keep aim direction for ~24ms (2-3 fixed 120Hz ticks) so launch() reads it on release.
    clearSteerTimerRef.current = window.setTimeout(() => {
      clearSteerTimerRef.current = null;
      onSteerChange?.(0);
    }, 24);
  };

  const finish = (cancel: boolean) => {
    const active = gesture.current;
    if (!active) return;
    gesture.current = null;
    setPhase('idle');
    setAimDir(0);
    if (active.cancel || cancel) {
      onSteerChange?.(0);
      if (!active.cancel) onCancel();
    } else {
      onHoldChange(false);
      if (active.dir !== 0) {
        scheduleClearSteer();
      } else {
        onSteerChange?.(0);
      }
    }
  };

  const endPointer = (event: PointerEvent<HTMLButtonElement>, interrupted = false) => {
    event.stopPropagation();
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    finish(interrupted || active.cancel || active.startY - event.clientY >= CANCEL_UP_PX);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const held = phase === 'holding' || phase === 'dragging';
  const cancelVisible = phase === 'dragging';

  return (
    <div className={`jump-control ${held ? 'jump-control--held' : ''}`}>
      {phase === 'holding' && (
        <div className="jump-swipe-cue" aria-hidden="true">
          <span>⌃</span><span>⌃</span><small>Vuốt trái/phải · lên hủy</small>
        </div>
      )}
      {cancelVisible && (
        <div className="jump-cancel-zone" role="status">
          <span aria-hidden="true">↑</span>
          Kéo lên để hủy nhảy
        </div>
      )}
      {aimDir !== 0 && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-sm font-extrabold text-amber-300 drop-shadow ${
            aimDir === -1 ? 'left-4' : 'right-4'
          }`}
        >
          {aimDir === -1 ? '◀' : '▶'}
        </div>
      )}
      <button
        type="button"
        data-testid="ctrl-jump"
        aria-label="Giữ để tích lực, kéo trái hoặc phải để chọn hướng nhảy và di chuyển, kéo lên để hủy"
        aria-pressed={held}
        className={`floating-jump-btn ${held ? 'floating-jump-btn--active' : ''} ${highlighted ? 'spotlight-ring' : ''}`}
        onPointerDown={event => {
          event.stopPropagation();
          if (gesture.current || event.button !== 0) return;
          if (clearSteerTimerRef.current !== null) {
            window.clearTimeout(clearSteerTimerRef.current);
            clearSteerTimerRef.current = null;
          }
          gesture.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            cancel: false,
            dir: 0,
          };
          try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Synthetic events have no active capture. */ }
          setPhase('holding');
          setAimDir(0);
          onSteerChange?.(0);
          onHoldChange(true);
        }}
        onPointerMove={event => {
          event.stopPropagation();
          const active = gesture.current;
          if (!active || active.pointerId !== event.pointerId) return;

          const dx = event.clientX - active.startX;
          const nextDir: -1 | 0 | 1 =
            dx <= -STEER_DEADZONE_PX ? -1 : dx >= STEER_DEADZONE_PX ? 1 : 0;
          if (nextDir !== active.dir) {
            active.dir = nextDir;
            setAimDir(nextDir);
            onSteerChange?.(nextDir);
          }

          if (active.cancel) return;
          const distanceUp = active.startY - event.clientY;
          if (distanceUp >= CANCEL_UP_PX) {
            active.cancel = true;
            setPhase('idle');
            onCancel();
            try { navigator.vibrate?.(20); } catch { /* Unsupported or blocked by the browser. */ }
          } else {
            setPhase(distanceUp > 10 ? 'dragging' : 'holding');
          }
        }}
        onPointerUp={event => endPointer(event)}
        onPointerCancel={event => endPointer(event, true)}
        onLostPointerCapture={event => endPointer(event, true)}
        onContextMenu={event => event.preventDefault()}
        onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); finish(true); }
          if (event.key !== ' ' && event.key !== 'Enter') return;
          event.preventDefault();
          event.stopPropagation();
          if (gesture.current || event.repeat) return;
          gesture.current = { pointerId: null, startX: 0, startY: 0, cancel: false, dir: 0 };
          setPhase('holding');
          onHoldChange(true);
        }}
        onKeyUp={event => {
          if (event.key !== ' ' && event.key !== 'Enter') return;
          event.preventDefault();
          event.stopPropagation();
          if (gesture.current?.pointerId === null) finish(false);
        }}
        onBlur={() => finish(true)}
      >
        <span className="text-lg leading-none" aria-hidden="true">
          {aimDir === -1 ? '↖' : aimDir === 1 ? '↗' : '▲'}
        </span>
        <span className="mt-0.5 text-[9px] font-extrabold uppercase tracking-wider">
          {held ? 'Lực' : 'Nhảy'}
        </span>
      </button>
    </div>
  );
}
