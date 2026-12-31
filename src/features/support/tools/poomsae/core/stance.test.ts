import { describe, expect, it } from 'vitest';
import { classifyStance, estimateFootLength, estimateHeelBaseline, FOOT } from './stance';
import type { PoseJoints, StanceName } from './stance';
import { computeStanceTolerance } from './stance-spec';
import { DEFAULT_RULES } from './rules';
import type { Vec3 } from './types';
import { liveFrames } from './live';
import { retarget } from './skeleton';
import { stanceView } from './stance-view';

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
/** Knee position for a hip-ankle pair with the given knee angle (both bones the same length, bent forward). */
function knee(hip: Vec3, ankle: Vec3, deg: number): Vec3 {
  const d = v(ankle.x - hip.x, ankle.y - hip.y, ankle.z - hip.z), len = Math.hypot(d.x, d.y, d.z);
  const off = len / 2 / Math.tan(((deg / 2) * Math.PI) / 180);
  const n = Math.hypot(d.y, d.z), px = 0, py = d.z / n, pz = -d.y / n;
  return v((hip.x + ankle.x) / 2 + px * off, (hip.y + ankle.y) / 2 + py * off, (hip.z + ankle.z) / 2 + pz * off);
}

/** Feet `across` metres apart sideways and `along` front to back (left foot leads); hips sit `weight` of the way forward. */
function pose(across: number, along: number, kneeL: number, kneeR: number, weight = 0.5): PoseJoints {
  const ankleL = v(across / 2, 0.08, along / 2), ankleR = v(-across / 2, 0.08, -along / 2);
  const pz = -along / 2 + weight * along, py = 0.95;
  const hipL = v(0.1, py, pz), hipR = v(-0.1, py, pz);
  return { pelvis: v(0, py, pz), neck: v(0, py + 0.5, pz), hipL, hipR, ankleL, ankleR, kneeL: knee(hipL, ankleL, kneeL), kneeR: knee(hipR, ankleR, kneeR) };
}
const name = (p: PoseJoints, heading = 0): StanceName => classifyStance([p], heading, 1).name;

describe('computeStanceTolerance', () => {
  it('returns exact nominal spec margins at 0%', () => {
    const t = computeStanceTolerance(0);
    expect(t.marginL(2)).toBeCloseTo(0.05);
    expect(t.marginDeg).toBeCloseTo(5);
    expect(t.marginPct).toBeCloseTo(5);
    expect(t.heelFlatL).toBeCloseTo(0.03);
  });

  it('scales margins proportionally at 15% default', () => {
    const t = computeStanceTolerance(15);
    expect(t.marginL(3.5)).toBeCloseTo(0.525);
    expect(t.marginDeg).toBeCloseTo(11);
    expect(t.marginPct).toBeCloseTo(12.5);
    expect(t.heelFlatL).toBeCloseTo(0.105);
  });
});

describe('classifyStance (L units)', () => {
  it.each<[string, StanceName, PoseJoints]>([
    ['feet together', 'moa', pose(0.1, 0, 178, 178)],
    ['feet a foot apart sideways', 'naranhi', pose(0.35, 0, 178, 178)],
    ['short walking stance', 'apSeogi', pose(0.1, 0.25, 178, 178)],
    ['normal walking stance', 'apSeogi', pose(0.1, 0.5, 178, 178)],
    ['long front stance', 'apKubi', pose(0.28, 0.82, 120, 178, 0.7)],
    ['back stance', 'dwitKubi', pose(0.05, 0.56, 140, 120, 0.3)],
    ['horse stance', 'juchum', pose(0.6, 0, 125, 125)],
    ['tiger stance', 'beom', pose(0.05, 0.22, 130, 120, 0.1)],
  ])('%s is %s', (_, expected, joints) => {
    expect(name(joints)).toBe(expected);
  });

  it('keeps a long stance long when the camera looks straight down it', () => {
    expect(name(pose(0.28, 0.82, 120, 178, 0.7), 0)).toBe(name(pose(0.28, 0.82, 120, 178, 0.7), Math.PI / 2));
  });

  it('flags a short walking stance with ST03 instead of renaming it', () => {
    const st = classifyStance([pose(0.1, 0.32, 178, 178)], Math.PI / 2, 1);
    expect(st.name).toBe('apSeogi');
    expect(st.issues.map((i) => i.key)).toContain('d01_01');
  });
});

