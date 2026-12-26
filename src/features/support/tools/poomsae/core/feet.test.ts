import { describe, expect, it } from 'vitest';
import { heelTurns } from './feet';
import { DEFAULT_RULES, levelOf } from './rules';
import type { Run } from './skeleton';

const RATE = 30, N = 60, FOOT = 0.25, PER_M = 0.45;
/** A left foot that turns 90 degrees between 0.5 s and 1 s about its heel or its ball, filmed by a camera panning `pan` in all. */
function turn(about: 'heel' | 'ball', pan = 0, camera: 'known' | 'unknown' | 'lost' = 'known'): Run {
  const world: number[][] = [], image: number[][] = [], shifts: (number[] | null)[] = [];
  for (let k = 0; k < N; k++) {
    const u = Math.max(0, Math.min(1, (k / RATE - 0.5) / 0.5)), a = (u * Math.PI) / 2, along = [Math.cos(a), Math.sin(a)];
    const heel = about === 'heel' ? [0, 0] : [FOOT - along[0] * FOOT, -along[1] * FOOT], toe = [heel[0] + along[0] * FOOT, heel[1] + along[1] * FOOT];
    // [x, height, depth] in metres; the picture looks down on the floor a little
    const at: Record<number, number[]> = { 11: [heel[0], 1.4, heel[1]], 12: [0.4, 1.4, 0], 27: [heel[0], 0.08, heel[1]], 28: [0.5, 0.08, 0], 29: [heel[0], 0, heel[1]], 31: [toe[0], 0, toe[1]] };
    const w = new Array<number>(33 * 4).fill(1), p = new Array<number>(33 * 3).fill(1);
    for (const [i, [x, h, z]] of Object.entries(at)) {
      w.splice(+i * 4, 3, x, -h, -z);
      p.splice(+i * 3, 2, 0.6 + x * PER_M + pan * u, 0.8 - h * PER_M + z * PER_M * 0.35);
    }
    world.push(w); image.push(p);
    shifts.push(camera === 'unknown' ? null : [pan * u, 0, camera === 'lost' && k > 22 ? 1 : 0]);
  }
  return { rate: RATE, t0: 0, joints: [], heading: [], root: [], world, image, camera: shifts };
}
const keys = (r: Run) => heelTurns(r, 0, N - 1, DEFAULT_RULES).map((x) => `${x.side} ${x.issue.key}`);

describe('heelTurns', () => {
  it('marks one turn on the heel and none on the ball', () => {
    expect(keys(turn('heel'))).toEqual(['L heelTurn']);
    expect(keys(turn('ball'))).toEqual([]);
  });

  it('is not misled by a camera that follows the athlete', () => {
    // panning by a foot length makes the heel of a correct turn look still
    const pan = -FOOT * PER_M;
    expect(keys(turn('ball', pan))).toEqual([]);
    expect(keys({ ...turn('ball', pan), camera: turn('ball').camera })).toEqual(['L heelTurn']);
    expect(keys(turn('heel', pan))).toEqual(['L heelTurn']);
  });

  it('does not judge where the camera movement is unknown or was lost', () => {
    expect(keys(turn('heel', 0, 'unknown'))).toEqual([]);
    expect(keys(turn('heel', 0, 'lost'))).toEqual([]);
  });

  it('costs nothing unless it is switched on', () => expect(levelOf(DEFAULT_RULES, 'heelTurn')).toBe(0));
});
