// Port of the Poomsae analysis spec (see docs: analysis/algorithms/poomsae-analysis.md) into TaekLink. Algorithm unchanged; module layout is TaekLink-owned.
import type { Run } from './skeleton';
import type { HoldReport } from './analyze';
import type { Technique, Issue } from './techniques';
import type { StanceIssue } from './stance';
import { DEFAULT_RULES, activeParam, levelOf } from './rules';
import type { ScoringRules } from './rules';
import { len, sub } from './geometry';
import { techName, stanceName } from './names';
import type { FormResult } from './choreography';

/** Deduction kinds observed on the reference site. The choreography ones need the form to be chosen. */
export type DeductionKind = 'technique' | 'stance' | 'wobble' | 'footShift' | 'endAway' | 'balance' | 'gaze' | 'heelTurn' | 'wrongStance' | 'wrongMove' | 'skipped' | 'swapped' | 'offLine';
export interface FaultIssue { key: string; value: number; ideal: [number, number]; unit: string; /** What this fault costs, once the rule set has priced it. */ points?: number }
export interface Deduction { t: number; t1: number; kind: DeductionKind; points: number; issues: FaultIssue[]; subject?: string; holdIndex?: number; techniqueIndex?: number }

export const MINOR = 0.1, MAJOR = 0.3;
const cm = (x: number) => Math.round(x * 10) / 10;

/** Price every fault from the rule set: faults priced 0 are dropped. Each fault is its own deduction, as judges mark them: 0.1 or 0.3, never a sum. */
export function applyLevels(deductions: Deduction[], rules: ScoringRules): Deduction[] {
  return deductions.flatMap((d) => {
    return d.issues.filter((i) => levelOf(rules, i.key) > 0).map((i) => {
      const points = levelOf(rules, i.key) / 10;
      return { ...d, issues: [{ ...i, points }], points };
    });
  });
}

/** Display colour rule (observed): points > 0.2 red, otherwise amber. */
export const deductionColor = (points: number) => (points > 0.2 ? '#ff5a5a' : '#ffc21a');

