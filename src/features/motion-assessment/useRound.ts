import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { clampGoal, counted, idle, remaining, round, type Round } from './round'

function stored(key: string, fallback: number) {
  try {
    const saved = Number(localStorage.getItem(key))
    if (Number.isFinite(saved) && saved >= 1) return Math.round(saved)
  } catch {
    /* Private browsing */
  }
  return fallback
}
function keep(key: string, value: number) {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    /* Session only */
  }
}

/** Goals, countdown and count of the camera round. Space restarts it while the camera source is selected. */
export function useRound({ valid, cam, active, ready }: { valid: number; cam: boolean; active: boolean; ready: boolean }) {
  const [goalSeconds, setSeconds] = useState(() => stored('motion.camera.goalSeconds', 30))
  const [goalReps, setReps] = useState(() => stored('motion.camera.goalReps', 10))
  const [state, dispatch] = useReducer(round, idle)
  const latest = useRef({ valid, ready })
  useLayoutEffect(() => {
    latest.current = { valid, ready }
  })
  const running = cam && active

  // Leaving the live camera ends the running round.
  if (!running && state.startedAt !== null) dispatch({ type: 'stop' })

  useEffect(() => {
    if (running && ready && state.startedAt === null && !state.expired)
      dispatch({ type: 'begin', valid: latest.current.valid, now: performance.now() })
  }, [running, ready, state.startedAt, state.expired])

  useEffect(() => {
    if (!running || state.startedAt === null || state.expired) return
    const id = window.setTimeout(
      () => dispatch({ type: 'expire', valid: latest.current.valid }),
      remaining(state, goalSeconds * 1000, performance.now()),
    )
    return () => window.clearTimeout(id)
  }, [running, state, goalSeconds])

  const reset = () =>
    dispatch({ type: 'reset', valid: latest.current.valid, now: latest.current.ready ? performance.now() : null })

  useEffect(() => {
    if (!cam) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement | null
      // A focused control keeps its own Space behaviour.
      if (target?.isContentEditable || target?.closest?.('input, textarea, select, button, a, summary')) return
      e.preventDefault()
      reset()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [cam])

  const count = cam ? counted(state, valid) : valid
  return {
    state,
    goalSeconds,
    goalReps,
    count,
    met: cam && count >= goalReps,
    progress: Math.min(1, count / Math.max(1, goalReps)),
    reset,
    clear: () => dispatch({ type: 'clear' }),
    setGoalSeconds(value: number) {
      const next = clampGoal(value, 3600)
      setSeconds(next)
      keep('motion.camera.goalSeconds', next)
    },
    setGoalReps(value: number) {
      const next = clampGoal(value, 999)
      setReps(next)
      keep('motion.camera.goalReps', next)
    },
  }
}

/** Time left, refreshed in the component that shows it so the rest of the page does not re-render. */
export function useRemaining(state: Round, goalSeconds: number) {
  const [now, setNow] = useState(() => performance.now())
  const ticking = state.startedAt !== null && !state.expired
  useEffect(() => {
    if (!ticking) return
    const tick = () => setNow(performance.now())
    tick()
    const id = window.setInterval(tick, 100)
    return () => window.clearInterval(id)
  }, [ticking, state.startedAt])
  return remaining(state, goalSeconds * 1000, Math.max(now, state.startedAt ?? 0))
}
