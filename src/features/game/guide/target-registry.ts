export interface TutorialRect { top: number; left: number; width: number; height: number }
export interface TutorialTarget { id: string; element: HTMLElement; rect: TutorialRect }
const selector = (id: string) => `[data-tutorial-anchor="${CSS.escape(id)}"]`;
export function findTutorialTarget(id: string): HTMLElement | null { return document.querySelector<HTMLElement>(selector(id)); }
export function visibleTutorialTarget(id: string): TutorialTarget | null {
  const element = findTutorialTarget(id);
  if (!element?.isConnected || element.hasAttribute('disabled') || !element.getClientRects().length) return null;
  const style = getComputedStyle(element), r = element.getBoundingClientRect();
  if (Number(style.opacity) === 0 || style.visibility === 'hidden' || style.display === 'none' || r.width < 1 || r.height < 1) return null;
  let left = Math.max(0, r.left), right = Math.min(innerWidth, r.right), top = Math.max(0, r.top), bottom = Math.min(innerHeight, r.bottom);
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const css = getComputedStyle(parent), bounds = parent.getBoundingClientRect();
    if (css.visibility === 'hidden' || Number(css.opacity) === 0) return null;
    if (/(auto|scroll|hidden|clip)/.test(css.overflowY)) { top = Math.max(top, bounds.top); bottom = Math.min(bottom, bounds.bottom); }
    if (/(auto|scroll|hidden|clip)/.test(css.overflowX)) { left = Math.max(left, bounds.left); right = Math.min(right, bounds.right); }
  }
  if (right-left < Math.min(40,r.width) || bottom-top < Math.min(40,r.height)) return null;
  const hit = document.elementFromPoint((left+right)/2,(top+bottom)/2);
  if (hit && !element.contains(hit) && !hit.closest('[data-guide-layer]')) return null;
  return { id, element, rect: { top, left, width: right-left, height: bottom-top } };
}
/** Live semantic registry: bind mount/unmount and resize once, never poll selectors. */
export function observeTutorialTargets(ids: string[], notify: () => void) {
  const observed = new Set<Element>();
  let motionFrame = 0;
  const hasFiniteMotion = () => {
    const checked = new Set<Element>();
    for (const id of ids) {
      for (let node: Element | null = findTutorialTarget(id); node; node = node.parentElement) {
        if (checked.has(node)) continue;
        checked.add(node);
        if (node.getAnimations?.().some(animation =>
          (animation.playState === 'running' || animation.pending) &&
          Number.isFinite(animation.effect?.getComputedTiming().iterations))) return true;
      }
    }
    return false;
  };
  const trackMotion = () => {
    if (motionFrame) return;
    const tick = () => {
      motionFrame = 0;
      notify();
      if (hasFiniteMotion()) motionFrame = requestAnimationFrame(tick);
    };
    motionFrame = requestAnimationFrame(tick);
  };
  const onMotion = (event: Event) => {
    const node = event.target;
    if (node instanceof Element && !node.closest('[data-guide-layer]') && ids.some(id => {
      const target = findTutorialTarget(id); return target && (node.contains(target) || target.contains(node));
    })) trackMotion();
  };
  const resize = new ResizeObserver(notify);
  const bind = () => {
    const next = new Set(ids.map(findTutorialTarget).filter((el): el is HTMLElement => Boolean(el)));
    for (const el of observed) if (!next.has(el as HTMLElement)) { resize.unobserve(el); observed.delete(el); }
    for (const el of next) if (!observed.has(el)) { observed.add(el); resize.observe(el); }
    notify();
    trackMotion();
  };
  const mutations = new MutationObserver(records => {
    if (records.some(r => !(r.target instanceof Element && r.target.closest('[data-guide-layer]')))) bind();
  });
  mutations.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class','style','hidden','data-tutorial-anchor','disabled','inert'] });
  bind();
  window.addEventListener('resize', notify); window.addEventListener('scroll', notify, true);
  window.visualViewport?.addEventListener('resize', notify); window.visualViewport?.addEventListener('scroll', notify);
  document.addEventListener('load', notify, true);
  document.addEventListener('animationstart', onMotion, true);
  document.addEventListener('transitionrun', onMotion, true);
  document.fonts?.addEventListener('loadingdone', notify);
  return () => {
    mutations.disconnect(); resize.disconnect(); cancelAnimationFrame(motionFrame);
    window.removeEventListener('resize', notify); window.removeEventListener('scroll', notify, true);
    window.visualViewport?.removeEventListener('resize', notify); window.visualViewport?.removeEventListener('scroll', notify);
    document.removeEventListener('load', notify, true);
    document.removeEventListener('animationstart', onMotion, true);
    document.removeEventListener('transitionrun', onMotion, true);
    document.fonts?.removeEventListener('loadingdone', notify);
  };
}

/** Inert only sibling branches: targets and guide/exit controls retain their real DOM semantics. */
export function scopeTutorialInteraction(ids: string[], descriptionId: string) {
  const changed = new Map<HTMLElement, boolean>();
  const described = new Map<HTMLElement, string | null>();
  let frame = 0;
  const restore = () => {
    for (const [node, previous] of changed) node.inert = previous;
    changed.clear();
    for (const [node, previous] of described) {
      if (previous === null) node.removeAttribute('aria-describedby'); else node.setAttribute('aria-describedby',previous);
    }
    described.clear();
  };
  const apply = () => {
    frame = 0; restore();
    const allowed = [...ids.map(findTutorialTarget).filter((el): el is HTMLElement => Boolean(el)), ...document.querySelectorAll<HTMLElement>('[data-tutorial-control]')];
    for (const id of ids) {
      const target = findTutorialTarget(id); if (!target) continue;
      const previous = target.getAttribute('aria-describedby'); described.set(target,previous);
      target.setAttribute('aria-describedby',[previous,descriptionId].filter(Boolean).join(' '));
    }
    const walk = (node: Element) => {
      if (!(node instanceof HTMLElement) || ['SCRIPT','STYLE','LINK'].includes(node.tagName)) return;
      if (allowed.some(target => target === node || target.contains(node))) return;
      if (allowed.some(target => node.contains(target))) { for (const child of node.children) walk(child); return; }
      changed.set(node,node.inert); node.inert = true;
    };
    for (const node of document.body.children) walk(node);
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(apply); };
  const observer = new MutationObserver(schedule);
  observer.observe(document.body,{childList:true,subtree:true});
  apply();
  return () => { observer.disconnect(); cancelAnimationFrame(frame); restore(); };
}
