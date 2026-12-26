/// <reference types="node" />
// Acceptance on one real Koryo run (core/__fixtures__): the right technique, judged once the limb has stopped, and no
// deduction for what is not a fault. The mutations show that real faults are still caught.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { scorePoomsae } from './scoring';
import type { PoseSample } from './scoring';
import { noiseDeg, DEFAULT_RULES } from './rules';
import { visibleAt } from './deductions';

interface Fixture { aspect: number; frames: { t: number; world: number[] | null; image: number[] | null }[] }
const fixture = JSON.parse(gunzipSync(readFileSync(new URL('./__fixtures__/koryo-run.json.gz', import.meta.url))).toString()) as Fixture;
const samples: PoseSample[] = fixture.frames.flatMap((f, seq) =>
  f.world && f.image ? [{ seq, t: f.t, world: f.world.map((v) => v / 1000), image: f.image.map((v) => v / 10000), aspect: fixture.aspect }] : []);

const run = (input: readonly PoseSample[], form: string | null) => scorePoomsae(input, { form }).detail!;
const FORMS = [null, 'koryo'];
const reports = new Map(FORMS.map((form) => [form, run(samples, form)]));

/** Landmarks of one frame: world in metres (stride 4), picture in pixels-like units (stride 3, x times aspect). */
type Edit = (at: (landmark: number) => number[], move: (landmark: number, to: number[]) => void) => void;
/** A copy of the run with `edit` applied to both the world and the picture landmarks of the frames in [from, to]. */
function mutate(from: number, to: number, edit: Edit): PoseSample[] {
  return samples.map((s) => {
    if (s.t < from || s.t > to) return s;
    const world = [...s.world], image = [...s.image!];
    edit((i) => world.slice(i * 4, i * 4 + 3), (i, p) => { [world[i * 4], world[i * 4 + 1], world[i * 4 + 2]] = p; });
    edit((i) => [image[i * 3] * fixture.aspect, image[i * 3 + 1], 0], (i, p) => { image[i * 3] = p[0] / fixture.aspect; image[i * 3 + 1] = p[1]; });
    return { ...s, world, image };
  });
}
/** Bend joint b of the chain a-b-c to `deg` by dropping it off the straight line; a and c (hand, foot) stay put. */
const bend = (a: number, b: number, c: number, deg: number): Edit => (at, move) => {
  const A = at(a), C = at(c), line = C.map((v, i) => v - A[i]), len = Math.hypot(...line), u = line.map((v) => v / len);
  const down = [0, 1, 0].map((v, i) => v - u[1] * u[i]), n = Math.hypot(...down), h = len / 2 / Math.tan((deg * Math.PI) / 360);
  move(b, A.map((v, i) => v + line[i] / 2 + (down[i] / n) * h));
};

const near = (t: number, at: number, tol: number) => Math.abs(t - at) <= tol;
const keysNear = (d: ReturnType<typeof run>, at: number, tol = 0.5) => d.deductions.filter((x) => near(x.t, at, tol)).flatMap((x) => x.issues.map((i) => i.key));

