import { describe, expect, it } from 'vitest'
import { createOneEuroFilter1D } from './one-euro-filter'
import {
  BODY_REGION_LANDMARKS,
  createPoseRefinementEngine,
  DEFAULT_POSE_REFINEMENT_CONFIG,
} from './pose-refinement'
import { buildBasePose, generateKneeRaiseFrames, replayPoseSequence } from './pose-replay-harness'
import type { Frame, Point } from './types'

function makeBasePose(visibility = 0.95, presence = 0.95): Point[] {
  const p: Point[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.15,
    z: 0,
    visibility,
    presence,
  }))
  // Shoulders
  p[11] = { x: 0.42, y: 0.28, z: 0, visibility, presence }
  p[12] = { x: 0.58, y: 0.28, z: 0, visibility, presence }
  // Elbows
  p[13] = { x: 0.36, y: 0.42, z: 0, visibility, presence }
  p[14] = { x: 0.64, y: 0.42, z: 0, visibility, presence }
  // Wrists
  p[15] = { x: 0.35, y: 0.54, z: 0, visibility, presence }
  p[16] = { x: 0.65, y: 0.54, z: 0, visibility, presence }
  // Hips
  p[23] = { x: 0.44, y: 0.54, z: 0, visibility, presence }
  p[24] = { x: 0.56, y: 0.54, z: 0, visibility, presence }
  // Knees
  p[25] = { x: 0.44, y: 0.72, z: 0, visibility, presence }
  p[26] = { x: 0.56, y: 0.72, z: 0, visibility, presence }
  // Ankles
  p[27] = { x: 0.44, y: 0.9, z: 0, visibility, presence }
  p[28] = { x: 0.56, y: 0.9, z: 0, visibility, presence }
  return p
}

function makeFrame(t: number, people: Point[][], aspect = 9 / 16): Frame {
  return { t, aspect, people, latency: 5 }
}

describe('OneEuroFilter1D', () => {
  it('smooths static jitter and responds quickly to fast jumps', () => {
    const f = createOneEuroFilter1D({ minCutoff: 1.0, beta: 0.5, dCutoff: 1.0 })
    const noisy = [0.5, 0.52, 0.48, 0.51, 0.49, 0.505, 0.495]
    const smoothed = noisy.map((v) => f.filter(v, 33))
    const rawVar = noisy.slice(1).reduce((s, v) => s + (v - 0.5) ** 2, 0)
    const smoothVar = smoothed.slice(1).reduce((s, v) => s + (v - 0.5) ** 2, 0)
    expect(smoothVar).toBeLessThan(rawVar)

    // Fast step should move quickly toward the new target
    const fast1 = f.filter(0.85, 33)
    const fast2 = f.filter(0.85, 33)
    const fast3 = f.filter(0.85, 33)
    expect(fast2).toBeGreaterThan(fast1)
    expect(fast3).toBeGreaterThan(0.7)
  })
})

