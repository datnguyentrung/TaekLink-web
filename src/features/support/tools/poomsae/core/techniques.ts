// Port of the Poomsae analysis spec (see docs: analysis/algorithms/poomsae-analysis.md) into TaekLink. Algorithm unchanged; module layout is TaekLink-owned.
import type { Run, Joints } from './skeleton';
import type { Vec3 } from './types';
import { jointAngle, tipSpeedRelPelvis, len, sub, clamp01 } from './geometry';
import { power, kickSnap } from './presentation';
import { DEFAULT_RULES, activeParam } from './rules';
import type { ScoringRules } from './rules';

export interface Issue { key: string; value: number; ideal: [number, number]; unit: 'deg' | 'cm' }
export interface Technique { name: string; limb: 'arm' | 'leg'; tip: string; t0: number; tPeak: number; t: number; speed: number; power: number; snap: number; extension: number; height: number; issues: Issue[]; dir?: 'an' | 'bakkat' }
const MIN_ARM_PEAK = 2, MIN_KICK_PEAK = 3, REACH = 0.54, LOW_SHOULDER = 0.3;
const iss = (key: string, value: number, ideal: [number, number], unit: 'deg' | 'cm'): Issue => ({ key, value: unit === 'deg' ? Math.round(value) : Math.round(value * 10) / 10, ideal, unit });
const rel = (r: Run, k: number, n: keyof Joints): Vec3 => sub(r.joints[k][n], r.joints[k].pelvis);
const time = (r: Run, k: number) => r.t0 + k / r.rate;
const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const col = (r: Run, n: keyof Joints) => r.joints.map((j) => j[n]);

