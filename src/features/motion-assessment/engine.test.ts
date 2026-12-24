import { describe, expect, it } from 'vitest'
import { angle, createEngine, defaults } from './engine'
import type { Exercise, Frame } from './types'

function frame(t: number, left = -0.8, right = -0.8): Frame {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.1, visibility: 1 }))
  for (const [i, h] of [left, right].entries()) {
    const x = 0.44 + 0.12 * i
    p[11 + i] = { x, y: 0.3, visibility: 1 }
    p[23 + i] = { x, y: 0.5, visibility: 1 }
    p[25 + i] = { x, y: 0.5 - h * 0.2, visibility: 1 }
    p[27 + i] = { x, y: 0.68 - h * 0.2, visibility: 1 }
  }
  return { t, people: [p], aspect: 1, latency: 0 }
}

function session(exercise: Exercise = 'raise') {
  return createEngine({ ...defaults(exercise, 'front'), smoothing: 0 })
}

describe('motion', () => {
  it('corrects for aspect ratio before measuring angles', () => {
    expect(angle({ x: 0, y: 0.5 }, { x: 0, y: 0 }, { x: 1, y: 0.5 }, 0.5)).toBeCloseTo(45)
    expect(angle({ x: 0, y: 0.5 }, { x: 0, y: 0 }, { x: 1, y: 0 }, 0.5)).toBeCloseTo(90)
  })
  it('counts once at return even after holding, bouncing and repeating timestamps', () => {
    const s = session()
    const events = [-0.8, -0.4, 0.1, 0.09, 0.11, 0.01, -0.03, 0.01, -0.5, -0.57, -0.46, -0.8].flatMap(
      (h, i) => s.push(frame(i * 50, h)).events,
    )
    expect(events).toMatchObject([{ status: 'valid', side: 'left', peak: 200, end: 550 }])
    expect(s.push(frame(550)).events).toEqual([])
    expect(s.push(frame(200, 0.1)).events).toEqual([])
    expect(s.finish()).toEqual([])
  })
  it('rejects low, ignores jitter and starts a fresh session unarmed', () => {
    const s = session()
    const events = [-0.8, -0.77, -0.78, -0.4, -0.23, -0.15, -0.22, -0.31, -0.8].flatMap(
      (h, i) => s.push(frame(i * 50, h)).events,
    )
    expect(events).toMatchObject([{ status: 'invalid', side: 'left' }])
    const fresh = session()
    expect([0.4, 0.2, 0.1, -0.2, -0.8].flatMap((h, i) => fresh.push(frame(i * 100, h)).events)).toEqual(
      [],
    )
  })
  it('keeps incomplete and tracking loss separate from invalid', () => {
    for (const loss of [false, true]) {
      const s = session()
      s.push(frame(0))
      s.push(frame(100, -0.3))
      s.push(frame(200, 0.1))
      if (loss) {
        const bad = frame(240)
        bad.people[0][25].visibility = 0.01
        bad.people[0][25].presence = 0.01
        expect(s.push(bad).issue).toBeTruthy()
      }
      expect(loss ? s.push(frame(300)).events : s.finish()).toMatchObject([{ status: 'unscorable' }])
      expect(s.finish()).toEqual([])
    }
  })
  it('tracks fast alternating legs and refuses to bridge dropped frames', () => {
    const s = session('run')
    const events = [
      frame(0),
      frame(40, 0.1),
      frame(90, 0.2),
      frame(140, -0.8, 0.1),
      frame(180, -0.8, 0.2),
      frame(240),
      frame(270, 0.1),
      frame(310, 0.2),
      frame(520),
    ].flatMap((f) => s.push(f).events)
    expect(events).toMatchObject([
      { side: 'left', status: 'valid' },
      { side: 'right', status: 'valid' },
      { status: 'unscorable' },
    ])
    expect(events[1].metrics.alternating).toBe(1)
  })
  it('distinguishes a one-frame glitch from a sparsely sampled movement', () => {
    const s = session('run')
    expect([frame(0), frame(33, 0.1), frame(66)].flatMap((f) => s.push(f).events)).toEqual([])
    expect([frame(166, 0.1), frame(266)].flatMap((f) => s.push(f).events)).toMatchObject([
      { status: 'unscorable' },
    ])
  })
  it('stops tracking when more than one person is detected or joints are outside the frame', () => {
    const s = session()
    const multiple = frame(0)
    multiple.people.push(frame(0).people[0])
    expect(s.push(multiple).phase).toBe('lost')
    const cropped = frame(100)
    cropped.people[0][28].y = 1.2
    expect(s.push(cropped).phase).toBe('lost')
  })
  it('does not split a swing at a single spurious low frame', () => {
    const s = session('swing')
    const events = [0.84, 0.64, 0.46, 0.24, 0.84, 0.31, 0.42, 0.84, 0.84].flatMap((y, i) => {
      const f = frame(i * 60)
      f.people[0][28].y = y
      return s.push(f).events
    })
    expect(events).toMatchObject([{ side: 'right', peak: 180, end: 480 }])
  })
  it.each(['flick', 'swing'] as const)(
    'measures %s using the ankle, independently of knee height',
    (exercise) => {
      const s = session(exercise)
      const events = [0.84, 0.64, 0.46, 0.24, 0.42, 0.84, 0.84].flatMap((y, i) => {
        const f = frame(i * 80)
        f.people[0][28].y = y
        return s.push(f).events
      })
      expect(events).toMatchObject([{ side: 'right', status: 'valid', metrics: { joint: 28 } }])
    },
  )
})

it.each([
  ['brief obstruction on descent', [5], 'valid'],
  ['only peak hidden', [3, 4], 'unscorable'],
  ['extended loss', [4, 5, 6], 'unscorable'],
  ['unobstructed low swing', [], 'invalid'],
] as const)('swing: %s', (_, hidden, expected) => {
  const s = session('swing')
  const events = [0.84, 0.64, 0.46, 0.24, 0.25, 0.49, 0.63, 0.84, 0.84].flatMap((y, i) => {
    const f = frame(i * 50)
    f.people[0][28].y = hidden.length ? y : Math.max(0.4, y)
    if (hidden.some((k) => k === i)) f.people[0][28].visibility = 0.01
    return s.push(f).events
  })
  expect(events).toMatchObject([{ status: expected, side: 'right' }])
})
