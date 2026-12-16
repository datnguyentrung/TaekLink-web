import { defaults, ranges } from './engine'
import type { Config, Exercise, View } from './types'

export const keys = Object.keys(ranges) as (keyof typeof ranges)[]
export const key = (c: Config) => ['motion', c.version, c.exercise, c.view].join('.')

export function valid(c: Config, d: Config) {
  return (
    c?.exercise === d.exercise &&
    c.view === d.view &&
    c.version === d.version &&
    c.reset < c.start &&
    c.start < c.target &&
    c.minMs < c.maxMs &&
    keys.every((k) => Number.isFinite(c[k]) && c[k] >= ranges[k][0] && c[k] <= ranges[k][1])
  )
}

export function profile(exercise: Exercise, view: View) {
  const d = defaults(exercise, view)
  try {
    const c = JSON.parse(localStorage.getItem(key(d)) || 'null')
    if (valid(c, d)) return c as Config
  } catch {
    /* use defaults */
  }
  return d
}
