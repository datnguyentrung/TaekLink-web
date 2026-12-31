// Port of the Poomsae analysis spec (see docs: analysis/algorithms/poomsae-analysis.md) into TaekLink. Algorithm unchanged; module layout is TaekLink-owned.
import type { Run } from './skeleton';
import { findHolds, findSoftHolds, findCranes, findWobble } from './holds';
import { FOOT, classifyStance, estimateHeelBaseline, standingPelvisY } from './stance';
import type { StanceName } from './stance';
import type { ScoringViewMode } from './stance-spec';
import type { KneeRead, StanceIssue, StanceResult } from './stance';
import { limbAngles, shownAngle, sideOn, rearToeTurn, MIN_VIS } from './limbs';
import { detectArmTechniques, detectKicks, judgeArm } from './techniques';
import type { Technique } from './techniques';
import { presentationScore, swayCm } from './presentation';
import type { Presentation } from './presentation';
import { median } from './geometry';
import { MINOR, applyLevels, buildDeductions, formDeductions, gazeDeductions, offLineDeductions, totalPoints } from './deductions';
import { gradeForm } from './choreography';
import { adjudicate, formResult } from './model/adjudicate';
import { stanceNameOf } from './model/label-map';
import { techniqueAt } from './model/names';
import { STANCE_SPECS, computeStanceTolerance } from './stance-spec';
import { isDetectEnabled } from './rules';
import type { ModelGrading } from './model/adjudicate';
import type { FormResult } from './choreography';
import type { Family } from './forms';
import type { PoomsaeForm } from './forms';
import type { Deduction } from './deductions';
import { accuracyScore } from './presentation';
import { DEFAULT_RULES, activeParam, levelOf, noiseCm, noiseDeg, stanceTolerancePct } from './rules';
import type { ScoringRules } from './rules';
import { heelTurns } from './feet';
import { liftedMask, liveFrames } from './live';
import { legScale, stanceView } from './stance-view';
import type { StanceView } from './stance-view';
import type { AthleteCalibration, FootUnitEstimate, GroundPlane } from './stance-measurement';
import type { LiveFrame } from './live';

/** A back toe turned past this (deg), read from the picture, is offered for review. */
const SPLAYED_TOE_DEG = 50;

export interface HoldReport { t0: number; t1: number; /** Start of the settled part, after the accompanying technique has stopped. */ tStable?: number; /** The frame the stance faults refer to. */ tJudge?: number; heading: number; judged: boolean; soft: boolean; stance: StanceResult; sway: number | null; rock: number | null }
export interface PoomsaeReport { /** The limits and prices this run was scored with. Absent in records saved before they could be changed. */ rules?: ScoringRules; /** Name of that rule set. */ ruleSet?: string; /** The form that was chosen for this run, even when the video could not be aligned with it. */ formName?: string; /** Alignment with the chosen form, when one was chosen and the run could be aligned. */ form?: FormResult; t0: number; rate: number; duration: number; standingPelvis: number; techniques: (Technique & { t1?: number })[]; holds: HoldReport[]; presentation: Presentation; deductions: Deduction[]; accuracy: number; /** Per-frame measurements for the review overlay; only filled when requested. */ live: LiveFrame[]; /** Faults the model suggests but that are not certain enough to charge. */ pending?: Deduction[]; /** Steps of the form that could be read, when graded with the model. */ formCoverage?: { read: number; total: number }; /** Another form, or a mirrored video, explains the movements better. */ formWarning?: { name: string; mirrored: boolean }; /** Share of movements that are what the form asks, when graded with the model. */ formAgreement?: number; /** Time of live[0] when it differs from t0. */ liveT0?: number; /** Standing pelvis height in the stance view (see stance-view.ts). */ stanceStanding?: number; /** Adaptive Foot Unit metadata for diagnostics. */ footUnitInfo?: FootUnitEstimate; /** Hip-invariant ground plane metadata for diagnostics. */ groundPlane?: GroundPlane; /** Mean share of applicable stance criteria that were observable (`0..1`). */ measurementCoverage?: number; notes: string[] }

