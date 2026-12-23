// Port of the Poomsae analysis spec (see docs: analysis/algorithms/poomsae-analysis.md) into TaekLink. Algorithm unchanged; module layout is TaekLink-owned.
import type { Run } from './skeleton';
import { findHolds, findSoftHolds, findCranes, findWobble } from './holds';
import { classifyStance, standingPelvisY } from './stance';
import type { StanceResult } from './stance';
import { detectArmTechniques, detectKicks } from './techniques';
import type { Technique } from './techniques';
import { presentationScore, swayCm } from './presentation';
import type { Presentation } from './presentation';
import { median } from './geometry';
import { applyLevels, buildDeductions, formDeductions, gazeDeductions, offLineDeductions, totalPoints } from './deductions';
import { gradeForm } from './choreography';
import type { FormResult } from './choreography';
import type { PoomsaeForm } from './forms';
import type { Deduction } from './deductions';
import { accuracyScore } from './presentation';
import { DEFAULT_RULES, levelOf } from './rules';
import type { ScoringRules } from './rules';
import { liftedMask, liveFrames } from './live';
import { stanceView } from './stance-view';
import type { LiveFrame } from './live';

export interface HoldReport { t0: number; t1: number; heading: number; judged: boolean; soft: boolean; stance: StanceResult; sway: number | null; rock: number | null }
export interface PoomsaeReport { /** The limits and prices this run was scored with. Absent in records saved before they could be changed. */ rules?: ScoringRules; /** Name of that rule set. */ ruleSet?: string; /** The form that was chosen for this run, even when the video could not be aligned with it. */ formName?: string; /** Alignment with the chosen form, when one was chosen and the run could be aligned. */ form?: FormResult; t0: number; rate: number; duration: number; standingPelvis: number; techniques: (Technique & { t1?: number })[]; holds: HoldReport[]; presentation: Presentation; deductions: Deduction[]; accuracy: number; /** Per-frame measurements for the review overlay; only filled when requested. */ live: LiveFrame[]; /** Time of live[0] when it differs from t0. */ liveT0?: number; /** Standing pelvis height in the stance view (see stance-view.ts). */ stanceStanding?: number; notes: string[] }

/** Full single-athlete poomsae analysis of a retargeted run. Accuracy cannot be scored without the form's choreography. */
/** head: per-frame head yaw (rad, same convention as Run.heading) or null when not visible; aligned with r.joints. */
export function analyzeRun(r: Run, withLive = false, poomsae: PoomsaeForm | null = null, rules: ScoringRules = DEFAULT_RULES): PoomsaeReport {
  // a fault priced 0 is not reported anywhere, not on the overlay either
  const counted = <T extends { key: string }>(issues: T[]) => issues.filter((i) => levelOf(rules, i.key) > 0);
  const stand = standingPelvisY(r.joints.map((j) => j.pelvis.y));
  const view = stanceView(r), viewStand = standingPelvisY(view.joints.map((j) => j.pelvis.y));
  const kicks = detectKicks(r, stand, rules);
  const armsRaw = detectArmTechniques(r, rules).filter((a) => !kicks.some((k) => a.t >= k.t0 && a.t <= k.t1 - 0.03)).sort((a, b) => a.t - b.t);
  // both hands within 0.1 s: keep the faster one and drop its hikite fault (the other hand is doing the strike/pull)
  const merged: Technique[] = [];
  for (const p of armsRaw) {
    const i = merged.findIndex((s) => s.tip !== p.tip && Math.abs(s.t - p.t) < 0.1);
    if (i < 0) { merged.push(p); continue; }
    const w = p.speed > merged[i].speed ? p : merged[i];
    w.issues = w.issues.filter((x) => x.key !== 'noHikite');
    merged[i] = w;
  }
  // drop a technique when a clearly stronger one (1.5x speed) starts right after it (<0.2 s): it is the wind-up of that technique
  const arms = merged.filter((p) => !merged.some((n) => n !== p && n.t0 >= p.t - 0.05 && n.t0 - p.t < 0.2 && n.speed > p.speed * 1.5));
  const techniques = [...arms, ...kicks].sort((a, b) => a.t - b.t);
  for (const t of techniques) t.issues = counted(t.issues);
  const holds: HoldReport[] = [];
  const cranes = findCranes(r);
  const strict = findHolds(r), at = (t: number) => Math.round((t - r.t0) * r.rate);
  const soft = findSoftHolds(r, [...strict, ...cranes], kicks.map((k) => ({ k0: at(k.t0), k1: at((k as { t1: number }).t1) })));
  const spans = [...strict.map((s) => ({ ...s, crane: undefined as 'L' | 'R' | undefined, soft: false })), ...soft.map((s) => ({ ...s, crane: undefined as 'L' | 'R' | undefined, soft: true })), ...cranes.map((c) => ({ k0: c.k0, k1: c.k1, crane: c.stand, soft: false }))];
  const lifted = liftedMask(r);
  for (const s of spans) {
    // no stance while a leg is kicking (a hakdari hold stands on one leg on purpose)
    if (!s.crane && lifted.slice(s.k0, s.k1 + 1).filter(Boolean).length > 0.2 * (s.k1 - s.k0 + 1)) continue;
    const heading = median(r.heading.slice(s.k0, s.k1 + 1));
    const stance = classifyStance(view.joints.slice(s.k0, s.k1 + 1), median(view.heading.slice(s.k0, s.k1 + 1)), viewStand, s.crane, rules);
    stance.issues = counted(stance.issues);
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
    holds.push({ t0: r.t0 + s.k0 / r.rate, t1: r.t0 + s.k1 / r.rate, heading, judged: true, soft: s.soft, stance, sway, rock });
  }
  holds.sort((a, b) => a.t0 - b.t0);
  // only holds inside the performance are judged: not the ready/bow stance before the first or after the last technique
  if (techniques.length) { const f = techniques[0].t0 - 0.6, l = techniques[techniques.length - 1].t + 0.6; for (const h of holds) h.judged = h.t0 >= f && h.t0 <= l; }
  const presentation = presentationScore(techniques, findWobble(r), holds.map((h) => ({ name: h.stance.name, drop: h.stance.drop, sway: h.sway })));
  const graded = poomsae ? gradeForm(r, view, viewStand, poomsae, techniques) : null;
  const deductions = applyLevels([
    ...buildDeductions(r, stand, techniques, holds, rules),
    ...gazeDeductions(r, holds, rules),
    ...(graded ? formDeductions(graded) : []),
    ...(poomsae?.id.startsWith('taegeuk') ? offLineDeductions(holds.filter((h) => h.judged), rules) : []),
  ], rules).sort((a, b) => a.t - b.t);
  return { rules, ...(poomsae ? { formName: poomsae.name } : {}), ...(graded ? { form: graded } : {}), t0: r.t0, rate: r.rate, duration: r.joints.length / r.rate, standingPelvis: stand, stanceStanding: viewStand, techniques, holds, presentation, deductions, accuracy: accuracyScore(totalPoints(deductions)), live: withLive ? liveFrames(r, view, viewStand, holds.map((h) => ({ k0: Math.round((h.t0 - r.t0) * r.rate), k1: Math.round((h.t1 - r.t0) * r.rate), stance: h.stance.name }))) : [], notes: [
    'Accuracy = 4.0 − deductions. Choreography faults need the form to be chosen; kihap (sound) and late head turns are not graded.',
    'Presentation follows the reference formula but uses this reconstruction’s own retargeting, so values are indicative, not equal to the website.'] };
}
