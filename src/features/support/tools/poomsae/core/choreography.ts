// Grades a run against the choreography of one form, following the reference site's alignment: cut the run at quiet
// moments, assign consecutive counts to the pieces by dynamic programming, then compare moves and stances per count.
import type { Run, Joints } from './skeleton';
import type { StanceView } from './stance-view';
import type { Technique } from './techniques';
import { classifyStance } from './stance';
import { liftedMask } from './live';
import { sideOn } from './limbs';
import type { StanceName } from './stance';
import { jointAngle as angle, median } from './geometry';
import { isKick } from './forms';
import type { Count, ExpectedMove, Family, PoomsaeForm } from './forms';

export interface CountResult { c: number; t0: number; t1: number; status: 'match' | 'close' | 'differs' | 'unseen' | 'swapped'; expected: StanceName | null; found: StanceName; sure: boolean; expectedLead?: 'L' | 'R' | null; foundLead?: 'L' | 'R' | null; wrongLead?: boolean; wrongMove: boolean; swappedWith?: number; /** The camera can tell walking stances apart here (it sees depth), or the stance read is a certain horse stance. */ readable?: boolean; /** Which hand movements stood for the expected ones. */ picks?: { t: number; tip: string; fam: Family; /** Everything the count asks of the hands. */ among: Family[] }[]; /** The kicks that stood for the expected ones, where they were another kick or the other leg. */ wrongKicks?: { t: number; t1: number; fault: 'kind' | 'leg'; fam: Family; side: 'L' | 'R' | null }[] }
export interface FormResult { id: string; name: string; counts: CountResult[]; skipped: number[]; total: number; /** share of seen counts that match or come close */ share: number }

const TIPS = ['wristL', 'wristR', 'ankleL', 'ankleR'] as const;
type Tip = (typeof TIPS)[number];

interface Series { t: number[]; act: number[]; tip: Record<Tip, number[]>; heading: number[] }

function activity(r: Run): Series {
  const n = r.joints.length;
  const tip: Record<Tip, number[]> = { wristL: [], wristR: [], ankleL: [], ankleR: [] };
  const raw: number[] = [];
  const rel = (k: number, j: Tip) => { const a = r.joints[k][j], p = r.joints[k].pelvis; return [a.x - p.x, a.y - p.y, a.z - p.z]; };
  for (let k = 0; k < n; k++) {
    const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1), dt = (b - a) / r.rate || 1;
    const v = TIPS.map((j) => { const p = rel(a, j), q = rel(b, j); return Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) / dt; });
    TIPS.forEach((j, i) => tip[j].push(v[i]));
    const root = Math.hypot(r.root[b][0] - r.root[a][0], r.root[b][1] - r.root[a][1]) / dt;
    raw.push(0.6 * Math.max(v[0], v[1]) + 0.8 * Math.max(v[2], v[3]) + 1.2 * root + 0.3 * Math.abs(r.heading[b] - r.heading[a]) / dt);
  }
  const w = Math.max(1, Math.round(0.1 * r.rate));
  const act = raw.map((_, k) => { const s = raw.slice(Math.max(0, k - w), k + w + 1); return s.reduce((x, y) => x + y, 0) / s.length; });
  return { t: raw.map((_, k) => r.t0 + k / r.rate), act, tip, heading: r.heading };
}

/** Quiet moments that can end a count. */
function cutPoints(s: Series, rate: number): { i: number; depth: number }[] {
  const n = s.act.length, near = Math.max(2, Math.round(0.2 * rate)), far = Math.round(1.5 * rate);
  const found: { i: number; depth: number }[] = [];
  for (let k = 0; k < n; k++) {
    let low = true;
    for (let j = Math.max(0, k - near); j <= Math.min(n - 1, k + near) && low; j++) if (s.act[j] < s.act[k] || (s.act[j] === s.act[k] && j < k)) low = false;
    const edge = k === 0 || k === n - 1;
    if (!low && !edge) continue;
    let before = 0, after = 0;
    for (let j = Math.max(0, k - far); j < k; j++) before = Math.max(before, s.act[j]);
    for (let j = k + 1; j <= Math.min(n - 1, k + far); j++) after = Math.max(after, s.act[j]);
    const depth = Math.min(before, after) - s.act[k];
    if (depth > 0.35 || edge) found.push({ i: k, depth: Math.max(0, depth) });
  }
  const out: typeof found = [];
  for (const c of found) {
    const last = out[out.length - 1];
    if (last && s.t[c.i] - s.t[last.i] < 0.25) { if (s.act[c.i] < s.act[last.i]) out[out.length - 1] = c; } else out.push(c);
  }
  return out;
}