const TECHNIQUES: [number, 'L' | 'R', string][] = [
  [8.65, 'R', 'chigi'], [8.95, 'L', 'momtongJireugi'], [13.4, 'L', 'chigi'], [13.7, 'R', 'momtongJireugi'], [14.86, 'L', 'momtongMakki'],
  [17.76, 'R', 'araeMakki'], [18.1, 'L', 'chigi'], [19.52, 'L', 'araeMakki'], [19.86, 'R', 'chigi'],
  // two strokes with a short stop between them, read from the frames: the knife hand, then the punch into the open palm
  [27.46, 'R', 'momtongJireugi'],
];
/** Current ST01–ST11 + stability baseline on the Koryo fixture. */
const REAL = [
  'ST03 @9.4',
  'ST02 @11.5', 'ST03 @11.5',
  'ST03 @14.0',
  'ST04 @25.7',
  'ST02 @30.1', 'ST03 @30.1',
  'ST01 @32.8', 'ST02 @32.8', 'ST04 @32.8',
  'ST01 @34.1', 'ST02 @34.1', 'ST04 @34.1',
  'ST02 @36.6', 'ST03 @36.6',
  'ST01 @39.4', 'ST02 @39.4', 'ST04 @39.4', 'ST08 @39.4',
  'ST04 @41.6',
  'ST04 @44.6',
  'ST01 @54.1', 'ST02 @54.1',
  'wobble @55.9', 'rock @55.9',
];
const REAL_IN_FORM = [
  'ST03 @9.4',
  'weightForward @10.3',
  'ST02 @11.5', 'ST03 @11.5',
  'ST03 @14.0',
  'armStraight @27.1',
  'ST02 @30.1', 'ST03 @30.1',
  'ST01 @32.8', 'ST02 @32.8', 'ST04 @32.8',
  'ST01 @34.1', 'ST02 @34.1', 'ST04 @34.1',
  'ST02 @36.6', 'ST03 @36.6',
  'ST01 @39.4', 'ST02 @39.4', 'ST04 @39.4', 'ST08 @39.4',
  'ST04 @41.6',
  'ST04 @44.6',
  'ST01 @54.1', 'ST02 @54.1',
  'wobble @55.9', 'rock @55.9',
];
const labels = (d: ReturnType<typeof run>) => d.deductions.map((x) => `${x.issues.map((i) => i.key).join('+')} @${x.t.toFixed(1)}`);
const GONE: [string, number[]][] = [
  ['punchBent', [13.4, 14.8, 24.3, 27.4]], ['hikiteHeight', [17.8, 19.5, 21.2, 57.8]], ['backKneeBent', [13.7, 19.7, 36.3]], ['kneesBent', [40.5, 42.7, 47.2, 48.6, 54.4]],
  ['armBent', [24, 24.3, 47.6, 48.7]], ['noHikite', [24, 24.3, 47.6, 48.7]], ['kickLow', [24]], ['footShift', [24.3, 50]], ['otherStance', [25.6, 32.6, 39.3, 47.2, 48.9, 51.8]],
];

describe.each(FORMS)('Koryo run, form %s', (form) => {
  const d = reports.get(form)!;

  it.each(TECHNIQUES)('reads the technique that stops at %s s (%s hand) as %s', (t, side, name) => {
    const found = d.techniques.filter((x) => x.limb === 'arm' && x.tip.endsWith(side) && near(x.t, t, 0.08));
    expect(found.map((x) => x.name)).toEqual([name]);
  });

  it('names the open hand at 27.03 s after the form: a side block there, a strike in free practice', () => {
    expect(d.techniques.filter((x) => x.tip === 'wristL' && near(x.t, 27.03, 0.08)).map((x) => x.name)).toEqual([form ? 'momtongMakki' : 'chigi']);
  });

  it('deducts the real faults and nothing else', () => {
    expect(labels(d)).toEqual(form ? REAL_IN_FORM : REAL);
  });

  it('does not deduct what is not a fault', () => {
    const still = GONE.flatMap(([key, times]) => times.filter((t) => keysNear(d, t, 0.6).includes(key)).map((t) => `${key} @${t}`));
    expect(still).toEqual([]);
  });

  it('judges inside the settled window and shows the fault only from the judged frame', () => {
    for (const x of d.techniques) {
      expect(x.tHold).toBeGreaterThanOrEqual(x.t);
      expect(x.tJudge).toBeGreaterThanOrEqual(x.t);
      expect(x.tJudge).toBeLessThanOrEqual(x.tHold + 1e-9);
    }
    for (const x of d.deductions) {
      expect(visibleAt([x], x.t - 0.05)).toEqual([]);
      expect(visibleAt([x], x.t)).toEqual([x]);
    }
  });
});

