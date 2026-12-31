import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { FramePrediction, HeadPrediction } from '../../../photo-lab/inference/types';
import { DEFAULT_RULES } from '../rules';
import { scorePoomsae } from '../scoring';
import type { Run } from '../skeleton';
import type { Technique } from '../techniques';
import { adjudicate, gradeActions } from './adjudicate';
import { align, mirrored } from './align';
import { headEvents, toActions } from './events';
import type { Action, ModelEvent } from './events';
import { armClass, armFamily, stanceClass, OTHER } from './label-map';
import { findTemplate, TEMPLATES } from './template';
import type { Step } from './template';

const form = findTemplate('taegeuk-1')!;
const graded = form.steps.filter((s) => s.arm || s.kick);

/** The movement a step asks for, done right at second `t`. */
function act(step: Step, t: number, patch: Partial<ModelEvent> = {}): Action {
  const limb = step.kick ? 'kick' : 'arm';
  const label = patch.label ?? (step.kick ?? armClass(step.arm!));
  const side = step.kick ? step.kickSide : step.armSide === 'B' ? null : step.armSide;
  return { limb, stance: null, event: { head: limb, label, side, t0: t - 0.3, t1: t, t, probs: { [label]: 0.9 }, ...patch } };
}
const performance = (steps: Step[]) => steps.map((s, i) => act(s, 1 + i));
const statuses = (actions: Action[]) => align(actions, form).steps.filter((s) => s.step.arm || s.step.kick).map((s) => s.status);

describe('template and labels', () => {
  it('reads all eight forms of the CSV', () => {
    expect(TEMPLATES.map((t) => t.steps.length)).toEqual([20, 23, 34, 29, 32, 31, 33, 37]);
  });
  it('knows every arm and stance label the CSV uses', () => {
    for (const s of TEMPLATES.flatMap((t) => t.steps)) {
      if (s.arm) expect(armFamily(s.arm), s.arm).not.toBe('other');
      if (s.stance && s.stance !== 'DWIT_KKOA_SEOGI') expect(stanceClass(s.stance), s.stance).not.toBe(OTHER);
    }
  });
});

const head = (label: string, phase: string, side = 'LEFT'): HeadPrediction =>
  ({ class_id: 0, label, side: label === 'NONE' ? 'NONE' : side, confidence: 0.9, phase });
function frames(runs: [string, string, number][]): FramePrediction[] {
  const out: FramePrediction[] = [];
  for (const [label, phase, n] of runs) {
    for (let i = 0; i < n; i++) out.push({ frame_index: out.length, timestamp_ms: out.length * 100 / 3, heads: { arm: head(label, phase), stance: head('NONE', 'NONE'), kick: head('NONE', 'NONE') } });
  }
  return out;
}

describe('events', () => {
  it('ignores a flicker and keeps one movement', () => {
    const events = headEvents(frames([['DAM', 'EXECUTING', 8], ['DO_HA', 'EXECUTING', 2], ['DAM', 'END', 6], ['NONE', 'NONE', 10]]), 'arm');
    expect(events.map((e) => e.label)).toEqual(['DAM']);
    expect(events[0].t).toBeCloseTo(10 / 30, 2);
  });
  it('tells the same technique done twice from the phase starting over', () => {
    const events = headEvents(frames([['DAM', 'EXECUTING', 8], ['DAM', 'END', 6], ['DAM', 'PREP', 6], ['DAM', 'END', 6]]), 'arm');
    expect(events).toHaveLength(2);
  });
  it('drops runs too short to be a movement', () => {
    expect(toActions(frames([['NONE', 'NONE', 10], ['DAM', 'END', 4], ['NONE', 'NONE', 10]]))).toEqual([]);
  });
});

describe('alignment', () => {
  it('matches a clean performance', () => {
    const result = align(performance(graded), form);
    expect(result.extras).toEqual([]);
    expect(result.restarts).toEqual([]);
    expect(result.agreement).toBe(1);
    expect(statuses(performance(graded)).every((s) => s === 'matched')).toBe(true);
  });
  it('finds one and five missed steps', () => {
    // the form repeats itself, so which of two identical steps went missing cannot be told: count them
    for (const gone of [[6], [6, 7, 8, 9, 10]]) {
      const actions = performance(graded).filter((_, i) => !gone.includes(i));
      expect(statuses(actions).filter((s) => s === 'missed')).toHaveLength(gone.length);
    }
  });
  it('sets an extra movement aside', () => {
    const actions = performance(graded);
    actions.splice(5, 0, act(graded[0], 5.5, { label: 'DO_2TAY', probs: { DO_2TAY: 0.9 } }));
    expect(align(actions, form).extras).toHaveLength(1);
    expect(statuses(actions).every((s) => s === 'matched')).toBe(true);
  });
  it('sees steps done again and judges the last try', () => {
    const actions = performance([...graded.slice(0, 8), ...graded.slice(6, 12)]);
    const result = align(actions, form);
    expect(result.restarts).toHaveLength(1);
    expect(result.steps.filter((s) => s.earlier.length).length).toBe(2);
    expect(statuses(performance([...graded.slice(0, 8), ...graded.slice(6)])).every((s) => s === 'matched')).toBe(true);
  });
  it('does not charge a video that starts part way', () => {
    expect(statuses(performance(graded).slice(4)).slice(0, 4)).toEqual(Array(4).fill('unperformed'));
  });
  it('recognises another form and a mirrored video', () => {
    const other = findTemplate('taegeuk-4')!;
    const actions = performance(other.steps.filter((s) => s.arm || s.kick));
    expect(gradeActions(actions, form).warning?.id).toBe('TAEGEUK_4');
    expect(gradeActions(mirrored(performance(graded)), form).warning).toMatchObject({ mirrored: true });
    expect(gradeActions(performance(graded), form).warning).toBeNull();
  });
});

