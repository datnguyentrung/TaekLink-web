// Turning on the heel. The foot must turn on its ball: the ball stays where it is on the floor and the heel swings round.
// Which end stayed is read on the picture, with the movement of the camera taken out.
import type { Run } from './skeleton';
import { activeParam } from './rules';
import type { ScoringRules } from './rules';
import type { FaultIssue } from './deductions';

export interface HeelTurn { t: number; t1: number; side: 'L' | 'R'; issue: FaultIssue }

const FEET = { L: { heel: 29, toe: 31, ankle: 27, shoulder: 11, other: 28 }, R: { heel: 30, toe: 32, ankle: 28, shoulder: 12, other: 27 } } as const;
/** Lengths of a turn that are tried, in seconds. */
const WINDOWS = [0.27, 0.47, 0.67];
/** The foot points and the ankle must be seen this well, all the way. */
const FOOT_VIS = 0.7;
/** The planted ankle is never this much higher than the other one (m): otherwise it is the foot being moved. */
const PLANTED = 0.08;
/** Movement on the picture as a share of the ankle-to-shoulder height: the still end stays within, the swinging end goes beyond. */
const STILL = 0.04, SWING = 0.07;
/** The ball has to travel this many times as far as the heel. */
const CLEAR = 2;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Turns on the heel between frames k0 and k1. Nothing where the camera's own movement is not known. */
export function heelTurns(r: Run, k0: number, k1: number, rules: ScoringRules): HeelTurn[] {
  const limit = activeParam(rules, 'run.heelTurn'), { world, image, camera } = r;
  if (!limit || !world || !image || !camera) return [];
  const found: (HeelTurn & { clear: number })[] = [];
  for (const side of ['L', 'R'] as const) {
    const f = FEET[side];
    const inPicture = (k: number, i: number) => image[k][i * 3 + 1] > 0.01 && image[k][i * 3 + 1] < 0.985 && image[k][i * 3 + 2] >= FOOT_VIS && world[k][i * 4 + 3] >= FOOT_VIS;
    const usable = (k: number) => !!camera[k] && image[k]?.length > 0 && inPicture(k, f.heel) && inPicture(k, f.toe) && inPicture(k, f.ankle)
      && world[k][f.other * 4 + 1] - world[k][f.ankle * 4 + 1] <= PLANTED; // world y points down
    const floor = (k: number, i: number) => [image[k][i * 3] - camera[k]![0], image[k][i * 3 + 1] - camera[k]![1]];
    const yaw = (k: number) => Math.atan2(world[k][f.toe * 4] - world[k][f.heel * 4], world[k][f.heel * 4 + 2] - world[k][f.toe * 4 + 2]);
    for (const seconds of WINDOWS) {
      const n = Math.max(3, Math.round(seconds * r.rate));
      for (let a = Math.max(0, k0); a + n <= Math.min(k1, world.length - 1); a++) {
        const b = a + n;
        let ok = true;
        for (let k = a; ok && k <= b; k++) ok = usable(k) && camera[k]![2] === camera[a]![2];
        if (!ok) continue;
        const deg = Math.abs(wrap(yaw(b) - yaw(a))) * (180 / Math.PI);
        if (deg <= limit.max) continue;
        const height = Math.hypot(image[a][f.shoulder * 3] - image[a][f.ankle * 3], image[a][f.shoulder * 3 + 1] - image[a][f.ankle * 3 + 1]) || 1;
        const far = (i: number) => { // furthest from the start, so that a foot that goes and comes back has not stayed
          const from = floor(a, i);
          let d = 0;
          for (let k = a; k <= b; k++) { const p = floor(k, i); d = Math.max(d, Math.hypot(p[0] - from[0], p[1] - from[1]) / height); }
          return d;
        };
        const heel = far(f.heel), toe = far(f.toe);
        if (heel > STILL || toe < SWING || toe < heel * CLEAR) continue;
        found.push({ t: r.t0 + b / r.rate, t1: r.t0 + b / r.rate, side, clear: toe - heel, issue: { key: 'heelTurn', value: Math.round(deg), ideal: [0, limit.max], unit: 'deg' } });
      }
    }
  }
  // one turn is one fault, also when both feet do it
  const out: HeelTurn[] = [];
  for (const { t, t1, side, issue } of found.sort((a, b) => b.clear - a.clear)) if (!out.some((o) => Math.abs(o.t - t) < 1)) out.push({ t, t1, side, issue });
  return out.sort((a, b) => a.t - b.t);
}