const NAME_OF: Partial<Record<Family, string>> = { blockLow: 'araeMakki', blockMid: 'momtongMakki', blockIn: 'momtongMakki', blockOut: 'momtongMakki', blockHigh: 'eolgulMakki', punchMid: 'momtongJireugi', punchHigh: 'eolgulJireugi', strike: 'chigi' };
/** Share of counts that must fit before the form may settle a doubtful technique name. */
const ADOPT_SHARE = 0.8;
/** Elbow from which the other arm counts as striking rather than pulling. */
const STRIKING_EXT = 150;

/** In a running analysis, how long a movement must have been over before it is faulted. */
const RUNNING_MARGIN_S = 0.3;

/** Faults of the hand that does not strike or block (canonical d01_21). */
const OTHER_HAND = ['d01_21', 'noHikite', 'hikiteHeight', 'handLoose'];
/** Front and rear foot at least this far apart in depth (m) to tell which leg is behind when the camera faces the athlete. */
const DEPTH_STEP = 0.3;

/** The count of the form that shares the most time with t0..t1. */
function countAt(graded: FormResult, t0: number, t1: number) {
  const shared = (c: { t0: number; t1: number }) => Math.min(c.t1, t1) - Math.max(c.t0, t0);
  return graded.counts.filter((c) => shared(c) > 0).sort((a, b) => shared(b) - shared(a))[0];
}

/** The stance the form asks for at frames k0..k1, once the run is known to follow it. */
function expectedAt(graded: FormResult | null, r: Run, k0: number, k1: number) {
  return graded && graded.share >= ADOPT_SHARE ? countAt(graded, r.t0 + k0 / r.rate, r.t0 + k1 / r.rate)?.expected ?? null : null;
}

/** Distance between the ankles across the picture in foot lengths, sized by the trunk: the least the stance can measure. */
function pictureLength(r: Run, k0: number, k1: number, footUnit = FOOT): number | null {
  if (!r.world || !r.image) return null;
  const scale = legScale(r.world), feet: number[] = [];
  for (let k = k0; k <= k1; k++) {
    const p = r.image[k], w = r.world[k];
    if (!p?.length || [11, 12, 23, 24, 27, 28].some((i) => w[i * 4 + 3] < MIN_VIS)) continue;
    const trunk = (v: number[], n: number) => Math.hypot(...Array.from({ length: Math.min(n, 3) - (n === 3 ? 1 : 0) }, (_, c) => (v[11 * n + c] + v[12 * n + c] - v[23 * n + c] - v[24 * n + c]) / 2));
    feet.push(((Math.abs(p[27 * 3] - p[28 * 3]) / trunk(p, 3)) * trunk(w, 4) * scale) / footUnit);
  }
  return feet.length >= 3 ? median(feet) : null;
}

/** Weight share the picture and the 3D reading may be wrong by. */
const WEIGHT_NOISE = 0.05;
/** Feet at least this far apart on the picture, against the ankle-to-shoulder height, to read the weight between them. */
const FEET_APART = 0.35;

/** Rough turn to the side (sine of the yaw) for the weight; whether the feet really show apart is read on the picture. */
const SIDE_YAW = 0.5;

/** Share of the way from the rear to the front ankle at which the hips sit on the picture; null when the feet do not show apart. */
function pictureWeight(r: Run, k0: number, k1: number, lead: 'L' | 'R'): number | null {
  const shares: number[] = [];
  const [front, rear] = lead === 'L' ? [27, 28] : [28, 27];
  for (let k = k0; k <= k1; k++) {
    const p = r.image?.[k], w = r.world?.[k];
    if (!p?.length || !w || [23, 24, 27, 28].some((i) => w[i * 4 + 3] < MIN_VIS)) continue;
    const x = (i: number) => p[i * 3], y = (i: number) => p[i * 3 + 1];
    const height = Math.abs((y(27) + y(28)) / 2 - (y(11) + y(12)) / 2), spread = x(front) - x(rear);
    if (Math.abs(spread) >= FEET_APART * height) shares.push(((x(23) + x(24)) / 2 - x(rear)) / spread);
  }
  return shares.length >= Math.max(3, (k1 - k0 + 1) / 2) ? median(shares) : null;
}

