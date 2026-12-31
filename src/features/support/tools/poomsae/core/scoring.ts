import { adaptiveSmooth, medianDt, segmentTrack, smoothPicture } from './smoothing';
import type { TimedFrame } from './smoothing';
import { retarget } from './skeleton';
import { analyzeRun } from './analyze';
import { findForm } from './forms';
import { gradeActions } from './model/adjudicate';
import { headEvents, toActions } from './model/events';
import { findTemplate } from './model/template';
import type { FramePrediction } from '../../photo-lab/inference/types';
import { liveFrames } from './live';
import type { LiveFrame } from './live';
import { stanceView } from './stance-view';
import { standingPelvisY } from './stance';
import type { PoomsaeReport } from './analyze';
import type { ScoringRules } from './rules';
import type { ScoringViewMode } from './stance-spec';
import type { AthleteCalibration } from './stance-measurement';
import { faultText } from './deductions';
import type { Deduction } from './deductions';
import { NUM_LANDMARKS, STRIDE } from './types';

/** One pose observation: monotonic `seq`, capture time in seconds and flat world landmarks ([x,y,z,vis] * 33). */
export interface PoseSample {
  seq: number;
  t: number;
  world: number[];
  /** Picture landmarks of the same frame ([x,y,vis]*33, normalised) and width / height. Without them angles are read in 3D only. */
  image?: number[];
  aspect?: number;
  /** Where the picture has moved to because the camera did: [x, y, part], fractions of width and height; see camera-motion.ts. */
  camera?: [number, number, number];
}

export interface FaultSummary {
  key: string;
  kind: Deduction['kind'];
  text: string;
  count: number;
  points: number;
}

export interface ScoreReport {
  /** 0..10, 1 decimal. */
  total: number;
  /** 0..4. */
  accuracy: number;
  presentation: { speedPower: number; rhythmTempo: number; energy: number; total: number };
  /** Fewer than 5 detected techniques: the score is indicative only. */
  reliable: boolean;
  /** Mean share of applicable stance criteria that were observable (`0..1`). */
  measurementCoverage?: number;
  techniqueCount: number;
  durationSec: number;
  topFaults: FaultSummary[];
  coverage: { samplesIn: number; samplesUsed: number; segments: number };
  detail: PoomsaeReport | null;
  /** Why no score could be produced (too short / no pose), else null. */
  failure: string | null;
}

export const MIN_TECHNIQUES_RELIABLE = 5;
const MAX_TOP_FAULTS = 3;

const r1 = (x: number) => Math.round(x * 10 + 1e-9) / 10;

function emptyReport(samplesIn: number, failure: string): ScoreReport {
  return {
    total: 0,
    accuracy: 0,
    presentation: { speedPower: 0, rhythmTempo: 0, energy: 0, total: 0 },
    reliable: false,
    techniqueCount: 0,
    durationSec: 0,
    topFaults: [],
    coverage: { samplesIn, samplesUsed: 0, segments: 0 },
    detail: null,
    failure,
  };
}

export function summariseFaults(deductions: Deduction[]): FaultSummary[] {
  const byKey = new Map<string, FaultSummary>();
  for (const d of deductions) {
    for (const issue of d.issues) {
      const cur = byKey.get(issue.key);
      if (cur) {
        cur.count += 1;
        cur.points += issue.points ?? d.points / d.issues.length;
      } else {
        byKey.set(issue.key, {
          key: issue.key,
          kind: d.kind,
          text: faultText(issue),
          count: 1,
          points: issue.points ?? d.points / d.issues.length,
        });
      }
    }
  }
  return [...byKey.values()]
    .sort((a, b) => b.points - a.points || b.count - a.count)
    .slice(0, MAX_TOP_FAULTS)
    .map((f) => ({ ...f, points: r1(f.points) }));
}

/** World and picture landmarks of one segment, smoothed alike and kept frame for frame. */
function smoothedRun(s: TimedFrame[], fs: number) {
  const image = s.some((f) => f.q) ? smoothPicture(s.map((f) => f.q), fs) : undefined;
  const run = retarget(adaptiveSmooth(s.map((f) => f.p), fs), fs, s[0].t, image);
  return s.some((f) => f.c) ? { ...run, camera: s.map((f) => f.c ?? null) } : run;
}