/** Lời giải thích lỗi (tiếng Việt, tự viết). {v}=giá trị đo, [a,b]=khoảng chuẩn. */
export function faultText(i: FaultIssue): string {
  const v = i.value, [a, b] = i.ideal;
  const T: Record<string, string> = {
    ST01: `[ST01] Hướng mũi chân trước lệch: ${v}° (chuẩn ${a}–${b}°)`,
    ST02: `[ST02] Hướng mũi chân sau lệch: ${v}° (chuẩn ${a}–${b}°)`,
    ST03: `[ST03] Chiều dài tấn (cổ chân): ${v}L (chuẩn ${a}–${b}L)`,
    ST04: `[ST04] Chiều rộng tấn (cổ chân): ${v}L (chuẩn ${a}–${b}L)`,
    ST05: `[ST05] Trọng lượng chân trước: ${v}% (chuẩn ${a}–${b}%)`,
    ST06: `[ST06] Trọng lượng chân sau: ${v}% (chuẩn ${a}–${b}%)`,
    ST07: `[ST07] Gót chân trước: ${v}L (chuẩn ${a}–${b}L)`,
    ST08: `[ST08] Gót chân sau: ${v}L (chuẩn ${a}–${b}L)`,
    ST09: `[ST09] Góc đầu gối trước: ${v}° (chuẩn ${a}–${b}°)`,
    ST10: `[ST10] Góc đầu gối sau: ${v}° (chuẩn ${a}–${b}°)`,
    ST11: `[ST11] Thân người nghiêng: ${v}° (tối đa ${b}°)`,
    short: `Tấn quá ngắn: ${v} bàn chân (chuẩn ${a}–${b})`, long: `Tấn quá dài: ${v} bàn chân (chuẩn ${a}–${b})`,
    narrow: `Tấn quá hẹp: ${v} bàn chân (chuẩn ${a}–${b})`, wide: `Tấn quá rộng: ${v} bàn chân (chuẩn ${a}–${b})`,
    apart: `Hai chân tách xa: ${v} bàn chân (chuẩn: chụm)`,
    frontKneeStraight: `Gối trước gập chưa đủ: ${v}° (chuẩn ${a}–${b}°)`, frontKneeDeep: `Gối trước gập quá sâu: ${v}° (chuẩn ${a}–${b}°)`,
    backKneeBent: `Gối sau bị gập: ${v}° (cần thẳng, ${a}–${b}°)`, backKneeStraight: `Gối sau gập chưa đủ: ${v}° (chuẩn ${a}–${b}°)`,
    kneesBent: `Gối bị gập: ${v}° (chân phải thẳng, ${a}–${b}°)`, kneesStraight: `Gối chưa gập đủ: ${v}° (chuẩn ${a}–${b}°)`, kneesDeep: `Gối gập quá sâu: ${v}° (chuẩn ${a}–${b}°)`, backKneeDeep: `Gối sau gập quá sâu: ${v}° (chuẩn ${a}–${b}°)`, weightUneven: `Trọng lượng không đều: ${v}% ở một chân (chuẩn ${a}–${b}%)`, high: `Hông còn cao: chỉ hạ ${v} cm (tối thiểu ${a} cm)`,
    weightBack: `Trọng lượng dồn quá sau: ${v}% ở chân trước (chuẩn ${a}–${b}%)`, weightForward: `Trọng lượng dồn quá trước: ${v}% ở chân trước (chuẩn ${a}–${b}%)`,
    lean: `Thân nghiêng ${v}° (giữ trong ${b}°)`, otherStance: 'Sai tấn so với bài', wrongMove: 'Thực hiện sai động tác của nhịp', skipped: 'Thiếu một nhịp', swapped: 'Đổi thứ tự hai nhịp', offLine: `Hướng tấn lệch ${v}° so với trục bài (tối đa ${b}°)`,
    wobble: `Chao đảo trong tấn: ${v} cm (vững ≤ ${b} cm)`, wobbleStrong: `Chao đảo mạnh: ${v} cm (vững ≤ ${b} cm)`, rockStrong: `Thân trên lắc mạnh: ${v} cm (vững ≤ ${b} cm)`, rock: `Thân trên lắc: ${v} cm (vững ≤ ${b} cm)`, footShift: `Chân xê dịch ${v} cm khi giữ tấn (≤ ${b} cm)`,
    punchBent: `Khuỷu tay chưa thẳng khi đấm: ${v}° (chuẩn ${a}–${b}°)`, punchHigh: `Đấm quá cao: ${v} cm`, punchLow: `Đấm quá thấp: dưới vai ${v} cm (≤ ${b} cm)`,
    offCentre: `Đấm lệch đường giữa: ${v} cm (≤ ${b} cm)`, armBent: `Tay đỡ bị gập: ${v}° (chuẩn ${a}–${b}°)`, armStraight: `Tay đỡ duỗi quá thẳng: ${v}° (chuẩn ${a}–${b}°)`, handLow: `Tay đòn quá thấp: dưới vai ${v} cm (≤ ${b} cm)`, handLoose: `Tay còn lại không ở hông cũng không che trước ngực: cách hông ${v} cm`,
    blockLow: `Đỡ quá thấp: thấp hơn vị trí ${v} cm`,
    noHikite: `Nắm tay còn lại chưa kéo về hông: cách ${v} cm (≤ ${b} cm)`, hikiteHeight: `Nắm tay còn lại chưa ở độ cao hông: lệch ${v} cm so với hông (chuẩn từ ${a} đến ${b} cm)`, kickLow: `Đá thấp hơn đai: dưới hông ${v} cm`, kickBent: `Gối chưa duỗi khi đá: ${v}° (chuẩn ${a}–${b}°)`,
    gazeOff: `Ánh mắt lệch khỏi hướng chuyển động: ${v}° (tối đa ${b}°)`, heelTurn: `Xoay ${v}° bằng gót (phải xoay bằng ức bàn chân)`, gazeLate: `Quay đầu chậm hơn thân khi xoay: chậm ${v} giây (đầu phải đi trước)`, endAway: `Kết thúc cách điểm xuất phát ${v} cm (≤ ${b} cm)`, balance: 'Mất thăng bằng (hông hạ quá thấp)',
  };
  return T[i.key] ?? i.key;
}
export const KIND_LABEL: Record<DeductionKind, string> = { technique: 'Kỹ thuật', stance: 'Thế tấn', wobble: 'Tấn không vững', footShift: 'Chân bị xê dịch', endAway: 'Điểm kết thúc', gaze: 'Ánh mắt (sigseon)', heelTurn: 'Xoay bàn chân', balance: 'Mất thăng bằng', wrongStance: 'Sai tấn so với bài', wrongMove: 'Sai động tác', skipped: 'Thiếu nhịp', swapped: 'Đổi thứ tự', offLine: 'Lệch trục' };

