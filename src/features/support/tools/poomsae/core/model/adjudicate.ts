// Turns the alignment into faults. Which movement or stance was done is read by the model alone, so a fault about that
// waits for a person to decide; missed steps, the wrong leg and a repeat are still charged when the evidence is complete.
import type { HoldReport } from '../analyze';
import type { CountResult, FormResult } from '../choreography';
import type { Deduction, DeductionKind } from '../deductions';
import { MIN_VIS, seenAt } from '../limbs';
import { levelOf } from '../rules';
import type { ScoringRules } from '../rules';
import type { Run } from '../skeleton';
import { stanceName } from '../names';
import type { Technique } from '../techniques';
import { expectedClass, betterForm, align } from './align';
import type { AlignedStep, Alignment, FormCheck } from './align';
import type { Action, ModelEvent } from './events';
import { armFamily, kickFamilyOf, stanceClass, stanceNameOf, OTHER } from './label-map';
import { TEMPLATES } from './template';
import type { Template } from './template';

type Seen = Technique & { t1?: number };

/** The top label must be this many times as likely as the expected one before the expected one counts as ruled out. */
export const CLEAR_RATIO = 3;
/** Below this share of movements as the form asks, the video is not that form: nothing is faulted against it. */
export const MIN_AGREEMENT = 0.5;
/** A kick or arm movement read from the skeleton belongs to a model movement ending this close. */
const REACH_S = 0.4;
/**
 * Faults that are only ever suggested. On the labelled videos the stance ones were wrong far more often than right, and
 * going back over steps was wrong half the time on real footage: leaving a fault out is preferred to charging a wrong one.
 */
const NEVER_AUTO = new Set(['d03_01', 'd03_02', 'restarted']);
/** More missed steps than this in a row are not charged without a person looking. */
const MAX_AUTO_MISSED = 2;

export interface ModelGrading {
  alignment: Alignment;
  template: Template;
  /** Every stance the model read, in time order: what the stance list shows and what is measured. */
  stances: ModelEvent[];
  /** Steps read / steps that ask for an arm or a kick. */
  coverage: { read: number; total: number };
  warning: FormCheck | null;
}

export function gradeActions(actions: readonly Action[], template: Template, stances: ModelEvent[] = []): ModelGrading {
  const alignment = align(actions, template);
  const asked = alignment.steps.filter((s) => s.step.arm || s.step.kick);
  return {
    alignment, template, stances,
    coverage: { read: asked.filter((s) => s.action).length, total: asked.length },
    warning: betterForm(actions, template, TEMPLATES),
  };
}

const limbOf = (t: Seen) => (t.limb === 'leg' ? 'kick' : 'arm');
const sideOfTip = (tip: string) => (tip.endsWith('L') ? 'L' as const : 'R' as const);
const near = (techniques: readonly Seen[], a: Action) => techniques.filter((t) => limbOf(t) === a.limb && Math.abs(t.t - a.event.t) <= REACH_S);
const pretty = (label: string) => label.toLowerCase().replace(/_/g, ' ');
const familyAsked = (s: AlignedStep, limb: 'arm' | 'kick') => (limb === 'kick' ? kickFamilyOf(s.step.kick ?? '') : armFamily(s.step.arm ?? ''));

function topIsClear(a: Action, want: string): boolean {
  return a.event.label !== want && (a.event.probs[a.event.label] ?? 0) >= CLEAR_RATIO * (a.event.probs[want] ?? 0);
}
const agrees = (s: AlignedStep) => Boolean(s.action && s.action.event.label === expectedClass(s.step, s.action.limb));

/** The nearest step on each side that asks for a movement is where the form says, so this one's place is certain. */
function locked(steps: AlignedStep[], k: number): boolean {
  const neighbour = (dir: -1 | 1) => {
    for (let i = k + dir; i >= 0 && i < steps.length; i += dir) if (steps[i].status !== 'silent' && expectedClass(steps[i].step, steps[i].step.kick ? 'kick' : 'arm') !== OTHER) return steps[i];
    return null;
  };
  const before = neighbour(-1), after = neighbour(1);
  const sides = [before, after].filter((s) => s !== null && s.status !== 'unperformed');
  return sides.length > 0 && sides.every((s) => agrees(s!) || s!.swappedWith !== undefined);
}

