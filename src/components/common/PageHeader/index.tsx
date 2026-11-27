import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';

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
    <header
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: 16,
        flexWrap: 'wrap',
        marginBottom: 24,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            aria-label="Quay lại"
            style={{
              width: 40,
              height: 40,
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-primary)',
              flexShrink: 0,
            }}
          >
            <ArrowLeft size={18} />
          </button>
        ) : null}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                width: 4,
                height: 22,
                borderRadius: 2,
                backgroundColor: 'var(--brand-primary)',
                display: 'inline-block',
              }}
            />
            <h1 style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em' }}>{title}</h1>
          </div>
          {subtitle ? (
            <p
              style={{
                marginTop: 4,
                paddingLeft: 14,
                fontSize: 14,
                color: 'var(--text-secondary)',
              }}
            >
              {subtitle}
            </p>
          ) : null}
        </div>
      </div>
      {actions ? <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>{actions}</div> : null}
    </header>
  );
}