/**
 * Only the longest segment is scored, but the stance must be shown for the whole video: read the other segments too and
 * put everything on one time grid. While the athlete is not tracked the last stance is carried over.
 */
function liveOverAll(segments: TimedFrame[][], scored: TimedFrame[], detail: PoomsaeReport, fs: number): { live: LiveFrame[] } & Partial<PoomsaeReport> {
  const parts = segments.map((s) => {
    if (s === scored) return { t0: detail.t0, rate: detail.rate, live: detail.live };
    const run = smoothedRun(s, fs), view = stanceView(run);
    return { t0: run.t0, rate: run.rate, live: liveFrames(run, view, standingPelvisY(view.joints.map((j) => j.pelvis.y))) };
  });
  const live: LiveFrame[] = [];
  const start = parts[0].t0;
  for (const p of parts) {
    const at = Math.round((p.t0 - start) * detail.rate);
    while (live.length < at) live.push({ ...(live[live.length - 1] ?? p.live[0]), moving: true, sure: false });
    p.live.forEach((l, i) => { live[at + i] = l; });
  }
  return { live, liveT0: start };
}

/**
 * The single scoring engine shared by upload and live modes. Pure: same samples in, same report out.
 * Pipeline: order/validate -> segment (visibility, gaps) -> adaptive smoothing -> retarget -> analyse -> score.
 */
/**
 * `running` keeps faults from being shown and then taken back: the form is left out, since half a performance lines up with
 * the wrong counts, and a movement is faulted only once it is over.
 */
export function scorePoomsae(samples: readonly PoseSample[], opts: { live?: boolean; /** The video is still being read: `samples` is only its beginning. */ running?: boolean; form?: string | null; rules?: ScoringRules; ruleSet?: string; viewMode?: ScoringViewMode; calibration?: AthleteCalibration; /** The model's labels for this video, timed like the samples. With them a chosen form is graded against the CSV. */ predictions?: readonly FramePrediction[] } = {}): ScoreReport {
  const frames: TimedFrame[] = [];
  for (const s of samples) {
    if (s.world.length !== NUM_LANDMARKS * STRIDE) continue;
    const a = s.aspect ?? 0;
    const q = s.image?.length === NUM_LANDMARKS * 3 && a > 0 ? s.image.map((v, i) => (i % 3 === 0 ? v * a : v)) : undefined;
    frames.push({ t: s.t, p: s.world, ...(q ? { q } : {}), ...(q && s.camera ? { c: [s.camera[0] * a, s.camera[1], s.camera[2]] } : {}) });
  }
  if (frames.length < 10) return emptyReport(samples.length, 'Chưa đủ dữ liệu khung xương để chấm điểm.');

  const segments = segmentTrack(frames);
  if (!segments.length) {
    return emptyReport(samples.length, 'Không tìm thấy đoạn chuyển động liên tục đủ dài (cần ít nhất 2 giây có người trong khung).');
  }
  const seg = segments.reduce((best, cur) => (cur.length > best.length ? cur : best));
  const fs = 1 / medianDt(seg.map((f) => f.t));
  const template = !opts.running && opts.predictions?.length ? findTemplate(opts.form) : null;
  const model = template ? gradeActions(toActions(opts.predictions!), template, headEvents(opts.predictions!, 'stance')) : null;
  const detail = analyzeRun(smoothedRun(seg, fs), opts.live === true, opts.running ? null : findForm(opts.form), opts.rules, opts.running, opts.viewMode, opts.calibration, model);
  if (opts.ruleSet) detail.ruleSet = opts.ruleSet;

  if (opts.live === true && segments.length > 1) Object.assign(detail, liveOverAll(segments, seg, detail, fs));

  const accuracy = detail.accuracy;
  const presentation = detail.presentation;
  return {
    total: r1(accuracy + presentation.total),
    accuracy,
    presentation,
    reliable: detail.techniques.length >= MIN_TECHNIQUES_RELIABLE,
    ...(detail.measurementCoverage !== undefined ? { measurementCoverage: detail.measurementCoverage } : {}),
    techniqueCount: detail.techniques.length,
    durationSec: detail.duration,
    topFaults: summariseFaults(detail.deductions),
    coverage: { samplesIn: samples.length, samplesUsed: seg.length, segments: segments.length },
    detail,
    failure: null,
  };
}