const asFault = (i: Issue | StanceIssue): FaultIssue => ({ key: i.key, value: i.value, ideal: [i.ideal[0], i.ideal[1]], unit: i.unit });

/** Generate free-practice deductions from the analysed run (rules from the site's non-form branch; see doc §A). */
export function buildDeductions(r: Run, standing: number, techniques: (Technique & { t1?: number })[], holds: HoldReport[], rules: ScoringRules = DEFAULT_RULES): Deduction[] {
  const out: Deduction[] = [];
  techniques.forEach((t, i) => { if (t.issues.length) out.push({ t: t.tJudge ?? t.t, t1: t.t1 ?? t.tHold ?? t.t, kind: 'technique', points: MINOR, issues: t.issues.map(asFault), subject: techName(t), techniqueIndex: i }); });
  holds.forEach((h, i) => {
    if (!h.judged) return; // ready/bow postures before and after the performance are not scored
    const t = h.tJudge ?? h.t0;
    if (h.stance.issues.length) out.push({ t, t1: h.t1, kind: 'stance', points: MINOR, issues: h.stance.issues.map(asFault), subject: stanceName(h.stance), holdIndex: i });
    // stability and foot shift: strict holds only, and not the ready and bow postures where slow arm movements happen
    if (h.soft || h.stance.name === 'moa' || h.stance.name === 'naranhi') return;
    const w: FaultIssue[] = [];
    for (const [key, value] of [['sway', h.sway], ['rock', h.rock]] as const) {
      if (value === null) continue;
      const light = activeParam(rules, `stability.${key}`), strong = activeParam(rules, `stability.${key}Strong`);
      const fault = key === 'sway' ? 'wobble' : 'rock';
      if (strong && value > strong.max) w.push({ key: `${fault}Strong`, value: cm(value), ideal: [0, light?.max ?? strong.max], unit: 'cm' });
      else if (light && value > light.max) w.push({ key: fault, value: cm(value), ideal: [0, light.max], unit: 'cm' });
    }
    if (w.length) out.push({ t, t1: h.t1, kind: 'wobble', points: MINOR, issues: w, subject: stanceName(h.stance), holdIndex: i });
    // foot shift (INFERRED proxy): spread of the distance between ankles over the hold interior
    const k0 = Math.round(((h.tStable ?? h.t0) - r.t0) * r.rate), k1 = Math.round((h.t1 - r.t0) * r.rate), pad = Math.round(r.rate * 0.1);
    const still = activeParam(rules, 'stability.footShift');
    if (still && h.stance.sure && k1 - k0 > 2 * pad + 3) {
      const d = r.joints.slice(k0 + pad, k1 - pad + 1).map((j) => len(sub(j.ankleL, j.ankleR)) * 100);
      const shift = Math.max(...d) - Math.min(...d);
      if (shift > still.max) out.push({ t, t1: h.t1, kind: 'footShift', points: MINOR, issues: [{ key: 'footShift', value: cm(shift), ideal: [0, still.max], unit: 'cm' }], subject: stanceName(h.stance), holdIndex: i });
    }
  });
  const home = activeParam(rules, 'run.endAway');
  if (home && holds.length >= 2) {
    const a = r.root[Math.round((holds[0].t0 - r.t0) * r.rate)], b = r.root[Math.min(r.root.length - 1, Math.round((holds[holds.length - 1].t0 - r.t0) * r.rate))];
    const d = a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) * 100 : 0;
    if (d > home.max) out.push({ t: holds[holds.length - 1].t0, t1: holds[holds.length - 1].t1, kind: 'endAway', points: MINOR, issues: [{ key: 'endAway', value: Math.round(d), ideal: [0, home.max], unit: 'cm' }] });
  }
  const low = activeParam(rules, 'run.balance');
  for (let k = 0; low && k < r.joints.length; k++) {
    if (r.joints[k].pelvis.y < standing * (low.min / 100)) {
      const t = r.t0 + k / r.rate;
      if (!out.some((d) => d.kind === 'balance' && Math.abs(d.t - t) < 2)) out.push({ t, t1: t + 0.5, kind: 'balance', points: MAJOR, issues: [{ key: 'balance', value: 0, ideal: [0, 0], unit: '' }] });
    }
  }
  return out.sort((x, y) => x.t - y.t);
}
/** Alignment quality the choreography faults need. */
const MIN_SHARE = 0.5, WELL_READ_SHARE = 0.8, WELL_READ_COUNTS = 6;
/** Stances told apart by their depth: seen from the front or back they cannot be. */
const NEEDS_DEPTH = ['apSeogi', 'apKubi', 'dwitKubi', 'beom'];

