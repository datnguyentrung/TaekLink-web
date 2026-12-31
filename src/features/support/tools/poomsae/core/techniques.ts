// Port of the Poomsae analysis spec (see docs: analysis/algorithms/poomsae-analysis.md) into TaekLink. Algorithm unchanged; module layout is TaekLink-owned.
import { AVATAR } from './skeleton';
import type { Run, Joints } from './skeleton';
import type { Vec3 } from './types';
import { jointAngle, tipSpeedRelPelvis, len, sub, clamp01, median } from './geometry';
import { power, kickSnap } from './presentation';
import { DEFAULT_RULES, activeParam, noiseCm, noiseDeg, stanceTolerancePct } from './rules';
import { limbAngles, seenAt, sideOn, MIN_VIS } from './limbs';
import type { LimbJoint } from './limbs';
import { legScale } from './stance-view';
import type { ScoringRules } from './rules';
import { evaluateFootOrientationReliability } from './stance-measurement';
import { computeStanceTolerance } from './stance-spec';

export interface Issue { key: string; value: number; ideal: [number, number]; unit: 'deg' | 'cm'; /** When it happened, for a fault outside the settled window. */ at?: number; /** Not checked well enough to charge: only offered to a person. */ suggest?: boolean }
export interface Technique { name: string; limb: 'arm' | 'leg'; tip: string; t0: number; tPeak: number; /** The frame the limb stops in. */ t: number; /** Last frame of the settled window [t, tHold]: the only frames judged. */ tHold: number; /** The judged frame the faults refer to. */ tJudge: number; /** false: the name is a close call, so none of its own faults are taken. */ confident: boolean; speed: number; power: number; snap: number; extension: number; height: number; issues: Issue[]; /** Kicks: the kind of kick holds when the measures are moved by their reading error. */ nameSure?: boolean; dir?: 'an' | 'bakkat'; /** What the same movement is called with the elbow at another angle: a badly bent punch reads as a strike. */ elbowNames?: string[] }
const KICK_UP = 0.25, MIN_ARM_PEAK = 2, MIN_KICK_PEAK = 3, REACH = 0.54, LOW_SHOULDER = 0.3;
const iss = (key: string, value: number, ideal: [number, number], unit: 'deg' | 'cm'): Issue => ({ key, value: unit === 'deg' ? Math.round(value) : Math.round(value * 10) / 10, ideal, unit });
const rel = (r: Run, k: number, n: keyof Joints): Vec3 => sub(r.joints[k][n], r.joints[k].pelvis);
const time = (r: Run, k: number) => r.t0 + k / r.rate;
const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const col = (r: Run, n: keyof Joints) => r.joints.map((j) => j[n]);

/** Speed peaks under this are jitter, not movements: they neither make nor separate strokes. */
const PEAK_FLOOR = 0.8;
/** Two peaks are separate strokes when the hand slows below this share of the smaller one in between. */
const VALLEY = 0.6;
/** Longest wait for the hand to move on once it has stopped. */
const HOLD_S = 0.35;

interface Stroke { m: number; p: number; g: number; end: number }

/** One stroke per movement of the hand, cut at the speed valleys: start `m`, peak `p`, stop `g`, last settled frame `end`. */
function armStrokes(c: number[], fs: number): Stroke[] {
  const S = c.length, lowest = (a: number, b: number) => { let k = a; for (let i = a + 1; i <= b; i++) if (c[i] < c[k]) k = i; return k; };
  const groups: { first: number; last: number; top: number }[] = [];
  for (let q = 1; q < S - 1; q++) {
    if (c[q] < PEAK_FLOOR || c[q] < c[q - 1] || c[q] <= c[q + 1]) continue;
    const g = groups[groups.length - 1];
    // against the top of the group, so that a chain of small wobbles cannot tie two real strokes together
    if (g && c[lowest(g.top, q)] >= VALLEY * Math.min(c[g.top], c[q])) {
      if (c[q] > c[g.top]) g.top = q;
      // a wobble while the hand settles does not postpone the stop
      if (c[q] >= Math.min(MIN_ARM_PEAK, 0.45 * c[g.top])) g.last = q;
    }
    else groups.push({ first: q, last: q, top: q });
  }
  const out: Stroke[] = [];
  groups.forEach((group, i) => {
    const h = c[group.top];
    if (h < MIN_ARM_PEAK) return;
    const from = Math.max(i ? lowest(groups[i - 1].last, group.first) : 0, group.first - Math.round(fs * 0.6));
    // the latest frame that is as quiet as the valley: a long still phase belongs to the previous movement
    const quiet = c[lowest(from, group.first)] + 0.15;
    let m = group.first; while (m > from && c[m] > quiet) m--;
    const next = i + 1 < groups.length ? lowest(group.last, groups[i + 1].first) : S - 1;
    const lim = Math.max(group.last, Math.min(next, group.last + Math.round(fs), S - 1));
    // the stop: still slowing down is not there yet, so walk on to the first minimum under 45 % of the peak
    let g = -1;
    for (let k = group.last + 1; k <= lim && g < 0; k++) if (c[k] < h * 0.45 && (c[k] <= Math.max(0.25, h * 0.1) || Math.min(...c.slice(k + 1, k + 4)) >= c[k])) g = k;
    if (g < 0) g = lowest(Math.min(group.last + 1, S - 1), lim);
    let end = g; while (end < S - 1 && end - g < Math.round(fs * HOLD_S) && c[end + 1] <= Math.max(c[g] + 0.5, 0.8)) end++;
    out.push({ m, p: group.top, g, end: Math.max(end, Math.min(S - 1, g + 1)) });
  });
  return out;
}

