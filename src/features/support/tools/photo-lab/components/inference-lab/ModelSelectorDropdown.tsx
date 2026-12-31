import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Loader2,
  WifiOff,
} from 'lucide-react';
import type { ModelRunState } from '../../inference/types';
import styles from '../../styles/photoLab.module.scss';

interface ModelSelectorDropdownProps {
  models: readonly ModelRunState[];
  activeModelId: string;
  totalFrames?: number;
  running: boolean;
  onSelectModel: (modelId: string) => void;
  onToggleModelEnabled: (modelId: string, enabled: boolean) => void;
}

function getModelProgressPct(m: ModelRunState, totalFrames: number): number {
  if (m.wsStatus === 'completed') return 100;
  if (m.progress && m.progress.percent > 0) {
    return Math.min(100, Math.round(m.progress.percent));
  }
  if (m.progress && m.progress.processed_frames > 0 && totalFrames > 0) {
    return Math.min(100, Math.round((m.progress.processed_frames / totalFrames) * 100));
  }
  return 0;
}

function getCompactStatusValue(m: ModelRunState, totalFrames: number): string {
  if (!m.enabled) return 'Tắt';
  if (m.wsStatus === 'error') return 'Lỗi';
  if (m.wsStatus === 'completed') {
    const p95 = m.summary?.p95_infer_ms ?? m.progress?.p95_infer_ms;
    return p95 !== undefined ? `${p95.toFixed(1)}ms` : 'Xong';
  }
  if (m.wsStatus === 'streaming' || m.wsStatus === 'connecting') {
    return `${getModelProgressPct(m, totalFrames)}%`;
  }
  if (m.wsStatus === 'ready') return 'Sẵn sàng';
  return `${m.metadata.fps}fps`;
}

function StatusIcon({ model }: { model: ModelRunState }) {
  if (model.wsStatus === 'error') {
    return <AlertCircle size={13} className={styles.inferIconErr} aria-hidden="true" />;
  }
  if (model.wsStatus === 'completed') {
    return <CheckCircle2 size={13} className={styles.inferIconOk} aria-hidden="true" />;
  }
  if (model.wsStatus === 'streaming' || model.wsStatus === 'connecting') {
    return <Loader2 size={13} className={styles.inferIconSpin} aria-hidden="true" />;
  }
  if (!model.enabled) {
    return <WifiOff size={13} className={styles.inferIconMuted} aria-hidden="true" />;
  }
  return <span className={styles.inferStatusDotIdle} aria-hidden="true" />;
}

/**
 * Compact dropdown selector for active model + multi-model run toggles.
 * Replaces both the standalone checkbox strip and the multi-row underline tabs.
 */
export function ModelSelectorDropdown({
  models,
  activeModelId,
  totalFrames = 0,
  running,
  onSelectModel,
  onToggleModelEnabled,
}: ModelSelectorDropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const activeModel = models.find((m) => m.modelId === activeModelId) ?? models[0] ?? null;
  const enabledCount = models.filter((m) => m.enabled).length;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!activeModel) return null;

  return (
    <div ref={rootRef} className={styles.modelDropdownRoot} data-testid="inference-model-tabs">
      <button
        type="button"
        className={styles.modelDropdownTrigger}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Model đang xem: ${activeModel.metadata.display_name}`}
        onClick={() => setOpen((v) => !v)}
        data-testid={`inference-tab-${activeModel.modelId}`}
      >
        <StatusIcon model={activeModel} />
        <span className={styles.modelDropdownName}>{activeModel.metadata.display_name}</span>
        <span className={styles.modelDropdownVal}>
          {getCompactStatusValue(activeModel, totalFrames)}
        </span>
        {models.length > 1 ? (
          <span className={styles.modelDropdownCount}>
            {enabledCount}/{models.length}
          </span>
        ) : null}
        <ChevronDown
          size={14}
          className={`${styles.modelDropdownChevron} ${open ? styles.modelDropdownChevronOpen : ''}`}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          className={styles.modelDropdownMenu}
          role="listbox"
          aria-label="Danh sách model inference"
        >
          {models.map((m) => {
            const isActive = m.modelId === activeModel.modelId;
            return (
              <div
                key={m.modelId}
                className={`${styles.modelDropdownOption} ${
                  isActive ? styles.modelDropdownOptionActive : ''
                }`}
              >
                <label
                  className={styles.modelDropdownCheck}
                  title={`Bật/tắt chạy model ${m.metadata.display_name}`}
                >
                  <input
                    type="checkbox"
                    checked={m.enabled}
                    disabled={running}
                    onChange={(e) => onToggleModelEnabled(m.modelId, e.target.checked)}
                    aria-label={`Bật chạy ${m.metadata.display_name}`}
                  />
                </label>
                <button
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  className={styles.modelDropdownSelectBtn}
                  onClick={() => {
                    onSelectModel(m.modelId);
                    setOpen(false);
                  }}
                >
                  <StatusIcon model={m} />
                  <span className={styles.modelDropdownOptionName}>
                    {m.metadata.display_name}
                  </span>
                  <span className={styles.modelDropdownOptionMeta}>
                    {getCompactStatusValue(m, totalFrames)}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
