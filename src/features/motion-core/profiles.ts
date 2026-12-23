import type { PerformanceProfileName, ProfileSwitchEvent } from './types'

export interface PerformanceProfileSpec {
  name: PerformanceProfileName
  maxInferenceEdge: number
  targetCameraFps: number
  targetRenderFps: number
  downgradeLatencyMs: number
  upgradeLatencyMs: number
  maxDropRatio: number
}

export const PERFORMANCE_PROFILES: Record<PerformanceProfileName, PerformanceProfileSpec> = {
  performance: {
    name: 'performance',
    maxInferenceEdge: 720,
    targetCameraFps: 30,
    targetRenderFps: 60,
    downgradeLatencyMs: 36,
    upgradeLatencyMs: 0,
    maxDropRatio: 0.15,
  },
  balanced: {
    name: 'balanced',
    maxInferenceEdge: 480,
    targetCameraFps: 30,
    targetRenderFps: 60,
    downgradeLatencyMs: 42,
    upgradeLatencyMs: 22,
    maxDropRatio: 0.2,
  },
  economy: {
    name: 'economy',
    maxInferenceEdge: 360,
    targetCameraFps: 24,
    targetRenderFps: 30,
    downgradeLatencyMs: 65,
    upgradeLatencyMs: 28,
    maxDropRatio: 0.35,
  },
}

const PROFILE_ORDER: PerformanceProfileName[] = ['economy', 'balanced', 'performance']

export interface ProfileControllerOptions {
  initialProfile?: PerformanceProfileName
  windowSize?: number
  cooldownMs?: number
  sustainSamples?: number
}

/**
 * Rolling-metrics Adaptive Profile Controller with hysteresis, cooldown,
 * and an `inRep` guard so runtime profiles never churn mid-repetition.
 */
export class AdaptiveProfileController {
  private current: PerformanceProfileName
  private readonly windowSize: number
  private readonly cooldownMs: number
  private readonly sustainSamples: number
  private latencies: number[] = []
  private droppedFlags: number[] = []
  private lastSwitchAtMs = -Infinity
  private degradeStreak = 0
  private upgradeStreak = 0
  private pendingTarget: PerformanceProfileName | null = null
  private pendingReason = ''
  public readonly switches: ProfileSwitchEvent[] = []
  public trackingInsufficient = false

  constructor(options: ProfileControllerOptions = {}) {
    this.current = options.initialProfile ?? 'balanced'
    this.windowSize = options.windowSize ?? 30
    this.cooldownMs = options.cooldownMs ?? 5000
    this.sustainSamples = options.sustainSamples ?? 15
  }

  get profile(): PerformanceProfileName {
    return this.current
  }

  get spec(): PerformanceProfileSpec {
    return PERFORMANCE_PROFILES[this.current]
  }

  record(
    latencyMs: number,
    dropped: boolean,
    tMs: number,
    inRep = false,
  ): ProfileSwitchEvent | null {
    if (Number.isFinite(latencyMs)) {
      this.latencies.push(latencyMs)
      if (this.latencies.length > this.windowSize) this.latencies.shift()
    }
    this.droppedFlags.push(dropped ? 1 : 0)
    if (this.droppedFlags.length > this.windowSize) this.droppedFlags.shift()

    // Apply deferred switch once the student finishes the active rep.
    if (this.pendingTarget && !inRep && tMs - this.lastSwitchAtMs >= this.cooldownMs) {
      const event = this.applySwitch(this.pendingTarget, tMs, this.pendingReason)
      this.pendingTarget = null
      this.pendingReason = ''
      return event
    }

    if (this.latencies.length < Math.min(10, this.windowSize)) return null

    const avgLatency =
      this.latencies.reduce((s, n) => s + n, 0) / this.latencies.length
    const dropRatio =
      this.droppedFlags.reduce((s, n) => s + n, 0) / Math.max(1, this.droppedFlags.length)
    const spec = this.spec
    const idx = PROFILE_ORDER.indexOf(this.current)

    this.trackingInsufficient =
      this.current === 'economy' &&
      (avgLatency > spec.downgradeLatencyMs || dropRatio > spec.maxDropRatio)

    if (avgLatency > spec.downgradeLatencyMs || dropRatio > spec.maxDropRatio) {
      this.degradeStreak++
      this.upgradeStreak = 0
      if (this.degradeStreak >= this.sustainSamples && idx > 0) {
        const next = PROFILE_ORDER[idx - 1]
        const reason = `avg=${avgLatency.toFixed(1)}ms drop=${(dropRatio * 100).toFixed(0)}%`
        if (inRep) {
          this.pendingTarget = next
          this.pendingReason = reason
          return null
        }
        if (tMs - this.lastSwitchAtMs >= this.cooldownMs) {
          return this.applySwitch(next, tMs, reason)
        }
      }
    } else if (
      idx < PROFILE_ORDER.length - 1 &&
      spec.upgradeLatencyMs > 0 &&
      avgLatency < spec.upgradeLatencyMs &&
      dropRatio < 0.05
    ) {
      this.upgradeStreak++
      this.degradeStreak = 0
      if (this.upgradeStreak >= this.sustainSamples * 2) {
        const next = PROFILE_ORDER[idx + 1]
        const reason = `stable avg=${avgLatency.toFixed(1)}ms drop=${(dropRatio * 100).toFixed(0)}%`
        if (inRep) {
          this.pendingTarget = next
          this.pendingReason = reason
          return null
        }
        if (tMs - this.lastSwitchAtMs >= this.cooldownMs) {
          return this.applySwitch(next, tMs, reason)
        }
      }
    } else {
      this.degradeStreak = Math.max(0, this.degradeStreak - 1)
      this.upgradeStreak = Math.max(0, this.upgradeStreak - 1)
    }

    return null
  }

  private applySwitch(
    next: PerformanceProfileName,
    tMs: number,
    reason: string,
  ): ProfileSwitchEvent {
    const event: ProfileSwitchEvent = { t: tMs, from: this.current, to: next, reason }
    this.current = next
    this.lastSwitchAtMs = tMs
    this.degradeStreak = 0
    this.upgradeStreak = 0
    this.latencies.length = 0
    this.droppedFlags.length = 0
    this.switches.push(event)
    if (this.switches.length > 50) this.switches.shift()
    return event
  }

  reset(): void {
    this.latencies.length = 0
    this.droppedFlags.length = 0
    this.degradeStreak = 0
    this.upgradeStreak = 0
    this.pendingTarget = null
    this.pendingReason = ''
    this.trackingInsufficient = false
  }
}