/** What the name of a hand technique is read from. Heights in metres against the shoulder of that hand. */
interface ArmShape {
  /** wrist at the stop: above the shoulder, above the head, above the pelvis */ dy: number; headDy: number; pelvisDy: number;
  /** rise since the start of the stroke */ rise: number; /** highest and lowest the wrist got on the way */ top: number; bottom: number;
  /** wrist height where the arm was most folded (the launch), and how far across the midline it was then */ launch: number; across: number;
  /** forward reach from the shoulder; travel from the launch, forward and sideways */ reach: number; fwd: number; side: number;
  /** straightest elbow while settled */ ext: number; /** the forearm points at the opponent rather than up or across */ pointing: boolean;
}

/** Elbow below which an extended-arm attack is no longer a punch at all (a bent punch is still a punch, and a fault). */
const PUNCH_MIN_EXT = 110;

function armName(f: ArmShape): string {
  if (f.headDy > -0.02 && f.dy > 0.2 && f.rise > 0.2) return 'eolgulMakki';
  const low = f.pelvisDy < 0.05 || f.dy < -LOW_SHOULDER, sweep = f.dy - f.top;
  // a shallow downward sweep (the pelvis drops with the lunge) still counts when the wrist ends ≥35 cm below the shoulder
  if (low && (sweep < -0.2 || (sweep < -0.05 && f.dy < -0.35))) return 'araeMakki';
  // a punch leaves from the hip on its own side and drives forward to shoulder height; from the ear or across the body it is not one
  const fromHip = f.launch <= -0.2 && f.across < 0.08;
  if (!low && fromHip && Math.abs(f.dy) <= 0.3 && ((f.reach > REACH * 0.6 && f.ext >= 140 && f.fwd > 0.15) || (f.reach > 0.25 && f.ext >= PUNCH_MIN_EXT && f.fwd > 0.22 && f.fwd > f.side * 1.2)))
    return f.dy > 0.06 ? 'eolgulJireugi' : 'momtongJireugi';
  if (f.ext < 135 && Math.abs(f.dy) < 0.25 && f.reach > 0.08) {
    // a middle block brings the forearm in from above or across; a hand driven up from the hip, forearm forward, is a thrust
    return f.pointing && f.bottom <= -0.2 && f.top <= f.dy + 0.06 ? 'chigi' : 'momtongMakki';
  }
  return 'chigi';
}

/** The name holds when the measures are moved by their reading error. */
function armSure(f: ArmShape, name: string): boolean {
  const nudge: Partial<ArmShape>[] = [];
  for (const d of [-0.03, 0.03]) nudge.push({ launch: f.launch + d }, { dy: f.dy + d }, { across: f.across + d }, { reach: f.reach + d }, { top: f.top + d });
  // the elbow decides between block and strike, never whether a punch is one: a bent punch must keep its name
  if (!name.endsWith('Jireugi')) nudge.push({ ext: f.ext - 5 }, { ext: f.ext + 5 });
  return nudge.every((n) => armName({ ...f, ...n }) === name);
}

const elbowOf = (tip: string): LimbJoint => (tip.endsWith('L') ? 'elbowL' : 'elbowR');
const frameOf = (r: Run, t: number) => Math.max(0, Math.min(r.joints.length - 1, Math.round((t - r.t0) * r.rate)));
const window_ = (r: Run, t: Pick<Technique, 't' | 'tHold'>) => { const a = frameOf(r, t.t), b = frameOf(r, t.tHold); return Array.from({ length: b - a + 1 }, (_, i) => a + i); };
/** The frame of the window that comes closest to passing: the lowest `miss`. null when the joint was never seen. */
function best(frames: number[], seen: (k: number) => boolean, miss: (k: number) => number): number | null {
  let at: number | null = null;
  for (const k of frames) if (seen(k) && (at === null || miss(k) < miss(at))) at = k;
  return at;
}
/** Collects the faults of one technique: a fault exists only when even the best settled frame does not pass. */
function faults(r: Run, t: Technique) {
  const issues: Issue[] = [];
  let judged: number | null = null;
  return {
    add(k: number, issue: Issue) { issues.push(issue); judged ??= k; },
    done() { t.issues = issues; t.tJudge = judged === null ? t.t : time(r, judged); },
  };
}

