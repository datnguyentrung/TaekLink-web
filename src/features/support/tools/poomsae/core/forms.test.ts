import { describe, expect, it } from 'vitest';
import { FORMS, SCORED_FORMS } from './forms';
import { formDeductions } from './deductions';
import type { CountResult, FormResult } from './choreography';

const count = (c: number, over: Partial<CountResult> = {}): CountResult => ({ c, t0: c, t1: c + 0.5, status: 'match', expected: 'apKubi', found: 'apKubi', sure: true, wrongMove: false, ...over });
const result = (counts: CountResult[], share: number, skipped: number[] = []): FormResult => ({ id: 'koryo', name: 'Koryo', counts, skipped, total: counts.length, share });
const kinds = (r: FormResult) => formDeductions(r).map((d) => `${d.kind} ${d.points}`);

describe('form data', () => {
  it('parses every count of every form', () => {
    expect(FORMS).toHaveLength(17);
    for (const form of FORMS) {
      expect(form.name).toBeTruthy();
      expect(form.counts.length).toBeGreaterThanOrEqual(18);
      for (const move of form.counts.flatMap((x) => [...x.kicks, ...x.hands])) expect(move.fam).toBeTruthy();
    }
  });
});

describe('forms offered for scoring', () => {
  it('are Taegeuk 1 to 8', () => {
    expect(SCORED_FORMS.map((f) => f.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => `taegeuk-${n}`));
  });
});

describe('faults against the chosen form', () => {
  const eight = Array.from({ length: 8 }, (_, i) => count(i + 1));

  it('takes 0.3 for a sure wrong stance, wrong move, or missing move (canonical d03_01/d03_05/d03_08)', () => {
    const counts = eight.map((x) => (x.c === 2 ? count(2, { found: 'apSeogi' }) : x.c === 4 ? count(4, { wrongMove: true }) : x));
    expect(kinds(result(counts, 0.9, [6]))).toEqual(['wrongStance 0.3', 'wrongMove 0.3', 'skipped 0.3']);
  });

  it('keeps the 0.3 faults for a well read run only', () => {
    expect(kinds(result(eight.map((x) => count(x.c, { wrongMove: x.c === 1 })), 0.6))).toEqual([]);
  });

  it('judges nothing when the video does not look like the form', () => {
    expect(kinds(result([count(1, { found: 'moa' })], 0.3))).toEqual([]);
  });
});