/**
 * The trunk half turned, as in dwit kubi, makes a stance unsure although its feet are seen side-on. When the form does not
 * ask for another stance there, what the side view does show is still judged: the weight, the rear knee of a back stance and a
 * walking stance that is too short. A fault only when the picture and the 3D reading agree on it.
 */
function sideAgainstForm(r: Run, view: StanceView, k0: number, k1: number, stance: StanceResult, knees: ReturnType<typeof readKnees>, graded: FormResult | null, rules: ScoringRules): StanceIssue[] {
  if (!graded || graded.share < ADOPT_SHARE) return [];
  if (Math.abs(Math.sin(median(view.heading.slice(k0, k1 + 1)))) < SIDE_YAW) return [];
  // the form's name first: with the weight on the wrong leg the stance itself is read as another one
  const count = countAt(graded, r.t0 + k0 / r.rate, r.t0 + k1 / r.rate), name = count?.expected ?? stance.name;
  if (!count) return [];
  // the user's stance tolerance widens these limits as it does the rest of the stance criteria
  const tol = computeStanceTolerance(stanceTolerancePct(rules));
  if (name === 'apSeogi') {
    const length = activeParam(rules, 'apSeogi.length'), shown = pictureLength(r, k0, k1, view.footUnit), long = shown === null ? Infinity : Math.max(shown, stance.length);
    if (!length || long >= length.min - Math.max(noiseCm(rules) / (FOOT * 100), tol.marginL(length.min))) return [];
    return [{ key: 'd01_01', value: Math.round(long * 10) / 10, ideal: [length.min, length.max], unit: 'foot' }];
  }
  const limit = ['apKubi', 'dwitKubi', 'beom'].includes(name) ? activeParam(rules, `${name}.weight`) : null;
  const step = median(view.joints.slice(k0, k1 + 1).map((j) => j.ankleL.z - j.ankleR.z));
  const out: StanceIssue[] = [], seen = pictureWeight(r, k0, k1, step >= 0 ? 'L' : 'R');
  if (seen === null) return [];
  const sit = name === 'dwitKubi' ? activeParam(rules, 'dwitKubi.backKnee') : null, rear = step >= 0 ? knees.R : knees.L;
  if (sit && rear && rear.bent > sit.max + Math.max(noiseDeg(rules), tol.marginDeg)) out.push({ key: 'd01_06', value: Math.round(rear.bent), ideal: [sit.min, sit.max], unit: 'deg' });
  if (!limit) return out;
  const slack = Math.max(WEIGHT_NOISE, tol.marginPct / 100);
  const low = Math.min(stance.weight, seen), high = Math.max(stance.weight, seen);
  const add = (key: string, value: number) => out.push({ key, value: Math.round(value * 100), ideal: [limit.min, limit.max], unit: 'pct' });
  if (low > limit.max / 100 + slack) add('d01_08', low);
  // only the front stance has a least share on the front leg
  if (name === 'apKubi' && high < limit.min / 100 - slack) add('d01_08', high);
  return out;
}

/** How far each knee got, straight and bent, over frames k0..k1. */
function readKnees(r: Run, k0: number, k1: number): Record<'L' | 'R', (KneeRead & { straightAt: number; bentAt: number }) | null> {
  const of = (side: 'L' | 'R') => {
    const joint = side === 'L' ? 'kneeL' as const : 'kneeR' as const;
    let read: (KneeRead & { straightAt: number; bentAt: number }) | null = null;
    const shown: number[] = [];
    for (let k = k0; k <= k1; k++) {
      const x = limbAngles(r, k, joint);
      if (x.vis < MIN_VIS) continue;
      shown.push(shownAngle(r, k, joint));
      read ??= { straight: x.straight, bent: x.bent, shown: 0, straightAt: k, bentAt: k };
      if (x.straight > read.straight) { read.straight = x.straight; read.straightAt = k; }
      if (x.bent < read.bent) { read.bent = x.bent; read.bentAt = k; }
    }
    if (read) read.shown = median(shown);
    return read;
  };
  return { L: of('L'), R: of('R') };
}

