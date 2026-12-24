import type { ReactNode } from 'react';
import styles from './styles/workbench.module.scss';

interface Props {
  /** For a caller that scrolls the workspace into view. */
  id?: string;
  /** Only the arena: the panel is hidden, and the arena keeps its place in the tree. */
  solo?: boolean;
  arena: ReactNode;
  panel: ReactNode;
  /** The panel manages its own padding and scrolling. */
  flush?: boolean;
  /** Keep the video in view while the list below scrolls (stacked layout). */
  stickyArena?: boolean;
}

/** Arena (the video) beside the context panel; stacks on narrow screens. */
export function Workspace({ id, solo, arena, panel, flush, stickyArena }: Props) {
  return (
    <div className={styles.workspace} id={id} data-solo={solo || undefined}>
      <div className={styles.arena} data-sticky={stickyArena || undefined}>
        {arena}
      </div>
      <aside className={styles.panel} data-flush={flush || undefined}>
        {panel}
      </aside>
    </div>
  );
}
