import { describe, it, expect } from 'vitest'
import { compare } from './metrics'
import type { Mark } from './types'

function mark(peak: number, status: Mark['status'] = 'valid', side: Mark['side'] = 'left'): Mark {
  return { start: peak - 100, peak, end: peak + 100, status, side, reason: '' }
}

describe('rep benchmark', () => {
  it('distinguishes missed and extra even at zero count error', () => {
    const result = compare([mark(1000), mark(1600)], [mark(1000), mark(1600, 'valid', 'right')])
    expect(result).toMatchObject({ error: 0, tp: 1, fp: 1, fn: 1, f1: 0.5 })
  })
  it('finds more pairs than greedy nearest, including the tolerance edge', () => {
    expect(compare([mark(500), mark(800)], [mark(600), mark(250)]).tp).toBe(2)
    expect(compare([mark(500)], [mark(249)]).tp).toBe(0)
  })
  it('selects the nearest duplicate and keeps tracking uncertainty separate', () => {
    const result = compare(
      [mark(500), mark(900, 'invalid'), mark(1500)],
      [mark(450), mark(490, 'invalid'), mark(900), mark(1490, 'unscorable')],
    )
    expect(result.extra).toEqual([mark(450)])
    expect(result).toMatchObject({
      falseAccept: 1,
      falseReject: 1,
      matrix: { valid: { unscorable: 1 } },
    })
  })
  it('never invents accuracy for empty data', () => {
    expect(compare([], [])).toMatchObject({ precision: null, recall: null, f1: null })
  })
})