describe('PoseRefinementEngine', () => {
  it('1. Full body clearly visible marks required landmarks OBSERVED and eligible', () => {
    const engine = createPoseRefinementEngine()
    const pose = engine.refine(makeFrame(0, [makeBasePose()]))
    expect(pose.trackingState).toBe('TRACKING')
    expect(pose.observedCount).toBeGreaterThanOrEqual(12)
    expect(pose.landmarks[11].source).toBe('OBSERVED')
    expect(pose.landmarks[27].analyzable).toBe(true)

    const eligibility = engine.evaluateAnalysis(pose, {
      region: 'full',
      requiredLandmarks: BODY_REGION_LANDMARKS.full,
      minConfidence: 0.5,
    })
    expect(eligibility.eligible).toBe(true)
    expect(eligibility.missingLandmarks).toEqual([])
    expect(eligibility.unreliableLandmarks).toEqual([])
  })

  it('2. Side view and back-turned preserve visible joints and estimate occluded far-side joint', () => {
    const engine = createPoseRefinementEngine()
    const sideBase = makeBasePose()
    // Far-side shoulder/elbow/wrist already aligned behind near side in side view
    sideBase[12] = { x: 0.45, y: 0.28, z: 0.15, visibility: 0.8, presence: 0.85 }
    sideBase[14] = { x: 0.44, y: 0.42, z: 0.15, visibility: 0.8, presence: 0.85 }
    sideBase[16] = { x: 0.45, y: 0.54, z: 0.15, visibility: 0.8, presence: 0.85 }
    engine.refine(makeFrame(0, [sideBase]))

    const sidePose = makeBasePose()
    // Far-side shoulder/elbow/wrist drop in visibility due to occlusion, keeping valid model coords & presence
    sidePose[12] = { x: 0.45, y: 0.28, z: 0.15, visibility: 0.18, presence: 0.65 }
    sidePose[14] = { x: 0.44, y: 0.42, z: 0.15, visibility: 0.15, presence: 0.6 }
    sidePose[16] = { x: 0.45, y: 0.54, z: 0.15, visibility: 0.12, presence: 0.58 }

    const refined = engine.refine(makeFrame(33, [sidePose]))
    expect(refined.trackingState).toBe('TRACKING')
    expect(refined.landmarks[11].source).toBe('OBSERVED')
    expect(refined.landmarks[12].source).toBe('MODEL_ESTIMATED')
    expect(refined.landmarks[12].renderable).toBe(true)
    expect(refined.landmarks[12].analyzable).toBe(false)
  })

  it('3. Arm occluded by torso reuses MODEL_ESTIMATED for rendering while blocking strict analysis', () => {
    const engine = createPoseRefinementEngine()
    engine.refine(makeFrame(0, [makeBasePose()]))

    const moving = makeBasePose()
    moving[15] = { x: 0.42, y: 0.54, z: 0.1, visibility: 0.85, presence: 0.9 }
    engine.refine(makeFrame(33, [moving]))

    const occluded = makeBasePose()
    occluded[15] = { x: 0.48, y: 0.54, z: 0.2, visibility: 0.1, presence: 0.55 }
    const refined = engine.refine(makeFrame(66, [occluded]))

    expect(refined.landmarks[15].source).toBe('MODEL_ESTIMATED')
    expect(refined.landmarks[15].renderable).toBe(true)
    expect(refined.landmarks[15].analyzable).toBe(false)

    // Strict upper-body analysis rejects unconfirmed occluded wrist
    const strict = engine.evaluateAnalysis(refined, {
      region: 'upper',
      requiredLandmarks: BODY_REGION_LANDMARKS.upper,
      minConfidence: 0.5,
      allowModelEstimated: false,
    })
    expect(strict.eligible).toBe(false)
    expect(strict.unreliableLandmarks).toContain(15)

    // Lower-body analysis is unaffected by occluded wrist!
    const lower = engine.evaluateAnalysis(refined, {
      region: 'lower',
      requiredLandmarks: BODY_REGION_LANDMARKS.lower,
      minConfidence: 0.5,
    })
    expect(lower.eligible).toBe(true)
  })

  it('4. Crossed arms/legs reject kinematically impossible spikes via bone-length constraint', () => {
    const engine = createPoseRefinementEngine()
    // Calibrate bone lengths over several clean frames
    for (let i = 0; i < 6; i++) {
      engine.refine(makeFrame(i * 33, [makeBasePose()]))
    }

    const crossed = makeBasePose()
    // Low-visibility wrist teleports wildly across the frame (violates forearm bone length & maxJump)
    crossed[15] = { x: 0.98, y: 0.12, z: 0, visibility: 0.1, presence: 0.6 }
    const refined = engine.refine(makeFrame(6 * 33, [crossed]))
    expect(refined.landmarks[15].source).not.toBe('OBSERVED')
    expect(refined.landmarks[15].analyzable).toBe(false)
    // Should not jump to x=0.98
    expect(refined.landmarks[15].x).toBeLessThan(0.75)
  })

  it('5. Standing close (upper body only): lower body UNAVAILABLE, upper body eligible', () => {
    const engine = createPoseRefinementEngine()
    const closePose = makeBasePose()
    // Knees and ankles cropped out of frame with low presence
    for (const idx of [25, 26, 27, 28]) {
      closePose[idx] = { x: 0.5, y: 1.35, z: 0, visibility: 0.05, presence: 0.05 }
    }
    const refined = engine.refine(makeFrame(0, [closePose]))
    expect(refined.trackingState).toBe('TRACKING')

    const upper = engine.evaluateAnalysis(refined, {
      region: 'upper',
      requiredLandmarks: BODY_REGION_LANDMARKS.upper,
      minConfidence: 0.5,
    })
    expect(upper.eligible).toBe(true)

    const full = engine.evaluateAnalysis(refined, {
      region: 'full',
      requiredLandmarks: BODY_REGION_LANDMARKS.full,
      minConfidence: 0.5,
    })
    expect(full.eligible).toBe(false)
    expect(full.missingLandmarks).toEqual(expect.arrayContaining([25, 26, 27, 28]))
  })

  it('6. Temporary landmark loss predicts briefly and blends smoothly on reappearance', () => {
    const engine = createPoseRefinementEngine()
    engine.refine(makeFrame(0, [makeBasePose()]))
    engine.refine(makeFrame(33, [makeBasePose()]))

    const lost = makeBasePose()
    lost[15] = { x: NaN, y: NaN, z: 0, visibility: 0, presence: 0 }
    const during = engine.refine(makeFrame(66, [lost]))
    expect(during.landmarks[15].source).toBe('TEMPORAL_PREDICTED')
    expect(during.landmarks[15].ageMs).toBeGreaterThan(0)
    expect(during.landmarks[15].analyzable).toBe(false)

    // Reappear at shifted position; recovery blend keeps transition smooth
    const recoveredPose = makeBasePose()
    recoveredPose[15] = { x: 0.45, y: 0.5, z: 0, visibility: 0.95, presence: 0.95 }
    const after = engine.refine(makeFrame(99, [recoveredPose]))
    expect(after.landmarks[15].source).toBe('OBSERVED')
    expect(after.landmarks[15].x).toBeGreaterThan(0.35)
    expect(after.landmarks[15].x).toBeLessThan(0.45)
  })

  it('7. High-speed punch/kick/spin remains responsive without lag explosion', () => {
    const engine = createPoseRefinementEngine()
    let prevX = 0.35
    for (let i = 0; i < 12; i++) {
      const p = makeBasePose()
      // Rapid wrist punch extension
      p[15] = { x: 0.35 + i * 0.03, y: 0.4, z: 0, visibility: 0.95, presence: 0.95 }
      const r = engine.refine(makeFrame(i * 16, [p]))
      expect(r.landmarks[15].source).toBe('OBSERVED')
      if (i > 2) {
        expect(r.landmarks[15].x).toBeGreaterThanOrEqual(prevX - 0.005)
      }
      prevX = r.landmarks[15].x
    }
    expect(prevX).toBeGreaterThan(0.55)
  })

  it('8. Person leaves frame completely -> bounded RECOVERING then LOST (never indefinite)', () => {
    const engine = createPoseRefinementEngine()
    engine.refine(makeFrame(0, [makeBasePose()]))
    engine.refine(makeFrame(33, [makeBasePose()]))

    const recovering = engine.refine(makeFrame(66, []))
    expect(recovering.trackingState).toBe('RECOVERING')
    expect(recovering.predictedCount).toBeGreaterThan(0)

    const lost = engine.refine(
      makeFrame(66 + DEFAULT_POSE_REFINEMENT_CONFIG.personLostTimeoutMs + 50, []),
    )
    expect(lost.trackingState).toBe('LOST')
    expect(lost.landmarks).toEqual([])
  })

  it('9. Empty MediaPipe output from start immediately returns LOST', () => {
    const engine = createPoseRefinementEngine()
    const pose = engine.refine(makeFrame(0, []))
    expect(pose.trackingState).toBe('LOST')
    expect(pose.landmarks).toEqual([])
    expect(pose.overallConfidence).toBe(0)
  })

  it('10. Performance: 300 frames refine under 1ms/frame average', () => {
    const engine = createPoseRefinementEngine()
    const base = makeBasePose()
    const start = performance.now()
    for (let i = 0; i < 300; i++) {
      engine.refine(makeFrame(i * 16, [base]))
    }
    const elapsed = performance.now() - start
    expect(elapsed / 300).toBeLessThan(1.0)
  })
})

