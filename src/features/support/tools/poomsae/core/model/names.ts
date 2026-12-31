// What a movement is called when the model grades: from the model and the form only. The skeleton says when a
// limb moved and how well, never which technique it was.
import type { ModelGrading } from './adjudicate';
import { expectedClass } from './align';
import type { AlignedStep } from './align';
import type { Action } from './events';
import { armFamily } from './label-map';
import type { Family } from '../forms';

const FAMILY_NAME: Partial<Record<Family, string>> = { blockLow: 'araeMakki', blockMid: 'momtongMakki', blockIn: 'momtongMakki', blockOut: 'momtongMakki', blockHigh: 'eolgulMakki', punchMid: 'momtongJireugi', punchHigh: 'eolgulJireugi', strike: 'chigi' };
const CLASS_NAME: Record<string, string> = { DO_HA: 'araeMakki', DO_TRUNG: 'momtongMakki', DO_THUONG: 'eolgulMakki', DO_1TAY: 'momtongMakki', DO_2TAY: 'momtongMakki', DAM: 'momtongJireugi', AP_CHAGI: 'apChagi', DOLLYO_CHAGI: 'dollyoChagi', YOP_CHAGI: 'yeopChagi' };
/** A movement of a skeleton reader belongs to a model movement ending this close. */
const REACH_S = 0.4;

const seen = (g: ModelGrading): { action: Action; step?: AlignedStep }[] => [
  ...g.alignment.steps.flatMap((step) => [...(step.action ? [step.action] : []), ...step.earlier].map((action) => ({ action, step }))),
  ...g.alignment.extras.map(({ action }) => ({ action })),
];

/** The name of the limb movement stopping at time t; null when the model saw none there. `agrees`: it is what the form asks. */
export function techniqueAt(g: ModelGrading, limb: 'arm' | 'kick', tip: string, t: number): { name: string; agrees: boolean } | null {
  const side = tip.endsWith('L') ? 'L' : 'R';
  const here = seen(g).filter(({ action }) => action.limb === limb && Math.abs(action.event.t - t) <= REACH_S)
    .sort((a, b) => Number(a.action.event.side !== side) - Number(b.action.event.side !== side) || Math.abs(a.action.event.t - t) - Math.abs(b.action.event.t - t))[0];
  if (!here) return null;
  const { action, step } = here;
  const agrees = Boolean(step && action.event.label === expectedClass(step.step, limb));
  const fromForm = agrees && limb === 'arm' ? FAMILY_NAME[armFamily(step!.step.arm ?? '')] : undefined;
  return { name: fromForm ?? CLASS_NAME[action.event.label] ?? 'chigi', agrees: agrees && action.event.label !== 'KHAC' };
}