/** Straightest the limb got in the window: the angle and the frame. */
function straightest(r: Run, frames: number[], joint: LimbJoint): { at: number; deg: number } | null {
  const at = best(frames, (k) => limbAngles(r, k, joint).vis >= MIN_VIS, (k) => -limbAngles(r, k, joint).straight);
  return at === null ? null : { at, deg: limbAngles(r, at, joint).straight };
}

/** The other hand just hangs when its elbow is this straight and it is lower than this above the hip joint (cm). */
const HANGING_ELBOW = 150, HANGING_BELOW = 10;
const ARM_LANDMARKS = { L: { wrist: 15, hip: 23 }, R: { wrist: 16, hip: 24 } } as const;
/** Pulling hand against the hip of its side, from the world landmarks (the avatar's short trunk drags wrists down). cm. */
function pullingHand(r: Run, k: number, side: 'L' | 'R', scale: number) {
  const ch = Math.abs(Math.cos(r.heading[k])), w = r.world?.[k], id = ARM_LANDMARKS[side];
  let x: number, y: number, z: number;
  if (w) {
    const dx = (w[id.wrist * 4] - w[id.hip * 4]) * scale, dz = -(w[id.wrist * 4 + 2] - w[id.hip * 4 + 2]) * scale, c = Math.cos(-r.heading[k]), s = Math.sin(-r.heading[k]);
    x = dx * c + dz * s; z = dz * c - dx * s; y = -(w[id.wrist * 4 + 1] - w[id.hip * 4 + 1]) * scale;
  } else {
    const d = sub(r.joints[k][('wrist' + side) as keyof Joints], r.joints[k][('hip' + side) as keyof Joints]);
    x = d.x; y = d.y; z = d.z;
  }
  return { reach: Math.hypot(x * (ch >= 0.75 ? 1 : 0.3), z) * 100, high: y * 100 };
}

/**
 * Both hands brought together while settled: a two-handed movement, none of the one-hand techniques the limits are about.
 * Within 25 cm in space, or all but touching on the picture (depth between overlapping hands is guesswork).
 */
function handsTogether(r: Run, k: number, scale: number): boolean {
  const w = r.world?.[k], p = r.image?.[k];
  if (!w || seenAt(r, k, 15) < MIN_VIS || seenAt(r, k, 16) < MIN_VIS) return false;
  if (Math.hypot(w[60] - w[64], w[61] - w[65], w[62] - w[66]) * scale < 0.25) return true;
  return !!p?.length && Math.hypot(p[45] - p[48], p[46] - p[49]) < 0.1 * Math.hypot(p[33] + p[36] - p[69] - p[72], p[34] + p[37] - p[70] - p[73]);
}

