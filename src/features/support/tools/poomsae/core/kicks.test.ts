/// <reference types="node" />
// The six kick faults on the real Koryo run: nothing on kicks done well, and each fault caught once it is put in.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { scorePoomsae } from './scoring';
import type { PoseSample } from './scoring';
import { faultText, formDeductions } from './deductions';
import type { FormResult } from './choreography';
import { findForm } from './forms';
import { DEFAULT_RULES } from './rules';
import type { ScoringRules } from './rules';

interface Fixture { aspect: number; frames: { t: number; world: number[] | null; image: number[] | null }[] }
const fixture = JSON.parse(gunzipSync(readFileSync(new URL('./__fixtures__/koryo-run.json.gz', import.meta.url))).toString()) as Fixture;
const samples: PoseSample[] = fixture.frames.flatMap((f, seq) =>
  f.world && f.image ? [{ seq, t: f.t, world: f.world.map((v) => v / 1000), image: f.image.map((v) => v / 10000), aspect: fixture.aspect }] : []);
const run = (input: readonly PoseSample[], rules: ScoringRules = DEFAULT_RULES) => scorePoomsae(input, { form: 'koryo', rules }).detail!;
const clean = run(samples);
const NEW = ['d01_28', 'd01_32', 'd01_35', 'd03_10', 'd03_11', 'd03_15'];
const kickAt = (d: ReturnType<typeof run>, t: number) => d.techniques.find((x) => x.limb === 'leg' && Math.abs(x.t - t) < 0.4)!;
const keysAt = (d: ReturnType<typeof run>, t: number) => kickAt(d, t).issues.map((i) => i.key);
const withRules = (params: ScoringRules['params']): ScoringRules => ({ ...DEFAULT_RULES, params: { ...DEFAULT_RULES.params, ...params } });

type Edit = (world: number[], image: number[], t: number) => void;
const mutate = (from: number, to: number, edit: Edit): PoseSample[] => samples.map((s) => {
  if (s.t < from || s.t > to) return s;
  const world = [...s.world], image = [...s.image!];
  edit(world, image, s.t);
  return { ...s, world, image };
});

describe('kicks done well', () => {
  it('finds all eight kicks of the run and none of the six faults', () => {
    const kicks = clean.techniques.filter((x) => x.limb === 'leg');
    expect(kicks).toHaveLength(8);
    expect(kicks.flatMap((x) => x.issues.map((i) => i.key)).filter((k) => NEW.includes(k))).toEqual([]);
    expect(clean.deductions.flatMap((x) => x.issues.map((i) => i.key)).filter((k) => NEW.includes(k))).toEqual([]);
  });
});

describe('d01_28: turn of the standing foot', () => {
  it('is judged against the limit of that kick', () => {
    // the standing foot of this side kick points away from the target; a front kick asks for 15–45 degrees
    expect(keysAt(clean, 28.7)).not.toContain('d01_28');
    const d = run(samples, withRules({ 'yeopChagi.supportTurn': { on: true, min: 15, max: 45 } }));
    expect(keysAt(d, 28.7)).toContain('d01_28');
    expect(kickAt(d, 18.86).issues).toEqual([]);
  });

  it('catches a side kick with the standing foot left pointing at the target', () => {
    const k = kickAt(clean, 28.7);
    const d = run(mutate(k.t - 0.4, k.tHold + 0.3, (w) => {
      // right foot stands, left foot kicks
      const gx = w[27 * 4] - (w[23 * 4] + w[24 * 4]) / 2, gz = w[27 * 4 + 2] - (w[23 * 4 + 2] + w[24 * 4 + 2]) / 2, l = Math.hypot(gx, gz);
      w[32 * 4] = w[30 * 4] + (gx / l) * 0.18; w[32 * 4 + 2] = w[30 * 4 + 2] + (gz / l) * 0.18;
    }));
    expect(keysAt(d, 28.7)).toContain('d01_28');
  });

  it('says nothing when the standing foot is not seen', () => {
    const k = kickAt(clean, 28.7);
    const rules = withRules({ 'yeopChagi.supportTurn': { on: true, min: 15, max: 45 } });
    const d = run(mutate(k.t0 - 0.2, k.t1! + 0.2, (w) => { w[30 * 4 + 3] = w[32 * 4 + 3] = 0.2; }), rules);
    expect(keysAt(d, 28.7)).not.toContain('d01_28');
  });
});

describe('d01_32: folding the leg again before it comes down', () => {
  it('catches a leg that comes down straight, at the time it happens', () => {
    const k = kickAt(clean, 18.86);
    const d = run(mutate(k.tHold - 0.02, k.t1! + 0.3, (w, im) => {
      // left knee on the line from hip to ankle, in both readings
      for (const n of [0, 1, 2]) w[25 * 4 + n] = (w[23 * 4 + n] + w[27 * 4 + n]) / 2;
      for (const n of [0, 1]) im[25 * 3 + n] = (im[23 * 3 + n] + im[27 * 3 + n]) / 2;
    }));
    const x = kickAt(d, 18.86), issue = x.issues.find((i) => i.key === 'd01_32')!;
    expect(issue.value).toBeLessThan(0);
    const shown = d.deductions.find((y) => y.issues[0].key === 'd01_32')!;
    expect(shown.t).toBeGreaterThan(x.tHold);
    expect(shown.t).toBeLessThanOrEqual(shown.t1 + 1e-9);
  });
});

