import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES } from '../core/rules';
import { BUILT_IN_ID, activeSet, cleanRules, editActive, exportSets, importSets, parseLibrary, removeActive } from './rule-sets';
import type { Library } from './rule-sets';

const empty: Library = { activeId: BUILT_IN_ID, sets: [] };
const relax = (l: Library) => editActive(l, (r) => ({ ...r, params: { ...r.params, 'apSeogi.knee': { on: true, min: 155, max: 180 } } }));

describe('rule sets', () => {
  it('copies the built-in set on its first edit and keeps the built-in untouched', () => {
    const lib = relax(empty);
    expect(lib.sets).toHaveLength(1);
    expect(activeSet(lib).name).toBe('Bộ của tôi');
    expect(activeSet(lib).rules.params['apSeogi.knee'].min).toBe(155);
    expect(DEFAULT_RULES.params['apSeogi.knee'].min).toBe(180);
    expect(relax(lib).sets).toHaveLength(1);
    expect(activeSet(removeActive(lib)).id).toBe(BUILT_IN_ID);
  });

  it('survives a round trip through a file', () => {
    const lib = relax(empty);
    const { library, added } = importSets(lib, exportSets(lib.sets));
    expect(added).toBe(1);
    expect(activeSet(library).name).toBe('Bộ của tôi (2)');
    expect(activeSet(library).rules).toEqual(activeSet(lib).rules);
  });

  it('refuses a file that is not a rule set', () => {
    expect(() => importSets(empty, 'abc')).toThrow(/JSON/);
    expect(() => importSets(empty, '{"sets":[]}')).toThrow(/không phải tệp/);
  });

  it('replaces invalid stored values with the defaults', () => {
    const rules = cleanRules({ params: { 'apSeogi.knee': { on: true, min: 999, max: 180 }, nonsense: 1 }, levels: { d01_10: 7, d01_01: 3 } });
    expect(rules.params['apSeogi.knee'].min).toBe(180);
    expect(rules.params.nonsense).toBeUndefined();
    expect(rules.levels.d01_10).toBe(1);
    expect(rules.levels.d01_01).toBe(3);
    expect(parseLibrary('not json')).toEqual(empty);
  });
});
