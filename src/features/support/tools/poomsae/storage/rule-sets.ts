import { z } from 'zod';
import { DEFAULT_RULES, FAULTS, PARAMS, paramError } from '../core/rules';
import type { Level, ParamRule, ScoringRules } from '../core/rules';

export const RULES_KEY = 'taeklink.poomsae.rules';
export const BUILT_IN_ID = 'default';
const FILE_FORMAT = 'taeklink-poomsae-rules';
const MAX_SETS = 30, MAX_NAME = 40;

export interface RuleSet { id: string; name: string; rules: ScoringRules }
/** The user's own sets; the built-in one is never stored. */
export interface Library { activeId: string; sets: RuleSet[] }

export const BUILT_IN: RuleSet = { id: BUILT_IN_ID, name: 'Mặc định', rules: DEFAULT_RULES };
const EMPTY: Library = { activeId: BUILT_IN_ID, sets: [] };

const looseRules = z.object({
  groups: z.record(z.string(), z.unknown()).optional(),
  detect: z.record(z.string(), z.unknown()).optional(),
  params: z.record(z.string(), z.unknown()).optional(),
  levels: z.record(z.string(), z.unknown()).optional(),
});
const looseSet = z.object({ id: z.string().optional(), name: z.string().trim().min(1), rules: looseRules });
const paramShape = z.object({ on: z.boolean(), min: z.number(), max: z.number() });
const levelShape = z.union([z.literal(0), z.literal(1), z.literal(3)]);

/** Whatever was stored or imported, keep only values that are valid; everything else falls back to the default. */
export function cleanRules(input: unknown): ScoringRules {
  const raw = looseRules.safeParse(input).data ?? {};
  const groups = Object.fromEntries(Object.entries(DEFAULT_RULES.groups).map(([id, on]) => [id, typeof raw.groups?.[id] === 'boolean' ? (raw.groups[id] as boolean) : on]));
  const detect = Object.fromEntries(Object.entries(DEFAULT_RULES.detect ?? {}).map(([id, on]) => [id, typeof raw.detect?.[id] === 'boolean' ? (raw.detect[id] as boolean) : on]));
  const params: Record<string, ParamRule> = {};
  for (const [id, spec] of PARAMS) {
    const got = paramShape.safeParse(raw.params?.[id]).data;
    params[id] = got && !paramError(spec, got.min, got.max) ? got : DEFAULT_RULES.params[id];
  }
  const levels: Record<string, Level> = Object.fromEntries(FAULTS.map((f) => [f.id, levelShape.safeParse(raw.levels?.[f.id]).data ?? f.level]));
  return { groups, detect, params, levels };
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
/** "Name", or "Name (2)" when that is taken. */
function freeName(library: Library, wanted: string): string {
  const taken = new Set([BUILT_IN.name, ...library.sets.map((s) => s.name)]);
  const base = wanted.trim().slice(0, MAX_NAME) || 'Bộ của tôi';
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base} (${n})`;
  return name;
}

export function parseLibrary(text: string | null): Library {
  if (!text) return EMPTY;
  try {
    const raw = z.object({ activeId: z.string(), sets: z.array(z.unknown()) }).parse(JSON.parse(text));
    const sets = raw.sets.flatMap((s) => {
      const got = looseSet.safeParse(s).data;
      return got?.id ? [{ id: got.id, name: got.name, rules: cleanRules(got.rules) }] : [];
    });
    return { activeId: sets.some((s) => s.id === raw.activeId) ? raw.activeId : BUILT_IN_ID, sets };
  } catch {
    return EMPTY;
  }
}

export const allSets = (library: Library): RuleSet[] => [BUILT_IN, ...library.sets];
export const activeSet = (library: Library): RuleSet => library.sets.find((s) => s.id === library.activeId) ?? BUILT_IN;

/** A copy of `source` under a new name, selected. */
export function addSet(library: Library, name: string, source: ScoringRules): Library {
  if (library.sets.length >= MAX_SETS) return library;
  const set: RuleSet = { id: newId(), name: freeName(library, name), rules: cleanRules(source) };
  return { activeId: set.id, sets: [...library.sets, set] };
}

/** Change the selected set. The built-in one cannot be changed, so editing it makes a copy first. */
export function editActive(library: Library, edit: (rules: ScoringRules) => ScoringRules): Library {
  const current = activeSet(library);
  if (current.id === BUILT_IN_ID) return addSet(library, 'Bộ của tôi', edit(current.rules));
  return { ...library, sets: library.sets.map((s) => (s.id === current.id ? { ...s, rules: edit(s.rules) } : s)) };
}

export const selectSet = (library: Library, id: string): Library => ({ ...library, activeId: library.sets.some((s) => s.id === id) ? id : BUILT_IN_ID });

export function renameActive(library: Library, name: string): Library {
  const current = activeSet(library);
  if (current.id === BUILT_IN_ID || !name.trim() || name.trim() === current.name) return library;
  const others = { ...library, sets: library.sets.filter((s) => s.id !== current.id) };
  return { ...library, sets: library.sets.map((s) => (s.id === current.id ? { ...s, name: freeName(others, name) } : s)) };
}

export function removeActive(library: Library): Library {
  return { activeId: BUILT_IN_ID, sets: library.sets.filter((s) => s.id !== library.activeId) };
}

export const exportSets = (sets: RuleSet[]): string => JSON.stringify({ format: FILE_FORMAT, version: 1, sets: sets.map(({ name, rules }) => ({ name, rules })) }, null, 2);

/** Adds every set of an exported file, selecting the first. Throws with a message the user can read. */
export function importSets(library: Library, text: string): { library: Library; added: number } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('Tệp không đọc được: nội dung không phải JSON.');
  }
  const file = z.object({ format: z.literal(FILE_FORMAT), sets: z.array(looseSet).min(1) }).safeParse(json);
  if (!file.success) throw new Error('Đây không phải tệp bộ thông số Poomsae của TaekLink.');
  let next = library, first = '', added = 0;
  for (const s of file.data.sets) {
    const before = next.sets.length;
    next = addSet(next, s.name, cleanRules(s.rules));
    if (next.sets.length === before) break;
    first ||= next.activeId;
    added++;
  }
  if (!added) throw new Error(`Đã đủ ${MAX_SETS} bộ; hãy xoá bớt trước khi nhập.`);
  return { library: selectSet(next, first), added };
}

export function readLibrary(): Library {
  try {
    return parseLibrary(window.localStorage.getItem(RULES_KEY));
  } catch {
    return EMPTY;
  }
}

/** False when the browser refuses to store: the choice then lasts for this page only. */
export function writeLibrary(library: Library): boolean {
  try {
    window.localStorage.setItem(RULES_KEY, JSON.stringify(library));
    return true;
  } catch {
    return false;
  }
}