describe('d01_35 and d03_15: balance on the standing leg', () => {
  /** The standing (right) foot slides `share` of the leg length across the picture during the kick; camera known and still. */
  const slide = (share: number, points = [28, 30, 32]) => {
    const k = kickAt(clean, 18.86);
    return samples.map((s) => {
      const image = [...s.image!];
      // stand still first: hold the foot where it was when the leg went up
      const start = samples.find((x) => x.t >= k.t0)!.image!;
      if (s.t >= k.t0 - 0.5 && s.t <= k.t1! + 0.5) {
        const leg = Math.hypot((start[24 * 3] - start[28 * 3]) * fixture.aspect, start[24 * 3 + 1] - start[28 * 3 + 1]);
        const part = Math.max(0, Math.min(1, (s.t - k.t0) / (k.t1! - k.t0)));
        for (const i of [24, 28, 30, 32]) for (const n of [0, 1]) image[i * 3 + n] = start[i * 3 + n];
        for (const i of points) image[i * 3] += (share * leg * part) / fixture.aspect;
      }
      return { ...s, image, camera: [0, 0, 0] as [number, number, number] };
    });
  };
  const balance = (d: ReturnType<typeof run>) => keysAt(d, 18.86).filter((k) => k === 'd01_35' || k === 'd03_15');

  it('a foot that stays is no fault, a small shift a light one, a large shift a severe one and never both', () => {
    expect(balance(run(slide(0)))).toEqual([]);
    expect(balance(run(slide(0.12)))).toEqual(['d01_35']);
    expect(balance(run(slide(0.35)))).toEqual(['d03_15']);
  });

  it('turning on the heel is not a shift', () => {
    expect(balance(run(slide(0.35, [32])))).toEqual([]);
  });

  it('a standing knee that gives way is severe', () => {
    const k = kickAt(clean, 18.86);
    const d = run(mutate(k.t - 0.25, k.tHold + 0.25, (w, im) => {
      // right knee pushed off the line hip-ankle until it bends to about 115 degrees
      const off = (v: number[], s: number, dims: number, x: number) => {
        const L = Math.hypot(...Array.from({ length: dims }, (_, n) => (v[24 * s + n] - v[28 * s + n]) * (n === 0 ? x : 1)));
        for (let n = 0; n < dims; n++) v[26 * s + n] = (v[24 * s + n] + v[28 * s + n]) / 2;
        v[26 * s] += (L * 0.32) / x;
      };
      off(w, 4, 3, 1); off(im, 3, 2, fixture.aspect);
    }));
    expect(keysAt(d, 18.86)).toContain('d03_15');
    expect(d.deductions.find((x) => x.issues[0].key === 'd03_15')!.points).toBe(0.3);
  });
});

describe('d03_10 and d03_11: the kick the form asks for', () => {
  /** A graded form in which count 2 carries `patch`. */
  const count = (patch: object, share = 1, seen = 8): FormResult => ({
    id: 'koryo', name: 'Koryo', skipped: [], total: 30, share,
    counts: Array.from({ length: seen }, (_, i) => ({ c: i + 1, t0: i, t1: i + 1, status: 'match' as const, expected: null, found: 'apKubi' as const, sure: false, wrongMove: false, ...(i === 1 ? patch : {}) })),
  });
  const wrong = (fault: 'kind' | 'leg') => ({ wrongKicks: [{ t: 1.4, t1: 1.7, fault, fam: 'kickSide' as const, side: 'R' as const }] });

  it('names the fault and what was expected', () => {
    const [kind] = formDeductions(count(wrong('kind'))), [leg] = formDeductions(count(wrong('leg')));
    expect([kind.issues[0].key, kind.points, kind.subject]).toEqual(['d03_10', 0.3, 'nhịp 2, đúng phải là Yeop chagi']);
    expect([leg.issues[0].key, leg.points, leg.subject]).toEqual(['d03_11', 0.3, 'nhịp 2, đúng phải là chân phải']);
  });

  it('is not taken when the run does not follow the form well enough', () => {
    expect(formDeductions(count(wrong('kind'), 0.7))).toEqual([]);
    expect(formDeductions(count(wrong('kind'), 1, 4))).toEqual([]);
  });

  /** One stretch of the run with left and right swapped, on the body and on the picture. */
  const mirror = (from: number, to: number) => {
    const PAIRS = [[23, 24], [25, 26], [27, 28], [29, 30], [31, 32]];
    return mutate(from, to, (w, im) => {
      for (const [a, b] of PAIRS) for (const [v, s] of [[w, 4], [im, 3]] as const) for (let n = 0; n < s; n++) [v[a * s + n], v[b * s + n]] = [v[b * s + n], v[a * s + n]];
    });
  };
  it('catches the right kick with the wrong leg in a real run', () => {
    const side = kickAt(clean, 35.33), d = run(mirror(side.t0 - 0.15, side.t1! + 0.15));
    const found = d.deductions.filter((x) => x.issues[0].key.startsWith('d03_1') && Math.abs(x.t - 35.33) < 0.5).map((x) => x.issues[0].key);
    expect(kickAt(d, 35.33).tip).toBe('ankleL');
    expect(found).toEqual(['d03_11']);
  });

  it('catches another kick than the one the form asks for in a real run', () => {
    const move = findForm('koryo')!.counts.find((c) => c.kicks[0]?.fam === 'kickSide')!.kicks[0];
    move.fam = 'kickFront';
    try {
      const found = run(samples).deductions.filter((x) => x.issues[0].key.startsWith('d03_1'));
      expect(found.map((x) => [x.issues[0].key, x.subject])).toEqual([['d03_10', 'nhịp 2, đúng phải là Ap chagi']]);
      expect(Math.abs(found[0].t - 7.99)).toBeLessThan(0.2);
    } finally { move.fam = 'kickSide'; }
  });
});

it('has a text for each of the six faults', () => {
  for (const key of NEW) expect(faultText({ key, value: 3, ideal: [0, 6], unit: 'cm' })).not.toBe(key);
});
