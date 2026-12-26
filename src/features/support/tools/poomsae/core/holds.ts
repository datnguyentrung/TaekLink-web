// Port of the Poomsae analysis spec (see docs: analysis/algorithms/poomsae-analysis.md) into TaekLink. Algorithm unchanged; module layout is TaekLink-owned.
import type { Run, Joints } from './skeleton';
import { tipSpeedRelPelvis, len, sub } from './geometry';

export interface Span { k0: number; k1: number }
const col = (r: Run, n: keyof Joints) => r.joints.map((j) => j[n]);
const pel = (r: Run) => col(r, 'pelvis');
const smooth = (a: number[], rad: number) => a.map((_, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - rad); k <= Math.min(a.length - 1, i + rad); k++) { s += a[k]; n++; } return s / n; });

/** Stationary holds: both ankles slow relative to pelvis and at similar height, ≥0.3 s, gaps ≤0.1 s merged. */
export function findHolds(r: Run, o: { speed?: number; minSec?: number } = {}): Span[] {
  const speed = o.speed ?? 0.45, minSec = o.minSec ?? 0.3;
  const fs = r.rate, rad = Math.max(1, Math.round(fs * 0.1));
  const sl = smooth(tipSpeedRelPelvis(col(r, 'ankleL'), pel(r), fs), rad), sr = smooth(tipSpeedRelPelvis(col(r, 'ankleR'), pel(r), fs), rad);
  const still = r.joints.map((j, i) => Math.abs(j.ankleL.y - j.ankleR.y) < 0.2 && sl[i] < speed && sr[i] < speed);
  const runs: Span[] = [];
  for (let i = 0; i < still.length; i++) { if (!still[i]) continue; let k = i; while (k < still.length - 1 && still[k + 1]) k++; runs.push({ k0: i, k1: k }); i = k; }
  const merged: Span[] = [];
  for (const s of runs) { const p = merged[merged.length - 1]; if (p && s.k0 - p.k1 <= Math.round(fs * 0.1)) p.k1 = s.k1; else merged.push({ ...s }); }
  return merged.filter((s) => s.k1 - s.k0 + 1 >= Math.round(fs * minSec));
}
/** Crane (hakdari) spans: one ankle ≥0.25 m above the other, within 0.28 m of the standing knee, AND held still (not kicking/retracting), ≥0.5 s. */
export function findCranes(r: Run, o: { speed?: number; minSec?: number } = {}): (Span & { stand: 'L' | 'R' })[] {
  const speed = o.speed ?? 0.55, minSec = o.minSec ?? 0.5;
  const fs = r.rate, rad = Math.max(1, Math.round(fs * 0.1));
  const sl = smooth(tipSpeedRelPelvis(col(r, 'ankleL'), pel(r), fs), rad);
  const sr = smooth(tipSpeedRelPelvis(col(r, 'ankleR'), pel(r), fs), rad);
  const at = (i: number): 'L' | 'R' | null => {
    const j = r.joints[i];
    for (const s of ['L', 'R'] as const) {
      const other = s === 'L' ? j.ankleR : j.ankleL, own = s === 'L' ? j.ankleL : j.ankleR, knee = s === 'L' ? j.kneeL : j.kneeR;
      const otherSpeed = s === 'L' ? sr[i] : sl[i];
      if (other.y - own.y > 0.25 && len(sub(other, knee)) < 0.28 && otherSpeed < speed) return s;
    }
    return null;
  };
  const out: (Span & { stand: 'L' | 'R' })[] = [];
  for (let i = 0; i < r.joints.length; i++) {
    const s = at(i); if (!s) continue;
    let k = i; while (k < r.joints.length - 1 && at(k + 1) === s) k++;
    if (k - i + 1 >= Math.round(fs * minSec)) out.push({ k0: i, k1: k, stand: s });
    i = k;
  }
  return out;
}
/** Quiet spans (all four tips <0.6 m/s for ≥0.25 s) with mean tip speed as "wobble". */
export function findWobble(r: Run): { k0: number; k1: number; wobble: number }[] {
  const names = ['wristL', 'wristR', 'ankleL', 'ankleR'] as const;
  const sp = names.map((n) => tipSpeedRelPelvis(col(r, n), pel(r), r.rate));
  const quiet = (i: number) => sp.every((s) => s[i] < 0.6);
  const out: { k0: number; k1: number; wobble: number }[] = [];
  const min = Math.round(r.rate * 0.25);
  for (let i = 0; i < r.joints.length; i++) {
    if (!quiet(i)) continue;
    let k = i; while (k < r.joints.length - 1 && quiet(k + 1)) k++;
    if (k - i + 1 >= min) { let w = 0; for (let m = i; m <= k; m++) w += sp.reduce((s, x) => s + x[m], 0) / 4; out.push({ k0: i, k1: k, wobble: w / (k - i + 1) }); }
    i = k;
  }
  return out;
}

/** Looser holds (ankles < 1.1 m/s, ≥ 0.25 s, not within 0.15 s of a strict hold) that do not overlap strict holds or kick windows: the stances the strict rule misses between steps. */
export function findSoftHolds(r: Run, strict: Span[], blocked: Span[]): Span[] {
  const min = Math.max(4, Math.round(r.rate * 0.25)), near = Math.round(r.rate * 0.15), out: Span[] = [];
  const taken = [...strict, ...blocked].sort((a, b) => a.k0 - b.k0);
  for (const s of findHolds(r, { speed: 1.1, minSec: 0.18 })) {
    let cur = s.k0;
    const parts: Span[] = [];
    for (const t of taken) { if (t.k1 < cur || t.k0 > s.k1) continue; if (t.k0 > cur) parts.push({ k0: cur, k1: t.k0 - 1 }); cur = Math.max(cur, t.k1 + 1); }
    if (cur <= s.k1) parts.push({ k0: cur, k1: s.k1 });
    out.push(...parts.filter((p) => p.k1 - p.k0 + 1 >= min && !strict.some((q) => p.k0 - q.k1 <= near && p.k0 >= q.k1 || q.k0 - p.k1 <= near && q.k0 >= p.k1)));
  }
  return out;
}
