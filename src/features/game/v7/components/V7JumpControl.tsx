import { useEffect, useEffectEvent, useRef, useState, type PointerEvent } from 'react';

interface V7JumpControlProps {
  highlighted?: boolean;
  onHoldChange: (held: boolean) => void;
  onCancel: () => void;
}

// Owns one gesture at a time. Pointer capture, interrupted gestures and keyboard
// input share one interface. Crossing the cancel threshold latches cancellation
// until this gesture ends; moving back cannot restart charge or launch a jump.
export function V7JumpControl({ highlighted = false, onHoldChange, onCancel }: V7JumpControlProps) {
  const gesture = useRef<{ pointerId: number | null; startY: number; cancel: boolean } | null>(null);
  const [phase, setPhase] = useState<'idle' | 'holding' | 'dragging'>('idle');
  const cancelOnUnmount = useEffectEvent(onCancel);

  useEffect(() => () => {
    if (gesture.current) {
      const alreadyCancelled = gesture.current.cancel;
      gesture.current = null;
      if (!alreadyCancelled) cancelOnUnmount();
    }
  }, []);

  const finish = (cancel: boolean) => {
    const active = gesture.current;
    if (!active) return;
    gesture.current = null;
    setPhase('idle');
    if (active.cancel) return;
    if (cancel) onCancel();
    else onHoldChange(false);
  };

  const endPointer = (event: PointerEvent<HTMLButtonElement>, interrupted = false) => {
    event.stopPropagation();
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    finish(interrupted || active.cancel || active.startY - event.clientY >= 56);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const held = phase === 'holding' || phase === 'dragging';
  const cancelVisible = phase === 'dragging';

  return (
    <div className={`v7-jump-control ${held ? 'v7-jump-control--held' : ''}`}>
      {phase === 'holding' && (
        <div className="v7-jump-swipe-cue" aria-hidden="true">
          <span>⌃</span><span>⌃</span><small>Vuốt lên</small>
        </div>
      )}
      {cancelVisible && (
        <div className="v7-jump-cancel-zone" role="status">
          <span aria-hidden="true">↑</span>
          Kéo lên để hủy nhảy
        </div>
      )}
      <button
        type="button"
        data-testid="v7-ctrl-jump"
        aria-label="Giữ để tích lực và nhả để nhảy; vuốt lên vùng hủy để hủy ngay"
        aria-pressed={held}
        className={`v7-floating-jump-btn ${held ? 'v7-floating-jump-btn--active' : ''} ${highlighted ? 'v7-spotlight-ring' : ''}`}
        onPointerDown={event => {
          event.stopPropagation();
          if (gesture.current || event.button !== 0) return;
          gesture.current = { pointerId: event.pointerId, startY: event.clientY, cancel: false };
          try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Synthetic events have no active capture. */ }
          setPhase('holding');
          onHoldChange(true);
        }}
        onPointerMove={event => {
          event.stopPropagation();
          const active = gesture.current;
          if (!active || active.pointerId !== event.pointerId || active.cancel) return;
          const distance = active.startY - event.clientY;
          if (distance >= 56) {
            active.cancel = true;
            // Reset visuals immediately, but retain the cancelled gesture until lift.
            setPhase('idle');
            onCancel();
            // Optional feedback must never delay or interrupt cancellation.
            try { navigator.vibrate?.(20); } catch { /* Unsupported or blocked by the browser. */ }
          } else {
            setPhase(distance > 10 ? 'dragging' : 'holding');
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
          gesture.current = { pointerId: null, startY: 0, cancel: false };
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
        <span className="text-lg leading-none" aria-hidden="true">▲</span>
        <span className="mt-0.5 text-[9px] font-extrabold uppercase tracking-wider">
          {held ? 'KI' : 'Nhảy'}
        </span>
      </button>
    </div>
  );
}
