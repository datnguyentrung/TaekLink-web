// Port of the Poomsae analysis spec (see docs: analysis/algorithms/poomsae-analysis.md) into TaekLink. Algorithm unchanged; module layout is TaekLink-owned.
import type { Vec3 } from './types';
export const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const len = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
/** Angle at vertex b between rays b→a and b→c, in degrees [0,180]. */
export function jointAngle(a: Vec3, b: Vec3, c: Vec3): number {
  const u = sub(a, b), v = sub(c, b);
  const d = (u.x * v.x + u.y * v.y + u.z * v.z) / Math.max(1e-6, len(u) * len(v));
  return (Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI;
}
/** Trunk lean from vertical (deg): atan2(horizontal(neck-pelvis), vertical). */
export function trunkLean(neck: Vec3, pelvis: Vec3): number {
  const r = sub(neck, pelvis);
  return (Math.atan2(Math.hypot(r.x, r.z), r.y) * 180) / Math.PI;
}
/** Speed (m/s) of a tip relative to the pelvis: central difference, then 3-tap mean. */
export function tipSpeedRelPelvis(tip: Vec3[], pelvis: Vec3[], fs: number): number[] {
  const rel = tip.map((p, i) => sub(p, pelvis[i])), n = rel.length;
  const raw = rel.map((_, i) => {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), k = b - a;
    return k > 0 ? (len(sub(rel[b], rel[a])) * fs) / k : 0;
  });
  return raw.map((_, i) => (raw[Math.max(0, i - 1)] + raw[i] + raw[Math.min(n - 1, i + 1)]) / 3);
}