/** Best assignment of consecutive counts to consecutive pieces. `first` = index of the count the run starts with. */
function align(s: Series, counts: Count[], rate: number, kickTimes: number[]): { first: number; cuts: number[] } | null {
  const cuts = cutPoints(s, rate), N = counts.length, L = cuts.length;
  if (L < 2) return null;
  const at = (j: number) => s.t[cuts[j].i];
  const busy = [0];
  for (let k = 1; k < s.act.length; k++) busy.push(busy[k - 1] + Math.max(0, s.act[k] - 1.2) / rate);
  const total = busy[busy.length - 1];
  const cost = (m: number, j: number, k: number) => {
    const count = counts[m], a = cuts[j].i, b = cuts[k].i, dur = s.t[b] - s.t[a];
    let c = 0.6 + 0.15 * Math.abs(Math.log(Math.max(0.1, dur) / 1.6)) - 0.6 * Math.min(3, cuts[k].depth);
    if (dur < 0.3) c += 5;
    if (dur > 3.5) c += 0.5 * (dur - 3.5);
    let peak = 0, foot = 0;
    for (let i = a; i <= b; i++) { peak = Math.max(peak, s.act[i]); foot = Math.max(foot, s.tip.ankleL[i], s.tip.ankleR[i]); }
    if (peak < 0.8) c += 1.5;
    const want = count.kicks.length, got = kickTimes.filter((t) => t > s.t[a] && t <= s.t[b]).length;
    if (want > 0 && foot < 3.5) c += 1.5 * Math.min(2, want);
    if (want === 0 && foot > 7) c += 0.6;
    c += 1.2 * Math.max(0, want - got) + Math.max(0, got - want);
    const turned = (Math.abs(s.heading[b] - s.heading[a]) * 180) / Math.PI;
    if (count.turn !== null && Math.abs(count.turn) >= 90 && turned < 45) c += 0.5;
    if (!count.turn && turned > 135) c += 0.3;
    return c;
  };
  const best = Array.from({ length: N + 1 }, () => new Array<number>(L).fill(Infinity));
  const back = Array.from({ length: N + 1 }, () => new Array<number>(L).fill(-1));
  for (let m = 0; m <= N; m++) {
    for (let j = 0; j < L; j++) {
      let v = 0.8 * busy[cuts[j].i] + 0.25 * m, from = -2;
      if (m > 0) {
        for (let i = j - 1; i >= 0 && at(j) - at(i) <= 6; i--) {
          if (best[m - 1][i] === Infinity) continue;
          const x = best[m - 1][i] + cost(m - 1, i, j);
          if (x < v) { v = x; from = i; }
        }
      }
      best[m][j] = v;
      back[m][j] = from;
    }
  }
  let bm = -1, bj = -1, bv = Infinity;
  for (let m = 1; m <= N; m++) {
    for (let j = 0; j < L; j++) {
      if (back[m][j] === -2) continue;
      const v = best[m][j] + 0.5 * (total - busy[cuts[j].i]) + 0.25 * (N - m);
      if (v < bv) { bv = v; bm = m; bj = j; }
    }
  }
  if (bm < 0) return null;
  const path: number[] = [];
  for (;;) {
    path.push(cuts[bj].i);
    const from = back[bm][bj];
    if (from === -2) break;
    bj = from;
    bm--;
  }
  return { first: bm, cuts: path.reverse() };
}