/** Arm techniques (punch / block / strike) from wrist speed peaks relative to pelvis. */
export function detectArmTechniques(r: Run, rules: ScoringRules = DEFAULT_RULES): Technique[] {
  const out: Technique[] = [], fs = r.rate, S = r.joints.length;
  const after = Math.round(fs * 0.6), decay = Math.round(fs * 0.45);
  for (const tip of ['wristL', 'wristR'] as const) {
    const side = tip.endsWith('L') ? 'L' : 'R';
    const c = tipSpeedRelPelvis(col(r, tip), col(r, 'pelvis'), fs);
    let lastEnd = -1, lastEnd2 = -1;
    for (let p = 1; p < S - 1; p++) {
      if (p <= lastEnd || c[p] < MIN_ARM_PEAK || c[p] < c[p - 1] || c[p] <= c[p + 1]) continue;
      const h = c[p];
      let m = p; while (m > 0 && p - m < after && c[m - 1] > h * 0.25) m--;
      let g = -1;
      for (let b = p + 1; b < Math.min(S, p + decay); b++) if (c[b] < h * 0.3) { g = b; break; }
      if (g < 0) { g = p + 1; for (let b = p + 1; b < Math.min(S, p + decay); b++) if (c[b] < c[g]) g = b; }
      lastEnd = g;
      if (m < lastEnd2) continue;
      const J = r.joints[g], v = J[tip], sh = J[('shoulder' + side) as keyof Joints], hip = J[('hip' + side) as keyof Joints];
      const w = sub(rel(r, g, tip), rel(r, m, tip));
      if (len(w) < 0.2) continue;
      let hold = 0; while (g + hold < S && c[g + hold] < Math.max(h * 0.45, 1)) hold++;
      const ch = Math.abs(Math.cos(r.heading[g]));
      const p0 = J.pelvis;
      if ((hold < 0.1 * fs && g + hold < S) || (Math.hypot((v.x - hip.x) * ch, v.z - hip.z) < 0.22 && Math.abs(v.y - (hip.y + 0.05)) < 0.2 && v.z < hip.z + 0.15)
        || (v.y > p0.y - 0.05 && v.y < p0.y + 0.2 && Math.abs(v.x - p0.x) < 0.25 && v.z - p0.z < 0.3 && v.z - p0.z > -0.05)) continue;
      let ext = 0;
      for (let b = Math.max(p, g - 2); b <= Math.min(S - 1, g + hold); b++) { const q = r.joints[b]; ext = Math.max(ext, jointAngle(q[('shoulder' + side) as keyof Joints], q[('elbow' + side) as keyof Joints], q[tip])); }
      const R = v.z - sh.z, A = w.x * ch;
      const low = v.y < J.pelvis.y + 0.05 || v.y < sh.y - LOW_SHOULDER;
      let name: string; // punch additionally requires the hand not to rise/fall > 0.3 m during the motion (own addition: a rising fist ending at the shoulder is a block, frame #6 @14.8 s)
      if (v.y > J.head.y - 0.02 && v.y > sh.y + 0.2 && w.y > 0.2) name = 'eolgulMakki';
      else if (low && (w.y < -0.2 || (w.y < -0.05 && v.y < sh.y - 0.35))) name = 'araeMakki'; // 2nd clause: own tuning, a shallow downward sweep (the pelvis drops with the lunge) still counts when the wrist ends ≥35 cm below the shoulder (checked on frame #13 @29.7 s)
      else if (!low && Math.abs(w.y) <= 0.3 && ((R > REACH * 0.6 && ext >= 140 && w.z > 0.15) || (R > 0.25 && ext >= 120 && w.z > 0.22 && w.z > Math.abs(A) * 1.2))) name = v.y > sh.y + 0.06 ? 'eolgulJireugi' : 'momtongJireugi';
      else if (ext < 135 && Math.abs(v.y - sh.y) < 0.25 && R > 0.08) name = 'momtongMakki';
      else name = 'chigi';
      const sx = w.x * (side === 'L' ? 1 : -1);
      const dir = name === 'momtongMakki' && ch >= 0.6 && Math.abs(sx) > 0.1 ? (sx < 0 ? 'an' : 'bakkat') : undefined;
      let C = g; while (C < S - 1 && c[C] > h * 0.25 && C - p < decay) C++;
      const snap = clamp01((0.3 - (C - p) / fs) / 0.2);
      const issues: Issue[] = [];
      const other = side === 'L' ? 'R' : 'L', ow = J[('wrist' + other) as keyof Joints], oh = J[('hip' + other) as keyof Joints];
      const reach = Math.hypot((ow.x - oh.x) * (ch >= 0.75 ? 1 : 0.3), ow.z - oh.z);
      const high = (ow.y - oh.y) * 100;
      const rule = (param: string) => activeParam(rules, `${name}.${param}`);
      const elbow = rule('elbow');
      if (elbow && ext < elbow.min) issues.push(iss(name === 'araeMakki' ? 'armBent' : 'punchBent', ext, [elbow.min, 180], 'deg'));
      const lowPunch = rule('low'), dropped = (sh.y - v.y) * 100;
      if (lowPunch && dropped > lowPunch.max) issues.push(iss('punchLow', dropped, [0, lowPunch.max], 'cm'));
      const centre = rule('centre'), aside = Math.abs(v.x - J.chest.x) * 100;
      if (centre && ch >= 0.75 && aside > centre.max) issues.push(iss('offCentre', aside, [0, centre.max], 'cm'));
      const block = rule('height'), under = (J.head.y + 0.12 - v.y) * 100;
      if (block && under > block.max) issues.push(iss('blockLow', under, [0, block.max], 'cm'));
      // the pulling hand: first how far from the hip, then how high it sits
      const far = rule('hikite'), level = rule('hikiteHeight');
      if (far && reach * 100 >= far.max) issues.push(iss('noHikite', reach * 100, [0, far.max], 'cm'));
      else if (level && (high <= level.min || high >= level.max)) issues.push(iss('hikiteHeight', high, [level.min, level.max], 'cm'));
      out.push({ name, limb: 'arm', tip, t0: time(r, m), tPeak: time(r, p), t: time(r, g), speed: h, power: power(h, snap, 'arm'), snap, extension: ext, height: v.y, issues, ...(dir ? { dir } : {}) });
      lastEnd2 = g;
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

/** Kicks: ankle ≥0.3 m above the other ankle; family from lateral angle, direction and heading change. */
export function detectKicks(r: Run, standingPelvisY: number, rules: ScoringRules = DEFAULT_RULES): (Technique & { t1: number })[] {
  const out: (Technique & { t1: number })[] = [], fs = r.rate, S = r.joints.length;
  for (const tip of ['ankleL', 'ankleR'] as const) {
    const side = tip.endsWith('L') ? 'L' : 'R', otherTip = side === 'L' ? 'ankleR' : 'ankleL', hipN = (side === 'L' ? 'hipL' : 'hipR') as keyof Joints, kneeN = (side === 'L' ? 'kneeL' : 'kneeR') as keyof Joints;
    const d = tipSpeedRelPelvis(col(r, tip), col(r, 'pelvis'), fs);
    const u = r.joints.map((j) => j[tip].y - j[otherTip].y);
    for (let p = 0; p < S; p++) {
      if (u[p] < 0.3) continue;
      let h = p; while (h > 0 && u[h - 1] > 0.12) h--;
      let m = p; while (m < S - 1 && u[m + 1] > 0.12) m++;
      p = m;
      let g = 0; for (let e = h; e <= m; e++) g = Math.max(g, u[e]);
      let k = h, best = -1;
      for (let e = h; e <= m; e++) { const q = len(sub(r.joints[e][tip], r.joints[e][hipN])); if (q > best) { best = q; k = e; } }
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
      const issues: Issue[] = [];
      const height = activeParam(rules, `${name}.height`), straight = activeParam(rules, `${name}.knee`), under = (standingPelvisY - ank.y) * 100;
      if (height && under > height.max) issues.push(iss('kickLow', under, [-100, height.max], 'cm'));
      if (straight && knee < straight.min) issues.push(iss('kickBent', knee, [straight.min, 180], 'deg'));
      out.push({ name, limb: 'leg', tip, t0: time(r, h), tPeak: time(r, v), t: time(r, k), t1: time(r, m), speed: peak, power: power(peak, snap, 'leg'), snap, extension: knee, height: ank.y, issues });
    }
  }
  return out;
}
