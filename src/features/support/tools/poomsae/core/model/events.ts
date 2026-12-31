// Turns the model's per-frame labels into movements. The server closes a segment on any one-frame change, so segments are
// rebuilt here with hysteresis, and fragments of one movement are joined.
import type { FramePrediction } from '../../../photo-lab/inference/types';

export type Head = 'stance' | 'arm' | 'kick';
export interface ModelEvent {
  head: Head;
  label: string;
  /** 'L' | 'R' | null. */
  side: 'L' | 'R' | null;
  /** Seconds. */
  t0: number;
  t1: number;
  /** When the movement is finished: the first END (arm, kick) or HOLD (stance) frame, else the last frame. */
  t: number;
  /** Mean probability of each label the server listed, over the event's frames. */
  probs: Record<string, number>;
}

export interface EventOptions {
  /** A new label must last this many frames before it replaces the current one. */
  stable: number;
  /** Shorter runs are not movements. */
  minLength: number;
  /** Pieces of one label closer than this are one movement. */
  joinGap: number;
}
export const EVENT_OPTIONS: EventOptions = { stable: 4, minLength: 6, joinGap: 8 };

const DONE: Record<Head, string> = { stance: 'HOLD', arm: 'END', kick: 'END' };
const NONE = 'NONE';

interface Segment { key: string; from: number; to: number }

/** Frame ranges over which the label (and side) holds, with flickers shorter than `stable` absorbed. */
function segments(keys: string[], phases: (string | undefined)[], stable: number): Segment[] {
  const out: Segment[] = [];
  let current: Segment | null = null;
  let candidate = '', since = 0, ended = false;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    // the same technique twice in a row shows as the phase starting over after END
    const again = current !== null && ended && key === current.key && (phases[i] === 'PREP' || phases[i] === 'EXECUTING')
      && phases.slice(i, i + stable).length === stable && phases.slice(i, i + stable).every((p) => p === 'PREP' || p === 'EXECUTING');
    if (current && key === current.key && !again) { current.to = i; candidate = ''; ended ||= phases[i] === 'END'; continue; }
    if (again) { current = { key, from: i, to: i }; out.push(current); ended = false; continue; }
    if (key !== candidate) { candidate = key; since = i; }
    if (i - since + 1 >= stable || current === null) {
      current = { key, from: since, to: i };
      if (out.length) out[out.length - 1].to = Math.min(out[out.length - 1].to, since - 1);
      out.push(current);
      ended = phases.slice(since, i + 1).includes('END');
      candidate = '';
    }
  }
  return out;
}

export function headEvents(frames: readonly FramePrediction[], head: Head, options: EventOptions = EVENT_OPTIONS): ModelEvent[] {
  const read = frames.map((f) => f.heads[head]);
  const keys = read.map((h) => (!h || h.label === NONE ? NONE : `${h.label}|${h.side}`));
  const phases = read.map((h) => h?.phase);
  const joined: Segment[] = [];
  for (const s of segments(keys, phases, options.stable)) {
    if (s.key === NONE) continue;
    const last = joined[joined.length - 1];
    const finished = last && head !== 'stance' && phases.slice(last.from, last.to + 1).includes('END');
    if (last && last.key === s.key && s.from - last.to - 1 <= options.joinGap && !finished) last.to = s.to;
    else joined.push({ ...s });
  }
  const at = (i: number) => frames[i].timestamp_ms / 1000;
  return joined.filter((s) => s.to - s.from + 1 >= options.minLength).map((s) => {
    const [label, side] = s.key.split('|');
    const probs: Record<string, number> = {};
    let done = s.to, found = false, count = 0;
    for (let i = s.from; i <= s.to; i++) {
      const h = read[i];
      if (!found && h?.phase === DONE[head] && keys[i] === s.key) { done = i; found = true; }
      if (!h || keys[i] !== s.key) continue;
      count += 1;
      for (const c of h.top_k ?? [{ label: h.label, confidence: h.confidence }]) probs[c.label] = (probs[c.label] ?? 0) + c.confidence;
    }
    for (const k of Object.keys(probs)) probs[k] /= count || 1;
    return { head, label, side: side === 'LEFT' ? 'L' as const : side === 'RIGHT' ? 'R' as const : null, t0: at(s.from), t1: at(s.to), t: at(done), probs };
  });
}

/** One movement the athlete made: an arm technique or a kick, with the stance it ended in. */
export interface Action { limb: 'arm' | 'kick'; event: ModelEvent; stance: ModelEvent | null }

/** How far from the end of a movement its stance may be. */
const STANCE_REACH_S = 0.6;

export function toActions(frames: readonly FramePrediction[], options: EventOptions = EVENT_OPTIONS): Action[] {
  const kicks = headEvents(frames, 'kick', options);
  // an arm label on top of a kick is the arms balancing
  const arms = headEvents(frames, 'arm', options).filter((a) => !kicks.some((k) => a.t >= k.t0 && a.t <= k.t1));
  const stances = headEvents(frames, 'stance', options);
  const stanceAt = (t: number): ModelEvent | null => {
    let best: ModelEvent | null = null, gap = STANCE_REACH_S;
    for (const s of stances) {
      const d = t < s.t0 ? s.t0 - t : t > s.t1 ? t - s.t1 : 0;
      if (d < gap || (d === 0 && best === null)) { best = s; gap = d; }
    }
    return best;
  };
  return [...arms.map((event) => ({ limb: 'arm' as const, event, stance: stanceAt(event.t) })), ...kicks.map((event) => ({ limb: 'kick' as const, event, stance: null }))]
    .sort((a, b) => a.event.t - b.event.t);
}