const FAMILY_OF: Record<Technique['name'], Family> = {
  araeMakki: 'blockLow', momtongMakki: 'blockMid', eolgulMakki: 'blockHigh', momtongJireugi: 'punchMid', eolgulJireugi: 'punchHigh',
  chigi: 'strike', apChagi: 'kickFront', yeopChagi: 'kickSide', dollyoChagi: 'kickRound',
};
export const familyOf = (t: Technique): Family => (t.name === 'momtongMakki' && t.dir ? (t.dir === 'an' ? 'blockIn' : 'blockOut') : FAMILY_OF[t.name]);
const RELATED: [Family, Family][] = [['blockMid', 'blockIn'], ['blockMid', 'blockOut'], ['punchMid', 'punchHigh'], ['blockIn', 'blockOut']];
export function similarity(a: Family, b: Family): number {
  if (a === b) return 1;
  if (RELATED.some(([x, y]) => (a === x && b === y) || (a === y && b === x))) return 0.5;
  return a === 'other' || b === 'other' ? 0.25 : 0;
}
const baseOf = (f: Family) => (f.startsWith('block') ? 'block' : f.startsWith('punch') ? 'punch' : f);

/** What the pose of the arms says about an expected hand move, at the middle of the count. */
function evidence(fam: Family, frames: Joints[]): 'shows' | 'contradicts' | 'unclear' {
  if (!frames.length) return 'unclear';
  const j = frames[Math.floor(frames.length / 2)];
  const sides = ['L', 'R'] as const;
  const low = (margin: number) => sides.some((s) => {
    const w = j[`wrist${s}`], hip = j[`hip${s}`], sh = j[`shoulder${s}`];
    return w.y < sh.y - margin && Math.hypot(w.x - hip.x, w.z - hip.z) > 0.15 && angle(sh, j[`elbow${s}`], w) >= 135;
  });
  const out = () => sides.some((s) => { const w = j[`wrist${s}`]; return w.y > j[`shoulder${s}`].y - 0.25 && Math.hypot(w.x - j.chest.x, w.z - j.chest.z) > 0.3; });
  const high = () => sides.some((s) => j[`wrist${s}`].y > j.head.y - 0.05);
  switch (fam) {
    case 'blockLow': return low(0.22) ? 'shows' : out() ? 'contradicts' : 'unclear';
    case 'punchMid': case 'punchHigh': case 'blockMid': case 'blockIn': case 'blockOut': return out() ? 'shows' : low(0.35) ? 'contradicts' : 'unclear';
    case 'blockHigh': return high() ? 'shows' : low(0.35) ? 'contradicts' : 'unclear';
    default: return 'shows';
  }
}

const WALKING: StanceName[] = ['apSeogi', 'apKubi', 'dwitKubi', 'beom'];

interface Piece { from: number; to: number; frames: Joints[]; result: CountResult; hand: Family | null }

