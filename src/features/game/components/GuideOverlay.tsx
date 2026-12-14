import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getTutorialPlan } from '../guide/TutorialEngine';
import { findTutorialTarget, observeTutorialTargets, scopeTutorialInteraction, visibleTutorialTarget, type TutorialRect } from '../guide/target-registry';
import { useGameStore } from '../state/useGameStore';
import { TutorialControls } from './TutorialControls';

type Geometry = { holes: TutorialRect[]; bubble: { top: number; left: number; width: number; maxHeight: number }; above: boolean; arrow: number };
export function GuideOverlay() {
  const state = useGameStore();
  const plan = getTutorialPlan(state);
  const key = plan?.key ?? '';
  const [geometry, setGeometry] = useState<Geometry | null>(null);
  const [retry, setRetry] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const maskId = useId().replace(/:/g, '');
  const targetsKey = plan?.targets.join('|') ?? '';
  const allowedKey = plan?.allowedTargets.join('|') ?? '';
  useLayoutEffect(() => {
    if (!key) return;
    let frame = 0, disposed = false;
    const ids = targetsKey.split('|');
    const allowedIds = allowedKey.split('|');
    // Scroll the real target within its existing scene; never move the game to make room for a guide.
    const first = ids.map(findTutorialTarget).find(Boolean);
    if (first && !visibleTutorialTarget(ids[0])) first.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const measure = () => {
      frame = 0;
      if (disposed) return;
      const matches = ids.map(visibleTutorialTarget).filter(t => t !== null);
      const shell = document.querySelector('.game-shell')?.getBoundingClientRect();
      if (!matches.length || !shell || !bubbleRef.current) { setGeometry(old => old === null ? old : null); return; }
      const vv = window.visualViewport;
      const minTop = Math.max(shell.top, vv?.offsetTop ?? 0) + 10;
      const maxBottom = Math.min(shell.bottom, (vv?.offsetTop ?? 0) + (vv?.height ?? innerHeight)) - 10;
      const width = Math.min(326, shell.width-24);
      const primary = matches[0].rect;
      let holes = matches.map(t => t.rect);
      const obstacles = allowedIds.filter(id => !ids.includes(id)).map(visibleTutorialTarget).filter(t => t !== null).map(t => t.rect);
      const regions = (rects: TutorialRect[]) => {
        const occupied = rects.map(r => [Math.max(minTop, r.top-14), Math.min(maxBottom, r.top+r.height+14)]).sort((a,b) => a[0]-b[0]);
        let end = minTop; const gaps: number[][] = [];
        for (const [start, stop] of occupied) { if (start > end) gaps.push([end,start]); end = Math.max(end,stop); }
        if (end < maxBottom) gaps.push([end,maxBottom]);
        return gaps.sort((a,b) => (b[1]-b[0])-(a[1]-a[0]));
      };
      let gap = regions([...holes,...obstacles])[0];
      // A choice can span a tall scroller: keep one useful spotlight while all valid choices stay enabled.
      if (!gap || gap[1]-gap[0] < 120) { holes = [primary]; gap = regions([...holes,...obstacles])[0]; }
      if (!gap || gap[1]-gap[0] < 84) { setGeometry(null); return; }
      const room = gap[1]-gap[0];
      bubbleRef.current.style.width = width+'px';
      const naturalHeight = bubbleRef.current.scrollHeight;
      const height = Math.min(naturalHeight,room,230);
      const above = gap[1] <= primary.top;
      const top = above ? gap[1]-height : gap[0];
      const left = Math.max(shell.left+12, Math.min(shell.right-width-12, primary.left+primary.width/2-width/2));
      const next = { holes, bubble: { top, left, width, maxHeight: Math.min(room,230) }, above, arrow: Math.max(18,Math.min(width-24,primary.left+primary.width/2-left)) };
      setGeometry(old => JSON.stringify(old) === JSON.stringify(next) ? old : next);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    const stop = observeTutorialTargets([...new Set([...ids,...allowedIds])], schedule);
    const bubbleObserver = new ResizeObserver(schedule);
    if (bubbleRef.current) bubbleObserver.observe(bubbleRef.current);
    schedule();
    return () => { disposed = true; stop(); bubbleObserver.disconnect(); cancelAnimationFrame(frame); };
  }, [key, targetsKey, allowedKey, retry, state.screen]);
  useEffect(() => {
    if (!key) return;
    const timer = window.setTimeout(() => setWaiting(true), 3000);
    return () => { clearTimeout(timer); setWaiting(false); };
  }, [key, retry]);
  useEffect(() => {
    if (!key) return;
    const releaseScope = scopeTutorialInteraction(allowedKey.split('|'), 'game-tutorial-dialogue');
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const allowed = (node: EventTarget | null) => node instanceof Element && (Boolean(node.closest('[data-tutorial-control]')) || allowedKey.split('|').some(id => findTutorialTarget(id)?.contains(node)));
    const guard = (event: Event) => {
      if (allowed(event.target)) return;
      event.preventDefault(); event.stopImmediatePropagation();
    };
    const focusables = () => [...allowedKey.split('|').map(findTutorialTarget), ...document.querySelectorAll<HTMLElement>('[data-guide-layer] button, [data-tutorial-control] button')].filter((el): el is HTMLElement => Boolean(el && el.getClientRects().length && !el.hasAttribute('disabled')));
    const focus = (event: FocusEvent) => { if (!allowed(event.target)) focusables()[0]?.focus({ preventScroll: true }); };
    const keyboard = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest('[data-tutorial-control] [role="dialog"]')) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); useGameStore.getState().deferCoreTutorial(); return; }
      if (event.key === 'Tab') {
        const list = focusables(); const i = list.indexOf(document.activeElement as HTMLElement);
        event.preventDefault(); event.stopImmediatePropagation();
        list[(i+(event.shiftKey ? -1 : 1)+list.length)%list.length]?.focus(); return;
      }
      if (!allowed(event.target)) guard(event);
    };
    const events = ['click','pointerdown','pointerup','contextmenu','dblclick'] as const;
    events.forEach(name => document.addEventListener(name, guard, true));
    document.addEventListener('keydown', keyboard, true); document.addEventListener('focusin', focus, true);
    return () => {
      events.forEach(name => document.removeEventListener(name, guard, true));
      document.removeEventListener('keydown', keyboard, true); document.removeEventListener('focusin', focus, true);
      releaseScope();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [key, allowedKey]);
  if (!plan || typeof document === 'undefined') return null;
  const hole = geometry?.holes[0];
  return createPortal(<div className="tk-game-root tutorial-layer" data-guide-layer data-reduced-motion={state.reducedMotion || undefined} data-testid="guide-overlay" data-guide-state={geometry ? 'ready' : 'waiting'}>
    <svg className="tutorial-mask" aria-hidden="true"><defs><mask id={maskId}><rect width="100%" height="100%" fill="white" />{geometry?.holes.map((r,i) => <rect key={i} x={r.left-4} y={r.top-4} width={r.width+8} height={r.height+8} rx="13" fill="black" />)}</mask></defs><rect width="100%" height="100%" fill="#020a0f" opacity=".84" mask={`url(#${maskId})`} /></svg>
    {geometry?.holes.map((r,i) => <div key={i} className="tutorial-focus-ring" style={{ top:r.top-4,left:r.left-4,width:r.width+8,height:r.height+8 }} />)}
    <div ref={bubbleRef} className={`tutorial-dialogue ${geometry?.above ? 'is-above' : ''}`} data-tutorial-control style={geometry ? { ...geometry.bubble, '--guide-arrow-x':`${geometry.arrow}px` } as React.CSSProperties : { top:12,left:'max(12px, calc(50% - 160px))',width:'min(320px, calc(100% - 24px))',maxHeight:'calc(100dvh - 24px)' }}>
      <div className="tutorial-dialogue-body"><img src="/images/chibi/goat-chatbot.png" alt="TBot" /><div><strong>TBot</strong><p id="game-tutorial-dialogue" role="status">{geometry ? plan.text : waiting ? 'Chưa tìm thấy vị trí hướng dẫn. Bạn có thể thử lại hoặc để sau; tiến trình vẫn được giữ.' : 'Đang chuẩn bị hướng dẫn…'}</p></div></div>
      {!geometry && waiting && <button type="button" onClick={() => { setGeometry(null); setRetry(v => v+1); window.dispatchEvent(new Event('game:retry-arena')); }}>Thử lại</button>}
      <TutorialControls />
    </div>
    {hole && <svg className="tutorial-hand" style={{ left:Math.min(innerWidth-42,hole.left+hole.width-20),top:Math.min(innerHeight-48,hole.top+hole.height-30) }} viewBox="0 0 42 52" aria-hidden="true"><path d="M14 25V7c0-6 7-6 7 0v15-4c0-5 7-5 7 0v5-2c0-4 7-4 7 0v8c0-4 6-3 6 2v8c0 9-6 12-14 12-7 0-10-3-13-9L6 31c-4-6 2-10 6-6l2 2" fill="#ffe4a1" stroke="#9f6b22" strokeWidth="2" /></svg>}
  </div>,document.body);
}
