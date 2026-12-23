/** Hand-flow analysis between techniques (independent implementation of the observed behaviour; analysis/algorithms/hand-flow.md). */
export interface PicFrame { t: number; p: Float32Array } // 33 landmarks × (x,y,visibility), image-normalised
export type FlowStatus = 'smooth' | 'slow' | 'broken' | 'slowBroken';
export interface Transition { t0: number; t1: number; status: FlowStatus; stops: number[]; pushes: number }
export interface Flow { transitions: Transition[]; median: number }
export interface FlowTech { t0: number; t: number; t1?: number; limb: 'arm' | 'leg' }
const C = { still: 0.5, slowS: 1.2, slowX: 1.6, stopFrac: 0.15, stopS: 0.15, dipFrac: 0.35, minS: 0.25, maxS: 3.5 };
const VIS = 0.35, SH = [11, 12], WR = [15, 16], HP = [23, 24];

type W = { t: number; l: number[] | null; r: number[] | null };
/** Wrist positions normalised by torso length around the hip centre. aspect = width/height of the picture. */
export function wristSeries(pic: PicFrame[], aspect: number): W[] {
  return pic.map(({ t, p }) => {
    const x = (i: number) => p[i * 3] * aspect, y = (i: number) => p[i * 3 + 1], v = (i: number) => p[i * 3 + 2];
    const hx = (x(HP[0]) + x(HP[1])) / 2, hy = (y(HP[0]) + y(HP[1])) / 2;
    const torso = Math.hypot((x(SH[0]) + x(SH[1])) / 2 - hx, (y(SH[0]) + y(SH[1])) / 2 - hy);
    if (!(torso > 0.02) || Math.min(v(HP[0]), v(HP[1]), v(SH[0]), v(SH[1])) < VIS) return { t, l: null, r: null };
    const m = (i: number) => (v(i) < VIS ? null : [(x(i) - hx) / torso, (y(i) - hy) / torso, 0]);
    return { t, l: m(WR[0]), r: m(WR[1]) };
  });
}
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function speeds(w: W[], rad: number): (number | null)[] {
  const raw = w.map((s, i) => {
    if (i === 0) return null;
    const q = w[i - 1], dt = s.t - q.t;
    if (!(dt > 0) || dt > 0.25) return null;
    const a = s.l && q.l ? dist(s.l, q.l) / dt : null, b = s.r && q.r ? dist(s.r, q.r) / dt : null;
    return a === null && b === null ? null : Math.max(a ?? 0, b ?? 0);
  });
  return raw.map((v, i) => {
    let s = 0, n = 0;
    for (let k = i - rad; k <= i + rad; k++) { const x = raw[k]; if (x != null) { s += x; n++; } }
    return v === null || n === 0 ? null : s / n;
  });
}
/** Gaps between consecutive techniques (end of the first + 0.1 s → start of the next). */
export function gaps(techs: FlowTech[]) {
  const s = [...techs].sort((a, b) => a.t - b.t), out: { t0: number; t1: number }[] = [];
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1], b = s[i], t0 = (a.limb === 'leg' ? a.t1 ?? a.t : a.t) + 0.1;
    if (b.t0 - t0 >= C.minS) out.push({ t0, t1: b.t0 });
  }
  return out;
}
const r3 = (x: number) => Math.round(x * 1000) / 1000;
export function analyseFlow(w: W[], techs: FlowTech[]): Flow {
  const s2 = speeds(w, 2), s1 = speeds(w, 1), found: { g: { t0: number; t1: number }; d: number; stops: number[]; pushes: number }[] = [];
  for (const g of gaps(techs)) {
    if (g.t1 - g.t0 > C.maxS) continue;
    const idx: number[] = []; w.forEach((f, i) => { if (f.t >= g.t0 && f.t <= g.t1) idx.push(i); });
    if (idx.length < 4) continue;
    const ok = idx.filter((i) => s2[i] !== null);
    if (ok.length < idx.length * 0.7) continue;
    const peak = Math.max(...ok.map((i) => s2[i] as number));
    if (peak < C.still) continue;
    const stops: number[] = [], lo = g.t0 + 0.1, hi = g.t1 - 0.1, dt = (w[idx[idx.length - 1]].t - w[idx[0]].t) / (idx.length - 1);
    let start = -1;
    const close = (end: number) => { if (start < 0) return; const a = w[start].t, b = w[end].t; if (b - a + dt >= C.stopS && a > lo && b < hi) stops.push(r3((a + b) / 2)); start = -1; };
    for (const i of idx) { const v = s1[i]; if (v !== null && v < C.stopFrac * peak) { if (start < 0) start = i; } else close(i - 1 >= 0 ? i - 1 : i); }
    close(idx[idx.length - 1]);
    let pushes = 0, up = false;
    for (const i of ok) { const v = s2[i] as number; if (!up && v >= peak * 0.5) { pushes++; up = true; } else if (up && v < C.dipFrac * peak) up = false; }
    found.push({ g, d: g.t1 - g.t0, stops, pushes });
  }
  const ds = found.map((f) => f.d).sort((a, b) => a - b), median = ds.length ? ds[Math.floor((ds.length - 1) / 2)] : 0;
  return { median: r3(median), transitions: found.map(({ g, d, stops, pushes }) => {
    const slow = d > C.slowS && d > C.slowX * median, broken = stops.length > 0 || pushes >= 2;
    return { t0: r3(g.t0), t1: r3(g.t1), status: slow && broken ? 'slowBroken' : slow ? 'slow' : broken ? 'broken' : 'smooth', stops, pushes } as Transition;
  }) };
}
export const transitionAt = (f: Flow | null, t: number) => f?.transitions.find((x) => t >= x.t0 && t <= x.t1) ?? null;
export const flowCount = (f: Flow | null) => ({ total: f?.transitions.length ?? 0, smooth: f?.transitions.filter((x) => x.status === 'smooth').length ?? 0 });
