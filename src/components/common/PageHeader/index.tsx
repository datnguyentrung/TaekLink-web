import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import styles from './PageHeader.module.scss';

export function PageHeader({
  title,
  subtitle,
  onBack,
  actions,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  actions?: ReactNode;
}) {
  return (
    <header className={styles.root}>
      <div className={styles.heading}>
        {onBack ? (
          <button type="button" onClick={onBack} aria-label="Quay lại" className={styles.back}>
            <ArrowLeft size={18} />
          </button>
        ) : null}
        <div className={styles.text}>
          <div className={styles.titleRow}>
            <span className={styles.accent} />
            <h1 className={styles.title}>{title}</h1>
          </div>
          {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </header>
  );
}