/** Faults against the chosen form. Nothing when the run does not look like that form at all. */
export function formDeductions(form: FormResult): Deduction[] {
  if (form.share < MIN_SHARE) return [];
  const out: Deduction[] = [];
  const add = (kind: DeductionKind, key: string, c: number, t: number, t1: number, points: number, subject: string) =>
    out.push({ t, t1, kind, points, issues: [{ key, value: c, ideal: [0, 0], unit: '' }], subject });
  const seen = form.counts.filter((x) => x.status !== 'unseen');
  const wellRead = seen.length >= WELL_READ_COUNTS && form.share >= WELL_READ_SHARE;
  for (const x of form.counts) {
    if (x.status === 'unseen') continue;
    if (x.expected && x.sure && x.found !== x.expected && (x.readable !== false || !NEEDS_DEPTH.includes(x.expected))) add('wrongStance', 'otherStance', x.c, x.t0, x.t1, MINOR, `nhịp ${x.c}, đúng phải là ${stanceName({ name: x.expected, lead: null })}`);
    if (wellRead && x.wrongMove) add('wrongMove', 'wrongMove', x.c, x.t1, x.t1, MAJOR, `nhịp ${x.c}`);
    if (wellRead && x.swappedWith !== undefined && x.swappedWith < x.c) add('swapped', 'swapped', x.c, x.t1, x.t1, MAJOR, `nhịp ${x.swappedWith} và ${x.c}`);
  }
  if (wellRead) {
    for (const c of form.skipped) {
      const before = [...form.counts].reverse().find((x) => x.c < c);
      add('skipped', 'skipped', c, before?.t1 ?? 0, before?.t1 ?? 0, MAJOR, `nhịp ${c}`);
    }
  }
  return out;
}