/** The faults of a hand technique under its current name, judged over its settled window. */
export function judgeArm(r: Run, t: Technique, rules: ScoringRules = DEFAULT_RULES, scale = r.world ? legScale(r.world) : 1): void {
  const side = t.tip.endsWith('L') ? 'L' : 'R', other = side === 'L' ? 'R' : 'L', frames = window_(r, t), f = faults(r, t);
  const rule = (param: string) => activeParam(rules, `${t.name}.${param}`);
  const joint = (k: number, n: string) => r.joints[k][(n + side) as keyof Joints];
  const tipSeen = (k: number) => seenAt(r, k, ARM_LANDMARKS[side].wrist) >= MIN_VIS;
  if (!t.confident) return f.done();
  // a punch into the open palm or a guarded block still needs the right elbow; the rest is about hands working apart
  const together = frames.some((k) => handsTogether(r, k, scale));
  if (together && !t.name.startsWith('momtong')) return f.done();
  const slack = noiseCm(rules), elbow = rule('elbow'), ext = elbow && straightest(r, frames, elbowOf(t.tip));
  if (elbow && ext && ext.deg < elbow.min - noiseDeg(rules)) f.add(ext.at, iss('d01_17', ext.deg, [elbow.min, elbow.max], 'deg'));
  if (elbow && t.name === 'momtongMakki') {
    const seen = (k: number) => limbAngles(r, k, elbowOf(t.tip)).vis >= MIN_VIS, bent = (k: number) => limbAngles(r, k, elbowOf(t.tip)).bent, at = best(frames, seen, bent);
    if (at !== null && bent(at) > elbow.max + noiseDeg(rules)) f.add(at, iss('d01_17', bent(at), [elbow.min, elbow.max], 'deg'));
  }
  if (together) return f.done();
  /** One limit, on the value of the best settled frame. */
  const atMost = (param: string, key: string, value: (k: number) => number, when = tipSeen) => {
    const x = rule(param), at = x ? best(frames, when, value) : null;
    if (x && at !== null && value(at) > x.max + slack) f.add(at, iss(key, value(at), [0, x.max], 'cm'));
  };
  atMost('low', 'd01_15', (k) => (joint(k, 'shoulder').y - joint(k, 'wrist').y) * 100);
  atMost('centre', 'd01_14', (k) => Math.abs(joint(k, 'wrist').x - r.joints[k].chest.x) * 100, (k) => tipSeen(k) && Math.abs(Math.cos(r.heading[k])) >= 0.75);
  atMost('height', 'd01_15', (k) => (r.joints[k].head.y + 0.12 - joint(k, 'wrist').y) * 100);
  // the pulling hand: first how far from the hip, then how high it sits
  const far = rule('hikite'), level = rule('hikiteHeight'), pullSeen = (k: number) => seenAt(r, k, ARM_LANDMARKS[other].wrist) >= MIN_VIS;
  // blocks and strikes come with the other hand at the hip or guarding the chest: only a hand that is at neither is a fault
  const guard = rule('guard');
  if (guard) {
    const loose = (k: number) => { const h = pullingHand(r, k, other, scale); return Math.max(h.reach - guard.max, limbAngles(r, k, elbowOf(other)).a3 >= HANGING_ELBOW ? HANGING_BELOW - h.high : -Infinity); };
    const at = best(frames, pullSeen, loose);
    if (at !== null && loose(at) > slack) f.add(at, iss('d01_21', pullingHand(r, at, other, scale).reach, [0, guard.max], 'cm'));
  }
  const near = far ? best(frames, pullSeen, (k) => pullingHand(r, k, other, scale).reach) : null;
  if (far && near !== null && pullingHand(r, near, other, scale).reach >= far.max + slack) return f.add(near, iss('d01_21', pullingHand(r, near, other, scale).reach, [0, far.max], 'cm')), f.done();
  if (level) {
    const off = (k: number) => { const h = pullingHand(r, k, other, scale).high; return Math.max(level.min - h, h - level.max); };
    const at = best(frames, pullSeen, off);
    if (at !== null && off(at) >= slack) f.add(at, iss('d01_21', pullingHand(r, at, other, scale).high, [level.min, level.max], 'cm'));
  }
  f.done();
}