const LANDMARKS = { arm: { L: [13, 15], R: [14, 16] }, kick: { L: [25, 27], R: [26, 28] } };
/** The run covers t0..t1 and the joints that matter are seen in most of it. */
function visible(run: Run, t0: number, t1: number, limb: 'arm' | 'kick', side: 'L' | 'R' | null): boolean {
  const k0 = Math.round((t0 - run.t0) * run.rate), k1 = Math.round((t1 - run.t0) * run.rate);
  if (k0 < 0 || k1 >= run.joints.length || k1 < k0) return false;
  const marks = side ? LANDMARKS[limb][side] : [...LANDMARKS[limb].L, ...LANDMARKS[limb].R];
  let ok = 0;
  for (let k = k0; k <= k1; k++) if (marks.every((m) => seenAt(run, k, m) >= MIN_VIS)) ok += 1;
  return ok >= 0.8 * (k1 - k0 + 1);
}
const seenWell = (run: Run, a: Action) => visible(run, a.event.t - 0.2, a.event.t, a.limb, a.event.side);

/** The alignment in the shape the rest of the analysis knows (names techniques, judges stances against the form). */
export function formResult(g: ModelGrading, techniques: readonly Seen[]): FormResult {
  const counts: CountResult[] = [];
  for (const s of g.alignment.steps) {
    const a = s.action;
    if (!a) continue;
    const asked = stanceNameOf(s.step.stance);
    const fam = s.step.arm || s.step.kick ? familyAsked(s, a.limb) : null;
    const pick = a.limb === 'arm' && fam && agrees(s) ? near(techniques, a).find((t) => !a.event.side || sideOfTip(t.tip) === a.event.side) : undefined;
    const read = a.stance ? stanceNameOf(a.stance.label) : null;
    counts.push({
      c: s.step.index, t0: a.stance?.t0 ?? a.event.t0, t1: Math.max(a.event.t1, a.event.t),
      status: agrees(s) ? 'match' : 'differs', expected: asked, found: read ?? asked ?? 'naranhi', sure: false,
      expectedLead: s.step.stanceSide, foundLead: a.stance?.side ?? null, wrongMove: false,
      ...(pick ? { picks: [{ t: pick.t, tip: pick.tip, fam: fam!, among: [fam!] }] } : {}),
    });
  }
  counts.sort((a, b) => a.t0 - b.t0);
  return {
    id: g.template.id, name: g.template.name, counts, total: g.alignment.steps.length,
    skipped: g.alignment.steps.filter((s) => s.status === 'missed').map((s) => s.step.index),
    share: g.alignment.agreement,
  };
}

export interface Verdict {
  deductions: Deduction[];
  /** Faults a person has to decide on; they take no points until then. */
  pending: Deduction[];
  /** Times of movements whose detail faults must not be charged: wrong movements, and tries that were done again. */
  muted: number[];
}

