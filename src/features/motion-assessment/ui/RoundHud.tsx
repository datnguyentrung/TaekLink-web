import type { CSSProperties } from 'react'
import { clock } from '../round'
import { useRemaining, type useRound } from '../useRound'
import styles from './lab.module.scss'

type RoundState = ReturnType<typeof useRound>

export function TimeLeft({ round }: { round: RoundState }) {
  return <>{clock(useRemaining(round.state, round.goalSeconds))}</>
}

/** Lets the stylesheet size a number to the width it has: longer text, smaller type. */
const fit = (text: string | number) => ({ '--chars': Math.max(2, String(text).length) }) as CSSProperties

/** Valid reps against the goal. Sits beside the picture, never over it. */
export function Reps({ round, preparing }: { round: RoundState; preparing: boolean }) {
  const { count, goalReps, met, progress, state } = round
  return (
    <div className={styles.reps} data-met={met} style={fit(count)}>
      <p>
        <b key={`${state.pulse}-${count}`}>{count}</b>
        <span>/{goalReps} lượt đạt</span>
      </p>
      <div className={styles.meter} aria-hidden="true">
        <i style={{ width: `${progress * 100}%` }} />
      </div>
      <small>
        {met ? 'Đạt mục tiêu!' : state.expired ? `Thiếu ${goalReps - count} lượt` : preparing ? 'Chờ sẵn sàng…' : <span className={styles.kbd}>Space để đếm lại</span>}
      </small>
    </div>
  )
}

export function Timer({ round }: { round: RoundState }) {
  const left = useRemaining(round.state, round.goalSeconds)
  return (
    <div className={styles.timer} data-low={left <= 5000 && !round.state.expired} data-expired={round.state.expired} style={fit(clock(left))}>
      <b>{clock(left)}</b>
      <small>{round.state.expired ? 'Hết giờ' : `còn lại / ${round.goalSeconds}s`}</small>
    </div>
  )
}
