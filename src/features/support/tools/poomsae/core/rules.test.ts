import { describe, expect, it } from 'vitest';
import { applyLevels } from './deductions';
import type { Deduction } from './deductions';
import { DEFAULT_RULES, FAULTS, PARAMS, activeParam, paramError } from './rules';
import type { ScoringRules } from './rules';
import { classifyStance } from './stance';
import type { PoseJoints } from './stance';

const change = (patch: Partial<ScoringRules>): ScoringRules => ({
  groups: { ...DEFAULT_RULES.groups, ...patch.groups }, params: { ...DEFAULT_RULES.params, ...patch.params }, levels: { ...DEFAULT_RULES.levels, ...patch.levels },
});
const fault = (key: string) => ({ key, value: 1, ideal: [0, 0] as [number, number], unit: '' });
const one = (...keys: string[]): Deduction[] => [{ t: 1, t1: 2, kind: 'stance', points: 0.1, issues: keys.map(fault) }];

/** A walking stance seen from the side, the two knees bent to `knee` degrees. */
function walking(knee: number): PoseJoints {
  const leg = (z: number) => {
    const bend = ((180 - knee) / 2) * (Math.PI / 180), hip = { x: 0, y: 0.9, z: 0 }, ankle = { x: 0, y: 0.05, z };
    return { hip, ankle, knee: { x: 0, y: (hip.y + ankle.y) / 2, z: z / 2 + Math.tan(bend) * 0.43 } };
  };
  const front = leg(0.27), back = leg(-0.27);
  return { pelvis: { x: 0, y: 0.9, z: 0 }, neck: { x: 0, y: 1.45, z: 0 }, hipL: front.hip, hipR: back.hip, kneeL: front.knee, kneeR: back.knee, ankleL: front.ankle, ankleR: back.ankle };
}
const keys = (rules: ScoringRules) => classifyStance([walking(150)], Math.PI / 2, 0.9, undefined, rules).issues.map((i) => i.key);

describe('scoring rules', () => {
  it('prices every fault as a deduction of its own, never a sum', () => {
    const d = applyLevels(one('kneesBent', 'lean', 'balance'), DEFAULT_RULES);
    expect(d.map((x) => x.points)).toEqual([0.1, 0.1, 0.3]);
    expect(d.map((x) => x.issues.map((i) => i.key))).toEqual([['kneesBent'], ['lean'], ['balance']]);
  });

  it('drops a fault priced 0, and the deduction with no fault left', () => {
    const off = change({ levels: { kneesBent: 0 } });
    expect(applyLevels(one('kneesBent', 'lean'), off)[0].points).toBe(0.1);
    expect(applyLevels(one('kneesBent'), off)).toEqual([]);
  });

  it('judges a stance with the limits and switches it is given', () => {
    expect(keys(DEFAULT_RULES)).toContain('kneesBent');
    expect(keys(change({ params: { 'apSeogi.knee': { on: true, min: 140, max: 180 } } }))).not.toContain('kneesBent');
    expect(keys(change({ params: { 'apSeogi.knee': { on: false, min: 170, max: 180 } } }))).not.toContain('kneesBent');
    expect(keys(change({ groups: { apSeogi: false } }))).toEqual([]);
  });

  it('has a price for every fault and a sound default for every limit', () => {
    for (const f of FAULTS) expect(DEFAULT_RULES.levels[f.id]).toBe(f.level);
    for (const p of PARAMS.values()) expect(paramError(p, p.def[0], p.def[1])).toBeNull();
    expect(activeParam(DEFAULT_RULES, 'apSeogi.knee')).toEqual({ on: true, min: 170, max: 180 });
  });

  it('rejects an upside down or impossible range', () => {
    const knee = PARAMS.get('apSeogi.knee')!;
    expect(paramError(knee, 175, 170)).toMatch(/từ/);
    expect(paramError(knee, 100, 200)).toMatch(/Chỉ nhận/);
    expect(paramError(knee, Number.NaN, 180)).toMatch(/nhập/);
  });
});