export function gradeForm(r: Run, view: StanceView, viewStanding: number, form: PoomsaeForm, techniques: (Technique & { t1?: number })[], without: number[] = []): FormResult | null {
  const counts = form.counts.filter((c) => !without.includes(c.c));
  if (!counts.length || r.joints.length < 8) return null;
  const s = activity(r);
  const kickTimes = techniques.filter((t) => t.limb === 'leg').map((t) => t.t);
  const found = align(s, counts, r.rate, kickTimes);
  if (!found || found.cuts.length - 1 < Math.min(4, counts.length)) return null;
  const used = new Set<Technique>();
  const lifted = liftedMask(r);
  const pieces: Piece[] = counts.slice(found.first, found.first + found.cuts.length - 1).map((count, i) => {
    const a = found.cuts[i], b = found.cuts[i + 1];
    let peak = 0;
    for (let k = a; k <= b; k++) peak = Math.max(peak, s.act[k]);
    // the still part around the end of the count, where the stance is read
    let lo = b, hi = b;
    while (lo > a && s.act[lo - 1] < 1 && s.t[b] - s.t[lo - 1] <= 0.2) lo--;
    while (hi < s.t.length - 1 && s.act[hi + 1] < 1 && s.t[hi + 1] - s.t[b] <= 0.8) hi++;
    if (s.t[hi] - s.t[lo] < 0.2) {
      lo = Math.max(a, b - Math.round(0.1 * r.rate));
      while (hi < s.t.length - 1 && s.t[hi] - s.t[lo] < 0.25) hi++;
    }
    const frames = r.joints.slice(lo, hi + 1);
    const depthSeen = sideOn(r, lo, hi), stance = classifyStance(view.joints.slice(lo, hi + 1), median(view.heading.slice(lo, hi + 1)), viewStanding, undefined, undefined, undefined, depthSeen, view.footUnit, undefined, undefined, r.image?.slice(lo, hi + 1), view.groundPlane, view.footUnitInfo);
    // a leg in the air cannot be read as a stance
    if (lifted.slice(lo, hi + 1).filter(Boolean).length > 0.3 * (hi - lo + 1)) stance.sure = false;
    const inside = techniques.filter((t) => !used.has(t) && t.t > s.t[a] - 0.05 && t.t <= s.t[b] + 0.25);
    let matched = 0, partly = 0, clash = false;
    const picks: NonNullable<CountResult['picks']> = [];
    const wrongKicks: NonNullable<CountResult['wrongKicks']> = [];
    const expected: ExpectedMove[] = [...count.kicks, ...count.hands];
    for (const move of expected) {
      let pick: Technique | null = null, score = 0;
      for (const t of inside) {
        if (used.has(t) || (t.limb === 'leg') !== isKick(move.fam)) continue;
        let v = similarity(move.fam, familyOf(t)) || 0.2;
        if (move.side && move.side !== (t.tip.endsWith('L') ? 'L' : 'R')) v *= 0.7;
        if (t.limb === 'leg') v *= 0.6 + 0.4 * Math.min(1, t.height / 1.2);
        if (v > score) { score = v; pick = t; }
      }
      const seen = isKick(move.fam) ? 'unclear' : evidence(move.fam, frames);
      if (pick) {
        used.add(pick);
        const hand = pick.tip.endsWith('L') ? 'L' : 'R';
        if (pick.limb === 'arm' && (!move.side || move.side === hand)) picks.push({ t: pick.t, tip: pick.tip, fam: move.fam, among: count.hands.map((h) => h.fam) });
        if (pick.limb === 'leg' && pick.nameSure) {
          const fault = familyOf(pick) !== move.fam ? 'kind' as const : move.side && move.side !== hand ? 'leg' as const : null;
          if (fault) wrongKicks.push({ t: pick.t, t1: (pick as { t1?: number }).t1 ?? pick.tHold, fault, fam: move.fam, side: move.side });
        }
        const similar = similarity(move.fam, familyOf(pick));
        if (similar >= 0.5 || isKick(move.fam) || seen === 'shows') matched++;
        else {
          partly++;
          clash ||= seen === 'contradicts' && similar === 0 && baseOf(move.fam) !== baseOf(familyOf(pick));
        }
      } else {
        // no technique was detected for it: a limb that clearly moved still counts as an attempt
        const limbs: Tip[] = isKick(move.fam) ? ['ankleL', 'ankleR'] : ['wristL', 'wristR'];
        const tips = move.side ? [limbs[move.side === 'L' ? 0 : 1]] : limbs;
        const top = Math.max(0, ...tips.map((tip) => Math.max(...s.tip[tip].slice(a + 1, b + 1), 0)));
        if (top >= (isKick(move.fam) ? 2.5 : 1.5)) { if (seen === 'shows') matched++; else partly++; }
      }
    }
    const moves = expected.length ? (matched + 0.5 * partly) / expected.length : 1;
    const want = count.stance;
    const fits = !want ? 1 : stance.name === want ? 1 : stance.sure ? (WALKING.includes(want) && WALKING.includes(stance.name) ? 0.5 : 0.3) : 0.6;
    const status: CountResult['status'] = peak < 0.8 && !inside.length ? 'unseen' : fits >= 0.9 && moves >= 0.9 ? 'match' : fits >= 0.5 && moves >= 0.5 ? 'close' : 'differs';
    const hand = count.hands[0]?.fam ?? null;
    return {
      from: a, to: b, frames, hand,
      result: { c: count.c, t0: s.t[lo], t1: s.t[hi], status, expected: want, found: stance.name, sure: stance.sure, expectedLead: count.lead, foundLead: stance.lead, wrongLead: Boolean(count.lead && stance.lead && stance.sure && stance.lead !== count.lead), wrongMove: status !== 'unseen' && fits >= 0.9 && matched === 0 && clash,
        readable: (depthSeen && Math.abs(Math.sin(median(view.heading.slice(lo, hi + 1)))) >= 0.75) || (stance.name === 'juchum' && stance.sure && Math.min(stance.frontKnee, stance.backKnee) < 155), picks, ...(wrongKicks.length ? { wrongKicks } : {}) },
    };
  });
  markSwaps(pieces);

  // a count the athlete left out shows as every later piece fitting the next count better
  if (!without.length) {
    const skip = findSkip(counts, pieces);
    if (skip !== null) {
      const again = gradeForm(r, view, viewStanding, form, techniques, [skip]);
      if (again && again.counts.length >= pieces.length - 1) return { ...again, skipped: [skip], total: form.counts.length };
    }
  }
  const seen = pieces.filter((p) => p.result.status !== 'unseen');
  const good = seen.filter((p) => p.result.status === 'match' || p.result.status === 'close').length;
  return { id: form.id, name: form.name, counts: pieces.map((p) => p.result), skipped: without, total: form.counts.length, share: seen.length ? good / seen.length : 0 };
}

