import clsx from 'clsx';
import type { ReactNode } from 'react';
import { Spinner } from '@/components/ui/Spinner';
import styles from './EmptyState.module.scss';

export function EmptyState({
  title,
  description,
  action,
  tone = 'default',
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  tone?: 'default' | 'error' | 'loading';
}) {
  return (
    <div
      className={clsx(styles.root, tone === 'error' && styles.error)}
      role={tone === 'error' ? 'alert' : tone === 'loading' ? 'status' : undefined}
    >
      {tone === 'loading' ? <Spinner size={24} /> : null}
      <h2 className={styles.title}>{title}</h2>
      {description ? <p className={styles.description}>{description}</p> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