/** Arm techniques (punch / block / strike) from wrist movements relative to the pelvis. */
export function detectArmTechniques(r: Run, rules: ScoringRules = DEFAULT_RULES): Technique[] {
  const out: Technique[] = [], fs = r.rate, S = r.joints.length, scale = r.world ? legScale(r.world) : 1;
  for (const tip of ['wristL', 'wristR'] as const) {
    const side = tip.endsWith('L') ? 'L' : 'R', sg = side === 'L' ? 1 : -1;
    const c = tipSpeedRelPelvis(col(r, tip), col(r, 'pelvis'), fs);
    const high = (k: number) => r.joints[k][tip].y - r.joints[k][('shoulder' + side) as keyof Joints].y;
    let lastEnd = -1;
    for (const { m, p, g, end } of armStrokes(c, fs)) {
      if (m < lastEnd) continue;
      const h = c[p], J = r.joints[g], v = J[tip], sh = J[('shoulder' + side) as keyof Joints];
      const w = sub(rel(r, g, tip), rel(r, m, tip));
      if (len(w) < 0.2) continue;
      const ch = Math.abs(Math.cos(r.heading[g]));
      // a hand that stops at its own hip or waist has been pulled back, not used: read off the world landmarks like the pulling hand
      // (an unseen wrist is only a guess there, so it keeps the avatar test)
      const seen = seenAt(r, g, ARM_LANDMARKS[side].wrist) >= MIN_VIS, pulled = seen ? pullingHand(r, g, side, scale) : null;
      const hip = J[('hip' + side) as keyof Joints];
      const chambered = pulled ? pulled.reach < 22 && pulled.high > -12 && pulled.high < 35
        : Math.hypot((v.x - hip.x) * ch, v.z - hip.z) < 0.22 && Math.abs(v.y - (hip.y + 0.05)) < 0.2 && v.z < hip.z + 0.15;
      let hold = 0; while (g + hold < S && c[g + hold] < Math.max(h * 0.45, 1)) hold++;
      // the video ends before the hand has stayed still: where the technique would have stopped is unknown
      const cutOff = hold < 0.1 * fs && g + hold >= S;
      const p0 = J.pelvis;
      if ((hold < 0.1 * fs && g + hold < S) || chambered
        || (v.y > p0.y - 0.05 && v.y < p0.y + 0.2 && Math.abs(v.x - p0.x) < 0.25 && v.z - p0.z < 0.3 && v.z - p0.z > -0.05)) continue;
      const frames = Array.from({ length: end - g + 1 }, (_, i) => g + i), joint = elbowOf(tip);
      let ext = 0; for (const k of frames) ext = Math.max(ext, limbAngles(r, k, joint).straight);
      // the launch: the arm most folded before it lands
      let l = m; for (let k = m; k <= Math.max(m, g - Math.round(fs * 0.1)); k++) if (limbAngles(r, k, joint).a3 < limbAngles(r, l, joint).a3) l = k;
      let top = -Infinity, bottom = Infinity; for (let k = m; k <= g; k++) { top = Math.max(top, high(k)); bottom = Math.min(bottom, high(k)); }
      const from = sub(rel(r, g, tip), rel(r, l, tip)), fore = sub(v, J[('elbow' + side) as keyof Joints]);
      const shape: ArmShape = {
        dy: v.y - sh.y, headDy: v.y - J.head.y, pelvisDy: v.y - J.pelvis.y, rise: w.y, top, bottom,
        launch: high(l), across: -(r.joints[l][tip].x - r.joints[l].chest.x) * sg,
        reach: v.z - sh.z, fwd: from.z, side: Math.abs(from.x * ch), ext, pointing: fore.z > Math.abs(fore.x) && fore.z > Math.abs(fore.y),
      };
      const name = armName(shape);
      const elbowNames = [...new Set([armName({ ...shape, ext: 100 }), armName({ ...shape, ext: 120 }), armName({ ...shape, ext: 180, reach: shape.reach * 1.3, fwd: shape.fwd + shape.reach * 0.3 })])].filter((n) => n !== name);
      let C = g; while (C < S - 1 && c[C] > h * 0.25 && C - p < Math.round(fs * 0.45)) C++;
      const snap = clamp01((0.3 - (C - p) / fs) / 0.2);
      const sx = w.x * sg;
      const dir = name === 'momtongMakki' && ch >= 0.6 && Math.abs(sx) > 0.1 ? (sx < 0 ? 'an' : 'bakkat') : undefined;
      const t: Technique = { name, limb: 'arm', tip, t0: time(r, m), tPeak: time(r, p), t: time(r, g), tHold: time(r, end), tJudge: time(r, g), confident: !cutOff && armSure(shape, name), speed: h, power: power(h, snap, 'arm'), snap, extension: ext, height: v.y, issues: [], ...(dir ? { dir } : {}), ...(elbowNames.length ? { elbowNames } : {}) };
      judgeArm(r, t, rules, scale);
      out.push(t);
      lastEnd = g;
    }
  }
  return out;
}

/**
 * Kick family from camera-independent world geometry (own method; the reference's heading-based rule failed on side kicks because the
 * hip line, hence the heading, degenerates when the trunk tilts). Features at the apex:
 *  cHip = |cos(leg direction, hip line)|  (≈0 front kick, ≈1 leg extended along the hip axis = side kick),
 *  tilt = trunk angle from vertical, yaw = pelvis rotation during the kick.
 * Thresholds tuned on 8 hand-checked kicks (4 side, 4 front); round kick has no sample: INFERRED.
 */
export function kickFeatures(r: Run, h: number, k: number, side: 'L' | 'R') {
  const w = r.world; if (!w) return null;
  const P = (i: number, n: number) => ({ x: w[i][n * 4], y: -w[i][n * 4 + 1], z: -w[i][n * 4 + 2] });
  const mid = (i: number, a: number, b: number) => { const p = P(i, a), q = P(i, b); return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2 }; };
  const nrm = (v: Vec3) => Math.hypot(v.x, v.y, v.z) || 1;
  const leg = sub(P(k, side === 'L' ? 27 : 28), P(k, side === 'L' ? 23 : 24)), hl = sub(P(k, 23), P(k, 24)), tk = sub(mid(k, 11, 12), mid(k, 23, 24));
  const cHip = Math.abs(leg.x * hl.x + leg.y * hl.y + leg.z * hl.z) / nrm(leg) / nrm(hl);
  const tilt = (Math.acos(Math.max(-1, Math.min(1, tk.y / nrm(tk)))) * 180) / Math.PI;
  const yawOf = (i: number) => { const v = sub(P(i, 23), P(i, 24)); return Math.atan2(v.z, v.x); };
  let dy = Math.abs(wrapA(yawOf(k) - yawOf(Math.max(0, h - 2)))); if (dy > Math.PI / 2) dy = Math.PI - dy;
  return { cHip, tilt, yaw: (dy * 180) / Math.PI };
}
export function kickFamily(f: { cHip: number; tilt: number; yaw: number }): 'apChagi' | 'dollyoChagi' | 'yeopChagi' {
  if ((f.cHip >= 0.55 && f.tilt >= 50) || f.cHip >= 0.8) return 'yeopChagi';
  if (f.cHip >= 0.45 && f.yaw >= 30) return 'dollyoChagi';
  return 'apChagi';
}

