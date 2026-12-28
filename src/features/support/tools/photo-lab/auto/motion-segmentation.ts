import { createOneEuroFilter3D } from '@/features/motion-core/one-euro-filter';
import { clamp01, jointAngle, median } from '../../poomsae/core/geometry';
import type { Vec3 } from '../../poomsae/core/types';
import type {
  ExtractedPoseFrame,
  MotionGroupFrameMetrics,
  MotionSegmentationResult,
  MotionSpan,
  PosePoint3D,
} from './types';

// MediaPipe Pose landmark indices (anatomical — independent of screen mirroring/facing)
const LM = {
  SH_L: 11,
  SH_R: 12,
  EL_L: 13,
  EL_R: 14,
  WR_L: 15,
  WR_R: 16,
  HP_L: 23,
  HP_R: 24,
  KN_L: 25,
  KN_R: 26,
  AN_L: 27,
  AN_R: 28,
  HE_L: 29,
  HE_R: 30,
  TO_L: 31,
  TO_R: 32,
} as const;

const MIN_VISIBILITY = 0.45;
const MAX_GAP_FRAMES = 6;

interface Point3D {
  x: number;
  y: number;
  z: number;
  vis: number;
  valid: boolean;
}

function getWorldOrNorm(pt: PosePoint3D | undefined): Point3D {
  if (!pt) return { x: 0, y: 0, z: 0, vis: 0, valid: false };
  const vis = pt.visibility ?? 0;
  if (
    pt.worldX !== null &&
    pt.worldY !== null &&
    pt.worldZ !== null &&
    Number.isFinite(pt.worldX) &&
    Number.isFinite(pt.worldY) &&
    Number.isFinite(pt.worldZ)
  ) {
    return { x: pt.worldX, y: pt.worldY, z: pt.worldZ, vis, valid: vis >= MIN_VISIBILITY };
  }
  if (pt.x !== null && pt.y !== null && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
    return { x: pt.x, y: pt.y, z: pt.z ?? 0, vis, valid: vis >= MIN_VISIBILITY };
  }
  return { x: 0, y: 0, z: 0, vis, valid: false };
}

function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function wrapAngleRad(rad: number): number {
  return Math.atan2(Math.sin(rad), Math.cos(rad));
}

function medianAndMad(values: readonly number[]): { med: number; mad: number } {
  const finite = values.filter((v) => Number.isFinite(v) && v >= 0);
  if (finite.length === 0) return { med: 0, mad: 0 };
  const med = median([...finite]);
  const devs = finite.map((v) => Math.abs(v - med));
  return { med, mad: median(devs) };
}

/**
 * Computes adaptive hysteresis thresholds from signal distribution using Median + MAD.
 * Always enforces safe floors so stationary videos don't trigger false motion.
 */
export function computeAdaptiveThresholds(
  energy: readonly number[],
  minHighFloor: number,
  minLowFloor: number,
  highK = 2.2,
  lowK = 0.7,
): { high: number; low: number } {
  const { med, mad } = medianAndMad(energy);
  const robustSigma = Math.max(mad * 1.4826, med * 0.15, 0.05);
  const high = Math.max(minHighFloor, med + highK * robustSigma);
  const low = Math.max(minLowFloor, Math.min(high * 0.45, med + lowK * robustSigma));
  return { high, low };
}

function fillShortOcclusionGaps(series: Point3D[]): Point3D[] {
  const out = series.map((p) => ({ ...p }));
  let i = 0;
  while (i < out.length) {
    if (out[i].valid) {
      i++;
      continue;
    }
    const gapStart = i;
    while (i < out.length && !out[i].valid) i++;
    const gapEnd = i - 1;
    const gapLen = gapEnd - gapStart + 1;
    if (gapLen <= MAX_GAP_FRAMES && gapStart > 0 && i < out.length) {
      const a = out[gapStart - 1];
      const b = out[i];
      for (let k = gapStart; k <= gapEnd; k++) {
        const u = (k - gapStart + 1) / (gapLen + 1);
        out[k] = {
          x: a.x + (b.x - a.x) * u,
          y: a.y + (b.y - a.y) * u,
          z: a.z + (b.z - a.z) * u,
          vis: Math.min(a.vis, b.vis),
          valid: true,
        };
      }
    }
  }
  return out;
}

