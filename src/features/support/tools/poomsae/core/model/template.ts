// The forms as the user's `data/poomsae_templates.csv` states them: what each step asks of the legs and arms.
import csv from '../../../../../../../data/poomsae_templates.csv?raw';
import { parsePoomsaeTemplatesCsv } from '../../../photo-lab/auto/template-loader';

export type BodySide = 'L' | 'R';
export interface Step {
  /** 1-based, as in the CSV. */
  index: number;
  stance: string | null;
  /** Leading leg. */
  stanceSide: BodySide | null;
  arm: string | null;
  /** 'B' = both arms. */
  armSide: BodySide | 'B' | null;
  kick: string | null;
  kickSide: BodySide | null;
  direction: string;
  /** Steps sharing a held stance have the same number; a stance fault is charged once per number. */
  stanceGroup: number;
}
export interface Template { id: string; name: string; steps: Step[] }

const label = (v: string) => (v && v !== 'NONE' ? v : null);
const side = (v: string): BodySide | null => (v === 'LEFT' ? 'L' : v === 'RIGHT' ? 'R' : null);

export function parseTemplates(text: string): Template[] {
  const report = parsePoomsaeTemplatesCsv(text);
  return report.poomsaeIds.map((id) => {
    const steps: Step[] = [];
    let group = 0;
    for (const row of report.templatesById[id]) {
      const stance = label(row.stanceLabel), stanceSide = side(row.stanceSide), arm = label(row.armLabel), kick = label(row.kickLabel);
      const last = steps[steps.length - 1];
      // held only when nothing about the feet changes and no kick came between
      const held = last && stance && last.stance === stance && last.stanceSide === stanceSide && last.direction === row.direction && !kick;
      if (!held) group += 1;
      steps.push({ index: row.stepIndex, stance, stanceSide, arm, armSide: row.armSide === 'BOTH' ? 'B' : side(row.armSide), kick, kickSide: side(row.kickSide), direction: row.direction, stanceGroup: group });
    }
    const n = /(\d+)$/.exec(id)?.[1] ?? id;
    return { id, name: `Taegeuk ${n}`, steps };
  });
}

export const TEMPLATES: readonly Template[] = parseTemplates(csv);
/** `taegeuk-1` (the ids of `core/forms.ts`) and `TAEGEUK_1` name the same form. */
export const findTemplate = (formId: string | null | undefined): Template | null =>
  TEMPLATES.find((t) => t.id === formId?.toUpperCase().replace(/-/g, '_')) ?? null;
