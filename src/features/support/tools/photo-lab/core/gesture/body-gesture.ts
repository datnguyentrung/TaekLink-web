import type { Point } from '@/features/motion-core';
import type { GestureId } from '../../types';

export const GESTURE_LABELS: Record<GestureId, string> = {
  'single-fist': 'Một nắm đấm',
  'double-fist': 'Hai nắm đấm',
  'open-palms': 'Hai bàn tay mở trên đầu',
  'cross-arms': 'Bắt chéo cẳng tay',
};

type Shape = 'fist' | 'open' | 'unclear';
export interface HandReading {
  shape: Shape;
  confidence: number;
  raised: boolean;
}
export interface GestureReading {
  gesture: GestureId | null;
  confidence: number;
  reason: string;
  left: HandReading | null;
  right: HandReading | null;
  /** Arm positions relative to the shoulders, in torso lengths. */
  posture: number[];
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const angle = (a: Point, b: Point, c: Point) => {
  const ab = distance(a, b), bc = distance(b, c), ac = distance(a, c);
  return ab * bc > 1e-10
    ? Math.acos(Math.max(-1, Math.min(1, (ab * ab + bc * bc - ac * ac) / (2 * ab * bc)))) * 180 / Math.PI
    : 0;
};

export function handShape(hand: readonly Point[], aspect: number, keep = false): Pick<HandReading, 'shape' | 'confidence'> {
  if (hand.length < 21 || hand.some((p) => !Number.isFinite(p.x + p.y + (p.z ?? 0)))) {
    return { shape: 'unclear', confidence: 0 };
  }
  const points = hand.map((p) => ({ x: p.x * aspect, y: p.y, z: (p.z ?? 0) * aspect }));
  const palm = distance(points[0], points[9]);
  if (palm < 0.004) return { shape: 'unclear', confidence: 0 };
  let folded = 0;
  let straight = 0;
  for (const base of [5, 9, 13, 17]) {
    const [mcp, pip, dip, tip] = points.slice(base, base + 4);
    const bend = angle(mcp, pip, dip);
    const reach = distance(points[0], tip) / Math.max(palm * 0.3, distance(points[0], pip));
    if (bend < (keep ? 124 : 113) && reach < (keep ? 1.2 : 1.1)) folded++;
    if (bend > (keep ? 145 : 154) && reach > (keep ? 1.12 : 1.2)) straight++;
  }
  const thumbOpen = angle(points[2], points[3], points[4]) > (keep ? 132 : 145) &&
    distance(points[4], points[5]) > palm * (keep ? 0.35 : 0.43);
  if (folded >= 3 && straight === 0) return { shape: 'fist', confidence: folded / 4 };
  if (straight === 4 && thumbOpen) return { shape: 'open', confidence: 1 };
  return { shape: 'unclear', confidence: Math.max(folded, straight) / 5 };
}

function crosses(a: Point, b: Point, c: Point, d: Point) {
  const turn = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
}

export function readGesture(pose: readonly Point[], hands: readonly Point[][], aspect: number, active: GestureId | null): GestureReading {
  const result: GestureReading = { gesture: null, confidence: 0, reason: 'Chưa thấy rõ vai, khuỷu và cổ tay', left: null, right: null, posture: [] };
  const visible = (i: number) => {
    const p = pose[i];
    return p && Number.isFinite(p.x + p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 &&
      Math.min(p.visibility ?? 1, p.presence ?? 1) >= (active ? 0.46 : 0.58);
  };
  const indices = [11, 12, 13, 14, 15, 16, 23, 24];
  if (!indices.every(visible)) return result;
  const point = (p: Point): Point => ({ x: p.x * aspect, y: p.y });
  const [ls, rs, le, re, lw, rw, lh, rh] = indices.map((i) => point(pose[i]));
  const center = midpoint(ls, rs);
  const torso = distance(center, midpoint(lh, rh));
  if (torso < 0.025 || distance(ls, rs) < torso * 0.35) return { ...result, reason: 'Cần thấy thân người rõ và gần chính diện' };
  const bodyConfidence = Math.min(...indices.map((i) => Math.min(pose[i].visibility ?? 1, pose[i].presence ?? 1)));
  result.posture = [le, re, lw, rw].flatMap((p) => [(p.x - center.x) / torso, (p.y - center.y) / torso]);

  // Each detected hand must agree with exactly one anatomical pose wrist.
  const matches = hands.filter((h) => h[0]).flatMap((hand) => [lw, rw].map((wrist, side) => ({
    hand, side, gap: distance(point(hand[0]), wrist) / torso,
  }))).sort((a, b) => a.gap - b.gap);
  const used = new Set<Point[]>();
  const readings: (HandReading | null)[] = [null, null];
  const wrists = [lw, rw];
  const shoulders = [ls, rs];
  const elbows = [le, re];
  const nose = visible(0) ? point(pose[0]) : null;
  for (const match of matches) {
    const { hand, side, gap } = match;
    if (gap > (active ? 0.33 : 0.26) || used.has(hand) || readings[side]) continue;
    used.add(hand);
    const wrist = wrists[side], shoulder = shoulders[side], elbow = elbows[side];
    const shape = handShape(hand, aspect, active !== null);
    const outward = (wrist.x - center.x) * Math.sign(shoulder.x - center.x);
    const headHigh = nose !== null && wrist.y <= nose.y + torso * (active ? 0.11 : 0.05);
    const aboveShoulder = wrist.y <= shoulder.y - torso * (active ? 0.09 : 0.16);
    const raised = (headHigh || aboveShoulder) && outward > torso * (active ? 0.29 : 0.35) &&
      wrist.y < elbow.y - torso * 0.08 && elbow.y < shoulder.y + torso * 0.4 &&
      angle(shoulder, elbow, wrist) > 48;
    readings[side] = { ...shape, raised, confidence: Math.min(shape.confidence, bodyConfidence, 1 - gap) };
  }
  [result.left, result.right] = readings;

  const chest = (p: Point) => p.y >= center.y - torso * 0.12 && p.y <= center.y + torso * 0.72;
  const opposite = (w: Point, s: Point) => (w.x - center.x) * (s.x - center.x) < 0;
  if ([le, re, lw, rw].every(chest) && opposite(lw, ls) && opposite(rw, rs) &&
      lw.y < le.y - torso * 0.12 && rw.y < re.y - torso * 0.12 && crosses(le, lw, re, rw)) {
    return { ...result, gesture: 'cross-arms', confidence: bodyConfidence, reason: '' };
  }

  const minConfidence = active ? 0.51 : 0.57;
  const fists = readings.filter((h) => h?.shape === 'fist' && h.raised && h.confidence >= minConfidence);
  const palms = readings.filter((h, side) => h?.shape === 'open' && h.confidence >= minConfidence &&
    nose && wrists[side].y < nose.y - torso * (active ? 0.26 : 0.36) &&
    wrists[side].y < elbows[side].y - torso * 0.08);
  if (palms.length === 2) return { ...result, gesture: 'open-palms', confidence: Math.min(...palms.map((h) => h!.confidence)), reason: '' };
  if (fists.length > 0) {
    const other = readings.findIndex((h) => h?.shape === 'fist' && h.raised && h.confidence >= minConfidence) === 0 ? 1 : 0;
    // A raised opposite wrist without a reliable shape could be the second fist.
    if (fists.length === 1 && wrists[other].y < shoulders[other].y - torso * 0.12) {
      return { ...result, reason: 'Tay còn lại đang giơ nhưng chưa xác định được hình dạng' };
    }
    return { ...result, gesture: fists.length === 2 ? 'double-fist' : 'single-fist', confidence: Math.min(...fists.map((h) => h!.confidence)), reason: '' };
  }
  return { ...result, reason: readings.some(Boolean)
    ? 'Giữ nắm đấm cao và cách mặt, hoặc đưa hai bàn tay mở qua đầu'
    : 'Chưa ghép được bàn tay với cổ tay; đưa toàn bộ tay vào khung hình' };
}
