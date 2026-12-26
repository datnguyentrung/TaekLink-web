import { stanceName } from '../core/names';
import { NAME_LEAD_S } from '../core/deductions';
/** Canvas overlay drawn over the review video (own implementation of the behaviour seen on the reference site). */
import { transitionAt } from '../core/handflow';
import type { Flow, PicFrame } from '../core/handflow';
import type { LiveFrame } from '../core/live';

export type Mode = 'off' | 'subtle' | 'detailed';
export interface RTech { t0: number; t: number; /** End of the settled pose; absent in older reports. */ tHold?: number; t1?: number; tip: 'wristL' | 'wristR' | 'ankleL' | 'ankleR'; limb: 'arm' | 'leg'; power: number; speed: number; name: string; gloss: string }
export type StanceState = 'ok' | 'off' | 'shaky' | 'guess';
export interface RStance { t0: number; t1: number; name: string; lead: 'L' | 'R' | null; key: string; length: number; width: number; frontKnee: number; backKnee: number; issueKeys: string[]; hidden: string[]; state: StanceState; label: string; faults: string[]; /** When the faults may be shown: the judged frame. */ faultAt?: number }
export type LiveView = LiveFrame & { label: string };
export interface OverlayData { pic: PicFrame[]; techniques: RTech[]; stances: RStance[]; live?: { t0: number; rate: number; frames: LiveView[] }; flow: Flow | null; unit: string; text: { power: string; speed: string } }
export interface Place { w: number; h: number; ox: number; oy: number }
export type OverlayDragId = 'stanceChip' | 'techCard' | 'infoPanel' | 'stanceDim';
export interface OverlayOffset { dx: number; dy: number }
export type OverlayOffsets = Partial<Record<OverlayDragId, OverlayOffset>>;
export interface OverlayHitBox { id: OverlayDragId; x: number; y: number; w: number; h: number }
export type OverlayRenderer = ((
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  P: Place,
  t: number,
  now: number,
  mode: Mode,
  flowOn: boolean,
  latest?: LiveFrame | null,
  offsets?: OverlayOffsets,
) => void) & {
  hitTest: (x: number, y: number) => OverlayHitBox | null;
};

const BLUE = '#4cc3ff', ORANGE = '#ff7a45', YELLOW = '#ffc21a', GREEN = '#4ade80', RED = '#ff4d4f';
export const STATE_COLOR: Record<StanceState, string> = { ok: GREEN, off: YELLOW, shaky: '#ff4d66', guess: '#9aa3b2' };
const SIDE = { L: BLUE, R: ORANGE, C: YELLOW };
const N = { nose: 0, eyeL: 2, eyeR: 5, earL: 7, earR: 8, mouthL: 9, mouthR: 10, shL: 11, shR: 12, elL: 13, elR: 14, wrL: 15, wrR: 16, pkL: 17, pkR: 18, ixL: 19, ixR: 20, thL: 21, thR: 22, hipL: 23, hipR: 24, knL: 25, knR: 26, anL: 27, anR: 28, heL: 29, heR: 30, toL: 31, toR: 32 };
const TIP: Record<string, number> = { wristL: N.wrL, wristR: N.wrR, ankleL: N.anL, ankleR: N.anR };
const TIP_END: Record<string, number> = { wristL: N.ixL, wristR: N.ixR, ankleL: N.toL, ankleR: N.toR };
const LIMB: Record<string, number[]> = { wristL: [N.shL, N.elL, N.wrL], wristR: [N.shR, N.elR, N.wrR], ankleL: [N.hipL, N.knL, N.anL], ankleR: [N.hipR, N.knR, N.anR] };
type Seg = [number, number, 'L' | 'R' | 'C', number];
const SEGS: Seg[] = [[N.shL, N.shR, 'C', 1], [N.hipL, N.hipR, 'C', 1], [N.shL, N.hipL, 'L', 0.8], [N.shR, N.hipR, 'R', 0.8], [N.shL, N.elL, 'L', 1], [N.elL, N.wrL, 'L', 0.85], [N.shR, N.elR, 'R', 1], [N.elR, N.wrR, 'R', 0.85],
  [N.hipL, N.knL, 'L', 1.25], [N.knL, N.anL, 'L', 1.05], [N.hipR, N.knR, 'R', 1.25], [N.knR, N.anR, 'R', 1.05], [N.anL, N.heL, 'L', 0.6], [N.heL, N.toL, 'L', 0.6], [N.toL, N.anL, 'L', 0.6], [N.anR, N.heR, 'R', 0.6], [N.heR, N.toR, 'R', 0.6], [N.toR, N.anR, 'R', 0.6],
  [N.wrL, N.thL, 'L', 0.45], [N.wrL, N.ixL, 'L', 0.45], [N.wrL, N.pkL, 'L', 0.45], [N.ixL, N.pkL, 'L', 0.45], [N.wrR, N.thR, 'R', 0.45], [N.wrR, N.ixR, 'R', 0.45], [N.wrR, N.pkR, 'R', 0.45], [N.ixR, N.pkR, 'R', 0.45]];
const JOINTS = [N.shL, N.shR, N.elL, N.elR, N.hipL, N.hipR, N.knL, N.knR], TIPS = [N.wrL, N.wrR, N.anL, N.anR];
const sideOf = (i: number) => (i % 2 === 1 ? 'L' : 'R') as 'L' | 'R';
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const ease = (x: number) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
export const powerColor = (p: number) => (p >= 85 ? YELLOW : p >= 60 ? '#ffe7a3' : '#a9c8ff');
const vis = (p: Float32Array, i: number) => p[i * 3 + 2];
const alphaOf = (v: number) => clamp((v - 0.25) / 0.45, 0.15, 1);

