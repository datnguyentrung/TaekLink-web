import type { ReactNode } from 'react';

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div
      style={{
        padding: '36px 24px',
        borderRadius: 'var(--radius-lg)',
        border: '1px dashed var(--border-strong)',
        backgroundColor: 'var(--bg-surface)',
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 10,
      }}
    >
      <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>{title}</h3>
      {description ? (
        <p style={{ fontSize: 14, color: 'var(--text-secondary)', maxWidth: 440 }}>
          {description}
        </p>
      ) : null}
      {action ? <div style={{ marginTop: 6 }}>{action}</div> : null}
    </div>
  );
}
