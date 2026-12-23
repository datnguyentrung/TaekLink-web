import type { ReactNode } from 'react';
import styles from './styles/page.module.scss';

interface Props {
  arena: ReactNode;
  panel: ReactNode;
  /** The panel manages its own padding and scrolling. */
  flush?: boolean;
  /** Keep the video in view while the list below scrolls (stacked layout). */
  stickyArena?: boolean;
}

/** Arena (the video) beside the context panel; stacks on narrow screens. */
export function Workspace({ arena, panel, flush, stickyArena }: Props) {
  return (
    <div className={styles.workspace} id="poomsae-workspace">
      <div className={styles.arena} data-sticky={stickyArena || undefined}>
        {arena}
      </div>
      <aside className={styles.panel} data-flush={flush || undefined}>
        {panel}
      </aside>
    </div>
  );
}
