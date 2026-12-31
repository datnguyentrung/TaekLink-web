// Places the movements seen against the steps of a form, over the whole performance at once: steps can be left out, extra
// movements made, a few steps done again, two neighbours exchanged, and the video can start or stop part way.
import type { Action } from './events';
import { armClass, stanceClass, OTHER } from './label-map';
import type { Step, Template } from './template';

export interface AlignedStep {
  step: Step;
  /** `silent`: the form asks for no arm or kick and none was needed. `unperformed`: before the first or after the last movement. */
  status: 'matched' | 'missed' | 'silent' | 'unperformed';
  /** The movement this step is judged on: the last time it was done. */
  action?: Action;
  /** Earlier tries of the same step. */
  earlier: Action[];
  swappedWith?: number;
}
export interface Alignment {
  steps: AlignedStep[];
  extras: { action: Action; after: number }[];
  /** Each time the athlete went back: the step indexes done again. */
  restarts: { at: number; from: number; to: number }[];
  cost: number;
  /** Share of movements whose label is what the step asks for. */
  agreement: number;
}

const COST = { extra: 1.8, skip: 1.8, edge: 0.6, swap: 1.0, back: 1.5, wrongCap: 2.5, side: 0.7, stance: 0.4, silentTake: 0.5 };
const MAX_BACK = 3;
const FLOOR = 0.02;

const isSilent = (s: Step) => !s.arm && !s.kick;
/** The model class this step expects from the limb, or null when it expects nothing of it. */
export const expectedClass = (s: Step, limb: 'arm' | 'kick'): string | null => (limb === 'kick' ? s.kick : s.arm ? armClass(s.arm) : null);
const surprise = (probs: Record<string, number>, want: string) => Math.min(COST.wrongCap, -Math.log(Math.max(FLOOR, probs[want] ?? 0)));

export function matchCost(a: Action, s: Step): number {
  if (isSilent(s)) return COST.silentTake + (a.limb === 'kick' ? COST.wrongCap : 0);
  const want = expectedClass(s, a.limb);
  if (want === null) return COST.wrongCap + 0.5;
  let cost = surprise(a.event.probs, want);
  const side = a.limb === 'kick' ? s.kickSide : s.armSide;
  if (side && side !== 'B' && a.event.side && a.event.side !== side) cost += COST.side;
  if (a.stance && s.stance) cost += COST.stance * surprise(a.stance.probs, stanceClass(s.stance));
  return cost;
}
const skipCost = (s: Step) => (isSilent(s) ? 0 : COST.skip);
const edgeCost = (s: Step) => (isSilent(s) ? 0 : COST.edge);

type Move =
  | { kind: 'start' } | { kind: 'skip'; j: number } | { kind: 'extra' } | { kind: 'match'; j: number; from: number }
  | { kind: 'swap'; j: number };