/** The family stays the same when the features are moved by their reading error. */
function kickSure(f: { cHip: number; tilt: number; yaw: number }): boolean {
  const name = kickFamily(f);
  return [-1, 1].every((s) => [{ ...f, cHip: f.cHip + 0.05 * s }, { ...f, tilt: f.tilt + 5 * s }, { ...f, yaw: f.yaw + 5 * s }].every((n) => kickFamily(n) === name));
}

const LEG_LANDMARKS = { L: { hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31 }, R: { hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32 } } as const;

/** Angle on the floor between where the standing foot points and where the kick goes (0 = same way). null when the foot cannot be read. */
function supportTurn(r: Run, k: number, side: 'L' | 'R', scale: number, footUnit: number): number | null {
  const w = r.world?.[k], stand = LEG_LANDMARKS[side === 'L' ? 'R' : 'L'], kick = LEG_LANDMARKS[side];
  if (!w || seenAt(r, k, kick.ankle) < MIN_VIS) return null;
  const at = (i: number, n: number): Vec3 => ({ x: r.world![i][n * 4] * scale, y: -r.world![i][n * 4 + 1] * scale, z: -r.world![i][n * 4 + 2] * scale });
  const samples = [];
  for (let i = Math.max(0, k - 2); i <= Math.min(r.world!.length - 1, k + 2); i++) samples.push({ heel: at(i, stand.heel), toe: at(i, stand.toe) });
  const heel = at(k, stand.heel), toe = at(k, stand.toe);
  if (!evaluateFootOrientationReliability({ heel, toe, vis: Math.min(seenAt(r, k, stand.heel), seenAt(r, k, stand.toe)), footUnit, camYawRad: r.heading[k], samples }).observable) return null;
  const a = at(k, kick.ankle), l = at(k, 23), h = at(k, 24), gx = a.x - (l.x + h.x) / 2, gz = a.z - (l.z + h.z) / 2;
  // a leg going straight up has no direction on the floor
  if (Math.hypot(gx, gz) < 0.2) return null;
  return (Math.abs(wrapA(Math.atan2(toe.x - heel.x, toe.z - heel.z) - Math.atan2(gx, gz))) * 180) / Math.PI;
}

/** The leg counts as folded again below this knee angle. */
const FOLDED = 135;
/**
 * How high the knee was above the hip once the kicking leg had been folded again (cm). A leg that comes down without folding
 * is read where it lands. null when the leg was not seen well enough on its way down.
 */
function recovery(r: Run, from: number, to: number, side: 'L' | 'R'): { at: number; high: number } | null {
  const joint: LimbJoint = side === 'L' ? 'kneeL' : 'kneeR';
  const high = (k: number) => (r.joints[k][('knee' + side) as keyof Joints].y - r.joints[k][('hip' + side) as keyof Joints].y) * 100;
  let seen = 0, top: { at: number; high: number } | null = null;
  for (let k = from; k <= to; k++) {
    const x = limbAngles(r, k, joint);
    if (x.vis < MIN_VIS) continue;
    seen++;
    if (x.bent <= FOLDED && (!top || high(k) > top.high)) top = { at: k, high: high(k) };
  }
  if (seen < 3 || seen < 0.8 * (to - from + 1)) return null;
  return top ?? { at: to, high: high(to) };
}

/** The foot points must be seen this well for a shift of the standing foot. */
const FOOT_VIS = 0.7;
/**
 * How far the standing foot left its place between frames h and m (cm), read on the picture with the camera's own movement taken
 * out. Turning on the ball or the heel leaves one end where it was, so the end that moved less counts. null when it cannot be read.
 */