const OFF_LINE_MAX = 3;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Head turned away from where the trunk faces, during a stance seen well enough (world landmarks: nose against ears). */
export function gazeDeductions(r: Run, holds: HoldReport[], rules: ScoringRules = DEFAULT_RULES): Deduction[] {
  const world = r.world, limit = activeParam(rules, 'run.gaze');
  if (!world || !limit) return [];
  const out: Deduction[] = [];
  holds.forEach((h, i) => {
    if (!h.judged || h.stance.name === 'juchum' || h.stance.name === 'hakdari' || h.t1 - h.t0 < 0.25) return;
    const pad = Math.min(0.15, (h.t1 - h.t0) / 4);
    const a = Math.max(0, Math.round((h.t0 + pad - r.t0) * r.rate)), b = Math.min(world.length - 1, Math.round((h.t1 - pad - r.t0) * r.rate));
    const off: number[] = [];
    for (let k = a; k <= b; k++) {
      const p = world[k], at = (n: number) => ({ x: p[n * 4], z: p[n * 4 + 2], v: p[n * 4 + 3] });
      const nose = at(0), earL = at(7), earR = at(8), shL = at(11), shR = at(12);
      if (nose.v < 0.6 || Math.max(earL.v, earR.v) < 0.6) continue;
      const sx = shL.x - shR.x, sz = shL.z - shR.z;
      if (-sx / (Math.hypot(sx, sz) || 1) > 0.34) continue; // back to the camera: the face cannot be read
      off.push(wrap(Math.atan2(nose.x - (earL.x + earR.x) / 2, nose.z - (earL.z + earR.z) / 2) - Math.atan2(sz, -sx)));
    }
    if (off.length < Math.max(5, 0.7 * (b - a + 1))) return;
    off.sort((x, y) => x - y);
    const deg = Math.round(Math.abs(off[Math.floor(off.length / 2)]) * 180 / Math.PI);
    if (deg > limit.max) out.push({ t: h.tJudge ?? h.t0, t1: h.t1, kind: 'gaze', points: MINOR, issues: [{ key: 'gazeOff', value: deg, ideal: [0, limit.max], unit: 'deg' }], subject: stanceName(h.stance), holdIndex: i });
  });
  return out;
}

/** Taegeuk runs along 90-degree lines: a stance pointing well off them is marked, at most three times. */
export function offLineDeductions(holds: HoldReport[], rules: ScoringRules = DEFAULT_RULES): Deduction[] {
  const out: Deduction[] = [];
  const limit = activeParam(rules, 'run.offLine');
  if (!holds.length || !limit) return out;
  const first = holds[0].heading;
  let last: number | null = null;
  holds.forEach((h, i) => {
    if (Math.cos(h.heading) < -0.34) return;
    const turn = wrap(h.heading - first), off = Math.abs(turn - Math.round(turn / (Math.PI / 2)) * (Math.PI / 2));
    if (off <= (limit.max * Math.PI) / 180) { last = null; return; }
    const sector = Math.round(turn / (Math.PI / 12));
    if (sector !== last && out.length < OFF_LINE_MAX) out.push({ t: h.tJudge ?? h.t0, t1: h.t1, kind: 'offLine', points: MINOR, issues: [{ key: 'offLine', value: Math.round((off * 180) / Math.PI), ideal: [0, limit.max], unit: 'deg' }], subject: stanceName(h.stance), holdIndex: i });
    last = sector;
  });
  return out;
}

export const totalPoints = (d: Deduction[]) => d.reduce((s, x) => s + x.points, 0);
/** Subject name for display. */
export const subjectLabel = (d: Deduction) => d.subject ?? '';
/** Order on screen for one technique: its name card this long before the stop, the settled pose at the stop, faults at the judged frame. */
export const NAME_LEAD_S = 0.08;
/** Deductions visible at video time `t`: never before the judged frame (0.02 s is seek error), for 2 s, last 2 shown. */
export const visibleAt = (d: Deduction[], t: number) => d.filter((x) => t >= x.t - 0.02 && t - x.t < 2).slice(-2);
/** Technique callout visible for 1.6 s after its end (observed). */
export const techniqueAt = (ts: Technique[], t: number): Technique | null => { let s: Technique | null = null; for (const x of ts) if (t >= x.t && t - x.t < 1.6) s = x; return s; };
/** Running accuracy at time t. */
export const accuracyAt = (d: Deduction[], t: number) => Math.round(Math.max(0, 4 - totalPoints(d.filter((x) => x.t <= t))) * 10 + 1e-9) / 10;
/** What to fix first: highest points, earliest. */
export const fixFirst = (d: Deduction[]) => [...d].sort((a, b) => b.points - a.points || a.t - b.t)[0] ?? null;
