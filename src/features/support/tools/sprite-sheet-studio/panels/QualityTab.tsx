import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, Info, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useSpriteStudioStore } from '../state/useSpriteStudioStore';
import type { QualitySeverity } from '../types/studio.types';
import styles from '../styles/studio.module.scss';

export function QualityTab() {
  const [severityFilter, setSeverityFilter] = useState<'ALL' | QualitySeverity>('ALL');

  const qualityFindings = useSpriteStudioStore((s) => s.qualityFindings);
  const selectFrame = useSpriteStudioStore((s) => s.selectFrame);
  const setActiveRightTab = useSpriteStudioStore((s) => s.setActiveRightTab);
  const refreshThumbnailsAndQuality = useSpriteStudioStore((s) => s.refreshThumbnailsAndQuality);

  const errorCount = qualityFindings.filter((f) => f.severity === 'ERROR').length;
  const warningCount = qualityFindings.filter((f) => f.severity === 'WARNING').length;
  const infoCount = qualityFindings.filter((f) => f.severity === 'INFO').length;

  const filtered =
    severityFilter === 'ALL'
      ? qualityFindings
      : qualityFindings.filter((f) => f.severity === severityFilter);

  return (
    <>
      <section className={styles.sectionCard}>
        <div className={styles.sectionTitle}>
          <span>Tổng quan chất lượng</span>
          <Button variant="ghost" size="sm" onClick={refreshThumbnailsAndQuality}>
            Kiểm tra lại
          </Button>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Badge tone="brand">
            <XCircle size={11} /> {errorCount} Lỗi
          </Badge>
          <Badge tone="neutral">
            <AlertTriangle size={11} /> {warningCount} Cảnh báo
          </Badge>
          <Badge tone="success">
            <Info size={11} /> {infoCount} Thông tin
          </Badge>
        </div>

        <select
          className={styles.selectSm}
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value as typeof severityFilter)}
        >
          <option value="ALL">Tất cả ({qualityFindings.length})</option>
          <option value="ERROR">Chỉ Lỗi ({errorCount})</option>
          <option value="WARNING">Chỉ Cảnh báo ({warningCount})</option>
          <option value="INFO">Thông tin / Kiểm tra mắt ({infoCount})</option>
        </select>
      </section>

      {filtered.length === 0 ? (
        <div className={styles.sectionCard} style={{ textAlign: 'center', padding: 20 }}>
          <CheckCircle2 size={24} style={{ margin: '0 auto', color: 'var(--brand-emerald)' }} />
          <div style={{ fontSize: 13, fontWeight: 600 }}>Không phát hiện vấn đề chất lượng</div>
        </div>
      ) : (
        filtered.map((finding) => (
          <div key={finding.id} className={styles.sectionCard} data-testid={`quality-finding-${finding.code}`}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, fontWeight: 700 }}>
                {finding.code}
              </span>
              <div style={{ display: 'flex', gap: 4 }}>
                <Badge tone="neutral">{finding.verificationType}</Badge>
                <Badge
                  tone={
                    finding.severity === 'ERROR'
                      ? 'brand'
                      : finding.severity === 'WARNING'
                        ? 'neutral'
                        : 'success'
                  }
                >
                  {finding.severity}
                </Badge>
              </div>
            </div>

            <div style={{ fontSize: 12, color: 'var(--text-primary)' }}>{finding.description}</div>
            <div style={{ fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
              Measured: {finding.measuredValue}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              Suggestion: {finding.suggestion}
            </div>

            {finding.frameId ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  selectFrame(finding.frameId!, 'SINGLE');
                  setActiveRightTab('EDITOR');
                }}
                leftIcon={<Eye size={12} />}
              >
                Kiểm tra Frame
              </Button>
            ) : null}
          </div>
        ))
      )}
    </>
  );
}