function smoothLandmarkSeriesOneEuro(
  series: readonly Point3D[],
  timestampsMs: readonly number[],
): Vec3[] {
  const filter = createOneEuroFilter3D({ minCutoff: 1.5, beta: 0.4, dCutoff: 1.0 });
  const out: Vec3[] = new Array(series.length);
  let lastValid: Vec3 = { x: 0, y: 0, z: 0 };
  let initialized = false;

  for (let i = 0; i < series.length; i++) {
    const pt = series[i];
    const dtMs = i > 0 ? Math.max(1, timestampsMs[i] - timestampsMs[i - 1]) : 33;
    if (!pt.valid) {
      out[i] = initialized ? { ...lastValid } : { x: 0, y: 0, z: 0 };
      continue;
    }
    const f = filter.filter(pt.x, pt.y, pt.z, dtMs);
    initialized = true;
    lastValid = f;
    out[i] = f;
  }
  return out;
}

function movingAverage(values: readonly number[], radius: number): number[] {
  if (radius <= 0 || values.length === 0) return [...values];
  const out = new Array<number>(values.length);
  for (let i = 0; i < values.length; i++) {
    let sum = 0;
    let count = 0;
    for (let k = Math.max(0, i - radius); k <= Math.min(values.length - 1, i + radius); k++) {
      sum += values[k];
      count++;
    }
    out[i] = count > 0 ? sum / count : 0;
  }
  return out;
}

function detectChangePoints(energy: readonly number[], windowRadius = 4, minShift = 0.55): number[] {
  const n = energy.length;
  if (n < windowRadius * 2 + 2) return [];
  const scores = new Array<number>(n).fill(0);

  for (let i = windowRadius; i < n - windowRadius; i++) {
    let leftSum = 0;
    let rightSum = 0;
    for (let k = i - windowRadius; k < i; k++) leftSum += energy[k];
    for (let k = i; k < i + windowRadius; k++) rightSum += energy[k];
    scores[i] = Math.abs(rightSum / windowRadius - leftSum / windowRadius);
  }

  const changePoints: number[] = [];
  for (let i = windowRadius; i < n - windowRadius; i++) {
    if (scores[i] < minShift) continue;
    let isPeak = true;
    for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) {
      if (scores[k] > scores[i] || (scores[k] === scores[i] && k < i)) {
        isPeak = false;
        break;
      }
    }
    if (isPeak) changePoints.push(i);
  }
  return changePoints;
}

/**
 * Hysteresis + peak-valley segmentation.
 * Separates consecutive techniques even with identical labels by splitting at significant valleys.
 * Peak frame is NOT treated as completion/END: END walks forward until velocity settles under lowThreshold.
 */