describe('ST01–ST11 criteria & viewMode', () => {
  const SIDE = Math.PI / 2;
  const keys = (p: PoseJoints, heading = SIDE, viewMode?: 'front' | 'left' | 'right') =>
    classifyStance([p], heading, 1, undefined, DEFAULT_RULES, undefined, true, 0.25, viewMode).issues.map((i) => i.key);

  it.each<[string, PoseJoints, number, string]>([
    ['bent knee in a walking stance', pose(0.1, 0.5, 148, 178), SIDE, 'd01_05'],
    ['very short walking stance', pose(0.1, 0.25, 178, 178), SIDE, 'd01_01'],
    ['bent back leg in a front stance', pose(0.28, 0.82, 120, 150, 0.7), SIDE, 'd01_06'],
    ['weight too far back in a front stance (single d01_08 fault)', pose(0.28, 0.82, 120, 178, 0.45), SIDE, 'd01_08'],
    ['front leg locked straight in a back stance', pose(0.05, 0.56, 178, 120, 0.3), SIDE, 'd01_05'],
    ['straight knees in a horse stance', pose(0.6, 0, 175, 175), 0, 'd01_05'],
    ['bent knees while standing parallel', pose(0.35, 0, 140, 140), 0, 'd01_05'],
  ])('%s reports %s', (_, joints, heading, key) => {
    expect(keys(joints, heading)).toContain(key);
  });

  it('deducts ST05 only once (never double-deducts ST05 + ST06)', () => {
    const out = keys(pose(0.28, 0.82, 120, 178, 0.4), SIDE);
    expect(out.filter((k) => k === 'd01_08')).toHaveLength(1);
  });

  it('checks ST01/ST02 toe angles and ST07/ST08 heel lift when foot landmarks are visible', () => {
    const p = pose(0.35, 0, 178, 178);
    // Point left toe sideways (90 deg yaw) and lift right heel
    p.heelL = v(0.175, 0.0, 0);
    p.toeL = v(0.375, 0.0, 0);
    p.heelR = v(-0.175, 0.08, 0);
    p.toeR = v(-0.175, 0.0, 0.2);
    p.footVisL = 0.9;
    p.footVisR = 0.9;
    const out = keys(p, 0, 'front');
    expect(out.some((k) => k === 'd01_03' || k === 'd01_04')).toBe(true);
    expect(out).toContain('d01_11');
  });

  it('ignores small MediaPipe flat-foot heel bias on ST07/ST08 while scaling estimateFootLength', () => {
    const p = pose(0.35, 0, 178, 178);
    // ~0.12L apparent vertical offset on flat feet should not trigger ST07/ST08 at 15% tolerance
    p.heelL = v(0.175, 0.03, 0);
    p.toeL = v(0.175, 0.0, 0.24);
    p.heelR = v(-0.175, 0.025, 0);
    p.toeR = v(-0.175, 0.0, 0.24);
    p.footVisL = 0.9;
    p.footVisR = 0.9;
    const out = keys(p, 0, 'front');
    expect(out).not.toContain('d01_11');
    expect(out).not.toContain('d01_11');

    const mkFrame = (len: number) => {
      const f = new Array(33 * 4).fill(0);
      f.splice(29 * 4, 4, 0, 0, 0, 1);
      f.splice(31 * 4, 4, 0, 0, len, 1);
      f.splice(30 * 4, 4, 0.2, 0, 0, 1);
      f.splice(32 * 4, 4, 0.2, 0, len, 1);
      return f;
    };
    expect(estimateFootLength([mkFrame(0.2), mkFrame(0.2)], 0.7, 1.5)).toBeCloseTo(0.3);
    expect(estimateFootLength([], 0.7, 1.5)).toBe(FOOT);
  });

  it('marks depth unseen and skips ST03 in front viewMode', () => {
    const res = classifyStance([pose(0.1, 0.3, 178, 178)], 0, 1, undefined, DEFAULT_RULES, undefined, true, 0.25, 'front');
    expect(res.unseen).toContain('length');
    expect(res.issues.map((i) => i.key)).not.toContain('d01_01');
  });

  it('accepts textbook tan.xlsx stances with zero faults', () => {
    expect(keys(pose(0.1, 0, 178, 178), 0, 'front')).toEqual([]); // Moa
    expect(keys(pose(0.35, 0, 178, 178), 0, 'front')).toEqual([]); // Naranhi
    expect(keys(pose(0.6, 0, 125, 125), 0, 'front')).toEqual([]); // Juchum
    expect(keys(pose(0.28, 0.82, 120, 178, 0.7), SIDE, 'right')).toEqual([]); // Ap kubi
  });

  it('Plan A: classifies Ap seogi facing right with twisted shoulders and skips ST04 in front camera mode', () => {
    const p = pose(0.425, 0.08, 178, 178, 0.5); // 1.7L along X in twisted body frame
    p.heelL = v(0.16, 0, 0.04);
    p.toeL = v(0.36, 0, 0.04); // left foot pointing +X (right)
    p.heelR = v(-0.24, 0, -0.04);
    p.toeR = v(-0.07, 0, 0.06); // right foot angled ~30 deg
    p.footVisL = 0.9;
    p.footVisR = 0.9;
    const res = classifyStance([p], 0, 1, undefined, DEFAULT_RULES, undefined, true, 0.25, 'front');
    expect(res.name).toBe('apSeogi');
    expect(res.unseen).toContain('width');
    expect(res.issues.map((i) => i.key)).not.toContain('d01_02');
    expect(res.issues.map((i) => i.key)).not.toContain('d01_03');
  });

  it('Plan A: classifies Ap seogi facing left with twisted shoulders as apSeogi (never naranhi)', () => {
    const p = pose(0.4, 0.08, 178, 178, 0.5); // 1.6L along -X in twisted body frame
    p.heelR = v(-0.14, 0, 0.04);
    p.toeR = v(-0.34, 0, 0.04); // right foot pointing -X (left)
    p.heelL = v(0.22, 0, -0.04);
    p.toeL = v(0.05, 0, 0.06); // left foot angled ~30 deg
    p.footVisL = 0.9;
    p.footVisR = 0.9;
    const res = classifyStance([p], 0, 1, undefined, DEFAULT_RULES, undefined, true, 0.25, 'front');
    expect(res.name).toBe('apSeogi');
    expect(res.unseen).toContain('width');
    expect(res.issues.map((i) => i.key)).not.toContain('d01_02');
  });

  it('Plan A: skips noisy ST01/ST02 when horizontal foot projection is too short (<0.08m)', () => {
    const p = pose(0.1, 0.425, 178, 178, 0.5);
    p.heelL = v(0.05, 0, 0.2);
    p.toeL = v(0.08, 0, 0.22); // foreshortened ~0.036m
    p.heelR = v(-0.05, 0, -0.2);
    p.toeR = v(-0.02, 0, -0.18);
    p.footVisL = 0.9;
    p.footVisR = 0.9;
    const res = classifyStance([p], SIDE, 1, undefined, DEFAULT_RULES, undefined, true, 0.25, 'front');
    expect(res.issues.map((i) => i.key)).not.toContain('d01_03');
    expect(res.issues.map((i) => i.key)).not.toContain('d01_04');
  });

  it('PA1: splayed back foot (~76 deg) flags only ST02 while keeping front foot ST01 and length ST03 accurate', () => {
    const p = pose(0.425, 0.04, 178, 178, 0.5); // 1.7L step along -X (facing left)
    p.heelR = v(-0.15, 0, 0.02);
    p.toeR = v(-0.35, 0, 0.02); // front right foot straight along -X (0 deg)
    p.heelL = v(0.22, 0, -0.02);
    p.toeL = v(0.17, 0, 0.17); // rear left foot splayed ~76 deg toward camera
    p.footVisL = 0.9;
    p.footVisR = 0.9;
    const res = classifyStance([p], 0, 1, undefined, DEFAULT_RULES, undefined, true, 0.25, 'front');
    expect(res.name).toBe('apSeogi');
    expect(res.length).toBeGreaterThan(1.5);
    const issueKeys = res.issues.map((i) => i.key);
    expect(issueKeys).toContain('d01_04');
    expect(issueKeys).not.toContain('d01_03');
    expect(issueKeys).not.toContain('d01_01');
  });

  it('tan_1.mp4 regression (0:07.5): keeps true length and suppresses false ST01 when Z-depth twists both feet', () => {
    const p = pose(0.55, 0.01, 172, 166, 0.44);
    p.ankleL = v(0.08, 0.08, -0.2);
    p.ankleR = v(-0.25, 0.08, 0.11);
    p.kneeL = knee(p.hipL, p.ankleL, 172);
    p.kneeR = knee(p.hipR, p.ankleR, 172);
    p.heelL = v(0.05, 0, -0.24);
    p.toeL = v(0.11, 0, -0.15); // vecL = (+0.06, +0.09)
    p.heelR = v(-0.26, 0, 0.03);
    p.toeR = v(-0.23, 0, 0.18); // vecR = (+0.03, +0.15)
    p.footVisL = 0.9;
    p.footVisR = 0.85;
    const res = classifyStance([p], (-83 * Math.PI) / 180, 1, undefined, DEFAULT_RULES, undefined, true, 0.161, 'front');
    expect(res.name).toBe('apSeogi');
    expect(res.length).toBeGreaterThan(2.5);
    const issueKeys = res.issues.map((i) => i.key);
    expect(issueKeys).not.toContain('d01_03');
    expect(issueKeys).not.toContain('d01_04');
  });

  it('quyen_1.mp4 regression (0:05.3 / 0:18.2): does not misclassify straight-legged Ap seogi as Juchum when footDir twists sideways', () => {
    const p = pose(0.08, 0.62, 176, 171, 0.41); // ~2.5L step along body Z, straight knees, ~1-3cm drop
    p.pelvis = v(0, 0.99, p.pelvis.z);
    // Simulate monocular Z-depth twisting both feet sideways (~X axis) toward the camera
    p.heelL = v(0.02, 0, 0.31);
    p.toeL = v(0.22, 0, 0.33);
    p.heelR = v(-0.04, 0, -0.31);
    p.toeR = v(0.16, 0, -0.29);
    p.footVisL = 0.9;
    p.footVisR = 0.9;
    const res = classifyStance([p], Math.PI / 2, 1.0, undefined, DEFAULT_RULES, undefined, true, 0.25, 'front');
    expect(res.name).toBe('apSeogi');
  });

  it('calibrates resting flat-foot heel baseline to suppress false ST07/ST08 while still catching real lifts', () => {
    // Resting flat foot where MediaPipe places heel 0.06m (0.24L) above toe
    const flat = pose(0.35, 0, 178, 178);
    flat.heelL = v(0.175, 0.06, 0);
    flat.toeL = v(0.175, 0.0, 0.2);
    flat.heelR = v(-0.175, 0.06, 0);
    flat.toeR = v(-0.175, 0.0, 0.2);
    flat.footVisL = 0.9;
    flat.footVisR = 0.9;
    const baseline = estimateHeelBaseline(Array.from({ length: 10 }, () => flat), 0.25);
    expect(baseline.L).toBeCloseTo(0.24);
    expect(baseline.R).toBeCloseTo(0.24);

    // Same flat pose should produce ZERO ST07/ST08 faults with calibrated baseline
    const flatRes = classifyStance([flat], 0, 1, undefined, DEFAULT_RULES, undefined, true, 0.25, 'front', baseline);
    expect(flatRes.issues.map((i) => i.key)).not.toContain('d01_11');
    expect(flatRes.issues.map((i) => i.key)).not.toContain('d01_11');

    // Genuine extra heel lift (+0.08m above resting = 0.32L delta) should still trigger ST08
    const raised = { ...flat, heelR: v(-0.175, 0.14, 0) };
    const raisedRes = classifyStance([raised], 0, 1, undefined, DEFAULT_RULES, undefined, true, 0.25, 'front', baseline);
    expect(raisedRes.issues.map((i) => i.key)).toContain('d01_11');
  });

  it('compensates ST01 diagonal offset so a straight front foot in Ap seogi is not falsely flagged', () => {
    // 1.4L long (0.35m), 0.6L wide (0.15m) -> diagonal rear->front line is ~23 deg off straight forward
    const p = pose(0.15, 0.35, 178, 178, 0.5);
    p.heelL = v(0.075, 0, 0.08);
    p.toeL = v(0.075, 0, 0.28); // perfectly straight along +Z
    p.heelR = v(-0.075, 0, -0.25);
    p.toeR = v(0.025, 0, -0.077); // ~30 deg splayed
    p.footVisL = 0.9;
    p.footVisR = 0.9;
    const res = classifyStance([p], SIDE, 1, undefined, DEFAULT_RULES, undefined, true, 0.25, 'front');
    expect(res.issues.map((i) => i.key)).not.toContain('d01_03');
  });

  it('catches camera-facing splayed back foot (ST02) using 2D horizontal foot foreshortening even at 40% tolerance', () => {
    const p = pose(0.1, 0.5, 176, 171, 0.45);
    p.heelL = v(0.05, 0, 0.15);
    p.toeL = v(0.05, 0, 0.35); // front foot side-on
    p.heelR = v(-0.05, 0, -0.35);
    p.toeR = v(-0.15, 0, -0.18); // underestimated ~30 deg in 3D Z-depth
    p.footVisL = 0.9;
    p.footVisR = 0.9;
    p.footSpan2DL = 0.12; // full horizontal span in 2D image
    p.footSpan2DR = 0.03; // severely foreshortened (pointing toward camera -> ~75 deg)
    const rules40 = { ...DEFAULT_RULES, params: { ...DEFAULT_RULES.params, 'camera.stanceTolerancePct': { on: true, min: 0, max: 40 } } };
    const res = classifyStance([p], 0, 1, undefined, rules40, undefined, true, 0.25, 'front');
    expect(res.sure).toBe(true);
    expect(res.issues.map((i) => i.key)).toContain('d01_04');
  });

  it('does not falsely flag ST02 on a textbook 30° Ap kubi back foot with moderate 2D shortening (ratio ~0.56)', () => {
    const p = pose(0.28, 0.82, 125, 172, 0.7);
    p.heelL = v(0.14, 0, 0.31);
    p.toeL = v(0.14, 0, 0.51); // front foot straight
    p.heelR = v(-0.14, 0, -0.51);
    p.toeR = v(-0.24, 0, -0.337); // textbook ~30 deg outward back foot
    p.footVisL = 0.9;
    p.footVisR = 0.9;
    p.footSpan2DL = 0.12;
    p.footSpan2DR = 0.067; // ~0.56 ratio (previously misread as acos(0.56) = 56 deg!)
    const rules30 = { ...DEFAULT_RULES, params: { ...DEFAULT_RULES.params, 'camera.stanceTolerancePct': { on: true, min: 0, max: 30 } } };
    const res = classifyStance([p], SIDE, 1, undefined, rules30, undefined, true, 0.25, 'front');
    expect(res.issues.map((i) => i.key)).not.toContain('d01_04');
  });

  it('never outputs a stance whose detect toggle is disabled, falling back to the nearest enabled stance', () => {
    const naranhiPose = pose(0.35, 0, 178, 178); // 1.4L — closer to apSeogi (2.0L) than moa (0.4L)
    expect(classifyStance([naranhiPose], 0, 1, undefined, DEFAULT_RULES).name).toBe('naranhi');
    const noNaranhi = { ...DEFAULT_RULES, detect: { ...DEFAULT_RULES.detect, naranhi: false } };
    const res = classifyStance([naranhiPose], 0, 1, undefined, noNaranhi);
    expect(res.name).not.toBe('naranhi');
    expect(res.name).toBe('apSeogi');
  });

  it('recognizes Ap seogi (1.4L–1.7L) when back foot splays ~90° toward the camera and reports d01_04', () => {
    const noNaranhi = { ...DEFAULT_RULES, detect: { ...DEFAULT_RULES.detect, naranhi: false } };
    for (const stepL of [1.4, 1.7]) {
      const foot = 0.22; // smaller/youth athlete
      const stepM = stepL * foot;
      const p = pose(0.06, stepM, 171, 174, 0.55);
      p.pelvis = v(0, 0.94, 0);
      // Front foot (L) straight along step (+Z); back foot (R) splayed 90° toward camera (+X)
      p.heelL = v(p.ankleL.x, 0, p.ankleL.z);
      p.toeL = v(p.ankleL.x, 0, p.ankleL.z + foot);
      p.heelR = v(p.ankleR.x, 0, p.ankleR.z);
      p.toeR = v(p.ankleR.x + foot, 0, p.ankleR.z);
      p.footVisL = 0.95;
      p.footVisR = 0.95;
      // Side-on camera: front foot spans full 2D width, back foot foreshortened pointing at camera
      p.footSpan2DL = 0.12;
      p.footSpan2DR = 0.02;
      const res = classifyStance([p], Math.PI / 2, 1.0, undefined, noNaranhi, undefined, true, foot, 'front');
      expect(res.name).toBe('apSeogi');
      expect(res.name).not.toBe('moa');
      expect(res.issues.map((i) => i.key)).toContain('d01_04');
    }
  });

  it('does not treat a collapsed 3D rear foot as parallel (prevents Length/Width flip and sure=false on Ap seogi)', () => {
    const p = pose(0.443, 0.144, 179, 174, 0.44);
    p.pelvis = v(0, 0.94, 0);
    // Front foot (L) present in 3D, rear foot (R) severely collapsed in 3D horizontal plane (< 0.04m)
    p.heelL = v(p.ankleL.x, 0, p.ankleL.z);
    p.toeL = v(p.ankleL.x, 0, p.ankleL.z + 0.12);
    p.heelR = v(p.ankleR.x, 0, p.ankleR.z);
    p.toeR = v(p.ankleR.x + 0.02, 0, p.ankleR.z + 0.02); // collapsed (< 0.04m)
    p.footVisL = 0.95;
    p.footVisR = 0.95;
    p.footSpan2DL = 0.12;
    p.footSpan2DR = 0.02;
    const res = classifyStance([p], Math.PI / 2, 1.0, undefined, DEFAULT_RULES, undefined, true, 0.263, 'front');
    expect(res.name).toBe('apSeogi');
    expect(res.length).toBeGreaterThan(1.5);
    expect(res.sure).toBe(true);
    expect(res.criteria?.find((c) => c.key === 'd01_01')?.status).not.toBe('FAIL');
  });
});