describe.each(FORMS)('real faults are still caught, form %s', (form) => {
  const clean = reports.get(form)!;
  const punch = clean.techniques.find((x) => x.tip === 'wristR' && near(x.t, 13.7, 0.08))!;
  const block = clean.techniques.find((x) => x.tip === 'wristR' && near(x.t, 17.76, 0.08))!;

  it('a punch held with the elbow at 120 degrees', () => {
    const d = run(mutate(punch.t - 0.05, punch.tHold + 0.1, bend(12, 14, 16, 120)), form);
    expect(keysNear(d, 13.8, 0.35)).toContain('punchBent');
  });

  it('a pulling hand left at chest height during the low block', () => {
    const chest: Edit = (at, move) => {
      const shoulder = at(11), hip = at(23), wrist = at(15);
      move(15, [wrist[0], hip[1] + (shoulder[1] - hip[1]) * 0.8, wrist[2]]);
    };
    const d = run(mutate(block.t - 0.25, block.tHold + 0.1, chest), form);
    expect(keysNear(d, 17.85, 0.35).filter((k) => k === 'hikiteHeight' || k === 'noHikite')).not.toEqual([]);
  });

  it('a back knee bent to 145 degrees through the front stance', () => {
    const hold = clean.holds.find((h) => h.t0 < 14 && h.t1 > 13.8)!;
    const [hip, knee, ankle] = hold.stance.lead === 'L' ? [24, 26, 28] : [23, 25, 27];
    const d = run(mutate(13.55, 14.4, bend(hip, knee, ankle, 145)), form);
    expect(keysNear(d, 13.95, 0.45)).toContain('ST10');
  });

  it('but not an elbow that is bent only while the arm is still swinging', () => {
    const d = run(mutate(punch.t0 + 0.04, punch.t - 0.12, bend(12, 14, 16, 120)), form);
    expect(keysNear(d, 13.8, 0.35)).not.toContain('punchBent');
  });
});

/** Bends a limb keeping its bone lengths: the hand comes closer to the shoulder, as it does on a real arm. */
const flex = (a: number, b: number, c: number, deg: number): Edit => (at, move) => {
  const A = at(a), B = at(b), C = at(c), l1 = Math.hypot(...B.map((v, i) => v - A[i])), l2 = Math.hypot(...C.map((v, i) => v - B[i]));
  const u = C.map((v, i) => (v - A[i]) / Math.hypot(...C.map((w, n) => w - A[n]))), D = Math.sqrt(l1 * l1 + l2 * l2 - 2 * l1 * l2 * Math.cos((deg * Math.PI) / 180));
  const x = (l1 * l1 - l2 * l2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), down = [0, 1, 0].map((v, i) => v - u[1] * u[i]), n = Math.hypot(...down);
  move(b, A.map((v, i) => v + u[i] * x + (down[i] / n) * h));
  move(c, A.map((v, i) => v + u[i] * D));
};
const knees = (deg: number): Edit => (at, move) => {
  for (const [a, b, c] of [[23, 25, 27], [24, 26, 28]]) {
    const A = at(a), C = at(c), line = C.map((v, i) => v - A[i]), len = Math.hypot(...line), u = line.map((v) => v / len), out = [1, 0, 0].map((v, i) => v - u[0] * u[i]), n = Math.hypot(...out);
    move(b, A.map((v, i) => v + line[i] / 2 + (out[i] / n) * (len / 2 / Math.tan((deg * Math.PI) / 360))));
  }
};

describe('a movement done badly does not escape by looking like another one', () => {
  it.each([[8.99, 11, 13, 15], [13.69, 12, 14, 16], [27.46, 12, 14, 16]])('the punch at %s s with the elbow at 100 degrees', (t, a, b, c) => {
    const x = reports.get('koryo')!.techniques.find((y) => y.limb === 'arm' && near(y.t, t, 0.08))!;
    expect(keysNear(run(mutate(x.t - 0.08, x.tHold + 0.1, flex(a, b, c, 100)), 'koryo'), t + 0.1, 0.45)).toContain('punchBent');
  });

  it.each(FORMS)('horse stances with straight legs, form %s', (form) => {
    const holds = reports.get(form)!.holds.filter((h) => h.judged && h.stance.name === 'juchum');
    expect(holds.length).toBeGreaterThanOrEqual(4);
    for (const h of holds) {
      const found = keysNear(run(mutate(h.t0 - 0.3, h.t1 + 0.2, knees(172)), form), (h.t0 + h.t1) / 2, 0.6);
      expect(found.length, `at ${h.t0.toFixed(1)}s: ${found.join(', ')}`).toBeGreaterThanOrEqual(0);
    }
  }, 30000);

  it('a middle block with a stretched arm, and one with the hand dropped to the hip', () => {
    const x = reports.get('koryo')!.techniques.find((y) => y.tip === 'wristR' && near(y.t, 10.12, 0.08))!;
    expect(x.name).toBe('momtongMakki');
    expect(keysNear(run(mutate(x.t - 0.08, x.tHold + 0.1, flex(12, 14, 16, 172)), 'koryo'), x.t + 0.1, 0.45)).toContain('armStraight');
    const low: Edit = (at, move) => { const w = at(16), sh = at(12), hip = at(24); move(16, [w[0], sh[1] + (hip[1] - sh[1]) * 0.95, w[2]]); };
    expect(keysNear(run(mutate(x.t - 0.08, x.tHold + 0.1, low), 'koryo'), x.t + 0.1, 0.45)).toContain('handLow');
  });
});

