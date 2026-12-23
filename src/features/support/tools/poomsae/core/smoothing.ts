// Port of the Poomsae analysis spec (see docs: analysis/algorithms/poomsae-analysis.md) into TaekLink. Algorithm unchanged; module layout is TaekLink-owned.
import { NUM_LANDMARKS, STRIDE } from './types';

/** Median of positive dt between frames (fallback 1/30). */
export function medianDt(times: number[]): number {
  const d: number[] = [];
  for (let i = 1; i < times.length; i++) d.push(times[i] - times[i - 1]);
  d.sort((a, b) => a - b);
  return d.length ? Math.max(0.001, d[d.length >> 1]) : 1 / 30;
}

/** Zero-phase 2nd-order Butterworth low-pass (bilinear transform, forward-backward). fs and cutoff in Hz. */
export function butterworthZeroPhase(x: number[], fs: number, cutoff: number): number[] {
  if (x.length < 3 || cutoff >= fs / 2) return [...x];
  const w = Math.tan((Math.PI * cutoff) / fs);
  const sq = Math.SQRT2;
  const n = 1 / (1 + sq * w + w * w);
  const b0 = w * w * n, b1 = 2 * b0, b2 = b0;
  const a1 = 2 * (w * w - 1) * n, a2 = (1 - sq * w + w * w) * n;
  const pass = (s: number[]) => {
    const y = new Array<number>(s.length);
    let x1 = s[0], x2 = s[0], y1 = s[0], y2 = s[0];
    for (let i = 0; i < s.length; i++) {
      const v = b0 * s[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = s[i]; y2 = y1; y1 = v; y[i] = v;
    }
    return y;
  };
  return pass(pass(x).reverse()).reverse();
}

export function medianFilter(x: number[], radius: number): number[] {
  return x.map((_, i) => {
    const w = x.slice(Math.max(0, i - radius), Math.min(x.length, i + radius + 1)).sort((a, b) => a - b);
    return w[w.length >> 1];
  });
}

/** Catmull-Rom resample of uniformly sampled x (dt seconds) to `rate` Hz, `count` samples. */
export function catmullRomResample(x: number[], dt: number, rate: number, count: number): number[] {
  const at = (i: number) => x[Math.max(0, Math.min(x.length - 1, i))];
  const out: number[] = [];
  for (let k = 0; k < count; k++) {
    const p = k / rate / dt;
    const i = Math.floor(p), f = p - i;
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    out.push(0.5 * (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f));
  }
  return out;
}

export interface SmootherOptions { minHz?: number; maxHz?: number; beta?: number }

/**
 * Offline adaptive smoother: per-joint cutoff grows with speed (One-Euro-like) and shrinks with low visibility;
 * applied as forward+backward one-pole filter so there is no phase lag.
 * frames: array of flat [x,y,z,vis]*33; fs: sampling rate in Hz.
 */
export function adaptiveSmooth(frames: number[][], fs: number, opt: SmootherOptions = {}): number[][] {
  const minHz = opt.minHz ?? 1, maxHz = opt.maxHz ?? 10, beta = opt.beta ?? 5;
  const T = frames.length;
  const out = frames.map((f) => [...f]);
  if (T < 3) return out;
  for (let j = 0; j < NUM_LANDMARKS; j++) {
    const raw = [0, 1, 2].map((c) => frames.map((f) => f[j * STRIDE + c]));
    const pre = raw.map((s) => butterworthZeroPhase(s, fs, Math.min(4, fs * 0.3)));
    const fc = new Array<number>(T);
    for (let t = 0; t < T; t++) {
      const u = Math.max(0, t - 1), m = Math.min(T - 1, t + 1);
      const speed = (Math.hypot(pre[0][m] - pre[0][u], pre[1][m] - pre[1][u], pre[2][m] - pre[2][u]) * fs) / Math.max(1, m - u);
      const vis = Math.max(0, Math.min(1, frames[t][j * STRIDE + 3] ?? 1));
      fc[t] = Math.min(maxHz, fs * 0.45, minHz + beta * speed) * (0.4 + 0.6 * vis);
    }
    for (let c = 0; c < 3; c++) {
      const s = raw[c];
      const y = new Array<number>(T);
      y[0] = s[0];
      for (let t = 1; t < T; t++) y[t] = y[t - 1] + (s[t] - y[t - 1]) / (1 + fs / (2 * Math.PI * fc[t]));
      for (let t = T - 2; t >= 0; t--) y[t] = y[t + 1] + (y[t] - y[t + 1]) / (1 + fs / (2 * Math.PI * fc[t]));
      for (let t = 0; t < T; t++) out[t][j * STRIDE + c] = y[t];
    }
  }
  return out;
}


export interface TimedFrame { t: number; p: number[] }
const meanVisibility = (p: number[]) => { let s = 0; for (let i = 0; i < NUM_LANDMARKS; i++) s += p[i * STRIDE + 3]; return s / NUM_LANDMARKS; };

/** Split a track into continuous segments: drop low-visibility frames, break on large gaps, linearly fill small gaps. */
export function segmentTrack(frames: TimedFrame[], o: { minVis?: number; maxGapS?: number; minLenS?: number } = {}): TimedFrame[][] {
  const minVis = o.minVis ?? 0.5, maxGap = o.maxGapS ?? 0.25, minLen = o.minLenS ?? 2;
  const s = [...frames].sort((a, b) => a.t - b.t).filter((f) => f.p.length === NUM_LANDMARKS * STRIDE && meanVisibility(f.p) >= minVis);
  const dt = medianDt(s.map((f) => f.t));
  const segs: TimedFrame[][] = [];
  let cur: TimedFrame[] = [];
  for (const f of s) {
    const prev = cur[cur.length - 1];
    if (prev && f.t - prev.t > maxGap) { segs.push(cur); cur = []; }
    else if (prev && f.t - prev.t > dt * 1.5) {
      const n = Math.round((f.t - prev.t) / dt) - 1;
      for (let k = 1; k <= n; k++) {
        const u = k / (n + 1);
        cur.push({ t: prev.t + (f.t - prev.t) * u, p: prev.p.map((v, i) => v + (f.p[i] - v) * u) });
      }
    }
    cur.push(f);
  }
  if (cur.length) segs.push(cur);
  return segs.filter((g) => g.length > 1 && g[g.length - 1].t - g[0].t >= minLen);
}