/**
 * A stance the camera cannot tell apart is not judged, except for what it still shows: when the form asks for a straight leg
 * and both the picture and the 3D reading say it is clearly bent, that is a fault whatever the length of the stance.
 */
function bentAgainstForm(r: Run, view: StanceView, k0: number, k1: number, knees: ReturnType<typeof readKnees>, graded: FormResult | null, rules: ScoringRules): StanceIssue[] {
  if (!graded || graded.share < ADOPT_SHARE) return [];
  const count = countAt(graded, r.t0 + k0 / r.rate, r.t0 + k1 / r.rate);
  const limit = count?.expected === 'apKubi' ? activeParam(rules, 'apKubi.backKnee') : count?.expected === 'apSeogi' ? activeParam(rules, 'apSeogi.knee') : null;
  if (!count || !limit) return [];
  const step = median(view.joints.slice(k0, k1 + 1).map((j) => j.ankleL.z - j.ankleR.z));
  if (count.expected === 'apKubi' && Math.abs(step) < DEPTH_STEP) return [];
  const legs = count.expected === 'apSeogi' ? [knees.L, knees.R] : [step > 0 ? knees.R : knees.L];
  const worst = legs.filter((k) => k !== null).sort((a, b) => a.straight - b.straight)[0];
  if (!worst || worst.straight >= limit.min - noiseDeg(rules) - (activeParam(rules, 'camera.clearDeg')?.max ?? 0)) return [];
  return [{ key: count.expected === 'apSeogi' ? 'd01_05' : 'd01_06', value: Math.round(worst.straight), ideal: [limit.min, limit.max], unit: 'deg' }];
}

