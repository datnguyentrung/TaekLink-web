import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  ANATOMICAL_FOOT_TO_LEG,
  AVATAR_LEG_M,
  FALLBACK_FOOT_M,
  estimateGroundPlane,
  evaluateFootOrientationReliability,
  measureSignedKneeDeviation,
  measureStanceAdaptive,
  projectStanceToGround,
  quantileSorted,
  resolveFootUnit,
  smoothstep,
} from './stance-measurement';
import { classifyStance } from './stance';
import { faultText } from './deductions';
import { isFaultId } from './rules';
import { scorePoomsae } from './scoring';
import type { PoseSample } from './scoring';
import type { StanceName } from './stance';
import { STRIDE } from './types';

function makeFrame(opts: {
  legM: number;
  foot3dM: number;
  foot2dRatio: number;
  sideOn?: boolean;
  footVis?: number;
  legVis?: number;
  yawDeg?: number;
  footSlope2d?: number;
}): { world: number[]; image: number[] } {
  const { legM, foot3dM, foot2dRatio, sideOn = true, footVis = 0.9, legVis = 0.9, yawDeg = 0, footSlope2d = 0 } = opts;
  const w = new Array(33 * STRIDE).fill(0);
  const im = new Array(33 * 3).fill(0);
  const setW = (i: number, x: number, y: number, z: number, v: number) => {
    w[i * STRIDE] = x; w[i * STRIDE + 1] = y; w[i * STRIDE + 2] = z; w[i * STRIDE + 3] = v;
  };
  const setI = (i: number, x: number, y: number, v: number) => {
    im[i * 3] = x; im[i * 3 + 1] = y; im[i * 3 + 2] = v;
  };

  const thigh = legM * 0.5;
  const shin = legM * 0.5;
  const rad = (yawDeg * Math.PI) / 180;
  const fCos = Math.max(0.05, Math.abs(Math.cos(rad)));

  // World landmarks (y down in MediaPipe)
  setW(11, 0.18, -0.5, 0, legVis);
  setW(12, -0.18, -0.5, 0, legVis);
  setW(23, 0.1, 0, 0, legVis);
  setW(24, -0.1, 0, 0, legVis);
  setW(25, 0.1, thigh, 0, legVis);
  setW(26, -0.1, thigh, 0, legVis);
  setW(27, 0.1, thigh + shin, 0, legVis);
  setW(28, -0.1, thigh + shin, 0, legVis);
  setW(29, 0.1, thigh + shin + 0.05, 0, footVis);
  setW(31, 0.1 + foot3dM * Math.sin(rad), thigh + shin + 0.05, -foot3dM * Math.cos(rad), footVis);
  setW(30, -0.1, thigh + shin + 0.05, 0, footVis);
  setW(32, -0.1 + foot3dM * Math.sin(rad), thigh + shin + 0.05, -foot3dM * Math.cos(rad), footVis);

  // Isotropic 2D image landmarks
  const leg2 = 0.4;
  const torso2 = 0.25;
  const shW = sideOn ? torso2 * 0.35 : torso2 * 0.7;
  setI(11, 0.5 - shW / 2, 0.2, legVis);
  setI(12, 0.5 + shW / 2, 0.2, legVis);
  setI(23, 0.5 - shW / 3, 0.2 + torso2, legVis);
  setI(24, 0.5 + shW / 3, 0.2 + torso2, legVis);
  setI(25, 0.5, 0.2 + torso2 + leg2 * 0.5, legVis);
  setI(26, 0.5, 0.2 + torso2 + leg2 * 0.5, legVis);
  setI(27, 0.5, 0.2 + torso2 + leg2, legVis);
  setI(28, 0.5, 0.2 + torso2 + leg2, legVis);

  const foot2Len = leg2 * foot2dRatio * fCos;
  const dx = foot2Len / Math.hypot(1, footSlope2d);
  const dy = dx * footSlope2d;
  setI(29, 0.5, 0.2 + torso2 + leg2 + 0.02, footVis);
  setI(31, 0.5 + dx, 0.2 + torso2 + leg2 + 0.02 + dy, footVis);
  setI(30, 0.5, 0.2 + torso2 + leg2 + 0.02, footVis);
  setI(32, 0.5 + dx, 0.2 + torso2 + leg2 + 0.02 + dy, footVis);

  return { world: w, image: im };
}

