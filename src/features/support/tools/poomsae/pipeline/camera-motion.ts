// How far the picture has moved because the camera did. A foot can only be said to stay in place against the floor: with a
// camera that follows the athlete, the pivoting end of a foot and the sweeping end change places in the raw picture.

/** Size the picture is compared at. */
export const GREY_W = 320, GREY_H = 180;

/** Part of the picture (0..1) not to compare: the athlete. */
export interface Box { x0: number; x1: number; y0: number; y1: number }
/** Total shift since the start of `part`, as fractions of the width and height. Shifts of two parts cannot be compared. */
export interface CameraShift { x: number; y: number; part: number }

interface Point { x: number; y: number }
/** The compared points of a picture, and what they are compared with. */
interface Key { grey: Uint8Array; points: Point[]; /** Shift of this picture since the start of the part, in pixels. */ x: number; y: number }

/** Only the lower half is compared: it is floor, at the distance of the feet; logos and walls sit above. */
const TOP = Math.round(GREY_H * 0.5), BOTTOM = GREY_H - 6, SIDE = 8;
const MIN_POINTS = 120, MAX_POINTS = 400;
/** Least contrast (grey levels over two pixels) of a point that shows movement. */
const MIN_CONTRAST = 6;
/** Search range around the last shift, in pixels per frame. */
const REACH_X = 9, REACH_Y = 5;
/** A new key picture is taken once this much has moved out of view. */
const REKEY = GREY_W * 0.1;
/** Differences above this count no more than this: something walked past. */
const CLIP = 40;
/** The best match must be this much better than one two pixels off, along both axes, or the floor shows too little. */
const DISTINCT = 0.8;
const MAX_ERROR = 14;

const inside = (b: Box | null, x: number, y: number) => b !== null && x >= b.x0 * GREY_W && x <= b.x1 * GREY_W && y >= b.y0 * GREY_H && y <= b.y1 * GREY_H;

/** The sharpest edges along x and, separately, along y: the floor's many faint marks drown in the noise of the video. */
function pickPoints(grey: Uint8Array, box: Box | null): Point[] {
  const across: (Point & { c: number })[] = [], down: (Point & { c: number })[] = [];
  for (let y = TOP; y < BOTTOM; y++) {
    for (let x = SIDE; x < GREY_W - SIDE; x++) {
      if (inside(box, x, y)) continue;
      const i = y * GREY_W + x;
      const cx = Math.abs(grey[i + 1] - grey[i - 1]), cy = Math.abs(grey[i + GREY_W] - grey[i - GREY_W]);
      if (cx >= MIN_CONTRAST) across.push({ x, y, c: cx });
      if (cy >= MIN_CONTRAST) down.push({ x, y, c: cy });
    }
  }
  return [across, down].flatMap((list) => list.sort((a, b) => b.c - a.c).slice(0, MAX_POINTS));
}

/** Lowest point of the parabola through three errors, as an offset from the middle one. */
const vertex = (a: number, b: number, c: number) => (a + c - 2 * b > 1e-6 ? Math.max(-0.5, Math.min(0.5, (a - c) / (2 * (a + c - 2 * b)))) : 0);

export class CameraTracker {
  private key: Key | null = null;
  private part = 0;
  /** Shift against the key picture at the last frame. */
  private last = { x: 0, y: 0 };
  /** The frame before, to go on from when the key picture no longer matches. */
  private before: { grey: Uint8Array; box: Box | null; x: number; y: number } | null = null;