/** A run in which everything is seen, long enough for the performance. */
function run(vis = 1): Run {
  const n = 30 * 40;
  return { rate: 30, t0: 0, joints: new Array(n), heading: new Array(n).fill(0), root: [], world: Array.from({ length: n }, () => new Array(33 * 4).fill(vis)) };
}
const skeleton = (name: string, t: number, tip = 'wristL'): Technique => ({ name, limb: 'arm', tip, t, confident: true, issues: [] } as unknown as Technique);
const judge = (actions: Action[], techniques: Technique[] = [], vis = 1) => adjudicate(gradeActions(actions, form), run(vis), techniques, [], DEFAULT_RULES);
const ids = (d: { issues: { key: string }[] }[]) => d.map((x) => x.issues[0].key);

describe('adjudication', () => {
  const k = graded.findIndex((s, i) => i > 2 && s.arm === 'ARAE_MAKKI');
  const wrong = (probs: Record<string, number> = { DO_THUONG: 0.9, DO_HA: 0.02 }) => {
    const actions = performance(graded);
    actions[k] = act(graded[k], 1 + k, { label: 'DO_THUONG', probs });
    return actions;
  };

  it('charges nothing for a clean performance', () => {
    const v = judge(performance(graded));
    expect([v.deductions, v.pending]).toEqual([[], []]);
  });
  it('only offers a wrong movement to a person, whatever the skeleton reads', () => {
    for (const read of [[skeleton('eolgulMakki', 1 + k)], [skeleton('araeMakki', 1 + k)], []]) {
      const v = judge(wrong(), read);
      expect(v.deductions).toEqual([]);
      expect(ids(v.pending)).toEqual(['d03_05']);
    }
  });
  it('says nothing while the expected label is still close', () => {
    const v = judge(wrong({ DO_THUONG: 0.5, DO_HA: 0.4 }), [skeleton('eolgulMakki', 1 + k)]);
    expect([v.deductions, v.pending]).toEqual([[], []]);
  });
  it('leaves a fault pending when the arms are not seen', () => {
    expect(judge(wrong(), [skeleton('eolgulMakki', 1 + k)], 0.1).deductions).toEqual([]);
  });
  it('charges up to two missed steps and holds back longer gaps', () => {
    const without = (gone: number[]) => judge(performance(graded).map((a, i) => (gone.includes(i) ? null : a)).filter((a) => a !== null));
    expect(ids(without([4]).deductions)).toEqual(['d03_08']);
    const long = without([4, 5, 6]);
    expect(long.deductions).toEqual([]);
    expect(long.pending).toHaveLength(3);
  });
  it('suggests a redo once and never charges it by itself', () => {
    const v = judge(performance([...graded.slice(0, 8), ...graded.slice(6)]));
    expect(v.deductions).toEqual([]);
    expect(ids(v.pending)).toEqual(['restarted']);
    expect(v.muted).toHaveLength(2);
  });
  it('faults nothing when the video is not this form', () => {
    const actions = performance(graded).map((a) => ({ ...a, event: { ...a.event, label: 'KHAC', probs: { KHAC: 0.9 } } }));
    expect(judge(actions)).toMatchObject({ deductions: [], pending: [] });
  });
});

describe('scoring with the model', () => {
  // a real recording, with a model that saw no movement: only the skeleton rules have anything to say
  const fixture = JSON.parse(gunzipSync(readFileSync(new URL('../__fixtures__/koryo-run.json.gz', import.meta.url))).toString()) as
    { aspect: number; frames: { t: number; world: number[] | null; image: number[] | null }[] };
  const samples = fixture.frames.flatMap((f, seq) => (f.world && f.image ? [{ seq, t: f.t, world: f.world.map((v) => v / 1000), image: f.image.map((v) => v / 10000), aspect: fixture.aspect }] : []));

  it('names and faults no stance or technique the model did not see', () => {
    const detail = scorePoomsae(samples, { form: 'taegeuk-1', predictions: frames([['NONE', 'NONE', 30]]) }).detail!;
    expect(detail.holds).toEqual([]);
    expect(detail.techniques).toEqual([]);
  }, 30000);
});
