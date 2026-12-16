export type {
  Config,
  Exercise,
  Frame,
  Mark,
  Point,
  Rep,
  Sample,
  Side,
  Status,
  View,
} from '../motion-core/types'
import type { Config, Exercise, Rep, View } from '../motion-core/types'

export type Clip = {
  name: string
  url: string
  exercise: Exercise
  view: View
  rough: string
  fps: number
  ptsMs?: number[]
}

export type Result = {
  clip: Clip
  config: Config
  model: string
  reps: Rep[]
  processed: number
  lost: number
  elapsedMs: number
  loadMs: number
  latency: number
}