/** Two neighbouring counts done in each other's place. */
function markSwaps(pieces: Piece[]): void {
  for (let i = 0; i + 1 < pieces.length; i++) {
    const a = pieces[i], b = pieces[i + 1];
    if (b.result.c !== a.result.c + 1 || !a.hand || !b.hand || a.result.swappedWith !== undefined || baseOf(a.hand) === baseOf(b.hand) || a.result.status === 'unseen' || b.result.status === 'unseen') continue;
    const missing = evidence(a.hand, a.frames) !== 'shows' && evidence(b.hand, b.frames) !== 'shows';
    const crossed = evidence(b.hand, a.frames) === 'shows' && evidence(a.hand, b.frames) === 'shows';
    if (!missing || !crossed) continue;
    a.result.swappedWith = b.result.c;
    b.result.swappedWith = a.result.c;
    a.result.status = b.result.status = 'swapped';
    a.result.wrongMove = b.result.wrongMove = false;
  }
}

function findSkip(counts: Count[], pieces: Piece[]): number | null {
  const index = new Map(pieces.map((p, i) => [p.result.c, i]));
  const fit = (count: Count, p: Piece) => {
    const hand = count.hands[0];
    const seen = hand ? evidence(hand.fam, p.frames) : 'unclear';
    const stance = !count.stance ? 0 : count.stance === p.result.found ? 0.5 : p.result.sure ? -0.5 : 0;
    return (seen === 'shows' ? 1 : seen === 'contradicts' ? -1 : 0) + stance;
  };
  let best: { c: number; gain: number } | null = null;
  for (let i = 1; i + 4 <= counts.length; i++) {
    let gain = 0, complete = true;
    for (let k = i; k < counts.length; k++) {
      const at = index.get(counts[k].c);
      if (at === undefined || at + 1 >= pieces.length) { complete = false; break; }
      gain += fit(counts[k], pieces[at + 1]) - fit(counts[k], pieces[at]);
    }
    if (complete && gain >= 3 && (!best || gain > best.gain)) best = { c: counts[i].c, gain };
  }
  return best ? best.c : null;
}
