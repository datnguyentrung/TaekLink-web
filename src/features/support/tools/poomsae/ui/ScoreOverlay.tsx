import { KIND_LABEL, deductionColor, faultText, subjectLabel } from '../core/deductions';
import type { Deduction } from '../core/deductions';
import styles from './styles/overlay.module.scss';

interface Props {
  /** Deductions to flash now (newest last). */
  flashes: readonly Deduction[];
  /** Running accuracy score (0..4), or null to hide the chip. */
  accuracy: number | null;
  caption?: string;
}

const label = (d: Deduction) => `${KIND_LABEL[d.kind]}${subjectLabel(d) ? ` · ${subjectLabel(d)}` : ''}`;

/** HTML layer over a video/canvas: deduction pop-ups (top-left) and the running accuracy chip (bottom-left). */
export function ScoreOverlay({ flashes, accuracy, caption = 'Kỹ thuật' }: Props) {
  return (
    <div className={styles.scoreOverlay} aria-live="polite">
      <div className={styles.flashes}>
        {flashes.map((d) => (
          <div key={`${d.kind}-${d.t}-${d.issues[0].key}`} className={styles.flash} style={{ ['--tone' as string]: deductionColor(d.points) }}>
            <b>−{d.points.toFixed(1)}</b>
            <span>
              <strong>{label(d)}</strong>
              <small>
                {faultText(d.issues[0])}
                {d.issues.length > 1 ? ` (+${d.issues.length - 1})` : ''}
              </small>
            </span>
          </div>
        ))}
      </div>
      {accuracy !== null && (
        <div className={styles.accuracyChip}>
          {caption} <b>{accuracy.toFixed(1)}</b>
          <small> / 4</small>
        </div>
      )}
    </div>
  );
}