function supportShift(r: Run, h: number, m: number, side: 'L' | 'R', scale: number): { at: number; cm: number } | null {
  const { world, image, camera } = r, f = LEG_LANDMARKS[side === 'L' ? 'R' : 'L'], part = camera?.[h]?.[2];
  if (!world || !image || !camera || part === undefined) return null;
  const sizes: number[] = [];
  for (let k = h; k <= m; k++) {
    const p = image[k], w = world[k], c = camera[k];
    if (!p?.length || !c || c[2] !== part || [f.heel, f.toe, f.ankle, f.hip].some((i) => p[i * 3 + 1] < 0.01 || p[i * 3 + 1] > 0.985 || w[i * 4 + 3] < FOOT_VIS)) return null;
    sizes.push((Math.hypot(w[f.hip * 4] - w[f.ankle * 4], w[f.hip * 4 + 1] - w[f.ankle * 4 + 1]) * scale) / Math.max(1e-6, Math.hypot(p[f.hip * 3] - p[f.ankle * 3], p[f.hip * 3 + 1] - p[f.ankle * 3 + 1])));
  }
  const size = median(sizes) * 100, moved = (k: number, i: number) => Math.hypot(image[k][i * 3] - camera[k]![0] - image[h][i * 3] + camera[h]![0], image[k][i * 3 + 1] - camera[k]![1] - image[h][i * 3 + 1] + camera[h]![1]) * size;
  let out = { at: h, cm: 0 };
  for (let k = h; k <= m; k++) { const cm = Math.min(moved(k, f.heel), moved(k, f.toe)); if (cm > out.cm) out = { at: k, cm }; }
  return out;
}

/** The faults of a kick whose leg is up from frame h to m: on the best frame of its settled window, then on the way down, then the standing leg. */
function judgeKick(r: Run, t: Technique, standingPelvisY: number, rules: ScoringRules, h: number, m: number, footUnit: number): void {
  const side = t.tip.endsWith('L') ? 'L' : 'R', joint: LimbJoint = side === 'L' ? 'kneeL' : 'kneeR', ankle = side === 'L' ? 27 : 28, frames = window_(r, t), f = faults(r, t);
  const height = activeParam(rules, `${t.name}.height`), straight = activeParam(rules, `${t.name}.knee`);
  // measured against the eyes of the athlete standing upright, so that leaning back during the kick does not lower the mark
  const eye = standingPelvisY + AVATAR.spine + AVATAR.chestToNeck + AVATAR.neck + AVATAR.headR;
  const under = (k: number) => (eye - r.joints[k][t.tip as keyof Joints].y) * 100;
  const headSeen = r.joints.slice(0, Math.round(r.rate)).some((_, k) => seenAt(r, k, 0) >= MIN_VIS);
  const up = height && headSeen ? best(frames, (k) => seenAt(r, k, ankle) >= MIN_VIS, under) : null;
  if (height && up !== null && under(up) > height.max + noiseCm(rules)) f.add(up, iss('d01_25', under(up), [-100, height.max], 'cm'));
  const ext = straightest(r, frames, joint);
  if (ext) t.extension = ext.deg;
  if (straight && ext && ext.deg < straight.min - noiseDeg(rules)) f.add(ext.at, iss('d01_27', ext.deg, [straight.min, 180], 'deg'));
  const scale = r.world ? legScale(r.world) : 1, turn = activeParam(rules, `${t.name}.supportTurn`);
  if (turn) {
    const read = new Map(frames.map((k) => [k, supportTurn(r, k, side, scale, footUnit)]));
    const off = (k: number) => Math.max(turn.min - read.get(k)!, read.get(k)! - turn.max);
    const at = best(frames, (k) => read.get(k) !== null, off);
    // the direction of a foot is read as roughly as in a stance, so it gets the same margin
    if (at !== null && off(at) > computeStanceTolerance(stanceTolerancePct(rules)).marginDeg) f.add(at, iss('d01_28', read.get(at)!, [turn.min, turn.max], 'deg'));
  }
  const stand = activeParam(rules, 'kickBalance.supportKnee'), knee = stand && straightest(r, frames, side === 'L' ? 'kneeR' : 'kneeL');
  const buckled = !!stand && !!knee && knee.deg < stand.min - noiseDeg(rules);
  if (buckled) f.add(knee.at, iss('d03_15', knee.deg, [stand.min, 180], 'deg'));
  // From the side the picture shows the knee better than the depth estimate, which reads a bent support leg as straight
  const side2d = activeParam(rules, 'kickBalance.supportKneeSide');
  if (!buckled && side2d && r.image && sideOn(r, frames[0], frames[frames.length - 1])) {
    const other = side === 'L' ? 'kneeR' : 'kneeL';
    const read = frames.flatMap((k) => { const a = limbAngles(r, k, other); return a.a2 !== null && a.vis >= MIN_VIS ? [a.a2] : []; });
    if (read.length >= 3 && median(read) < side2d.min - noiseDeg(rules)) f.add(frames[0], { ...iss('d03_15', median(read), [side2d.min, 180], 'deg'), suggest: true });
  }
  f.done();
  // what follows happens outside the settled window and carries its own time
  const back = activeParam(rules, `${t.name}.recover`), fold = back && recovery(r, Math.min(m, frames[frames.length - 1] + 1), m, side);
  if (back && fold && fold.high < back.min - noiseCm(rules)) t.issues.push({ ...iss('d01_32', fold.high, [back.min, back.max], 'cm'), at: time(r, fold.at) });
  const light = activeParam(rules, 'kickBalance.shift'), strong = activeParam(rules, 'kickBalance.shiftStrong'), shift = light || strong ? supportShift(r, h, m, side, scale) : null;
  if (!shift || buckled) return;
  const add = (key: string, max: number) => t.issues.push({ ...iss(key, shift.cm, [0, max], 'cm'), at: time(r, shift.at) });
  if (strong && shift.cm > strong.max) add('d03_15', strong.max);
  else if (light && shift.cm > light.max) add('d01_35', light.max);
}

