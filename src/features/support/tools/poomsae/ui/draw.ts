import type { Point } from '@/features/motion-core/types';
import { POSE_CONNECTIONS } from '../core/types';

const LEFT = new Set([1, 2, 3, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31]);
const COLORS = { left: '#4C9AFF', right: '#FFB020', centre: '#E8EAED' } as const;
const MIN_VIS = 0.35;

function sideOf(a: number, b: number): keyof typeof COLORS {
  const l = LEFT.has(a) && LEFT.has(b);
  const r = !LEFT.has(a) && !LEFT.has(b) && a !== 0 && b !== 0;
  return l ? 'left' : r ? 'right' : 'centre';
}

/** Draws a skeleton from normalised landmarks onto `canvas`, resizing the canvas to `width`x`height` if needed. */
export function drawSkeleton(canvas: HTMLCanvasElement, landmarks: Point[] | null, width: number, height: number): void {
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  if (!landmarks) return;
  const lw = Math.max(2, Math.round(width / 280));
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  for (const [a, b] of POSE_CONNECTIONS) {
    const pa = landmarks[a];
    const pb = landmarks[b];
    if (!pa || !pb || (pa.visibility ?? 1) < MIN_VIS || (pb.visibility ?? 1) < MIN_VIS) continue;
    ctx.strokeStyle = COLORS[sideOf(a, b)];
    ctx.beginPath();
    ctx.moveTo(pa.x * width, pa.y * height);
    ctx.lineTo(pb.x * width, pb.y * height);
    ctx.stroke();
  }
  ctx.fillStyle = '#FFFFFF';
  for (let i = 0; i < landmarks.length; i++) {
    const p = landmarks[i];
    if (i < 11 || !p || (p.visibility ?? 1) < MIN_VIS) continue;
    ctx.beginPath();
    ctx.arc(p.x * width, p.y * height, lw * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function clearCanvas(canvas: HTMLCanvasElement | null): void {
  const ctx = canvas?.getContext('2d');
  if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
}

/** Index of the last analysed frame whose time is <= t (frames are analysed at mid-frame, so this is the one on screen). */
export function frameIndexAt(times: readonly number[], t: number): number {
  let lo = 0;
  let hi = times.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t + 1e-4) {
      best = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return best;
}
