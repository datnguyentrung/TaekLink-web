import { describe, expect, it } from 'vitest'
import { clampGoal, clock, counted, finalCount, idle, remaining, round, urgency } from './round'

const running = round(idle, { type: 'begin', valid: 3, now: 1000 })

describe('camera round', () => {
  it('counts only the valid reps made since it began', () => {
    expect(counted(running, 5)).toBe(2)
    expect(counted(running, 1)).toBe(0)
  })

  it('restarts the count and the time on reset', () => {
    const next = round(running, { type: 'reset', valid: 5, now: 4000 })
    expect(counted(next, 5)).toBe(0)
    expect(next.pulse).toBe(1)
    expect(remaining(next, 30_000, 4000)).toBe(30_000)
  })

  it('freezes the count when time runs out', () => {
    const done = round(running, { type: 'expire', valid: 9 })
    expect(counted(done, 20)).toBe(6)
    expect(remaining(done, 30_000, 99_000)).toBe(0)
  })

  it('takes a new time limit into account mid round', () => {
    expect(remaining(running, 30_000, 11_000)).toBe(20_000)
    expect(remaining(running, 60_000, 11_000)).toBe(50_000)
  })

  it('grows more pressing as time runs out', () => {
    expect([10_001, 10_000, 3001, 3000, 0].map((left) => urgency(left, 30_000))).toEqual(['calm', 'soon', 'soon', 'final', 'final'])
    expect([urgency(5001, 15_000), urgency(5000, 15_000)]).toEqual(['calm', 'soon'])
  })

  it('counts down only the last three seconds', () => {
    expect([3001, 3000, 2000, 1, 0].map((left) => finalCount(left, 30_000))).toEqual([null, 3, 2, 1, null])
    expect(finalCount(2500, 3000)).toBeNull()
  })

  it('keeps goals in range and prints tenths near the end', () => {
    expect([clampGoal(0, 999), clampGoal(5000, 3600), clampGoal(Number.NaN, 999)]).toEqual([1, 3600, 1])
    expect([clock(18_200), clock(9_940)]).toEqual(['19s', '9.9s'])
  })
})
