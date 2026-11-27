import clsx from 'clsx';
import type { ReactNode } from 'react';
import styles from '../ui.module.scss';

export type BadgeProps = {
  tone?: 'brand' | 'success' | 'neutral';
  children: ReactNode;
  className?: string;
};

export function Badge({ tone = 'neutral', children, className }: BadgeProps) {
  const toneClass =
    tone === 'brand'
      ? styles.badgeBrand
      : tone === 'success'
        ? styles.badgeSuccess
        : styles.badgeNeutral;

  return <span className={clsx(styles.badge, toneClass, className)}>{children}</span>;
}