export function adjudicate(g: ModelGrading, run: Run, techniques: readonly Seen[], holds: readonly HoldReport[], rules: ScoringRules): Verdict {
  const out: Verdict = { deductions: [], pending: [], muted: [] };
  const steps = g.alignment.steps;
  if (g.alignment.agreement < MIN_AGREEMENT) return out;
  const add = (certain: boolean, kind: DeductionKind, key: string, step: number, t: number, t1: number, subject: string, reason: string) => {
    const level = levelOf(rules, key);
    if (level <= 0) return;
    const sure = certain && !g.warning && !NEVER_AUTO.has(key);
    (sure ? out.deductions : out.pending).push({
      t, t1, kind, points: level / 10, step, subject, reason,
      status: sure ? 'deducted' : 'pending', id: `${key}:${step}:${t.toFixed(2)}`,
      issues: [{ key, value: step, ideal: [0, 0], unit: '', points: level / 10 }],
    });
  };
  const staged = new Set<number>(), leadStaged = new Set<number>();

  steps.forEach((s, k) => {
    for (const a of s.earlier) out.muted.push(a.event.t);
    const a = s.action;
    if (!a) return;
    const { step } = s, at = a.event.t;
    const want = expectedClass(step, a.limb);
    const where = `nhịp ${step.index}`;
    if (want !== null && want !== OTHER && s.swappedWith === undefined) {
      if (topIsClear(a, want) && locked(steps, k)) {
        const asked = pretty(a.limb === 'kick' ? step.kick! : step.arm!);
        add(false, 'wrongMove', a.limb === 'kick' ? 'd03_10' : 'd03_05', step.index, at, a.event.t1, `${where}, đúng phải là ${asked}`,
          `model đọc ${pretty(a.event.label)} (${Math.round((a.event.probs[a.event.label] ?? 0) * 100)}%), bài yêu cầu ${asked}`);
        out.muted.push(at);
      } else if (a.limb === 'kick' && a.event.label === want && step.kickSide && a.event.side && a.event.side !== step.kickSide && locked(steps, k)) {
        const certain = seenWell(run, a) && near(techniques, a).some((t) => sideOfTip(t.tip) !== step.kickSide) && !near(techniques, a).some((t) => sideOfTip(t.tip) === step.kickSide);
        add(certain, 'wrongMove', 'd03_11', step.index, at, a.event.t1, `${where}, đúng phải là chân ${step.kickSide === 'L' ? 'trái' : 'phải'}`, 'model đọc đá bằng chân còn lại');
        out.muted.push(at);
      }
    }
    // stance: once per held stance
    const st = a.stance, asked = stanceNameOf(step.stance);
    if (!st || !step.stance || !asked || !locked(steps, k)) return;
    const hold = holds.find((h) => h.t1 >= st.t0 && h.t0 <= st.t1 && h.stance.sure);
    const legs = visible(run, st.t - 0.2, st.t, 'kick', null);
    const cls = stanceClass(step.stance);
    if (cls !== OTHER && st.label !== cls && (st.probs[st.label] ?? 0) >= CLEAR_RATIO * (st.probs[cls] ?? 0)) {
      if (staged.has(step.stanceGroup)) return;
      staged.add(step.stanceGroup);
      add(false, 'wrongStance', 'd03_01', step.index, st.t, st.t1,
        `${where}, đúng phải là ${stanceName({ name: asked, lead: null })}`, `model đọc ${pretty(st.label)}, bài yêu cầu ${pretty(step.stance)}`);
    } else if (st.label === cls && step.stanceSide && st.side && st.side !== step.stanceSide && ['apSeogi', 'apKubi', 'dwitKubi', 'beom'].includes(asked) && !leadStaged.has(step.stanceGroup)) {
      leadStaged.add(step.stanceGroup);
      add(legs && Boolean(hold?.stance.lead) && hold!.stance.lead !== step.stanceSide, 'wrongLead', 'd03_02', step.index, st.t, st.t1,
        `${where}, đúng chân trước là ${step.stanceSide === 'L' ? 'trái' : 'phải'}`, 'model đọc chân trước ngược lại');
    }
  });

  // two neighbours done in each other's place: one fault for the pair
  steps.forEach((s, k) => {
    const other = steps[k + 1];
    if (s.swappedWith === undefined || !other || s.swappedWith !== other.step.index || !s.action || !other.action) return;
    const first = other.action.event.t < s.action.event.t ? other.action : s.action;
    add(false, 'swapped', 'swapped', s.step.index, first.event.t, first.event.t1, `nhịp ${s.step.index} và ${other.step.index}`, 'hai nhịp làm ngược thứ tự');
  });

  for (const r of g.alignment.restarts) {
    const again = steps.filter((s) => s.step.index >= r.from && s.step.index <= r.to && s.earlier.length);
    if (!again.length) continue;
    const certain = again.every((s) => agrees(s) && seenWell(run, s.action!) && s.earlier.every((a) => a.event.label === s.action!.event.label));
    add(certain, 'restarted', 'restarted', r.from, r.at, r.at, `làm lại từ nhịp ${r.from}`, 'các nhịp đã làm được làm lại');
  }

  // missed steps, judged by the length of the run of them
  for (let k = 0; k < steps.length; k++) {
    if (steps[k].status !== 'missed') continue;
    let end = k;
    while (end + 1 < steps.length && (steps[end + 1].status === 'missed' || steps[end + 1].status === 'silent')) end++;
    const gone = steps.slice(k, end + 1).filter((s) => s.status === 'missed');
    const before = steps.slice(0, k).reverse().find((s) => s.action), after = steps.slice(end + 1).find((s) => s.action);
    const t0 = before?.action?.event.t ?? after?.action?.event.t ?? 0, t1 = after?.action?.event.t ?? t0;
    for (const s of gone) {
      const limb = s.step.kick ? 'kick' as const : 'arm' as const;
      const stray = techniques.some((t) => limbOf(t) === limb && t.t > t0 + REACH_S && t.t < t1 - REACH_S);
      const certain = gone.length <= MAX_AUTO_MISSED && Boolean(before && after) && locked(steps, k) && locked(steps, end)
        && expectedClass(s.step, limb) !== OTHER && !stray && visible(run, t0, t1, limb, null);
      add(certain, 'skipped', limb === 'kick' ? 'd03_13' : 'd03_08', s.step.index, t0, t1, `nhịp ${s.step.index}`,
        `không thấy ${pretty(limb === 'kick' ? s.step.kick! : s.step.arm!)}${gone.length > MAX_AUTO_MISSED ? `; mất ${gone.length} nhịp liền` : ''}`);
    }
    k = end;
  }
  return out;
}
