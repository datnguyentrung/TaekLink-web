import { Hand, Play } from 'lucide-react'
import styles from './startTarget.module.scss'

interface Props {
  mode: 'manual' | 'punch'
  /** Whether a full skeleton has been detected in the frame. */
  hasPose: boolean
  /** Fixed normalized [0..1] target center in rendered frame coordinates. */
  x: number
  y: number
  /** 0..1 hold completion while hand stays inside the target circle. */
  holdProgress: number
  hit: boolean
  onManualStart: () => void
}

const RING_RADIUS = 56
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

/**
 * Interactive start overlay shown before the round begins in `manual` or `punch` modes.
 * The skeleton stays visible underneath so athletes can test framing before triggering 3-2-1.
 */
export function StartTarget({ mode, hasPose, x, y, holdProgress, hit, onManualStart }: Props) {
  if (!hasPose) {
    return null
  }

  if (mode === 'manual') {
    return (
      <div className={styles.wrap}>
        <button type="button" className={styles.manualBtn} onClick={onManualStart}>
          <Play size={22} fill="currentColor" aria-hidden="true" />
          <span>Bắt đầu</span>
        </button>
      </div>
    )
  }

  return (
    <div className={styles.wrap} aria-live="polite">
      <div
        className={styles.target}
        data-hit={hit || undefined}
        data-holding={holdProgress > 0 || undefined}
        style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(holdProgress * 100)}
        aria-label="Giữ tay trong vòng sáng 2 giây để bắt đầu"
      >
        <svg className={styles.progressSvg} viewBox="0 0 132 132" aria-hidden="true">
          <circle className={styles.progressTrack} cx="66" cy="66" r={RING_RADIUS} />
          <circle
            className={styles.progressArc}
            cx="66"
            cy="66"
            r={RING_RADIUS}
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, holdProgress)))}
          />
        </svg>
        <span className={styles.ring} aria-hidden="true" />
        <span className={styles.ring2} aria-hidden="true" />
        <span className={styles.core} aria-hidden="true">
          <Hand size={34} aria-hidden="true" />
        </span>
      </div>
      <p className={styles.hint}>
        {holdProgress > 0 ? `Giữ yên… ${Math.round(holdProgress * 100)}%` : 'Đưa tay giữ vào vòng sáng 2 giây để bắt đầu'}
      </p>
    </div>
  )
}

/** Eye-catching center overlay when the live camera is open but no full skeleton is detected yet. */
export function NoPoseBanner() {
  return (
    <div className={styles.noPoseWrap} role="status" aria-live="polite">
      <div className={styles.noPoseCard}>
        <strong className={styles.noPoseTitle}>BƯỚC VÀO KHUNG HÌNH</strong>
        <span className={styles.noPoseSub}>Đứng rõ toàn thân trước camera</span>
      </div>
    </div>
  )
}
