/**
 * Pure TypeScript One Euro Filter (Casiez et al., 2012).
 * Balances low-jitter smoothing at rest with low-latency tracking during fast motion.
 */

export interface OneEuroConfig {
  /** Minimum cutoff frequency in Hz (lower = smoother when stationary). */
  minCutoff: number
  /** Speed coefficient (higher = less lag during fast motion). */
  beta: number
  /** Derivative cutoff frequency in Hz. */
  dCutoff: number
}

export interface OneEuroFilter1D {
  filter(value: number, dtMs: number): number
  reset(): void
}

export interface OneEuroFilter3D {
  filter(x: number, y: number, z: number, dtMs: number): { x: number; y: number; z: number }
  reset(): void
}

function smoothingFactor(te: number, cutoff: number): number {
  const r = 2 * Math.PI * cutoff * te
  return r / (r + 1)
}

function exponentialSmoothing(a: number, x: number, xPrev: number): number {
  return a * x + (1 - a) * xPrev
}

export function createOneEuroFilter1D(config: OneEuroConfig): OneEuroFilter1D {
  let xPrev: number | undefined
  let dxPrev = 0

  return {
    filter(value: number, dtMs: number): number {
      if (!Number.isFinite(value)) return xPrev ?? 0
      if (xPrev === undefined || !Number.isFinite(dtMs) || dtMs <= 0) {
        xPrev = value
        dxPrev = 0
        return value
      }
      const te = Math.max(0.001, dtMs / 1000)
      const aD = smoothingFactor(te, config.dCutoff)
      const dx = (value - xPrev) / te
      const dxHat = exponentialSmoothing(aD, dx, dxPrev)
      const cutoff = config.minCutoff + config.beta * Math.abs(dxHat)
      const a = smoothingFactor(te, cutoff)
      const xHat = exponentialSmoothing(a, value, xPrev)
      xPrev = xHat
      dxPrev = dxHat
      return xHat
    },
    reset() {
      xPrev = undefined
      dxPrev = 0
    },
  }
}

export function createOneEuroFilter3D(config: OneEuroConfig): OneEuroFilter3D {
  const fx = createOneEuroFilter1D(config)
  const fy = createOneEuroFilter1D(config)
  const fz = createOneEuroFilter1D(config)

  return {
    filter(x: number, y: number, z: number, dtMs: number) {
      return {
        x: fx.filter(x, dtMs),
        y: fy.filter(y, dtMs),
        z: fz.filter(z, dtMs),
      }
    },
    reset() {
      fx.reset()
      fy.reset()
      fz.reset()
    },
  }
}