function extractMotionSpans(params: {
  group: 'upper' | 'lower' | 'root';
  energy: readonly number[];
  velocity: readonly number[];
  leftVelocity?: readonly number[];
  rightVelocity?: readonly number[];
  occludedMask: readonly boolean[];
  timestampsMs: readonly number[];
  highThreshold: number;
  lowThreshold: number;
  minDurationMs: number;
  valleyRatio?: number;
  idPrefix: string;
}): MotionSpan[] {
  const {
    group,
    energy,
    velocity,
    leftVelocity,
    rightVelocity,
    occludedMask,
    timestampsMs,
    highThreshold,
    lowThreshold,
    minDurationMs,
    valleyRatio = 0.58,
    idPrefix,
  } = params;
  const n = energy.length;
  if (n < 3) return [];

  // 1. Detect candidate peaks above highThreshold
  const peaks: number[] = [];
  for (let i = 1; i < n - 1; i++) {
    if (energy[i] < highThreshold) continue;
    if (energy[i] >= energy[i - 1] && energy[i] > energy[i + 1]) {
      peaks.push(i);
    }
  }

  // Edge case: plateau or peak at last frame
  if (peaks.length === 0) {
    let maxIdx = 0;
    for (let i = 1; i < n; i++) if (energy[i] > energy[maxIdx]) maxIdx = i;
    if (energy[maxIdx] >= highThreshold) peaks.push(maxIdx);
  }

  if (peaks.length === 0) return [];

  const lowestBetween = (a: number, b: number) => {
    let idx = a;
    for (let i = a + 1; i <= b; i++) if (energy[i] < energy[idx]) idx = i;
    return idx;
  };

  // 2. Group peaks that are NOT separated by a deep enough valley
  const groups: { firstPeak: number; lastPeak: number; topPeak: number }[] = [];
  for (const p of peaks) {
    const prev = groups[groups.length - 1];
    if (prev) {
      const vIdx = lowestBetween(prev.topPeak, p);
      const minPeak = Math.min(energy[prev.topPeak], energy[p]);
      const valleyTimeGapMs = timestampsMs[p] - timestampsMs[prev.lastPeak];
      if (energy[vIdx] >= valleyRatio * minPeak && valleyTimeGapMs < 600) {
        if (energy[p] > energy[prev.topPeak]) prev.topPeak = p;
        prev.lastPeak = p;
        continue;
      }
    }
    groups.push({ firstPeak: p, lastPeak: p, topPeak: p });
  }

  // 3. Build START / COMPLETION / END spans per peak group using hysteresis
  const spans: MotionSpan[] = [];
  for (let gi = 0; gi < groups.length; gi++) {
    const grp = groups[gi];
    const leftBound = gi > 0 ? lowestBetween(groups[gi - 1].lastPeak, grp.firstPeak) : 0;
    const rightBound = gi < groups.length - 1 ? lowestBetween(grp.lastPeak, groups[gi + 1].firstPeak) : n - 1;

    // Walk backward from firstPeak to find onset (START)
    let startFrame = grp.firstPeak;
    while (startFrame > leftBound && energy[startFrame] > lowThreshold) {
      startFrame--;
    }

    // Walk forward from lastPeak to find settle (COMPLETION / END) — never equate peak with END!
    let completionFrame = Math.min(rightBound, grp.lastPeak + 1);
    while (completionFrame < rightBound && energy[completionFrame] > lowThreshold) {
      completionFrame++;
    }
    const endFrame = completionFrame;

    const durMs = timestampsMs[endFrame] - timestampsMs[startFrame];
    if (durMs < minDurationMs) continue;

    let occludedCount = 0;
    let peakVel = 0;
    let leftPeak = 0;
    let rightPeak = 0;
    for (let k = startFrame; k <= endFrame; k++) {
      if (occludedMask[k]) occludedCount++;
      if (velocity[k] > peakVel) peakVel = velocity[k];
      if (leftVelocity && leftVelocity[k] > leftPeak) leftPeak = leftVelocity[k];
      if (rightVelocity && rightVelocity[k] > rightPeak) rightPeak = rightVelocity[k];
    }

    const totalFrames = Math.max(1, endFrame - startFrame + 1);
    const occludedRatio = occludedCount / totalFrames;

    // Anatomical side strictly from left/right landmark velocity magnitude
    let side: MotionSpan['side'] = 'NONE';
    if (leftVelocity && rightVelocity) {
      const sum = leftPeak + rightPeak;
      if (sum < 0.05) {
        side = 'NONE';
      } else if (Math.abs(leftPeak - rightPeak) / sum < 0.22) {
        side = 'BOTH';
      } else {
        side = leftPeak > rightPeak ? 'LEFT' : 'RIGHT';
      }
    }

    const peakEnergy = energy[grp.topPeak];
    const snr = clamp01((peakEnergy - lowThreshold) / Math.max(0.25, highThreshold * 1.8));
    const confidence = clamp01(snr * (1 - occludedRatio * 0.65));

    spans.push({
      id: `${idPrefix}_${gi + 1}`,
      group,
      side,
      startFrame,
      peakFrame: grp.topPeak,
      completionFrame,
      endFrame,
      peakVelocity: peakVel,
      peakEnergy,
      confidence,
      occludedRatio,
    });
  }

  return spans;
}

/**
 * Motion Segmentation Engine:
 * - Uses ACTUAL frame timestamps (variable-FPS safe).
 * - Smooths landmarks with One Euro Filter after short occlusion gap interpolation.
 * - Analyzes 3 independent body groups: Upper body, Lower body, Body/root.
 * - Computes linear velocity, angular velocity, motion energy, adaptive hysteresis thresholds,
 *   peak/valley separation, change point detection, and motion stability.
 */