/** Interpolated landmarks at time t (nearest frame when the gap is > 0.5 s; null when outside the track). */
export function sample(pic: PicFrame[], t: number, out = new Float32Array(99)): Float32Array | null {
  const n = pic.length; if (!n || t < pic[0].t - 0.1 || t > pic[n - 1].t + 0.1) return null;
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pic[m].t <= t) lo = m; else hi = m; }
  const a = pic[lo], b = pic[hi];
  if (t <= a.t || a === b) { out.set(a.p); return out; }
  if (t >= b.t) { out.set(b.p); return out; }
  if (b.t - a.t > 0.5) { const d = t - a.t < b.t - t ? a : b; if (Math.abs(t - d.t) > 0.12) return null; out.set(d.p); return out; }
  const k = (t - a.t) / (b.t - a.t);
  for (let i = 0; i < 99; i++) out[i] = a.p[i] + (b.p[i] - a.p[i]) * k;
  return out;
}

function pill(c: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, size: number): { x: number; y: number; w: number; h: number } {
  c.save(); c.font = `800 ${size}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  const w = c.measureText(text).width + size * 0.7, h = size * 1.4, a = c.globalAlpha;
  c.globalAlpha = a * 0.85; c.fillStyle = 'rgba(8,8,10,0.85)'; c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, size * 0.35); c.fill();
  c.globalAlpha = a; c.fillStyle = color; c.fillText(text, x, y + size * 0.04); c.restore();
  return { x: x - w / 2, y: y - h / 2, w, h };
}

function techCard(d: OverlayData, t: RTech): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 210; const s = cv.getContext('2d')!, hot = t.power >= 85, col = powerColor(t.power);
  s.fillStyle = 'rgba(8,8,10,0.86)'; s.beginPath(); s.roundRect(6, 6, 500, 198, 18); s.fill();
  s.strokeStyle = hot ? YELLOW : 'rgba(255,255,255,0.18)'; s.lineWidth = hot ? 4 : 2; s.stroke();
  s.fillStyle = col; s.fillRect(6, 24, 8, 162); s.textBaseline = 'alphabetic';
  s.fillStyle = '#fff'; s.font = 'italic 800 46px system-ui, sans-serif'; s.fillText(t.name.toUpperCase(), 32, 62, 452);
  s.fillStyle = 'rgba(255,255,255,0.6)'; s.font = '600 24px system-ui, sans-serif'; s.fillText(t.gloss, 32, 94, 452);
  s.fillStyle = 'rgba(255,255,255,0.7)'; s.font = '700 22px system-ui, sans-serif'; s.fillText(d.text.power.toUpperCase(), 32, 140, 92);
  s.fillStyle = 'rgba(255,255,255,0.1)'; s.fillRect(128, 120, 230, 22); s.fillStyle = col; s.fillRect(128, 120, 230 * t.power / 100, 22);
  s.fillStyle = hot ? YELLOW : '#fff'; s.font = 'italic 800 44px system-ui, sans-serif'; s.fillText(String(t.power), 374, 146);
  s.fillStyle = 'rgba(255,255,255,0.7)'; s.font = '700 22px system-ui, sans-serif'; s.fillText(d.text.speed.toUpperCase(), 32, 184, 92);
  s.fillStyle = '#fff'; s.font = 'italic 800 40px system-ui, sans-serif'; const u = t.speed.toFixed(1); s.fillText(u, 128, 188);
  const w = s.measureText(u).width; s.fillStyle = 'rgba(255,255,255,0.7)'; s.font = '700 22px system-ui, sans-serif'; s.fillText('m/s', 138 + w, 188);
  return cv;
}
function chip(st: RStance): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = 420; const n = Math.min(2, st.faults.length); cv.height = 110 + (n ? n * 34 + 12 : 0);
  const s = cv.getContext('2d')!, col = STATE_COLOR[st.state];
  s.fillStyle = 'rgba(8,8,10,0.82)'; s.beginPath(); s.roundRect(4, 4, 412, cv.height - 8, 14); s.fill(); s.strokeStyle = col; s.lineWidth = 3; s.stroke();
  s.fillStyle = col; s.beginPath(); s.arc(30, 55, 9, 0, Math.PI * 2); s.fill();
  s.fillStyle = '#fff'; s.font = 'italic 800 34px system-ui, sans-serif'; s.textBaseline = 'middle'; s.fillText(st.name.toUpperCase(), 52, 42, 350);
  s.fillStyle = col; s.font = '600 22px system-ui, sans-serif'; s.fillText(st.label, 52, 75, 350);
  st.faults.slice(0, 2).forEach((f, i) => { s.fillStyle = f.startsWith('−0.3') ? '#ff4d66' : YELLOW; s.font = '700 21px system-ui, sans-serif'; s.fillText(f, 24, 110 + i * 34 + 12, 376); });
  return cv;
}

/** Create a renderer bound to one analysis; call the returned function every frame. */
export function createRenderer(d: OverlayData): OverlayRenderer {
  const cards = new Map<number, HTMLCanvasElement>(), chips = new Map<number, HTMLCanvasElement>();
  const bufA = new Float32Array(99), bufB = new Float32Array(99), bufC = new Float32Array(99), bufD = new Float32Array(99);
  const rnd = d.techniques.map((_, i) => { let k = 9 + i * 131; const f = () => (k = (k * 16807) % 2147483647) / 2147483647; return Array.from({ length: 14 }, () => ({ a: f() * Math.PI * 2, k: 0.6 + f() * 0.4 })); });
  let hitBoxes: OverlayHitBox[] = [];
  const offPos = (id: OverlayDragId, x: number, y: number, w: number, h: number, W: number, H: number, offsets?: OverlayOffsets): [number, number, boolean] => {
    const o = offsets?.[id];
    const moved = !!o && (Math.abs(o.dx) > 0.002 || Math.abs(o.dy) > 0.002);
    return [clamp(x + (o?.dx ?? 0) * W, 4, Math.max(4, W - w - 4)), clamp(y + (o?.dy ?? 0) * H, 4, Math.max(4, H - h - 4)), moved];
  };
  const draw = ((c: CanvasRenderingContext2D, W: number, H: number, P: Place, t: number, now: number, mode: Mode, flowOn: boolean, latest?: LiveFrame | null, offsets?: OverlayOffsets) => {
    hitBoxes = [];
    c.clearRect(0, 0, W, H);
    if (mode === 'off') return;
    const p = sample(d.pic, t, bufA); if (!p) return;
    const X = (a: Float32Array, i: number) => P.ox + a[i * 3] * P.w, Y = (a: Float32Array, i: number) => P.oy + a[i * 3 + 1] * P.h;
    const mid = (a: Float32Array, i: number, j: number): [number, number] => [(X(a, i) + X(a, j)) / 2, (Y(a, i) + Y(a, j)) / 2];
    const [sx, sy] = mid(p, N.shL, N.shR), [hx, hy] = mid(p, N.hipL, N.hipR);
    const body = Math.max(Math.hypot(sx - hx, sy - hy), P.h * 0.05) * 2, F = Math.min(W, H) < 560 ? 0.62 : 0.82;
    const lw = clamp(body * 0.022 * F, Math.max(1.5, Math.min(W, H) * 0.0045), F * 7), lw2 = clamp(body * 0.022, 2, 7), subtle = mode === 'subtle';
    // the frame being measured: the newest one while capturing, otherwise the analysed frame on screen
    const lv = d.live;
    const L = latest ? { ...latest, label: stanceName({ name: latest.stance, lead: latest.lead }) } : lv?.frames.length ? lv.frames[clamp(Math.round((t - lv.t0) * lv.rate), 0, lv.frames.length - 1)] : null;
    // active stance (none while a leg is kicking)
    const si = L?.kicking ? -1 : d.stances.findIndex((s) => t >= s.t0 && t <= Math.max(s.t1, s.t0 + 0.9) + 0.15);
    const age = si >= 0 ? t - d.stances[si].t0 : 0;
    const fadeA = subtle ? (age < 0.35 ? 1 : Math.max(0, 1 - (age - 0.35) / 0.85)) : 1, fadeB = subtle ? (age < 1.3 ? 1 : Math.max(0, 1 - (age - 1.3) / 0.5)) : 1;
    let foot: { cx: number; fy: number; ry: number } | null = null;
    if (si >= 0 && fadeB > 0) {
      const st = d.stances[si], col = STATE_COLOR[st.state], pts = [N.anL, N.anR, N.heL, N.heR, N.toL, N.toR].filter((i) => vis(p, i) > 0.3);
      if (pts.length >= 2) {
        const xs = pts.map((i) => X(p, i)), fy = Math.max(...pts.map((i) => Y(p, i))), cx = (Math.min(...xs) + Math.max(...xs)) / 2, shaky = st.state === 'shaky', pulse = shaky ? 0.5 + Math.sin(now * 9) * 0.5 : 1;
        const rx = ((Math.max(...xs) - Math.min(...xs)) / 2 + body * 0.2) * (shaky ? 1 + pulse * 0.06 : 1), ry = Math.max(rx * 0.26, body * 0.05);
        foot = { cx, fy, ry };
        c.save(); c.beginPath(); c.ellipse(cx, fy, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2);
        if (!subtle) { c.globalAlpha = 0.16; c.fillStyle = col; c.fill(); }
        c.globalAlpha = (0.35 + pulse * 0.45) * fadeA; c.strokeStyle = col; c.lineWidth = subtle ? Math.max(1.5, lw * 0.5) : lw * 0.9; if (fadeA > 0) c.stroke();
        const ne = t - st.t0;
        if (ne >= 0 && ne < 0.45) { const r = ne / 0.45; c.beginPath(); c.ellipse(cx, fy, Math.max(0, rx * (1 + ease(r) * 0.55)), Math.max(0, ry * (1 + ease(r) * 0.55)), 0, 0, Math.PI * 2); c.globalAlpha = (1 - r) * 0.8; c.lineWidth = lw * 1.2 * (1 - r) + 1; c.stroke(); }
        c.globalAlpha = subtle ? 0 : 0.75; c.strokeStyle = st.issueKeys.some((k) => k === 'weightBack' || k === 'weightForward') ? YELLOW : '#fff'; c.lineWidth = Math.max(1.5, lw * 0.45); c.setLineDash([lw * 1.2, lw]);
        c.beginPath(); c.moveTo(hx, hy); c.lineTo(hx, fy); c.stroke(); c.setLineDash([]); c.beginPath(); c.moveTo(hx - lw * 1.6, fy); c.lineTo(hx + lw * 1.6, fy); c.stroke(); c.restore();
      }
    }
    // short motion trails (hands/feet)
    c.save(); c.lineCap = 'round';
    for (const j of TIPS) {
      if (flowOn && (j === N.wrL || j === N.wrR)) continue;
      let px = X(p, j), py = Y(p, j);
      for (let k = 1; k <= 8; k++) { const q = sample(d.pic, t - k * 0.035, bufB); if (!q || vis(q, j) < 0.35) break; const qx = X(q, j), qy = Y(q, j); c.globalAlpha = (subtle ? 0.3 : 0.55) * (1 - k / 9); c.strokeStyle = SIDE[sideOf(j)]; c.lineWidth = lw * (subtle ? 0.5 : 0.9) * (1 - k / 10); c.beginPath(); c.moveTo(px, py); c.lineTo(qx, qy); c.stroke(); px = qx; py = qy; }
    }
    c.restore();
    // hand flow trails
    if (flowOn) {
      c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
      for (const j of [N.wrL, N.wrR]) {
        const pts: { x: number; y: number; t: number }[] = [];
        for (let k = 0; k <= 24; k++) { const tt = t - k / 30, q = sample(d.pic, tt, bufC); if (!q || vis(q, j) < 0.35) break; pts.push({ x: X(q, j), y: Y(q, j), t: tt }); }
        if (pts.length < 3) continue;
        const base = SIDE[sideOf(j)];
        for (let k = 0; k < pts.length - 1; k++) {
          const a = pts[k], b = pts[k + 1], f = k / (pts.length - 1), tr = transitionAt(d.flow, a.t), stop = !!tr && tr.stops.some((s) => Math.abs(s - a.t) < 0.1);
          const broken = !!tr && (tr.status === 'broken' || tr.status === 'slowBroken'), slow = !!tr && (tr.status === 'slow' || tr.status === 'slowBroken'), col = broken && (stop || tr!.status === 'slowBroken') ? RED : base;
          c.strokeStyle = col; c.shadowColor = col; c.shadowBlur = f < 0.5 ? lw * 1.4 : 0; c.globalAlpha = (subtle ? 0.8 : 0.9) * (1 - f * 0.9) * (slow ? 0.7 : 1); c.lineWidth = Math.max(1.5, lw * (subtle ? 1.7 : 2.1) * (1 - f * 0.8) * (slow ? 0.55 : 1));
          const n2 = pts[k + 2]; c.beginPath(); c.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2); if (n2) c.quadraticCurveTo(b.x, b.y, (b.x + n2.x) / 2, (b.y + n2.y) / 2); else c.lineTo(b.x, b.y); c.stroke();
        }
        c.shadowBlur = 0;
        for (const tr of d.flow?.transitions ?? []) {
          if (tr.status !== 'broken' && tr.status !== 'slowBroken') continue;
          for (const s of tr.stops) {
            if (s > t || s < t - 0.8) continue;
            const idx = Math.round((t - s) / (0.8 / 24)), a = pts[Math.min(pts.length - 1, idx)], b = pts[Math.min(pts.length - 1, idx + 1)]; if (!a || !b) continue;
            const ang = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2, L = Math.max(6, lw * 2.2);
            c.globalAlpha = 0.95 * (1 - (t - s) / 0.8); c.strokeStyle = RED; c.lineWidth = Math.max(1.5, lw * 0.5);
            for (const o of [-0.18, 0.18]) { const ox = Math.cos(ang - Math.PI / 2) * L * o, oy = Math.sin(ang - Math.PI / 2) * L * o; c.beginPath(); c.moveTo(a.x + ox - Math.cos(ang) * L / 2, a.y + oy - Math.sin(ang) * L / 2); c.lineTo(a.x + ox + Math.cos(ang) * L / 2, a.y + oy + Math.sin(ang) * L / 2); c.stroke(); }
          }
        }
      }
      c.restore();
    }
    // comet tails
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const tc of d.techniques) {
      if (t < tc.t0 || t > tc.t + 0.08) continue;
      const a = Math.max(tc.t0, t - 0.16), b = Math.min(t, tc.t), fade = t > tc.t ? Math.max(0, 1 - (t - tc.t) / 0.08) : 1; if (fade <= 0) continue;
      c.fillStyle = powerColor(tc.power);
      for (let k = 0; k < 11; k++) { const f = k / 10, q = sample(d.pic, a + (b - a) * f, bufD); if (!q) continue; const [tx, ty] = tipPos(q, tc.tip, P); c.globalAlpha = (0.35 + f * 0.65) * fade; c.beginPath(); c.arc(tx, ty, Math.max(0, (tc.limb === 'leg' ? 0.055 : 0.04) * body * (0.3 + f * 0.7) * fade), 0, Math.PI * 2); c.fill(); }
    }
    c.restore();
    // skeleton
    const glow = d.techniques.filter((tc) => t >= tc.t - 0.02 && t < (tc.tHold ?? tc.t) + 0.3).map((tc) => ({ tip: tc.tip, color: powerColor(tc.power), a: Math.min(1, ((tc.tHold ?? tc.t) + 0.3 - t) / 0.3) }));
    drawSkeleton(c, p, P, lw, subtle, glow);
    // knee arcs + length label
    if (si >= 0 && fadeB > 0) {
      const st = d.stances[si]; c.save(); c.globalAlpha = fadeB;
      if (st.lead && !st.hidden.includes('knees')) {
        const front = st.lead === 'L' ? [N.hipL, N.knL, N.anL] : [N.hipR, N.knR, N.anR], back = st.lead === 'L' ? [N.hipR, N.knR, N.anR] : [N.hipL, N.knL, N.anL];
        if (front.every((i) => vis(p, i) > 0.35)) arc(c, p, P, front, (st.lead === 'L' ? L?.kneeL : L?.kneeR) ?? st.frontKnee, st.issueKeys.some((k) => ['frontKneeStraight', 'frontKneeDeep', 'kneesBent'].includes(k)) ? YELLOW : GREEN, lw, lw2);
        if (back.every((i) => vis(p, i) > 0.35)) arc(c, p, P, back, (st.lead === 'L' ? L?.kneeR : L?.kneeL) ?? st.backKnee, st.issueKeys.some((k) => ['backKneeBent', 'backKneeStraight', 'kneesBent'].includes(k)) ? YELLOW : GREEN, lw, lw2);
      }
      const longS = ['apSeogi', 'apKubi', 'dwitKubi', 'beom'].includes(st.key) && !st.hidden.includes('length'), wideS = ['juchum', 'naranhi'].includes(st.key) && !st.hidden.includes('width');
      const lab = longS ? { v: st.length, off: st.issueKeys.some((k) => k === 'short' || k === 'long') } : wideS ? { v: st.width, off: st.issueKeys.some((k) => k === 'narrow' || k === 'wide') } : null;
      if (lab && foot && vis(p, N.anL) > 0.3 && vis(p, N.anR) > 0.3) {
        const a = X(p, N.anL), b = X(p, N.anR), colr = lab.off ? YELLOW : GREEN;
        c.strokeStyle = colr; c.lineWidth = Math.max(1.5, lw * 0.5); c.beginPath(); c.moveTo(a, foot.fy); c.lineTo(b, foot.fy); for (const x of [a, b]) { c.moveTo(x, foot.fy - lw * 1.4); c.lineTo(x, foot.fy + lw * 1.4); } c.stroke();
        const sz = Math.max(11, lw2 * 3.2), ox = (offsets?.stanceDim?.dx ?? 0) * W, oy = (offsets?.stanceDim?.dy ?? 0) * H;
        const px = clamp((a + b) / 2 + ox, 36, Math.max(36, W - 36)), py = clamp(foot.fy - sz * 1.5 + oy, sz, Math.max(sz, H - sz));
        const box = pill(c, `${lab.v.toFixed(1)} ${d.unit}`, px, py, colr, sz);
        hitBoxes.push({ id: 'stanceDim', ...box });
      }
      c.restore();
    }
    if (L) measures(c, p, P, t, d, L, { si, fadeB, subtle, lw, lw2, body, W, H, hx, hy }, offsets, hitBoxes);
    // impacts + cards
    const recent: number[] = [];
    for (let i = d.techniques.length - 1; i >= 0 && recent.length < 3; i--) { const a = t - d.techniques[i].t + NAME_LEAD_S; if (a >= 0 && a < 1.15) recent.push(i); }
    for (const i of [...recent].reverse()) {
      const tc = d.techniques[i], a = t - tc.t + NAME_LEAD_S, hit = t - tc.t, q = sample(d.pic, tc.t, bufD); if (!q) continue;
      const [zx, zy] = tipPos(q, tc.tip, P), K = (tc.limb === 'leg' ? 1.35 : 1) * (0.7 + tc.power / 100 * 0.5), col = powerColor(tc.power);
      c.save(); c.globalCompositeOperation = 'lighter';
      const e = hit / 0.28;
      if (e >= 0 && e < 1) { const r = K * body * (0.25 + ease(e) * 0.5) * 0.5, g = c.createRadialGradient(zx, zy, 0, zx, zy, Math.max(0.01, r)); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, col); g.addColorStop(1, 'rgba(0,0,0,0)'); c.globalAlpha = 1 - e; c.fillStyle = g; c.beginPath(); c.arc(zx, zy, r, 0, Math.PI * 2); c.fill(); }
      for (const k of [0, 1]) { const u = (hit - k * 0.09) / 0.5; if (u < 0 || u >= 1 || (k === 1 && tc.power < 60)) continue; const r = K * body * (0.06 + ease(u) * 0.32); c.globalAlpha = (1 - u) * 0.75 * (1 - u); c.strokeStyle = col; c.lineWidth = Math.max(1.5, r * 0.2); c.beginPath(); c.arc(zx, zy, r * 0.9, 0, Math.PI * 2); c.stroke(); }
      const e2 = hit / 0.42;
      if (e2 >= 0 && e2 < 1) { c.globalAlpha = 1 - e2; c.strokeStyle = col; c.lineWidth = Math.max(1.5, lw * 0.55); c.lineCap = 'round'; c.beginPath(); for (const r of rnd[i] ?? []) { const k0 = K * body * (0.05 + ease(e2) * 0.5 * r.k), k1 = k0 + K * body * 0.16 * (1 - e2); c.moveTo(zx + Math.cos(r.a) * k0, zy + Math.sin(r.a) * k0); c.lineTo(zx + Math.cos(r.a) * k1, zy + Math.sin(r.a) * k1); } c.stroke(); }
      c.restore();
      let card = cards.get(i); if (!card) { card = techCard(d, tc); cards.set(i, card); }
      const sc = a < 0.12 ? 0.6 + a / 0.12 * 0.5 : a < 0.22 ? 1.1 - (a - 0.12) / 0.1 * 0.1 : 1, wd = clamp(body * 0.95, 120, Math.min(300, W * 0.5)) * sc, ht = wd * 210 / 512, dir = zx >= hx ? 1 : -1;
      let cx = zx + dir * 0.3 * K * body - (dir < 0 ? wd : 0), cy = zy - ht - body * 0.08 - body * 0.12 * ease(a / 1.15);
      const old = recent[0] !== i; if (old) cy -= ht * 1.05;
      cx = clamp(cx, 4, W - wd - 4); cy = clamp(cy, 30, H - ht - 4);
      const [dcx, dcy] = offPos('techCard', cx, cy, wd, ht, W, H, offsets);
      c.save(); c.globalAlpha = (a > 1.15 - 0.3 ? (1.15 - a) / 0.3 : 1) * (old ? 0.4 : 1); c.drawImage(card, dcx, dcy, wd, ht); c.restore();
      hitBoxes.push({ id: 'techCard', x: dcx, y: dcy, w: wd, h: ht });
    }
    if (si >= 0 && foot && fadeB > 0) {
      const st = d.stances[si], early = st.faultAt !== undefined && t < st.faultAt - 0.02, key = si * 2 + (early ? 1 : 0);
      let ch = chips.get(key); if (!ch) { ch = chip(early ? { ...st, faults: [], state: st.state === 'off' ? 'guess' : st.state, label: st.state === 'off' ? '' : st.label } : st); chips.set(key, ch); }
      const wd = clamp(body * 0.85, 110, Math.min(260, W * 0.45)), ht = wd * ch.height / 420;
      const baseX = clamp(foot.cx - wd / 2, 4, W - wd - 4), baseY = clamp(foot.fy + foot.ry + lw * 3, 30, H - ht - 4);
      const [x, y, moved] = offPos('stanceChip', baseX, baseY, wd, ht, W, H, offsets);
      c.save();
      if (moved) {
        c.globalAlpha = fadeB * 0.55; c.strokeStyle = STATE_COLOR[st.state]; c.lineWidth = 1.5; c.setLineDash([4, 4]);
        c.beginPath(); c.moveTo(foot.cx, foot.fy); c.lineTo(x + wd / 2, y + ht / 2); c.stroke(); c.setLineDash([]);
      }
      c.globalAlpha = fadeB * 0.95; c.drawImage(ch, x, y, wd, ht); c.restore();
      hitBoxes.push({ id: 'stanceChip', x, y, w: wd, h: ht });
    }
  }) as OverlayRenderer;
  draw.hitTest = (x: number, y: number): OverlayHitBox | null => {
    for (let i = hitBoxes.length - 1; i >= 0; i--) {
      const b = hitBoxes[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
    }
    return null;
  };
  return draw;
}
function tipPos(a: Float32Array, tip: string, P: Place): [number, number] {
  const i = TIP[tip], j = TIP_END[tip], k = tip.startsWith('ankle') ? 0.55 : 0.4;
  const x = (n: number) => P.ox + a[n * 3] * P.w, y = (n: number) => P.oy + a[n * 3 + 1] * P.h;
  return vis(a, j) > 0.35 ? [x(i) + (x(j) - x(i)) * k, y(i) + (y(j) - y(i)) * k] : [x(i), y(i)];
}
function arc(c: CanvasRenderingContext2D, a: Float32Array, P: Place, [h, k, an]: number[], deg: number, col: string, lw: number, lw2: number) {
  const X = (i: number) => P.ox + a[i * 3] * P.w, Y = (i: number) => P.oy + a[i * 3 + 1] * P.h, cx = X(k), cy = Y(k);
  const a0 = Math.atan2(Y(h) - cy, X(h) - cx); let g = Math.atan2(Y(an) - cy, X(an) - cx) - a0; while (g > Math.PI) g -= Math.PI * 2; while (g < -Math.PI) g += Math.PI * 2;
  const r = lw2 * 4.5; c.save(); c.strokeStyle = col; c.lineWidth = Math.max(2, lw * 0.6); c.globalAlpha *= 0.95; c.beginPath(); c.arc(cx, cy, r, a0, a0 + g, g < 0); c.stroke();
  const sz = Math.max(11, lw2 * 3.4), m = a0 + g / 2; pill(c, `${Math.round(deg)}°`, cx + Math.cos(m) * (r + sz * 1.5), cy + Math.sin(m) * (r + sz * 0.9), col, sz); c.restore();
}
function drawSkeleton(c: CanvasRenderingContext2D, p: Float32Array, P: Place, lw: number, subtle: boolean, glow: { tip: string; color: string; a: number }[]) {
  const X = (i: number) => P.ox + p[i * 3] * P.w, Y = (i: number) => P.oy + p[i * 3 + 1] * P.h;
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  if (subtle) {
    const w = Math.max(1.8, lw * 0.5);
    for (const [a, b, s, u] of SEGS) { c.globalAlpha = 0.78 * alphaOf(Math.min(vis(p, a), vis(p, b))); c.strokeStyle = SIDE[s]; c.lineWidth = Math.max(1.2, w * Math.min(1, u)); c.beginPath(); c.moveTo(X(a), Y(a)); c.lineTo(X(b), Y(b)); c.stroke(); }
    for (const g of glow) { const ids = LIMB[g.tip], end = TIP_END[g.tip]; c.strokeStyle = g.color; for (const [m, al] of [[3, 0.22], [1.1, 1]]) { c.beginPath(); ids.forEach((i, k) => (k ? c.lineTo(X(i), Y(i)) : c.moveTo(X(i), Y(i)))); if (vis(p, end) > 0.35) c.lineTo(X(end), Y(end)); c.globalAlpha = al * g.a; c.lineWidth = lw * m; c.stroke(); } }
    for (const j of [...JOINTS, ...TIPS]) { const r = Math.max(2.4, lw * (TIPS.includes(j) ? 0.62 : 0.5)); c.globalAlpha = 0.95 * alphaOf(vis(p, j)); c.fillStyle = SIDE[sideOf(j)]; c.beginPath(); c.arc(X(j), Y(j), r, 0, Math.PI * 2); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(X(j), Y(j), r * 0.45, 0, Math.PI * 2); c.fill(); }
    if (vis(p, N.nose) > 0.4) { c.globalAlpha = 0.7; c.fillStyle = '#fff'; c.beginPath(); c.arc(X(N.nose), Y(N.nose), Math.max(1.6, lw * 0.4), 0, Math.PI * 2); c.fill(); }
    c.restore(); return;
  }
  const poly = [N.shL, N.shR, N.hipR, N.hipL];
  if (poly.every((i) => vis(p, i) > 0.3)) { c.beginPath(); poly.forEach((i, k) => (k ? c.lineTo(X(i), Y(i)) : c.moveTo(X(i), Y(i)))); c.closePath(); c.fillStyle = 'rgba(255,194,26,0.10)'; c.fill(); }
  for (const g of glow) { const ids = LIMB[g.tip]; for (const [m, al] of [[3.4, 0.28], [2.1, 0.5]]) { c.beginPath(); ids.forEach((i, k) => (k ? c.lineTo(X(i), Y(i)) : c.moveTo(X(i), Y(i)))); c.strokeStyle = g.color; c.globalAlpha = al * g.a; c.lineWidth = lw * m; c.stroke(); } }
  const edge = Math.max(1.5, lw * 0.6);
  for (const pass of [0, 1]) for (const [a, b, s, u] of SEGS) { const al = alphaOf(Math.min(vis(p, a), vis(p, b))); c.globalAlpha = pass ? al : al * 0.55; c.strokeStyle = pass ? SIDE[s] : '#000'; c.lineWidth = pass ? lw * u : lw * u + edge; c.beginPath(); c.moveTo(X(a), Y(a)); c.lineTo(X(b), Y(b)); c.stroke(); }
  for (const [ids, s] of [[[N.wrL, N.thL, N.ixL, N.pkL], 'L'], [[N.wrR, N.thR, N.ixR, N.pkR], 'R'], [[N.anL, N.heL, N.toL], 'L'], [[N.anR, N.heR, N.toR], 'R']] as [number[], 'L' | 'R'][]) { c.globalAlpha = alphaOf(Math.min(...ids.map((i) => vis(p, i)))) * 0.3; c.fillStyle = SIDE[s]; c.beginPath(); ids.forEach((i, k) => (k ? c.lineTo(X(i), Y(i)) : c.moveTo(X(i), Y(i)))); c.closePath(); c.fill(); }
  const [sx, sy] = [(X(N.shL) + X(N.shR)) / 2, (Y(N.shL) + Y(N.shR)) / 2], [hx, hy] = [(X(N.hipL) + X(N.hipR)) / 2, (Y(N.hipL) + Y(N.hipR)) / 2];
  c.globalAlpha = 0.8; c.strokeStyle = YELLOW; c.lineWidth = Math.max(1.5, lw * 0.5); c.setLineDash([lw * 1.6, lw * 1.2]); c.beginPath(); c.moveTo(sx, sy); c.lineTo(hx, hy); c.stroke(); c.setLineDash([]);
  const dm = lw * 1.3; c.globalAlpha = 1; c.fillStyle = YELLOW; c.strokeStyle = '#000'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(hx, hy - dm); c.lineTo(hx + dm, hy); c.lineTo(hx, hy + dm); c.lineTo(hx - dm, hy); c.closePath(); c.fill(); c.stroke();
  const ears = vis(p, N.earL) > 0.4 && vis(p, N.earR) > 0.4, hx2 = ears ? (X(N.earL) + X(N.earR)) / 2 : X(N.nose), hy2 = ears ? (Y(N.earL) + Y(N.earR)) / 2 : Y(N.nose);
  const shw = Math.hypot(X(N.shL) - X(N.shR), Y(N.shL) - Y(N.shR)), earw = ears ? Math.hypot(X(N.earL) - X(N.earR), Y(N.earL) - Y(N.earR)) : 0, tor = Math.hypot(sx - hx, sy - hy), hr = Math.max(earw * 0.62, tor * 0.17, shw * 0.22, lw * 3), dx = hx2 - sx, dy = hy2 - sy, dl = Math.hypot(dx, dy) || 1;
  c.globalAlpha = alphaOf(vis(p, N.nose)); c.strokeStyle = '#000'; c.lineWidth = lw + edge; c.beginPath(); c.moveTo(sx, sy); c.lineTo(hx2 - dx / dl * hr, hy2 - dy / dl * hr); c.stroke(); c.strokeStyle = YELLOW; c.lineWidth = lw; c.stroke();
  c.beginPath(); c.arc(hx2, hy2, hr, 0, Math.PI * 2); c.fillStyle = 'rgba(255,194,26,0.10)'; c.fill(); c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = lw + edge; c.stroke(); c.strokeStyle = YELLOW; c.lineWidth = lw * 0.9; c.stroke();
  if (ears && vis(p, N.nose) > 0.4) { c.strokeStyle = '#fff'; c.lineWidth = Math.max(1.5, lw * 0.45); c.beginPath(); c.moveTo(hx2, hy2); c.lineTo(X(N.nose), Y(N.nose)); c.stroke(); }
  if (vis(p, N.mouthL) > 0.4 && vis(p, N.mouthR) > 0.4) { c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = Math.max(1, lw * 0.35); c.beginPath(); c.moveTo(X(N.mouthL), Y(N.mouthL)); c.lineTo(X(N.mouthR), Y(N.mouthR)); c.stroke(); }
  for (const j of [N.eyeL, N.eyeR, N.nose]) if (vis(p, j) >= 0.4) { c.fillStyle = j === N.nose ? '#fff' : j === N.eyeL ? BLUE : ORANGE; c.beginPath(); c.arc(X(j), Y(j), Math.max(1.6, lw * 0.45), 0, Math.PI * 2); c.fill(); }
  for (const j of [...JOINTS, ...TIPS]) { c.globalAlpha = alphaOf(vis(p, j)); c.fillStyle = '#fff'; c.strokeStyle = SIDE[sideOf(j)]; c.lineWidth = Math.max(1.5, lw * 0.55); c.beginPath(); c.arc(X(j), Y(j), lw * (TIPS.includes(j) ? 1.05 : 0.8), 0, Math.PI * 2); c.fill(); c.stroke(); }
  c.restore();
}

/** Live measurements: joint angles, stance length/width, limb heights and an info panel (own addition; Vietnamese labels). */
function measures(c: CanvasRenderingContext2D, p: Float32Array, P: Place, t: number, d: OverlayData, L: NonNullable<OverlayData['live']>['frames'][number], o: { si: number; fadeB: number; subtle: boolean; lw: number; lw2: number; body: number; W: number; H: number; hx: number; hy: number }, offsets?: OverlayOffsets, hitBoxes?: OverlayHitBox[]) {
  const X = (i: number) => P.ox + p[i * 3] * P.w, Y = (i: number) => P.oy + p[i * 3 + 1] * P.h, ok = (...ids: number[]) => ids.every((i) => vis(p, i) > 0.25);
  const { subtle, lw, lw2, body } = o, sz = Math.max(11, lw2 * 3.2), NEUTRAL = '#d6e6ff';
  const act = d.techniques.filter((tc) => t >= tc.t - 0.02 && t <= (tc.t1 ?? tc.tHold ?? tc.t) + 0.35);
  const activeTip = (tip: string) => act.some((tc) => tc.tip === tip);
  c.save();
  // joint angles: all four in detailed mode; only the limbs of the current technique in subtle mode
  const stanceKnees = o.si >= 0 && o.fadeB > 0 && !!d.stances[o.si].lead && !d.stances[o.si].hidden.includes('knees');
  const joints: [string, number[], number, boolean][] = [['wristL', [N.shL, N.elL, N.wrL], L.elbowL, true], ['wristR', [N.shR, N.elR, N.wrR], L.elbowR, true], ['ankleL', [N.hipL, N.knL, N.anL], L.kneeL, !stanceKnees], ['ankleR', [N.hipR, N.knR, N.anR], L.kneeR, !stanceKnees]];
  for (const [tip, ids, deg, allowed] of joints) if (allowed && (!subtle || activeTip(tip)) && ok(...ids)) { c.globalAlpha = 1; arc(c, p, P, ids, deg, activeTip(tip) ? YELLOW : NEUTRAL, lw * 0.8, lw2 * 0.9); }
  // height dimension lines for the active limb
  for (const tc of act) {
    const isLeg = tc.limb === 'leg', idx = TIP[tc.tip];
    if (!ok(idx)) continue;
    const cm = tc.tip === 'ankleL' ? L.ankleL : tc.tip === 'ankleR' ? L.ankleR : tc.tip === 'wristL' ? L.wristL : L.wristR;
    const x = X(idx), y = Y(idx);
    let ref = Y(N.shL) * 0.5 + Y(N.shR) * 0.5, text = `${cm >= 0 ? '+' : ''}${Math.round(cm)} cm so với vai`;
    if (isLeg) { ref = Math.max(ok(N.anL) ? Y(N.anL) : 0, ok(N.anR) ? Y(N.anR) : 0); text = `cao ${Math.round(cm)} cm`; }
    c.globalAlpha = 0.9; c.strokeStyle = YELLOW; c.lineWidth = Math.max(1.5, lw * 0.45); c.setLineDash([lw * 1.4, lw]); c.beginPath(); c.moveTo(x, ref); c.lineTo(x, y); c.stroke(); c.setLineDash([]);
    c.beginPath(); c.moveTo(x - lw * 1.6, ref); c.lineTo(x + lw * 1.6, ref); c.stroke();
    pill(c, text, x + (x < o.hx ? -1 : 1) * (sz * 3.2), (ref + y) / 2, YELLOW, sz);
  }
  // live stance dimension + chip when no confirmed hold is showing
  const confirmed = o.si >= 0 && o.fadeB > 0;
  if (!L.kicking && !L.moving && ok(N.anL, N.anR) && !confirmed) {
    const a = X(N.anL), b = X(N.anR), fy = Math.max(Y(N.anL), Y(N.anR)) + body * 0.04, long = L.length >= 0.7 && L.stance !== 'juchum', val = long ? L.length : L.width, col = L.sure ? NEUTRAL : '#9aa3b2';
    { c.globalAlpha = 0.9; c.strokeStyle = col; c.lineWidth = Math.max(1.5, lw * 0.45); c.beginPath(); c.moveTo(a, fy); c.lineTo(b, fy); for (const x of [a, b]) { c.moveTo(x, fy - lw * 1.2); c.lineTo(x, fy + lw * 1.2); } c.stroke(); }
    if (Math.abs(a - b) > body * 0.08) {
      const ox = (offsets?.stanceDim?.dx ?? 0) * o.W, oy = (offsets?.stanceDim?.dy ?? 0) * o.H;
      const box = pill(c, `${val.toFixed(1)} ${d.unit}`, clamp((a + b) / 2 + ox, 36, Math.max(36, o.W - 36)), clamp(fy + sz * 1.3 + oy, sz, Math.max(sz, o.H - sz)), col, sz * 0.95);
      hitBoxes?.push({ id: 'stanceDim', ...box });
    }
    const cox = (offsets?.stanceChip?.dx ?? 0) * o.W, coy = (offsets?.stanceChip?.dy ?? 0) * o.H;
    c.globalAlpha = 0.95;
    const lbox = pill(c, `${L.label}${L.sure ? '' : ' (ước lượng)'}`, clamp((a + b) / 2 + cox, 48, Math.max(48, o.W - 48)), clamp(fy + sz * 3 + coy, sz, Math.max(sz, o.H - sz)), col, sz * 1.05);
    hitBoxes?.push({ id: 'stanceChip', ...lbox });
  } else if (!L.kicking && L.moving && !confirmed && !subtle && ok(N.anL, N.anR)) {
    const fy = Math.max(Y(N.anL), Y(N.anR)) + body * 0.04;
    const cox = (offsets?.stanceChip?.dx ?? 0) * o.W, coy = (offsets?.stanceChip?.dy ?? 0) * o.H;
    c.globalAlpha = 0.7;
    const lbox = pill(c, L.label, clamp((X(N.anL) + X(N.anR)) / 2 + cox, 48, Math.max(48, o.W - 48)), clamp(fy + sz * 1.6 + coy, sz, Math.max(sz, o.H - sz)), '#9aa3b2', sz * 0.95);
    hitBoxes?.push({ id: 'stanceChip', ...lbox });
  }
  // info panel (detailed mode)
  if (!subtle) {
    const S = confirmed ? d.stances[o.si] : null, wide = S ? ['juchum', 'naranhi', 'moa'].includes(S.key) : L.length < 0.7 || L.stance === 'juchum';
    const rows: [string, string][] = [['Tấn', L.kicking ? 'Đang đá' : S ? S.name.replace(/^#\d+\s*/, '') : L.label]];
    if (!L.kicking) rows.push(!wide ? ['Dài', `${L.length.toFixed(1)} ${d.unit}`] : ['Rộng', `${L.width.toFixed(1)} ${d.unit}`], ['Hạ thấp', `${L.drop} cm`], ['Gối trước/sau', `${L.frontKnee}° / ${L.backKnee}°`], ['Trọng tâm trước', `${L.weight}%`]);
    rows.push(['Gối T/P', `${L.kneeL}° / ${L.kneeR}°`], ['Nghiêng thân', `${L.lean}°`]);
    rows.push(['Khuỷu T/P', `${L.elbowL}° / ${L.elbowR}°`], ['Chân cao T/P', `${Math.round(L.ankleL)} / ${Math.round(L.ankleR)} cm`]);
    const fs = Math.max(10, Math.min(15, o.W * 0.016)), lh = fs * 1.45, w = fs * 15, h = rows.length * lh + fs;
    const bx0 = Math.max(0, P.ox) + fs * 0.7, by0 = Math.min(o.H, P.oy + P.h) - h - fs * 4.2;
    const x0 = clamp(bx0 + (offsets?.infoPanel?.dx ?? 0) * o.W, 4, Math.max(4, o.W - w - 4));
    const y0 = clamp(by0 + (offsets?.infoPanel?.dy ?? 0) * o.H, 4, Math.max(4, o.H - h - 4));
    c.globalAlpha = 0.78; c.fillStyle = 'rgba(8,10,16,0.82)'; c.beginPath(); c.roundRect(x0, y0, w, h, fs * 0.5); c.fill();
    c.globalAlpha = 1; c.font = `600 ${fs}px system-ui, sans-serif`; c.textBaseline = 'middle';
    rows.forEach(([k, v], i) => { const y = y0 + fs * 0.5 + lh * (i + 0.5); c.textAlign = 'left'; c.fillStyle = '#9fb0c8'; c.fillText(k, x0 + fs * 0.6, y); c.textAlign = 'right'; c.fillStyle = '#fff'; c.fillText(v, x0 + w - fs * 0.6, y); });
    hitBoxes?.push({ id: 'infoPanel', x: x0, y: y0, w, h });
  }
  c.restore();
}
