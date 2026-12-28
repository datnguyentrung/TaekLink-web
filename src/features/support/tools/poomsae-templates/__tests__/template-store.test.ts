import { describe, expect, it } from 'vitest';
import {
  POOMSAE_TEMPLATES_HEADER,
  addStep,
  bulkUpdateSteps,
  createDefaultStep,
  deletePoomsae,
  deleteSteps,
  duplicateStep,
  filterTemplates,
  groupByPoomsae,
  makeStepKey,
  mergeTemplateRows,
  moveStep,
  parseTemplatesCsv,
  renamePoomsae,
  serializeTemplatesCsv,
  updateStep,
} from '../core/template-store';

const SAMPLE_CSV = `${POOMSAE_TEMPLATES_HEADER}
TAEGEUK_1,1,AP_SEOGI,LEFT,ARAE_MAKKI,LEFT,NONE,NONE,LEFT
TAEGEUK_1,2,AP_SEOGI,RIGHT,MOMTONG_JIREUGI,RIGHT,NONE,NONE,LEFT
TAEGEUK_1,3,AP_SEOGI,RIGHT,ARAE_MAKKI,RIGHT,NONE,NONE,RIGHT
TAEGEUK_1,4,AP_SEOGI,LEFT,MOMTONG_JIREUGI,LEFT,NONE,NONE,RIGHT
`;

describe('poomsae-templates template-store', () => {
  it('parses and serializes exact 9-column CSV', () => {
    const parsed = parseTemplatesCsv(SAMPLE_CSV);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(4);
    expect(serializeTemplatesCsv(parsed.rows)).toBe(SAMPLE_CSV);
  });

  it('rejects invalid enums and duplicate primary keys', () => {
    const badCsv = `${POOMSAE_TEMPLATES_HEADER}
TAEGEUK_1,1,INVALID_STANCE,LEFT,ARAE_MAKKI,LEFT,NONE,NONE,LEFT
TAEGEUK_1,1,AP_SEOGI,LEFT,ARAE_MAKKI,LEFT,NONE,NONE,LEFT
`;
    const parsed = parseTemplatesCsv(badCsv);
    expect(parsed.errors.length).toBeGreaterThan(0);
    expect(parsed.rows).toHaveLength(1);
  });

  it('supports add, update, duplicate, move, delete, bulkUpdate, rename, filter, and group', () => {
    let rows = parseTemplatesCsv(SAMPLE_CSV).rows;

    rows = addStep(rows, { ...createDefaultStep('TAEGEUK_2', 1), kick_label: 'AP_CHAGI', kick_side: 'RIGHT' });
    expect(rows).toHaveLength(5);

    rows = updateStep(rows, makeStepKey('TAEGEUK_1', 1), { arm_label: 'NONE' });
    expect(rows.find((r) => r.poomsae_id === 'TAEGEUK_1' && r.step_index === 1)?.arm_side).toBe('NONE');

    rows = duplicateStep(rows, makeStepKey('TAEGEUK_1', 1));
    expect(rows.filter((r) => r.poomsae_id === 'TAEGEUK_1')).toHaveLength(5);

    rows = moveStep(rows, 'TAEGEUK_1', 2, -1);
    expect(rows.find((r) => r.poomsae_id === 'TAEGEUK_1' && r.step_index === 1)?.arm_label).toBe('NONE');

    const keys = new Set([makeStepKey('TAEGEUK_1', 1), makeStepKey('TAEGEUK_1', 2)]);
    rows = bulkUpdateSteps(rows, keys, { direction: 'FRONT_LEFT' });
    expect(rows.filter((r) => r.direction === 'FRONT_LEFT')).toHaveLength(2);

    rows = deleteSteps(rows, new Set([makeStepKey('TAEGEUK_1', 5)]), true);
    expect(rows.filter((r) => r.poomsae_id === 'TAEGEUK_1')).toHaveLength(4);

    rows = renamePoomsae(rows, 'TAEGEUK_2', 'TAEGEUK_3');
    expect(rows.some((r) => r.poomsae_id === 'TAEGEUK_3')).toBe(true);

    const filtered = filterTemplates(rows, {
      poomsaeId: '',
      search: '',
      stance: '',
      arm: '',
      kick: 'AP_CHAGI',
      side: '',
      direction: '',
    });
    expect(filtered).toHaveLength(1);

    const groups = groupByPoomsae(rows);
    expect(groups.map((g) => g.poomsae_id)).toEqual(['TAEGEUK_1', 'TAEGEUK_3']);

    rows = deletePoomsae(rows, 'TAEGEUK_3');
    expect(groupByPoomsae(rows).map((g) => g.poomsae_id)).toEqual(['TAEGEUK_1']);
  });

  it('parses UTF-8 BOM / semicolon CSV and merges or replaces rows', () => {
    const bomSemicolon = `\uFEFF${POOMSAE_TEMPLATES_HEADER.replaceAll(',', ';')}
"TAEGEUK_2";1;"AP_SEOGI";"LEFT";"ARAE_MAKKI";"LEFT";"NONE";"NONE";"FRONT"`;
    const parsed = parseTemplatesCsv(bomSemicolon);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(1);

    const base = parseTemplatesCsv(SAMPLE_CSV).rows;
    const merged = mergeTemplateRows(base, parsed.rows, 'merge');
    expect(merged).toHaveLength(5);

    const replaced = mergeTemplateRows(base, parsed.rows, 'replace');
    expect(replaced).toHaveLength(1);
    expect(replaced[0].poomsae_id).toBe('TAEGEUK_2');
  });
});