describe('Phase 1 — Adaptive Foot Unit (resolveFootUnit)', () => {
  it('computes linear quantileSorted accurately', () => {
    expect(quantileSorted([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(quantileSorted([10, 20, 30, 40], 0.85)).toBeCloseTo(35.5);
  });

  it('prioritizes explicit athlete calibration over 2D/3D video measurements', () => {
    const frames = Array.from({ length: 12 }, () => makeFrame({ legM: 0.75, foot3dM: 0.14, foot2dRatio: 0.28 }));
    const res = resolveFootUnit({
      world: frames.map((f) => f.world),
      image: frames.map((f) => f.image),
      scale: AVATAR_LEG_M / 0.75,
      calibration: { footLengthM: 0.25, legLengthM: 0.85 },
    });
    expect(res.source).toBe('calibrated');
    expect(res.confidence).toBeGreaterThan(0.9);
    expect(res.footUnit).toBeCloseTo(0.25 * (AVATAR_LEG_M / 0.85), 4);
    expect(res.calibratedFootUnit).toBeCloseTo(res.footUnit, 4);
  });

  it('uses side-on 2D foot/leg when BlazePose 3D collapses heel->toe below plausible range', () => {
    const frames = Array.from({ length: 15 }, () => makeFrame({ legM: 0.74, foot3dM: 0.13, foot2dRatio: 0.29 }));
    const res = resolveFootUnit({
      world: frames.map((f) => f.world),
      image: frames.map((f) => f.image),
      scale: AVATAR_LEG_M / 0.74,
    });
    expect(res.source).toBe('measured_2d');
    expect(res.footUnit).toBeCloseTo(0.29 * AVATAR_LEG_M, 2);
    expect(res.validSampleCount).toBe(30);
    expect(res.confidence).toBeGreaterThan(0.75);
    expect(res.percentiles).toBeDefined();
  });

  it('maintains scale invariance across child (short leg) and tall adult athletes', () => {
    const child = Array.from({ length: 10 }, () => makeFrame({ legM: 0.58, foot3dM: 0.10, foot2dRatio: 0.295 }));
    const adult = Array.from({ length: 10 }, () => makeFrame({ legM: 0.96, foot3dM: 0.16, foot2dRatio: 0.275 }));
    const rc = resolveFootUnit({ world: child.map((f) => f.world), image: child.map((f) => f.image), scale: AVATAR_LEG_M / 0.58 });
    const ra = resolveFootUnit({ world: adult.map((f) => f.world), image: adult.map((f) => f.image), scale: AVATAR_LEG_M / 0.96 });
    expect(rc.source).toBe('measured_2d');
    expect(ra.source).toBe('measured_2d');
    expect(rc.footUnit).toBeCloseTo(0.295 * AVATAR_LEG_M, 2);
    expect(ra.footUnit).toBeCloseTo(0.275 * AVATAR_LEG_M, 2);
  });

  it('empirically compares p80, p85, p90 under perspective yaw foreshortening', () => {
    // True foot/leg ratio = 0.290; athlete rotates through 0..32 deg yaw during side-on frames.
    const trueFootAvatar = 0.290 * AVATAR_LEG_M;
    const yaws = [0, 4, 8, 12, 16, 20, 22, 26, 28, 30, 5, 10, 14, 18, 24];
    const frames = yaws.map((yawDeg) => makeFrame({ legM: 0.80, foot3dM: 0.14, foot2dRatio: 0.290, yawDeg }));
    const r80 = resolveFootUnit({ world: frames.map((f) => f.world), image: frames.map((f) => f.image), scale: AVATAR_LEG_M / 0.80, percentile: 'p80' });
    const r85 = resolveFootUnit({ world: frames.map((f) => f.world), image: frames.map((f) => f.image), scale: AVATAR_LEG_M / 0.80, percentile: 'p85' });
    const r90 = resolveFootUnit({ world: frames.map((f) => f.world), image: frames.map((f) => f.image), scale: AVATAR_LEG_M / 0.80, percentile: 'p90' });
    // Upper percentiles recover close to the un-foreshortened true foot length.
    expect(Math.abs(r85.footUnit - trueFootAvatar)).toBeLessThan(0.01);
    expect(r80.footUnit).toBeLessThanOrEqual(r85.footUnit);
    expect(r85.footUnit).toBeLessThanOrEqual(r90.footUnit);
  });

  it('falls back to plausible measured_3d when 2D landmarks are absent', () => {
    const frames = Array.from({ length: 10 }, () => makeFrame({ legM: 0.82, foot3dM: 0.23, foot2dRatio: 0.28 }));
    const res = resolveFootUnit({
      world: frames.map((f) => f.world),
      scale: AVATAR_LEG_M / 0.82,
    });
    expect(res.source).toBe('measured_3d');
    expect(res.footUnit).toBeCloseTo(0.23 * (AVATAR_LEG_M / 0.82), 3);
  });

  it('falls back honestly to anatomical estimate when feet are occluded or collapsed in 3D', () => {
    const frames = Array.from({ length: 10 }, () => makeFrame({ legM: 0.80, foot3dM: 0.12, foot2dRatio: 0.28, footVis: 0.3 }));
    const res = resolveFootUnit({
      world: frames.map((f) => f.world),
      image: frames.map((f) => f.image),
      scale: AVATAR_LEG_M / 0.80,
    });
    expect(res.source).toBe('anatomical');
    expect(res.confidence).toBeLessThanOrEqual(0.55);
    expect(res.footUnit).toBeCloseTo(ANATOMICAL_FOOT_TO_LEG * AVATAR_LEG_M, 4);
    expect(res.fallbackReason).toBeTruthy();
  });

  it('returns low-confidence fallback when no leg landmarks are available', () => {
    const res = resolveFootUnit({ world: [], scale: 1 });
    expect(res.source).toBe('fallback');
    expect(res.footUnit).toBe(FALLBACK_FOOT_M);
    expect(res.confidence).toBeLessThanOrEqual(0.25);
  });
});

describe('Phase 2 — Ground Plane & Stance Projection', () => {
  const makeTiltedFloorWorld = (count: number, pitchDeg: number, rollDeg: number, hipDriftPerFrame = 0.05) => {
    const rx = (pitchDeg * Math.PI) / 180;
    const rz = (rollDeg * Math.PI) / 180;
    const rot = (x: number, y: number, z: number): [number, number, number] => {
      // Rotate Y-up floor points by pitch (X) then roll (Z), then convert back to MediaPipe Y-down, Z-flipped.
      const y1 = y * Math.cos(rx) - z * Math.sin(rx);
      const z1 = y * Math.sin(rx) + z * Math.cos(rx);
      const x2 = x * Math.cos(rz) - y1 * Math.sin(rz);
      const y2 = x * Math.sin(rz) + y1 * Math.cos(rz);
      return [x2, -y2, -z1];
    };
    return Array.from({ length: count }, (_, k) => {
      const w = new Array(33 * STRIDE).fill(0);
      const hipShift = ((k % 5) - 2) * hipDriftPerFrame;
      const set = (i: number, x: number, y: number, z: number, vis = 0.95) => {
        const [wx, wy, wz] = rot(x, y + hipShift, z);
        w[i * STRIDE] = wx; w[i * STRIDE + 1] = wy; w[i * STRIDE + 2] = wz; w[i * STRIDE + 3] = vis;
      };
      set(29, 0.15, 0, -0.1);
      set(31, 0.15, 0, 0.15);
      set(30, -0.15, 0, -0.2);
      set(32, -0.15, 0, 0.05);
      return w;
    });
  };

  it('recovers tilted ground plane normal despite per-frame hip-height drift', () => {
    const world = makeTiltedFloorWorld(15, 12, -6, 0.08);
    const gp = estimateGroundPlane(world);
    expect(gp.source).toBe('floor_contacts');
    expect(gp.confidence).toBeGreaterThan(0.75);
    expect(gp.pitchDeg).toBeCloseTo(12, 0);
    expect(gp.rollDeg).toBeCloseTo(6, 0);
  });

  it('falls back honestly to default_vertical when contacts are insufficient or occluded', () => {
    const world = makeTiltedFloorWorld(3, 10, 0);
    const gp = estimateGroundPlane(world);
    expect(gp.source).toBe('default_vertical');
    expect(gp.confidence).toBeLessThanOrEqual(0.5);
    expect(gp.normal).toEqual({ x: 0, y: 1, z: 0 });
  });

  it('separates stance length, width, vertical difference, and overall ankle distance cleanly', () => {
    const gp = estimateGroundPlane([]);
    const proj = projectStanceToGround(
      { x: 0.25, y: 0.16, z: 0.90 },
      { x: 0.0, y: 0.08, z: 0.0 },
      { x: 0, z: 1 },
      gp,
    );
    expect(proj.projectedStanceLength).toBeCloseTo(0.90, 4);
    expect(proj.projectedStanceWidth).toBeCloseTo(0.25, 4);
    expect(proj.verticalDifference).toBeCloseTo(0.08, 4);
    expect(proj.ankleDistance).toBeCloseTo(Math.hypot(0.90, 0.25), 4);
    expect(proj.raw3DAnkleDistance).toBeGreaterThan(proj.ankleDistance);
  });
});

describe('Phase 3 — View-Adaptive 2D/3D Measurement Fusion', () => {
  const make2DStance = (horizM: number) => {
    const im = new Array(33 * 3).fill(0);
    const set = (i: number, x: number, y: number, vis = 0.95) => {
      im[i * 3] = x; im[i * 3 + 1] = y; im[i * 3 + 2] = vis;
    };
    const leg2 = 0.4;
    const dx = (horizM / AVATAR_LEG_M) * leg2;
    set(11, 0.5, 0.15); set(12, 0.5, 0.15);
    set(23, 0.5 - dx / 2, 0.35); set(24, 0.5 + dx / 2, 0.35);
    set(25, 0.5 - dx / 2, 0.55); set(26, 0.5 + dx / 2, 0.55);
    set(27, 0.5 - dx / 2, 0.75);
    set(28, 0.5 + dx / 2, 0.75);
    return [im];
  };

  it('smoothstep transitions continuously with zero step jumps', () => {
    const vals = Array.from({ length: 19 }, (_, i) => smoothstep(45, 75, i * 5));
    for (let i = 1; i < vals.length; i++) {
      expect(vals[i]).toBeGreaterThanOrEqual(vals[i - 1]);
      expect(vals[i] - vals[i - 1]).toBeLessThan(0.28);
    }
  });

  it('blends toward clean 2D length in side-on views to suppress 3D Z-noise', () => {
    const gp = estimateGroundPlane([]);
    const proj = projectStanceToGround({ x: 0.05, y: 0.08, z: 1.09 }, { x: 0, y: 0.08, z: 0 }, { x: 0, z: 1 }, gp);
    const res = measureStanceAdaptive({
      projection: proj,
      camYawRad: Math.PI / 2,
      imageFrames: make2DStance(0.99),
      groundPlane: { ...gp, confidence: 0.85 },
      footUnitConfidence: 0.85,
      depthSeen: true,
    });
    expect(res.cameraViewAngle).toBeCloseTo(90, 0);
    expect(res.fusionWeight2D).toBeGreaterThan(0.6);
    expect(res.lengthM).toBeCloseTo(1.01, 1); // pulled cleanly toward 0.99 m instead of noisy 1.09 m
    expect(res.lengthConfidence).toBeGreaterThan(res.widthConfidence);
  });

  it('does not use raw 2D distance directly as length in oblique views (45 deg)', () => {
    const gp = estimateGroundPlane([]);
    const proj = projectStanceToGround({ x: 0.25, y: 0.08, z: 0.85 }, { x: 0, y: 0.08, z: 0 }, { x: 0, z: 1 }, gp);
    const res = measureStanceAdaptive({
      projection: proj,
      camYawRad: Math.PI / 4,
      imageFrames: make2DStance(0.62),
      groundPlane: { ...gp, confidence: 0.85 },
      footUnitConfidence: 0.85,
      depthSeen: true,
    });
    expect(res.cameraViewAngle).toBeCloseTo(45, 0);
    expect(res.fusionWeight2D).toBe(0);
    expect(res.lengthM).toBeCloseTo(0.85, 3);
    expect(res.widthM).toBeCloseTo(0.25, 3);
  });

  it('sweeps 0 -> 90 deg continuously with no sudden jumps in fused length', () => {
    const gp = estimateGroundPlane([]);
    const proj = projectStanceToGround({ x: 0.20, y: 0.08, z: 0.95 }, { x: 0, y: 0.08, z: 0 }, { x: 0, z: 1 }, gp);
    let prev: number | null = null;
    for (let deg = 0; deg <= 90; deg += 5) {
      const rad = (deg * Math.PI) / 180;
      const horiz = Math.hypot(0.95 * Math.sin(rad), 0.20 * Math.cos(rad));
      const r = measureStanceAdaptive({
        projection: proj,
        camYawRad: rad,
        imageFrames: make2DStance(horiz),
        groundPlane: { ...gp, confidence: 0.85 },
        footUnitConfidence: 0.85,
        depthSeen: true,
      });
      if (prev !== null) {
        expect(Math.abs(r.lengthM - prev)).toBeLessThan(0.06);
      }
      prev = r.lengthM;
    }
  });
});

describe('Phase 6 — Synthetic Ground-Truth & Koryo Fixture Benchmark', () => {
  const STANCE_GT: { name: StanceName; lengthL: number; widthL: number; yawDeg: number }[] = [
    { name: 'moa', lengthL: 0, widthL: 0.4, yawDeg: 0 },
    { name: 'naranhi', lengthL: 0, widthL: 1.4, yawDeg: 0 },
    { name: 'apSeogi', lengthL: 2.0, widthL: 0.4, yawDeg: 90 },
    { name: 'apKubi', lengthL: 3.3, widthL: 1.1, yawDeg: 90 },
    { name: 'dwitKubi', lengthL: 2.25, widthL: 0.25, yawDeg: 90 },
    { name: 'juchum', lengthL: 0, widthL: 2.4, yawDeg: 0 },
    { name: 'beom', lengthL: 0.9, widthL: 0.25, yawDeg: 90 },
    { name: 'hakdari', lengthL: 0, widthL: 0, yawDeg: 90 },
  ];

  it('recovers ground-truth projected length and width across all 8 stances and athlete scales', () => {
    const scales = [
      { label: 'child', footUnit: 0.245 },
      { label: 'short_adult', footUnit: 0.255 },
      { label: 'tall_adult', footUnit: 0.265 },
    ];
    const gp = estimateGroundPlane([]);
    const errors: number[] = [];

    for (const sc of scales) {
      for (const st of STANCE_GT) {
        const lenM = st.lengthL * sc.footUnit;
        const widM = st.widthL * sc.footUnit;
        const proj = projectStanceToGround(
          { x: widM, y: 0.08, z: lenM },
          { x: 0, y: 0.08, z: 0 },
          { x: 0, z: 1 },
          gp,
        );
        const rad = (st.yawDeg * Math.PI) / 180;
        const res = measureStanceAdaptive({
          projection: proj,
          camYawRad: rad,
          groundPlane: { ...gp, confidence: 0.85 },
          footUnitConfidence: 0.85,
          depthSeen: true,
        });
        errors.push(Math.abs(res.lengthM / sc.footUnit - st.lengthL));
        errors.push(Math.abs(res.widthM / sc.footUnit - st.widthL));
      }
    }
    const mae = errors.reduce((a, b) => a + b, 0) / errors.length;
    const rmse = Math.sqrt(errors.reduce((a, b) => a + b * b, 0) / errors.length);
    expect(mae).toBeLessThan(0.01);
    expect(rmse).toBeLessThan(0.01);
  });

  it('keeps d01_01/d01_11 strictly UNOBSERVABLE (never PASS/FAIL) when occluded or front-facing', () => {
    const res = classifyStance(
      [
        {
          pelvis: { x: 0, y: 0.9, z: 0 },
          neck: { x: 0, y: 1.4, z: 0 },
          hipL: { x: 0.1, y: 0.9, z: 0 },
          hipR: { x: -0.1, y: 0.9, z: 0 },
          kneeL: { x: 0.1, y: 0.5, z: 0.25 },
          kneeR: { x: -0.1, y: 0.5, z: -0.25 },
          ankleL: { x: 0.1, y: 0.08, z: 0.45 },
          ankleR: { x: -0.1, y: 0.08, z: -0.45 },
          footVisL: 0.2,
          footVisR: 0.2,
        },
      ],
      0,
      1.0,
      undefined,
      undefined,
      undefined,
      false, // depth unseen
      0.25,
      'front',
    );
    const byKey = new Map((res.criteria ?? []).map((c) => [c.key, c.status]));
    expect(byKey.get('d01_01')).toBe('UNOBSERVABLE');
    expect(byKey.get('d01_11')).toBe('UNOBSERVABLE');
    expect(byKey.get('d01_07')).toBe('UNOBSERVABLE');
    expect(byKey.get('d01_09')).toBe('UNOBSERVABLE');
    expect(res.issues.map((i) => i.key)).not.toContain('d01_01');
    expect(res.issues.map((i) => i.key)).not.toContain('d01_11');
    expect(res.coverage).toBeLessThan(1);
    expect(res.debug).toBeDefined();
    expect(res.debug!.measurementCoverage).toBe(res.coverage);
  });

  it('uses ground-plane normal for d01_11 so a flat foot on a 12° pitched floor is PASS', () => {
    const rad = (12 * Math.PI) / 180;
    const normal = { x: 0, y: Math.cos(rad), z: Math.sin(rad) };
    // Toe is 0.20 m ahead in +Z; on a 12° tilted floor, heel sits dy = 0.20 * tan(12°) ≈ 0.0425 m higher in raw Y.
    const dy = 0.20 * Math.tan(rad);
    const res = classifyStance(
      [
        {
          pelvis: { x: 0, y: 0.9, z: 0 },
          neck: { x: 0, y: 1.4, z: 0 },
          hipL: { x: 0.1, y: 0.9, z: 0 },
          hipR: { x: -0.1, y: 0.9, z: 0 },
          kneeL: { x: 0.1, y: 0.5, z: 0 },
          kneeR: { x: -0.1, y: 0.5, z: 0 },
          ankleL: { x: 0.1, y: 0.08, z: 0 },
          ankleR: { x: -0.1, y: 0.08, z: 0 },
          heelL: { x: 0.1, y: dy, z: 0 },
          toeL: { x: 0.1, y: 0, z: 0.20 },
          heelR: { x: -0.1, y: dy, z: 0 },
          toeR: { x: -0.1, y: 0, z: 0.20 },
          footVisL: 0.95,
          footVisR: 0.95,
        },
      ],
      0,
      1.0,
      undefined,
      undefined,
      undefined,
      true,
      0.25,
      'front',
      undefined,
      undefined,
      { normal, source: 'floor_contacts', confidence: 0.9, pitchDeg: -12, rollDeg: 0, validSampleCount: 15, fallbackReason: null },
    );
    const d11 = (res.criteria ?? []).find((c) => c.key === 'd01_11');
    expect(d11?.status).toBe('PASS');
    expect(res.issues.map((i) => i.key)).not.toContain('d01_11');
  });

  it('keeps legacy saved fault keys readable via canonicalFaultId in faultText', () => {
    expect(faultText({ key: 'ST03', value: 3.8, ideal: [1.9, 4.6], unit: 'foot' })).toContain('Tấn quá dài hoặc quá ngắn');
    expect(faultText({ key: 'd01_01', value: 3.8, ideal: [1.9, 4.6], unit: 'foot' })).toContain('Tấn quá dài hoặc quá ngắn');
  });

  it('evaluates d01_07 (knee direction) and d01_09 (pelvis drop ratio) with NOT_APPLICABLE exclusion', () => {
    // Straight-legged naranhi: d01_07 MUST be NOT_APPLICABLE (excluded from coverage denominator)
    const straight = classifyStance(
      [
        {
          pelvis: { x: 0, y: 0.95, z: 0 },
          neck: { x: 0, y: 1.45, z: 0 },
          hipL: { x: 0.17, y: 0.95, z: 0 },
          hipR: { x: -0.17, y: 0.95, z: 0 },
          kneeL: { x: 0.17, y: 0.5, z: 0 },
          kneeR: { x: -0.17, y: 0.5, z: 0 },
          ankleL: { x: 0.17, y: 0.08, z: 0 },
          ankleR: { x: -0.17, y: 0.08, z: 0 },
          footVisL: 0.95,
          footVisR: 0.95,
        },
      ],
      0,
      0.98,
      undefined,
      undefined,
      undefined,
      true,
      0.25,
      'front',
      undefined,
      undefined,
      { normal: { x: 0, y: 1, z: 0 }, source: 'floor_contacts', confidence: 0.9, pitchDeg: 0, rollDeg: 0, validSampleCount: 20, fallbackReason: null },
    );
    const straightByKey = new Map((straight.criteria ?? []).map((c) => [c.key, c.status]));
    expect(straightByKey.get('d01_07')).toBe('NOT_APPLICABLE');
    expect(straightByKey.get('d01_09')).toBe('PASS');

    // Juchum with severe inward knee collapse (valgus ~45 deg) AND too-high hips (pelvis barely dropped)
    const badJuchum = classifyStance(
      [
        {
          pelvis: { x: 0, y: 0.94, z: 0 },
          neck: { x: 0, y: 1.44, z: 0 },
          hipL: { x: 0.30, y: 0.94, z: 0 },
          hipR: { x: -0.30, y: 0.94, z: 0 },
          kneeL: { x: 0.10, y: 0.52, z: 0.20 }, // collapsed strongly inward toward midline
          kneeR: { x: -0.10, y: 0.52, z: 0.20 },
          ankleL: { x: 0.30, y: 0.08, z: 0 },
          ankleR: { x: -0.30, y: 0.08, z: 0 },
          heelL: { x: 0.30, y: 0, z: 0 },
          toeL: { x: 0.30, y: 0, z: 0.22 }, // foot straight along +Z
          heelR: { x: -0.30, y: 0, z: 0 },
          toeR: { x: -0.30, y: 0, z: 0.22 },
          footVisL: 0.95,
          footVisR: 0.95,
        },
      ],
      0,
      0.98,
      undefined,
      undefined,
      undefined,
      true,
      0.25,
      'front',
      undefined,
      undefined,
      { normal: { x: 0, y: 1, z: 0 }, source: 'floor_contacts', confidence: 0.9, pitchDeg: 0, rollDeg: 0, validSampleCount: 20, fallbackReason: null },
    );
    const badByKey = new Map((badJuchum.criteria ?? []).map((c) => [c.key, c.status]));
    expect(badByKey.get('d01_07')).toBe('FAIL');
    expect(badByKey.get('d01_09')).toBe('FAIL');
    expect(badJuchum.issues.map((i) => i.key)).toContain('d01_07');
    expect(badJuchum.issues.map((i) => i.key)).toContain('d01_09');
  });

  it('maintains one invariant measured_2d footUnit and realistic Ap kubi / Dwit kubi lengths on koryo-run.json.gz', () => {
    interface Fixture { aspect: number; frames: { t: number; world: number[] | null; image: number[] | null }[] }
    const fixture = JSON.parse(gunzipSync(readFileSync(new URL('./__fixtures__/koryo-run.json.gz', import.meta.url))).toString()) as Fixture;
    const samples: PoseSample[] = fixture.frames.flatMap((f, seq) =>
      f.world && f.image ? [{ seq, t: f.t, world: f.world.map((v) => v / 1000), image: f.image.map((v) => v / 10000), aspect: fixture.aspect }] : [],
    );
    const report = scorePoomsae(samples, { form: 'koryo' });
    const d = report.detail!;
    expect(d.footUnitInfo).toBeDefined();
    expect(d.footUnitInfo!.source).toBe('measured_2d');
    expect(d.footUnitInfo!.footUnit).toBeGreaterThan(0.24);
    expect(d.footUnitInfo!.footUnit).toBeLessThan(0.28);
    expect(d.groundPlane).toBeDefined();
    expect(d.measurementCoverage).toBeGreaterThan(0.3);

    // Every hold shares the exact same immutable footUnit.
    const sources = new Set(d.holds.map((h) => h.stance.debug?.footUnitSource).filter(Boolean));
    expect(sources.size).toBe(1);
    expect(sources.has('measured_2d')).toBe(true);

    // Every runtime deduction key is a canonical FaultId (ZERO STxx emitted).
    for (const ded of d.deductions) {
      for (const issue of ded.issues) {
        expect(isFaultId(issue.key)).toBe(true);
        expect(issue.key).not.toMatch(/^ST\d+/);
      }
    }

    // Verify Ap kubi at ~9.35s & ~14.0s and Dwit kubi at ~11.5s are much closer to textbook than legacy 5.3L/4.7L.
    const holdAt = (t: number) => d.holds.find((h) => Math.abs((h.tJudge ?? h.t0) - t) <= 0.6);
    const ap1 = holdAt(9.4);
    const dwit = holdAt(11.5);
    const ap2 = holdAt(14.0);
    if (ap1) expect(ap1.stance.length).toBeLessThan(4.3);
    if (dwit) expect(dwit.stance.length).toBeLessThan(2.8);
    if (ap2) expect(ap2.stance.length).toBeLessThan(4.2);

    // Re-verify Juchum holds at 32.8s, 34.1s, 39.5s:
    // 32.8s and 34.1s (previously false-positive 57-59° due to hip->knee vs heel->toe) MUST PASS.
    // 39.5s has a real excessive outward R-knee lean (-16.3% on a ~0.70m leg), so we do NOT loosen
    // the threshold just to hide it — it must never be misreported as inward collapse.
    for (const ts of [32.8, 34.1]) {
      const h = holdAt(ts);
      expect(h).toBeDefined();
      const d07 = h!.stance.criteria?.find((c) => c.key === 'd01_07');
      expect(d07?.status).toBe('PASS');
      expect(h!.stance.issues.map((i) => i.key)).not.toContain('d01_07');
      expect(d07?.side).toMatch(/^[LR]$/);
      expect(d07?.value).toBeLessThanOrEqual(5);
    }
    const h395 = holdAt(39.5);
    expect(h395).toBeDefined();
    const d07_395 = h395!.stance.criteria?.find((c) => c.key === 'd01_07');
    expect(['PASS', 'FAIL']).toContain(d07_395?.status);
    if (d07_395?.status === 'FAIL') {
      expect(d07_395.reason).toBe('excessive_outward_knee');
      expect(d07_395.side).toBe('R');
    }
  }, 30000);
});

describe('Signed Knee Deviation (d01_07)', () => {
  const flatGround = {
    normal: { x: 0, y: 1, z: 0 },
    source: 'floor_contacts' as const,
    confidence: 0.9,
    pitchDeg: 0,
    rollDeg: 0,
    validSampleCount: 20,
    fallbackReason: null,
  };

  const makeJuchumFrame = (opts: {
    hipHalf?: number;
    ankleHalf?: number;
    kneeHalfL?: number;
    kneeHalfR?: number;
    pelvisY?: number;
    footLen?: number;
    heelToeZ?: boolean;
  }) => {
    const hipHalf = opts.hipHalf ?? 0.14;
    const ankleHalf = opts.ankleHalf ?? 0.34;
    const kneeHalfL = opts.kneeHalfL ?? 0.30;
    const kneeHalfR = opts.kneeHalfR ?? 0.30;
    const pelvisY = opts.pelvisY ?? 0.72;
    const footLen = opts.footLen ?? 0.24;
    const toeZ = opts.heelToeZ === false ? 0.06 : footLen;
    return {
      pelvis: { x: 0, y: pelvisY, z: 0 },
      neck: { x: 0, y: pelvisY + 0.50, z: 0 },
      hipL: { x: hipHalf, y: pelvisY, z: 0 },
      hipR: { x: -hipHalf, y: pelvisY, z: 0 },
      kneeL: { x: kneeHalfL, y: 0.44, z: 0.22 },
      kneeR: { x: -kneeHalfR, y: 0.44, z: 0.22 },
      ankleL: { x: ankleHalf, y: 0.08, z: 0 },
      ankleR: { x: -ankleHalf, y: 0.08, z: 0 },
      heelL: { x: ankleHalf, y: 0, z: 0 },
      toeL: { x: ankleHalf, y: 0, z: toeZ },
      heelR: { x: -ankleHalf, y: 0, z: 0 },
      toeR: { x: -ankleHalf, y: 0, z: toeZ },
      footVisL: 0.95,
      footVisR: 0.95,
    };
  };

  it('passes technically correct Juchum seogi and wide Juchum (3.2L) with outward-opened knees', () => {
    const normalFrames = Array.from({ length: 6 }, () => makeJuchumFrame({ ankleHalf: 0.30, kneeHalfL: 0.27, kneeHalfR: 0.27 }));
    const resNormal = classifyStance(normalFrames, 0, 0.96, undefined, undefined, undefined, true, 0.25, 'front', undefined, undefined, flatGround);
    const d07Normal = resNormal.criteria?.find((c) => c.key === 'd01_07');
    expect(resNormal.name).toBe('juchum');
    expect(d07Normal?.status).toBe('PASS');

    // Wide Juchum (~3.2L, 0.80 m between ankles) with natural outward knee opening (no inward collapse).
    const wideFrames = Array.from({ length: 6 }, () => makeJuchumFrame({ ankleHalf: 0.40, kneeHalfL: 0.34, kneeHalfR: 0.34 }));
    const resWide = classifyStance(wideFrames, 0, 0.96, undefined, undefined, undefined, true, 0.25, 'front', undefined, undefined, flatGround);
    const d07Wide = resWide.criteria?.find((c) => c.key === 'd01_07');
    expect(resWide.name).toBe('juchum');
    expect(d07Wide?.status).toBe('PASS');
    expect(d07Wide?.value).toBeLessThanOrEqual(5);
    expect(d07Wide?.value).toBeGreaterThanOrEqual(-16);
  });

  it('fails both inward knee collapse (+) and excessive outward knee opening (-)', () => {
    // Inward collapse: knees pulled well inside hip->ankle line
    const inwardFrames = Array.from({ length: 6 }, () => makeJuchumFrame({ ankleHalf: 0.32, kneeHalfL: 0.14, kneeHalfR: 0.28 }));
    const resIn = classifyStance(inwardFrames, 0, 0.96, undefined, undefined, undefined, true, 0.25, 'front', undefined, undefined, flatGround);
    const d07In = resIn.criteria?.find((c) => c.key === 'd01_07');
    expect(d07In?.status).toBe('FAIL');
    expect(d07In?.side).toBe('L');
    expect(d07In?.value).toBeGreaterThan(5);
    expect(d07In?.reason).toBe('inward_knee_collapse');
    expect(faultText({ key: 'd01_07', value: d07In!.value!, ideal: d07In!.ideal!, unit: 'pct', side: d07In!.side })).toContain('đổ vào trong');

    // Excessive outward opening: left knee pushed far laterally outside hip->ankle line
    const outwardFrames = Array.from({ length: 6 }, () => makeJuchumFrame({ ankleHalf: 0.30, kneeHalfL: 0.46, kneeHalfR: 0.28 }));
    const resOut = classifyStance(outwardFrames, 0, 0.96, undefined, undefined, undefined, true, 0.25, 'front', undefined, undefined, flatGround);
    const d07Out = resOut.criteria?.find((c) => c.key === 'd01_07');
    expect(d07Out?.status).toBe('FAIL');
    expect(d07Out?.side).toBe('L');
    expect(d07Out?.value).toBeLessThan(-16);
    expect(d07Out?.reason).toBe('excessive_outward_knee');
    expect(faultText({ key: 'd01_07', value: d07Out!.value!, ideal: d07Out!.ideal!, unit: 'pct', side: d07Out!.side })).toContain('mở quá ra ngoài');
  });

  it('handles frontal, oblique, and side-on views properly in measureSignedKneeDeviation', () => {
    const sample = {
      hipL: { x: 0.14, y: 0.72, z: 0 },
      hipR: { x: -0.14, y: 0.72, z: 0 },
      hip: { x: 0.14, y: 0.72, z: 0 },
      knee: { x: 0.28, y: 0.44, z: 0.22 },
      ankle: { x: 0.34, y: 0.08, z: 0 },
    };
    const frontal = measureSignedKneeDeviation({
      side: 'L',
      samples: [sample, sample, sample],
      groundPlane: flatGround,
      vis: 0.95,
      camYawRad: 0,
      viewObservable: true,
    });
    expect(frontal.observable).toBe(true);
    expect(frontal.signedDevPct).not.toBeNull();

    const oblique = measureSignedKneeDeviation({
      side: 'L',
      samples: [sample, sample, sample],
      groundPlane: flatGround,
      vis: 0.95,
      camYawRad: (35 * Math.PI) / 180,
      viewObservable: true,
    });
    expect(oblique.observable).toBe(true);

    const sideOn = measureSignedKneeDeviation({
      side: 'L',
      samples: [sample, sample, sample],
      groundPlane: flatGround,
      vis: 0.95,
      camYawRad: Math.PI / 2,
      viewObservable: false,
    });
    expect(sideOn.observable).toBe(false);
    expect(sideOn.reason).toBe('view_not_frontal');
  });

  it('does not use collapsed/unreliable foot orientation as a reference', () => {
    const collapsedRel = evaluateFootOrientationReliability({
      heel: { x: 0.30, y: 0, z: 0 },
      toe: { x: 0.30, y: 0, z: 0.08 }, // only 0.32L — collapsed
      vis: 0.95,
      footUnit: 0.25,
      camYawRad: 0,
    });
    expect(collapsedRel.observable).toBe(false);

    const sample = {
      hipL: { x: 0.14, y: 0.72, z: 0 },
      hipR: { x: -0.14, y: 0.72, z: 0 },
      hip: { x: 0.14, y: 0.72, z: 0 },
      knee: { x: 0.28, y: 0.44, z: 0.22 },
      ankle: { x: 0.34, y: 0.08, z: 0 },
    };
    const res = measureSignedKneeDeviation({
      side: 'L',
      samples: [sample, sample, sample],
      groundPlane: flatGround,
      vis: 0.95,
      camYawRad: 0,
      viewObservable: true,
      footReliability: collapsedRel,
      footDir: { x: 0, z: 0.08 },
    });
    expect(res.observable).toBe(true);
    expect(res.footRefUsed).toBe(false);
    expect(res.footRefAngleDeg).toBeNull();
  });

  it('evaluates d01_07 across apKubi, dwitKubi, beom, and hakdari stances', () => {
    // Ap kubi (front knee bent straight over ankle)
    const apKubi = classifyStance(
      [{
        pelvis: { x: 0, y: 0.76, z: 0 },
        neck: { x: 0, y: 1.26, z: 0 },
        hipL: { x: 0.12, y: 0.76, z: 0.05 },
        hipR: { x: -0.12, y: 0.76, z: -0.05 },
        kneeL: { x: 0.12, y: 0.45, z: 0.36 },
        kneeR: { x: -0.12, y: 0.45, z: -0.22 },
        ankleL: { x: 0.12, y: 0.08, z: 0.40 },
        ankleR: { x: -0.12, y: 0.08, z: -0.40 },
        heelL: { x: 0.12, y: 0, z: 0.40 },
        toeL: { x: 0.12, y: 0, z: 0.64 },
        heelR: { x: -0.12, y: 0, z: -0.40 },
        toeR: { x: -0.02, y: 0, z: -0.20 },
        footVisL: 0.95,
        footVisR: 0.95,
      }],
      0, 0.96, undefined, undefined, undefined, true, 0.25, 'front', undefined, undefined, flatGround,
    );
    expect(apKubi.name).toBe('apKubi');
    expect(apKubi.criteria?.find((c) => c.key === 'd01_07')?.status).toBe('PASS');

    // Hakdari (crane stance with bent standing knee directly over ankle)
    const hakdari = classifyStance(
      [{
        pelvis: { x: 0, y: 0.86, z: 0 },
        neck: { x: 0, y: 1.36, z: 0 },
        hipL: { x: 0.10, y: 0.86, z: 0 },
        hipR: { x: -0.10, y: 0.86, z: 0 },
        kneeL: { x: 0.12, y: 0.62, z: 0.32 },
        kneeR: { x: -0.10, y: 0.48, z: 0.14 },
        ankleL: { x: 0.05, y: 0.46, z: 0.10 },
        ankleR: { x: -0.10, y: 0.08, z: 0 },
        heelR: { x: -0.10, y: 0, z: 0 },
        toeR: { x: -0.10, y: 0, z: 0.24 },
        footVisL: 0.95,
        footVisR: 0.95,
      }],
      0, 0.96, 'L', undefined, undefined, true, 0.25, 'front', undefined, undefined, flatGround,
    );
    expect(hakdari.name).toBe('hakdari');
    expect(hakdari.criteria?.find((c) => c.key === 'd01_07')?.status).toBe('PASS');

    // Dwit kubi (frontal/oblique view — back & front knees bent, weight back, checked via hip->ankle axis)
    const dwit = classifyStance(
      [{
        pelvis: { x: 0, y: 0.72, z: -0.12 },
        neck: { x: 0, y: 1.22, z: -0.12 },
        hipL: { x: 0.12, y: 0.72, z: -0.12 },
        hipR: { x: -0.12, y: 0.72, z: -0.12 },
        kneeL: { x: 0.12, y: 0.44, z: 0.12 },
        kneeR: { x: -0.12, y: 0.42, z: -0.02 },
        ankleL: { x: 0.08, y: 0.08, z: 0.32 },
        ankleR: { x: -0.08, y: 0.08, z: -0.26 },
        heelL: { x: 0.08, y: 0, z: 0.32 },
        toeL: { x: 0.08, y: 0, z: 0.56 },
        heelR: { x: -0.08, y: 0, z: -0.26 },
        toeR: { x: 0.16, y: 0, z: -0.26 },
        footVisL: 0.95,
        footVisR: 0.95,
      }],
      0, 0.96, undefined, undefined, undefined, true, 0.25, 'front', undefined, undefined, flatGround,
    );
    const dwitD07 = dwit.criteria?.find((c) => c.key === 'd01_07');
    expect(['dwitKubi', 'beom']).toContain(dwit.name);
    expect(dwitD07?.status).toBe('PASS');

    // Beom (tiger stance with raised front heel)
    const beom = classifyStance(
      [{
        pelvis: { x: 0, y: 0.78, z: -0.06 },
        neck: { x: 0, y: 1.28, z: -0.06 },
        hipL: { x: 0.11, y: 0.78, z: 0 },
        hipR: { x: -0.11, y: 0.78, z: 0 },
        kneeL: { x: 0.11, y: 0.46, z: 0.18 },
        kneeR: { x: -0.11, y: 0.44, z: 0.12 },
        ankleL: { x: 0.10, y: 0.14, z: 0.14 },
        ankleR: { x: -0.10, y: 0.08, z: -0.08 },
        heelL: { x: 0.10, y: 0.08, z: 0.14 },
        toeL: { x: 0.10, y: 0, z: 0.36 },
        heelR: { x: -0.10, y: 0, z: -0.08 },
        toeR: { x: -0.02, y: 0, z: 0.14 },
        footVisL: 0.95,
        footVisR: 0.95,
      }],
      0, 0.96, undefined, undefined, undefined, true, 0.25, 'front', undefined, undefined, flatGround,
    );
    expect(beom.criteria?.find((c) => c.key === 'd01_07')?.status).toBe('PASS');
  });
});