describe('liveFrames', () => {
  it('names a stance on every frame, also while a foot is in the air', () => {
    const frame = (lift: number) => {
      const f = new Array(33 * 4).fill(0);
      const set = (i: number, x: number, y: number, z: number) => { f.splice(i * 4, 4, x, y, z, 1); };
      set(11, 0.18, -0.5, 0); set(12, -0.18, -0.5, 0); set(23, 0.1, 0, 0); set(24, -0.1, 0, 0);
      set(25, 0.12, 0.42, 0); set(27, 0.13, 0.84, 0);
      if (lift) { set(26, -0.12, 0.05, -0.4); set(28, -0.13, 0.47, -0.4); } else { set(26, -0.12, 0.42, 0); set(28, -0.13, 0.84, 0); }
      for (const [heel, toe, x] of [[29, 31, 0.13], [30, 32, -0.13]]) { set(heel, x, 0.88, 0.03); set(toe, x, 0.9, -0.15); }
      return f;
    };
    const run = retarget([...Array.from({ length: 30 }, () => frame(0)), ...Array.from({ length: 15 }, () => frame(1))], 30);
    const live = liveFrames(run, stanceView(run), 0.92);
    expect(live.map((l) => l.stance)).toEqual(new Array(45).fill('naranhi'));
    expect(live[44].moving).toBe(true);
  });
});

