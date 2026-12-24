import { finalCount, urgency } from '../round'
import { useRemaining, type useRound } from '../useRound'
import styles from './immersive.module.scss'

interface Props {
  round: ReturnType<typeof useRound>
  preparing: boolean
  /** The person is out of the frame or cannot be measured. */
  lost: boolean
  cue: string
}

/** Above this many, one segment per rep is too thin to tell apart. */
const MAX_SEGMENTS = 20

/**
 * The round over a full-screen picture, for someone standing metres away: time drains along the top edge, reps fill
 * up the left edge, each with its number beside it. Takes no taps.
 */
export function RoundOverlay({ round, preparing, lost, cue }: Props) {
  const { count, goalReps, goalSeconds, met, progress, state } = round
  const goalMs = goalSeconds * 1000
  const left = useRemaining(state, goalSeconds)
  const pace = urgency(left, goalMs)
  const final = state.startedAt !== null && !state.expired ? finalCount(left, goalMs) : null
  const outcome = met ? 'Đạt mục tiêu!' : `Thiếu ${goalReps - count} lượt`

  return (
    <div
      className={styles.overlay}
      data-pace={pace}
      data-final={final !== null || undefined}
      data-met={met || undefined}
      data-expired={state.expired || undefined}
      data-lost={(lost && !preparing && !state.expired) || undefined}
      data-waiting={preparing || undefined}
    >
      <div className={styles.time} aria-hidden="true">
        <i style={{ transform: `scaleX(${left / goalMs})` }} />
        {preparing && <span className={styles.shimmer} />}
      </div>
      <div className={styles.reps} aria-hidden="true">
        {goalReps <= MAX_SEGMENTS ? (
          Array.from({ length: goalReps }, (_, i) => <i key={i} data-on={i < count || undefined} />)
        ) : (
          <i className={styles.level} style={{ transform: `scaleY(${progress})` }} />
        )}
        {/* One sweep per new rep; it keeps going once the goal is met. */}
        {(preparing || count > 0) && <span key={count} className={styles.shimmer} />}
      </div>

      {!state.expired && (
        <>
          <b className={styles.seconds} role="timer" aria-label={`Còn ${Math.ceil(left / 1000)} giây`}>
            {Math.ceil(left / 1000)}
          </b>
          <div className={styles.foot}>
            <b key={`${state.pulse}-${count}`} className={styles.count} aria-label={`${count} trên ${goalReps} lượt đạt`} role="img">
              {count}
            </b>
            {!preparing && cue && <p className={styles.cue}>{cue}</p>}
          </div>
        </>
      )}

      {final !== null && (
        <b key={final} className={styles.final} aria-hidden="true">
          {final}
        </b>
      )}
      <div className={styles.result} role="status">
        {state.expired && (
          <>
            <b>
              {count}
              <span>/{goalReps}</span>
            </b>
            <strong>{outcome}</strong>
          </>
        )}
      </div>
    </div>
  )
}
