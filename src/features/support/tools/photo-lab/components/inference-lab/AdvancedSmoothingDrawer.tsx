import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  createDefaultSmoothingConfig,
  type HeadSmoothingConfig,
  type SmoothingConfig,
} from '../../inference/types';
import styles from '../../styles/photoLab.module.scss';

interface AdvancedSmoothingDrawerProps {
  config: SmoothingConfig;
  onChange: (next: SmoothingConfig) => void;
}

const HEADS: readonly { key: 'stance' | 'arm' | 'kick'; label: string }[] = [
  { key: 'stance', label: 'Tấn (STANCE)' },
  { key: 'arm', label: 'Đòn tay (ARM)' },
  { key: 'kick', label: 'Đòn chân (KICK)' },
];

export function AdvancedSmoothingDrawer({
  config,
  onChange,
}: AdvancedSmoothingDrawerProps) {
  const updateHead = (headKey: string, patch: Partial<HeadSmoothingConfig>) => {
    const current = config.heads[headKey] ?? config.default;
    onChange({
      ...config,
      heads: {
        ...config.heads,
        [headKey]: { ...current, ...patch },
      },
    });
  };

  const handleReset = () => {
    onChange(createDefaultSmoothingConfig());
  };

  const handleApplyStanceToAll = () => {
    const base = config.heads.stance ?? config.default;
    onChange({
      default: { ...base },
      heads: {
        arm: { ...base },
        stance: { ...base },
        kick: { ...base },
      },
    });
  };

  return (
    <section
      className={styles.inferSmoothingPanel}
      aria-label="Cấu hình Temporal Prediction Smoothing nâng cao"
      data-testid="advanced-smoothing-drawer"
    >
      <div className={styles.editorHeader}>
        <span className={styles.sectionTitle}>Advanced Smoothing Settings (Per-Head Parity)</span>
        <div className={styles.editorActions}>
          <Button variant="ghost" size="sm" onClick={handleApplyStanceToAll}>
            Đồng bộ 3 head
          </Button>
          <Button variant="secondary" size="sm" onClick={handleReset}>
            <RotateCcw size={13} /> Đặt lại mặc định
          </Button>
        </div>
      </div>

      <p className={styles.inferHint}>
        Tính lại tức thì trên raw probability vectors đã lưu (strictly causal, parity 1:1 với
        Backend Python, không inference lại).
      </p>

      <div className={styles.inferSmoothingGrid}>
        {HEADS.map(({ key, label }) => {
          const h = config.heads[key] ?? config.default;
          return (
            <div key={key} className={styles.inferHeadConfigCard}>
              <h4 className={styles.inferHeadConfigTitle}>{label}</h4>

              <label className={styles.inferToggleRow}>
                <input
                  type="checkbox"
                  checked={h.emaEnabled}
                  onChange={(e) => updateHead(key, { emaEnabled: e.target.checked })}
                />
                <span>EMA α = {h.emaAlpha.toFixed(2)}</span>
              </label>
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.05}
                value={h.emaAlpha}
                disabled={!h.emaEnabled}
                onChange={(e) => updateHead(key, { emaAlpha: Number(e.target.value) })}
              />

              <label className={styles.inferToggleRow}>
                <input
                  type="checkbox"
                  checked={h.thresholdEnabled}
                  onChange={(e) => updateHead(key, { thresholdEnabled: e.target.checked })}
                />
                <span>Low-Conf τ = {h.lowConfThreshold.toFixed(2)}</span>
              </label>
              <input
                type="range"
                min={0.1}
                max={0.95}
                step={0.05}
                value={h.lowConfThreshold}
                disabled={!h.thresholdEnabled}
                onChange={(e) => updateHead(key, { lowConfThreshold: Number(e.target.value) })}
              />

              <label className={styles.inferToggleRow}>
                <input
                  type="checkbox"
                  checked={h.debounceEnabled}
                  onChange={(e) => updateHead(key, { debounceEnabled: e.target.checked })}
                />
                <span>Debounce = {h.debounceSteps} pred</span>
              </label>
              <input
                type="range"
                min={1}
                max={6}
                step={1}
                value={h.debounceSteps}
                disabled={!h.debounceEnabled}
                onChange={(e) => updateHead(key, { debounceSteps: Number(e.target.value) })}
              />

              <label className={styles.inferToggleRow}>
                <input
                  type="checkbox"
                  checked={h.hysteresisEnabled}
                  onChange={(e) => updateHead(key, { hysteresisEnabled: e.target.checked })}
                />
                <span>Hysteresis δ = {h.hysteresisMargin.toFixed(2)}</span>
              </label>
              <input
                type="range"
                min={0.0}
                max={0.5}
                step={0.05}
                value={h.hysteresisMargin}
                disabled={!h.hysteresisEnabled}
                onChange={(e) => updateHead(key, { hysteresisMargin: Number(e.target.value) })}
              />

              <label className={styles.inferToggleRow}>
                <span>Max stale hold = {h.maxLowConfHold} pred</span>
              </label>
              <input
                type="range"
                min={1}
                max={10}
                step={1}
                value={h.maxLowConfHold}
                onChange={(e) => updateHead(key, { maxLowConfHold: Number(e.target.value) })}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
