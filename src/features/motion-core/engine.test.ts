import { describe, expect, it } from 'vitest'
import { createEngine as createLabEngine } from '../motion-assessment/engine'
import {
  angle,
  createEngine,
  createMotionEngine,
  defaults,
  mapExerciseToMotionId,
  mapMotionIdToExercise,
  mapRepToMotionEvent,
  summarizeMotionEvents,
} from './engine'
import type { Exercise, Frame, Rep } from './types'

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

describe('motion-core engine', () => {
  it.each(['run','raise','swing','flick'] as const)('replays the same front frames in Lab and  for %s', exercise => {
    const cfg = defaults(exercise, 'front')
    const lab = createLabEngine(cfg)
    const game = createMotionEngine({
      exercise: mapExerciseToMotionId(exercise), view: 'front',
      algorithmVersion: cfg.version, confidence: cfg.confidence,
    })
    let index = 0
    const convert = (rep: Rep) => mapRepToMotionEvent(rep, index++, 0, cfg)
    for (let i = 0; i < 100; i++) {
      const h = Math.min(0.6, 0.9 - Math.abs(i % 40 - 20) * 0.15)
      const input = frame(50 * i, i < 40 ? h : -0.8, i >= 40 ? h : -0.8)
      if (i >= 82 && i < 90) input.people = []
      const expected = lab.push(structuredClone(input))
      const actual = game.push(input)
      expect(actual.issue).toBe(expected.issue || null)
      expect(actual.events).toEqual(expected.events.map(convert))
    }
    expect(game.finish()).toEqual(lab.finish().map(convert))
    expect(index).toBeGreaterThan(0)
  })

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

  it('maps Exercise <-> MotionId and rejects unimplemented P2 MotionId', () => {
    expect(mapExerciseToMotionId('raise')).toBe('HIGH_KNEE_RAISE')
    expect(mapExerciseToMotionId('run')).toBe('HIGH_KNEE_RUN')
    expect(mapExerciseToMotionId('flick')).toBe('LEG_FLICK')
    expect(mapExerciseToMotionId('swing')).toBe('HIGH_LEG_SWING')

    expect(mapMotionIdToExercise('HIGH_KNEE_RAISE')).toBe('raise')
    expect(mapMotionIdToExercise('HIGH_KNEE_RUN')).toBe('run')
    expect(mapMotionIdToExercise('LEG_FLICK')).toBe('flick')
    expect(mapMotionIdToExercise('HIGH_LEG_SWING')).toBe('swing')
    expect(() => mapMotionIdToExercise('SQUAT')).toThrow(/Unsupported MotionId/)
  })

  it('maps Rep to MotionEvent matching mission.contracts.ts and summarizes events', () => {
    const cfg = defaults('run', 'front')
    const validRep: Rep = {
      start: 1100,
      peak: 1200,
      end: 1350,
      side: 'right',
      status: 'valid',
      reason: 'Đạt mốc và trở về',
      metrics: { height: 0.1, target: cfg.target, amplitude: 0.5, cadence: 120, alternating: 1 },
    }
    const invalidRep: Rep = {
      start: 1400,
      peak: 1500,
      end: 1650,
      side: 'left',
      status: 'invalid',
      reason: 'Gối chưa tới mốc',
      metrics: { height: -0.2, target: cfg.target, amplitude: 0.3 },
    }
    const ev1 = mapRepToMotionEvent(validRep, 0, 1000, cfg)
    const ev2 = mapRepToMotionEvent(invalidRep, 1, 1000, cfg)

    expect(ev1).toMatchObject({
      eventIndex: 0,
      timestampMs: 350,
      side: 'RIGHT',
      outcome: 'HIT',
      cadence: 120,
      alternating: true,
    })
    expect(ev1.qualityScore).toBeGreaterThanOrEqual(0.7)
    expect(ev1.qualityScore).toBeLessThanOrEqual(1)
    expect(ev1.reason).toBeUndefined()

    expect(ev2).toEqual({
      eventIndex: 1,
      timestampMs: 650,
      side: 'LEFT',
      outcome: 'INVALID',
      reason: 'LOW_LIFT',
      qualityScore: 0,
    })

    const summary = summarizeMotionEvents([ev1, ev2])
    expect(summary).toEqual({
      totalEvents: 2,
      hitCount: 1,
      missCount: 0,
      invalidCount: 1,
      unscorableCount: 0,
      avgQualityScore: ev1.qualityScore,
    })
  })

  it('runs createMotionEngine end-to-end with MotionEngineConfig -> MotionEngineSample', () => {
    const handle = createMotionEngine({
      exercise: 'HIGH_KNEE_RAISE',
      view: 'front',
      algorithmVersion: '5.0.1',
      confidence: 0.5,
    })

    const heights = [-0.8, -0.4, 0.1, 0.15, 0.15, -0.5, -0.8]
    const samples = heights.map((h, i) => handle.push(frame(1000 + i * 50, h)))
    const events = samples.flatMap((s) => s.events)

    expect(samples[0].phase).toBe('ready')
    expect(samples.some((s) => s.reached)).toBe(true)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      eventIndex: 0,
      side: 'LEFT',
      outcome: 'HIT',
    })
    expect(events[0].timestampMs).toBeGreaterThan(0)
    expect(handle.finish()).toEqual([])
  })

  it('does not count duplicate reps when tracking flickers right after completion', () => {
    const engine = createEngine(defaults('run', 'front'))
    // Complete one valid knee lift on left leg (0 -> peak -> reset at t=264)
    const seq = [-0.8, 0.25, 0.48, 0.52, 0.3, -0.8, -0.8]
    const allEvents = seq.flatMap((h, i) => engine.push(frame(i * 44, h)).events)
    // Immediate post-completion re-trigger within minRearmMs (60ms) should be suppressed
    const bounce = [0.25, 0.48, -0.8].flatMap((h, i) =>
      engine.push(frame(264 + 15 + i * 12, h)).events,
    )
    expect(allEvents.length).toBeLessThanOrEqual(1)
    expect(bounce.length).toBe(0)
  })

  it('preserves fast run attempt across a 1-frame motion blur without losing the rep', () => {
    const engine = createEngine(defaults('run', 'front'))
    const frames = [-0.8, 0.25, 0.48, 0.52, 0.42, 0.2, -0.8, -0.8].map((h, i) => {
      const f = frame(i * 45, h)
      // Simulate brief motion blur on knee visibility during descent (frame 4)
      if (i === 4) {
        f.people[0][25] = { ...f.people[0][25], visibility: 0.28, presence: 0.85 }
      }
      return f
    })
    const events = frames.flatMap((f) => engine.push(f).events)
    expect(events).toHaveLength(1)
    expect(events[0].side).toBe('left')
    expect(events[0].status).not.toBe('invalid')
  })
})
