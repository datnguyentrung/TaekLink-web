import { useNavigate } from 'react-router-dom';
import { Activity, ArrowUpRight, Camera, Grid, Wrench } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { SupportToolDefinition } from '../../types/support-tool.types';
import styles from './SupportToolCard.module.scss';

const CATEGORY_LABELS: Record<SupportToolDefinition['category'], string> = {
  GAME_ASSET: 'Tài nguyên Game',
  MEDIA: 'Đa phương tiện',
  UTILITY: 'Tiện ích',
};

const STATUS_CONFIG: Record<
  SupportToolDefinition['status'],
  { label: string; tone: 'success' | 'neutral' | 'brand' }
> = {
  AVAILABLE: { label: 'Sẵn sàng', tone: 'success' },
  COMING_SOON: { label: 'Sắp ra mắt', tone: 'neutral' },
  DISABLED: { label: 'Tạm khóa', tone: 'neutral' },
};

export interface SupportToolCardProps {
  tool: SupportToolDefinition;
}

export function SupportToolCard({ tool }: SupportToolCardProps) {
  const navigate = useNavigate();
  const statusInfo = STATUS_CONFIG[tool.status];
  const isAvailable = tool.status === 'AVAILABLE';

  return (
    <article className={styles.card} data-testid={`support-tool-card-${tool.id}`}>
      <div>
        <div className={styles.topRow}>
          <div className={styles.iconBox} aria-hidden="true">
            {tool.icon === 'spritesheet' ? (
              <Grid size={20} />
            ) : tool.icon === 'motion' ? (
              <Activity size={20} />
            ) : tool.icon === 'camera' ? (
              <Camera size={20} />
            ) : (
              <Wrench size={20} />
            )}
          </div>
          <div className={styles.badges}>
            <Badge tone="neutral">{CATEGORY_LABELS[tool.category]}</Badge>
            <Badge tone={statusInfo.tone}>{statusInfo.label}</Badge>
          </div>
        </div>

        <div style={{ marginTop: 14 }}>
          <h2 className={styles.title}>{tool.title}</h2>
          <p className={styles.description}>{tool.description}</p>
        </div>

        {tool.tags && tool.tags.length > 0 ? (
          <div className={styles.tags}>
            {tool.tags.map((tag) => (
              <span key={tag} className={styles.tag}>
                {tag}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <div className={styles.footer}>
        <span className={styles.routeHint}>{tool.route}</span>
        <Button
          variant="primary"
          size="sm"
          disabled={!isAvailable}
          onClick={() => navigate(tool.route)}
          rightIcon={<ArrowUpRight size={15} />}
          data-testid={`open-tool-${tool.id}`}
        >
          Mở công cụ
        </Button>
      </div>
    </article>
  );
}