/** Kicks: ankle ≥0.3 m above the other ankle; family from lateral angle, direction and heading change. */
export function detectKicks(r: Run, standingPelvisY: number, rules: ScoringRules = DEFAULT_RULES, footUnit = 0.25, /** Names the kick in place of the reading of its path. */ nameFor?: (tip: string, t: number) => string | null): (Technique & { t1: number })[] {
  const out: (Technique & { t1: number })[] = [], fs = r.rate, S = r.joints.length;
  for (const tip of ['ankleL', 'ankleR'] as const) {
    const side = tip.endsWith('L') ? 'L' : 'R', otherTip = side === 'L' ? 'ankleR' : 'ankleL', hipN = (side === 'L' ? 'hipL' : 'hipR') as keyof Joints, kneeN = (side === 'L' ? 'kneeL' : 'kneeR') as keyof Joints;
    const d = tipSpeedRelPelvis(col(r, tip), col(r, 'pelvis'), fs);
    const u = r.joints.map((j) => j[tip].y - j[otherTip].y);
    for (let p = 0; p < S; p++) {
      if (u[p] < 0.3) continue;
      // the flight only: a raised heel in a deep stance reads up to ~0.2 m between the ankles and must not swallow the hand techniques
      let h = p; while (h > 0 && u[h - 1] > KICK_UP) h--;
      let m = p; while (m < S - 1 && u[m + 1] > KICK_UP) m++;
      p = m;
      let g = 0; for (let e = h; e <= m; e++) g = Math.max(g, u[e]);
      // the apex is where the leg is longest while the ankle is still high, not after it has been put down again
      let k = h, reach = -1;
      for (let e = h; e <= m; e++) { const q = len(sub(r.joints[e][tip], r.joints[e][hipN])); if (u[e] >= 0.7 * g && q > reach) { reach = q; k = e; } }
      let v = h; for (let e = h; e <= k; e++) if (d[e] > d[v]) v = e;
      const peak = d[v];
      if (peak < MIN_KICK_PEAK || g < 0.4) continue;
      const J = r.joints[k], ank = J[tip], hip = J[hipN];
      const knee = jointAngle(hip, J[kneeN], ank), sg = side === 'L' ? 1 : -1;
      const lat = (ank.x - hip.x) * sg, fwd = ank.z - hip.z;
      const back = Math.max(h, k - Math.round(fs * 0.1));
      const P = sub(rel(r, k, tip), rel(r, back, tip));
      const N = (-P.x * sg) / Math.max(1e-6, len(P));
      const turn = Math.abs(wrapA(r.heading[k] - r.heading[Math.max(h, k - Math.round(fs * 0.35))]));
      const T = Math.abs(Math.cos(r.heading[k])) >= 0.5;
      const feat = kickFeatures(r, h, k, side);
      const name = feat ? kickFamily(feat) : (Math.atan2(lat, fwd) * 180) / Math.PI > 55 && (T || turn > 0.7) ? 'yeopChagi' : (T && N > 0.4) || turn > 0.7 ? 'dollyoChagi' : 'apChagi';
      const snap = kickSnap(d[k], peak);
      let end = k; while (end < m && end - k < Math.round(fs * HOLD_S) && u[end + 1] >= 0.7 * g) end++;
      const t = { name, limb: 'leg' as const, tip, t0: time(r, h), tPeak: time(r, v), t: time(r, k), t1: time(r, m), tHold: time(r, end), tJudge: time(r, k), confident: true, speed: peak, power: power(peak, snap, 'leg'), snap, extension: knee, height: ank.y, nameSure: m < S - 1 && !!feat && kickSure(feat), issues: [] as Issue[] };
      const given = nameFor?.(tip, t.t);
      if (given) { t.name = given as typeof t.name; t.nameSure = true; }
      // the recording ends with the leg still up: it may yet go higher and straighter
      if (m < S - 1) judgeKick(r, t, standingPelvisY, rules, h, m, footUnit);
      out.push(t);
    }
  }
  return out;
}
