import { describe, expect, it } from 'vitest';
import {
  computeVideoViewportTransform,
  displayToAnatomical,
  projectLandmarkToDisplay,
  projectRadiusToDisplay,
} from '../MotionOverlayCanvas';
import {
  computeTorsoBox,
  createVirtualTargetEngine,
  torsoRelativeToFrame,
  type NormalizedPoint2D,
} from '../virtual-target';

function makeLandmarks(torsoScale = 1): NormalizedPoint2D[] {
  const pts: NormalizedPoint2D[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
  const halfTorso = 0.12 * torsoScale;
  const shoulderY = 0.45 - halfTorso;
  const hipY = 0.45 + halfTorso;
  pts[11] = { x: 0.58, y: shoulderY };
  pts[12] = { x: 0.42, y: shoulderY };
  pts[23] = { x: 0.56, y: hipY };
  pts[24] = { x: 0.44, y: hipY };
  pts[15] = { x: 0.6, y: shoulderY + 0.08 };
  pts[16] = { x: 0.4, y: shoulderY + 0.08 };
  return pts;
}

describe('overlay-alignment: mirror + object-cover projection', () => {
  it('computes exact object-cover crop for 16:9 landscape video in 375x812 portrait container', () => {
    const tf = computeVideoViewportTransform({
      containerWidth: 375,
      containerHeight: 812,
      videoWidth: 1280,
      videoHeight: 720,
      mirror: true,
      fit: 'cover',
    });

    expect(tf.scale).toBeCloseTo(812 / 720, 5);
    expect(tf.renderedHeight).toBeCloseTo(812, 5);
    expect(tf.renderedWidth).toBeCloseTo(1280 * (812 / 720), 5);
    expect(tf.offsetX).toBeLessThan(0);
    expect(tf.offsetY).toBeCloseTo(0, 5);

    const center = projectLandmarkToDisplay({ x: 0.5, y: 0.5 }, tf);
    expect(center.x).toBeCloseTo(375 / 2, 5);
    expect(center.y).toBeCloseTo(812 / 2, 5);
    expect(center.visible).toBe(true);
  });

  it('computes exact object-cover crop for 9:16 portrait video in 320x500 container', () => {
    const tf = computeVideoViewportTransform({
      containerWidth: 320,
      containerHeight: 500,
      videoWidth: 720,
      videoHeight: 1280,
      mirror: true,
      fit: 'cover',
    });

    expect(tf.scale).toBeCloseTo(320 / 720, 5);
    expect(tf.renderedWidth).toBeCloseTo(320, 5);
    expect(tf.renderedHeight).toBeCloseTo(1280 * (320 / 720), 5);
    expect(tf.offsetX).toBeCloseTo(0, 5);
    expect(tf.offsetY).toBeLessThan(0);
  });

  it('separates anatomical coordinates from mirrored display coordinates with exact round-trip', () => {
    const tfMirrored = computeVideoViewportTransform({
      containerWidth: 430,
      containerHeight: 800,
      videoWidth: 1280,
      videoHeight: 720,
      mirror: true,
    });
    const tfUnmirrored = computeVideoViewportTransform({
      containerWidth: 430,
      containerHeight: 800,
      videoWidth: 1280,
      videoHeight: 720,
      mirror: false,
    });

    const anatomical = { x: 0.42, y: 0.36 };
    const pMirrored = projectLandmarkToDisplay(anatomical, tfMirrored);
    const pUnmirrored = projectLandmarkToDisplay(anatomical, tfUnmirrored);

    // Mirroring flips X symmetrically around containerWidth / 2 while Y stays identical
    expect(pMirrored.x + pUnmirrored.x).toBeCloseTo(430, 5);
    expect(pMirrored.y).toBeCloseTo(pUnmirrored.y, 5);

    const roundTrip = displayToAnatomical({ x: pMirrored.x, y: pMirrored.y }, tfMirrored);
    expect(roundTrip.x).toBeCloseTo(anatomical.x, 5);
    expect(roundTrip.y).toBeCloseTo(anatomical.y, 5);
  });

  it('projects normalized radius into display pixels without collapsing below minimum tap visibility', () => {
    const tf = computeVideoViewportTransform({
      containerWidth: 320,
      containerHeight: 500,
      videoWidth: 720,
      videoHeight: 1280,
      mirror: true,
    });

    const r = projectRadiusToDisplay(0.08, tf);
    expect(r).toBeCloseTo(0.08 * tf.renderedHeight, 5);
  });
});

describe('VirtualTargetEngine: body-normalized zones, TTL, speed-up, combo, miss limit', () => {
  it('scales target frame positions with student torso box', () => {
    const smallTorso = computeTorsoBox(makeLandmarks(0.75), 9 / 16)!;
    const largeTorso = computeTorsoBox(makeLandmarks(1.4), 9 / 16)!;

    const smallPos = torsoRelativeToFrame({ dx: 0.6, dy: -0.35 }, smallTorso);
    const largePos = torsoRelativeToFrame({ dx: 0.6, dy: -0.35 }, largeTorso);

    // Larger torso places the offset further from center (0.5, 0.45)
    expect(Math.abs(largePos.x - 0.5)).toBeGreaterThan(Math.abs(smallPos.x - 0.5));
    expect(Math.abs(largePos.y - 0.45)).toBeGreaterThan(Math.abs(smallPos.y - 0.45));
  });

  it('handles TTL expiration, inter-cue delay, speed-up, combo, and miss limit', () => {
    const landmarks = makeLandmarks(1);
    const torso = computeTorsoBox(landmarks, 9 / 16)!;
    const engine = createVirtualTargetEngine({
      baseTtlMs: 1000,
      minTtlMs: 500,
      interCueDelayMs: 200,
      speedUpFactor: 0.8,
      missLimit: 2,
      baseScore: 100,
      comboBonusPerStep: 25,
      selectionMode: 'SEQUENTIAL',
      zones: [
        { id: 'z1', position: { dx: 0.5, dy: -0.3 }, radius: 0.3, limb: 'LEFT_HAND' },
        { id: 'z2', position: { dx: -0.5, dy: -0.3 }, radius: 0.3, limb: 'RIGHT_HAND' },
      ],
    });

    // Spawn first cue at t=0
    let state = engine.tick({ timestampMs: 0, landmarks, aspect: 9 / 16 });
    expect(state.activeTarget?.id).toBe('z1');
    expect(state.activeTarget?.progress).toBe(1);

    // Halfway through TTL
    state = engine.tick({ timestampMs: 500, landmarks, aspect: 9 / 16 });
    expect(state.activeTarget?.progress).toBeCloseTo(0.5, 5);

    // Hit z1 at t=600
    const hitPoint = state.activeTarget!.framePosition;
    const hitRes = engine.registerStrike({
      timestampMs: 600,
      limb: 'LEFT_HAND',
      point: hitPoint,
      torso,
      isValidStrike: true,
    });
    expect(hitRes.outcome).toBe('HIT');
    expect(hitRes.state.score).toBe(100);
    expect(hitRes.state.combo).toBe(1);
    expect(hitRes.state.currentTtlMs).toBe(800); // 1000 * 0.8
    expect(hitRes.state.waitingForNextCue).toBe(true);

    // Inter-cue delay: still waiting at t=750, spawns z2 at t=800
    state = engine.tick({ timestampMs: 750, landmarks, aspect: 9 / 16 });
    expect(state.activeTarget).toBeNull();
    state = engine.tick({ timestampMs: 800, landmarks, aspect: 9 / 16 });
    expect(state.activeTarget?.id).toBe('z2');
    expect(state.activeTarget?.ttlMs).toBe(800);

    // Let z2 expire at t=1600 -> miss 1, combo resets
    state = engine.tick({ timestampMs: 1600, landmarks, aspect: 9 / 16 });
    expect(state.misses).toBe(1);
    expect(state.combo).toBe(0);
    expect(state.gameOver).toBe(false);

    // Spawn next at t=1800 and let it expire at t=2600 -> miss 2 -> gameOver
    state = engine.tick({ timestampMs: 1800, landmarks, aspect: 9 / 16 });
    expect(state.activeTarget).not.toBeNull();
    state = engine.tick({ timestampMs: 2600, landmarks, aspect: 9 / 16 });
    expect(state.misses).toBe(2);
    expect(state.gameOver).toBe(true);
  });
});
