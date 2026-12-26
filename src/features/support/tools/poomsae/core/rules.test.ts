import { describe, expect, it } from 'vitest';
import { applyLevels } from './deductions';
import type { Deduction } from './deductions';
import { DEFAULT_RULES, FAULTS, PARAMS, activeParam, levelOf, paramError } from './rules';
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
    expect(d.map((x) => x.issues.map((i) => i.key))).toEqual([['d01_05'], ['d01_10'], ['d03_04']]);
  });

  it('deduplicates identical canonical faults on the same hold/technique', () => {
    const dup: Deduction[] = [
      { t: 1, t1: 2, kind: 'stance', points: 0.1, holdIndex: 3, issues: [fault('ST07'), fault('ST08')] },
      { t: 1, t1: 2, kind: 'stance', points: 0.1, holdIndex: 3, issues: [fault('d01_11')] },
    ];
    const out = applyLevels(dup, DEFAULT_RULES);
    expect(out).toHaveLength(1);
    expect(out[0].issues[0].key).toBe('d01_11');
  });

  it('drops a fault priced 0, and the deduction with no fault left', () => {
    const off = change({ levels: { d01_05: 0 } });
    expect(applyLevels(one('kneesBent', 'lean'), off)[0].points).toBe(0.1);
    expect(applyLevels(one('kneesBent'), off)).toEqual([]);
  });

  it('judges a stance with the limits and switches it is given', () => {
    expect(keys(DEFAULT_RULES)).toContain('d01_05');
    expect(keys(DEFAULT_RULES)).toContain('d01_06');
    expect(keys(change({ params: { 'camera.stanceTolerancePct': { on: true, min: 0, max: 50 } } }))).toContain('d01_05');
    expect(classifyStance([walking(160)], Math.PI / 2, 0.9, undefined, change({ params: { 'camera.stanceTolerancePct': { on: true, min: 0, max: 50 } } })).issues.map((i) => i.key)).not.toContain('d01_05');
    expect(keys(change({ groups: { apSeogi: false } }))).toEqual([]);
  });

  it('has a price for every fault and a sound default for every limit', () => {
    for (const f of FAULTS) expect(DEFAULT_RULES.levels[f.id]).toBe(f.level);
    for (const p of PARAMS.values()) expect(paramError(p, p.def[0], p.def[1])).toBeNull();
    expect(activeParam(DEFAULT_RULES, 'apSeogi.knee')).toEqual({ on: true, min: 180, max: 180 });
    expect(activeParam(DEFAULT_RULES, 'camera.stanceTolerancePct')).toEqual({ on: true, min: 0, max: 15 });
  });

  it('contains only the exact 35 minor and 15 major faults grouped by Tấn / Tay / Đòn chân', () => {
    const minor = FAULTS.filter((f) => f.level === 1);
    const major = FAULTS.filter((f) => f.level === 3);
    expect(FAULTS).toHaveLength(50);
    expect(minor).toHaveLength(35);
    expect(major).toHaveLength(15);
    expect(minor.filter((f) => f.group === 'Tấn')).toHaveLength(12);
    expect(minor.filter((f) => f.group === 'Tay')).toHaveLength(10);
    expect(minor.filter((f) => f.group === 'Đòn chân')).toHaveLength(13);
    expect(major.filter((f) => f.group === 'Tấn')).toHaveLength(4);
    expect(major.filter((f) => f.group === 'Tay')).toHaveLength(5);
    expect(major.filter((f) => f.group === 'Đòn chân')).toHaveLength(6);
    expect(levelOf(DEFAULT_RULES, 'gazeOff')).toBe(0);
    expect(levelOf(DEFAULT_RULES, 'heelTurn')).toBe(0);
    expect(levelOf(DEFAULT_RULES, 'endAway')).toBe(0);
    expect(levelOf(DEFAULT_RULES, 'swapped')).toBe(0);
  });

  it('rejects an upside down or impossible range', () => {
    const length = PARAMS.get('apKubi.length')!;
    expect(paramError(length, 4, 3)).toMatch(/từ/);
    expect(paramError(length, -1, 3)).toMatch(/Chỉ nhận/);
    expect(paramError(length, Number.NaN, 3.5)).toMatch(/nhập/);
  });
});
