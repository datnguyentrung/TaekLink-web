import { AlertCircle, CheckCircle2, Loader2, WifiOff } from 'lucide-react';
import type { ModelRunState } from '../../inference/types';
import styles from '../../styles/photoLab.module.scss';

interface ModelUnderlineTabsProps {
  models: readonly ModelRunState[];
  activeModelId: string;
  totalFrames?: number;
  onSelectModel: (modelId: string) => void;
}

/**
 * Three dynamic Underline Tabs named from backend model metadata.
 * Switching tabs only changes displayed results — never remounts video or interrupts streams.
 */
export function ModelUnderlineTabs({
  models,
  activeModelId,
  totalFrames = 0,
  onSelectModel,
}: ModelUnderlineTabsProps) {
  return (
    <div
      className={styles.inferUnderlineTabs}
      role="tablist"
      aria-label="Chọn model để xem kết quả inference"
      data-testid="inference-model-tabs"
    >
      {models.map((m) => {
        const active = m.modelId === activeModelId;
        const pct =
          m.progress && m.progress.percent > 0
            ? Math.min(100, Math.round(m.progress.percent))
            : m.progress && m.progress.processed_frames > 0 && totalFrames > 0
              ? Math.min(100, Math.round((m.progress.processed_frames / totalFrames) * 100))
              : 0;
        const statusIcon =
          m.wsStatus === 'error' ? (
            <AlertCircle size={14} className={styles.inferIconErr} aria-hidden="true" />
          ) : m.wsStatus === 'completed' ? (
            <CheckCircle2 size={14} className={styles.inferIconOk} aria-hidden="true" />
          ) : m.wsStatus === 'streaming' || m.wsStatus === 'connecting' ? (
            <Loader2 size={14} className={styles.inferIconSpin} aria-hidden="true" />
          ) : !m.enabled ? (
            <WifiOff size={14} className={styles.inferIconMuted} aria-hidden="true" />
          ) : null;

        return (
          <button
            key={m.modelId}
            type="button"
            role="tab"
            aria-selected={active}
            className={`${styles.inferUnderlineTab} ${active ? styles.inferUnderlineTabActive : ''} ${
              !m.enabled ? styles.inferUnderlineTabDisabled : ''
            }`}
            onClick={() => onSelectModel(m.modelId)}
            data-testid={`inference-tab-${m.modelId}`}
          >
            <span className={styles.inferTabTitleRow}>
              {statusIcon}
              <span className={styles.inferTabName}>{m.metadata.display_name}</span>
            </span>
            <span className={styles.inferTabMeta}>
              {!m.enabled
                ? 'Đã tắt'
                : m.wsStatus === 'error'
                  ? 'Lỗi WS'
                  : m.wsStatus === 'completed'
                    ? `${m.summary?.p95_infer_ms.toFixed(1) ?? '—'} ms p95 · Xong`
                    : m.wsStatus === 'streaming'
                      ? `${pct}% · ${m.latestLatencyMs.toFixed(1)} ms`
                      : m.wsStatus === 'ready'
                        ? 'Sẵn sàng'
                        : `${m.metadata.channels.length}ch · W${m.metadata.window_size}`}
            </span>
          </button>
        );
      })}
    </div>
  );
}