/** Full single-athlete poomsae analysis of a retargeted run. Accuracy cannot be scored without the form's choreography. */
/** head: per-frame head yaw (rad, same convention as Run.heading) or null when not visible; aligned with r.joints. */
export function analyzeRun(r: Run, withLive = false, poomsae: PoomsaeForm | null = null, rules: ScoringRules = DEFAULT_RULES, running = false, viewMode?: ScoringViewMode, calibration?: AthleteCalibration, model: ModelGrading | null = null): PoomsaeReport {
  // a fault priced 0 is not reported anywhere, not on the overlay either
  const counted = <T extends { key: string }>(issues: T[]) => issues.filter((i) => levelOf(rules, i.key) > 0);
  const stand = standingPelvisY(r.joints.map((j) => j.pelvis.y));
  const lifted = liftedMask(r);
  const view = stanceView(r, calibration, lifted), viewStand = standingPelvisY(view.joints.map((j) => j.pelvis.y));
  const kicks = detectKicks(r, stand, rules, view.footUnit, model ? (tip, t) => techniqueAt(model, 'kick', tip, t)?.name ?? null : undefined);
  const armsRaw = detectArmTechniques(r, rules).filter((a) => !kicks.some((k) => a.t >= k.t0 && a.t <= k.t1 - 0.03)).sort((a, b) => a.t - b.t);
  // both hands within 0.1 s: keep the faster one and drop its hikite fault (the other hand is doing the strike/pull)
  const merged: Technique[] = [];
  const strikingPartner = new Set<Technique>();
  for (const p of armsRaw) {
    const i = merged.findIndex((s) => s.tip !== p.tip && Math.abs(s.t - p.t) < 0.1);
    if (i < 0) { merged.push(p); continue; }
    const w = p.speed > merged[i].speed ? p : merged[i];
    w.issues = w.issues.filter((x) => !OTHER_HAND.includes(x.key));
    merged[i] = w;
  }
  // drop a technique when a clearly stronger one (1.5x speed) starts right after it (<0.2 s): it is the wind-up of that technique
  const arms = merged.filter((p) => !merged.some((n) => n !== p && n.t0 >= p.t - 0.05 && n.t0 - p.t < 0.2 && n.speed > p.speed * 1.5));
  // while the other arm is stretched out in a strike of its own it is not a pulling hand (double blocks, simultaneous strikes).
  // A hand that merely stopped in the wrong place stays bent, and is still judged.
  for (const a of arms) if (arms.some((b) => b.tip !== a.tip && b.extension >= STRIKING_EXT && a.t <= b.tHold && b.t <= a.tHold)) strikingPartner.add(a);
  // every limb movement the skeleton found, for timing checks; those listed and judged are the ones the model saw too
  const moved = [...arms, ...kicks].sort((a, b) => a.t - b.t);
  const techniques = model ? moved.filter((t) => techniqueAt(model, t.limb === 'leg' ? 'kick' : 'arm', t.tip, t.t)) : moved;
  if (model) for (const t of arms) {
    const named = techniqueAt(model, 'arm', t.tip, t.t);
    if (!named) continue;
    t.name = named.name;
    delete t.dir;
    t.confident = named.agrees;
    judgeArm(r, t, rules);
    if (merged.some((s) => s !== t && s.tip !== t.tip && Math.abs(s.t - t.t) < 0.1)) t.issues = t.issues.filter((x) => !OTHER_HAND.includes(x.key));
  }
  // with the model's reading, the CSV form and the whole-performance alignment replace the skeleton-only grading
  const graded = model ? formResult(model, techniques) : poomsae ? gradeForm(r, view, viewStand, poomsae, techniques) : null;
  if (!model && graded && graded.share >= ADOPT_SHARE) {
    for (const pick of graded.counts.flatMap((c) => c.picks ?? [])) {
      const t = arms.find((a) => a.tip === pick.tip && a.t === pick.t), name = NAME_OF[pick.fam];
      // never over a certain name, that would hide a wrong movement; unless only the elbow or the height sets the two
      // apart: then it is the expected technique done badly
      if (!t || !name || (t.confident && (t.name === name || !t.elbowNames?.includes(name) && !(t.name === 'araeMakki' && !pick.among.includes('blockLow') && (name === 'momtongMakki' || name === 'chigi'))))) continue;
      if (t.name !== name) { t.name = name; delete t.dir; }
      t.confident = true;
      judgeArm(r, t, rules);
      if (merged.some((s) => s !== t && s.tip !== t.tip && Math.abs(s.t - t.t) < 0.1)) t.issues = t.issues.filter((x) => !OTHER_HAND.includes(x.key));
    }
  }
  for (const t of techniques) t.issues = counted(strikingPartner.has(t) ? t.issues.filter((x) => !OTHER_HAND.includes(x.key)) : t.issues);
  const holds: HoldReport[] = [];
  const strict = findHolds(r), at = (t: number) => Math.round((t - r.t0) * r.rate);
  const kickWindows = kicks.map((k) => ({ k0: at(k.t0 - 0.1), k1: at((k as { t1: number }).t1 + 0.15) }));
  const cranes = findCranes(r).filter((c) => !kickWindows.some((w) => c.k0 <= w.k1 && c.k1 >= w.k0));
  const soft = findSoftHolds(r, [...strict, ...cranes], kicks.map((k) => ({ k0: at(k.t0), k1: at((k as { t1: number }).t1) })));
  const read = [...strict.map((s) => ({ ...s, crane: undefined as 'L' | 'R' | undefined, soft: false })), ...soft.map((s) => ({ ...s, crane: undefined as 'L' | 'R' | undefined, soft: true })), ...cranes.map((c) => ({ k0: c.k0, k1: c.k1, crane: c.stand, soft: false }))];
  // graded with the model, the stances are the model's own segments, measured over the part it calls held; the skeleton
  // decides neither where a stance is nor what it is
  const spans: ((typeof read)[number] & { named?: StanceName })[] = !model ? read : model.stances.flatMap((e) => {
    const named = stanceNameOf(e.label), k1 = Math.min(r.joints.length - 1, at(e.t1));
    const k0 = Math.max(0, at(e.t0), Math.min(at(e.t), k1 - Math.round(r.rate * 0.3)));
    return named && isDetectEnabled(rules, named) && k1 > k0 ? [{ k0, k1, named, crane: undefined, soft: false }] : [];
  });
  const footUnit = view.footUnit;
  const heelBaseline = estimateHeelBaseline(view.joints, footUnit, 0.7, lifted);
  for (const s of spans) {
    // no stance while a leg is kicking (a hakdari hold stands on one leg on purpose)
    if (!model && !s.crane && lifted.slice(s.k0, s.k1 + 1).filter(Boolean).length > 0.2 * (s.k1 - s.k0 + 1)) continue;
    const heading = median(r.heading.slice(s.k0, s.k1 + 1));
    // the step is still landing until the technique that came with it has stopped: judge only what follows
    const settle = Math.round(r.rate * 0.15);
    const k0 = techniques.reduce((k, t) => { const stop = at(t.t); return stop >= s.k0 - Math.round(r.rate * 0.4) && stop <= s.k1 - settle ? Math.max(k, stop) : k; }, s.k0);
    const knees = readKnees(r, k0, s.k1);
    const classify = (using: ScoringRules) => classifyStance(
      view.joints.slice(k0, s.k1 + 1),
      median(view.heading.slice(k0, s.k1 + 1)),
      viewStand,
      s.crane,
      using,
      knees,
      sideOn(r, k0, s.k1),
      footUnit,
      viewMode,
      heelBaseline,
      r.image?.slice(k0, s.k1 + 1),
      view.groundPlane,
      view.footUnitInfo,
    );
    let stance = classify(rules);
    // graded with the model, the skeleton only measures the stance the model named
    if (s.named) stance = { ...classify({ ...rules, detect: Object.fromEntries(Object.keys(STANCE_SPECS).map((n) => [n, n === s.named])) }), sure: true, byModel: true };
    // only a loosely matching stance is named but never deducted
    // measured against the stance the model read; whether it is the one the form asks for is the adjudication's matter
    const against: FormResult | null = s.named && graded ? { ...graded, share: 1, counts: [{ c: 0, t0: r.t0 + k0 / r.rate, t1: r.t0 + s.k1 / r.rate, status: 'match', expected: s.named, found: s.named, sure: true, expectedLead: null, foundLead: null, wrongMove: false }] } : graded;
    const strictFaults = () => [...bentAgainstForm(r, view, k0, s.k1, knees, against, rules), ...sideAgainstForm(r, view, k0, s.k1, stance, knees, against, rules)];
    if (model) {
      // only a clear fault of the named stance is charged; the rest of the measures are offered to a person
      const clear = strictFaults();
      stance.issues = counted([...clear, ...stance.issues.filter((i) => !clear.some((x) => x.key === i.key)).map((i) => ({ ...i, suggest: true }))]);
    } else {
      stance.issues = counted(stance.sure && !(stance.name === 'naranhi' && expectedAt(graded, r, k0, s.k1) === 'apSeogi') ? stance.issues : strictFaults());
    }
    // a back foot splayed in the short stance, which the 3D foot points read as far straighter than it is
    const turned = stance.name === 'apSeogi' && stance.sure && activeParam(rules, 'apSeogi.backToe') && !stance.issues.some((i) => i.key === 'd01_04') ? rearToeTurn(r, s.k0, s.k1) : null;
    if (turned !== null && turned > SPLAYED_TOE_DEG) stance.issues = [...stance.issues, { key: 'd01_04', value: Math.round(turned), ideal: [19, 41], unit: 'deg', suggest: true }];
    // too short to be recognised: call it by the name it is judged under (legacy 'short' fault only)
    if (stance.name === 'naranhi' && stance.issues.some((i) => i.key === 'short')) stance.name = 'apSeogi';
    let judged = Math.round((k0 + s.k1) / 2);
    const bad = stance.issues.find((i) => i.key === 'd01_05' || i.key === 'd01_06');
    for (const k of [knees.L, knees.R]) {
      if (bad && k && Math.round(k.straight) === bad.value) judged = k.straightAt;
      else if (bad && k && Math.round(k.bent) === bad.value) judged = k.bentAt;
    }
    let sway: number | null = null, rock: number | null = null;
    // stability is measured outside technique windows [t0-0.05, t+0.2] (as the reference does), in sub-ranges of >= 0.25 s
    const cuts = techniques.map((t) => [t.t0 - 0.05, t.t + 0.2] as [number, number]).filter(([c0, c1]) => c1 >= r.t0 + s.k0 / r.rate && c0 <= r.t0 + s.k1 / r.rate).sort((x, y) => x[0] - y[0]);
    const ranges: [number, number][] = []; let cur = r.t0 + s.k0 / r.rate; const end = r.t0 + s.k1 / r.rate;
    for (const [c0, c1] of cuts) { if (c0 > cur) ranges.push([cur, c0]); cur = Math.max(cur, c1); }
    if (end > cur) ranges.push([cur, end]);
    for (const [x0, x1] of ranges) {
      if (x1 - x0 < 0.25) continue;
      const i0 = Math.max(s.k0, Math.round((x0 - r.t0) * r.rate)), i1 = Math.min(s.k1, Math.round((x1 - r.t0) * r.rate)), seg = r.joints.slice(i0, i1 + 1);
      const rad = Math.max(1, Math.round(r.rate * 0.15)), q = seg.slice(Math.round(r.rate * 0.08), Math.max(2, seg.length - Math.round(r.rate * 0.12)));
      if (q.length < 4) continue;
      const sw = Math.max(swayCm(q.map((j) => (j.ankleL.x + j.ankleR.x) / 2 - j.pelvis.x), rad), swayCm(q.map((j) => (j.ankleL.z + j.ankleR.z) / 2 - j.pelvis.z), rad));
      const rk = Math.max(swayCm(q.map((j) => j.chest.x - j.pelvis.x), rad), swayCm(q.map((j) => j.chest.z - j.pelvis.z), rad));
      sway = Math.max(sway ?? 0, sw); rock = Math.max(rock ?? 0, rk);
    }
    holds.push({ t0: r.t0 + s.k0 / r.rate, t1: r.t0 + s.k1 / r.rate, tStable: r.t0 + k0 / r.rate, tJudge: r.t0 + judged / r.rate, heading, judged: true, soft: s.soft, stance, sway, rock });
  }
  holds.sort((a, b) => a.t0 - b.t0);
  // only holds inside the performance are judged: not the ready/bow stance before the first or after the last technique,
  // nor the closing Baro/Joonbi (naranhi/moa) posture at the very end of the run
  const runEnd = r.t0 + (r.joints.length - 1) / r.rate;
  if (techniques.length) {
    const f = techniques[0].t0 - 0.6, l = techniques[techniques.length - 1].t + 0.6;
    for (const h of holds) h.judged = h.t0 >= f && h.t0 <= l;
  }
  const lastHold = holds[holds.length - 1];
  if (lastHold && (lastHold.stance.name === 'naranhi' || lastHold.stance.name === 'moa') && lastHold.t1 >= runEnd - 0.8) {
    lastHold.judged = false;
  }
  // while the video is still being read, a movement that reaches the newest frames may yet turn out right: no fault until it is over
  const over = (t1: number) => !running || t1 <= r.t0 + (r.joints.length - 1) / r.rate - RUNNING_MARGIN_S;
  for (const t of techniques) if (!over((t as { t1?: number }).t1 ?? t.tHold)) t.issues = [];
  for (const h of holds) if (!over(h.t1)) h.stance.issues = [];
  const presentation = presentationScore(techniques, findWobble(r), holds.map((h) => ({ name: h.stance.name, drop: h.stance.drop, sway: h.sway })));
  // turns inside the performance only: from the first technique to the last one, or to the last count of the form
  const lastCount = graded && graded.share >= ADOPT_SHARE ? Math.max(...graded.counts.filter((c) => c.status !== 'unseen').map((c) => c.t1)) : Infinity;
  const turns = techniques.length && levelOf(rules, 'heelTurn') > 0 ? heelTurns(r, at(techniques[0].t0 - 0.6), at(Math.min(techniques[techniques.length - 1].t + 0.6, lastCount)), rules) : [];
  const verdict = model ? adjudicate(model, r, moved, holds, rules) : null;
  const muted = (d: Deduction) => d.kind === 'technique' && d.techniqueIndex !== undefined && verdict?.muted.some((t) => Math.abs(techniques[d.techniqueIndex!].t - t) <= 0.3);
  const measured = applyLevels([
    ...buildDeductions(r, stand, techniques, holds, rules),
    ...(levelOf(rules, 'gazeOff') > 0 ? gazeDeductions(r, holds, rules) : []),
    ...turns.map((x): Deduction => ({ t: x.t, t1: x.t1, kind: 'heelTurn', points: MINOR, issues: [x.issue], subject: x.side === 'L' ? 'Chân trái' : 'Chân phải' })),
    ...(graded && !model ? formDeductions(graded) : []),
    ...(poomsae?.id.startsWith('taegeuk') ? offLineDeductions(holds.filter((h) => h.judged), rules) : []),
  ], rules).filter((d) => over(d.t1) && !muted(d))
    // balance is read over the model's segment, whose first frames can still be settling: offered, not charged
    .map((d) => (model ? { ...d, issues: d.issues.map((i) => (i.key === 'd01_12' ? { ...i, suggest: true } : i)) } : d));
  // graded against the form, a 0.3 fault read from the skeleton alone is only suggested: none has been checked on labelled
  // video, and leaving a fault out is preferred to charging a wrong one
  const held = verdict ? measured.filter((d) => d.points > MINOR || d.issues.some((i) => i.suggest)).map((d): Deduction => ({ ...d, status: 'pending' })) : [];
  // the model's faults are already priced, one per root cause
  // what is only offered to a person has nowhere to go without the review list
  const charged = verdict ? measured.filter((d) => d.points <= MINOR && !d.issues.some((i) => i.suggest)) : measured.filter((d) => !d.issues.some((i) => i.suggest));
  const deductions = [...charged, ...(verdict?.deductions ?? [])].sort((a, b) => a.t - b.t);
  const judgedHolds = holds.filter((h) => h.judged && typeof h.stance.coverage === 'number');
  const measurementCoverage = judgedHolds.length
    ? Math.round((judgedHolds.reduce((sum, h) => sum + (h.stance.coverage ?? 0), 0) / judgedHolds.length) * 100) / 100
    : undefined;
  return { rules, ...(model ? { pending: [...verdict!.pending, ...held].sort((a, b) => a.t - b.t), formCoverage: model.coverage, formAgreement: model.alignment.agreement, ...(model.warning ? { formWarning: { name: model.warning.name, mirrored: model.warning.mirrored } } : {}) } : {}), ...(poomsae || model ? { formName: model?.template.name ?? poomsae!.name } : {}), ...(graded ? { form: graded } : {}), t0: r.t0, rate: r.rate, duration: r.joints.length / r.rate, standingPelvis: stand, stanceStanding: viewStand, footUnitInfo: view.footUnitInfo, groundPlane: view.groundPlane, ...(measurementCoverage !== undefined ? { measurementCoverage } : {}), techniques, holds, presentation, deductions, accuracy: accuracyScore(totalPoints(deductions)), live: withLive ? liveFrames(r, view, viewStand, holds.map((h) => ({ k0: Math.round((h.t0 - r.t0) * r.rate), k1: Math.round((h.t1 - r.t0) * r.rate), stance: h.stance.name })), rules, model !== null) : [], notes: [
    'Accuracy = 4.0 − deductions. Choreography faults need the form to be chosen; kihap (sound) and late head turns are not graded.',
    'Presentation follows the reference formula but uses this reconstruction’s own retargeting, so values are indicative, not equal to the website.'] };
}
