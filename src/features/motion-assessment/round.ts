/** The camera round: valid reps counted against a time limit. Pure, so it can be tested without a camera. */
export type Round = {
  /** Valid reps already made when this round began. */
  offset: number
  startedAt: number | null
  expired: boolean
  /** The count at the moment time ran out. */
  frozen: number | null
  /** Changes on every manual reset so the counter can animate. */
  pulse: number
}

export type RoundAction =
  | { type: 'clear' }
  | { type: 'begin'; valid: number; now: number }
  | { type: 'reset'; valid: number; now: number | null }
  | { type: 'stop' }
  | { type: 'expire'; valid: number }

export const idle: Round = { offset: 0, startedAt: null, expired: false, frozen: null, pulse: 0 }

export const counted = (round: Round, valid: number) => round.frozen ?? Math.max(0, valid - round.offset)

export function round(state: Round, action: RoundAction): Round {
  switch (action.type) {
    case 'clear':
      return { ...idle, pulse: state.pulse }
    case 'begin':
      return { ...idle, offset: action.valid, startedAt: action.now, pulse: state.pulse }
    case 'reset':
      return { ...idle, offset: action.valid, startedAt: action.now, pulse: state.pulse + 1 }
    case 'stop':
      return { ...state, startedAt: null }
    case 'expire':
      return { ...state, expired: true, frozen: counted(state, action.valid) }
  }
}

export const clampGoal = (value: number, max: number) =>
  Math.max(1, Math.min(max, Math.round(Number.isFinite(value) ? value : 1)))

export const remaining = (state: Round, goalMs: number, now: number) =>
  state.expired ? 0 : state.startedAt === null ? goalMs : Math.max(0, goalMs - (now - state.startedAt))

/** How pressing the time left is. A short round turns 'soon' in its last third instead of at ten seconds. */
export type Urgency = 'calm' | 'soon' | 'final'
const FINAL_MS = 3000
export const urgency = (left: number, goalMs: number): Urgency =>
  left <= FINAL_MS && goalMs > FINAL_MS ? 'final' : left <= Math.min(10_000, goalMs / 3) ? 'soon' : 'calm'

/** 3, 2, 1 for the last three seconds; null before, after, and in a round too short to need it. */
export const finalCount = (left: number, goalMs: number) =>
  left > 0 && urgency(left, goalMs) === 'final' ? Math.ceil(left / 1000) : null

export const clock = (ms: number) => (ms < 10_000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.ceil(ms / 1000)}s`)