  /** Feed every frame in order. `box` is where the athlete is in this frame. */
  next(grey: Uint8Array, box: Box | null): CameraShift {
    if (!this.key) return this.restart(grey, box);
    let found = this.match(this.key, grey, box);
    if (!found && this.before) {
      this.key = { grey: this.before.grey, points: pickPoints(this.before.grey, this.before.box), x: this.before.x, y: this.before.y };
      this.last = { x: 0, y: 0 };
      found = this.match(this.key, grey, box);
    }
    if (!found) {
      this.part += 1;
      return this.restart(grey, box);
    }
    this.last = found;
    const x = this.key.x + found.x, y = this.key.y + found.y;
    this.before = { grey, box, x, y };
    if (Math.abs(found.x) > REKEY || Math.abs(found.y) > REKEY / 2) {
      this.key = { grey, points: pickPoints(grey, box), x, y };
      this.last = { x: 0, y: 0 };
    }
    return { x: x / GREY_W, y: y / GREY_H, part: this.part };
  }

  private restart(grey: Uint8Array, box: Box | null): CameraShift {
    this.key = { grey, points: pickPoints(grey, box), x: 0, y: 0 };
    this.last = { x: 0, y: 0 };
    this.before = null;
    return { x: 0, y: 0, part: this.part };
  }

  private match(key: Key, grey: Uint8Array, box: Box | null): { x: number; y: number } | null {
    // a rough search with every fourth point first, then all of them around the best
    const cost = (dx: number, dy: number, every = 1): number => {
      let sum = 0, n = 0;
      for (let i = 0; i < key.points.length; i += every) {
        const p = key.points[i], x = p.x + dx, y = p.y + dy;
        if (x < 0 || x >= GREY_W || y < 0 || y >= GREY_H || inside(box, x, y)) continue;
        sum += Math.min(CLIP, Math.abs(key.grey[p.y * GREY_W + p.x] - grey[y * GREY_W + x]));
        n += 1;
      }
      return n * every < MIN_POINTS ? Infinity : sum / n;
    };
    const cx = Math.round(this.last.x), cy = Math.round(this.last.y);
    const search = (mx: number, my: number, rx: number, ry: number, every: number) => {
      let best = { e: Infinity, x: mx, y: my };
      for (let y = my - ry; y <= my + ry; y++) {
        for (let x = mx - rx; x <= mx + rx; x++) {
          const e = cost(x, y, every);
          if (e < best.e) best = { e, x, y };
        }
      }
      return best;
    };
    const rough = search(cx, cy, REACH_X, REACH_Y, 4), best = search(rough.x, rough.y, 1, 1, 1);
    if (best.e > MAX_ERROR) return null;
    const off = (dx: number, dy: number) => Math.min(cost(best.x + dx, best.y + dy), cost(best.x - dx, best.y - dy));
    if (best.e > DISTINCT * off(2, 0) || best.e > DISTINCT * off(0, 2)) return null;
    return {
      x: best.x + vertex(cost(best.x - 1, best.y), best.e, cost(best.x + 1, best.y)),
      y: best.y + vertex(cost(best.x, best.y - 1), best.e, cost(best.x, best.y + 1)),
    };
  }
}

/** Where the athlete is, with room for clothes, hands and feet beyond the landmarks. */
export function boxOf(points: readonly { x: number; y: number }[] | null): Box | null {
  if (!points?.length) return null;
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  return { x0: Math.min(...xs) - 0.05, x1: Math.max(...xs) + 0.05, y0: Math.min(...ys) - 0.08, y1: Math.max(...ys) + 0.05 };
}

/** Shrinks a frame to the grey picture the tracker compares; null when the browser cannot. */
export function createGreyReader(): (frame: ImageBitmap) => Uint8Array | null {
  const canvas = typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(GREY_W, GREY_H);
  const ctx = canvas?.getContext('2d', { willReadFrequently: true }) ?? null;
  return (frame) => {
    if (!ctx) return null;
    ctx.drawImage(frame, 0, 0, GREY_W, GREY_H);
    const { data } = ctx.getImageData(0, 0, GREY_W, GREY_H);
    const grey = new Uint8Array(GREY_W * GREY_H);
    for (let i = 0; i < grey.length; i++) grey[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 150 + data[i * 4 + 2] * 29) >> 8;
    return grey;
  };
}
