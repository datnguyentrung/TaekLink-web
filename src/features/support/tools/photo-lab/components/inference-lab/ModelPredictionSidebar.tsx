import { AlertTriangle } from 'lucide-react';
import {
  findPredictionAtFrame,
  formatTechnique,
} from '../../inference/timeline-reconciler';
import type { ModelRunState } from '../../inference/types';
import styles from '../../styles/photoLab.module.scss';

interface ModelPredictionSidebarProps {
  model: ModelRunState;
  currentFrameIndex: number;
}

const HEAD_DISPLAY: Record<string, { vi: string; accent: string }> = {
  stance: { vi: 'Tấn (Stance)', accent: 'inferHeadStance' },
  arm: { vi: 'Tay (Arm)', accent: 'inferHeadArm' },
  kick: { vi: 'Chân (Kick)', accent: 'inferHeadKick' },
};

const ORDERED_HEADS = ['stance', 'arm', 'kick'];

const PHASE_DISPLAY: Record<string, string> = {
  PREP: 'Chuẩn bị',
  EXECUTING: 'Thực hiện',
  END: 'Kết thúc',
  MOVING: 'Di chuyển',
  HOLD: 'Giữ tấn',
};

function pctText(v: number): string {
  return `${Math.round(v * 100)}%`;
}

export function ModelPredictionSidebar({
  model,
  currentFrameIndex,
}: ModelPredictionSidebarProps) {
  const headKeys = Object.keys(model.metadata.classes).sort((a, b) => {
    const ia = ORDERED_HEADS.indexOf(a);
    const ib = ORDERED_HEADS.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const prediction = findPredictionAtFrame(model.predictions, currentFrameIndex);

  return (
    <div className={styles.inferReadoutWrap}>
      {model.error ? (
        <div className={styles.inferErrorBanner} role="alert" data-testid="model-error-banner">
          <AlertTriangle size={14} aria-hidden="true" />
          <span>{model.error}</span>
        </div>
      ) : null}

      <div className={styles.inferHeadList} role="status" aria-live="polite">
        {headKeys.map((headName) => {
          const info = HEAD_DISPLAY[headName] ?? {
            vi: headName.toUpperCase(),
            accent: 'inferHeadStance',
          };
          const accentClass = styles[info.accent as keyof typeof styles] ?? '';
          const head = prediction?.heads[headName];
          const techText = head ? formatTechnique(head.label, head.side) : '—';
          const isNone = !head || head.label === 'NONE';
          const confVal = head ? head.confidence : 0;
          const phaseText = isNone ? undefined : PHASE_DISPLAY[head.phase ?? ''];
          const fullText = phaseText ? `${techText} · ${phaseText}` : techText;

          return (
            <div
              key={headName}
              className={`${styles.inferHeadRow} ${accentClass} ${
                isNone ? styles.inferHeadRowMuted : styles.inferHeadRowActive
              }`}
              title={`${info.vi}: ${fullText}${head ? ` (${pctText(confVal)})` : ''}`}
              aria-label={`${info.vi}: ${fullText}${head ? ` ${pctText(confVal)}` : ''}`}
            >
              <strong className={styles.inferHeadValue}>{fullText}</strong>

              {head ? (
                <div className={styles.inferHeadMetric}>
                  <div className={styles.inferConfBarCompact}>
                    <div
                      className={
                        confVal < 0.6
                          ? styles.inferConfFillLow
                          : styles.inferConfFillSmooth
                      }
                      style={{ width: pctText(confVal) }}
                    />
                  </div>
                  <span className={styles.inferConfValCompact}>{pctText(confVal)}</span>
                </div>
              ) : (
                <span className={styles.inferConfValCompact}>—</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