export function align(actions: readonly Action[], template: Template): Alignment {
  const steps = template.steps, n = actions.length, m = steps.length;
  // cost[i][j]: i movements used, standing after step j
  const cost = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(Infinity));
  const back = Array.from({ length: n + 1 }, () => new Array<{ i: number; j: number; move: Move } | null>(m + 1).fill(null));
  const offer = (i: number, j: number, value: number, from: { i: number; j: number; move: Move }) => {
    if (value < cost[i][j] - 1e-9) { cost[i][j] = value; back[i][j] = from; }
  };
  cost[0][0] = 0;
  for (let j = 1; j <= m; j++) offer(0, j, cost[0][j - 1] + edgeCost(steps[j - 1]), { i: 0, j: j - 1, move: { kind: 'start' } });
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      if (i > 0 && j < m) offer(i, j + 1, cost[i][j] + skipCost(steps[j]), { i, j, move: { kind: 'skip', j } });
      if (cost[i][j] === Infinity || i === n) continue;
      const action = actions[i];
      offer(i + 1, j, cost[i][j] + COST.extra, { i, j, move: { kind: 'extra' } });
      // on to the next step, or back to one of the last few
      for (let k = Math.max(0, j - MAX_BACK); k <= j && k < m; k++) {
        const again = k < j ? COST.back : 0;
        // only the very technique of an earlier step counts as doing it again
        if (k < j && action.event.label !== expectedClass(steps[k], action.limb)) continue;
        offer(i + 1, k + 1, cost[i][j] + matchCost(action, steps[k]) + again, { i, j, move: { kind: 'match', j: k, from: j } });
      }
      // an exchange is only seen when both movements are exactly what the other step asks for
      if (i + 1 < n && j + 1 < m && action.event.label === expectedClass(steps[j + 1], action.limb) && actions[i + 1].event.label === expectedClass(steps[j], actions[i + 1].limb)) {
        const both = matchCost(action, steps[j + 1]) + matchCost(actions[i + 1], steps[j]) + COST.swap;
        offer(i + 2, j + 2, cost[i][j] + both, { i, j, move: { kind: 'swap', j } });
      }
    }
  }
  const tail = new Array<number>(m + 1).fill(0);
  for (let j = m - 1; j >= 0; j--) tail[j] = tail[j + 1] + edgeCost(steps[j]);
  let end = 0;
  for (let j = 1; j <= m; j++) if (cost[n][j] + tail[j] < cost[n][end] + tail[end]) end = j;

  const out: AlignedStep[] = steps.map((step) => ({ step, status: isSilent(step) ? 'silent' : 'unperformed', earlier: [] }));
  const path: { i: number; j: number; move: Move }[] = [];
  for (let i = n, j = end; back[i][j]; ) {
    const b = back[i][j]!;
    path.push(b);
    ({ i, j } = b);
  }
  path.reverse();
  const extras: Alignment['extras'] = [], restarts: Alignment['restarts'] = [];
  const give = (k: number, action: Action) => {
    const s = out[k];
    if (s.action) s.earlier.push(s.action);
    s.action = action;
    s.status = 'matched';
  };
  let last = -1;
  for (const { i, move } of path) {
    if (move.kind === 'skip') {
      if (!out[move.j].action && !isSilent(steps[move.j])) out[move.j].status = 'missed';
    } else if (move.kind === 'extra') extras.push({ action: actions[i], after: last < 0 ? 0 : steps[last].index });
    else if (move.kind === 'match') {
      if (move.j < move.from) restarts.push({ at: actions[i].event.t, from: steps[move.j].index, to: steps[move.from - 1].index });
      give(move.j, actions[i]);
      last = move.j;
    } else if (move.kind === 'swap') {
      give(move.j + 1, actions[i]);
      give(move.j, actions[i + 1]);
      out[move.j].swappedWith = steps[move.j + 1].index;
      out[move.j + 1].swappedWith = steps[move.j].index;
      last = move.j + 1;
    }
  }
  // skipped steps before the first movement are the start of the video, not mistakes
  const first = out.findIndex((s) => s.action);
  for (let k = 0; k < (first < 0 ? m : first); k++) if (out[k].status === 'missed') out[k].status = 'unperformed';

  let graded = 0, agree = 0;
  for (const s of out) {
    if (!s.action) continue;
    const want = expectedClass(s.step, s.action.limb);
    if (want === null || want === OTHER) continue;
    graded += 1;
    // the right technique on the wrong side is half right: it is what tells a mirrored video apart
    const side = s.action.limb === 'kick' ? s.step.kickSide : s.step.armSide, got = s.action.event.side;
    if (s.action.event.label === want) agree += side && side !== 'B' && got && got !== side ? 0.5 : 1;
  }
  agree = graded ? agree / Math.max(graded, n * 0.5) : 0;
  return { steps: out, extras, restarts, cost: cost[n][end] + tail[end], agreement: Math.min(1, agree) };
}

const flip = (s: 'L' | 'R' | null) => (s === 'L' ? 'R' : s === 'R' ? 'L' : s);
export const mirrored = (actions: readonly Action[]): Action[] => actions.map((a) => ({
  ...a, event: { ...a.event, side: flip(a.event.side) },
}));

export interface FormCheck { id: string; name: string; mirrored: boolean; agreement: number }
/** Another form, or the same one mirrored, that explains the movements clearly better than the chosen one. */
export function betterForm(actions: readonly Action[], chosen: Template, all: readonly Template[]): FormCheck | null {
  if (actions.length < 8) return null;
  const own = align(actions, chosen).agreement;
  let best: FormCheck | null = null;
  for (const t of all) {
    for (const flipped of [false, true]) {
      if (t.id === chosen.id && !flipped) continue;
      const agreement = align(flipped ? mirrored(actions) : actions, t).agreement;
      if (!best || agreement > best.agreement) best = { id: t.id, name: t.name, mirrored: flipped, agreement };
    }
  }
  return best && best.agreement >= 0.5 && best.agreement - own >= 0.2 ? best : null;
}
