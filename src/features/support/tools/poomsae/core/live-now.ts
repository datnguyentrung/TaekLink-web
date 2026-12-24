// Measurements of the newest frame while a video is still being captured or analysed. The full analysis only runs every
// few seconds, which would freeze the joint angles on screen; this reads a short window at the end of the track instead.
import { adaptiveSmooth, medianDt, smoothPicture } from './smoothing';
import { retarget } from './skeleton';
import { stanceView } from './stance-view';
import { standingPelvisY } from './stance';
import { liveFrames } from './live';
import type { LiveFrame } from './live';

const WINDOW = 30;
const MIN_FRAMES = 8;
const MAX_GAP_S = 0.25;

/** `standing`: standing pelvis height from the last full analysis; without it the hip drop is relative to the window. */
export function measureLatest(samples: readonly { t: number; world: number[]; image?: number[]; aspect?: number }[], standing?: number): LiveFrame | null {
  let from = samples.length - 1;
  while (from > 0 && samples.length - from < WINDOW && samples[from].t - samples[from - 1].t <= MAX_GAP_S) from--;
  const recent = samples.slice(Math.max(0, from));
  if (recent.length < MIN_FRAMES) return null;
  const fs = 1 / medianDt(recent.map((s) => s.t));
  const image = smoothPicture(recent.map((s) => s.image?.map((v, i) => (i % 3 === 0 ? v * (s.aspect ?? 1) : v))), fs);
  const run = retarget(adaptiveSmooth(recent.map((s) => s.world), fs), fs, recent[0].t, image);
  const view = stanceView(run);
  const live = liveFrames(run, view, standing ?? standingPelvisY(view.joints.map((j) => j.pelvis.y)));
  return live[live.length - 1] ?? null;
}