describe('stance limits come from the rule set', () => {
  const rulesWith = (stance: StanceName, limits: Record<string, [number, number]>) => {
    const params = { ...DEFAULT_RULES.params };
    for (const [key, [min, max]] of Object.entries(limits)) params[`${stance}.${key}`] = { on: true, min, max };
    return { ...DEFAULT_RULES, params };
  };
  /** Naranhi seogi seen from the front, where its width can be read. */
  const front = (limits: Record<string, [number, number]>) =>
    classifyStance([pose(0.35, 0, 178, 178)], 0, 1, undefined, rulesWith('naranhi', limits)).issues.map((i) => i.key);
  /** Ap kubi seen from the side, where length, weight, knees and feet can be read. */
  const side = (limits: Record<string, [number, number]>) => {
    const p = pose(0.28, 0.82, 125, 172, 0.7);
    p.heelL = v(0.14, 0, 0.31);
    p.toeL = v(0.14, 0, 0.51);
    p.heelR = v(-0.14, 0, -0.51);
    p.toeR = v(-0.24, 0, -0.337);
    p.footVisL = p.footVisR = 0.9;
    const result = classifyStance([p], Math.PI / 2, 1, undefined, rulesWith('apKubi', limits), undefined, true, 0.25, 'front');
    expect(result.name).toBe('apKubi');
    return result.issues.map((i) => i.key);
  };

  it('judges a changed width', () => {
    expect(front({})).not.toContain('d01_02');
    expect(front({ width: [6, 6] })).toContain('d01_02');
  });

  it.each<[string, [number, number], string]>([
    ['length', [7, 7], 'd01_01'],
    ['weight', [10, 10], 'd01_08'],
    ['frontToe', [90, 90], 'd01_03'],
    ['backToe', [90, 90], 'd01_04'],
  ])('judges a changed %s limit', (key, range, fault) => {
    expect(side({})).not.toContain(fault);
    expect(side({ [key]: range })).toContain(fault);
  });

  it('reads the whole range, not one end of it', () => {
    const keys = side({ length: [0, 8], weight: [0, 100], frontToe: [0, 180], backToe: [0, 180] });
    for (const fault of ['d01_01', 'd01_03', 'd01_04', 'd01_08']) expect(keys).not.toContain(fault);
  });

  it('judges a straight knee against its own minimum', () => {
    expect(side({ backKnee: [180, 180] })).not.toContain('d01_06');
    expect(side({ backKnee: [150, 180] })).not.toContain('d01_06');
    const bent = classifyStance([pose(0.35, 0, 150, 150)], 0, 1, undefined, rulesWith('naranhi', {}));
    const loose = classifyStance([pose(0.35, 0, 150, 150)], 0, 1, undefined, rulesWith('naranhi', { knee: [160, 180] }));
    expect(bent.issues.map((i) => i.key)).toContain('d01_05');
    expect(loose.issues.map((i) => i.key)).not.toContain('d01_05');
  });
});
