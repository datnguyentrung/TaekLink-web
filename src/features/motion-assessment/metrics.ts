import type { Mark } from './types'

export const toleranceMs = 250

// On each leg an optimal assignment can be time-ordered: uncrossing
// two pairs never increases their combined absolute time error.
function matchLeg(expected: Mark[], predicted: Mark[]) {
  const rows = expected.length + 1
  const cols = predicted.length + 1
  const scores = new Float64Array(rows * cols)
  const path = new Uint8Array(rows * cols)
  // Reward one extra match more than every possible timing penalty combined.
  const reward = toleranceMs * Math.min(rows, cols) + 1
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const k = i * cols + j
      const delta = Math.abs(expected[i - 1].peak - predicted[j - 1].peak)
      const paired = delta <= toleranceMs ? scores[k - cols - 1] + reward - delta : -1
      scores[k] = Math.max(scores[k - 1], scores[k - cols], paired)
      path[k] = scores[k] === paired ? 2 : scores[k] === scores[k - 1] ? 1 : 0
    }
  }
  const missed: Mark[] = []
  const extra: Mark[] = []
  const pairs: { truth: Mark; prediction: Mark }[] = []
  let i = rows - 1
  let j = cols - 1
  while (i || j) {
    const choice = path[i * cols + j]
    if (choice === 2) pairs.push({ truth: expected[--i], prediction: predicted[--j] })
    else if (!i || choice === 1) extra.push(predicted[--j])
    else missed.push(expected[--i])
  }
  return { missed, extra, pairs }
}

export function compare(expected: Mark[], predicted: Mark[]) {
  const byPeak = (a: Mark, b: Mark) => a.peak - b.peak
  const legs = (['left', 'right'] as const).map((side) => {
    const ordered = (marks: Mark[]) => marks.filter((m) => m.side === side).sort(byPeak)
    return matchLeg(ordered(expected), ordered(predicted))
  })
  const missed = legs.flatMap((l) => l.missed).sort(byPeak)
  const extra = legs.flatMap((l) => l.extra).sort(byPeak)
  const pairs = legs.flatMap((l) => l.pairs).sort((a, b) => byPeak(a.truth, b.truth))
  const empty = () => ({ valid: 0, invalid: 0, unscorable: 0 })
  const matrix = { valid: empty(), invalid: empty(), unscorable: empty() }
  for (const { truth, prediction } of pairs) matrix[truth.status][prediction.status]++
  const error = predicted.length - expected.length
  const tp = pairs.length
  return {
    toleranceMs,
    tp,
    fp: extra.length,
    fn: missed.length,
    error,
    absoluteError: Math.abs(error),
    precision: predicted.length ? tp / predicted.length : null,
    recall: expected.length ? tp / expected.length : null,
    f1: predicted.length + expected.length ? (2 * tp) / (predicted.length + expected.length) : null,
    falseAccept: matrix.invalid.valid,
    falseReject: matrix.valid.invalid,
    matrix,
    missed,
    extra,
    pairs,
  }
}