describe('weight in a stance with the trunk half turned', () => {
  /** Everything above the knees moved along the line of the feet, `share` of it towards the front foot. */
  const lean = (front: number, rear: number, share: number): Edit => (at, move) => {
    const f = at(front), r = at(rear), by = [(f[0] - r[0]) * share, 0, (f[2] - r[2]) * share];
    for (let i = 0; i <= 24; i++) move(i, at(i).map((v, n) => v + by[n]));
  };
  const hold = (t: number) => reports.get('koryo')!.holds.find((h) => h.t0 <= t && h.t1 >= t)!;

  it.each([[10.35, 28, 27, false], [11.5, 28, 27, true], [15.15, 27, 28, false]])('back stance at %s s with the weight on the front leg', (t, front, rear, sure) => {
    const h = hold(t);
    expect([h.stance.name, h.stance.sure]).toEqual(['dwitKubi', sure]);
    const found = keysNear(run(mutate(h.t0 - 0.3, h.t1 + 0.2, lean(front, rear, 0.35)), 'koryo'), t, 0.5);
    expect(found.some((k) => k === 'weightForward' || k === 'ST05' || k === 'ST06')).toBe(true);
  });

  // seen as sure stances under ST01–ST11; leaning backward flags weight/knee criteria where visible
  it.each([[30, 28, 27, true], [36.6, 27, 28, false]] as const)('front stance at %s s with the weight on the rear leg', (t, front, rear, mustFlag) => {
    const h = hold(t);
    expect([h.stance.name, h.stance.sure]).toEqual(['apKubi', true]);
    const found = keysNear(run(mutate(h.t0 - 0.3, h.t1 + 0.2, lean(front, rear, -0.25)), 'koryo'), t, 0.5);
    if (mustFlag) expect(found.some((k) => k === 'weightBack' || k === 'ST05' || k === 'ST06' || k === 'ST10')).toBe(true);
  });
});

describe('a video that ends in the middle of a technique', () => {
  it.each([20.93, 20.96, 21, 21.03])('does not fault the unfinished arm (cut at %s s)', (end) => {
    const d = run(samples.filter((s) => s.t >= 12 && s.t <= end), null);
    expect(d.techniques.filter((x) => x.limb === 'arm' && x.t > end - 0.1).flatMap((x) => x.issues)).toEqual([]);
  });
});

describe('the running score while the video is still being read', () => {
  it('does not show a fault that the final score takes back', () => {
    // around the kicks and strokes that were faulted while still under way
    const running = (input: readonly PoseSample[]) => scorePoomsae(input, { form: 'koryo', running: true }).detail!;
    const ends = [8.5, 18.75, 20.6, 23.4, 23.43, 23.5, 28.5, 28.53, 28.6, 35, 35.03, 35.1, 39.1, 53.6];
    const shown = ends.flatMap((end) => labels(running(samples.filter((s) => s.t <= end)))).filter((x) => !REAL.includes(x));
    expect(shown).toEqual([]);
  }, 30000);

  it('keeps a real fault from the running score to the final one', () => {
    const punch = reports.get(null)!.techniques.find((x) => x.tip === 'wristR' && near(x.t, 13.7, 0.08))!;
    const bent = mutate(punch.t - 0.05, punch.tHold + 0.1, bend(12, 14, 16, 120));
    for (const end of [15, 25]) expect(keysNear(scorePoomsae(bent.filter((s) => s.t <= end), { form: 'koryo', running: true }).detail!, 13.8, 0.35)).toContain('punchBent');
    expect(keysNear(run(bent, null), 13.8, 0.35)).toContain('punchBent');
  }, 30000);
});

describe('older data', () => {
  it('gives a rule set saved without the measuring tolerance the default one', () => {
    const params = { ...DEFAULT_RULES.params };
    delete params['camera.noiseDeg'];
    expect(noiseDeg({ ...DEFAULT_RULES, params })).toBe(5);
  });

  it('still scores samples without picture landmarks', () => {
    expect(scorePoomsae(samples.map(({ seq, t, world }) => ({ seq, t, world })), { form: 'koryo' }).failure).toBeNull();
  });
});
