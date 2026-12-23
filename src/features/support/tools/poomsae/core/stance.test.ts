import { describe, expect, it } from 'vitest';
import { classifyStance } from './stance';
import type { PoseJoints, StanceName } from './stance';
import type { Vec3 } from './types';
import { liveFrames } from './live';
import { retarget } from './skeleton';
import { stanceView } from './stance-view';

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
/** Knee position for a hip-ankle pair with the given knee angle (both bones the same length, bent forward). */
function knee(hip: Vec3, ankle: Vec3, deg: number): Vec3 {
  const d = v(ankle.x - hip.x, ankle.y - hip.y, ankle.z - hip.z), len = Math.hypot(d.x, d.y, d.z);
  const off = len / 2 / Math.tan(((deg / 2) * Math.PI) / 180);
  // unit vector perpendicular to the leg, in the y-z plane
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

describe('classifyStance', () => {
  it.each<[string, StanceName, PoseJoints]>([
    ['feet together', 'moa', pose(0.1, 0, 175, 175)],
    ['feet a foot apart sideways', 'naranhi', pose(0.27, 0.02, 172, 172)],
    ['short walking stance', 'apSeogi', pose(0.1, 0.24, 172, 172)],
    ['normal walking stance', 'apSeogi', pose(0.12, 0.5, 170, 170)],
    ['long front stance', 'apKubi', pose(0.2, 0.9, 120, 172, 0.66)],
    ['long stance with both knees straight', 'apKubi', pose(0.15, 0.95, 170, 170, 0.5)],
    ['back stance', 'dwitKubi', pose(0.05, 0.62, 140, 120, 0.3)],
    ['horse stance', 'juchum', pose(0.65, 0, 125, 125)],
    ['tiger stance', 'beom', pose(0.05, 0.32, 130, 120, 0.15)],
  ])('%s is %s', (_, expected, joints) => {
    expect(name(joints)).toBe(expected);
  });

  it('keeps a long stance long when the camera looks straight down it', () => {
    expect(name(pose(0.2, 0.9, 120, 172, 0.66), 0)).toBe(name(pose(0.2, 0.9, 120, 172, 0.66), Math.PI / 2));
  });

  it('flags a short walking stance as a fault instead of renaming it', () => {
    const st = classifyStance([pose(0.1, 0.32, 172, 172)], Math.PI / 2, 1);
    expect(st.name).toBe('apSeogi');
    expect(st.issues.map((i) => i.key)).toContain('short');
  });
});

describe('liveFrames', () => {
  it('names a stance on every frame, also while a foot is in the air', () => {
    const frame = (lift: number) => {
      const f = new Array(33 * 4).fill(0);
      const set = (i: number, x: number, y: number, z: number) => { f.splice(i * 4, 4, x, y, z, 1); };
      set(11, 0.18, -0.5, 0); set(12, -0.18, -0.5, 0); set(23, 0.1, 0, 0); set(24, -0.1, 0, 0);
      set(25, 0.12, 0.42, 0); set(27, 0.13, 0.84, 0);
      // raised: the right knee comes up toward the camera with the shin hanging under it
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

describe('strict shape rules', () => {
  const SIDE = Math.PI / 2; // the camera sees a long stance side-on, so knees and lengths are measurable
  const keys = (p: PoseJoints, heading = SIDE) => classifyStance([p], heading, 1).issues.map((i) => i.key);

  it.each<[string, PoseJoints, number, string]>([
    ['bent front knee in a walking stance', pose(0.1, 0.5, 148, 172), SIDE, 'kneesBent'],
    ['bent knee in a short walking stance', pose(0.1, 0.55, 140, 172), SIDE, 'kneesBent'],
    ['very short walking stance', pose(0.05, 0.22, 172, 172), SIDE, 'short'],
    ['bent back leg in a front stance', pose(0.2, 0.9, 120, 155, 0.66), SIDE, 'backKneeBent'],
    ['weight too far back in a front stance', pose(0.2, 0.9, 120, 172, 0.5), SIDE, 'weightBack'],
    ['front leg locked straight in a back stance', pose(0.05, 0.62, 172, 120, 0.3), SIDE, 'frontKneeStraight'],
    ['straight knees in a horse stance', pose(0.7, 0, 158, 140), 0, 'kneesStraight'],
    ['bent knees while standing parallel', pose(0.27, 0.02, 140, 140), 0, 'kneesBent'],
  ])('%s is penalised', (_, joints, heading, key) => {
    expect(keys(joints, heading)).toContain(key);
  });

  it('judges only a clearly bent knee when the camera faces the stance', () => {
    expect(keys(pose(0.1, 0.5, 162, 172), 0)).not.toContain('kneesBent');
    expect(keys(pose(0.1, 0.5, 135, 172), 0)).toContain('kneesBent');
  });

  it('accepts textbook stances', () => {
    expect(keys(pose(0.12, 0.55, 170, 170))).toEqual([]);
    expect(keys(pose(0.2, 0.95, 120, 172, 0.66))).toEqual([]);
    expect(classifyStance([pose(0.65, 0, 125, 125)], 0, 1.15).issues).toEqual([]); // hips 20 cm below standing
  });
});

describe('straight legs', () => {
  it('asks for at least 170 degrees in a walking stance seen from the side', () => {
    const keys = (knee: number) => classifyStance([pose(0.12, 0.55, knee, knee)], Math.PI / 2, 1).issues.map((i) => i.key);
    expect(keys(165)).toContain('kneesBent');
    expect(keys(175)).not.toContain('kneesBent');
  });
});
