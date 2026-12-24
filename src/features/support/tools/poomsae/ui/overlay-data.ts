import type { PoomsaeReport } from '../core/analyze';
import { analyseFlow, wristSeries } from '../core/handflow';
import type { PicFrame } from '../core/handflow';
import { medianDt, smoothPicture } from '../core/smoothing';
import { faultText } from '../core/deductions';
import { DEFAULT_RULES, activeParam } from '../core/rules';
import { stanceName, techGloss, techName } from '../core/names';
import type { OverlayData, RStance, RTech, StanceState } from './overlay-renderer';

export const STATE_LABEL: Record<StanceState, string> = {
  ok: 'trong ngưỡng chấm',
  off: 'lệch giáo trình',
  shaky: 'không vững',
  guess: 'ước lượng (góc quay)',
};
export const OVERLAY_UNIT = 'bàn chân';
export const OVERLAY_TEXT = { power: 'Sức mạnh', speed: 'Tốc độ' };

/** Analysed frames that had a person, in the compact picture format the renderer samples. */
export function toPicture(track: { t: number[]; frames: (Float32Array | null)[] }): PicFrame[] {
  const out: PicFrame[] = [];
  for (let i = 0; i < track.t.length; i++) {
    const p = track.frames[i];
    if (p) out.push({ t: track.t[i], p });
  }
  return out;
}

/**
 * The track smoothed without phase lag, for replay: the whole video is there, so the skeleton need not trail the picture.
 * Smoothed per continuous stretch, never across a gap where nobody was seen.
 */
export function smoothTrack(pic: PicFrame[], aspect: number): PicFrame[] {
  if (pic.length < 3) return pic;
  const fs = 1 / medianDt(pic.map((f) => f.t)), out: PicFrame[] = [];
  for (let a = 0, b = 1; b <= pic.length; b++) {
    if (b < pic.length && pic[b].t - pic[b - 1].t <= 0.25) continue;
    const part = pic.slice(a, b);
    smoothPicture(part.map((f) => f.p.map((v, i) => (i % 3 === 0 ? v * aspect : v))), fs).forEach((p, i) => out.push({ t: part[i].t, p: Float32Array.from(p, (v, n) => (n % 3 === 0 ? v / aspect : v)) }));
    a = b;
  }
  return out;
}

/** Everything the review overlay draws, derived from one analysis report and the skeleton track. `aspect` = width / height. */
export function buildOverlayData(report: PoomsaeReport, pic: PicFrame[], aspect: number): OverlayData {
  const rules = report.rules ?? DEFAULT_RULES;
  const shaky = (value: number | null, id: string) => value !== null && value > (activeParam(rules, id)?.max ?? Infinity);
  const stances: RStance[] = report.holds.map((h, i) => {
    const s = h.stance;
    const state: StanceState =
      shaky(h.sway, 'stability.sway') || shaky(h.rock, 'stability.rock') ? 'shaky' : s.issues.length ? 'off' : s.sure ? 'ok' : 'guess';
    const faults = report.deductions.filter((d) => d.holdIndex === i).map((d) => `−${d.points.toFixed(1)} ${faultText(d.issues[0])}`);
    return {
      t0: h.t0, t1: h.t1, name: `#${i + 1} ${stanceName(s)}`, lead: s.lead === 'L' || s.lead === 'R' ? s.lead : null, key: s.name,
      length: s.length, width: s.width, frontKnee: s.frontKnee, backKnee: s.backKnee, issueKeys: s.issues.map((x) => x.key),
      hidden: s.unseen, state, label: STATE_LABEL[state], faults: [...new Set(faults)], faultAt: h.tJudge,
    };
  });
  const techniques: RTech[] = report.techniques.map((t) => {
    const hi = report.holds.findIndex((h) => t.t >= h.t0 - 0.4 && t.t <= h.t1 + 0.1);
    const g = techGloss[t.name] ?? 'Đòn';
    return {
      t0: t.t0, t: t.t, tHold: t.tHold, t1: t.t1, tip: t.tip as RTech['tip'], limb: t.limb, power: t.power, speed: t.speed, name: techName(t),
      gloss: hi >= 0 ? `#${hi + 1} · ${stanceName(report.holds[hi].stance)} · ${g}` : g,
    };
  });
  const flow = pic.length ? analyseFlow(wristSeries(pic, aspect), report.techniques.map((t) => ({ t0: t.t0, t: t.t, t1: t.t1, limb: t.limb }))) : null;
  const live = {
    t0: report.liveT0 ?? report.t0,
    rate: report.rate,
    frames: report.live.map((l) => ({ ...l, label: stanceName({ name: l.stance, lead: l.lead }) })),
  };
  return { pic, techniques, stances, live, flow, unit: OVERLAY_UNIT, text: OVERLAY_TEXT };
}