describe('PoseReplayHarness & Speed/Accuracy Regressions', () => {
  it('static jitter: STABLE is smoother than RESPONSIVE on noisy rest frames', () => {
    const frames: Frame[] = Array.from({ length: 40 }, (_, i) => {
      const p = buildBasePose()
      const jitter = (i % 2 === 0 ? 1 : -1) * 0.015
      p[25] = { ...p[25], y: p[25].y + jitter }
      return makeFrame(i * 33, [p])
    })
    const stable = replayPoseSequence(frames, {
      joint: 25,
      refinementConfig: { profile: 'STABLE' },
    })
    const responsive = replayPoseSequence(frames, {
      joint: 25,
      refinementConfig: { profile: 'RESPONSIVE' },
    })
    expect(stable.staticJitterRms).toBeLessThan(responsive.staticJitterRms)
    expect(stable.processingLatencyP95Ms).toBeLessThan(5)
  })

  it('fast knee raise: RESPONSIVE analysisLandmarks preserve peak and keep lag low', () => {
    const frames = generateKneeRaiseFrames({
      fps: 30,
      durationMs: 600,
      peakStartMs: 120,
      peakDurationMs: 260,
      liftAmplitude: 0.24,
    })
    const metrics = replayPoseSequence(frames, {
      joint: 25,
      refinementConfig: { profile: 'RESPONSIVE' },
      useAnalysisOutput: true,
    })
    expect(metrics.peakPreservationRatio).toBeGreaterThan(0.85)
    expect(metrics.accelerationLagMs).toBeLessThanOrEqual(40)
    expect(metrics.reversalLagMs).toBeLessThanOrEqual(40)
  })

  it('front-view 2D foreshortening is accepted as MODEL_ESTIMATED while stretching is rejected', () => {
    const engine = createPoseRefinementEngine({ profile: 'RESPONSIVE' })
    for (let i = 0; i < 4; i++) {
      engine.refine(makeFrame(i * 33, [buildBasePose()]))
    }

    // Valid foreshortening: left knee rises toward camera (thigh shortens in 2D) while shin stays intact
    const raising = buildBasePose()
    raising[25] = { x: 0.44, y: 0.66, z: -0.12, visibility: 0.8, presence: 0.9 }
    raising[27] = { x: 0.44, y: 0.84, z: -0.12, visibility: 0.8, presence: 0.9 }
    engine.refine(makeFrame(4 * 33, [raising]))

    const foreshortened = buildBasePose()
    foreshortened[25] = { x: 0.44, y: 0.59, z: -0.25, visibility: 0.22, presence: 0.78 }
    foreshortened[27] = { x: 0.44, y: 0.77, z: -0.25, visibility: 0.75, presence: 0.85 }
    const refinedShort = engine.refine(makeFrame(5 * 33, [foreshortened]))
    expect(refinedShort.landmarks[25].source).toBe('MODEL_ESTIMATED')
    expect(refinedShort.landmarks[25].renderable).toBe(true)

    // Invalid stretching: left knee teleports far below hip (violates bone stretch limit)
    const stretched = buildBasePose()
    stretched[25] = { x: 0.44, y: 1.08, z: 0, visibility: 0.15, presence: 0.7 }
    const refinedStretch = engine.refine(makeFrame(6 * 33, [stretched]))
    expect(['TEMPORAL_PREDICTED', 'UNAVAILABLE']).toContain(refinedStretch.landmarks[25].source)
  })

  it('camera distance change (2x scale) keeps tracking stable via scale-invariant bone ratios', () => {
    const engine = createPoseRefinementEngine({ profile: 'BALANCED' })
    // Start far from camera
    for (let i = 0; i < 4; i++) {
      const p = buildBasePose()
      for (const idx of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
        p[idx] = {
          ...p[idx],
          x: 0.5 + (p[idx].x - 0.5) * 0.65,
          y: 0.5 + (p[idx].y - 0.5) * 0.65,
        }
      }
      engine.refine(makeFrame(i * 33, [p]))
    }
    // Gradually step closer (1.35x scale over several frames)
    let lastPose = engine.refine(makeFrame(4 * 33, [buildBasePose()]))
    for (let step = 1; step <= 4; step++) {
      const scale = 0.75 + step * 0.1
      const p = buildBasePose()
      for (const idx of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
        p[idx] = {
          ...p[idx],
          x: 0.5 + (p[idx].x - 0.5) * scale,
          y: 0.5 + (p[idx].y - 0.5) * scale,
        }
      }
      lastPose = engine.refine(makeFrame((4 + step) * 33, [p]))
      expect(lastPose.trackingState).toBe('TRACKING')
    }
    expect(lastPose.observedCount).toBeGreaterThanOrEqual(12)
  })

  it('frame-rate independence: preserves peak reliably at 15, 30, and 60 FPS with dropped frames', () => {
    for (const fps of [15, 30, 60]) {
      const frames = generateKneeRaiseFrames({
        fps,
        durationMs: 700,
        peakStartMs: 120,
        peakDurationMs: 320,
        liftAmplitude: 0.22,
        dropEveryNFrames: fps === 60 ? 5 : 0,
      })
      const metrics = replayPoseSequence(frames, {
        joint: 25,
        refinementConfig: { profile: 'RESPONSIVE' },
        useAnalysisOutput: true,
      })
      expect(metrics.peakPreservationRatio).toBeGreaterThan(0.8)
      expect(metrics.processingLatencyP50Ms).toBeLessThan(2)
    }
  })

  it('dual output: TEMPORAL_PREDICTED never leaks into analysisLandmarks', () => {
    const engine = createPoseRefinementEngine({ profile: 'RESPONSIVE' })
    engine.refine(makeFrame(0, [buildBasePose()]))
    engine.refine(makeFrame(33, [buildBasePose()]))
    const recovering = engine.refine(makeFrame(66, []))
    expect(recovering.trackingState).toBe('RECOVERING')
    expect(recovering.landmarks[25].source).toBe('TEMPORAL_PREDICTED')
    expect(recovering.analysisLandmarks[25].source).toBe('UNAVAILABLE')
    expect(recovering.analysisLandmarks[25].analyzable).toBe(false)
  })
})
