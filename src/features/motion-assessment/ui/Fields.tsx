import { Minus, Plus } from 'lucide-react'
import { names, profile, views } from '../profile'
import type { Exercise, View } from '../types'
import type { MotionLabState } from '../useMotionLab'
import styles from './lab.module.scss'

function Stepper({ label, value, step, max, onChange }: { label: string; value: number; step: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className={styles.stepper}>
      <span>{label}</span>
      <div>
        <button type="button" aria-label={`Giảm ${label.toLowerCase()}`} disabled={value <= 1} onClick={() => onChange(value - step)}>
          <Minus size={18} aria-hidden="true" />
        </button>
        <input type="number" inputMode="numeric" aria-label={label} min={1} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />
        <button type="button" aria-label={`Tăng ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + step)}>
          <Plus size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

export function Goals({ lab }: { lab: MotionLabState }) {
  const { round } = lab
  return (
    <div className={styles.pair}>
      <Stepper label="Số lượt" value={round.goalReps} step={1} max={999} onChange={round.setGoalReps} />
      <Stepper label="Số giây" value={round.goalSeconds} step={5} max={3600} onChange={round.setGoalSeconds} />
    </div>
  )
}

export function Choices({ lab }: { lab: MotionLabState }) {
  const { config, set, stream, locked, cam, simVideo, clips, clip, select } = lab
  return (
    <div className={styles.choices}>
        <label className={styles.field}>
          Bài tập
          <select
            disabled={locked}
            value={config.exercise}
            onChange={(e) => {
              set(profile(e.target.value as Exercise, config.view))
              stream(undefined)
            }}
          >
            {Object.entries(names).map(([k, n]) => (
              <option key={k} value={k}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          Góc nhìn
          <select
            disabled={locked}
            value={config.view}
            onChange={(e) => {
              set(profile(config.exercise, e.target.value as View))
              stream(undefined)
            }}
          >
            {Object.entries(views).map(([k, n]) => (
              <option key={k} value={k}>
                {n}
              </option>
            ))}
          </select>
        </label>
      {(!cam || simVideo) && (
        <label className={styles.field}>
          Video thử nghiệm
          <select disabled={locked} value={clip.name} onChange={(e) => select(clips.find((c) => c.name === e.target.value)!)}>
            {clips.map((c) => (
              <option key={c.name}>{c.name}</option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}
