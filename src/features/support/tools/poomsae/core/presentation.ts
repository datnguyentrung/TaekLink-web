// Port of the Poomsae analysis spec (see docs: analysis/algorithms/poomsae-analysis.md) into TaekLink. Algorithm unchanged; module layout is TaekLink-owned.
import { clamp01 } from './geometry';

export interface TechniqueEvent { t: number; limb: 'arm' | 'leg'; tip: string; speed: number; snap: number; extension: number }
export const REF_ARM_SPEED = 7.5, REF_LEG_SPEED = 11;
/** power 0..100 from peak tip speed (m/s) and snap 0..1. */
export const power = (speed: number, snap: number, limb: 'arm' | 'leg') => Math.round(Math.min(1, (speed / (limb === 'leg' ? REF_LEG_SPEED : REF_ARM_SPEED)) * (0.8 + snap * 0.2)) * 100);
/** Arm snap: fast decay after the peak. decayS = seconds from peak until speed falls below 25% of peak. */
export const armSnap = (decayS: number) => clamp01((0.3 - decayS) / 0.2);
/** Kick snap: low speed at full extension relative to peak means a retracted/snapped kick. */
export const kickSnap = (speedAtExtension: number, peak: number) => clamp01((0.6 - speedAtExtension / peak) / 0.5);

export const accuracyScore = (deductionPoints: number) => Math.round(Math.max(0, 4 - deductionPoints) * 10 + 1e-9) / 10;
const band = (x: number) => 0.5 + clamp01(x) * 1.5;
const r1 = (x: number) => Math.round(x * 10 + 1e-9) / 10;

export interface Hold { wobble: number }
export interface StanceSummary { name: string; drop: number; sway: number | null }
export interface Presentation { speedPower: number; rhythmTempo: number; energy: number; total: number }

/** Presentation (0..6): speed&power + rhythm&tempo + energy, each 0.5..2.0 (analysis/algorithms/poomsae-analysis.md §8). */
export function presentationScore(techniques: (TechniqueEvent & { power: number })[], holds: Hold[], stances: StanceSummary[]): Presentation {
  if (!techniques.length) return { speedPower: 0, rhythmTempo: 0, energy: 0, total: 0 };
  const sorted = techniques.map((t) => t.power).sort((a, b) => a - b);
  const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  const sp = (q(0.5) * 0.6 + q(0.9) * 0.4 - 30) / 55;
  const snapShare = techniques.filter((t) => t.snap >= 0.5).length / techniques.length;
  let bad = 0;
  for (let i = 1; i < techniques.length; i++) {
    const gap = techniques[i].t - techniques[i - 1].t, differ = techniques[i].limb !== techniques[i - 1].limb || techniques[i].tip !== techniques[i - 1].tip;
    if ((gap < 0.3 && !differ) || gap > 3) bad++;
  }
  const flow = techniques.length > 1 ? 1 - bad / (techniques.length - 1) : 0;
  const rhythm = snapShare * 0.5 + flow * 0.5;
  const meanSnap = techniques.reduce((s, t) => s + t.snap, 0) / techniques.length;
  const wobble = holds.length ? holds.reduce((s, h) => s + h.wobble, 0) / holds.length : 0.3;
  const sways = stances.filter((s) => s.sway !== null).map((s) => s.sway as number);
  const steady = clamp01(1 - (wobble - 0.05) / 0.25) * (sways.length ? clamp01(1 - (sways.reduce((a, b) => a + b, 0) / sways.length - 1.5) / 4) : 1);
  const low = stances.filter((s) => ['apKubi', 'juchum', 'dwitKubi', 'beom'].includes(s.name));
  const drop = low.length ? low.reduce((s, x) => s + x.drop, 0) / low.length / 100 : 0;
  const energy = meanSnap * 0.4 + steady * 0.3 + clamp01((drop - 0.03) / 0.12) * 0.3;
  const out = { speedPower: r1(band(sp)), rhythmTempo: r1(band(rhythm)), energy: r1(band(energy)) };
  return { ...out, total: r1(out.speedPower + out.rhythmTempo + out.energy) };
}

/** Sway of a hold in cm: detrended std of a positional signal (m) after ±radius moving average, ×2√2×100. */
export function swayCm(signal: number[], radius: number): number {
  const sm = signal.map((_, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - radius); k <= Math.min(signal.length - 1, i + radius); k++) { s += signal[k]; n++; } return s / n; });
  const n = sm.length, mid = (n - 1) / 2, mu = sm.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  sm.forEach((v, i) => { num += (i - mid) * (v - mu); den += (i - mid) ** 2; });
  const slope = den ? num / den : 0;
  const sd = Math.sqrt(sm.reduce((s, v, i) => s + (v - mu - slope * (i - mid)) ** 2, 0) / n);
  return Math.SQRT2 * 2 * sd * 100;
}