export function segmentMotionFrames(frames: readonly ExtractedPoseFrame[]): MotionSegmentationResult {
  const n = frames.length;
  if (n === 0) {
    return {
      frameCount: 0,
      durationMs: 0,
      estimatedFps: 30,
      metrics: [],
      upperSpans: [],
      lowerSpans: [],
      rootSpans: [],
      changePointFrames: [],
      thresholds: { upperHigh: 0.6, upperLow: 0.2, lowerHigh: 0.5, lowerLow: 0.18, rootHigh: 0.35, rootLow: 0.12 },
      missingLandmarkRatio: 1,
    };
  }

  const timestampsMs = frames.map((f) => f.timestampMs);
  const dtsSec: number[] = [];
  for (let i = 1; i < n; i++) {
    const d = (timestampsMs[i] - timestampsMs[i - 1]) / 1000;
    if (d > 0.001) dtsSec.push(d);
  }
  const medDtSec = dtsSec.length > 0 ? median(dtsSec) : 1 / 30;
  const estimatedFps = Math.round((1 / medDtSec) * 100) / 100;
  const durationMs = Math.max(0, timestampsMs[n - 1] - timestampsMs[0]);

  // Extract raw per-landmark series & track missing ratio
  let missingCount = 0;
  let totalLandmarkSlots = 0;
  const rawSeries: Record<number, Point3D[]> = {};
  const trackedIds = Object.values(LM);
  for (const id of trackedIds) {
    rawSeries[id] = new Array<Point3D>(n);
  }

  for (let i = 0; i < n; i++) {
    const f = frames[i];
    for (const id of trackedIds) {
      totalLandmarkSlots++;
      const p = getWorldOrNorm(f.landmarks[id]);
      if (!p.valid || !f.poseDetected) missingCount++;
      rawSeries[id][i] = p;
    }
  }
  const missingLandmarkRatio = totalLandmarkSlots > 0 ? missingCount / totalLandmarkSlots : 1;

  // Fill brief occlusion gaps & smooth with One Euro Filter (variable-FPS aware)
  const occludedUpper = new Array<boolean>(n).fill(false);
  const occludedLower = new Array<boolean>(n).fill(false);
  const occludedRoot = new Array<boolean>(n).fill(false);

  const upperIds = [LM.SH_L, LM.SH_R, LM.EL_L, LM.EL_R, LM.WR_L, LM.WR_R];
  const lowerIds = [LM.HP_L, LM.HP_R, LM.KN_L, LM.KN_R, LM.AN_L, LM.AN_R];
  const rootIds = [LM.SH_L, LM.SH_R, LM.HP_L, LM.HP_R];

  for (let i = 0; i < n; i++) {
    occludedUpper[i] = !frames[i].poseDetected || upperIds.some((id) => !rawSeries[id][i].valid);
    occludedLower[i] = !frames[i].poseDetected || lowerIds.some((id) => !rawSeries[id][i].valid);
    occludedRoot[i] = !frames[i].poseDetected || rootIds.some((id) => !rawSeries[id][i].valid);
  }

  const smoothed: Record<number, Vec3[]> = {};
  for (const id of trackedIds) {
    const filled = fillShortOcclusionGaps(rawSeries[id]);
    smoothed[id] = smoothLandmarkSeriesOneEuro(filled, timestampsMs);
  }

  // Pelvis midpoint & heading per frame
  const pelvis: Vec3[] = new Array(n);
  const headingRad: number[] = new Array(n);
  const elbowAngleL: number[] = new Array(n);
  const elbowAngleR: number[] = new Array(n);
  const kneeAngleL: number[] = new Array(n);
  const kneeAngleR: number[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const hl = smoothed[LM.HP_L][i];
    const hr = smoothed[LM.HP_R][i];
    pelvis[i] = { x: (hl.x + hr.x) * 0.5, y: (hl.y + hr.y) * 0.5, z: (hl.z + hr.z) * 0.5 };
    const dx = hl.x - hr.x;
    const dz = hl.z - hr.z;
    headingRad[i] = Math.atan2(-dz, dx);

    elbowAngleL[i] = jointAngle(smoothed[LM.SH_L][i], smoothed[LM.EL_L][i], smoothed[LM.WR_L][i]);
    elbowAngleR[i] = jointAngle(smoothed[LM.SH_R][i], smoothed[LM.EL_R][i], smoothed[LM.WR_R][i]);
    kneeAngleL[i] = jointAngle(smoothed[LM.HP_L][i], smoothed[LM.KN_L][i], smoothed[LM.AN_L][i]);
    kneeAngleR[i] = jointAngle(smoothed[LM.HP_R][i], smoothed[LM.KN_R][i], smoothed[LM.AN_R][i]);
  }

  // Per-frame velocities using actual timestamps (central difference)
  const wristVelL = new Array<number>(n).fill(0);
  const wristVelR = new Array<number>(n).fill(0);
  const ankleVelL = new Array<number>(n).fill(0);
  const ankleVelR = new Array<number>(n).fill(0);
  const upperVel = new Array<number>(n).fill(0);
  const lowerVel = new Array<number>(n).fill(0);
  const rootVel = new Array<number>(n).fill(0);
  const upperAngVel = new Array<number>(n).fill(0);
  const lowerAngVel = new Array<number>(n).fill(0);
  const rootHeadVel = new Array<number>(n).fill(0);

  const relSpeed = (id: number, a: number, b: number, dtSec: number) =>
    dist3(sub3(smoothed[id][b], pelvis[b]), sub3(smoothed[id][a], pelvis[a])) / dtSec;

  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    const dtSec = Math.max(0.001, (timestampsMs[b] - timestampsMs[a]) / 1000);

    const wL = relSpeed(LM.WR_L, a, b, dtSec);
    const wR = relSpeed(LM.WR_R, a, b, dtSec);
    const eL = relSpeed(LM.EL_L, a, b, dtSec);
    const eR = relSpeed(LM.EL_R, a, b, dtSec);
    wristVelL[i] = wL;
    wristVelR[i] = wR;
    upperVel[i] = Math.max(wL, wR, 0.55 * Math.max(eL, eR));

    const aL = relSpeed(LM.AN_L, a, b, dtSec);
    const aR = relSpeed(LM.AN_R, a, b, dtSec);
    const kL = relSpeed(LM.KN_L, a, b, dtSec);
    const kR = relSpeed(LM.KN_R, a, b, dtSec);
    ankleVelL[i] = aL;
    ankleVelR[i] = aR;
    lowerVel[i] = Math.max(aL, aR, 0.5 * Math.max(kL, kR));

    rootVel[i] = dist3(pelvis[b], pelvis[a]) / dtSec;

    upperAngVel[i] = Math.max(
      Math.abs(elbowAngleL[b] - elbowAngleL[a]) / dtSec,
      Math.abs(elbowAngleR[b] - elbowAngleR[a]) / dtSec,
    );
    lowerAngVel[i] = Math.max(
      Math.abs(kneeAngleL[b] - kneeAngleL[a]) / dtSec,
      Math.abs(kneeAngleR[b] - kneeAngleR[a]) / dtSec,
    );
    rootHeadVel[i] = (Math.abs(wrapAngleRad(headingRad[b] - headingRad[a])) * 180) / Math.PI / dtSec;
  }

  // Smooth velocities & build normalized motion energy per independent body group
  const smoothRad = Math.max(1, Math.min(3, Math.round(estimatedFps * 0.05)));
  const uVelS = movingAverage(upperVel, smoothRad);
  const lVelS = movingAverage(lowerVel, smoothRad);
  const rVelS = movingAverage(rootVel, smoothRad);
  const uAngS = movingAverage(upperAngVel, smoothRad);
  const lAngS = movingAverage(lowerAngVel, smoothRad);
  const rHeadS = movingAverage(rootHeadVel, smoothRad);

  const upperEnergy = uVelS.map((v, i) => 0.72 * v + 0.28 * (uAngS[i] / 180));
  const lowerEnergy = lVelS.map((v, i) => 0.75 * v + 0.25 * (lAngS[i] / 180));
  const rootEnergy = rVelS.map((v, i) => 0.65 * v + 0.35 * (rHeadS[i] / 90));

  const uTh = computeAdaptiveThresholds(upperEnergy, 0.65, 0.22, 2.0, 0.65);
  const lTh = computeAdaptiveThresholds(lowerEnergy, 0.55, 0.2, 2.0, 0.65);
  const rTh = computeAdaptiveThresholds(rootEnergy, 0.35, 0.14, 2.2, 0.7);

  // Hysteresis active flags per group
  const computeHysteresisMask = (sig: readonly number[], high: number, low: number): boolean[] => {
    const mask = new Array<boolean>(sig.length).fill(false);
    let active = false;
    for (let i = 0; i < sig.length; i++) {
      if (!active && sig[i] >= high) active = true;
      else if (active && sig[i] <= low) active = false;
      mask[i] = active;
    }
    return mask;
  };

  const upperActive = computeHysteresisMask(upperEnergy, uTh.high, uTh.low);
  const lowerActive = computeHysteresisMask(lowerEnergy, lTh.high, lTh.low);
  const rootActive = computeHysteresisMask(rootEnergy, rTh.high, rTh.low);

  // Change points across combined weighted energy (for stance transitions / rhythm shifts)
  const combinedEnergy = upperEnergy.map((u, i) => 0.35 * u + 0.4 * lowerEnergy[i] + 0.25 * rootEnergy[i]);
  const changePointFrames = detectChangePoints(combinedEnergy, Math.max(3, Math.round(estimatedFps * 0.15)), 0.45);
  const changePointSet = new Set(changePointFrames);

  const metrics: MotionGroupFrameMetrics[] = new Array(n);
  for (let i = 0; i < n; i++) {
    metrics[i] = {
      frameIndex: frames[i].frameIndex,
      timestampMs: frames[i].timestampMs,
      upperVelocity: uVelS[i],
      lowerVelocity: lVelS[i],
      rootVelocity: rVelS[i],
      upperAngularVelocity: uAngS[i],
      lowerAngularVelocity: lAngS[i],
      rootHeadingVelocity: rHeadS[i],
      upperEnergy: upperEnergy[i],
      lowerEnergy: lowerEnergy[i],
      rootEnergy: rootEnergy[i],
      upperActive: upperActive[i],
      lowerActive: lowerActive[i],
      rootActive: rootActive[i],
      upperStable: !upperActive[i] && upperEnergy[i] <= uTh.low * 1.15,
      lowerStable: !lowerActive[i] && lowerEnergy[i] <= lTh.low * 1.15,
      rootStable: !rootActive[i] && rootEnergy[i] <= rTh.low * 1.15,
      occludedUpper: occludedUpper[i],
      occludedLower: occludedLower[i],
      occludedRoot: occludedRoot[i],
      isChangePoint: changePointSet.has(i),
    };
  }

  const upperSpans = extractMotionSpans({
    group: 'upper',
    energy: upperEnergy,
    velocity: uVelS,
    leftVelocity: wristVelL,
    rightVelocity: wristVelR,
    occludedMask: occludedUpper,
    timestampsMs,
    highThreshold: uTh.high,
    lowThreshold: uTh.low,
    minDurationMs: 120,
    valleyRatio: 0.6,
    idPrefix: 'UP',
  });

  const lowerSpans = extractMotionSpans({
    group: 'lower',
    energy: lowerEnergy,
    velocity: lVelS,
    leftVelocity: ankleVelL,
    rightVelocity: ankleVelR,
    occludedMask: occludedLower,
    timestampsMs,
    highThreshold: lTh.high,
    lowThreshold: lTh.low,
    minDurationMs: 150,
    valleyRatio: 0.6,
    idPrefix: 'LW',
  });

  const rootSpans = extractMotionSpans({
    group: 'root',
    energy: rootEnergy,
    velocity: rVelS,
    occludedMask: occludedRoot,
    timestampsMs,
    highThreshold: rTh.high,
    lowThreshold: rTh.low,
    minDurationMs: 180,
    valleyRatio: 0.55,
    idPrefix: 'RT',
  });

  return {
    frameCount: n,
    durationMs,
    estimatedFps,
    metrics,
    upperSpans,
    lowerSpans,
    rootSpans,
    changePointFrames,
    thresholds: {
      upperHigh: uTh.high,
      upperLow: uTh.low,
      lowerHigh: lTh.high,
      lowerLow: lTh.low,
      rootHigh: rTh.high,
      rootLow: rTh.low,
    },
    missingLandmarkRatio,
  };
}
